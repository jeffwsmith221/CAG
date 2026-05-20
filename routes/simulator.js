// routes/simulator.js — Match-up simulator API for the /simulator page.
//
// Re-uses the same Monte-Carlo logic as scripts/simulate-matches.js but exposes
// it as REST so the front-end can render a live ticking match plus the
// probability distribution. Two endpoints:
//   GET  /api/sim/clubs       → [{ id, label, rating, attack, defense }]
//   POST /api/sim/run         body { home, away } →
//                               { home, away, lineups, strengths, expected,
//                                 probs, topScores, events }
//
// Single match in the response is one Poisson realization with goal times +
// scorers, intended to be animated on a 0–90′ clock. probs/topScores come from
// N=20,000 Monte-Carlo draws so the front-end can also show "model thinks".

const express = require('express');
const router  = express.Router();
const db = require('../db/database');

const N_SIMS = 20000;
const HOME_ADVANTAGE = 1.12;
const LEAGUE_AVG_GOALS = 1.35;

const CLUBS = {
  cagliari: 'Cagliari', inter: 'Inter', milan: 'Milan', juventus: 'Juventus',
  napoli: 'Napoli', roma: 'Roma', lazio: 'Lazio', atalanta: 'Atalanta',
  bologna: 'Bologna', fiorentina: 'Fiorentina', torino: 'Torino',
  udinese: 'Udinese', genoa: 'Genoa', como: 'Como', parma: 'Parma',
  lecce: 'Lecce', verona: 'Verona', sassuolo: 'Sassuolo', pisa: 'Pisa',
  cremonese: 'Cremonese',
};

const isGK  = (p) => (p || '').toUpperCase() === 'GK';
const isDef = (p) => /^(CB|RB|LB|RWB|LWB|DF|FB)$/i.test(p || '');
const isMid = (p) => /^(CM|DM|AM|MF|M)$/i.test(p || '');
const isFwd = (p) => /^(ST|CF|FW|LW|RW|W|F)$/i.test(p || '');

// GK overperformance is bursty — Torino's keeper alone sits at +2.72 PSxG-GA
// for the season which would dominate the league defense baseline. Clamp it
// to ±0.5 so a single hot keeper can't 2× the expected-goal scaling factor.
const clampGk = (v) => Math.max(-0.5, Math.min(0.5, v || 0));

function loadSquad(clubId) {
  return db.prepare(`
    SELECT p.id, p.name, p.position, p.shirt_number, p.nationality_code, p.photo_url,
           ps.minutes, ps.matches, ps.np_xg, ps.xa, ps.rating,
           ps.goals, ps.assists, ps.padj_tackles, ps.padj_interceptions,
           ps.blocks, ps.psxg_minus_ga
    FROM players p
    JOIN player_seasons ps ON ps.player_id = p.id
    WHERE p.club_id = ? AND ps.minutes IS NOT NULL
    ORDER BY ps.minutes DESC
  `).all(clubId);
}

// Pick a 4-3-3 from the highest-minute players we can fit, then top-up any
// gap from the remaining players by minutes.
function pickLineup(squad) {
  const used = new Set();
  const take = (filter, n) => {
    const out = [];
    for (const p of squad) {
      if (out.length >= n) break;
      if (used.has(p.id)) continue;
      if (filter(p.position)) { out.push(p); used.add(p.id); }
    }
    return out;
  };
  const gks  = take(isGK,  1);
  const defs = take(isDef, 4);
  const mids = take(isMid, 3);
  const fwds = take(isFwd, 3);
  // Top up to 11 from whoever's left by minutes.
  const xi = [...gks, ...defs, ...mids, ...fwds];
  for (const p of squad) {
    if (xi.length >= 11) break;
    if (!used.has(p.id)) { xi.push(p); used.add(p.id); }
  }
  // Bench: next 7 by minutes.
  const bench = squad.filter(p => !used.has(p.id)).slice(0, 7);

  // Layout positions on a normalized pitch (x: 0=own goal, 1=opp goal;
  // y: 0=top sideline, 1=bottom sideline). Caller decides home/away flip.
  const slot = (x, y) => ({ x, y });
  const layout = [
    slot(0.06, 0.5),                                                       // GK
    slot(0.22, 0.12), slot(0.22, 0.38), slot(0.22, 0.62), slot(0.22, 0.88), // DEF (LB, CB, CB, RB)
    slot(0.45, 0.25), slot(0.45, 0.5),  slot(0.45, 0.75),                  // MID
    slot(0.72, 0.18), slot(0.72, 0.5),  slot(0.72, 0.82),                  // FWD
  ];
  for (let i = 0; i < xi.length && i < layout.length; i++) {
    xi[i].slot = layout[i];
  }
  return { xi, bench };
}

