// lib/providers/api-football.js — richer Serie A on-pitch stats provider.
//
// We use api-football.com (RapidAPI or direct, free tier ~100 calls/day)
// because it exposes the per-player fields football-data.org's free tier
// withholds: appearances, minutes, rating, plus full goals/assists/cards.
// player-stats-sync prefers this provider when configured.
//
// Auth: set API_FOOTBALL_KEY in platform secrets. Optionally override
// API_FOOTBALL_HOST (default api-football-v1.p.rapidapi.com) and
// API_FOOTBALL_LEAGUE_ID (default 135 = Serie A) and
// API_FOOTBALL_TEAM_ID (default 543 = Cagliari) and
// API_FOOTBALL_SEASON (default current year).
const base = require('./base');

const PROVIDER = 'api_football';
const HOST    = () => process.env.API_FOOTBALL_HOST || 'api-football-v1.p.rapidapi.com';
const ROOT    = () => `https://${HOST()}/v3`;
const LEAGUE  = () => parseInt(process.env.API_FOOTBALL_LEAGUE_ID, 10) || 135;
const TEAM    = () => parseInt(process.env.API_FOOTBALL_TEAM_ID,   10) || 543;
const SEASON  = () => {
  const v = parseInt(process.env.API_FOOTBALL_SEASON, 10);
  if (Number.isFinite(v)) return v;
  const d = new Date();
  // Serie A season starts in Aug; treat the back half of the year as start.
  return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
};

function isConfigured() { return !!process.env.API_FOOTBALL_KEY; }

function headers() {
  if (!isConfigured()) {
    const e = new Error('API_FOOTBALL_KEY is not set. Add it in platform secrets to enable richer player stats.');
    e.code = 'provider_not_configured';
    throw e;
  }
  // RapidAPI accepts both styles; direct accepts x-apisports-key.
  return {
    'x-rapidapi-host': HOST(),
    'x-rapidapi-key':  process.env.API_FOOTBALL_KEY,
    'x-apisports-key': process.env.API_FOOTBALL_KEY,
  };
}

function newCache() { return { squad: null, stats: new Map() }; }

async function listTeamSquad(cache) {
  if (cache && cache.squad) return cache.squad;
  const body = await base.throttledFetch(PROVIDER,
    `${ROOT()}/players/squads?team=${TEAM()}`,
    { headers: headers(), endpoint: '/players/squads', minIntervalMs: 700 });
  const team = body && Array.isArray(body.response) && body.response[0];
  const players = team && Array.isArray(team.players) ? team.players : [];
  const mapped = players.map(p => ({
    id: String(p.id),
    name: p.name,
    position: p.position,
    age: p.age,
    number: p.number,
  }));
  if (cache) cache.squad = mapped;
  return mapped;
}

// Fuzzy by-name search over the team squad (keeps quota usage low).
async function searchPlayer(name, cache) {
  const squad = await listTeamSquad(cache);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const q = norm(name);
  const scored = squad.map(p => {
    const n = norm(p.name);
    let score = 0;
    if (n === q) score = 100;
    else if (n.includes(q)) score = 80;
    else {
      const qt = q.split(/\s+/), nt = n.split(/\s+/);
      const overlap = qt.filter(t => t && nt.some(x => x.includes(t))).length;
      score = Math.min(75, overlap * 25);
    }
    return { ...p, score };
  }).filter(p => p.score > 0).sort((a, b) => b.score - a.score);
  return scored.slice(0, 5);
}

// Full per-player season aggregates: appearances, minutes, goals, assists,
// yellow/red, rating, plus injury flag if surfaced in /injuries.
async function fetchPlayerStats(externalId, cache) {
  if (cache && cache.stats && cache.stats.has(externalId)) return cache.stats.get(externalId);
  const season = SEASON();
  const body = await base.throttledFetch(PROVIDER,
    `${ROOT()}/players?id=${encodeURIComponent(externalId)}&season=${season}`,
    { headers: headers(), endpoint: '/players?id&season', minIntervalMs: 700 });
  const node = body && Array.isArray(body.response) && body.response[0];
  if (!node) {
    const empty = {
      provider: PROVIDER, external_id: String(externalId), season: String(season),
      appearances: null, minutes: null, goals: null, assists: null,
      yellow_cards: null, red_cards: null, rating: null,
      market_value_eur: null, injury_status: null,
      payload: { source: 'api-football.com', empty: true },
    };
    if (cache && cache.stats) cache.stats.set(externalId, empty);
    return empty;
  }
  // Pick the team-scoped statistics block; some players have multiple if
  // they transferred mid-season — we sum across blocks for the season.
  const blocks = Array.isArray(node.statistics) ? node.statistics : [];
  const acc = { games: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, ratingSum: 0, ratingN: 0 };
  for (const b of blocks) {
    acc.games   += int(b.games && b.games.appearences);
    acc.minutes += int(b.games && b.games.minutes);
    acc.goals   += int(b.goals && b.goals.total);
    acc.assists += int(b.goals && b.goals.assists);
    acc.yellow  += int(b.cards && b.cards.yellow);
    acc.red     += int(b.cards && b.cards.red) + int(b.cards && b.cards.yellowred);
    const rt = parseFloat(b.games && b.games.rating);
    if (Number.isFinite(rt)) { acc.ratingSum += rt; acc.ratingN++; }
  }
  // Optional injury lookup — gracefully ignored if endpoint denied/empty.
  let injury_status = null;
  try {
    const inj = await base.throttledFetch(PROVIDER,
      `${ROOT()}/injuries?player=${encodeURIComponent(externalId)}&season=${season}`,
      { headers: headers(), endpoint: '/injuries?player', minIntervalMs: 700 });
    if (inj && Array.isArray(inj.response) && inj.response.length) {
      const cur = inj.response.find(r => r && r.player && (r.player.type === 'Missing Fixture' || r.player.reason)) || inj.response[0];
      injury_status = cur && cur.player ? (cur.player.reason || cur.player.type || 'reported') : null;
    }
  } catch { /* injuries optional */ }

  const out = {
    provider: PROVIDER, external_id: String(externalId), season: String(season),
    appearances: acc.games || 0,
    minutes:     acc.minutes || 0,
    goals:       acc.goals,
    assists:     acc.assists,
    yellow_cards: acc.yellow,
    red_cards:    acc.red,
    rating:      acc.ratingN ? Number((acc.ratingSum / acc.ratingN).toFixed(2)) : null,
    market_value_eur: null, // api-football does not expose this
    injury_status,
    payload: { source: 'api-football.com', blocks: blocks.length },
  };
  if (cache && cache.stats) cache.stats.set(externalId, out);
  return out;
}

function int(v) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; }

module.exports = {
  PROVIDER,
  isConfigured,
  newCache,
  listTeamSquad,
  searchPlayer,
  fetchPlayerStats,
  getQuota: () => base.getQuota(PROVIDER),
  getProviderStats: () => base.getProviderStats(PROVIDER),
};
