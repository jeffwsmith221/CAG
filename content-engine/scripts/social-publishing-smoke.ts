/**
 * Smoke-test the social publishing system without touching the network or DB:
 *
 *  A. upload-post dispatch path (stub + real-mode boundary):
 *     1. With DAIS01 absent → isUploadPostStubMode() is true, dispatch returns
 *        stub:true and a tracked status; getUploadStatus treats stub jobs as
 *        published. No network call happens.
 *     2. Real-mode boundary: getApiKey() drives stub mode — when a key would be
 *        present the client is NOT in stub mode (asserted via the documented
 *        contract, since we never inject a real key here).
 *
 *  B. Social Marketing Agent deterministic stub planner (buildStubPlan):
 *     3. Same input → identical plan (deterministic except absolute timestamps).
 *     4. Honours maxPosts clamp (3..14), platform restriction, and round-robins
 *        across the requested platforms.
 *     5. Anchors posts to candidate item / research ids when provided, and
 *        synthesizes generic brand posts when there are no candidates.
 *
 * Run with: npx tsx scripts/social-publishing-smoke.ts
 */
import {
  getApiKey,
  isUploadPostStubMode,
  uploadText,
  getUploadStatus,
} from "../lib/integrations/uploadPost";
import {
  buildStubPlan,
  type CandidateConcept,
  type CandidateItem,
} from "../lib/agents/socialMarketingAgent";
import {
  PUBLISHABLE_PLATFORMS,
  isPublishablePlatform,
  type PublishablePlatform,
} from "../lib/integrations/platforms";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
}

async function testUploadDispatch() {
  console.log("\n[A] upload-post dispatch path");
  const key = getApiKey();
  const stub = isUploadPostStubMode();
  console.log(`  DAIS01 present: ${key ? "yes" : "no"} → stub mode: ${stub}`);

  // The documented contract: stub mode is exactly "no key configured".
  assert(stub === !key, "stub mode must equal absence of DAIS01");

  if (stub) {
    // 1. Stub dispatch returns a fake-but-shaped result and never throws.
    const res = await uploadText({
      user: "smoke-profile",
      platforms: ["x"],
      caption: "Forza Casteddu! (smoke test)",
    });
    assert(res.stub === true, "stub dispatch must flag stub:true");
    assert(
      res.requestId != null || res.jobId != null,
      "stub dispatch must return a trackable id",
    );
    console.log(`  stub dispatch → status=${res.status} id=${res.requestId ?? res.jobId}`);

    // getUploadStatus treats any tracked stub job as already published.
    const status = await getUploadStatus({ requestId: res.requestId ?? "stub" });
    assert(status.stub === true, "stub status must flag stub:true");
    assert(status.status === "published", "stub status must resolve to published");
    assert(status.error === null, "stub status must not carry an error");
    console.log(`  stub status → ${status.status}`);
  } else {
    // Real-mode boundary: we never inject a real key in the smoke test, so if
    // we reach here something configured DAIS01. Just assert the boundary holds
    // — real dispatch must NOT be stubbed.
    console.log("  DAIS01 present — skipping live network dispatch in smoke test.");
  }
}

function testStubPlanner() {
  console.log("\n[B] social marketing agent deterministic stub planner");

  const items: CandidateItem[] = [
    {
      id: "item-1",
      platform: "instagram",
      language: "en",
      copyText: "Matchday is here — Rossoblù ready at the Unipol Domus.",
      hashtags: "#ForzaCasteddu",
      status: "approved",
      hasMedia: true,
    },
    {
      id: "item-2",
      platform: "tiktok",
      language: "en",
      copyText: "Behind the scenes from training.",
      hashtags: null,
      status: "ready",
      hasMedia: false,
    },
  ];
  const concepts: CandidateConcept[] = [
    {
      id: "research-1",
      topic: "Anniversary of the 1970 Scudetto",
      data: JSON.stringify({ angle: "Nostalgia drop", hashtags: ["#Scudetto1970"] }),
    },
  ];

  const ctx = {
    maxPosts: 6,
    horizonDays: 7,
    platforms: ["instagram", "tiktok", "x"] as PublishablePlatform[],
  };

  // 3. Determinism: identical input → identical plan (ignoring absolute dates).
  const a = buildStubPlan(ctx, items, concepts);
  const b = buildStubPlan(ctx, items, concepts);
  const strip = (p: ReturnType<typeof buildStubPlan>) =>
    p.posts.map(({ scheduledFor, ...rest }) => rest);
  assert(
    JSON.stringify(strip(a)) === JSON.stringify(strip(b)),
    "stub planner must be deterministic for identical input",
  );
  assert(a.rationale === b.rationale, "stub rationale must be deterministic");
  console.log(`  deterministic: ${a.posts.length} posts, stable across runs`);

  // 4. maxPosts clamp + platform restriction + round-robin.
  assert(a.posts.length === 6, "should produce exactly maxPosts (6) posts");
  for (const p of a.posts) {
    assert(ctx.platforms.includes(p.platform), `platform ${p.platform} must be in restriction`);
    assert(isPublishablePlatform(p.platform), "platform must be publishable");
  }
  // Round-robin: first three posts cycle through the three requested platforms.
  assert(a.posts[0].platform === "instagram", "slot 0 → instagram");
  assert(a.posts[1].platform === "tiktok", "slot 1 → tiktok");
  assert(a.posts[2].platform === "x", "slot 2 → x");
  console.log(`  round-robin order: ${a.posts.slice(0, 3).map((p) => p.platform).join(" → ")}`);

  // clamp: maxPosts below 3 floors to 3, above 14 ceils to 14.
  assert(buildStubPlan({ ...ctx, maxPosts: 1 }, items, concepts).posts.length === 3, "clamp floor 3");
  assert(buildStubPlan({ ...ctx, maxPosts: 99 }, items, concepts).posts.length === 14, "clamp ceil 14");

  // 5a. Anchors to candidate ids.
  const anchored = a.posts.find((p) => p.itemId === "item-1" || p.researchId === "research-1");
  assert(anchored, "plan must anchor at least one post to a candidate item/research id");

  // 5b. No candidates → synthesized generic brand posts (no dangling ids).
  const generic = buildStubPlan(
    { maxPosts: 4, platforms: ["facebook"] as PublishablePlatform[] },
    [],
    [],
  );
  assert(generic.posts.length === 4, "generic plan honours maxPosts");
  assert(
    generic.posts.every((p) => p.itemId === null && p.researchId === null),
    "generic posts must not reference non-existent candidates",
  );
  assert(
    generic.posts.every((p) => p.caption.length > 0),
    "generic posts must have a caption",
  );
  console.log(`  generic fallback: ${generic.posts.length} brand posts, no dangling ids`);
}

async function main() {
  console.log(`Publishable platforms: ${PUBLISHABLE_PLATFORMS.join(", ")}`);
  await testUploadDispatch();
  testStubPlanner();
  console.log("\nALL SOCIAL PUBLISHING SMOKE CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
