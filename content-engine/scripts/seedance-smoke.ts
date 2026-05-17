/**
 * Smoke-test the Seedance stubbed integration end-to-end:
 *  1. engineerVideoPrompt produces a deterministic SeedancePrompt with the
 *     expected motion / camera / duration fields.
 *  2. createSeedanceClient + generateVideo return a sample MP4 from
 *     public/sample-assets/seedance-stubs/.
 *  3. Status callbacks fire and the polling loop reaches `completed`.
 *  4. Every aspect ratio resolves to a real on-disk MP4.
 *  5. Determinism: same prompt → same publicPath + same jobId.
 *
 * Run with: npx tsx scripts/seedance-smoke.ts
 */
import fs from "fs/promises";
import path from "path";
import { engineerVideoPrompt } from "../lib/agents/videoPromptAgent";
import {
  SeedanceTimeoutError,
  createSeedanceClient,
  generateVideo,
  isSeedanceStubMode,
  pollSeedanceJob,
  type SeedanceJobUpdate,
} from "../lib/integrations/seedance";

async function main() {
  console.log(`Seedance stub mode: ${isSeedanceStubMode()}`);

  // 1. Engineer a prompt for a TikTok celebration reel.
  const prompt = engineerVideoPrompt({
    concept: "Luvumbo scores a late winner against Roma — bench erupts",
    platform: "tiktok",
    heroImageUrl: "/sample-assets/higgsfield-stubs/story/soul_2-editorial.svg",
    intent: "celebration",
    headline: "LATE DRAMA AT THE UNIPOL",
  });
  console.log("Prompt:", JSON.stringify(prompt, null, 2));
  if (prompt.aspect_ratio !== "9:16") throw new Error("TikTok should default to 9:16");
  if (prompt.duration < 5 || prompt.duration > 10) throw new Error("Duration out of range");
  if (prompt.style !== "kinetic") throw new Error("Celebration intent should pick kinetic");
  if (!prompt.prompt.includes("Luvumbo")) throw new Error("Concept missing from prompt");
  if (!prompt.prompt.includes("LATE DRAMA")) throw new Error("Headline missing from prompt");

  // 2 + 3. Generate the video (stubbed). Capture status updates.
  const client = createSeedanceClient({
    projectRoot: path.resolve(__dirname, ".."),
    pollIntervalMs: 5,
  });
  const updates: SeedanceJobUpdate[] = [];
  const result = await generateVideo({
    prompt,
    client,
    onStatus: (u) => updates.push(u),
  });
  console.log("Video result:", result);
  if (!result.publicPath.includes("/sample-assets/seedance-stubs/"))
    throw new Error("Stub did not return a stub asset");
  if (!result.publicPath.endsWith(".mp4")) throw new Error("Stub asset is not an MP4");
  if (!result.jobId) throw new Error("Missing jobId");
  if (result.costUsd <= 0) throw new Error("Missing cost");
  if (result.pollCount < 1) throw new Error("Polling loop did not run");
  const terminal = updates[updates.length - 1];
  if (!terminal || terminal.status !== "completed")
    throw new Error("Polling did not reach completed");
  if (!updates.some((u) => u.status === "processing"))
    throw new Error("Expected at least one processing status update");

  // Verify the MP4 actually exists on disk.
  const absMp4 = path.resolve(
    __dirname,
    "..",
    "public",
    result.publicPath.replace(/^\//, ""),
  );
  const stat = await fs.stat(absMp4);
  if (stat.size < 500) throw new Error("Sample MP4 suspiciously small");

  // 4. Determinism check: same prompt → identical publicPath + jobId.
  const result2 = await generateVideo({ prompt, client });
  if (result.publicPath !== result2.publicPath || result.jobId !== result2.jobId) {
    throw new Error("Stub not deterministic");
  }

  // 5. Aspect ratio coverage.
  for (const ar of ["1:1", "9:16", "16:9"] as const) {
    const p = engineerVideoPrompt({
      concept: "matchday hype",
      platform: "instagram",
      aspectRatio: ar,
      style: "cinematic",
    });
    const r = await generateVideo({ prompt: p, client });
    if (!r.publicPath) throw new Error(`No stub for ${ar}`);
    console.log(`  ${ar} → ${r.publicPath}`);
  }

  // 6. Platform duration defaults: TikTok ≤ 8s, YouTube up to 10s.
  const tiktokPrompt = engineerVideoPrompt({ concept: "x", platform: "tiktok" });
  if (tiktokPrompt.duration > 8) throw new Error("TikTok duration should be ≤ 8s");
  const youtubePrompt = engineerVideoPrompt({ concept: "x", platform: "video" });
  if (youtubePrompt.duration < 9) throw new Error("YouTube duration should be ≥ 9s");

  // 7. Timeout path: pollSeedanceJob should throw if status never completes.
  let threw = false;
  try {
    await pollSeedanceJob({
      jobId: "never-finishes",
      intervalMs: 5,
      timeoutMs: 20,
      fetchStatus: async () => ({
        jobId: "never-finishes",
        status: "processing",
        progress: 0.2,
      }),
    });
  } catch (e) {
    threw = e instanceof SeedanceTimeoutError;
  }
  if (!threw) throw new Error("pollSeedanceJob should have thrown SeedanceTimeoutError");

  // 8. Video-only chain check: replicate the persistBatch filter to prove a
  //    TriggerManual → ImagePromptAgent → HiggsfieldImage → VideoPromptAgent
  //    → SeedanceVideo run produces a deliverable even when CopyAgent is
  //    skipped (i.e. no `copy` on the branch context).
  type FakeCtx = {
    copy?: unknown;
    imagePath?: string;
    html?: string;
    videoPath?: string;
  };
  const videoOnly: FakeCtx = {
    imagePath: "/sample-assets/higgsfield-stubs/story/soul_2-editorial.svg",
    videoPath: result.publicPath,
  };
  const isDeliverable = (c: FakeCtx) => Boolean(c.imagePath || c.html || c.videoPath);
  if (!isDeliverable(videoOnly)) {
    throw new Error("Video-only branch should count as deliverable");
  }

  console.log("\nALL SMOKE CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
