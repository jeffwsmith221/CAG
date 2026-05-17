import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1 as ok`;
    const dbOk = Array.isArray(result) && result[0]?.ok === 1;
    return ok({
      status: "ok",
      db: dbOk ? "connected" : "unreachable",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return fail(
      "db_unreachable",
      err instanceof Error ? err.message : "Database connectivity failed",
      503,
    );
  }
}
