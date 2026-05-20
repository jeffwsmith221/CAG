// lib/players/metrics.js
//
// Derived metrics: percentile engine, role clustering, age curves,
// fit-with-system scoring. All run in-DB after ingestion so the UI
// is O(1) per request.

const db = require('../../db/database');

// Metrics surfaced in the percentile engine and radar chart.
// `higherIsBetter: false` flips the percentile so 100 is always "good".
const METRICS = [
  { key: 'np_xg',             label: 'Non-pen xG p90' },
  { key: 'xa',                label: 'Expected assists p90' },
  { key: 'sca',               label: 'Shot-creating actions p90' },
  { key: 'gca',               label: 'Goal-creating actions p90' },
  { key: 'prog_passes',       label: 'Progressive passes p90' },
  { key: 'prog_carries',      label: 'Progressive carries p90' },
  { key: 'xt_p90',            label: 'Expected threat (xT) p90' },
  { key: 'pass_pct',          label: 'Pass completion %' },
  { key: 'padj_tackles',      label: 'PAdj tackles p90' },
  { key: 'padj_interceptions',label: 'PAdj interceptions p90' },
  { key: 'pressures',         label: 'Pressures p90' },
  { key: 'aerial_win_pct',    label: 'Aerial duel win %' },
  { key: 'psxg_minus_ga',     label: 'PSxG − GA (shot-stopping)' },
  { key: 'save_pct',          label: 'Save %' },
];

// Position peak ages for age-curve placement.
const POSITION_PEAK_AGE = {
  GK: 30, CB: 28, FB: 27, DM: 28, CM: 27, AM: 26, W: 26, ST: 27,
};
const POSITION_AGE_SPREAD = 3.5;

// Position peer buckets — used both for percentile windows and role context.
const POSITION_BUCKETS = ['GK','CB','FB','DM','CM','AM','W','ST'];

