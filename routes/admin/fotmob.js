// routes/admin/fotmob.js — server-side proxy to FotMob's unofficial JSON API.
//
// Acts as a thin pass-through so the admin console can interrogate endpoints
// (search, team, player, match, league, daily matches, season stats) without
// being blocked by CORS or browser headers. All routes here sit behind the
// existing requireAuth middleware mounted in routes/admin/index.js.
const express = require('express');
const router  = express.Router();
const { requireAuth, requireRole } = require('../../lib/auth');
const db = require('../../db/database');
const { syncCagliari } = require('../../lib/fotmob-sync');

router.use(requireAuth);

// POST /api/admin/fotmob/sync — Pull live Cagliari data from FotMob and write
// it into dashboard_entities / entity_stats / entity_facts. Returns a summary
// the admin UI can render (matched count, unmatched names, stat rows written).
// Restricted to editor+ since it mutates dashboard data; single-flight guarded
// inside syncCagliari to prevent concurrent runs hammering FotMob.
router.post('/sync', requireRole('editor'), async (_req, res) => {
  try {
    const result = await syncCagliari(db);
    res.json(result);
  } catch (e) {
    if (e.code === 'sync_in_progress') {
      return res.status(409).json({ ok: false, error: 'sync_in_progress',
        message: 'A FotMob sync is already running. Try again in a moment.' });
    }
    res.status(500).json({ ok: false, error: e.message });
  }
});

// GET /api/admin/fotmob/sync-status — last-synced timestamp + counts so the UI
// can show how fresh the integration data is.
router.get('/sync-status', (_req, res) => {
  try {
    const lastSyncRow = db.prepare(
      `SELECT MAX(fotmob_last_synced) AS last_synced,
              SUM(CASE WHEN fotmob_id IS NOT NULL THEN 1 ELSE 0 END) AS matched
         FROM dashboard_entities`
    ).get();
    const statCount = db.prepare(`SELECT COUNT(*) AS n FROM entity_stats`).get()?.n || 0;
    const factCount = db.prepare(`SELECT COUNT(*) AS n FROM entity_facts`).get()?.n || 0;
    res.json({
      last_synced:  lastSyncRow?.last_synced || null,
      matched:      lastSyncRow?.matched     || 0,
      stat_rows:    statCount,
      fact_rows:    factCount,
    });
  } catch (e) {
    res.json({ last_synced: null, matched: 0, stat_rows: 0, fact_rows: 0, error: e.message });
  }
});

// Preset endpoint builders. Keys are the short names the UI sends.
// Confirmed against fotmob.com as of May 2026 — all live endpoints sit under
// the /api/data/ prefix. Some (player/match/season-stats) require Cloudflare
// Turnstile validation and will return 403 from a plain server request; that's
// surfaced verbatim so the operator can decide how to handle it.
const PRESETS = {
  search:          p => `https://www.fotmob.com/api/data/search/suggest?term=${encodeURIComponent(p.term || '')}`,
  team:            p => `https://www.fotmob.com/api/data/teams?id=${encodeURIComponent(p.id || '')}`,
  league:          p => `https://www.fotmob.com/api/data/leagues?id=${encodeURIComponent(p.id || '')}`,
  allLeagues:      () => 'https://www.fotmob.com/api/data/allLeagues',
  transfers:       p => `https://www.fotmob.com/api/data/transfers?leagueId=${encodeURIComponent(p.leagueId || '')}`,
  // Below endpoints are Turnstile-gated; still useful to exercise.
  player:          p => `https://www.fotmob.com/api/data/playerData?id=${encodeURIComponent(p.id || '')}`,
  match:           p => `https://www.fotmob.com/api/data/matchDetails?matchId=${encodeURIComponent(p.id || '')}`,
  teamSeasonStats: p =>
    `https://www.fotmob.com/api/data/teamseasonstats?teamId=${encodeURIComponent(p.teamId || '')}` +
    `&seasonId=${encodeURIComponent(p.seasonId || '')}`,
  playerSeasonStats: p =>
    `https://www.fotmob.com/api/data/playerStats?playerId=${encodeURIComponent(p.playerId || '')}` +
    `&seasonId=${encodeURIComponent(p.seasonId || '')}`,
};

const ALLOWED_HOSTS = new Set(['www.fotmob.com', 'fotmob.com']);

router.get('/presets', (_req, res) => {
  res.json({
    presets: Object.keys(PRESETS).map(k => ({ key: k })),
    quickRefs: {
      // Useful starting points for Cagliari-related exploration.
      cagliariTeamId: 8529,
      serieALeagueId: 55,
      currentSeasonId: '2025-2026',
    },
  });
});

// POST { endpoint?: string, params?: object, url?: string }
router.post('/fetch', async (req, res) => {
  const { endpoint, params, url: rawUrl } = req.body || {};
  let url;
  try {
    if (rawUrl) {
      url = String(rawUrl);
    } else if (endpoint && PRESETS[endpoint]) {
      url = PRESETS[endpoint](params || {});
    } else {
      return res.status(400).json({ error: 'Provide either `endpoint` (preset) or `url` (raw).' });
    }
    const parsed = new URL(url);
    if (!ALLOWED_HOSTS.has(parsed.hostname)) {
      return res.status(400).json({ error: `Host not allowed: ${parsed.hostname}. Only fotmob.com.` });
    }
  } catch (e) {
    return res.status(400).json({ error: 'Invalid URL: ' + e.message });
  }

  const startedAt = Date.now();
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15000);
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 ' +
                     '(KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        'Accept':          'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer':         'https://www.fotmob.com/',
      },
      signal: ac.signal,
    });
    clearTimeout(timer);
    const ms = Date.now() - startedAt;
    const contentType = upstream.headers.get('content-type') || '';
    const text = await upstream.text();
    let data = null, parseError = null;
    if (text) {
      try { data = JSON.parse(text); } catch (e) { parseError = e.message; }
    }
    res.json({
      url,
      status:    upstream.status,
      ok:        upstream.ok,
      ms,
      contentType,
      data,
      rawText:   data === null ? text.slice(0, 4000) : null, // only send raw if JSON parse failed
      parseError,
    });
  } catch (e) {
    const ms = Date.now() - startedAt;
    res.status(502).json({
      url,
      error: e.name === 'AbortError' ? 'Request timed out after 15s' : e.message,
      ms,
    });
  }
});

module.exports = router;
