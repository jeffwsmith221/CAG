// lib/fotmob-sync.js — Pull Cagliari club / coach / player data from FotMob into our DB.
//
// Two sources:
//   1. /api/data/teams?id=8529        — squad bio + per-player headline stats
//   2. data.fotmob.com/stats/<league>/season/<id>/<statKey>.json — full per-metric
//      league leaderboards used to derive deep per-player stats (xG, xA, etc.)
//
// Writes to:
//   - dashboard_entities (new columns: fotmob_id, dob, age, nationality_code, height_cm,
//     shirt_number, position_id, positions_desc, role_key, market_value_eur, fotmob_last_synced)
//   - entity_stats       (key/value rows per entity per stat)
//   - entity_facts       (key/value rows per entity per non-numeric fact)

const CAGLIARI_TEAM_ID = 8529;
const SERIE_A_LEAGUE_ID = 55;

const TEAM_URL = `https://www.fotmob.com/api/data/teams?id=${CAGLIARI_TEAM_ID}`;

// Stat leaderboards we pull from data.fotmob.com. Each lands in entity_stats with the
// key on the left. Display labels keep parity with FotMob's own copy.
const STAT_KEYS = [
  ['rating',                       'FotMob rating'],
  ['goals',                        'Goals'],
  ['goal_assist',                  'Assists'],
  ['_goals_and_goal_assist',       'Goals + Assists'],
  ['expected_goals',               'Expected goals (xG)'],
  ['expected_goals_per_90',        'xG per 90'],
  ['expected_goalsontarget',       'xGOT'],
  ['expected_assists',             'Expected assists (xA)'],
  ['expected_assists_per_90',      'xA per 90'],
  ['_expected_goals_and_expected_assists_per_90', 'xG + xA per 90'],
  ['big_chance_created',           'Big chances created'],
  ['total_att_assist',             'Chances created'],
  ['won_contest',                  'Successful dribbles per 90'],
  ['total_scoring_att',            'Shots per 90'],
  ['ontarget_scoring_att',         'Shots on target per 90'],
  ['accurate_pass',                'Accurate passes per 90'],
  ['accurate_long_balls',          'Accurate long balls per 90'],
  ['mins_played',                  'Minutes played'],
  ['goals_per_90',                 'Goals per 90'],
  ['total_tackle',                 'Tackles per 90'],
  ['interception',                 'Interceptions per 90'],
  ['effective_clearance',          'Clearances per 90'],
  ['outfielder_block',             'Blocks per 90'],
  ['ball_recovery',                'Recoveries per 90'],
  ['defensive_contributions',      'Defensive actions per 90'],
  ['poss_won_att_3rd',             'Possession won final 3rd per 90'],
  ['clean_sheet',                  'Clean sheets'],
  ['_save_percentage',             'Save %'],
  ['saves',                        'Saves per 90'],
  ['_goals_prevented',             'Goals prevented'],
  ['goals_conceded',               'Goals conceded per 90'],
  ['yellow_card',                  'Yellow cards'],
  ['red_card',                     'Red cards'],
  ['fouls',                        'Fouls committed per 90'],
];

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 ' +
                '(KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  'Accept':          'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer':         'https://www.fotmob.com/',
};

// ── Name normalisation ───────────────────────────────────────────────────────
// FotMob writes "Semih Kiliçsoy"; our DB has "Semih Kılıçsoy". Last-token match
// after diacritic stripping handles every Cagliari name in the current squad.
function norm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // strip diacritics
    .replace(/[ıİ]/g, 'i').replace(/[ş]/g, 's')          // turkish exceptions NFD misses
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function surnameOf(name) {
  const tokens = norm(name).split(' ').filter(t => t && t.length > 1);
  return tokens[tokens.length - 1] || norm(name);
}

// Given a list of DB entity rows and a FotMob member, return the entity that
// best matches by surname. Returns null if no confident match.
function matchEntity(entityRows, fotmobName) {
  const fmSurname = surnameOf(fotmobName);
  // Pass 1 — exact surname
  let hit = entityRows.find(e => surnameOf(e.name) === fmSurname);
  if (hit) return hit;
  // Pass 2 — FotMob surname appears anywhere in the DB name (or vice versa)
  hit = entityRows.find(e => norm(e.name).includes(fmSurname) || norm(fotmobName).includes(surnameOf(e.name)));
  return hit || null;
}

