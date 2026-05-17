// lib/agents/player-stats-sync.js — pulls per-player on-pitch stats from the
// configured football data provider and writes a snapshot per player.
//
// Behavior:
// - Iterates active, non-archived player entities.
// - Resolves external IDs from entity_external_refs; if a player has no
//   mapping it runs the provider's search and stores the top match as
//   verified=0 (operator confirms in admin).
// - Writes a fresh row to player_stats_snapshots; view player_stats_current
//   serves "current" reads. We do NOT touch human-edited columns on
//   dashboard_entities (target, stretch, rev_y1, photo, etc.).
// - Skips quietly with a clear "not_configured" output when no provider key
//   is set, so the workflow page still shows a green run.
const { v4: uuid } = require('uuid');
const apiFootball = require('../providers/api-football');
const footballData = require('../providers/football-data');

// Prefer api-football when configured (richer fields: appearances, minutes,
// rating, injury_status). Otherwise fall back to football-data.org which
// gives goals/assists/cards via team-matches aggregation.
function pickProvider() {
  if (apiFootball.isConfigured()) return apiFootball;
  return footballData;
}

module.exports = {
  key: 'player_stats_sync',
  label: 'Player Stats Sync Agent',
  wfNum: null,
  schedule: '@daily',
  automated: true,
  description: 'Pulls Serie A on-pitch stats (appearances, goals, assists, cards) for every active player and snapshots history.',
  inputSchema: {
    type: 'object',
    properties: {
      entity_ids: { type: 'array', items: { type: 'string' } },
      auto_map:   { type: ['boolean', 'null'] },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['scanned','synced','mapped','skipped','provider'],
    properties: {
      provider:        { type: 'string' },
      configured:      { type: 'boolean' },
      scanned:         { type: 'integer', minimum: 0 },
      synced:          { type: 'integer', minimum: 0 },
      mapped:          { type: 'integer', minimum: 0 },
      skipped:         { type: 'integer', minimum: 0 },
      errors:          { type: 'integer', minimum: 0 },
      quota_remaining: { type: ['integer','null'] },
    },
  },
  async run(ctx, input = {}) {
    const fd = pickProvider();
    const provider = fd.PROVIDER;
    const configured = fd.isConfigured();
    if (!configured) {
      ctx.warn('No stats provider configured — skipping sync. Set API_FOOTBALL_KEY (preferred for full fields) or FOOTBALL_DATA_API_KEY in platform secrets.');
      return { output: { provider, configured, scanned: 0, synced: 0, mapped: 0, skipped: 0, errors: 0, quota_remaining: null } };
    }
    ctx.log(`using provider: ${provider}`);

    // Resolve targets — either an explicit list or every active player.
    const ids = Array.isArray(input.entity_ids) && input.entity_ids.length
      ? input.entity_ids
      : ctx.db.prepare(`SELECT id FROM dashboard_entities WHERE type='player' AND COALESCE(active,1)=1 AND COALESCE(archived,0)=0`)
          .all().map(r => r.id);

    const autoMap = input.auto_map !== false; // default on
    // Per-run cache so squad + matches are fetched at most once per run
    // (otherwise each player would burn API calls re-fetching the same team
    // payload and we'd hit the daily cap on small player sets).
    const cache = fd.newCache();

    let synced = 0, mapped = 0, skipped = 0, errors = 0;
    for (const id of ids) {
      const ent = ctx.db.prepare('SELECT id, name FROM dashboard_entities WHERE id=?').get(id);
      if (!ent) { skipped++; continue; }
      let ref = ctx.db.prepare(`SELECT * FROM entity_external_refs WHERE entity_id=? AND provider=? AND COALESCE(archived,0)=0`)
        .get(id, provider);

      // Auto-map by searching the team squad for a best match.
      if (!ref && autoMap) {
        try {
          const hits = await fd.searchPlayer(ent.name, cache);
          if (hits.length) {
            const top = hits[0];
            const refUrl = provider === 'api_football'
              ? `https://www.api-football.com/players/${top.id}`
              : `https://www.football-data.org/v4/persons/${top.id}`;
            ctx.db.prepare(`INSERT INTO entity_external_refs
              (id, entity_id, provider, external_id, external_url, verified, last_verified_at, updated_at)
              VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
              ON CONFLICT(entity_id, provider) DO UPDATE SET
                external_id=excluded.external_id,
                external_url=excluded.external_url,
                updated_at=CURRENT_TIMESTAMP`).run(
              uuid(), id, provider, top.id, refUrl, 0, null
            );
            ref = ctx.db.prepare(`SELECT * FROM entity_external_refs WHERE entity_id=? AND provider=?`).get(id, provider);
            mapped++;
            ctx.auditWrite({
              action: 'agent_upsert', resource_type: 'entity_external_refs',
              resource_id: ref.id, after: { entity_id: id, provider, external_id: top.id, verified: 0, score: top.score },
              note: `auto-mapped via ${provider} search`,
            });
            ctx.log(`auto-mapped ${ent.name} → ${top.id} (score ${top.score})`);
          } else {
            ctx.log(`no provider match for ${ent.name} — leaving unmapped`);
            skipped++; continue;
          }
        } catch (e) {
          if (e.code === 'quota_exhausted') {
            ctx.warn(`quota exhausted; stopping after ${synced} synced`);
            break;
          }
          ctx.warn(`search failed for ${ent.name}: ${e.message}`);
          errors++; continue;
        }
      }
      if (!ref) { skipped++; continue; }

      try {
        const stats = await fd.fetchPlayerStats(ref.external_id, cache);
        const snapId = uuid();
        ctx.db.prepare(`INSERT INTO player_stats_snapshots
          (id, entity_id, provider, external_id, season, appearances, minutes, goals, assists,
           yellow_cards, red_cards, rating, market_value_eur, injury_status, run_id, payload_json)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          snapId, id, provider, ref.external_id, stats.season,
          stats.appearances, stats.minutes, stats.goals, stats.assists,
          stats.yellow_cards, stats.red_cards, stats.rating, stats.market_value_eur,
          stats.injury_status, ctx.runId, JSON.stringify(stats.payload || {})
        );
        ctx.db.prepare(`UPDATE entity_external_refs SET last_synced_at=CURRENT_TIMESTAMP, last_error=NULL,
                        updated_at=CURRENT_TIMESTAMP WHERE entity_id=? AND provider=?`).run(id, provider);
        ctx.auditWrite({
          action: 'agent_snapshot', resource_type: 'player_stats_snapshots', resource_id: snapId,
          after: { entity_id: id, provider, ...stats, payload: undefined },
          note: `external sync via ${provider}`,
        });
        synced++;
      } catch (e) {
        ctx.db.prepare(`UPDATE entity_external_refs SET last_error=?, updated_at=CURRENT_TIMESTAMP
                        WHERE entity_id=? AND provider=?`).run(String(e.message).slice(0, 500), id, provider);
        if (e.code === 'quota_exhausted') {
          ctx.warn(`quota exhausted at ${ent.name}; stopping`);
          break;
        }
        ctx.warn(`stats fetch failed for ${ent.name}: ${e.message}`);
        errors++;
      }
    }

    const q = fd.getQuota();
    ctx.log('stats sync complete', { synced, mapped, skipped, errors, quota: q });
    return {
      output: {
        provider, configured: true,
        scanned: ids.length, synced, mapped, skipped, errors,
        quota_remaining: q.remaining,
      },
    };
  },
};
