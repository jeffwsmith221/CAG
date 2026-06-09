import { z } from "zod";
import { generateCopyWithCall } from "@/lib/agents/copyAgent";
import { CONTENT_INTENTS } from "@/lib/content/activityMap";
import { ok, fail } from "@/lib/response";

export const dynamic = "force-dynamic";

const inputSchema = z.object({
  concept: z.string().min(1, "concept is required"),
  platform: z.enum([
    "instagram",
    "tiktok",
    "facebook",
    "x",
    "weibo",
    "email",
    "video",
  ]),
  language: z.enum(["en", "it"]),
  tone: z.enum([
    "celebratory",
    "hype",
    "informative",
    "commercial",
    "respectful",
    "playful",
  ]),
  intent: z.enum(CONTENT_INTENTS).optional(),
  template: z
    .object({
      id: z.string().optional(),
      name: z.string().optional(),
      description: z.string().optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("invalid_json", "Request body must be valid JSON", 400);
  }

  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      "invalid_input",
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      400,
    );
  }

  try {
    const { result, call } = await generateCopyWithCall(parsed.data);
    return ok({ ...result, call });
  } catch (err) {
    return fail(
      "copy_failed",
      err instanceof Error ? err.message : "Copy generation failed",
      500,
    );
  }
}
