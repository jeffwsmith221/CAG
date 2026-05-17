// lib/agents/player-social-sync.js — refreshes per-platform follower counts
// for every active player by reading their stored social handles (from
// entity_profiles.data.social) and looking them up through the configured
// aggregator. Writes a row to player_social_snapshots and updates the
// `followers` count in entity_platform_followers.
//
// When no aggregator key is configured the agent returns a clean
// "not_configured" output instead of failing — the workflow stays green.
const { v4: uuid } = require('uuid');
const social = require('../providers/social-aggregator');

const KNOWN_PLATFORMS = ['instagram','tiktok','twitter','x','facebook','youtube','weibo'];

function normalizePlatform(p) {
  const s = String(p || '').toLowerCase();
  if (s.includes('insta')) return 'instagram';
  if (s.includes('tik'))   return 'tiktok';
  if (s.includes('twit') || s === 'x' || s === 'x/twitter') return 'twitter';
  if (s.includes('face'))  return 'facebook';
  if (s.includes('you'))   return 'youtube';
  if (s.includes('weibo')) return 'weibo';
  return s;
}

module.exports = {
  key: 'player_social_sync',
  label: 'Player Social Sync Agent',
  wfNum: null,
  schedule: '@daily',
  automated: true,
  description: 'Refreshes per-platform follower counts and engagement for every active player.',
  inputSchema: {
    type: 'object',
    properties: { entity_ids: { type: 'array', items: { type: 'string' } } },
  },
  outputSchema: {
    type: 'object',
    required: ['scanned','synced','skipped','errors','provider','configured'],
    properties: {
      provider:        { type: 'string' },
      configured:      { type: 'boolean' },
      scanned:         { type: 'integer', minimum: 0 },
      synced:          { type: 'integer', minimum: 0 },
      skipped:         { type: 'integer', minimum: 0 },
      errors:          { type: 'integer', minimum: 0 },
      quota_remaining: { type: ['integer','null'] },
    },
  },
  async run(ctx, input = {}) {
    const configured = social.isConfigured();
    if (!configured) {
      ctx.warn('social aggregator not configured — skipping. Set SOCIALBLADE_API_KEY or SOCIAL_AGGREGATOR_API_KEY+URL to enable.');
      return { output: { provider: social.PROVIDER, configured: false, scanned: 0, synced: 0, skipped: 0, errors: 0, quota_remaining: null } };
    }

    const ids = Array.isArray(input.entity_ids) && input.entity_ids.length
      ? input.entity_ids
      : ctx.db.prepare(`SELECT id FROM dashboard_entities WHERE type='player' AND COALESCE(active,1)=1 AND COALESCE(archived,0)=0`)
          .all().map(r => r.id);

    let synced = 0, skipped = 0, errors = 0;
    for (const id of ids) {
      const prof = ctx.db.prepare('SELECT data FROM entity_profiles WHERE entity_id=?').get(id);
      if (!prof || !prof.data) { skipped++; continue; }
      let data; try { data = JSON.parse(prof.data); } catch { skipped++; continue; }
      const socials = Array.isArray(data.social) ? data.social : [];
      if (!socials.length) { skipped++; continue; }

      for (const s of socials) {
        const platform = normalizePlatform(s.plat || s.platform);
        const handle = String(s.handle || '').trim();
        if (!platform || !handle || !KNOWN_PLATFORMS.includes(platform)) { skipped++; continue; }
        try {
          const r = await social.fetchFollowers({ platform, handle });
          const snapId = uuid();
          ctx.db.prepare(`INSERT INTO player_social_snapshots
            (id, entity_id, platform, provider, handle, followers, engagement_rate, delta_30d, run_id, payload_json)
            VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
            snapId, id, platform, r.provider, r.handle,
            r.followers, r.engagement_rate, r.delta_30d, ctx.runId,
            r.payload ? JSON.stringify(r.payload).slice(0, 50000) : null
          );
          ctx.auditWrite({
            action: 'agent_snapshot', resource_type: 'player_social_snapshots', resource_id: snapId,
            after: { entity_id: id, platform, handle: r.handle, followers: r.followers, engagement_rate: r.engagement_rate, delta_30d: r.delta_30d },
            note: `external sync via ${r.provider}`,
          });
          if (Number.isFinite(r.followers)) {
            const before = ctx.db.prepare(`SELECT followers FROM entity_platform_followers WHERE entity_id=? AND platform=?`).get(id, platform);
            ctx.db.prepare(`INSERT INTO entity_platform_followers (entity_id, platform, followers, updated_at)
                            VALUES (?,?,?,CURRENT_TIMESTAMP)
                            ON CONFLICT(entity_id,platform) DO UPDATE SET followers=excluded.followers, updated_at=CURRENT_TIMESTAMP`)
              .run(id, platform, r.followers);
            ctx.auditWrite({
              action: 'agent_update', resource_type: 'entity_platform_followers',
              resource_id: `${id}:${platform}`,
              before: before || null, after: { entity_id: id, platform, followers: r.followers },
              note: 'follower count refreshed from external aggregator',
            });
            // Refresh dashboard_entities.ig as a convenience for Instagram only —
            // never overwrite human-edited target/stretch/rev_y1/photo.
            if (platform === 'instagram') {
              const ebefore = ctx.db.prepare(`SELECT ig FROM dashboard_entities WHERE id=?`).get(id);
              ctx.db.prepare(`UPDATE dashboard_entities SET ig=? WHERE id=?`).run(r.followers, id);
              ctx.auditWrite({
                action: 'agent_update', resource_type: 'dashboard_entities', resource_id: id,
                before: ebefore || null, after: { id, ig: r.followers },
                note: 'ig follower count refreshed from social sync',
              });
            }
          }
          synced++;
        } catch (e) {
          if (e.code === 'quota_exhausted') {
            ctx.warn(`quota exhausted; stopping at ${id}`);
            return { output: { provider: social.PROVIDER, configured: true, scanned: ids.length, synced, skipped, errors, quota_remaining: 0 } };
          }
          ctx.warn(`social fetch failed entity=${id} platform=${platform}: ${e.message}`);
          errors++;
        }
      }
    }
    const q = social.getQuota();
    ctx.log('social sync complete', { synced, skipped, errors, quota: q });
    return { output: { provider: social.PROVIDER, configured: true, scanned: ids.length, synced, skipped, errors, quota_remaining: q.remaining } };
  },
};
