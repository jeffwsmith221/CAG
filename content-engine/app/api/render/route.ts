import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/response";
import {
  renderRegisteredTemplate,
  TEMPLATE_REGISTRY,
} from "@/lib/render/puppeteer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RenderBody {
  templateId?: string;
  variables?: Record<string, unknown>;
  batchId?: string;
  language?: "en" | "it";
}

function isLang(v: unknown): v is "en" | "it" {
  return v === "en" || v === "it";
}

export async function POST(req: NextRequest) {
  let body: RenderBody;
  try {
    body = (await req.json()) as RenderBody;
  } catch {
    return fail("invalid_json", "Request body must be valid JSON", 400);
  }

  const { templateId, variables, batchId, language } = body;

  if (!templateId || typeof templateId !== "string") {
    return fail("missing_templateId", "templateId is required", 400);
  }
  if (!TEMPLATE_REGISTRY[templateId]) {
    return fail(
      "unknown_template",
      `Unknown templateId. Known: ${Object.keys(TEMPLATE_REGISTRY).join(", ")}`,
      400,
    );
  }
  if (!batchId || typeof batchId !== "string" || !/^[A-Za-z0-9_-]+$/.test(batchId)) {
    return fail(
      "invalid_batchId",
      "batchId is required and must match [A-Za-z0-9_-]+",
      400,
    );
  }
  if (!isLang(language)) {
    return fail("invalid_language", "language must be 'en' or 'it'", 400);
  }
  if (!variables || typeof variables !== "object" || Array.isArray(variables)) {
    return fail("invalid_variables", "variables must be an object", 400);
  }

  try {
    const result = await renderRegisteredTemplate({
      templateId,
      variables,
      batchId,
      language,
    });
    return ok(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Render failed";
    return fail("render_failed", message, 500);
  }
}

export async function GET() {
  return ok({
    templates: Object.keys(TEMPLATE_REGISTRY),
    usage:
      "POST { templateId, variables, batchId, language } to render. See variables.json next to each template for required fields.",
  });
}
