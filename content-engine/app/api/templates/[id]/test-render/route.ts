import { NextRequest } from "next/server";
import fs from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { ok, fail } from "@/lib/response";
import {
  TEMPLATE_REGISTRY,
  PLATFORM_DIMENSIONS,
  renderTemplateToPNG,
} from "@/lib/render/puppeteer";
import { SAMPLE_VARIABLES, sampleLanguageFor } from "@/lib/templates/samples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TestBody {
  html?: string;
  variables?: Record<string, unknown>;
  language?: "en" | "it";
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id).replace(/__/g, "/");
  const entry = TEMPLATE_REGISTRY[id];
  if (!entry) return fail("template_not_found", "Unknown template id", 404);
  const dims = PLATFORM_DIMENSIONS[entry.platform];

  let body: TestBody = {};
  try {
    body = (await req.json()) as TestBody;
  } catch {
    /* allow empty body — we'll use defaults */
  }

  const projectRoot = process.cwd();
  const language = body.language === "it" ? "it" : body.language === "en" ? "en" : sampleLanguageFor(id);
  const variables: Record<string, unknown> = {
    LANGUAGE: language,
    CLUB_LOGO_URL: `file://${path.join(projectRoot, "public", "assets", "CAG-01.png")}`,
    ...(SAMPLE_VARIABLES[id] ?? {}),
    ...(body.variables ?? {}),
  };

  // Rewrite /-rooted asset URLs to absolute file:// URLs so Puppeteer can load them.
  for (const [k, v] of Object.entries(variables)) {
    if (typeof v === "string" && v.startsWith("/") && !v.startsWith("//")) {
      variables[k] = `file://${path.join(projectRoot, "public", v.replace(/^\//, ""))}`;
    }
  }

  // If caller passed inline HTML, render that; otherwise render the on-disk file.
  let templatePath: string;
  let tempFile: string | null = null;
  if (typeof body.html === "string" && body.html.length > 0) {
    const dir = path.join(projectRoot, "public", "generated", "_test-renders");
    await fs.mkdir(dir, { recursive: true });
    tempFile = path.join(dir, `tmp_${randomBytes(6).toString("hex")}.html`);
    await fs.writeFile(tempFile, body.html, "utf8");
    templatePath = tempFile;
  } else {
    templatePath = path.join(projectRoot, "templates", entry.folder, `${entry.file}.html`);
  }

  const stamp = randomBytes(4).toString("hex");
  const outPath = path.join(
    projectRoot,
    "public",
    "generated",
    "_test-renders",
    entry.folder,
    `${entry.file}_${stamp}.png`,
  );

  try {
    await renderTemplateToPNG({
      templatePath,
      variables,
      outputPath: outPath,
      width: dims.width,
      height: dims.height,
      fluidHeight: dims.fluidHeight ?? false,
    });
    const publicPath = `/generated/_test-renders/${entry.folder}/${entry.file}_${stamp}.png`;
    return ok({ publicPath, width: dims.width, height: dims.height });
  } catch (e) {
    return fail("render_failed", (e as Error).message, 500);
  } finally {
    if (tempFile) {
      await fs.unlink(tempFile).catch(() => {});
    }
  }
}
