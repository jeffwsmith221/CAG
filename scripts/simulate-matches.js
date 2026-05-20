// scripts/simulate-matches.js — Monte-Carlo Serie A match simulator.
//
// Pulls each club's top-XI from the FotMob-ingested player_seasons table,
// derives an attacking strength (Σ np_xG/90 + xA/90 of outfielders, weighted
// by minutes), a defensive strength (GK PSxG-GA + back-line tackles/int/blocks)
// and a squad rating (minutes-weighted FotMob rating of top-XI).
//
// Then it runs N=20,000 Poisson draws per fixture to estimate
// win/draw/loss probabilities and the modal scoreline. Output is text — meant
// to be eyeballed in the terminal, not exposed via the API.

const db = require('../db/database');

const N_SIMS = 20000;
const HOME_ADVANTAGE = 1.12;          // Serie A long-run home goals multiplier
const LEAGUE_AVG_GOALS = 1.35;        // ~per team, per match, 2024-25 baseline

const CLUB_LABEL = {
  cagliari: 'Cagliari', inter: 'Inter', milan: 'Milan', juventus: 'Juventus',
  napoli: 'Napoli', roma: 'Roma', lazio: 'Lazio', atalanta: 'Atalanta',
  bologna: 'Bologna', fiorentina: 'Fiorentina', torino: 'Torino',
  udinese: 'Udinese', genoa: 'Genoa', como: 'Como', parma: 'Parma',
  lecce: 'Lecce', verona: 'Verona', sassuolo: 'Sassuolo', pisa: 'Pisa',
  cremonese: 'Cremonese',
};

const isGK = (pos) => pos === 'GK';
const isDef = (pos) => /^(CB|RB|LB|RWB|LWB|DF)$/i.test(pos || '');

function clubStrength(clubId) {
  const players = db.prepare(`
    SELECT p.name, p.position, ps.minutes, ps.np_xg, ps.xa, ps.rating,
           ps.padj_tackles, ps.padj_interceptions, ps.blocks,
           ps.psxg_minus_ga, ps.save_pct, ps.goals, ps.assists, ps.matches
    FROM players p
    JOIN player_seasons ps ON ps.player_id = p.id
    WHERE p.club_id = ? AND ps.minutes IS NOT NULL
    ORDER BY ps.minutes DESC
  `).all(clubId);
  if (!players.length) return null;

  // Top 11 by minutes — proxy for a likely starting XI.
  const xi = players.slice(0, 11);
  const totMin = xi.reduce((s, p) => s + (p.minutes || 0), 0) || 1;
  const wRating = xi.reduce((s, p) => s + (p.rating || 0) * (p.minutes || 0), 0) / totMin;

  // Attack = sum of outfielders' (np_xG/90 + xA/90).
  const outfield = xi.filter(p => !isGK(p.position));
  const attack = outfield.reduce((s, p) => s + (p.np_xg || 0) + (p.xa || 0), 0);

  // Defense = GK psxG-GA + outfield (tackles + interceptions + blocks/90) summed.
  const gks = players.filter(p => isGK(p.position)).slice(0, 1);
  const gk = gks[0] || {};
  const defenders = xi.filter(p => isDef(p.position));
  const defActions = defenders.reduce((s, p) =>
    s + (p.padj_tackles || 0) + (p.padj_interceptions || 0) + ((p.blocks || 0) / 90), 0);
  const defense = (gk.psxg_minus_ga || 0) + defActions * 0.5;

  // Realized goals/90 for top-XI outfielders, as a sanity check overlay.
  const goals90 = outfield.reduce((s, p) =>
    s + ((p.goals || 0) / Math.max(p.matches || 1, 1)), 0);

  return {
    clubId,
    label: CLUB_LABEL[clubId] || clubId,
    rating: wRating,
    attack,           // expected created xG per match by top XI
    defense,          // larger = stickier defense
    goals90,
    xiSize: xi.length,
    topScorer: outfield.slice().sort((a,b) => (b.goals||0) - (a.goals||0))[0],
    topRated:  xi.slice().sort((a,b) => (b.rating||0) - (a.rating||0))[0],
    gk: gk.name || null,
  };
}

// Poisson sampler.
function poisson(lambda) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}

