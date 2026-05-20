// Transfermarkt adapter (stub).
//
// TM exposes market value history and injury history through its public
// player profile pages. As with FBref/Understat, scraping requires HTML
// parsing and is rate-limited; this adapter is disabled by default and
// promotes synth data unless PLAYERS_TM=1.
//
// Endpoints we care about:
//   /<slug>/profil/spieler/<id>            — bio
//   /<slug>/marktwertverlauf/spieler/<id>  — market value timeline
//   /<slug>/verletzungen/spieler/<id>      — injury history

const { fetchWithCache } = require('./cache');
const ENABLED = process.env.PLAYERS_TM === '1';
const TTL_SEC = 14 * 86400;       // bi-weekly

async function fetchProfile(slug, tmId) {
  if (!ENABLED) return { ok: false, reason: 'tm_disabled' };
  const url = `https://www.transfermarkt.com/${slug}/profil/spieler/${tmId}`;
  const r = await fetchWithCache({ source: 'transfermarkt', key: `profile-${tmId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null };
}
async function fetchMarketValueHistory(slug, tmId) {
  if (!ENABLED) return { ok: false, reason: 'tm_disabled' };
  const url = `https://www.transfermarkt.com/${slug}/marktwertverlauf/spieler/${tmId}`;
  const r = await fetchWithCache({ source: 'transfermarkt', key: `mv-${tmId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null };
}
async function fetchInjuries(slug, tmId) {
  if (!ENABLED) return { ok: false, reason: 'tm_disabled' };
  const url = `https://www.transfermarkt.com/${slug}/verletzungen/spieler/${tmId}`;
  const r = await fetchWithCache({ source: 'transfermarkt', key: `injuries-${tmId}`, url, ttlSec: TTL_SEC, parser: 'text' });
  return { ok: r.status === 200, raw: r, parsed: null };
}

module.exports = { ENABLED, fetchProfile, fetchMarketValueHistory, fetchInjuries, source: 'transfermarkt' };
