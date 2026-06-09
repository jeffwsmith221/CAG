import puppeteer, { Browser } from "puppeteer";
import Handlebars from "handlebars";
import { existsSync } from "fs";
import fs from "fs/promises";
import path from "path";

/**
 * Locate a working Chromium binary. Prefers an explicit env var (set in
 * production / Replit), then falls back to a few well-known NixOS / system
 * locations, then to puppeteer's bundled chromium download.
 */
function resolveChromiumExecutable(): string | undefined {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/run/current-system/sw/bin/chromium",
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  // Last resort: scan /nix/store for a chromium binary symlinked from PATH.
  const pathDirs = (process.env.PATH || "").split(":");
  for (const d of pathDirs) {
    const p = path.join(d, "chromium");
    if (existsSync(p)) return p;
  }
  return undefined; // puppeteer will use its bundled chromium
}

export const PLATFORM_DIMENSIONS: Record<
  string,
  { width: number; height: number | null; fluidHeight?: boolean }
> = {
  "instagram-square": { width: 1080, height: 1080 },
  "instagram-portrait": { width: 1080, height: 1350 },
  "instagram-story": { width: 1080, height: 1920 },
  tiktok: { width: 1080, height: 1920 },
  "facebook-post": { width: 1200, height: 630 },
  "facebook-event": { width: 820, height: 312 },
  "x-card": { width: 1600, height: 900 },
  "weibo-square": { width: 1080, height: 1080 },
  "youtube-thumbnail": { width: 1280, height: 720 },
  "email-header": { width: 600, height: 300 },
  "email-newsletter": { width: 600, height: null, fluidHeight: true },
  "ecommerce-square": { width: 1080, height: 1080 },
};

export interface TemplateRegistryEntry {
  id: string;
  platform: keyof typeof PLATFORM_DIMENSIONS;
  /** Folder under templates/ */
  folder: string;
  /** File basename (no extension) */
  file: string;
  /** Headline auto-size thresholds: [longThreshold, longSize, midThreshold, midSize, shortSize] */
  headline: [number, number, number, number, number];
}

/**
 * Registry of the 5 core templates this task ships. Adding a template means
 * dropping HTML + variables.json into templates/, then adding an entry here.
 */
