// routes/players.js — Player Console API.
//
// All endpoints sit behind admin auth (requireAuth) — these are
// sporting-director surfaces, not partner viewer surfaces. The /players
// SPA itself is also gated at the server-route level.
//
// Write endpoints (refresh, watchlist, tags, notes) live under
// /api/admin/players/* — see routes/admin/players.js.

const express = require('express');
const router  = express.Router();
const db      = require('../db/database');
const ingest  = require('../lib/players/ingest');
const metrics = require('../lib/players/metrics');
const proj    = require('../lib/players/projections');
const { requireAuth } = require('../lib/auth');
const { SERIE_A_CLUBS } = require('../lib/players/data-sources');

// All reads require an authenticated admin/editor/viewer session.
router.use(requireAuth);

// ─── Helpers ─────────────────────────────────────────────────────────
function getStyle(clubId = 'cagliari') {
  return db.prepare(`SELECT * FROM team_style_metrics WHERE club_id=?`).get(clubId) || null;
}
function getSeason(playerId) {
  return db.prepare(`SELECT * FROM player_seasons WHERE player_id=? AND season='2025-26'`).get(playerId) || {};
}
function getMatches(playerId) {
  return db.prepare(`SELECT * FROM player_match_stats WHERE player_id=? ORDER BY match_date ASC`).all(playerId);
}
function getInjuries(playerId) {
  return db.prepare(`SELECT * FROM player_injuries WHERE player_id=? ORDER BY started_on DESC`).all(playerId);
}
function getMV(playerId) {
  return db.prepare(`SELECT * FROM player_market_value_history WHERE player_id=? ORDER BY as_of_date ASC`).all(playerId);
}
function getRole(playerId) {
  return db.prepare(`SELECT * FROM player_role_clusters WHERE player_id=?`).get(playerId) || null;
}
function getPercentiles(playerId) {
  return db.prepare(`SELECT metric_key, raw_value, pct, sample_size FROM player_percentile_cache WHERE player_id=?`).all(playerId);
}

// Private decision artifacts (notes/tags/watchlist) are scoped to the
// requesting user. Admins see everyone's entries; non-admins see their own.
function isAdmin(req) { return req.user && req.user.role === 'admin'; }

// ─── GET /api/players/clubs ─────────────────────────────────────────
router.get('/clubs', (_req, res) => {
  const clubs = SERIE_A_CLUBS.map(c => {
    const n = db.prepare(`SELECT COUNT(*) AS n FROM players WHERE club_id=?`).get(c.id).n;
    return { ...c, players: n };
  });
  res.json({ data: clubs, updated_at: ingest.lastIngestAt() });
});

// ─── GET /api/players/search?q=… ─────────────────────────────────────
// Lightweight cross-league name search. Used by the heatmap two-player
// compare picker, watchlist add flows, and generic typeahead.
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ data: [] });
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = db.prepare(`
    SELECT p.id, p.name, p.club_id, p.club_name, p.position, p.nationality_code
      FROM players p
     WHERE p.name LIKE ? COLLATE NOCASE
     ORDER BY (p.club_id='cagliari') DESC, p.name
     LIMIT 25
  `).all(like);
  res.json({ data: rows });
});

// ─── GET /api/players?club=cagliari ─────────────────────────────────
router.get('/', (req, res) => {
  const clubId = req.query.club || 'cagliari';
  const rows = db.prepare(`
    SELECT p.*, ps.minutes, ps.matches, ps.goals, ps.assists, ps.np_xg, ps.xa,
           ps.padj_tackles, ps.padj_interceptions, ps.prog_passes, ps.prog_carries,
           ps.form_index, ps.pass_pct, ps.aerial_win_pct, ps.xt_p90,
           rc.role_key, rc.role_label
      FROM players p
      LEFT JOIN player_seasons ps ON ps.player_id = p.id AND ps.season='2025-26'
      LEFT JOIN player_role_clusters rc ON rc.player_id = p.id
     WHERE p.club_id = ?
     ORDER BY p.position, p.shirt_number
  `).all(clubId);
  const sparkStmt = db.prepare(`SELECT perf_index FROM player_match_stats WHERE player_id=? ORDER BY match_date DESC LIMIT 10`);
  const enriched = rows.map(r => {
    const spark = sparkStmt.all(r.id).reverse().map(x => x.perf_index || 0);
    return { ...r, spark };
  });
  res.json({ data: enriched, updated_at: ingest.lastIngestAt() });
});

