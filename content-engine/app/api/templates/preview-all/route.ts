import { NextRequest } from "next/server";
import fs from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { ok, fail } from "@/lib/response";
import {
  TEMPLATE_REGISTRY,
  renderRegisteredTemplatesBatch,
  type RenderTemplateInput,
} from "@/lib/render/puppeteer";
import { SAMPLE_VARIABLES } from "@/lib/templates/samples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Each render set lives under its own subfolder so concurrent requests never
// overwrite each other's PNGs between the API response and the image fetch.
const PREVIEW_ROOT = "_cross-preview";
// Best-effort retention: prune batch folders older than this so the directory
// doesn't grow unbounded across many preview runs.
const MAX_AGE_MS = 60 * 60 * 1000;

interface PreviewAllBody {
  variables?: Record<string, unknown>;
  language?: "en" | "it";
  ids?: string[];
}

/**
 * Drop empty/blank overrides so each template falls back to its own sample for
 * any key the caller didn't explicitly set. This is what lets a single shared
 * content set (HEADLINE, HERO_IMAGE_URL, …) flow across templates with very
 * different variable schemas without blanking out their other fields.
 */
function cleanOverrides(v: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && val.trim() === "") continue;
    out[k] = val;
  }
  return out;
}

/** Remove cross-preview batch folders older than MAX_AGE_MS (best-effort). */
async function pruneOldBatches(rootDir: string): Promise<void> {
  try {
    const entries = await fs.readdir(rootDir, { withFileTypes: true });
    const now = Date.now();
    await Promise.all(
      entries
        .filter((e) => e.isDirectory())
        .map(async (e) => {
          const full = path.join(rootDir, e.name);
          try {
            const stat = await fs.stat(full);
            if (now - stat.mtimeMs > MAX_AGE_MS) {
              await fs.rm(full, { recursive: true, force: true });
            }
          } catch {
            /* ignore per-entry errors */
          }
        }),
    );
  } catch {
    /* directory may not exist yet — nothing to prune */
  }
}

export async function POST(req: NextRequest) {
  let body: PreviewAllBody = {};
  try {
    body = (await req.json()) as PreviewAllBody;
  } catch {
    /* empty body is fine — we render samples */
  }

  const language: "en" | "it" = body.language === "it" ? "it" : "en";
  const overrides = cleanOverrides(body.variables ?? {});

  const ids = (body.ids && body.ids.length ? body.ids : Object.keys(TEMPLATE_REGISTRY)).filter(
    (id) => TEMPLATE_REGISTRY[id],
  );
  if (ids.length === 0) {
    return fail("no_templates", "No valid templates selected", 400);
  }

  const rootDir = path.join(process.cwd(), "public", "generated", PREVIEW_ROOT);
  await pruneOldBatches(rootDir);

  const batchId = `${PREVIEW_ROOT}/${Date.now()}_${randomBytes(4).toString("hex")}`;
  const inputs: RenderTemplateInput[] = ids.map((id) => ({
    templateId: id,
    language,
    batchId,
    variables: { ...(SAMPLE_VARIABLES[id] ?? {}), ...overrides },
  }));

  try {
    const results = await renderRegisteredTemplatesBatch(inputs);
    return ok({ language, batchId, count: results.length, results });
  } catch (e) {
    return fail("preview_all_failed", (e as Error).message, 500);
  }
}
