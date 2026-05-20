// lib/players/data-sources.js
//
// Pluggable data-source adapters for the Player Console.
//
// Phase 1 ships with synthesized adapters: deterministic, role-aware
// distributions seeded from real squad context where available
// (Cagliari uses dashboard_entities + entity_stats from FotMob).
// Higher-fidelity public sources (FBref, Understat, Transfermarkt) can
// be dropped in by implementing the same interface — the rest of the
// system never sees the difference.
//
// Each adapter exposes:
//   fetchSquad(clubId)          -> { players: [...bio...] }
//   fetchSeasonStats(playerId)  -> per-90 metric bundle
//   fetchMatchLog(playerId)     -> per-match rows
//   fetchActionGrids(playerId, matchDate, position) -> { touches, defensive, ... }
//   fetchMarketValueHistory(playerId)
//   fetchInjuries(playerId)
//
// The current implementation is the SYNTH adapter. Real adapters
// (FBrefAdapter, UnderstatAdapter, TransfermarktAdapter) should live
// alongside as separate modules and be selected per club / per metric
// in ingest.js. See PLAYERS.md for the data-fidelity matrix.

const SERIE_A_CLUBS = require('./serie-a-clubs');

// ── Seedable deterministic PRNG (mulberry32) so re-runs are stable ─────
function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const norm = (a, b) => (a + b) / 2 + ((Math.random() - 0.5) * (b - a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Position-archetype metric centers (per-90 unless flagged otherwise).
// Pulled from public Serie A medians; values are decision-grade not exact.
const ROLE_CENTERS = {
  GK: { np_xg: 0, xa: 0.01, prog_passes: 1.2, prog_carries: 0, padj_tackles: 0.1, padj_interceptions: 0.4, pressures: 1, pass_pct: 75, aerial_win_pct: 30, xt_p90: 0.02, sca: 0.3, gca: 0.05, psxg_minus_ga: 0.05, save_pct: 70 },
  CB: { np_xg: 0.05, xa: 0.04, prog_passes: 4.2, prog_carries: 1.5, padj_tackles: 2.0, padj_interceptions: 1.8, pressures: 14, pass_pct: 86, aerial_win_pct: 65, xt_p90: 0.08, sca: 0.8, gca: 0.1 },
  FB: { np_xg: 0.08, xa: 0.12, prog_passes: 4.8, prog_carries: 3.1, padj_tackles: 2.3, padj_interceptions: 1.4, pressures: 18, pass_pct: 79, aerial_win_pct: 48, xt_p90: 0.14, sca: 1.8, gca: 0.2 },
  DM: { np_xg: 0.07, xa: 0.09, prog_passes: 6.1, prog_carries: 1.9, padj_tackles: 2.8, padj_interceptions: 1.9, pressures: 20, pass_pct: 87, aerial_win_pct: 52, xt_p90: 0.12, sca: 1.7, gca: 0.2 },
  CM: { np_xg: 0.13, xa: 0.16, prog_passes: 5.6, prog_carries: 2.4, padj_tackles: 2.1, padj_interceptions: 1.3, pressures: 19, pass_pct: 84, aerial_win_pct: 50, xt_p90: 0.18, sca: 2.6, gca: 0.3 },
  AM: { np_xg: 0.22, xa: 0.24, prog_passes: 4.9, prog_carries: 3.0, padj_tackles: 1.4, padj_interceptions: 0.8, pressures: 18, pass_pct: 81, aerial_win_pct: 42, xt_p90: 0.26, sca: 3.8, gca: 0.5 },
  W : { np_xg: 0.24, xa: 0.21, prog_passes: 3.6, prog_carries: 4.6, padj_tackles: 1.5, padj_interceptions: 0.8, pressures: 18, pass_pct: 78, aerial_win_pct: 38, xt_p90: 0.28, sca: 3.6, gca: 0.5 },
  ST: { np_xg: 0.42, xa: 0.15, prog_passes: 2.4, prog_carries: 2.6, padj_tackles: 0.7, padj_interceptions: 0.4, pressures: 17, pass_pct: 74, aerial_win_pct: 55, xt_p90: 0.30, sca: 2.4, gca: 0.6 },
};

const ROLE_DETAILS = {
  GK: ['Sweeper-keeper','Shot-stopper','Distribution specialist'],
  CB: ['Ball-playing CB','Stopper CB','Aggressor CB','Sweeper CB'],
  FB: ['Overlapping FB','Inverted FB','Defensive FB','Wing-back'],
  DM: ['Single pivot','Ball-winner','Deep-lying playmaker'],
  CM: ['Box-to-box','Mezzala','Tempo controller'],
  AM: ['Classic #10','Shadow striker','Wide creator'],
  W : ['Inside forward','Wide forward','Touchline winger'],
  ST: ['Target #9','False 9','Pressing forward','Poacher'],
};

const NATIONS = [
  ['IT','Italy'],['IT','Italy'],['IT','Italy'],['IT','Italy'],['IT','Italy'],['IT','Italy'],
  ['AR','Argentina'],['BR','Brazil'],['FR','France'],['ES','Spain'],['PT','Portugal'],['DE','Germany'],
  ['NL','Netherlands'],['BE','Belgium'],['TR','Türkiye'],['CO','Colombia'],['UY','Uruguay'],
  ['SN','Senegal'],['CI','Côte d\'Ivoire'],['GH','Ghana'],['NG','Nigeria'],['MA','Morocco'],
  ['HR','Croatia'],['RS','Serbia'],['PL','Poland'],['DK','Denmark'],['NO','Norway'],
  ['EC','Ecuador'],['AL','Albania'],
];

const FIRST_NAMES = ['Marco','Lorenzo','Alessandro','Davide','Matteo','Giovanni','Andrea','Stefano','Riccardo','Federico','Antonio','Francesco','Tommaso','Diego','Gabriel','Lucas','João','Pedro','Miguel','Sergio','Adrián','Hakan','Yusuf','Hamza','Mehmet','Kévin','Anthony','Romain','Jens','Lars','Sven','Aleksandar','Nikola','Krzysztof','Jakub','Mads','Søren','Oluwafemi','Ibrahim','Mamadou','Demba','Boubacar','Ousmane','Joseph','Daniel','Samuele'];
const LAST_NAMES_BASE = ['Bianchi','Romano','Esposito','Gallo','Conti','Marini','Greco','Costa','Mancini','Bruno','Russo','Caputo','Ferrari','Moretti','Rinaldi','Galli','Vitali','Silva','Souza','Lima','Costa','Gomes','García','Fernández','Martínez','López','Yıldız','Kaya','Demir','Çelik','Şahin','Dubois','Martin','Bernard','Petit','Mueller','Schmidt','Jansen','Visser','Petković','Marković','Lewandowski','Nowak','Hansen','Andersen','Pedersen','Diop','Sané','Touré','Diallo'];

function nameFor(playerSeed, clubId) {
  const r = rng(playerSeed);
  const fn = FIRST_NAMES[Math.floor(r() * FIRST_NAMES.length)];
  const ln = LAST_NAMES_BASE[Math.floor(r() * LAST_NAMES_BASE.length)];
  return `${fn} ${ln}`;
}

function nationFor(seed) {
  const r = rng(seed);
  return NATIONS[Math.floor(r() * NATIONS.length)];
}

// Squad template: 25-player squad with realistic position split
const SQUAD_TEMPLATE = [
  { pos: 'GK', n: 3 },
  { pos: 'CB', n: 5 },
  { pos: 'FB', n: 4 },
  { pos: 'DM', n: 2 },
  { pos: 'CM', n: 4 },
  { pos: 'AM', n: 2 },
  { pos: 'W',  n: 3 },
  { pos: 'ST', n: 2 },
];

// ── SYNTH ADAPTER ─────────────────────────────────────────────────────
function synthSquad(clubId, clubName, cagliariOverrides = []) {
  const players = [];
  const baseSeed = hashStr(clubId);
  let idx = 0;
  let shirt = 1;
  for (const group of SQUAD_TEMPLATE) {
    for (let i = 0; i < group.n; i++) {
      const seed = baseSeed + idx * 7919;
      const r = rng(seed);
      const detail = ROLE_DETAILS[group.pos][Math.floor(r() * ROLE_DETAILS[group.pos].length)];
      const [ccode, cname] = nationFor(seed + 1);
      const age = Math.round(18 + r() * 18);                // 18-36
      const dob = `${2026 - age}-${String(1 + Math.floor(r()*12)).padStart(2,'0')}-${String(1 + Math.floor(r()*28)).padStart(2,'0')}`;
      const height = Math.round(168 + r() * 25);
      // Tier-driven market value: bigger clubs get higher mean.
      const tierMult = clubTierMultiplier(clubId);
      const baseMV =
        group.pos === 'ST' ? 9 : group.pos === 'W' ? 8 : group.pos === 'AM' ? 7 :
        group.pos === 'CM' || group.pos === 'DM' ? 6 :
        group.pos === 'CB' || group.pos === 'FB' ? 5 : 4;
      const ageCurve = age < 23 ? 1.1 : age < 28 ? 1.3 : age < 31 ? 1 : 0.55;
      const marketValueEur = Math.round(baseMV * tierMult * ageCurve * (0.6 + r() * 0.9) * 1_000_000);
      const contractEnd = `${2026 + Math.floor(r() * 4) + 1}-06-30`;
      players.push({
        id: `${clubId}-p${String(idx + 1).padStart(2,'0')}`,
        club_id: clubId,
        club_name: clubName,
        name: nameFor(seed + 17, clubId),
        position: group.pos,
        position_detail: detail,
        nationality_code: ccode,
        nationality_name: cname,
        age, dob, height_cm: height,
        foot: r() > 0.78 ? 'left' : 'right',
        shirt_number: shirt++,
        market_value_eur: marketValueEur,
        contract_end: contractEnd,
        photo_url: null,
        status: r() < 0.05 ? 'injured' : r() < 0.07 ? 'doubtful' : 'fit',
        injury_note: null,
      });
      idx++;
    }
  }
  // Splice in Cagliari-specific overrides if provided (from dashboard_entities).
  for (const o of cagliariOverrides) {
    // replace the first player at the matching position; if none, push.
    const slot = players.findIndex(p => p.position === o.position && !p.__override);
    if (slot >= 0) players[slot] = { ...players[slot], ...o, __override: true };
    else players.push({ ...players[0], ...o, __override: true });
  }
  return players;
}

function clubTierMultiplier(clubId) {
  const elite = ['inter','milan','juventus','napoli','roma','atalanta','lazio'];
  const mid   = ['fiorentina','bologna','torino'];
  if (elite.includes(clubId)) return 2.4;
  if (mid.includes(clubId)) return 1.5;
  return 1;
}

// Synthesize season stats anchored on the role centers + per-player noise.
function synthSeasonStats(player, seedSalt = 'season') {
  const center = ROLE_CENTERS[player.position] || ROLE_CENTERS.CM;
  const r = rng(hashStr(player.id + seedSalt));
  const noise = (mu, sd) => Math.max(0, mu + (r() - 0.5) * sd * 2);
  const matches = 8 + Math.floor(r() * 22);                   // 8-30
  const startProp = 0.5 + r() * 0.45;
  const minutes = Math.round(matches * 80 * startProp);
  // Slight talent factor — top players in elite clubs trend higher.
  const tier = clubTierMultiplier(player.club_id);
  const talent = 0.85 + (tier - 1) * 0.18 + r() * 0.35;       // ~0.85-1.7
  const per90 = {};
  for (const k of Object.keys(center)) {
    const base = center[k];
    // pct-style metrics use tighter noise; counts use wider.
    if (/pct/.test(k))  per90[k] = clamp(noise(base, base * 0.07) * (0.95 + (talent - 1) * 0.05), 0, 100);
    else                per90[k] = noise(base * talent, base * 0.45);
  }
  // Aggregate totals
  const totals = {
    minutes, matches,
    starts: Math.round(matches * startProp),
    goals: Math.round((per90.np_xg || 0) * (minutes / 90) * (0.8 + r() * 0.5)),
    npg:   Math.round((per90.np_xg || 0) * (minutes / 90) * (0.8 + r() * 0.5)),
    assists: Math.round((per90.xa || 0) * (minutes / 90) * (0.8 + r() * 0.5)),
    yellow_cards: Math.floor(matches * 0.18),
    red_cards: r() < 0.04 ? 1 : 0,
  };
  return { per90, totals };
}

// Per-match log — 10 most-recent matches (deterministic by seed).
function synthMatchLog(player) {
  const out = [];
  const today = new Date();
  const r = rng(hashStr(player.id + 'matches'));
  const tier = clubTierMultiplier(player.club_id);
  const center = ROLE_CENTERS[player.position] || ROLE_CENTERS.CM;
  for (let i = 9; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i * 7 - Math.floor(r() * 2));
    const minutes = r() < 0.15 ? Math.round(15 + r()*45) : Math.round(70 + r()*25);
    const xg = (center.np_xg || 0.1) * (minutes / 90) * (0.4 + r()*1.6);
    const xa = (center.xa || 0.1) * (minutes / 90) * (0.4 + r()*1.6);
    const goals = r() < clamp(xg, 0, 0.7) ? 1 : 0;
    const assists = r() < clamp(xa, 0, 0.7) ? 1 : 0;
    // perf composite — blend output, defensive, possession proxies, scaled 0-100
    const rating = clamp(6.0 + (xg + xa) * 4 + (r() - 0.5) * 1.6 + (tier - 1) * 0.4, 4.5, 9.5);
    const perfIndex = clamp((rating - 5) * 22, 0, 100);
    const opponents = ['Inter','Milan','Juventus','Napoli','Roma','Lazio','Atalanta','Bologna','Fiorentina','Torino','Lecce','Genoa','Como','Udinese','Verona','Parma','Pisa','Sassuolo','Cremonese','Cagliari'].filter(x => x.toLowerCase() !== player.club_name.toLowerCase());
    const opp = opponents[Math.floor(r() * opponents.length)];
    out.push({
      match_date: d.toISOString().slice(0,10),
      opponent: opp,
      home_away: r() > 0.5 ? 'H' : 'A',
      result: r() < 0.42 ? 'W' : r() < 0.7 ? 'D' : 'L',
      minutes, goals, assists,
      np_xg: +xg.toFixed(2),
      xa: +xa.toFixed(2),
      shots: Math.round((xg / 0.12) + r() * 2),
      sot: Math.round((xg / 0.18) + r()),
      key_passes: Math.round((xa / 0.1) + r() * 2),
      prog_passes: Math.round((center.prog_passes || 3) * (minutes / 90) + r() * 2),
      prog_carries: Math.round((center.prog_carries || 2) * (minutes / 90) + r() * 2),
      tackles: Math.round((center.padj_tackles || 1.5) * (minutes / 90) + r()),
      interceptions: Math.round((center.padj_interceptions || 1.0) * (minutes / 90) + r()),
      pressures: Math.round((center.pressures || 15) * (minutes / 90) + r() * 4),
      recoveries: Math.round(4 + r() * 6),
      pass_pct: clamp((center.pass_pct || 80) + (r() - 0.5) * 8, 50, 99),
      rating: +rating.toFixed(2),
      perf_index: +perfIndex.toFixed(1),
      yellow: r() < 0.12 ? 1 : 0,
      red: r() < 0.01 ? 1 : 0,
    });
  }
  return out;
}

// Position-aware density grid (16 columns x 10 rows, attacking left→right).
// Returns object with one grid per layer.
function synthActionGrids(player, matchDateSeed) {
  const seed = hashStr(player.id + (matchDateSeed || ''));
  const r = rng(seed);
  // Centers vary by position (col,row) on a 16x10 grid (0,0)=own corner.
  const POSITION_CENTERS = {
    GK: { touches: [1.0, 5], defensive: [1.5, 5], prog_pass: [2, 5], shots: [-1, -1], pressures: [-1, -1] },
    CB: { touches: [4.0, 5], defensive: [3.5, 5], prog_pass: [4.5, 5], shots: [10, 5], pressures: [4.5, 5] },
    FB: { touches: [7.0, 1], defensive: [4.5, 1], prog_pass: [7.5, 1], shots: [12, 3], pressures: [6.0, 1] },
    DM: { touches: [7.0, 5], defensive: [6.5, 5], prog_pass: [8.0, 5], shots: [11, 5], pressures: [7.0, 5] },
    CM: { touches: [9.0, 5], defensive: [8.0, 5], prog_pass: [9.0, 5], shots: [12, 5], pressures: [8.5, 5] },
    AM: { touches: [11.5, 5], defensive: [10.5, 5], prog_pass: [11.5, 5], shots: [13, 5], pressures: [10.5, 5] },
    W : { touches: [12.5, 1.5], defensive: [10.0, 1.5], prog_pass: [12.5, 2], shots: [13.5, 4], pressures: [11.0, 1.5] },
    ST: { touches: [13.5, 5], defensive: [11.5, 5], prog_pass: [12.5, 5], shots: [14.0, 5], pressures: [12.5, 5] },
  };
  const cfg = POSITION_CENTERS[player.position] || POSITION_CENTERS.CM;
  const out = {};
  const layers = ['touches','defensive','prog_pass','shots','pressures'];
  for (const layer of layers) {
    const grid = Array.from({ length: 16 }, () => Array(10).fill(0));
    const center = cfg[layer];
    if (!center || center[0] < 0) { out[layer] = { grid, total: 0 }; continue; }
    // FB players can be left or right — randomize side per player
    let [cx, cy] = center;
    if (player.position === 'FB' || player.position === 'W') {
      if (rng(seed + 1)() < 0.5) cy = 10 - cy;
    }
    const intensityByLayer = { touches: 60, defensive: 18, prog_pass: 14, shots: 4, pressures: 22 };
    const total = Math.round(intensityByLayer[layer] * (0.7 + r() * 0.8));
    // Spread points around (cx, cy) with Gaussian-ish kernel
    for (let i = 0; i < total; i++) {
      let x = cx + (r() - 0.5) * 5 + (r() - 0.5) * 2;
      let y = cy + (r() - 0.5) * 5;
      x = Math.max(0, Math.min(15.999, x));
      y = Math.max(0, Math.min(9.999, y));
      grid[Math.floor(x)][Math.floor(y)]++;
    }
    out[layer] = { grid, total };
  }
  return out;
}

// Synth market-value history — 8 monthly samples ending at current value.
function synthMarketValueHistory(player) {
  const out = [];
  const r = rng(hashStr(player.id + 'mv'));
  const today = new Date();
  const trend = (r() - 0.4) * 0.04;                 // slope per month, slight upward bias
  for (let i = 7; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const factor = 1 - trend * i + (r() - 0.5) * 0.05;
    out.push({
      as_of_date: d.toISOString().slice(0,10),
      value_eur: Math.max(50_000, Math.round((player.market_value_eur || 1_000_000) * factor)),
    });
  }
  return out;
}

// Synth injury history — 0-2 entries per player.
function synthInjuries(player) {
  const r = rng(hashStr(player.id + 'inj'));
  const n = r() < 0.35 ? 1 : r() < 0.5 ? 2 : 0;
  const out = [];
  const today = new Date();
  for (let i = 0; i < n; i++) {
    const start = new Date(today); start.setMonth(start.getMonth() - 2 - Math.floor(r() * 12));
    const days = 7 + Math.floor(r() * 50);
    const end = new Date(start); end.setDate(end.getDate() + days);
    const types = ['Hamstring strain','Ankle sprain','Knee ligament','Muscular fatigue','Concussion protocol','Calf strain','Adductor strain'];
    out.push({
      injury: types[Math.floor(r() * types.length)],
      started_on: start.toISOString().slice(0,10),
      ended_on: end < today ? end.toISOString().slice(0,10) : null,
      days_out: days,
      matches_missed: Math.max(1, Math.floor(days / 5)),
    });
  }
  return out;
}

module.exports = {
  SERIE_A_CLUBS,
  ROLE_CENTERS,
  ROLE_DETAILS,
  synthSquad,
  synthSeasonStats,
  synthMatchLog,
  synthActionGrids,
  synthMarketValueHistory,
  synthInjuries,
  clubTierMultiplier,
  rng, hashStr,
};
