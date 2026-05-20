// FBref adapter (stub).
//
// FBref returns rich HTML scout-report pages (e.g.
//   https://fbref.com/en/players/<id>/<slug>) that require HTML parsing.
// This adapter is wired but disabled by default — it exposes the contract
// documented in PLAYERS.md and lib/players/data-sources.js so that flipping
// `ENABLED=true` plus implementing the HTML→metric mapping is the only
// thing standing between the console and live FBref data.
//
// We deliberately *don't* hammer FBref by default: their robots/ratelimit
// posture is strict, and Phase 1 ships with the synth adapter as the
// blessed source while real-source ingestion is iterated on safely.

const { fetchWithCache } = require('./cache');

const ENABLED = process.env.PLAYERS_FBREF === '1';
const TTL_SEC = 7 * 86400;        // refresh weekly

async function fetchSquad(clubFbrefId) {
  if (!ENABLED) return { ok: false, reason: 'fbref_disabled' };
  const url = `https://fbref.com/en/squads/${clubFbrefId}/`;
  const r = await fetchWithCache({ source: 'fbref', key: `squad-${clubFbrefId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null /* TODO: parse */ };
}

async function fetchSeasonStats(playerFbrefId, slug) {
  if (!ENABLED) return { ok: false, reason: 'fbref_disabled' };
  const url = `https://fbref.com/en/players/${playerFbrefId}/${slug}`;
  const r = await fetchWithCache({ source: 'fbref', key: `season-${playerFbrefId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null /* TODO: parse table#scout_full_AM etc. */ };
}

module.exports = { ENABLED, fetchSquad, fetchSeasonStats, source: 'fbref' };