function strengthFromXI(xi) {
  const totMin = xi.reduce((s, p) => s + (p.minutes || 0), 0) || 1;
  const wRating = xi.reduce((s, p) => s + (p.rating || 0) * (p.minutes || 0), 0) / totMin;
  const outfield = xi.filter(p => !isGK(p.position));
  const attack = outfield.reduce((s, p) => s + (p.np_xg || 0) + (p.xa || 0), 0);
  const gk = xi.find(p => isGK(p.position)) || {};
  const defenders = xi.filter(p => isDef(p.position));
  const defActions = defenders.reduce((s, p) =>
    s + (p.padj_tackles || 0) + (p.padj_interceptions || 0) + ((p.blocks || 0) / 90), 0);
  const defense = clampGk(gk.psxg_minus_ga) + defActions * 0.5;
  return { rating: wRating, attack, defense };
}

// League averages — cached on first call (sims/sec is what we trade off).
let LEAGUE_CACHE = null;
function leagueBaseline() {
  if (LEAGUE_CACHE) return LEAGUE_CACHE;
  const all = Object.keys(CLUBS).map(c => {
    const sq = loadSquad(c);
    if (!sq.length) return null;
    const { xi } = pickLineup(sq);
    return { clubId: c, ...strengthFromXI(xi) };
  }).filter(Boolean);
  const atk = all.reduce((s, c) => s + c.attack, 0) / all.length;
  const def = all.reduce((s, c) => s + c.defense, 0) / all.length;
  LEAGUE_CACHE = { lgAtk: atk, lgDef: def, all };
  return LEAGUE_CACHE;
}

function poisson(lambda) {
  if (lambda <= 0) return 0;
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}

// Pick a scorer weighted by their (goals + 1×xA) contribution. Falls back to
// minutes if a side has no recorded goal contributions.
function pickScorer(xi) {
  const outfield = xi.filter(p => !isGK(p.position));
  const weights = outfield.map(p => Math.max(0, (p.goals || 0) + 0.5 * (p.assists || 0)) + 0.05);
  const total = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < outfield.length; i++) {
    r -= weights[i];
    if (r <= 0) return outfield[i];
  }
  return outfield[outfield.length - 1];
}

// One Poisson realization → returns the eventual scoreline plus an ordered list
// of { minute, side, scorer } so the UI can animate them.
function playOneMatch(homeXI, awayXI, lambdaH, lambdaA) {
  const gh = poisson(lambdaH), ga = poisson(lambdaA);
  const minutes = [];
  for (let i = 0; i < gh; i++) minutes.push({ side: 'home', minute: Math.floor(2 + Math.random() * 88) });
  for (let i = 0; i < ga; i++) minutes.push({ side: 'away', minute: Math.floor(2 + Math.random() * 88) });
  minutes.sort((a, b) => a.minute - b.minute);
  let hs = 0, as = 0;
  const events = minutes.map(m => {
    const scorer = pickScorer(m.side === 'home' ? homeXI : awayXI);
    if (m.side === 'home') hs++; else as++;
    return {
      minute: m.minute, side: m.side,
      scorer: scorer.name, shirt: scorer.shirt_number,
      score: [hs, as],
    };
  });
  return { score: [gh, ga], events };
}

