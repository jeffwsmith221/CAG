// FotMob adapter — the primary real-source adapter for the Player Console.
//
// FotMob ships an unofficial JSON API we already use for the main
// dashboard (lib/fotmob-sync.js). This adapter extends that pattern
// across every Serie A squad and exposes squad rosters + season-level
// stats in the shape the Player Console ingest expects.
//
// Endpoints:
//   /api/data/teams?id=<teamId>                — squad bios + inline stats
//   data.fotmob.com/stats/55/season/<sid>/<k>.json — league leaderboards
//
// What's real (via FotMob):
//   - roster (name, dob, age, height, shirt #, nationality, transferValue)
//   - position assignment (positionIdsDesc → GK/CB/FB/DM/CM/AM/W/ST)
//   - goals, assists, rating, cards, penalties (inline)
//   - xG, xA, xG/90, xA/90, big chances created, shots, tackles,
//     interceptions, recoveries, blocks, pass accuracy, minutes,
//     clean sheets, saves (leaderboards joined by playerId)
//   - injury status
//
// What's still synth (clearly marked in the response):
//   - per-match log + heatmap action grids (FotMob doesn't expose
//     per-shot/per-action coordinates publicly; StatsBomb/Opta needed)

const { fetchWithCache } = require('./cache');
const CLUBS = require('../serie-a-clubs');

const SERIE_A_LEAGUE_ID = 55;
const SEASON_TTL = 6 * 3600;            // 6h — refresh through the day
const LEADERBOARD_TTL = 12 * 3600;

// FotMob leaderboards we fuse into season rows.
//
// Important: FotMob leaderboards return *season totals* unless the key
// itself ends in `_per_90`. Our season schema mixes both contracts:
//   - totals:  minutes, matches, goals, assists, yellow_cards, red_cards
//   - per-90:  np_xg, xa, sca, padj_tackles, padj_interceptions, …
// `normalizeSquad` below performs the per-90 conversion (total*90/minutes)
// for every per-90 column. Metrics with no clean FotMob mapping
// (prog_passes, prog_carries, GCA, pass_pct, xT, aerial_win_pct) are
// left null so projection/percentile maths don't get poisoned by
// incorrect proxies — see PLAYERS.md "Metric provenance".
const STAT_KEYS = [
  'rating',
  'goals', 'goal_assist',
  'expected_goals', 'expected_assists',
  'expected_goals_per_90', 'expected_assists_per_90',
  'big_chance_created',                  // chances created from key passes (totals)
  'total_att_assist',                    // shot-creating passes (totals → SCA proxy)
  'total_scoring_att',                   // total shots (totals)
  'won_contest',                         // successful dribbles (totals)
  'mins_played',
  'total_tackle', 'interception',
  'ball_recovery',
  'clean_sheet', 'saves', 'goals_conceded',
  'yellow_card', 'red_card',
];

// FotMob positionIdsDesc → our taxonomy. The leftmost (primary) position wins.
function mapPosition(desc, role) {
  const first = String(desc || '').split(/[,\s/]+/)[0].toUpperCase();
  if (!first && role) return mapByRole(role);
  if (first === 'GK') return 'GK';
  if (['CB','SW'].includes(first)) return 'CB';
  if (['RB','LB','RWB','LWB'].includes(first)) return 'FB';
  if (['DM','CDM','DMC'].includes(first)) return 'DM';
  if (['CM','MC','M'].includes(first)) return 'CM';
  if (['AM','CAM','AMC','SS'].includes(first)) return 'AM';
  if (['RM','LM','RW','LW','AML','AMR'].includes(first)) return 'W';
  if (['CF','ST','FW'].includes(first)) return 'ST';
  return mapByRole(role);
}
function mapByRole(role) {
  const k = (role || '').toLowerCase();
  if (k.includes('keeper')) return 'GK';
  if (k.includes('defender')) return 'CB';
  if (k.includes('midfielder')) return 'CM';
  if (k.includes('attacker') || k.includes('forward')) return 'ST';
  return 'CM';
}

const HEADERS = {
  'Referer': 'https://www.fotmob.com/',
  'Accept':  'application/json, text/plain, */*',
};

async function fetchTeam(fotmobTeamId) {
  const url = `https://www.fotmob.com/api/data/teams?id=${fotmobTeamId}`;
  return fetchWithCache({
    source: 'fotmob', key: `team-${fotmobTeamId}`, url,
    ttlSec: SEASON_TTL, parser: 'json', extraHeaders: HEADERS,
  });
}
async function fetchLeaderboard(seasonId, statKey) {
  const url = `https://data.fotmob.com/stats/${SERIE_A_LEAGUE_ID}/season/${seasonId}/${statKey}.json`;
  return fetchWithCache({
    source: 'fotmob', key: `lb-${seasonId}-${statKey}`, url,
    ttlSec: LEADERBOARD_TTL, parser: 'json', extraHeaders: HEADERS,
  });
}

