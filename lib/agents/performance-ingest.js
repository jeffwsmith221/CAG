// lib/agents/performance-ingest.js — ingests views/engagement for posts. In
// v1 the canonical sources are CSV upload, webhook POSTs, or the
// `entries` parameter on manual run. Public ingestion of platform metrics is
// treated as "safe" — it does NOT require approval before writing to the
// content_posts / deliverables tables (per task brief: ingesting public
// platform metrics is exempt from the approval queue).
module.exports = {
  key: 'performance_ingest',
  label: 'Performance Ingest Agent',
  wfNum: 'WF-14',
  schedule: '@hourly',
  automated: true,
  description: 'Pulls per-post views/engagement and writes back to content_posts and deliverables.',
  inputSchema: {
    type: 'object',
    properties: {
      refresh_player_stats: { type: ['boolean','null'] },
      entries: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', minLength: 1 },
            views: { type: ['string','number','null'] },
            likes: { type: ['string','number','null'] },
            comments: { type: ['string','number','null'] },
            shares: { type: ['string','number','null'] },
            eng: { type: ['number','null'] },
            engagement_rate: { type: ['number','null'] },
          },
        },
      },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['updatedPosts','updatedDelivs','skipped','received'],
    properties: {
      updatedPosts:  { type: 'integer', minimum: 0 },
      updatedDelivs: { type: 'integer', minimum: 0 },
      skipped:       { type: 'integer', minimum: 0 },
      received:      { type: 'integer', minimum: 0 },
      playerStatsSynced: { type: ['integer','null'] },
    },
  },
  async run(ctx, input = {}) {
    const entries = Array.isArray(input.entries) ? input.entries : [];
    let updatedPosts = 0, updatedDelivs = 0, skipped = 0;
    for (const e of entries) {
      if (!e || !e.id) { skipped++; continue; }
      const post = ctx.db.prepare('SELECT * FROM content_posts WHERE id=?').get(e.id);
      if (post) {
        ctx.db.prepare(`UPDATE content_posts
          SET views=COALESCE(?,views), likes=COALESCE(?,likes), comments=COALESCE(?,comments),
              shares=COALESCE(?,shares), eng=COALESCE(?,eng), updated_at=CURRENT_TIMESTAMP
          WHERE id=?`).run(
          e.views != null ? String(e.views) : null,
          e.likes != null ? String(e.likes) : null,
          e.comments != null ? String(e.comments) : null,
          e.shares != null ? String(e.shares) : null,
          e.eng != null ? Number(e.eng) : null,
          e.id);
        const after = ctx.db.prepare('SELECT * FROM content_posts WHERE id=?').get(e.id);
        ctx.auditWrite({ action: 'agent_update', resource_type: 'content_posts', resource_id: e.id, before: post, after });
        updatedPosts++;
        continue;
      }
      const deliv = ctx.db.prepare('SELECT * FROM deliverables WHERE id=?').get(e.id);
      if (deliv) {
        ctx.db.prepare(`UPDATE deliverables
          SET views=COALESCE(?,views), engagement_rate=COALESCE(?,engagement_rate),
              updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(
          e.views != null ? parseInt(e.views, 10) : null,
          e.engagement_rate != null ? Number(e.engagement_rate) : (e.eng != null ? Number(e.eng) : null),
          e.id);
        const after = ctx.db.prepare('SELECT * FROM deliverables WHERE id=?').get(e.id);
        ctx.auditWrite({ action: 'agent_update', resource_type: 'deliverables', resource_id: e.id, before: deliv, after });
        updatedDelivs++;
        continue;
      }
      skipped++;
    }
    // Optionally chain the player on-pitch stats sync so the hourly
    // performance-ingest cycle also refreshes the player data surfaces.
    let playerStatsSynced = null;
    if (input.refresh_player_stats) {
      try {
        const engine = require('../workflow-engine');
        const run = await engine.executeJob('player_stats_sync', {
          trigger: 'chained', triggeredBy: 'performance_ingest', input: {},
        });
        try {
          const out = JSON.parse(run.output_json || '{}');
          playerStatsSynced = Number.isFinite(out.synced) ? out.synced : 0;
        } catch { playerStatsSynced = 0; }
      } catch (e) {
        ctx.warn(`chained player_stats_sync failed: ${e.message}`);
      }
    }
    ctx.log(`Ingest complete`, { updatedPosts, updatedDelivs, skipped, total: entries.length, playerStatsSynced });
    return { output: { updatedPosts, updatedDelivs, skipped, received: entries.length, playerStatsSynced } };
  },
};
