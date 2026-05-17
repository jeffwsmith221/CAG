import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { renderRegisteredTemplate, TEMPLATE_REGISTRY } from "@/lib/render/puppeteer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_STATUSES = new Set([
  "generating",
  "ready",
  "approved",
  "rejected",
  "published",
  "failed",
]);

interface PatchBody {
  copyText?: string;
  hashtags?: string;
  status?: string;
  variables?: Record<string, unknown>;
  rerender?: boolean;
  /** ISO datetime to schedule this item for. Pass `null` to unschedule. */
  scheduledFor?: string | null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const item = await prisma.contentItem.findUnique({ where: { id: params.id } });
  if (!item) return fail("item_not_found", `Item ${params.id} not found`, 404);
  return ok({
    ...item,
    publishedAt: item.publishedAt?.toISOString() ?? null,
    scheduledFor: item.scheduledFor?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    metadata: safeJson(item.metadata),
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  let body: PatchBody = {};
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }

  const item = await prisma.contentItem.findUnique({ where: { id: params.id } });
  if (!item) return fail("item_not_found", `Item ${params.id} not found`, 404);

  const data: Record<string, unknown> = {};
  if (typeof body.copyText === "string") data.copyText = body.copyText;
  if (typeof body.hashtags === "string") data.hashtags = body.hashtags;
  if (typeof body.status === "string") {
    if (!VALID_STATUSES.has(body.status)) {
      return fail("invalid_status", `status must be one of ${[...VALID_STATUSES].join(", ")}`, 400);
    }
    data.status = body.status;
  }
  if (body.scheduledFor === null) {
    data.scheduledFor = null;
  } else if (typeof body.scheduledFor === "string") {
    const d = new Date(body.scheduledFor);
    if (Number.isNaN(d.getTime())) {
      return fail("invalid_scheduled_for", "scheduledFor must be a valid ISO datetime or null", 400);
    }
    data.scheduledFor = d;
  }

  // Re-render flow: if caller passes variables (or rerender=true and item has
  // variables in metadata), re-run the template through Puppeteer and update
  // imagePath + metadata.variables.
  //
  // Canonical re-render path for the admin edit flow: we deliberately invoke
  // renderRegisteredTemplate in-process here (instead of POSTing to
  // /api/render) so the item update + image swap happen in a single
  // transaction and we can persist the merged variables back into the item's
  // metadata. /api/render remains the standalone one-off render endpoint.
  let newImagePath: string | null = null;
  if ((body.rerender || body.variables) && item.templateId && TEMPLATE_REGISTRY[item.templateId]) {
    try {
      const meta = safeJson(item.metadata) as Record<string, unknown>;
      const prevVars = (meta.variables as Record<string, unknown>) || {};
      const nextVars: Record<string, unknown> = { ...prevVars, ...(body.variables || {}) };
      // If copy/hashtags were edited and the template uses HEADLINE/CAPTION,
      // keep them in sync so the rendered PNG matches the new copy.
      if (typeof body.copyText === "string") {
        nextVars.CAPTION = body.copyText;
        if (!nextVars.HEADLINE_LOCKED) nextVars.HEADLINE = body.copyText.split("\n")[0].slice(0, 80);
      }
      const result = await renderRegisteredTemplate({
        templateId: item.templateId,
        variables: nextVars,
        batchId: item.batchId,
        language: (item.language === "it" ? "it" : "en"),
      });
      newImagePath = result.publicPath;
      data.imagePath = result.publicPath;
      data.metadata = JSON.stringify({ ...meta, variables: nextVars });
    } catch (e) {
      return fail("render_failed", (e as Error).message, 500);
    }
  }

  const updated = await prisma.contentItem.update({
    where: { id: params.id },
    data,
  });

  return ok({
    id: updated.id,
    status: updated.status,
    imagePath: updated.imagePath,
    copyText: updated.copyText,
    hashtags: updated.hashtags,
    rerendered: !!newImagePath,
  });
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
