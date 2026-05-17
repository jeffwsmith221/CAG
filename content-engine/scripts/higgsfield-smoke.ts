/**
 * Smoke-test the Higgsfield stubbed integration end-to-end:
 *  1. ImagePromptAgent → HiggsfieldImage produces a sample HERO_IMAGE_URL.
 *  2. The URL flows into HTMLTemplate → PuppeteerRender and a real PNG is
 *     produced with the AI image baked in as the hero.
 *
 * Run with: npx tsx scripts/higgsfield-smoke.ts
 */
import fs from "fs/promises";
import path from "path";
import { engineerImagePrompt } from "../lib/agents/imagePromptAgent";
import {
  createHiggsfieldClient,
  generateContentImage,
  isHiggsfieldStubMode,
} from "../lib/integrations/higgsfield";
import { renderRegisteredTemplate } from "../lib/render/puppeteer";

async function main() {
  console.log(`Higgsfield stub mode: ${isHiggsfieldStubMode()}`);

  // 1. Engineer a prompt for a player feature on Instagram square.
  const prompt = engineerImagePrompt({
    concept: "Luvumbo scores a late winner against Roma",
    platform: "instagram",
    playerEntity: { name: "Zito Luvumbo", role: "winger", number: "77" },
    style: "editorial",
    aspectRatio: "1:1",
  });
  console.log("Prompt:", JSON.stringify(prompt, null, 2));
  if (prompt.model !== "soul_2") throw new Error("Expected soul_2 for player");
  if (!prompt.prompt.includes("Luvumbo")) throw new Error("Player name missing");

  // 2. Generate the image (stubbed).
  const client = createHiggsfieldClient({
    projectRoot: path.resolve(__dirname, ".."),
  });
  const result = await generateContentImage(prompt, client);
  console.log("Image result:", result);
  if (!result.publicPath.includes("/sample-assets/higgsfield-stubs/"))
    throw new Error("Stub did not return a stub asset");
  if (!result.jobId) throw new Error("Missing jobId");
  if (result.costUsd <= 0) throw new Error("Missing cost");

  // Determinism check: same prompt → same publicPath + same jobId.
  const result2 = await generateContentImage(prompt, client);
  if (result.publicPath !== result2.publicPath || result.jobId !== result2.jobId) {
    throw new Error("Stub not deterministic");
  }

  // 3. Render the player template with the AI hero image.
  const rendered = await renderRegisteredTemplate({
    templateId: "instagram/square-player",
    language: "en",
    batchId: "_smoke_higgsfield",
    variables: {
      HERO_IMAGE_URL: result.publicPath,
      HEADLINE: "ZITO LUVUMBO",
      LABEL_TEXT: "PLAYER SPOTLIGHT",
      SUBHEADLINE: "A late winner straight off the bench.",
      PLAYER_NUMBER: "77",
    },
  });
  console.log("Rendered:", rendered.publicPath);
  const stat = await fs.stat(rendered.absolutePath);
  if (stat.size < 1000) throw new Error("Rendered PNG suspiciously small");

  // 4. Aspect ratio coverage: make sure every ratio resolves to an asset.
  for (const ar of ["1:1", "9:16", "16:9", "4:5"] as const) {
    const p = engineerImagePrompt({
      concept: "matchday hype",
      platform: "instagram",
      aspectRatio: ar,
      style: "graphic",
    });
    const r = await generateContentImage(p, client);
    if (!r.publicPath) throw new Error(`No stub for ${ar}`);
    console.log(`  ${ar} → ${r.publicPath}`);
  }

  console.log("\nALL SMOKE CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
