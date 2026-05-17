import { z } from "zod";
import { adaptContentWithCall } from "@/lib/agents/translationAgent";
import { ok, fail } from "@/lib/response";

export const dynamic = "force-dynamic";

const inputSchema = z.object({
  sourceText: z.string().min(1, "sourceText is required"),
  sourceLang: z.enum(["en", "it"]),
  targetLang: z.enum(["en", "it"]),
  contentType: z.string().min(1),
  platform: z.enum([
    "instagram",
    "tiktok",
    "facebook",
    "x",
    "weibo",
    "email",
    "video",
  ]),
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
    const { text, call } = await adaptContentWithCall(parsed.data);
    return ok({ text, call });
  } catch (err) {
    return fail(
      "translate_failed",
      err instanceof Error ? err.message : "Translation failed",
      500,
    );
  }
}
