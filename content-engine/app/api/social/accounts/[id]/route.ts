import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH  /api/social/accounts/:id — update an account (rename, change profile,
 *        toggle active, set external id).
 * DELETE /api/social/accounts/:id — remove an account.
 */
interface PatchBody {
  displayName?: string;
  profile?: string;
  externalId?: string | null;
  active?: boolean;
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  let body: PatchBody = {};
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return fail("bad_request", "Invalid JSON body", 400);
  }

  const data: PatchBody = {};
  if (typeof body.displayName === "string") data.displayName = body.displayName.trim();
  if (typeof body.profile === "string") data.profile = body.profile.trim();
  if (body.externalId !== undefined) {
    data.externalId = body.externalId ? String(body.externalId).trim() : null;
  }
  if (typeof body.active === "boolean") data.active = body.active;

  try {
    const updated = await prisma.socialAccount.update({
      where: { id: params.id },
      data,
    });
    return ok({ id: updated.id, active: updated.active });
  } catch (e) {
    return fail("account_update_failed", (e as Error).message, 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await prisma.socialAccount.delete({ where: { id: params.id } });
    return ok({ id: params.id, deleted: true });
  } catch (e) {
    return fail("account_delete_failed", (e as Error).message, 500);
  }
}
