// lib/agents/content-brief.js — generates platform-specific post briefs from
// the match calendar + entity profiles. Output is queued as pending_change
// rows of type 'content_posts' (drafts) for staff approval before publishing.
const ai = require('../ai-provider');

module.exports = {
  key: 'content_brief',
  label: 'Content Brief Agent',
  wfNum: 'WF-07',
  schedule: '@daily',
  description: 'Generates platform-specific post briefs from match calendar + entity profiles.',
  inputSchema: {
    type: 'object',
    properties: {
      platforms: { type: 'array', items: { type: 'string' } },
      entityIds: { type: 'array', items: { type: 'string' } },
      match:     { type: 'string' },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['posts','count'],
    properties: {
      count: { type: 'integer', minimum: 0 },
      posts: {
        type: 'array',
        items: {
          type: 'object', required: ['platform','title'],
          properties: {
            platform: { type: 'string', enum: ['instagram','tiktok','youtube','x','facebook'] },
            title:    { type: 'string', minLength: 1, maxLength: 200 },
            body:     { type: 'string' },
          },
        },
      },
    },
  },
  async run(ctx, input = {}) {
    const platforms = (input.platforms && input.platforms.length)
      ? input.platforms
      : ['instagram','tiktok','youtube','x'];
    const entityIds = input.entityIds || null;

    // Pull a few top entities (or specified ones)
    const entityRows = entityIds
      ? ctx.db.prepare(`SELECT * FROM dashboard_entities WHERE id IN (${entityIds.map(()=>'?').join(',')})`).all(...entityIds)
      : ctx.db.prepare(`SELECT * FROM dashboard_entities WHERE COALESCE(archived,0)=0 AND active=1 ORDER BY ig DESC LIMIT 4`).all();
    if (!entityRows.length) {
      ctx.warn('No active entities found, nothing to brief.');
      return { output: { posts: [] } };
    }

    const matchContext = input.match || 'Next Serie A fixture this weekend';
    const sys = `You are the head of digital content for Cagliari Calcio (Serie A). Write short, on-brand post briefs.
Tone: confident, warm, Sardinian pride, multilingual.
Return STRICT JSON: { "posts": [ { "platform": "instagram|tiktok|youtube|x", "entity_id": "...", "title": "...", "body": "...", "cta": "...", "hashtags": ["..."] } ] }`;
    const user = `Match context: ${matchContext}
Generate ${platforms.length * Math.min(entityRows.length, 3)} post briefs.
Cover these platforms: ${platforms.join(', ')}.
Pair them with these entities (id — name — position):
${entityRows.slice(0, 3).map(e => `- ${e.id} — ${e.name} — ${e.pos || e.type}`).join('\n')}
Keep bodies under 280 chars for x, and concise for video platforms (script outline).`;

    let posts = [];
    let tokensIn = 0, tokensOut = 0, cost = 0, model = null;
    try {
      const r = await ai.chat({ system: sys, user, json: true, temperature: 0.6, maxTokens: 1400 });
      tokensIn = r.tokensIn; tokensOut = r.tokensOut; cost = r.costUsd; model = r.model;
      posts = Array.isArray(r.parsed?.posts) ? r.parsed.posts : [];
      ctx.log(`Generated ${posts.length} briefs`, { model: r.model });
    } catch (e) {
      // Deterministic fallback so the workflow surface still has output to show.
      ctx.warn(`AI unavailable, using template fallback: ${e.message}`);
      for (const e2 of entityRows.slice(0, 2)) {
        for (const p of platforms.slice(0, 2)) {
          posts.push({
            platform: p, entity_id: e2.id,
            title: `${e2.name} — matchday energy`,
            body: `[Draft] Spotlight on ${e2.name} ahead of ${matchContext}.`,
            cta: 'Forza Cagliari', hashtags: ['ForzaCasteddu','SerieA'],
          });
        }
      }
    }

    // Queue every brief as a draft content_posts row awaiting approval.
    for (const p of posts) {
      ctx.proposeChange({
        resource_type: 'content_posts',
        action: 'create',
        payload: {
          platform: p.platform || 'instagram',
          title:    String(p.title || '').slice(0, 200),
          views: '0', likes: '0', comments: '0', shares: '0',
          eng: 0,
          player: p.entity_id || null,
          sort_order: 999,
        },
        summary: `${(p.platform || '').toUpperCase()} brief: ${String(p.title || '').slice(0, 80)}`,
      });
    }

    return { output: { posts, count: posts.length }, tokensIn, tokensOut, costUsd: cost, model };
  },
};
