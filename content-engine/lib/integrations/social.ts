/**
 * Social publishing stubs.
 *
 * Each `publishTo*` function records a fake post id + timestamp into
 * `ContentItem.metadata.publish.<platform>` and is gated on the matching
 * env token. When the token is missing we still return a stubbed result so
 * staff can exercise the publish flow end-to-end without real credentials —
 * the result is clearly labelled `stub: true`.
 *
 * Swapping a stub for a real API client is a per-platform implementation
 * detail: replace the body of the corresponding `publish*` with the SDK
 * call and keep the same return shape so the orchestrator + scheduler
 * worker don't need to change.
 */

import crypto from "crypto";

export type SocialPlatform =
  | "instagram"
  | "facebook"
  | "x"
  | "weibo"
  | "email";

export interface PublishInput {
  itemId: string;
  platform: SocialPlatform;
  caption?: string;
  hashtags?: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  link?: string;
}

export interface PublishResult {
  platform: SocialPlatform;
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
  const stub = !hasToken(tokenEnv);
  const postId = fakeId(prefix, input.itemId);
  const publishedAt = new Date().toISOString();
  const url = urlBuilder(postId);
  if (!stub) {
    // Real API wiring goes here. For now we still produce a stub result and
    // attach a note explaining that a token was present but no real client
    // is wired up yet.
    return {
      platform: input.platform,
      postId,
      url,
      publishedAt,
      stub: true,
      note: `${tokenEnv} is set but the real ${input.platform} client is not yet wired up — recording stub.`,
    };
  }
  return {
    platform: input.platform,
    postId,
    url,
    publishedAt,
    stub: true,
    note: `${tokenEnv} not set — recorded stub only.`,
  };
}

export function publishToInstagram(input: PublishInput): Promise<PublishResult> {
  return publishStub(
    input,
    "INSTAGRAM_ACCESS_TOKEN",
    (id) => `https://www.instagram.com/p/${id}/`,
    "ig",
  );
}

export function publishToFacebook(input: PublishInput): Promise<PublishResult> {
  return publishStub(
    input,
    "FACEBOOK_ACCESS_TOKEN",
    (id) => `https://www.facebook.com/cagliaricalcio/posts/${id}`,
    "fb",
  );
}

export function publishToX(input: PublishInput): Promise<PublishResult> {
  return publishStub(
    input,
    "TWITTER_API_KEY",
    (id) => `https://x.com/cagliaricalcio/status/${id}`,
    "x",
  );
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

const PUBLISHERS: Record<
  SocialPlatform,
  (input: PublishInput) => Promise<PublishResult>
> = {
  instagram: publishToInstagram,
  facebook: publishToFacebook,
  x: publishToX,
  weibo: publishToWeibo,
  email: publishToEmail,
};

/**
 * Resolve the right publisher for a platform string from the DB.
 * `tiktok` is folded onto the Instagram publisher because it shares the
 * same Meta Business publishing rail in practice; if a dedicated TikTok
 * client gets wired up later, add it here.
 */
export function getPublisher(
  platform: string,
): ((input: PublishInput) => Promise<PublishResult>) | null {
  if (platform === "tiktok") return PUBLISHERS.instagram;
  if (platform in PUBLISHERS) return PUBLISHERS[platform as SocialPlatform];
  return null;
}

export const SUPPORTED_PLATFORMS: SocialPlatform[] = [
  "instagram",
  "facebook",
  "x",
  "weibo",
  "email",
];
