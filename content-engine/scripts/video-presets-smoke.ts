/**
 * Smoke-test the video template library (Task #32). For every motion preset in
 * lib/content/videoPresets.ts, across every aspect ratio it declares:
 *
 *  1. videoPromptInputForPreset → engineerVideoPrompt yields a SeedancePrompt
 *     whose aspect / style / motion / camera / duration match the preset.
 *  2. The preset's intent is carried into the prompt body (subject clause).
 *  3. generateVideo (stub mode) returns a real on-disk MP4 of the correct
 *     aspect folder + style filename, i.e. a stored videoPath.
 *
 * Run with: npx tsx scripts/video-presets-smoke.ts
 */
import fs from "fs/promises";
import path from "path";
import { engineerVideoPrompt } from "../lib/agents/videoPromptAgent";
import {
  createSeedanceClient,
  generateVideo,
  isSeedanceStubMode,
} from "../lib/integrations/seedance";
import {
  listVideoPresets,
  videoPromptInputForPreset,
} from "../lib/content/videoPresets";

const ASPECT_FOLDER: Record<string, string> = {
  "1:1": "square",
  "9:16": "portrait",
  "16:9": "wide",
};

function clampDuration(d: number): number {
  return Math.min(10, Math.max(5, Math.round(d)));
}

async function main() {
  console.log(`Seedance stub mode: ${isSeedanceStubMode()}`);
  const presets = listVideoPresets();
  if (presets.length !== 9) {
    throw new Error(`Expected 9 presets, found ${presets.length}`);
  }

  const client = createSeedanceClient({
    projectRoot: path.resolve(__dirname, ".."),
    pollIntervalMs: 5,
  });

  let checks = 0;
  for (const preset of presets) {
    if (preset.aspects.length === 0) {
      throw new Error(`Preset ${preset.id} declares no aspects`);
    }
    for (const aspect of preset.aspects) {
      const input = videoPromptInputForPreset(preset, {
        concept: `${preset.name} verification`,
        heroImageUrl: "/sample-assets/higgsfield-stubs/story/soul_2-editorial.svg",
        aspectRatio: aspect,
      });
      const prompt = engineerVideoPrompt(input);

      // 1. Prompt fields reflect the preset.
      if (prompt.aspect_ratio !== aspect) {
        throw new Error(
          `${preset.id} @ ${aspect}: aspect_ratio = ${prompt.aspect_ratio}`,
        );
      }
      if (prompt.style !== preset.style) {
        throw new Error(
          `${preset.id} @ ${aspect}: style ${prompt.style} != ${preset.style}`,
        );
      }
      if (prompt.motion !== preset.motion) {
        throw new Error(
          `${preset.id} @ ${aspect}: motion ${prompt.motion} != ${preset.motion}`,
        );
      }
      if (prompt.cameraMove !== preset.cameraMove) {
        throw new Error(
          `${preset.id} @ ${aspect}: camera ${prompt.cameraMove} != ${preset.cameraMove}`,
        );
      }
      if (prompt.duration !== clampDuration(preset.duration)) {
        throw new Error(
          `${preset.id} @ ${aspect}: duration ${prompt.duration} != ${clampDuration(preset.duration)}`,
        );
      }

      // 2. Intent is carried into the prompt body.
      if (!prompt.prompt.includes("Cagliari Calcio")) {
        throw new Error(`${preset.id}: prompt missing brand subject`);
      }

      // 3. Stub render returns a stored MP4 of the right aspect + style.
      const result = await generateVideo({ prompt, client });
      const folder = ASPECT_FOLDER[aspect];
      const expected = `/sample-assets/seedance-stubs/${folder}/${preset.style}.mp4`;
      if (result.publicPath !== expected) {
        throw new Error(
          `${preset.id} @ ${aspect}: videoPath ${result.publicPath} != ${expected}`,
        );
      }
      const absMp4 = path.resolve(
        __dirname,
        "..",
        "public",
        result.publicPath.replace(/^\//, ""),
      );
      const stat = await fs.stat(absMp4);
      if (stat.size < 500) {
        throw new Error(`${preset.id} @ ${aspect}: stub MP4 suspiciously small`);
      }

      checks += 1;
      console.log(
        `  ✓ ${preset.id.padEnd(18)} ${aspect.padEnd(5)} → ${result.publicPath} ` +
          `(${prompt.style}/${prompt.motion}/${prompt.cameraMove}/${prompt.duration}s)`,
      );
    }
  }

  console.log(`\nALL ${checks} PRESET×ASPECT CHECKS PASSED (${presets.length} presets)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
