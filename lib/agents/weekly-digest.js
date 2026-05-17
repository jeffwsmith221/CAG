// lib/agents/weekly-digest.js — composes a human-readable weekly report.
// Delivery is best-effort: writes the digest body into a notification (always)
// and to console (visible in workflow logs). Real email goes through whatever
// SMTP/HTTP transport is configured via env vars in a later iteration.
const ai = require('../ai-provider');
module.exports = {
  key: 'weekly_digest',
  label: 'Weekly Digest Agent',
  wfNum: 'WF-01',
  schedule: '@weekly',
  description: 'Composes a human-readable weekly performance digest for staff.',
  inputSchema: { type: 'object' },
  outputSchema: {
    type: 'object',
    required: ['totals','body'],
    properties: {
      body: { type: 'string', minLength: 1 },
      totals: { type: 'object', required: ['brands','activeDeals','pendingDelivs','paidThisWeek','pendingApprovals'] },
    },
  },
  async run(ctx) {
    const totals = {
      brands:        ctx.db.prepare('SELECT COUNT(*) n FROM brands WHERE COALESCE(archived,0)=0').get().n,
      activeDeals:   ctx.db.prepare(`SELECT COUNT(*) n FROM deals WHERE status IN ('active','signed','negotiating') AND COALESCE(archived,0)=0`).get().n,
      pendingDelivs: ctx.db.prepare(`SELECT COUNT(*) n FROM deliverables WHERE status IN ('pending','in_progress')`).get().n,
      paidThisWeek:  ctx.db.prepare(`SELECT COALESCE(SUM(amount_received),0) n FROM payments WHERE status='paid' AND paid_date >= date('now','-7 days')`).get().n,
      pendingApprovals: ctx.db.prepare(`SELECT COUNT(*) n FROM pending_changes WHERE status='pending'`).get().n,
    };
    // Best on-pitch performers in the most recent snapshots (if any).
    let topScorers = [];
    try {
      topScorers = ctx.db.prepare(`
        SELECT e.name, c.goals, c.assists, c.appearances
        FROM player_stats_current c JOIN dashboard_entities e ON e.id = c.entity_id
        WHERE c.goals IS NOT NULL
        ORDER BY c.goals DESC, c.assists DESC LIMIT 3`).all();
    } catch {}
    const pitchLine = topScorers.length
      ? ' · Top scorers: ' + topScorers.map(t => `${t.name} ${t.goals}G/${t.assists}A`).join(', ')
      : '';
    const stats = `Brands: ${totals.brands} · Active deals: ${totals.activeDeals} · ` +
                  `Open deliverables: ${totals.pendingDelivs} · Paid (7d): €${Math.round(totals.paidThisWeek)} · ` +
                  `Pending approvals: ${totals.pendingApprovals}` + pitchLine;
    let body = stats;
    let tokensIn = 0, tokensOut = 0, cost = 0, model = null;
    try {
      const r = await ai.chat({
        system: 'You write a concise weekly digest email for Cagliari Calcio digital staff. 4–6 short bullets, plain English, no fluff.',
        user: `This week's numbers:\n${stats}\n\nWrite the digest body (markdown, no greeting needed).`,
        temperature: 0.4, maxTokens: 500,
      });
      tokensIn = r.tokensIn; tokensOut = r.tokensOut; cost = r.costUsd; model = r.model;
      body = r.text || stats;
    } catch (e) {
      ctx.warn(`AI unavailable, using stats-only digest: ${e.message}`);
    }
    const { notify } = require('../workflow-engine');
    notify({
      kind: 'weekly_digest', severity: 'info',
      title: `Weekly Digest — ${new Date().toISOString().slice(0,10)}`,
      body, ref_type: null, ref_id: null,
    });
    console.log(`📬 Weekly digest:\n${body}\n`);
    return { output: { totals, body }, tokensIn, tokensOut, costUsd: cost, model };
  },
};
