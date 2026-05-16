// lib/agents/china-market.js — drafts Weibo / Douyin / WeChat posts localized
// for the Chinese market. Output goes through the approval queue.
const ai = require('../ai-provider');
module.exports = {
  key: 'china_market',
  label: 'China Market Agent',
  wfNum: 'WF-08',
  schedule: '@weekly',
  description: 'Drafts Weibo / Douyin / WeChat posts localized for the Chinese market.',
  inputSchema: {
    type: 'object',
    properties: {
      platforms: { type: 'array', items: { type: 'string' } },
      occasion:  { type: 'string' },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['drafts','count'],
    properties: {
      count:  { type: 'integer', minimum: 0 },
      drafts: { type: 'array', items: { type: 'object', required: ['platform','title'] } },
    },
  },
  async run(ctx, input = {}) {
    const platforms = input.platforms?.length ? input.platforms : ['weibo','douyin'];
    const occasion = input.occasion || 'next Serie A fixture';
    const entityRows = ctx.db.prepare(
      `SELECT * FROM dashboard_entities WHERE COALESCE(archived,0)=0 AND active=1 ORDER BY ig DESC LIMIT 2`
    ).all();

    let drafts = [];
    let tokensIn = 0, tokensOut = 0, cost = 0, model = null;
    try {
      const r = await ai.chat({
        system: '你是 Cagliari Calcio 的中国市场内容策划。以简体中文撰写微博 / 抖音 / 微信适用的短文案，语气热情、贴近年轻球迷。',
        user: `场合：${occasion}
平台：${platforms.join(', ')}
球员/嘉宾：${entityRows.map(e => e.name).join('、') || '俱乐部品牌'}
请返回严格 JSON：{ "drafts": [ { "platform": "weibo|douyin|wechat", "title": "...", "body": "...", "hashtags": ["#..."] } ] }`,
        json: true, temperature: 0.7, maxTokens: 1200,
      });
      tokensIn = r.tokensIn; tokensOut = r.tokensOut; cost = r.costUsd; model = r.model;
      drafts = Array.isArray(r.parsed?.drafts) ? r.parsed.drafts : [];
    } catch (e) {
      ctx.warn(`AI unavailable, using template drafts: ${e.message}`);
      for (const p of platforms) {
        drafts.push({
          platform: p, title: `卡利亚里 × ${occasion}`,
          body: `[草稿] 关注${entityRows[0]?.name || '球队'}本场表现。`,
          hashtags: ['#卡利亚里','#意甲'],
        });
      }
    }

    for (const d of drafts) {
      ctx.proposeChange({
        resource_type: 'content_posts', action: 'create',
        payload: {
          platform: d.platform || 'weibo',
          title: String(d.title || '').slice(0, 200),
          views: '0', likes: '0', comments: '0', shares: '0', eng: 0,
          player: entityRows[0]?.id || null,
          sort_order: 999,
        },
        summary: `[CN] ${(d.platform||'').toUpperCase()}: ${String(d.title||'').slice(0,60)}`,
      });
    }
    return { output: { drafts, count: drafts.length }, tokensIn, tokensOut, costUsd: cost, model };
  },
};