// ─── GET /api/players/detail/:id  ───────────────────────────────────
router.get('/detail/:id', (req, res) => {
  const p = db.prepare(`SELECT * FROM players WHERE id=?`).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'not_found' });
  const season = getSeason(p.id);
  const matches = getMatches(p.id);
  const injuries = getInjuries(p.id);
  const mv = getMV(p.id);
  const role = getRole(p.id);
  const percentiles = getPercentiles(p.id);

  // Private artifacts — scoped to current user (admins see all)
  const watchSql = isAdmin(req)
    ? `SELECT 1 AS x FROM player_watchlist WHERE player_id=?`
    : `SELECT 1 AS x FROM player_watchlist WHERE player_id=? AND user_id=?`;
  const watchlist = isAdmin(req)
    ? db.prepare(watchSql).get(p.id)
    : db.prepare(watchSql).get(p.id, req.user.id);
  const tagsSql = isAdmin(req)
    ? `SELECT * FROM player_tags WHERE player_id=? ORDER BY created_at DESC`
    : `SELECT * FROM player_tags WHERE player_id=? AND user_id=? ORDER BY created_at DESC`;
  const tags = isAdmin(req)
    ? db.prepare(tagsSql).all(p.id)
    : db.prepare(tagsSql).all(p.id, req.user.id);
  const notesSql = isAdmin(req)
    ? `SELECT * FROM player_notes WHERE player_id=? ORDER BY created_at DESC`
    : `SELECT * FROM player_notes WHERE player_id=? AND user_id=? ORDER BY created_at DESC`;
  const notes = isAdmin(req)
    ? db.prepare(notesSql).all(p.id)
    : db.prepare(notesSql).all(p.id, req.user.id);

  const style = getStyle('cagliari');
  const fit = metrics.fitScore(p, season, style);
  const age = metrics.ageCurve(p.position, p.age || 27);
  const nextProj = proj.nextMatchProjection(p, matches, 55);
  const seasonProj = proj.seasonEndProjection(p, season, matches.length);
  const regression = proj.regressionFlag(season, matches);
  const injuryRisk = proj.injuryRisk(p, matches, injuries);
  const mvTraj = proj.marketValueTrajectory(mv);
  const formIdx = metrics.formIndex(matches);

  res.json({
    player: p,
    season,
    matches,
    injuries,
    market_value_history: mv,
    role,
    fit_score: fit,
    age_curve: age,
    percentiles,
    on_watchlist: !!watchlist,
    tags,
    notes,
    projections: {
      next_match: nextProj,
      season_end: seasonProj,
      regression,
      injury_risk: injuryRisk,
      market_value: mvTraj,
    },
    form_index: formIdx,
    team_style: style,
    updated_at: ingest.lastIngestAt(),
  });
});

// ─── GET /api/players/detail/:id/matches ────────────────────────────
// Dedicated match-log endpoint so the per-match feed can be consumed
// independently of the (heavy) player-detail payload — useful for the
// performance tab, exports, and downstream tooling.
router.get('/detail/:id/matches', (req, res) => {
  const p = db.prepare(`SELECT id FROM players WHERE id=?`).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'not_found' });
  const rows = getMatches(req.params.id);
  res.json({
    data: rows,
    count: rows.length,
    player_id: req.params.id,
    fidelity: 'synth_v1',
    fidelity_note: 'Per-match log is synthesised in Phase 1; the schema (player_match_stats) is already aligned for a real event-data source — see PLAYERS.md.',
  });
});

