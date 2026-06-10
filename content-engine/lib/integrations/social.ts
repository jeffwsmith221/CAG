/**
 * Legacy / separate-platform publishing.
 *
 * upload-post.com (see `uploadPost.ts` + `publishService.ts`) now covers the
 * ten mainstream networks. The two platforms upload-post does NOT cover —
 * Weibo and Email — keep their own stubbed path here.
 *
 * Each publish records a fake post id + timestamp and is gated on the matching
 * env token. When the token is missing we still return a stubbed result so
 * staff can exercise the publish flow end-to-end without real credentials —
 * the result is clearly labelled `stub: true`.
 */

import crypto from "crypto";
import type { SeparatePlatform } from "@/lib/integrations/platforms";

export type SocialPlatform = SeparatePlatform;

export interface PublishInput {
  itemId: string;
  platform: string;
  caption?: string | null;
  hashtags?: string | null;
  imageUrl?: string | null;
  videoUrl?: string | null;
  link?: string;
}

export interface PublishResult {
  platform: string;
  postId: string;
  url: string;
  publishedAt: string;
  stub: boolean;
  note?: string;
}

function fakeId(prefix: string, itemId: string): string {
  const hash = crypto
    .createHash("sha1")
    .update(`${prefix}:${itemId}:${Date.now()}`)
    .digest("hex")
    .slice(0, 12);
  return `${prefix}_${hash}`;
}

function hasToken(name: string): boolean {
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

async function publishStub(
  input: PublishInput,
  tokenEnv: string,
  urlBuilder: (postId: string) => string,
  prefix: string,
): Promise<PublishResult> {
  const tokenPresent = hasToken(tokenEnv);
  const postId = fakeId(prefix, input.itemId);
  const publishedAt = new Date().toISOString();
  const url = urlBuilder(postId);
  return {
    platform: input.platform,
    postId,
    url,
    publishedAt,
    stub: true,
    note: tokenPresent
      ? `${tokenEnv} is set but the real ${input.platform} client is not yet wired up — recording stub.`
      : `${tokenEnv} not set — recorded stub only.`,
  };
}

export function publishToWeibo(input: PublishInput): Promise<PublishResult> {
  return publishStub(
    input,
    "WEIBO_ACCESS_TOKEN",
    (id) => `https://weibo.com/cagliaricalcio/${id}`,
    "wb",
  );
}

export function publishToEmail(input: PublishInput): Promise<PublishResult> {
  return publishStub(
    input,
    "EMAIL_PROVIDER_API_KEY",
    (id) => `mailto:list?campaign=${id}`,
    "email",
  );
}

/**
 * Publish to a separate (non-upload-post) platform: weibo or email.
 * Throws on an unknown platform so callers fail loudly.
 */
export function publishSeparate(input: PublishInput): Promise<PublishResult> {
  if (input.platform === "weibo") return publishToWeibo(input);
  if (input.platform === "email") return publishToEmail(input);
  throw new Error(`publishSeparate: unsupported platform "${input.platform}"`);
}