// Recompute every percentile for every player on every metric.
// Called by ingest.js after season-stat writes.
function recomputePercentiles() {
  db.prepare('DELETE FROM player_percentile_cache').run();
  const ins = db.prepare(`INSERT OR REPLACE INTO player_percentile_cache
    (player_id, position, metric_key, raw_value, pct, sample_size, updated_at)
    VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  const tx = db.transaction(() => {
    for (const pos of POSITION_BUCKETS) {
      // gather all players in this bucket with minutes filter (>=270 = 3 full 90s)
      const rows = db.prepare(`
        SELECT p.id AS player_id, ps.minutes,
               ps.np_xg, ps.xa, ps.sca, ps.gca, ps.prog_passes, ps.prog_carries,
               ps.xt_p90, ps.pass_pct, ps.padj_tackles, ps.padj_interceptions,
               ps.pressures, ps.aerial_win_pct, ps.psxg_minus_ga, ps.save_pct
          FROM players p
          JOIN player_seasons ps ON ps.player_id = p.id
         WHERE p.position = ? AND ps.minutes >= 270
      `).all(pos);
      if (!rows.length) continue;
      for (const m of METRICS) {
        if (pos !== 'GK' && (m.key === 'psxg_minus_ga' || m.key === 'save_pct')) continue;
        if (pos === 'GK' && !['psxg_minus_ga','save_pct','pass_pct','prog_passes','padj_interceptions'].includes(m.key)) continue;
        const vals = rows.map(r => ({ id: r.player_id, v: r[m.key] || 0 }))
                         .sort((a, b) => a.v - b.v);
        const n = vals.length;
        for (let i = 0; i < n; i++) {
          const pct = n === 1 ? 50 : (i / (n - 1)) * 100;
          ins.run(vals[i].id, pos, m.key, vals[i].v, +pct.toFixed(1), n);
        }
      }
    }
  });
  tx();
}

// Rule-based role classification — v1. Future versions can swap in k-means.
function classifyRoles() {
  const ins = db.prepare(`INSERT OR REPLACE INTO player_role_clusters
    (player_id, role_key, role_label, confidence, reasoning, updated_at)
    VALUES (?,?,?,?,?,CURRENT_TIMESTAMP)`);
  const players = db.prepare(`SELECT p.id, p.position, p.position_detail, p.foot,
                                     ps.np_xg, ps.xa, ps.prog_passes, ps.prog_carries,
                                     ps.padj_tackles, ps.padj_interceptions, ps.pressures,
                                     ps.aerial_win_pct, ps.xt_p90
                                FROM players p
                                LEFT JOIN player_seasons ps ON ps.player_id = p.id`).all();
  const tx = db.transaction(() => {
    for (const p of players) {
      const r = ruleClassify(p);
      ins.run(p.id, r.key, r.label, r.confidence, r.reasoning);
    }
  });
  tx();
}

function ruleClassify(p) {
  const pos = p.position;
  if (pos === 'GK') {
    if ((p.prog_passes || 0) > 1.5) return tagRole('sweeper_keeper','Sweeper-keeper',0.7,'High progressive passing for a GK');
    return tagRole('shot_stopper','Shot-stopper',0.7,'Default GK profile');
  }
  if (pos === 'CB') {
    if ((p.prog_passes || 0) > 5 && (p.prog_carries || 0) > 1.5) return tagRole('ball_playing_cb','Ball-playing CB',0.8,'High prog. passes + carries');
    if ((p.aerial_win_pct || 0) > 65 && (p.padj_tackles || 0) > 2) return tagRole('stopper_cb','Stopper CB',0.75,'Aerial dominance + tackle volume');
    return tagRole('classic_cb','Classic CB',0.6,'Default CB profile');
  }
  if (pos === 'FB') {
    if ((p.prog_carries || 0) > 4) return tagRole('overlapping_fb','Overlapping FB',0.75,'High progressive carries');
    if ((p.prog_passes || 0) > 5)   return tagRole('inverted_fb','Inverted FB',0.7,'High progressive passes from FB slot');
    return tagRole('defensive_fb','Defensive FB',0.6,'Tackle-led FB profile');
  }
  if (pos === 'DM') {
    if ((p.prog_passes || 0) > 6) return tagRole('deep_lying_pm','Deep-lying playmaker',0.75,'Passing-led DM');
    return tagRole('ball_winner','Ball-winner',0.7,'Tackle/interception-led DM');
  }
  if (pos === 'CM') {
    if ((p.np_xg + p.xa || 0) > 0.35) return tagRole('mezzala','Mezzala',0.7,'High xG+xA from CM slot');
    if ((p.padj_tackles || 0) > 2.3) return tagRole('box_to_box','Box-to-box',0.7,'Two-way CM workload');
    return tagRole('tempo_controller','Tempo controller',0.6,'Possession-secure CM');
  }
  if (pos === 'AM') {
    if ((p.np_xg || 0) > 0.25) return tagRole('shadow_striker','Shadow striker',0.75,'Shot-volume #10');
    return tagRole('classic_10','Classic #10',0.7,'Chance-creation #10');
  }
  if (pos === 'W') {
    if ((p.np_xg || 0) > 0.25) return tagRole('inside_forward','Inside forward',0.75,'High shot volume from wide');
    return tagRole('touchline_winger','Touchline winger',0.7,'Crossing/carry-led wide profile');
  }
  if (pos === 'ST') {
    if ((p.np_xg || 0) > 0.5)  return tagRole('poacher','Poacher',0.8,'Penalty-box shooting volume');
    if ((p.aerial_win_pct || 0) > 55) return tagRole('target_9','Target #9',0.75,'Aerial-led striker');
    return tagRole('pressing_forward','Pressing forward',0.7,'Default striker profile');
  }
  return tagRole('unclassified','Unclassified',0.3,'No matching rule');
}
function tagRole(key,label,confidence,reasoning){return {key,label,confidence,reasoning};}

// Age-curve placement: where a player sits on the position's peak curve.
// Returns { peak_age, distance_yrs, side: 'rising'|'peak'|'declining', strength }
function ageCurve(position, age) {
  const peak = POSITION_PEAK_AGE[position] || 27;
  const d = age - peak;
  const side = Math.abs(d) <= 1.5 ? 'peak' : d < 0 ? 'rising' : 'declining';
  // Gaussian-ish multiplier 0-1
  const strength = +Math.exp(-(d*d) / (2 * POSITION_AGE_SPREAD * POSITION_AGE_SPREAD)).toFixed(2);
  return { peak_age: peak, age, distance_yrs: d, side, strength };
}

// Team-style fit: score how well a player's profile matches the demands
// of Cagliari's system at their position. v1 uses simple weights.
function fitScore(player, season, cagliariStyle) {
  if (!cagliariStyle) return { score: 50, factors: [] };
  const factors = [];
  let score = 50;
  // Aggressive press → reward pressures + PAdj tackles
  if (cagliariStyle.ppda && cagliariStyle.ppda < 10) {
    const bump = Math.min(20, ((season.pressures || 0) / 18) * 12);
    score += bump; factors.push({ k: 'press_intensity', delta: +bump.toFixed(1), note: 'system presses high — pressures p90 helps' });
  }
  // High possession → reward pass completion + progression
  if (cagliariStyle.possession_pct && cagliariStyle.possession_pct > 52) {
    const bump = Math.min(15, ((season.pass_pct || 75) - 80) * 0.6);
    score += bump; factors.push({ k: 'possession', delta: +bump.toFixed(1), note: 'system holds ball — pass% helps' });
  }
  // Direct play → reward progressive carries
  if (cagliariStyle.direct_speed && cagliariStyle.direct_speed > 1.8) {
    const bump = Math.min(15, ((season.prog_carries || 0) / 4) * 8);
    score += bump; factors.push({ k: 'direct_play', delta: +bump.toFixed(1), note: 'system goes direct — prog. carries help' });
  }
  return { score: Math.round(Math.max(0, Math.min(100, score))), factors };
}

// Form index: blend of perf_index from last 5-10 matches, weighted by recency.
function formIndex(matchRows) {
  if (!matchRows.length) return 0;
  const recent = matchRows.slice(-10);
  let sum = 0, wSum = 0;
  for (let i = 0; i < recent.length; i++) {
    const w = i + 1;
    sum += (recent[i].perf_index || 0) * w;
    wSum += w;
  }
  return +(sum / wSum).toFixed(1);
}

module.exports = {
  METRICS,
  POSITION_PEAK_AGE,
  POSITION_BUCKETS,
  recomputePercentiles,
  classifyRoles,
  ageCurve,
  fitScore,
  formIndex,
};