function simulate(home, away) {
  // Translate attacking/defensive xG signals into a per-team expected goals.
  // Each side's lambda = league_avg × (attack_home / league_attack_avg) ×
  //                      (1 / (1 + defense_away)) × home_factor.
  // We renormalize against league avg of attack & defense computed once.
  const allClubs = Object.keys(CLUB_LABEL);
  const all = allClubs.map(clubStrength).filter(Boolean);
  const lgAtk = all.reduce((s, c) => s + c.attack, 0) / all.length;
  const lgDef = all.reduce((s, c) => s + c.defense, 0) / all.length;

  const h = home, a = away;
  const lambdaHome = LEAGUE_AVG_GOALS * (h.attack / lgAtk) * (lgDef / (a.defense + 0.001)) * HOME_ADVANTAGE;
  const lambdaAway = LEAGUE_AVG_GOALS * (a.attack / lgAtk) * (lgDef / (h.defense + 0.001)) / HOME_ADVANTAGE;

  let homeWin = 0, draw = 0, awayWin = 0;
  const scoreFreq = new Map();
  let totalGoalsHome = 0, totalGoalsAway = 0;
  for (let i = 0; i < N_SIMS; i++) {
    const gh = poisson(lambdaHome);
    const ga = poisson(lambdaAway);
    totalGoalsHome += gh; totalGoalsAway += ga;
    if (gh > ga) homeWin++;
    else if (gh < ga) awayWin++;
    else draw++;
    const k = `${gh}-${ga}`;
    scoreFreq.set(k, (scoreFreq.get(k) || 0) + 1);
  }
  const topScores = [...scoreFreq.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([s, n]) => ({ score: s, pct: (n / N_SIMS * 100).toFixed(1) }));

  return {
    home: h.label, away: a.label,
    lambdaHome: lambdaHome.toFixed(2),
    lambdaAway: lambdaAway.toFixed(2),
    avgGoals: { home: (totalGoalsHome/N_SIMS).toFixed(2), away: (totalGoalsAway/N_SIMS).toFixed(2) },
    pct: {
      home: (homeWin/N_SIMS*100).toFixed(1),
      draw: (draw/N_SIMS*100).toFixed(1),
      away: (awayWin/N_SIMS*100).toFixed(1),
    },
    topScores,
  };
}

function printMatch(homeId, awayId) {
  const h = clubStrength(homeId);
  const a = clubStrength(awayId);
  if (!h || !a) { console.log(`Skipping ${homeId} vs ${awayId} — missing data`); return; }
  const r = simulate(h, a);
  console.log('\n' + '═'.repeat(70));
  console.log(`  ${r.home}  vs  ${r.away}   (Home leg)`);
  console.log('═'.repeat(70));
  console.log(`  Squad rating:   ${h.rating.toFixed(2)}   |   ${a.rating.toFixed(2)}`);
  console.log(`  Attack (xG+xA): ${h.attack.toFixed(2)}   |   ${a.attack.toFixed(2)}`);
  console.log(`  Defense index:  ${h.defense.toFixed(2)}   |   ${a.defense.toFixed(2)}`);
  console.log(`  Top scorer:     ${h.topScorer?.name} (${h.topScorer?.goals}G)   |   ${a.topScorer?.name} (${a.topScorer?.goals}G)`);
  console.log(`  Top rated:      ${h.topRated?.name} (${h.topRated?.rating})   |   ${a.topRated?.name} (${a.topRated?.rating})`);
  console.log(`  GK:             ${h.gk}   |   ${a.gk}`);
  console.log(`  ─────────────────────────────────────────────────────────────`);
  console.log(`  Expected goals: ${r.avgGoals.home}  –  ${r.avgGoals.away}`);
  console.log(`  Win %:          ${r.pct.home}%        Draw ${r.pct.draw}%        ${r.pct.away}%`);
  console.log(`  Most likely scorelines:`);
  for (const s of r.topScores) console.log(`     ${s.score}   ${s.pct}%`);
}

// Fixtures we care about.
const fixtures = [
  ['cagliari', 'inter'],     // Cagliari hosts the league leaders
  ['cagliari', 'como'],      // mid-table six-pointer
  ['cagliari', 'lecce'],     // relegation scrap
  ['inter',    'napoli'],    // title race
  ['milan',    'juventus'],  // classic
  ['atalanta', 'roma'],      // Europe race
];

for (const [h, a] of fixtures) printMatch(h, a);

console.log('\n' + '─'.repeat(70));
console.log(`  N=${N_SIMS} Poisson simulations per fixture.`);
console.log(`  Source: FotMob 2025/26 (data already ingested into player_seasons).`);