export const TEMPLATE_REGISTRY: Record<string, TemplateRegistryEntry> = {
  "instagram/square-player": {
    id: "instagram/square-player",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-player",
    headline: [30, 52, 20, 64, 80],
  },
  "instagram/square-matchday": {
    id: "instagram/square-matchday",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-matchday",
    headline: [30, 44, 20, 56, 72],
  },
  "instagram/story-announce": {
    id: "instagram/story-announce",
    platform: "instagram-story",
    folder: "instagram",
    file: "story-announce",
    headline: [40, 96, 24, 132, 168],
  },
  "facebook/post-wide": {
    id: "facebook/post-wide",
    platform: "facebook-post",
    folder: "facebook",
    file: "post-wide",
    headline: [40, 30, 24, 38, 46],
  },
  "email/newsletter": {
    id: "email/newsletter",
    platform: "email-newsletter",
    folder: "email",
    file: "newsletter",
    headline: [40, 22, 24, 26, 30],
  },
  // ── Added in the polish task: 16 additional templates. ───────────────
  "instagram/square-stat": {
    id: "instagram/square-stat",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-stat",
    headline: [30, 36, 18, 48, 64],
  },
  "instagram/square-quote": {
    id: "instagram/square-quote",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-quote",
    headline: [80, 40, 40, 56, 72],
  },
  "instagram/square-promo": {
    id: "instagram/square-promo",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-promo",
    headline: [30, 44, 18, 58, 76],
  },
  "instagram/square-milestone": {
    id: "instagram/square-milestone",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-milestone",
    headline: [40, 44, 24, 56, 68],
  },
  "instagram/square-cn": {
    id: "instagram/square-cn",
    platform: "instagram-square",
    folder: "instagram",
    file: "square-cn",
    headline: [20, 60, 12, 78, 104],
  },
  "instagram/story-countdown": {
    id: "instagram/story-countdown",
    platform: "instagram-story",
    folder: "instagram",
    file: "story-countdown",
    headline: [40, 86, 24, 108, 140],
  },
  "instagram/story-player": {
    id: "instagram/story-player",
    platform: "instagram-story",
    folder: "instagram",
    file: "story-player",
    headline: [60, 56, 28, 72, 96],
  },
  "instagram/story-promo": {
    id: "instagram/story-promo",
    platform: "instagram-story",
    folder: "instagram",
    file: "story-promo",
    headline: [50, 82, 28, 110, 140],
  },
  "facebook/event-cover": {
    id: "facebook/event-cover",
    platform: "facebook-event",
    folder: "facebook",
    file: "event-cover",
    headline: [40, 22, 24, 28, 36],
  },
  "x/post-card": {
    id: "x/post-card",
    platform: "x-card",
    folder: "x",
    file: "post-card",
    headline: [70, 56, 36, 78, 104],
  },
  "weibo/square-cn": {
    id: "weibo/square-cn",
    platform: "weibo-square",
    folder: "weibo",
    file: "square-cn",
    headline: [18, 58, 12, 76, 104],
  },
  "email/matchday": {
    id: "email/matchday",
    platform: "email-newsletter",
    folder: "email",
    file: "matchday",
    headline: [40, 22, 24, 26, 32],
  },
  "ecommerce/product-drop": {
    id: "ecommerce/product-drop",
    platform: "ecommerce-square",
    folder: "ecommerce",
    file: "product-drop",
    headline: [30, 38, 18, 50, 64],
  },
  "ecommerce/bundle-promo": {
    id: "ecommerce/bundle-promo",
    platform: "ecommerce-square",
    folder: "ecommerce",
    file: "bundle-promo",
    headline: [50, 30, 30, 40, 52],
  },
  "ecommerce/flash-sale": {
    id: "ecommerce/flash-sale",
    platform: "ecommerce-square",
    folder: "ecommerce",
    file: "flash-sale",
    headline: [50, 30, 28, 40, 52],
  },
  "ecommerce/seasonal": {
    id: "ecommerce/seasonal",
    platform: "ecommerce-square",
    folder: "ecommerce",
    file: "seasonal",
    headline: [60, 30, 30, 40, 56],
  },
  // ── Activity-map templates (Task: content activity map). 21 templates ─────
  // Pillar A — Matchday engine
  "instagram/preview-card": {
    id: "instagram/preview-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "preview-card",
    headline: [30, 40, 18, 52, 64],
  },
  "instagram/lineup-xi": {
    id: "instagram/lineup-xi",
    platform: "instagram-square",
    folder: "instagram",
    file: "lineup-xi",
    headline: [30, 36, 18, 44, 56],
  },
  "instagram/score-update": {
    id: "instagram/score-update",
    platform: "instagram-square",
    folder: "instagram",
    file: "score-update",
    headline: [30, 40, 18, 52, 64],
  },
  "instagram/result-card": {
    id: "instagram/result-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "result-card",
    headline: [30, 40, 18, 52, 64],
  },
  "instagram/ratings-card": {
    id: "instagram/ratings-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "ratings-card",
    headline: [30, 36, 18, 44, 56],
  },
  "instagram/motm-card": {
    id: "instagram/motm-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "motm-card",
    headline: [30, 44, 18, 56, 72],
  },
  // Pillar B — Player content engine
  "instagram/birthday-card": {
    id: "instagram/birthday-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "birthday-card",
    headline: [30, 48, 18, 60, 76],
  },
  "instagram/signing-welcome": {
    id: "instagram/signing-welcome",
    platform: "instagram-square",
    folder: "instagram",
    file: "signing-welcome",
    headline: [30, 48, 18, 62, 80],
  },
  "instagram/contract-renewal": {
    id: "instagram/contract-renewal",
    platform: "instagram-square",
    folder: "instagram",
    file: "contract-renewal",
    headline: [30, 44, 18, 58, 76],
  },
  "instagram/potm-card": {
    id: "instagram/potm-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "potm-card",
    headline: [30, 44, 18, 56, 72],
  },
  "instagram/status-update": {
    id: "instagram/status-update",
    platform: "instagram-square",
    folder: "instagram",
    file: "status-update",
    headline: [30, 40, 18, 52, 68],
  },
  "instagram/callup-card": {
    id: "instagram/callup-card",
    platform: "instagram-square",
    folder: "instagram",
    file: "callup-card",
    headline: [30, 44, 18, 56, 72],
  },
  // Pillar C — Commercial / sales engine
  "instagram/membership-promo": {
    id: "instagram/membership-promo",
    platform: "instagram-square",
    folder: "instagram",
    file: "membership-promo",
    headline: [30, 44, 18, 58, 76],
  },
  "instagram/ticket-onsale": {
    id: "instagram/ticket-onsale",
    platform: "instagram-square",
    folder: "instagram",
    file: "ticket-onsale",
    headline: [30, 44, 18, 56, 72],
  },
  "instagram/hospitality": {
    id: "instagram/hospitality",
    platform: "instagram-square",
    folder: "instagram",
    file: "hospitality",
    headline: [30, 44, 18, 56, 72],
  },
  "ecommerce/kit-launch": {
    id: "ecommerce/kit-launch",
    platform: "ecommerce-square",
    folder: "ecommerce",
    file: "kit-launch",
    headline: [30, 44, 18, 56, 72],
  },
  "instagram/sponsor-feature": {
    id: "instagram/sponsor-feature",
    platform: "instagram-square",
    folder: "instagram",
    file: "sponsor-feature",
    headline: [40, 44, 24, 56, 72],
  },
  "instagram/partner-announce": {
    id: "instagram/partner-announce",
    platform: "instagram-square",
    folder: "instagram",
    file: "partner-announce",
    headline: [40, 44, 24, 56, 72],
  },
  // Pillar D — Brand & community
  "instagram/on-this-day": {
    id: "instagram/on-this-day",
    platform: "instagram-square",
    folder: "instagram",
    file: "on-this-day",
    headline: [40, 44, 24, 56, 72],
  },
  "instagram/academy-result": {
    id: "instagram/academy-result",
    platform: "instagram-square",
    folder: "instagram",
    file: "academy-result",
    headline: [40, 36, 24, 44, 52],
  },
  "instagram/fan-feature": {
    id: "instagram/fan-feature",
    platform: "instagram-square",
    folder: "instagram",
    file: "fan-feature",
    headline: [40, 44, 24, 56, 72],
  },
};

