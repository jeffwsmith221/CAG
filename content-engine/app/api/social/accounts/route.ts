import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { isUploadPostPlatform } from "@/lib/integrations/platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET  /api/social/accounts — list connected upload-post accounts.
 * POST /api/social/accounts — create a new account.
 *
 * An account maps an upload-post platform to an upload-post *profile* (the
 * `user` param) plus any extra id the network needs (Facebook page id,
 * Pinterest board id, Reddit subreddit).
 */
export async function GET() {
  try {
    const accounts = await prisma.socialAccount.findMany({
      orderBy: [{ platform: "asc" }, { createdAt: "asc" }],
    });
    return ok(
      accounts.map((a) => ({
        id: a.id,
        platform: a.platform,
        displayName: a.displayName,
        profile: a.profile,
        externalId: a.externalId,
        active: a.active,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
    );
  } catch (e) {
    return fail("accounts_list_failed", (e as Error).message, 500);
  }
}

interface CreateBody {
  platform?: string;
  displayName?: string;
  profile?: string;
  externalId?: string | null;
  active?: boolean;
}

export async function POST(req: NextRequest) {
  let body: CreateBody = {};
  try {
    body = (await req.json()) as CreateBody;
  } catch {
    return fail("bad_request", "Invalid JSON body", 400);
  }

  const platform = (body.platform ?? "").trim();
  const displayName = (body.displayName ?? "").trim();
  const profile = (body.profile ?? "").trim();
  const externalId = (body.externalId ?? "")?.toString().trim() || null;

  if (!isUploadPostPlatform(platform)) {
    return fail("invalid_platform", `Unsupported upload-post platform: ${platform}`, 400);
  }
  if (!displayName) return fail("missing_field", "displayName is required", 400);
  if (!profile) return fail("missing_field", "profile is required", 400);

  try {
    const account = await prisma.socialAccount.create({
      data: {
        platform,
        displayName,
        profile,
        externalId,
        active: body.active ?? true,
      },
    });
    return ok({ id: account.id }, { status: 201 });
  } catch (e) {
    return fail("account_create_failed", (e as Error).message, 500);
  }
}
