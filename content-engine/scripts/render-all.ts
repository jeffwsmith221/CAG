/**
 * Render EVERY registered template with its sample variables to confirm zero
 * render errors and correct asset resolution. Also asserts the activity map
 * references no template id that is missing from the registry.
 *
 * Run with: npx tsx scripts/render-all.ts
 */
import path from "path";
import { renderRegisteredTemplate, TEMPLATE_REGISTRY } from "../lib/render/puppeteer";
import { SAMPLE_VARIABLES, sampleLanguageFor } from "../lib/templates/samples";
import { findUnmappedTemplateIds } from "../lib/content/activityMap";

async function main() {
  const projectRoot = path.resolve(__dirname, "..");
  const batchId = "_verify";
  const filters = process.argv.slice(2);
  const allIds = Object.keys(TEMPLATE_REGISTRY);
  const ids = filters.length ? allIds.filter((id) => filters.some((f) => id.includes(f))) : allIds;
  console.log(`[render:all] rendering ${ids.length} templates → public/generated/${batchId}/`);

  let failures = 0;
  let missingSamples = 0;

  for (const id of ids) {
    const sample = SAMPLE_VARIABLES[id];
    if (!sample) {
      console.error(`  ! ${id.padEnd(30)} NO SAMPLE_VARIABLES`);
      missingSamples += 1;
      continue;
    }
    const start = Date.now();
    try {
      const result = await renderRegisteredTemplate({
        templateId: id,
        variables: sample,
        batchId,
        language: sampleLanguageFor(id),
        projectRoot,
      });
      console.log(
        `  ✓ ${id.padEnd(30)} ${result.width}x${result.height ?? "auto"}  ${Date.now() - start}ms`,
      );
    } catch (err) {
      console.error(`  ✗ ${id.padEnd(30)} ${err instanceof Error ? err.message : err}`);
      failures += 1;
    }
  }

  const unmapped = findUnmappedTemplateIds();
  if (unmapped.length) {
    console.error(`\n[render:all] activity map references missing templates: ${unmapped.join(", ")}`);
  }

  console.log(
    `\n[render:all] done — ${ids.length - failures - missingSamples}/${ids.length} ok, ` +
      `${failures} render failures, ${missingSamples} missing samples, ${unmapped.length} unmapped activities.`,
  );
  if (failures || missingSamples || unmapped.length) process.exit(1);
}

main().catch((err) => {
  console.error("[render:all] fatal:", err);
  process.exit(1);
});