export interface RenderOptions {
  templatePath: string;
  variables: Record<string, unknown>;
  outputPath: string;
  width: number;
  height: number | null;
  deviceScaleFactor?: number;
  fluidHeight?: boolean;
}

export interface RenderTemplateInput {
  templateId: string;
  variables: Record<string, unknown>;
  batchId: string;
  language: "en" | "it";
  /** Absolute project root for resolving public/ and templates/. Defaults to content-engine project root. */
  projectRoot?: string;
}

export interface RenderTemplateResult {
  absolutePath: string;
  publicPath: string;
  templateId: string;
  platform: string;
  width: number;
  height: number | null;
  language: string;
  batchId: string;
}

function resolveDefaultRoot(): string {
  // Under Next.js webpack, __dirname is rewritten to .next/... so we prefer
  // process.cwd() when it points at the content-engine project (i.e. contains
  // a templates/ directory). Fall back to __dirname-relative for plain Node.
  const cwd = process.cwd();
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fsSync = require("fs") as typeof import("fs");
    if (fsSync.existsSync(path.join(cwd, "templates")) && fsSync.existsSync(path.join(cwd, "public"))) {
      return cwd;
    }
  } catch {
    // ignore
  }
  return path.resolve(__dirname, "..", "..");
}
const DEFAULT_ROOT = resolveDefaultRoot();

/**
 * Compute the headline size for a template given its text content using the
 * registry's threshold tuple: [longCharThreshold, longSize, midCharThreshold, midSize, shortSize].
 */
export function autoHeadlineSize(
  text: string,
  thresholds: TemplateRegistryEntry["headline"],
): number {
  const len = String(text ?? "").length;
  const [longChars, longSize, midChars, midSize, shortSize] = thresholds;
  if (len > longChars) return longSize;
  if (len > midChars) return midSize;
  return shortSize;
}

const ASSET_MIME_TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
};

/**
 * Resolve sample-asset style absolute paths ("/sample-assets/foo.svg",
 * "/assets/CAG-01.png") into base64 `data:` URIs by reading the file from
 * content-engine/public.
 *
 * We embed the bytes directly rather than emitting `file://` URLs because
 * Puppeteer loads templates via `page.setContent()`, which gives the document
 * an `about:blank` origin. Chromium blocks `file://` subresources from a
 * non-file origin, so `file://` image URLs silently fail to load and render as
 * broken images. `data:` URIs sidestep the origin check entirely.
 *
 * Only known image extensions are inlined. Unknown/missing files are left as
 * their original string so the failure is visible rather than crashing the
 * whole render.
 */
