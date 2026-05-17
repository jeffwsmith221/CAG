// lib/providers/football-data.js — thin client for football-data.org.
// Free tier supports Serie A standings + squads. Per-player aggregate stats
// (goals/assists/cards) come from the team's /matches endpoint we fold up
// client-side, since the per-player stats endpoint is paid-tier.
//
// Auth: set FOOTBALL_DATA_API_KEY in platform secrets. When the key is
// missing every method throws { code: 'provider_not_configured' } so the
// agent surfaces a clean "not configured" state instead of cryptic errors.
const base = require('./base');

const PROVIDER = 'football_data';
const ROOT = 'https://api.football-data.org/v4';
// Cagliari Calcio team id on football-data.org (stable).
const CAGLIARI_TEAM_ID = 89;

function isConfigured() { return !!process.env.FOOTBALL_DATA_API_KEY; }

function headers() {
  if (!isConfigured()) {
    const e = new Error('FOOTBALL_DATA_API_KEY is not set. Add it in platform secrets to enable player stats sync.');
    e.code = 'provider_not_configured';
    throw e;
  }
  return { 'X-Auth-Token': process.env.FOOTBALL_DATA_API_KEY };
}

// Build a per-call cache that callers (typically an agent processing many
// entities in one run) can pass in to avoid re-fetching the same team
// squad/matches per player. Anonymous {} is fine; share it across calls.
function newCache() { return { squad: null, matches: null }; }

// Returns [{ id, name, position, dateOfBirth, nationality, shirtNumber }]
async function listTeamSquad(cache) {
  if (cache && cache.squad) return cache.squad;
  const body = await base.throttledFetch(PROVIDER, `${ROOT}/teams/${CAGLIARI_TEAM_ID}`, {
    headers: headers(), endpoint: '/teams/{id}', minIntervalMs: 6500, // ≈10/min free tier
  });
  const squad = body && Array.isArray(body.squad) ? body.squad : [];
  const mapped = squad.map(p => ({
    id: String(p.id),
    name: p.name,
    position: p.position,
    dateOfBirth: p.dateOfBirth,
    nationality: p.nationality,
    shirtNumber: p.shirtNumber,
  }));
  if (cache) cache.squad = mapped;
  return mapped;
}

// Pull last season's matches and aggregate per-player goals/assists/cards.
// We hit the team /matches endpoint (one call) rather than per-player stats
// (paid tier), then attribute scorers/booked from the matches we receive.
async function fetchTeamMatches(cache) {
  if (cache && cache.matches) return cache.matches;
  const body = await base.throttledFetch(PROVIDER, `${ROOT}/teams/${CAGLIARI_TEAM_ID}/matches?status=FINISHED`, {
    headers: headers(), endpoint: '/teams/{id}/matches', minIntervalMs: 6500,
  });
  const matches = body && Array.isArray(body.matches) ? body.matches : [];
  if (cache) cache.matches = matches;
  return matches;
}

// Search by name across the squad. Returns top matches with simple scoring.
async function searchPlayer(name, cache) {
  const squad = await listTeamSquad(cache);
  const needle = String(name || '').toLowerCase().trim();
  if (!needle) return [];
  const scored = squad.map(p => {
    const n = p.name.toLowerCase();
    let score = 0;
    if (n === needle) score = 100;
    else if (n.includes(needle) || needle.includes(n)) score = 70;
    else {
      const parts = needle.split(/\s+/);
      score = parts.reduce((s, w) => s + (w.length > 1 && n.includes(w) ? 25 : 0), 0);
    }
    return { ...p, score };
  }).filter(s => s.score > 0).sort((a, b) => b.score - a.score);
  return scored.slice(0, 5);
}

// Resolve a player's aggregated season stats from the team-matches feed.
// `externalId` is the football-data player id (as string).
async function fetchPlayerStats(externalId, cache) {
  const matches = await fetchTeamMatches(cache);
  const pid = String(externalId);

  let appearances = 0, goals = 0, assists = 0, yellow = 0, red = 0;
  let lastSeason = null;

  for (const m of matches) {
    const season = m.season && (m.season.startDate || '').slice(0, 4);
    if (season) lastSeason = season;
    // football-data returns scorers/bookings only on paid tiers for some
    // endpoints; both `goals` and `bookings` arrays are safe to iterate when
    // present. We treat any reference to this player id as one appearance.
    let touched = false;
    for (const g of (m.goals || [])) {
      if (g.scorer && String(g.scorer.id) === pid) { goals++; touched = true; }
      if (g.assist && String(g.assist.id) === pid) { assists++; touched = true; }
    }
    for (const b of (m.bookings || [])) {
      if (b.player && String(b.player.id) === pid) {
        if (b.card === 'YELLOW_CARD') yellow++;
        else if (b.card === 'RED_CARD' || b.card === 'YELLOW_RED_CARD') red++;
        touched = true;
      }
    }
    if (touched) appearances++;
  }

  // IMPORTANT: football-data.org free tier does not return a per-match
  // lineup or minutes feed, so we cannot reliably count true appearances
  // — only matches where the player was involved in a goal/booking. To
  // avoid surfacing a misleading "appearances" number that undercounts
  // every game where the player played but wasn't scored/booked, we report
  // appearances as null here and surface the involvement count via the
  // payload for diagnostics.
  return {
    provider: PROVIDER,
    external_id: pid,
    season: lastSeason,
    appearances: null,
    minutes: null,            // free tier does not expose minutes
    goals,
    assists,
    yellow_cards: yellow,
    red_cards: red,
    rating: null,             // free tier does not expose ratings
    market_value_eur: null,
    injury_status: null,
    payload: {
      source: 'football-data.org',
      matches_scanned: matches.length,
      involvements: appearances, // matches where player scored/assisted/booked
      note: 'appearances not reliably available on free tier — use involvements as proxy',
    },
  };
}

module.exports = {
  PROVIDER,
  isConfigured,
  newCache,
  listTeamSquad,
  fetchTeamMatches,
  searchPlayer,
  fetchPlayerStats,
  getQuota: () => base.getQuota(PROVIDER),
};
