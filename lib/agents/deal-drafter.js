// lib/agents/deal-drafter.js — turns brand + entity + budget into a deal
// proposal queued in the approval queue.
const ai = require('../ai-provider');
module.exports = {
  key: 'deal_drafter',
  label: 'Deal Drafter Agent',
  wfNum: 'WF-10',
  schedule: null,
  description: 'Drafts a structured commercial deal from brand + entity + budget; queues it for approval.',
  inputSchema: {
    type: 'object',
    required: ['brand_id','budget'],
    properties: {
      brand_id:   { type: 'string', minLength: 1 },
      entity_ids: { type: 'array', items: { type: 'string' } },
      budget:     { type: ['number','string'] },
      platform:   { type: ['string','null'] },
      deal_type:  { type: ['string','null'] },
      split_type: { type: ['string','null'] },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['pending_change_id','title'],
    properties: {
      pending_change_id: { type: 'string', minLength: 1 },
      title:             { type: 'string', minLength: 1 },
    },
  },
  async run(ctx, input = {}) {
    const { brand_id, entity_ids = [], budget, platform, deal_type, split_type = '4060' } = input;
    if (!brand_id || !budget) throw new Error('brand_id and budget are required');
    const brand = ctx.db.prepare('SELECT * FROM brands WHERE id=?').get(brand_id);
    if (!brand) throw new Error(`unknown brand: ${brand_id}`);
    const entities = entity_ids.length
      ? ctx.db.prepare(`SELECT * FROM dashboard_entities WHERE id IN (${entity_ids.map(()=>'?').join(',')})`).all(...entity_ids)
      : [];

    let title = `${brand.name} × Cagliari — ${platform || 'multi-platform'} ${deal_type || 'sponsored content'}`;
    let notes = `Proposed budget €${Number(budget).toLocaleString()}. Split ${split_type}. ` +
                `Entities: ${entities.map(e => e.name).join(', ') || 'club'}.`;
    let tokensIn = 0, tokensOut = 0, cost = 0, model = null;
    try {
      const r = await ai.chat({
        system: 'You draft B2B sponsorship deal proposals for a Serie A football club. Concise, professional.',
        user: `Brand: ${brand.name} (${brand.category || 'n/a'}, ${brand.country || 'n/a'})
Budget: €${budget}
Platforms: ${platform || 'multi'}
Entities involved: ${entities.map(e => e.name).join(', ') || 'club brand'}
Return STRICT JSON: { "title": "...", "notes": "<= 400 chars rationale & deliverable summary>" }`,
        json: true, temperature: 0.3, maxTokens: 400,
      });
      tokensIn = r.tokensIn; tokensOut = r.tokensOut; cost = r.costUsd; model = r.model;
      if (r.parsed?.title) title = String(r.parsed.title).slice(0, 200);
      if (r.parsed?.notes) notes = String(r.parsed.notes).slice(0, 1000);
    } catch (e) {
      ctx.warn(`AI unavailable, using deterministic draft: ${e.message}`);
    }

    const pcId = ctx.proposeChange({
      resource_type: 'deals',
      action: 'create',
      payload: {
        brand_id, title,
        platform: platform || 'all',
        deal_type: deal_type || 'sponsored_content',
        split_type, total_value: Number(budget), currency: 'EUR',
        status: 'negotiating', notes,
      },
      summary: title,
    });
    ctx.log('Proposed deal awaiting approval', { pending_change_id: pcId });
    return { output: { pending_change_id: pcId, title }, tokensIn, tokensOut, costUsd: cost, model };
  },
};