export async function resolveAssetUrls(
  value: unknown,
  projectRoot: string,
): Promise<unknown> {
  if (typeof value === "string") {
    if (value.startsWith("/") && !value.startsWith("//")) {
      const ext = path.extname(value).toLowerCase();
      const mime = ASSET_MIME_TYPES[ext];
      if (!mime) return value;
      // Resolve against public/ and reject anything that escapes it (path
      // traversal via "../"), since variable values can come from request input.
      const publicDir = path.resolve(projectRoot, "public");
      const abs = path.resolve(publicDir, value.replace(/^\//, ""));
      if (abs !== publicDir && !abs.startsWith(publicDir + path.sep)) {
        return value;
      }
      try {
        const buf = await fs.readFile(abs);
        return `data:${mime};base64,${buf.toString("base64")}`;
      } catch {
        // Missing asset: keep the original path so it's a visible broken link
        // rather than a hard render failure.
        return value;
      }
    }
    return value;
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((v) => resolveAssetUrls(v, projectRoot)));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = await resolveAssetUrls(v, projectRoot);
    }
    return out;
  }
  return value;
}

/**
 * Low-level renderer: compile + screenshot. Exposed so tests / scripts can
 * render an arbitrary HTML file at an exact viewport without going through
 * the template registry.
 */
export async function renderTemplateToPNG(
  options: RenderOptions,
): Promise<string> {
  const {
    templatePath,
    variables,
    outputPath,
    width,
    height,
    deviceScaleFactor = 2,
    fluidHeight = false,
  } = options;

  const source = await fs.readFile(templatePath, "utf8");
  const compiled = Handlebars.compile(source, { noEscape: false });
  const html = compiled(variables);

  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  let browser: Browser | null = null;
  try {
    browser = await puppeteer.launch({
      headless: true,
      executablePath: resolveChromiumExecutable(),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--font-render-hinting=medium",
      ],
    });
    const page = await browser.newPage();
    await page.setViewport({
      width,
      height: height ?? 800,
      deviceScaleFactor,
    });

    // Use setContent with networkidle0 so all embedded images resolve before
    // we screenshot. file:// URLs count as "network" requests for Puppeteer.
    await page.setContent(html, {
      waitUntil: "load",
      timeout: 30_000,
    });
    // setContent's typings don't accept "networkidle0", so we wait for the
    // network to go quiet explicitly. This is what lets background-image URLs
    // and <img> tags finish resolving before we screenshot.
    try {
      await page.waitForNetworkIdle({ idleTime: 300, timeout: 15_000 });
    } catch {
      // Soft-fail: a slow/blocked asset shouldn't kill the whole render.
    }

    // Make sure custom / web fonts have finished loading before we paint.
    try {
      await page.evaluate(
        async () => (document as any).fonts && (document as any).fonts.ready,
      );
    } catch {
      // fonts API not available — fall through.
    }

    const clip = fluidHeight
      ? undefined
      : { x: 0, y: 0, width, height: height as number };

    await page.screenshot({
      path: outputPath,
      type: "png",
      omitBackground: false,
      fullPage: fluidHeight,
      clip,
    });

    return outputPath;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // Ignore close errors; we don't want them to mask the real one.
      }
    }
  }
}

/**
 * High-level renderer driven by the template registry. Resolves output paths,
 * fills in HEADLINE_SIZE / LANGUAGE / CLUB_LOGO_URL defaults, and rewrites
 * relative public asset paths to file:// URLs.
 */
export async function renderRegisteredTemplate(
  input: RenderTemplateInput,
): Promise<RenderTemplateResult> {
  const entry = TEMPLATE_REGISTRY[input.templateId];
  if (!entry) {
    throw new Error(
      `Unknown templateId: ${input.templateId}. Known: ${Object.keys(TEMPLATE_REGISTRY).join(", ")}`,
    );
  }
  const dims = PLATFORM_DIMENSIONS[entry.platform];
  if (!dims) {
    throw new Error(`Unknown platform for template ${input.templateId}: ${entry.platform}`);
  }

  const root = input.projectRoot ?? DEFAULT_ROOT;
  const templatePath = path.join(
    root,
    "templates",
    entry.folder,
    `${entry.file}.html`,
  );

  // Build the variables we hand to Handlebars: defaults, headline auto-sizing,
  // and asset URL rewriting.
  const merged: Record<string, unknown> = {
    LANGUAGE: input.language,
    CLUB_LOGO_URL: "/assets/CAG-01.png",
    ...input.variables,
  };
  if (merged.HEADLINE_SIZE === undefined || merged.HEADLINE_SIZE === null) {
    merged.HEADLINE_SIZE = autoHeadlineSize(
      String(merged.HEADLINE ?? ""),
      entry.headline,
    );
  }
  const resolved = (await resolveAssetUrls(merged, root)) as Record<string, unknown>;

  // Deterministic output path: public/generated/{batchId}/{platformDir}/{language}/{templateName}.png
  const outputPath = path.join(
    root,
    "public",
    "generated",
    input.batchId,
    entry.folder,
    input.language,
    `${entry.file}.png`,
  );

  await renderTemplateToPNG({
    templatePath,
    variables: resolved,
    outputPath,
    width: dims.width,
    height: dims.height,
    fluidHeight: dims.fluidHeight ?? false,
  });

  const publicPath = `/generated/${input.batchId}/${entry.folder}/${input.language}/${entry.file}.png`;

  return {
    absolutePath: outputPath,
    publicPath,
    templateId: input.templateId,
    platform: entry.platform,
    width: dims.width,
    height: dims.height,
    language: input.language,
    batchId: input.batchId,
  };
}