// Extract the FotMob season id from the team payload. FotMob embeds it in
// stats.players[*].fetchAllUrl: ".../stats/55/season/<id>/<metric>.json".
function extractSeasonId(team) {
  const blob = JSON.stringify(team?.stats?.players || team?.stats || {});
  const m = blob.match(/\/season\/(\d+)\//);
  return m ? m[1] : null;
}

// Pull leaderboards in parallel and return a Map<playerId, {key: {value, rank}}>.
async function fetchAllLeaderboards(seasonId) {
  if (!seasonId || !/^\d+$/.test(String(seasonId))) return new Map();
  const results = await Promise.allSettled(STAT_KEYS.map(k => fetchLeaderboard(seasonId, k)));
  const byPlayer = new Map();
  results.forEach((r, i) => {
    const key = STAT_KEYS[i];
    if (r.status !== 'fulfilled' || !r.value?.body) return;
    const list = r.value.body?.TopLists?.[0]?.StatList || [];
    for (const row of list) {
      const pid = row.ParticipantId || row.ParticiantId;
      if (pid == null) continue;
      const slot = byPlayer.get(pid) || {};
      slot[key] = { value: row.StatValue, rank: row.Rank };
      byPlayer.set(pid, slot);
    }
  });
  return byPlayer;
}

// Normalize a FotMob squad payload + leaderboard map into the shape our
// ingest pipeline consumes: { players: [...], seasons: [...] }
function normalizeSquad(club, team, leaderboards) {
  const groups = team?.squad?.squad || [];
  const players = [];
  const seasons = [];
  for (const g of groups) {
    if (g.title === 'coach') continue;
    for (const m of (g.members || [])) {
      const pos = mapPosition(m.positionIdsDesc, m.role?.fallback || g.title);
      const playerId = `${club.id}-fm-${m.id}`;
      players.push({
        id: playerId,
        entity_id: null,
        name: m.name,
        club_id: club.id,
        club_name: club.name,
        position: pos,
        position_detail: m.positionIdsDesc || m.role?.fallback || null,
        nationality_code: m.ccode || null,
        nationality_name: m.cname || null,
        dob: m.dateOfBirth || null,
        age: m.age || null,
        height_cm: m.height || null,
        foot: null,
        shirt_number: m.shirtNumber || null,
        market_value_eur: m.transferValue || null,
        contract_end: null,
        photo_url: m.id ? `https://images.fotmob.com/image_resources/playerimages/${m.id}.png` : null,
        status: m.injury ? 'injured' : 'fit',
        injury_note: m.injury?.text || null,
        fotmob_id: m.id || null,
      });
      const lb = leaderboards.get(m.id) || {};
      const get = k => {
        const v = lb[k]?.value;
        return v == null ? null : Number(v);
      };
      // Minutes is a total; we use it to convert other totals to per-90.
      const minutes = get('mins_played') ?? 0;
      const per90 = (total) => (total != null && minutes > 0) ? (total * 90 / minutes) : null;

      // Per-90 metrics: prefer FotMob's pre-computed _per_90 keys when
      // available (more accurate than dividing totals because FotMob
      // excludes sub-15-min cameos); else derive from totals/minutes.
      const npxg_p90 = get('expected_goals_per_90') ?? per90(get('expected_goals'));
      const xa_p90   = get('expected_assists_per_90') ?? per90(get('expected_assists'));
      const sca_p90  = per90(get('total_att_assist'));
      const tkl_p90  = per90(get('total_tackle'));
      const int_p90  = per90(get('interception'));

      seasons.push({
        player_id: playerId,
        season: '2025-26',
        competition: 'serie_a',
        // Totals
        minutes,
        matches: minutes ? Math.max(1, Math.round(minutes / 75)) : 0,
        goals:        get('goals')        ?? m.goals   ?? 0,
        assists:      get('goal_assist')  ?? m.assists ?? 0,
        yellow_cards: get('yellow_card')  ?? m.ycards  ?? 0,
        red_cards:    get('red_card')     ?? m.rcards  ?? 0,
        // Per-90 metrics (null if FotMob doesn't cover them — synth
        // supplies a fallback downstream; provenance preserved via the
        // `source` column on the row).
        np_xg:              npxg_p90,
        xa:                 xa_p90,
        sca:                sca_p90,
        padj_tackles:       tkl_p90,
        padj_interceptions: int_p90,
        // Metrics with no clean FotMob mapping — left null so synth
        // ingest can supply approximate values without overriding real
        // data. See PLAYERS.md → "Metric provenance".
        gca:          null,     // not the same as big_chance_created
        prog_passes:  null,
        prog_carries: null,
        pass_pct:     null,
        xt_p90:       null,
        // Direct fields
        rating: get('rating') ?? m.rating ?? null,
        // Form-index is a 0-100 derivative of season rating until the
        // synth match log gets replaced with real event data.
        form_index: m.rating ? Math.round(((m.rating - 6.0) / 2.0) * 100) : null,
        source: 'fotmob',
      });
    }
  }
  return { players, seasons, season_id: extractSeasonId(team) };
}

// Top-level: fetch one club's data via FotMob. Returns { ok, players, seasons, raw }
async function fetchClub(club) {
  if (!club.fotmobId) return { ok: false, reason: 'no_fotmob_id' };
  const tr = await fetchTeam(club.fotmobId);
  if (!tr || tr.status !== 200 || !tr.body) {
    return { ok: false, reason: `team_fetch_${tr?.status || 'failed'}`, raw: tr };
  }
  return { ok: true, team: tr.body, fetched_at: tr.fetched_at };
}

module.exports = {
  source: 'fotmob',
  ENABLED: true,            // FotMob is our blessed real source
  CLUBS,
  fetchClub,
  fetchAllLeaderboards,
  normalizeSquad,
  extractSeasonId,
};
