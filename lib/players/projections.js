// lib/players/projections.js
//
// Projection layer v1. Each projection exposes its inputs so the UI
// can render "why" tooltips. Clean interfaces for swapping in ML later.

const db = require('../../db/database');
const { ageCurve, formIndex, fitScore } = require('./metrics');

// Next-match expected contribution.
// inputs: rolling form (last 5) × fixture difficulty (opponent strength)
function nextMatchProjection(player, recentMatches, opponentStrength = 50) {
  const last5 = recentMatches.slice(-5);
  const xg_p90 = avg(last5, 'np_xg') * (90 / Math.max(45, avg(last5, 'minutes')));
  const xa_p90 = avg(last5, 'xa')    * (90 / Math.max(45, avg(last5, 'minutes')));
  // Opponent strength 0-100 (defensive percentile). 50=avg. Higher = tougher.
  const adj = 1 - (opponentStrength - 50) / 150;
  return {
    xg: +(xg_p90 * adj).toFixed(2),
    xa: +(xa_p90 * adj).toFixed(2),
    defensive_actions: +avg(last5, 'tackles') + +avg(last5, 'interceptions'),
    inputs: { rolling_xg_p90: +xg_p90.toFixed(2), rolling_xa_p90: +xa_p90.toFixed(2), opponent_strength: opponentStrength, fixture_adjustment: +adj.toFixed(2) },
  };
}

// Season-end projection: per-90 × projected minutes given availability.
function seasonEndProjection(player, season, matchesPlayed = 14) {
  const totalLeagueMatches = 38;
  const remaining = totalLeagueMatches - matchesPlayed;
  const availability = player.status === 'injured' ? 0.4 : player.status === 'doubtful' ? 0.7 : 0.92;
  const avgMinutesPerMatch = season.minutes / Math.max(1, season.matches || matchesPlayed);
  const projectedMinutes = avgMinutesPerMatch * remaining * availability;
  const proj90 = projectedMinutes / 90;
  return {
    final_goals: Math.round(season.goals + (season.np_xg || 0) * proj90),
    final_assists: Math.round(season.assists + (season.xa || 0) * proj90),
    final_minutes: Math.round(season.minutes + projectedMinutes),
    final_xg_plus_xa: +(((season.np_xg || 0) + (season.xa || 0)) * (season.minutes / 90 + proj90)).toFixed(1),
    inputs: { matches_played: matchesPlayed, matches_remaining: remaining, avg_minutes_per_match: Math.round(avgMinutesPerMatch), availability_factor: availability },
  };
}

// Regression-to-mean flag. Compares actual goals to xG over rolling window.
function regressionFlag(season, recentMatches) {
  const window = recentMatches.slice(-10);
  const actualG = window.reduce((s, m) => s + (m.goals || 0), 0);
  const expectedG = window.reduce((s, m) => s + (m.np_xg || 0), 0);
  const diff = actualG - expectedG;
  const z = expectedG > 0 ? diff / Math.sqrt(Math.max(0.5, expectedG)) : 0;
  let flag = 'on_track';
  if (z > 1.2) flag = 'overperforming';
  if (z < -1.2) flag = 'underperforming';
  return {
    flag, z: +z.toFixed(2),
    actual_goals: actualG, expected_goals: +expectedG.toFixed(2), diff: +diff.toFixed(2),
    inputs: { window_matches: window.length, z_threshold: 1.2 },
  };
}

// Injury / fatigue risk — minutes-load + age + recent injury history.
function injuryRisk(player, recentMatches, injuries) {
  const last14days = Date.now() - 14 * 86400_000;
  const last28days = Date.now() - 28 * 86400_000;
  const mins14 = recentMatches.filter(m => new Date(m.match_date).getTime() >= last14days).reduce((s,m)=>s+(m.minutes||0),0);
  const mins28 = recentMatches.filter(m => new Date(m.match_date).getTime() >= last28days).reduce((s,m)=>s+(m.minutes||0),0);
  const ageRisk = player.age >= 32 ? 25 : player.age >= 30 ? 15 : player.age <= 19 ? 10 : 5;
  const loadRisk = Math.max(0, (mins14 - 200) / 10) + Math.max(0, (mins28 - 450) / 15);
  const injuryRisk = injuries.length * 7;
  const total = Math.min(100, ageRisk + loadRisk + injuryRisk);
  let band = 'low';
  if (total >= 60) band = 'high'; else if (total >= 35) band = 'medium';
  return {
    score: Math.round(total), band,
    inputs: { age: player.age, age_risk: ageRisk, minutes_last_14d: mins14, minutes_last_28d: mins28, load_risk: +loadRisk.toFixed(1), injuries_recent: injuries.length },
  };
}

// Market value trajectory: linear regression blended with recent slope.
function marketValueTrajectory(history) {
  if (history.length < 2) return { trend: 'flat', three_month_delta: 0, projected_6mo: history[0]?.value_eur || 0, inputs: { samples: history.length } };
  const sorted = history.slice().sort((a,b) => new Date(a.as_of_date) - new Date(b.as_of_date));
  const n = sorted.length;
  // Simple LR on month index
  const xs = sorted.map((_,i) => i);
  const ys = sorted.map(r => r.value_eur);
  const mx = avgArr(xs), my = avgArr(ys);
  let num=0, den=0;
  for (let i = 0; i < n; i++) { num += (xs[i]-mx)*(ys[i]-my); den += (xs[i]-mx)**2; }
  const slope = den ? num/den : 0;
  // Recent 3-month slope
  const recent = sorted.slice(-3);
  const recentSlope = recent.length >= 2 ? (recent[recent.length-1].value_eur - recent[0].value_eur) / (recent.length - 1) : 0;
  const blendedSlope = slope * 0.5 + recentSlope * 0.5;
  const projected6 = Math.max(50_000, Math.round(ys[ys.length-1] + blendedSlope * 6));
  const delta3 = ys[ys.length-1] - (sorted[Math.max(0, n-4)]?.value_eur || ys[0]);
  const trend = blendedSlope > 50_000 ? 'rising' : blendedSlope < -50_000 ? 'declining' : 'flat';
  return {
    trend, three_month_delta: Math.round(delta3),
    projected_6mo: projected6,
    inputs: { samples: n, linear_slope_per_month: Math.round(slope), recent_slope_per_month: Math.round(recentSlope), blended: Math.round(blendedSlope) },
  };
}

function avg(rows, key) {
  if (!rows.length) return 0;
  return rows.reduce((s,r) => s + (r[key] || 0), 0) / rows.length;
}
function avgArr(a) { return a.reduce((s,v)=>s+v,0) / a.length; }

module.exports = {
  nextMatchProjection,
  seasonEndProjection,
  regressionFlag,
  injuryRisk,
  marketValueTrajectory,
};
