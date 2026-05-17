import { NextRequest } from "next/server";
import fs from "fs/promises";
import path from "path";
import { ok, fail } from "@/lib/response";
import {
  TEMPLATE_REGISTRY,
  PLATFORM_DIMENSIONS,
  renderRegisteredTemplate,
} from "@/lib/render/puppeteer";
import { SAMPLE_VARIABLES, sampleLanguageFor } from "@/lib/templates/samples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const THUMB_BATCH = "_thumbnails";
const THUMB_DIR = path.join(process.cwd(), "public", "generated", THUMB_BATCH);

async function ensureThumbnail(templateId: string): Promise<string | null> {
  const entry = TEMPLATE_REGISTRY[templateId];
  if (!entry) return null;
  const language = sampleLanguageFor(templateId);
  const thumbPath = path.join(THUMB_DIR, entry.folder, language, `${entry.file}.png`);
  const publicPath = `/generated/${THUMB_BATCH}/${entry.folder}/${language}/${entry.file}.png`;
  try {
    const stat = await fs.stat(thumbPath);
    // Re-render if template HTML is newer than the cached thumbnail.
    const tmplPath = path.join(process.cwd(), "templates", entry.folder, `${entry.file}.html`);
    const tmplStat = await fs.stat(tmplPath).catch(() => null);
    if (!tmplStat || tmplStat.mtimeMs <= stat.mtimeMs) {
      return publicPath;
    }
  } catch {
    // Not cached yet — render below.
  }
  const sample = SAMPLE_VARIABLES[templateId];
  if (!sample) return null;
  try {
    const result = await renderRegisteredTemplate({
      templateId,
      variables: sample,
      batchId: THUMB_BATCH,
      language,
    });
    return result.publicPath;
  } catch (err) {
    console.error(`[templates] thumbnail render failed for ${templateId}:`, err);
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const platform = searchParams.get("platform") || "";
    const format = searchParams.get("format") || "";
    const regenerate = searchParams.get("regenerate") === "1";

    const out = [];
    for (const id of Object.keys(TEMPLATE_REGISTRY)) {
      const entry = TEMPLATE_REGISTRY[id];
      const dims = PLATFORM_DIMENSIONS[entry.platform];
      if (platform && !entry.platform.startsWith(platform)) continue;
      // "format" is a loose grouping (square / wide / story / email). Derive
      // from the platform key suffix.
      const fmt = entry.platform.includes("story")
        ? "story"
        : entry.platform.includes("post") || entry.platform.includes("card")
          ? "wide"
          : entry.platform.includes("email")
            ? "email"
            : "square";
      if (format && format !== fmt) continue;

      let thumbnail: string | null = null;
      if (regenerate) {
        // Bust cache by clearing the file first.
        const thumbPath = path.join(
          THUMB_DIR,
          entry.folder,
          sampleLanguageFor(id),
          `${entry.file}.png`,
        );
        await fs.unlink(thumbPath).catch(() => {});
      }
      thumbnail = await ensureThumbnail(id);

      out.push({
        id,
        name: entry.file,
        folder: entry.folder,
        platform: entry.platform,
        format: fmt,
        width: dims.width,
        height: dims.height,
        thumbnail,
      });
    }
    return ok(out);
  } catch (e) {
    return fail("template_list_failed", (e as Error).message, 500);
  }
}