router.get('/clubs', (_req, res) => {
  const { all } = leagueBaseline();
  const byId = Object.fromEntries(all.map(c => [c.clubId, c]));
  const out = Object.entries(CLUBS).map(([id, label]) => ({
    id, label,
    rating: byId[id]?.rating?.toFixed(2) || null,
    attack: byId[id]?.attack?.toFixed(2) || null,
    defense: byId[id]?.defense?.toFixed(2) || null,
  }));
  res.json({ clubs: out });
});

router.post('/run', express.json(), (req, res) => {
  const homeId = String(req.body?.home || '').toLowerCase();
  const awayId = String(req.body?.away || '').toLowerCase();
  if (!CLUBS[homeId] || !CLUBS[awayId]) return res.status(400).json({ error: 'unknown_club' });
  if (homeId === awayId) return res.status(400).json({ error: 'same_club' });

  const homeSquad = loadSquad(homeId);
  const awaySquad = loadSquad(awayId);
  if (!homeSquad.length || !awaySquad.length) return res.status(404).json({ error: 'no_squad_data' });

  const home = pickLineup(homeSquad);
  const away = pickLineup(awaySquad);
  const hStr = strengthFromXI(home.xi);
  const aStr = strengthFromXI(away.xi);

  const { lgAtk, lgDef } = leagueBaseline();
  // Dampen attack/defense ratios with sqrt so the two multipliers can't
  // compound to wildly unrealistic expected goals (Serie A historical avg is
  // ~2.7 goals/match combined). sqrt preserves ordering — stronger sides still
  // score more — but caps the snowball at the extremes.
  const atkH = Math.sqrt(hStr.attack / lgAtk);
  const atkA = Math.sqrt(aStr.attack / lgAtk);
  const defH = Math.sqrt(lgDef / (hStr.defense + 0.001));
  const defA = Math.sqrt(lgDef / (aStr.defense + 0.001));
  const lambdaH = LEAGUE_AVG_GOALS * atkH * defA * HOME_ADVANTAGE;
  const lambdaA = LEAGUE_AVG_GOALS * atkA * defH / HOME_ADVANTAGE;

  // Monte-Carlo distribution.
  let hw = 0, dw = 0, aw = 0;
  let totH = 0, totA = 0;
  const freq = new Map();
  for (let i = 0; i < N_SIMS; i++) {
    const gh = poisson(lambdaH), ga = poisson(lambdaA);
    totH += gh; totA += ga;
    if (gh > ga) hw++; else if (gh < ga) aw++; else dw++;
    const k = `${gh}-${ga}`;
    freq.set(k, (freq.get(k) || 0) + 1);
  }
  const topScores = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([s, n]) => ({ score: s, pct: +(n / N_SIMS * 100).toFixed(1) }));

  // Animated match — one Poisson realization with chronological events.
  const live = playOneMatch(home.xi, away.xi, lambdaH, lambdaA);

  res.json({
    home: { id: homeId, label: CLUBS[homeId], xi: home.xi, bench: home.bench, strength: hStr },
    away: { id: awayId, label: CLUBS[awayId], xi: away.xi, bench: away.bench, strength: aStr },
    expected: { home: +lambdaH.toFixed(2), away: +lambdaA.toFixed(2),
                avgHome: +(totH/N_SIMS).toFixed(2), avgAway: +(totA/N_SIMS).toFixed(2) },
    probs: {
      home: +(hw/N_SIMS*100).toFixed(1),
      draw: +(dw/N_SIMS*100).toFixed(1),
      away: +(aw/N_SIMS*100).toFixed(1),
    },
    topScores,
    live,           // { score:[h,a], events:[{minute,side,scorer,shirt,score}] }
    nSims: N_SIMS,
  });
});

module.exports = router;