// ─── GET /api/players/detail/:id/heatmap?from=&to=&layer=touches ───
// Single-player heatmap. To compare two players in the same window
// the client calls this endpoint once per player_id (the SPA's
// two-player compare mode does exactly that).
router.get('/detail/:id/heatmap', (req, res) => {
  const id = req.params.id;
  const layer = req.query.layer || 'touches';
  const from = req.query.from || '0000-01-01';
  const to   = req.query.to   || '9999-12-31';
  const rows = db.prepare(`SELECT match_date, grid_json, total_actions FROM player_actions
    WHERE player_id=? AND layer=? AND match_date>=? AND match_date<=?
    ORDER BY match_date ASC`).all(id, layer, from, to);
  const agg = Array.from({ length: 16 }, () => Array(10).fill(0));
  let total = 0;
  for (const row of rows) {
    try {
      const g = JSON.parse(row.grid_json);
      for (let x = 0; x < 16; x++) for (let y = 0; y < 10; y++) agg[x][y] += g[x][y] || 0;
      total += row.total_actions || 0;
    } catch {}
  }
  const timeline = db.prepare(`SELECT match_date, opponent, home_away, result, perf_index, minutes FROM player_match_stats
    WHERE player_id=? ORDER BY match_date ASC`).all(id);
  res.json({
    layer, grid: agg, matches: rows.length, total_actions: total, timeline,
    fidelity: 'zone_aggregated',
    fidelity_note: 'Action counts are aggregated into a 16×10 zone grid. Higher-fidelity coordinates can be plugged in via lib/players/data-sources.js.',
  });
});

// ─── GET /api/players/peers?position=ST&metric=np_xg ───────────────
router.get('/peers', (req, res) => {
  const position = req.query.position || 'ST';
  const metric = req.query.metric || 'np_xg';
  const rows = db.prepare(`SELECT pc.player_id, p.name, p.club_name, p.club_id, p.market_value_eur,
                                   pc.raw_value, pc.pct
                              FROM player_percentile_cache pc
                              JOIN players p ON p.id = pc.player_id
                             WHERE pc.position = ? AND pc.metric_key = ?
                             ORDER BY pc.pct DESC
                             LIMIT 50`).all(position, metric);
  res.json({ data: rows, position, metric });
});

// ─── GET /api/players/scouting?role=mezzala&max_value=8000000  ────
router.get('/scouting', (req, res) => {
  const role = req.query.role || null;
  const maxValue = parseInt(req.query.max_value || '999999999', 10);
  const minMinutes = parseInt(req.query.min_minutes || '270', 10);
  const where = [`p.club_id <> 'cagliari'`, `p.market_value_eur <= ?`, `(ps.minutes IS NULL OR ps.minutes >= ?)`];
  const args = [maxValue, minMinutes];
  if (role) { where.push(`rc.role_key = ?`); args.push(role); }
  const rows = db.prepare(`
    SELECT p.id, p.name, p.club_id, p.club_name, p.position, p.age, p.market_value_eur,
           p.contract_end, p.nationality_code,
           ps.minutes, ps.np_xg, ps.xa, ps.padj_tackles, ps.prog_passes, ps.form_index,
           rc.role_key, rc.role_label
      FROM players p
      LEFT JOIN player_seasons ps ON ps.player_id = p.id
      LEFT JOIN player_role_clusters rc ON rc.player_id = p.id
     WHERE ${where.join(' AND ')}
     ORDER BY ps.form_index DESC NULLS LAST
     LIMIT 60
  `).all(...args);
  res.json({ data: rows, filters: { role, max_value: maxValue } });
});

// ─── GET /api/players/watchlist — scoped to current user (admins see all)
router.get('/watchlist', (req, res) => {
  const sql = isAdmin(req)
    ? `SELECT pw.*, p.name, p.club_id, p.club_name, p.position, p.market_value_eur,
              ps.form_index, ps.np_xg, ps.xa
         FROM player_watchlist pw
         JOIN players p ON p.id = pw.player_id
         LEFT JOIN player_seasons ps ON ps.player_id = p.id
        ORDER BY pw.created_at DESC`
    : `SELECT pw.*, p.name, p.club_id, p.club_name, p.position, p.market_value_eur,
              ps.form_index, ps.np_xg, ps.xa
         FROM player_watchlist pw
         JOIN players p ON p.id = pw.player_id
         LEFT JOIN player_seasons ps ON ps.player_id = p.id
        WHERE pw.user_id = ?
        ORDER BY pw.created_at DESC`;
  const rows = isAdmin(req) ? db.prepare(sql).all() : db.prepare(sql).all(req.user.id);
  res.json({ data: rows });
});

module.exports = router;