export interface BatchRenderResult {
  templateId: string;
  platform?: string;
  width?: number;
  height?: number | null;
  publicPath?: string;
  error?: string;
}

/**
 * Render many registered templates inside a SINGLE shared browser instance.
 * Used by the cross-platform preview so a content set can be rasterised across
 * every platform template at once without paying the browser-launch cost per
 * template. Failures are captured per-template so one bad template doesn't
 * abort the whole batch.
 */
export async function renderRegisteredTemplatesBatch(
  inputs: RenderTemplateInput[],
): Promise<BatchRenderResult[]> {
  const results: BatchRenderResult[] = [];
  let browser: Browser | null = null;
  try {
    browser = await puppeteer.launch({
      headless: true,
      executablePath: resolveChromiumExecutable(),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--font-render-hinting=medium",
      ],
    });

    for (const input of inputs) {
      const entry = TEMPLATE_REGISTRY[input.templateId];
      if (!entry) {
        results.push({ templateId: input.templateId, error: "unknown template" });
        continue;
      }
      const dims = PLATFORM_DIMENSIONS[entry.platform];
      const root = input.projectRoot ?? DEFAULT_ROOT;
      try {
        const templatePath = path.join(root, "templates", entry.folder, `${entry.file}.html`);
        const merged: Record<string, unknown> = {
          LANGUAGE: input.language,
          CLUB_LOGO_URL: "/assets/CAG-01.png",
          ...input.variables,
        };
        if (merged.HEADLINE_SIZE === undefined || merged.HEADLINE_SIZE === null) {
          merged.HEADLINE_SIZE = autoHeadlineSize(String(merged.HEADLINE ?? ""), entry.headline);
        }
        const resolved = (await resolveAssetUrls(merged, root)) as Record<string, unknown>;

        const source = await fs.readFile(templatePath, "utf8");
        const html = Handlebars.compile(source, { noEscape: false })(resolved);

        const outputPath = path.join(
          root, "public", "generated", input.batchId, entry.folder, input.language, `${entry.file}.png`,
        );
        await fs.mkdir(path.dirname(outputPath), { recursive: true });

        const page = await browser.newPage();
        try {
          await page.setViewport({
            width: dims.width,
            height: dims.height ?? 800,
            deviceScaleFactor: 2,
          });
          await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
          try {
            await page.waitForNetworkIdle({ idleTime: 300, timeout: 15_000 });
          } catch {
            // Soft-fail on slow/blocked assets.
          }
          try {
            await page.evaluate(async () => (document as any).fonts && (document as any).fonts.ready);
          } catch {
            // fonts API unavailable.
          }
          const fluid = dims.fluidHeight ?? false;
          const clip = fluid ? undefined : { x: 0, y: 0, width: dims.width, height: dims.height as number };
          await page.screenshot({ path: outputPath, type: "png", omitBackground: false, fullPage: fluid, clip });
        } finally {
          await page.close().catch(() => {});
        }

        results.push({
          templateId: input.templateId,
          platform: entry.platform,
          width: dims.width,
          height: dims.height,
          publicPath: `/generated/${input.batchId}/${entry.folder}/${input.language}/${entry.file}.png`,
        });
      } catch (e) {
        results.push({ templateId: input.templateId, error: (e as Error).message });
      }
    }
    return results;
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {
        // Ignore close errors.
      }
    }
  }
}
