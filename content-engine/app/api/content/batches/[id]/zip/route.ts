import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail } from "@/lib/response";
import archiver from "archiver";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const batch = await prisma.contentBatch.findUnique({
    where: { id: params.id },
    include: {
      items: {
        where: { status: { in: ["approved", "published"] } },
      },
    },
  });
  if (!batch) return fail("batch_not_found", `Batch ${params.id} not found`, 404);
  if (batch.items.length === 0) {
    return fail(
      "no_approved_items",
      "No approved items in this batch to download. Approve items first.",
      400,
    );
  }

  const projectRoot = path.resolve(process.cwd());
  const archive = archiver("zip", { zlib: { level: 9 } });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      archive.on("data", (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
      archive.on("end", () => controller.close());
      archive.on("warning", (err) => {
        // ENOENT is normal when an item's file is missing; record metadata in JSON instead.
        if ((err as { code?: string }).code !== "ENOENT") {
          controller.error(err);
        }
      });
      archive.on("error", (err) => controller.error(err));

      const manifest: unknown[] = [];
      for (const item of batch.items) {
        manifest.push({
          id: item.id,
          platform: item.platform,
          language: item.language,
          status: item.status,
          imagePath: item.imagePath,
          videoPath: item.videoPath,
          copyText: item.copyText,
          hashtags: item.hashtags,
        });
        if (item.imagePath) {
          const abs = path.join(projectRoot, "public", item.imagePath.replace(/^\//, ""));
          if (fs.existsSync(abs)) {
            const safeName = `${item.platform}_${item.language}_${item.id}.png`;
            archive.file(abs, { name: safeName });
          }
        }
      }
      archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });
      archive.finalize().catch((err) => controller.error(err));
    },
    cancel() {
      try {
        archive.abort();
      } catch {
        /* ignore */
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="batch-${batch.id}-approved.zip"`,
      "cache-control": "no-store",
    },
  });
}
