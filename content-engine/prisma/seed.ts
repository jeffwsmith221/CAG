import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Cagliari Content Engine database...");

  // Sample Workflow
  const wf = await prisma.workflow.upsert({
    where: { id: "seed-workflow-1" },
    update: {},
    create: {
      id: "seed-workflow-1",
      name: "Match Day — Sample",
      description:
        "Manual-triggered sample workflow that produces an Instagram square and an X card in EN + IT.",
      trigger: "manual",
      isActive: true,
      nodes: JSON.stringify([
        { id: "n1", type: "TriggerManualNode", position: { x: 0, y: 0 }, data: { label: "Concept" } },
        { id: "n2", type: "CopyAgentNode", position: { x: 250, y: 0 }, data: { label: "Copy EN/IT" } },
        { id: "n3", type: "HTMLTemplateNode", position: { x: 500, y: 0 }, data: { label: "IG Square" } },
      ]),
      edges: JSON.stringify([
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3" },
      ]),
    },
  });
  console.log("  Workflow:", wf.name);

  // One Template per platform group
  const templates = [
    {
      id: "tpl-ig-square-player",
      name: "Instagram Square — Player Feature",
      platform: "instagram",
      format: "square",
      htmlPath: "templates/instagram/square-player.html",
      variables: ["HERO_IMAGE_URL", "HEADLINE", "SUBHEADLINE", "HEADLINE_SIZE", "STATS"],
    },
    {
      id: "tpl-tiktok-caption",
      name: "TikTok — Caption Hook",
      platform: "tiktok",
      format: "story",
      htmlPath: "templates/tiktok/caption-hook.html",
      variables: ["HOOK_TEXT", "PLAYER_NAME"],
    },
    {
      id: "tpl-fb-wide",
      name: "Facebook — Wide Post",
      platform: "facebook",
      format: "wide",
      htmlPath: "templates/facebook/post-wide.html",
      variables: ["HEADLINE", "SUBHEADLINE", "HERO_IMAGE_URL"],
    },
    {
      id: "tpl-x-card",
      name: "X — Post Card",
      platform: "x",
      format: "wide",
      htmlPath: "templates/x/post-card.html",
      variables: ["HEADLINE", "HERO_IMAGE_URL"],
    },
    {
      id: "tpl-weibo-square",
      name: "Weibo — Square CN",
      platform: "weibo",
      format: "square",
      htmlPath: "templates/weibo/square-cn.html",
      variables: ["HEADLINE_CN", "HERO_IMAGE_URL"],
    },
    {
      id: "tpl-email-newsletter",
      name: "Email — Newsletter",
      platform: "email",
      format: "email",
      htmlPath: "templates/email/newsletter.html",
      variables: ["SUBJECT", "PREHEADER", "BODY_HTML"],
    },
    {
      id: "tpl-ecom-product",
      name: "Ecommerce — Product Drop",
      platform: "ecommerce",
      format: "square",
      htmlPath: "templates/ecommerce/product-drop.html",
      variables: ["PRODUCT_NAME", "PRICE", "HERO_IMAGE_URL"],
    },
  ];

  for (const t of templates) {
    await prisma.template.upsert({
      where: { id: t.id },
      update: {},
      create: {
        id: t.id,
        name: t.name,
        platform: t.platform,
        format: t.format,
        htmlPath: t.htmlPath,
        variables: JSON.stringify(t.variables),
        language: "both",
        isActive: true,
      },
    });
  }
  console.log(`  Templates: ${templates.length}`);

  // Brand assets
  const assets = [
    {
      id: "brand-logo-primary",
      type: "logo",
      name: "Cagliari Club Crest",
      path: "/brand/cagliari-crest.svg",
      metadata: { format: "svg", primary: true },
    },
    {
      id: "brand-color-red",
      type: "color",
      name: "Cagliari Red",
      path: "#C8102E",
      metadata: { role: "primary", hex: "#C8102E" },
    },
    {
      id: "brand-color-navy",
      type: "color",
      name: "Cagliari Navy",
      path: "#003087",
      metadata: { role: "secondary", hex: "#003087" },
    },
  ];

  for (const a of assets) {
    await prisma.brandAsset.upsert({
      where: { id: a.id },
      update: {},
      create: {
        id: a.id,
        type: a.type,
        name: a.name,
        path: a.path,
        metadata: JSON.stringify(a.metadata),
      },
    });
  }
  console.log(`  Brand assets: ${assets.length}`);

  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