// ── Network ──────────────────────────────────────────────────────────────────
async function fetchJSON(url) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(url, { headers: FETCH_HEADERS, signal: ac.signal });
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// ── Migration ────────────────────────────────────────────────────────────────
function ensureSchema(db) {
  const cols = db.prepare('PRAGMA table_info(dashboard_entities)').all().map(c => c.name);
  const wanted = [
    ['fotmob_id',          'INTEGER'],
    ['dob',                'TEXT'],
    ['age',                'INTEGER'],
    ['nationality_code',   'TEXT'],
    ['nationality_name',   'TEXT'],
    ['height_cm',          'INTEGER'],
    ['shirt_number',       'INTEGER'],
    ['role_key',           'TEXT'],
    ['position_id',        'INTEGER'],
    ['positions_desc',     'TEXT'],
    ['market_value_eur',   'INTEGER'],
    ['fotmob_last_synced', 'TEXT'],
  ];
  for (const [c, t] of wanted) {
    if (!cols.includes(c)) db.exec(`ALTER TABLE dashboard_entities ADD COLUMN ${c} ${t}`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_stats (
      entity_id   TEXT NOT NULL,
      stat_key    TEXT NOT NULL,
      stat_label  TEXT,
      stat_value  REAL,
      stat_format TEXT,
      rank_in_league INTEGER,
      season_id   TEXT,
      updated_at  TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (entity_id, stat_key)
    );
    CREATE TABLE IF NOT EXISTS entity_facts (
      entity_id  TEXT NOT NULL,
      fact_key   TEXT NOT NULL,
      fact_label TEXT,
      fact_value TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (entity_id, fact_key)
    );
  `);
}

// Module-level single-flight lock so two callers can't run the sync at once.
// Prevents accidental hammering of FotMob and partial-write contention.
let _inFlight = null;

// ── Sync orchestrator ────────────────────────────────────────────────────────
async function syncCagliari(db) {
  if (_inFlight) {
    const err = new Error('sync_in_progress');
    err.code = 'sync_in_progress';
    throw err;
  }
  _inFlight = (async () => {
    ensureSchema(db);
    const startedAt = Date.now();
    const log = [];

    // ── PHASE 1: NETWORK — pull everything into memory before touching the DB.
    // This keeps the transaction below short and lets us either commit a fully
    // consistent snapshot or roll back without any half-written state.
    const team = await fetchJSON(TEAM_URL);
    log.push(`Fetched team payload (${TEAM_URL})`);

    const seasonId = extractSeasonId(team) || `${SERIE_A_LEAGUE_ID}-current`;

    const entityRows = db.prepare(`SELECT id, name, type FROM dashboard_entities`).all();
    const clubEntity = entityRows.find(e => e.type === 'club');

    // Walk the squad → entity updates + headline inline stats.
    let matched = 0; const unmatched = [];
    const entityUpdates = [];               // { entId, ...fields }
    const inlineStats   = [];               // { entId, key, label, value, format }
    const playerFotmobIdByEntity = {};
    const squad = team?.squad?.squad || [];
    for (const group of squad) {
      for (const m of (group.members || [])) {
        const ent = matchEntity(entityRows, m.name);
        if (!ent) { unmatched.push(m.name); continue; }
        entityUpdates.push({
          entId: ent.id,
          fotmob_id: m.id || null,
          dob: m.dateOfBirth || null,
          age: Number.isFinite(m.age) ? m.age : null,
          nationality_code: m.ccode || null,
          nationality_name: m.cname || null,
          height_cm: m.height || null,
          shirt_number: m.shirtNumber || null,
          role_key: m?.role?.key || null,
          position_id: m.positionId || null,
          positions_desc: m.positionIdsDesc || null,
          market_value_eur: m.transferValue || null,
        });
        if (m.role?.key !== 'coach') {
          const push = (k, l, v, f) => v != null && inlineStats.push({ entId: ent.id, key: k, label: l, value: v, format: f });
          push('rating',        'FotMob rating', m.rating,    'fraction');
          push('goals',         'Goals',         m.goals,     'number');
          push('goal_assist',   'Assists',       m.assists,   'number');
          push('yellow_card',   'Yellow cards',  m.ycards,    'number');
          push('red_card',      'Red cards',     m.rcards,    'number');
          push('penalty_taken', 'Penalties taken', m.penalties,'number');
        }
        if (m.id) playerFotmobIdByEntity[ent.id] = m.id;
        matched++;
      }
    }
    log.push(`Matched ${matched} squad members; unmatched: ${unmatched.join(', ') || 'none'}`);

    // Club facts.
    const clubFacts = [];
    if (clubEntity) {
      const d = team.details || {};
      const faq = (d.faqJSONLD?.mainEntity || []).reduce((m, q) => {
        m[q.name] = q.acceptedAnswer?.text || '';
        return m;
      }, {});
      const stadium  = extractFromFaq(faq, /stadium .* called/i) || extractFromFaq(faq, /is .* located/i) || null;
      const capacity = numberFromFaq(faq, /capacity for/i);
      const opened   = numberFromFaq(faq, /opened in/i);
      const nextMatch = team.overview?.nextMatch || null;
      const lastMatch = team.overview?.lastMatch || null;
      const form = (team.overview?.teamForm || []).map(t => t.resultString).filter(Boolean).join('');
      [
        ['country',          'Country',           d.country],
        ['latest_season',    'Season',            d.latestSeason],
        ['gender',           'Squad',             d.gender],
        ['stadium_name',     'Stadium',           stadium],
        ['stadium_capacity', 'Stadium capacity',  capacity ? String(capacity) : null],
        ['stadium_opened',   'Stadium opened',    opened ? String(opened) : null],
        ['form_recent',      'Recent form (last 5+)', form || null],
        ['next_opponent',    'Next opponent',     opponentLabel(nextMatch, CAGLIARI_TEAM_ID)],
        ['next_kickoff',     'Next kickoff (UTC)', nextMatch?.status?.utcTime || null],
        ['last_opponent',    'Last opponent',     opponentLabel(lastMatch, CAGLIARI_TEAM_ID)],
        ['last_result',      'Last result',       lastMatch?.status?.scoreStr || null],
      ].forEach(([k, l, v]) => v != null && v !== '' && clubFacts.push({ key: k, label: l, value: v }));
    }

    // Per-metric leaderboards — fetch all in parallel, accumulate in memory.
    const leaderboardStats = []; // { entId, key, label, value, format, rank }
    let failedLeaderboards = 0;
    if (seasonId && /^\d+$/.test(String(seasonId))) {
      const idToEntityId = Object.fromEntries(Object.entries(playerFotmobIdByEntity).map(([eId, fId]) => [fId, eId]));
      const results = await Promise.allSettled(STAT_KEYS.map(async ([key, label]) => {
        const url = `https://data.fotmob.com/stats/${SERIE_A_LEAGUE_ID}/season/${seasonId}/${key}.json`;
        const payload = await fetchJSON(url);
        const list = payload?.TopLists?.[0]?.StatList || [];
        const fmt  = payload?.TopLists?.[0]?.StatFormat || (key.includes('per_90') ? 'fraction' : 'number');
        for (const row of list) {
          const fmId = row.ParticipantId || row.ParticiantId; // FotMob's own typo
          const entId = idToEntityId[fmId];
          if (!entId) continue;
          leaderboardStats.push({ entId, key, label, value: row.StatValue ?? null, format: fmt, rank: row.Rank || null });
        }
      }));
      failedLeaderboards = results.filter(r => r.status === 'rejected').length;
    } else {
      log.push(`Skipped leaderboards — no numeric season id (got ${seasonId}).`);
    }

    // ── PHASE 2: COMMIT — single transaction, all-or-nothing.
    // For each touched entity we wipe its prior FotMob rows first so stale
    // metrics from a previous season or older leaderboard don't linger.
    const touchedEntityIds = new Set([
      ...entityUpdates.map(u => u.entId),
      ...(clubEntity ? [clubEntity.id] : []),
    ]);

    const updEntity = db.prepare(`UPDATE dashboard_entities SET
      fotmob_id=?, dob=?, age=?, nationality_code=?, nationality_name=?,
      height_cm=?, shirt_number=?, role_key=?, position_id=?, positions_desc=?,
      market_value_eur=?, fotmob_last_synced=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
      WHERE id=?`);
    const delStats  = db.prepare(`DELETE FROM entity_stats WHERE entity_id=?`);
    const delFacts  = db.prepare(`DELETE FROM entity_facts WHERE entity_id=?`);
    // OR REPLACE — wipe-before-write means there are no stale rows, but a stat
    // can appear in both the inline squad payload and a leaderboard (goals,
    // assists, rating). Leaderboard rows are inserted second and win, because
    // they carry the league rank which the inline payload lacks.
    const insStat   = db.prepare(`INSERT OR REPLACE INTO entity_stats
      (entity_id, stat_key, stat_label, stat_value, stat_format, rank_in_league, season_id, updated_at)
      VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
    const insFact   = db.prepare(`INSERT OR REPLACE INTO entity_facts
      (entity_id, fact_key, fact_label, fact_value, updated_at)
      VALUES (?,?,?,?,CURRENT_TIMESTAMP)`);

    const commit = db.transaction(() => {
      // Wipe before write — guarantees no rows survive a metric being removed
      // from FotMob's leaderboard / a player leaving the squad.
      for (const id of touchedEntityIds) { delStats.run(id); delFacts.run(id); }

      for (const u of entityUpdates) {
        updEntity.run(
          u.fotmob_id, u.dob, u.age, u.nationality_code, u.nationality_name,
          u.height_cm, u.shirt_number, u.role_key, u.position_id, u.positions_desc,
          u.market_value_eur, u.entId,
        );
      }
      for (const s of inlineStats)      insStat.run(s.entId, s.key, s.label, s.value, s.format, null, seasonId);
      for (const s of leaderboardStats) insStat.run(s.entId, s.key, s.label, s.value, s.format, s.rank, String(seasonId));
      for (const f of clubFacts)        insFact.run(clubEntity.id, f.key, f.label, f.value);
      if (clubEntity) insFact.run(clubEntity.id, 'fotmob_last_synced', 'Last synced', new Date().toISOString());
    });
    commit();

    log.push(`Pulled ${STAT_KEYS.length} leaderboards (${failedLeaderboards} failed); ${leaderboardStats.length} stat rows written.`);
    if (clubEntity) log.push(`Wrote ${clubFacts.length} club facts.`);

    return {
      ok: true,
      ms: Date.now() - startedAt,
      matched,
      unmatched,
      statsWritten: inlineStats.length + leaderboardStats.length,
      seasonId,
      log,
    };
  })();
  try { return await _inFlight; }
  finally { _inFlight = null; }
}

// ── Helpers for the FAQ JSON-LD nuggets FotMob ships in details ──────────────
function extractFromFaq(faq, re) {
  for (const [q, a] of Object.entries(faq)) {
    if (re.test(q)) {
      const m = a.match(/called ([^.]+)\./i) || a.match(/located in ([^,]+),/i);
      if (m) return m[1].trim();
      return a;
    }
  }
  return null;
}
function numberFromFaq(faq, re) {
  for (const [q, a] of Object.entries(faq)) {
    if (re.test(q)) {
      const m = a.match(/(\d{3,5})/);
      if (m) return Number(m[1]);
    }
  }
  return null;
}
function opponentLabel(match, ourId) {
  if (!match) return null;
  const home = match.home || match.homeTeam || {};
  const away = match.away || match.awayTeam || {};
  if (home.id === ourId || home.teamId === ourId) return `${away.name || away.teamName || ''} (A)`;
  if (away.id === ourId || away.teamId === ourId) return `${home.name || home.teamName || ''} (H)`;
  return null;
}
function extractSeasonId(team) {
  // The team payload sprinkles fetchAllUrl strings like
  //   https://data.fotmob.com/stats/55/season/27044/goals.json
  // Pull the season id out of any one of them.
  const blob = JSON.stringify(team?.stats?.players || []);
  const m = blob.match(/\/season\/(\d+)\//);
  return m ? m[1] : null;
}

module.exports = { syncCagliari, ensureSchema };
