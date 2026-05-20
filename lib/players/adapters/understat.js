// Understat adapter (stub).
//
// Understat embeds JSON inside HTML pages (var matchesData = JSON.parse(...);)
// — extraction is straightforward but their layout changes a few times a
// year, so this adapter ships disabled with a clear extension point.
//
// Phase 1 keeps the synth adapter as the blessed source; flipping
// PLAYERS_UNDERSTAT=1 and implementing the JSON extraction below promotes
// the source.

const { fetchWithCache } = require('./cache');
const ENABLED = process.env.PLAYERS_UNDERSTAT === '1';
const TTL_SEC = 86400;

async function fetchPlayer(understatId) {
  if (!ENABLED) return { ok: false, reason: 'understat_disabled' };
  const url = `https://understat.com/player/${understatId}`;
  const r = await fetchWithCache({ source: 'understat', key: `player-${understatId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  // TODO: extract `JSON.parse('[...]')` blocks for groupsData, matchesData, shotsData
  return { ok: r.status === 200, raw: r, parsed: null };
}

async function fetchLeagueMatches(season = '2025') {
  if (!ENABLED) return { ok: false, reason: 'understat_disabled' };
  const url = `https://understat.com/league/Serie_A/${season}`;
  const r = await fetchWithCache({ source: 'understat', key: `league-serie_a-${season}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null };
}

module.exports = { ENABLED, fetchPlayer, fetchLeagueMatches, source: 'understat' };
