import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type BundleStep = {
  templateId: string;
  label: string;
  width?: number;
  height?: number | null;
};

type Bundle = {
  id: string;
  name: string;
  description: string;
  language: "en" | "it" | "both" | "zh";
  tone: string;
  steps: BundleStep[];
};

function buildBundleNodesEdges(bundle: Bundle) {
  const colX = 280;
  const rowY = 140;
  const nodes: unknown[] = [
    {
      id: "n1",
      type: "TriggerManual",
      position: { x: 0, y: 0 },
      data: {
        label: "Concept",
        config: {
          concept: `Describe the ${bundle.name.toLowerCase()} (opponent, hero player, date, hook, etc.)`,
        },
      },
    },
    {
      id: "n2",
      type: "CopyAgent",
      position: { x: colX, y: 0 },
      data: {
        label: bundle.language === "zh" ? "Copy (CN)" : bundle.language === "both" ? "Copy EN+IT" : `Copy ${bundle.language.toUpperCase()}`,
        config: {
          language: bundle.language,
          tone: bundle.tone,
        },
      },
    },
  ];

  const edges: unknown[] = [{ id: "e0", source: "n1", target: "n2" }];

  bundle.steps.forEach((step, idx) => {
    const tplId = `t${idx + 1}`;
    const renderId = `r${idx + 1}`;
    const y = idx * rowY - ((bundle.steps.length - 1) * rowY) / 2;

    nodes.push({
      id: tplId,
      type: "HTMLTemplate",
      position: { x: colX * 2, y },
      data: {
        label: step.label,
        config: {
          templateId: step.templateId,
        },
      },
    });
    nodes.push({
      id: renderId,
      type: "PuppeteerRender",
      position: { x: colX * 3, y },
      data: {
        label: "Render PNG",
        config: {
          width: step.width ?? 1080,
          height: step.height ?? null,
          deviceScale: 2,
        },
      },
    });

    edges.push({ id: `e-cpy-${idx}`, source: "n2", target: tplId });
    edges.push({ id: `e-tpl-${idx}`, source: tplId, target: renderId });
  });

  return { nodes, edges };
}

