import { NextRequest } from "next/server";
import fs from "fs/promises";
import path from "path";
import { ok, fail } from "@/lib/response";
import { TEMPLATE_REGISTRY, PLATFORM_DIMENSIONS } from "@/lib/render/puppeteer";
import { SAMPLE_VARIABLES, sampleLanguageFor } from "@/lib/templates/samples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveId(segment: string): string | null {
  // URL-safe encoding: "/" → "__" so the registry id can fit in one segment.
  const id = decodeURIComponent(segment).replace(/__/g, "/");
  return TEMPLATE_REGISTRY[id] ? id : null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const id = resolveId(params.id);
  if (!id) return fail("template_not_found", "Unknown template id", 404);
  const entry = TEMPLATE_REGISTRY[id];
  const dims = PLATFORM_DIMENSIONS[entry.platform];

  const projectRoot = process.cwd();
  const htmlPath = path.join(projectRoot, "templates", entry.folder, `${entry.file}.html`);
  const varsPath = path.join(projectRoot, "templates", entry.folder, `${entry.file}.variables.json`);

  const [html, varsRaw] = await Promise.all([
    fs.readFile(htmlPath, "utf8").catch(() => ""),
    fs.readFile(varsPath, "utf8").catch(() => "[]"),
  ]);
  let variables: unknown = [];
  try {
    const parsed = JSON.parse(varsRaw);
    variables = parsed.variables ?? parsed;
  } catch {
    variables = [];
  }

  // Extract `{{handlebars}}` tokens from the HTML so the editor can show a
  // de-facto variable list even when the .variables.json is missing.
  const tokens = Array.from(new Set(Array.from(html.matchAll(/{{\s*([#/]?[A-Za-z0-9_.]+)/g)).map((m) => m[1])))
    .filter((t) => !t.startsWith("/")) // skip handlebars closers
    .map((t) => (t.startsWith("#") ? t.slice(1) : t));

  return ok({
    id,
    name: entry.file,
    folder: entry.folder,
    platform: entry.platform,
    width: dims.width,
    height: dims.height,
    html,
    variables,
    tokens,
    sample: SAMPLE_VARIABLES[id] ?? {},
    sampleLanguage: sampleLanguageFor(id),
  });
}

interface PutBody {
  html?: string;
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const id = resolveId(params.id);
  if (!id) return fail("template_not_found", "Unknown template id", 404);
  const entry = TEMPLATE_REGISTRY[id];

  let body: PutBody = {};
  try {
    body = (await req.json()) as PutBody;
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }
  if (typeof body.html !== "string" || body.html.length === 0) {
    return fail("missing_html", "html (non-empty string) is required", 400);
  }

  const projectRoot = process.cwd();
  const htmlPath = path.join(projectRoot, "templates", entry.folder, `${entry.file}.html`);
  await fs.writeFile(htmlPath, body.html, "utf8");

  // Bust thumbnail cache so the next list call regenerates the preview.
  const thumb = path.join(
    projectRoot,
    "public",
    "generated",
    "_thumbnails",
    entry.folder,
    sampleLanguageFor(id),
    `${entry.file}.png`,
  );
  await fs.unlink(thumb).catch(() => {});

  return ok({ id, bytes: body.html.length });
}