const BUNDLES: Bundle[] = [
  {
    id: "bundle-match-day",
    name: "Match Day Bundle",
    description:
      "Pre-match through kickoff drop in EN+IT. Produces Instagram square + story countdown + Facebook event cover + Facebook wide post + X card + matchday email.",
    language: "both",
    tone: "sports-news",
    steps: [
      { templateId: "instagram/square-matchday", label: "IG Square — Matchday" },
      { templateId: "instagram/story-announce", label: "IG Story — Announce", width: 1080, height: 1920 },
      { templateId: "instagram/story-countdown", label: "IG Story — Countdown", width: 1080, height: 1920 },
      { templateId: "facebook/event-cover", label: "FB Event Cover", width: 1920, height: 1080 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/matchday", label: "Email — Matchday", width: 600 },
    ],
  },
  {
    id: "bundle-player-spotlight",
    name: "Player Spotlight Bundle",
    description:
      "Feature one player across the network in EN+IT. Produces Instagram square player + story player + stat card + quote card + X card + email newsletter section.",
    language: "both",
    tone: "feature-story",
    steps: [
      { templateId: "instagram/square-player", label: "IG Square — Player" },
      { templateId: "instagram/story-player", label: "IG Story — Player", width: 1080, height: 1920 },
      { templateId: "instagram/square-stat", label: "IG Square — Stat" },
      { templateId: "instagram/square-quote", label: "IG Square — Quote" },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/newsletter", label: "Email — Newsletter", width: 600 },
    ],
  },
  {
    id: "bundle-merch-drop",
    name: "Merch Drop Bundle",
    description:
      "Commerce-focused product launch in EN+IT. Produces ecommerce product drop + bundle promo + flash sale + Instagram square promo + Instagram story promo + X card.",
    language: "both",
    tone: "promotional",
    steps: [
      { templateId: "ecommerce/product-drop", label: "Ecom — Product Drop" },
      { templateId: "ecommerce/bundle-promo", label: "Ecom — Bundle Promo" },
      { templateId: "ecommerce/flash-sale", label: "Ecom — Flash Sale" },
      { templateId: "instagram/square-promo", label: "IG Square — Promo" },
      { templateId: "instagram/story-promo", label: "IG Story — Promo", width: 1080, height: 1920 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
    ],
  },
  {
    id: "bundle-china-market",
    name: "China Market Bundle",
    description:
      "Localized push for Weibo + Douyin audience. Produces Weibo CN square + Instagram CN square + matchday email (CN body). Copy is generated in Simplified Chinese.",
    language: "zh",
    tone: "sports-news",
    steps: [
      { templateId: "weibo/square-cn", label: "Weibo — Square CN" },
      { templateId: "instagram/square-cn", label: "IG Square — CN" },
      { templateId: "email/matchday", label: "Email — Matchday CN", width: 600 },
    ],
  },
  {
    id: "bundle-sponsor-activation",
    name: "Sponsor Activation Bundle",
    description:
      "Sponsorship deliverables in one go (EN+IT). Produces Instagram square promo + story promo + Facebook wide post + X card + email newsletter mention.",
    language: "both",
    tone: "promotional",
    steps: [
      { templateId: "instagram/square-promo", label: "IG Square — Sponsor" },
      { templateId: "instagram/story-promo", label: "IG Story — Sponsor", width: 1080, height: 1920 },
      { templateId: "facebook/post-wide", label: "FB — Wide Post", width: 1920, height: 1080 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/newsletter", label: "Email — Sponsor Mention", width: 600 },
    ],
  },
];

async function main() {
  console.log("Seeding Cagliari Content Engine database...");

  // Fix the original sample workflow: previous seed used "*Node" type names
  // that don't match the orchestrator's NodeType union, so runs silently no-op'd.
  // Reset it on every seed so existing rows pick up the fix.
  await prisma.workflow.upsert({
    where: { id: "seed-workflow-1" },
    update: {
      name: "Match Day — Sample",
      description:
        "Manual-triggered sample workflow that produces an Instagram square and an X card in EN + IT.",
      trigger: "manual",
      isActive: true,
      nodes: JSON.stringify([
        { id: "n1", type: "TriggerManual", position: { x: 0, y: 0 }, data: { label: "Concept" } },
        { id: "n2", type: "CopyAgent", position: { x: 280, y: 0 }, data: { label: "Copy EN/IT", config: { language: "both", tone: "sports-news" } } },
        { id: "t1", type: "HTMLTemplate", position: { x: 560, y: -80 }, data: { label: "IG Square", config: { templateId: "instagram/square-matchday" } } },
        { id: "r1", type: "PuppeteerRender", position: { x: 840, y: -80 }, data: { label: "Render PNG", config: { width: 1080, deviceScale: 2 } } },
        { id: "t2", type: "HTMLTemplate", position: { x: 560, y: 80 }, data: { label: "X Card", config: { templateId: "x/post-card" } } },
        { id: "r2", type: "PuppeteerRender", position: { x: 840, y: 80 }, data: { label: "Render PNG", config: { width: 1600, height: 900, deviceScale: 2 } } },
      ]),
      edges: JSON.stringify([
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "t1" },
        { id: "e3", source: "t1", target: "r1" },
        { id: "e4", source: "n2", target: "t2" },
        { id: "e5", source: "t2", target: "r2" },
      ]),
    },
    create: {
      id: "seed-workflow-1",
      name: "Match Day — Sample",
      description:
        "Manual-triggered sample workflow that produces an Instagram square and an X card in EN + IT.",
      trigger: "manual",
      isActive: true,
      nodes: JSON.stringify([]),
      edges: JSON.stringify([]),
    },
  });
  console.log("  Workflow: Match Day — Sample (fixed)");

  // Pre-built content bundles
  for (const b of BUNDLES) {
    const { nodes, edges } = buildBundleNodesEdges(b);
    await prisma.workflow.upsert({
      where: { id: b.id },
      update: {
        name: b.name,
        description: b.description,
        trigger: "manual",
        isActive: true,
        nodes: JSON.stringify(nodes),
        edges: JSON.stringify(edges),
      },
      create: {
        id: b.id,
        name: b.name,
        description: b.description,
        trigger: "manual",
        isActive: true,
        nodes: JSON.stringify(nodes),
        edges: JSON.stringify(edges),
      },
    });
    console.log(`  Bundle: ${b.name} (${b.steps.length} outputs)`);
  }

  // Templates (registry rows for the admin UI listing)
  const templates = [
    { id: "tpl-ig-square-player",  name: "Instagram Square — Player Feature", platform: "instagram", format: "square", htmlPath: "templates/instagram/square-player.html",  variables: ["HERO_IMAGE_URL", "HEADLINE", "SUBHEADLINE", "HEADLINE_SIZE", "STATS"] },
    { id: "tpl-tiktok-caption",    name: "TikTok — Caption Hook",             platform: "tiktok",    format: "story",  htmlPath: "templates/tiktok/caption-hook.html",       variables: ["HOOK_TEXT", "PLAYER_NAME"] },
    { id: "tpl-fb-wide",           name: "Facebook — Wide Post",              platform: "facebook",  format: "wide",   htmlPath: "templates/facebook/post-wide.html",        variables: ["HEADLINE", "SUBHEADLINE", "HERO_IMAGE_URL"] },
    { id: "tpl-x-card",            name: "X — Post Card",                     platform: "x",         format: "wide",   htmlPath: "templates/x/post-card.html",               variables: ["HEADLINE", "HERO_IMAGE_URL"] },
    { id: "tpl-weibo-square",      name: "Weibo — Square CN",                 platform: "weibo",     format: "square", htmlPath: "templates/weibo/square-cn.html",           variables: ["HEADLINE_CN", "HERO_IMAGE_URL"] },
    { id: "tpl-email-newsletter",  name: "Email — Newsletter",                platform: "email",     format: "email",  htmlPath: "templates/email/newsletter.html",          variables: ["SUBJECT", "PREHEADER", "BODY_HTML"] },
    { id: "tpl-ecom-product",      name: "Ecommerce — Product Drop",          platform: "ecommerce", format: "square", htmlPath: "templates/ecommerce/product-drop.html",    variables: ["PRODUCT_NAME", "PRICE", "HERO_IMAGE_URL"] },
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
    { id: "brand-logo-primary", type: "logo",  name: "Cagliari Club Crest", path: "/brand/cagliari-crest.svg", metadata: { format: "svg", primary: true } },
    { id: "brand-color-red",    type: "color", name: "Cagliari Red",        path: "#C8102E", metadata: { role: "primary",   hex: "#C8102E" } },
    { id: "brand-color-navy",   type: "color", name: "Cagliari Navy",       path: "#003087", metadata: { role: "secondary", hex: "#003087" } },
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
