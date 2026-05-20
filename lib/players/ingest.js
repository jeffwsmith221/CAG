// lib/players/ingest.js
//
// Orchestrates the Player Console refresh pipeline:
//   1. For every Serie A club, pull a real squad payload from FotMob
//      (the blessed real source — same plumbing we use elsewhere in
//      the dashboard). League leaderboards are fetched once and joined
//      onto the squad by FotMob playerId so xG / xA / tackles / etc.
//      come from real data.
//   2. If FotMob fails for a club (network error, parse failure,
//      rate-limit), fall back to the synth adapter for that club only
//      so the console never goes dark. The `source` column on every
//      row records which path it came from.
//   3. Per-match log + heatmap action grids + market value timeline +
//      injury history stay synth in Phase 1 (FotMob does not expose
//      per-shot/per-action coordinates publicly). The schema carries a
//      `fidelity` column so a higher-fidelity source (StatsBomb / Opta
//      / Wyscout) can be dropped in without schema changes.
//   4. Recompute percentile cache, role clusters, team-style metrics.
//   5. Stamp `players_meta.last_ingest` + `sources_active`.

const { v4: uuid } = require('uuid');
const db = require('../../db/database');
const src = require('./data-sources');
const adapters = require('./adapters');
const metrics = require('./metrics');

// ── Cagliari override: splice in real player rows from dashboard_entities
// so the home team uses the names/photos/contract dates the dashboard
// already maintains. Other clubs come straight from FotMob.
function getCagliariEntities() {
  try {
    const rows = db.prepare(`SELECT * FROM dashboard_entities WHERE type='player' AND active=1 ORDER BY sort_order`).all();
    const posMap = (pos) => {
      const p = String(pos || '').toLowerCase();
      if (p.includes('keeper')) return 'GK';
      if (p.includes('defender')) return 'CB';
      if (p.includes('back')) return 'FB';
      if (p.includes('midfield')) return 'CM';
      if (p.includes('forward') || p.includes('striker')) return 'ST';
      if (p.includes('wing')) return 'W';
      return 'CM';
    };
    return rows.map(r => ({
      id: `cagliari-${r.id}`,
      entity_id: r.id,
      club_id: 'cagliari',
      club_name: 'Cagliari',
      name: r.name,
      position: posMap(r.pos),
      position_detail: r.pos,
      nationality_code: r.nationality_code || null,
      nationality_name: r.nationality_name || null,
      dob: r.dob || null,
      age: r.age || null,
      height_cm: r.height_cm || null,
      shirt_number: r.shirt_number || null,
      market_value_eur: r.market_value_eur || r.rev_y1 * 25 || null,
      contract_end: '2027-06-30',
      photo_url: r.photo || null,
      status: 'fit',
      foot: 'right',
    }));
  } catch (_) { return []; }
}

function round2(v) { return v == null ? null : Math.round((v + Number.EPSILON) * 100) / 100; }

// ── Prepared statements ───────────────────────────────────────────────
const STMT = {
  delPlayers: () => db.prepare(`DELETE FROM players WHERE club_id = ?`),
  upPlayer: () => db.prepare(`INSERT OR REPLACE INTO players
    (id, entity_id, name, club_id, club_name, position, position_detail,
     nationality_code, nationality_name, dob, age, height_cm, foot, shirt_number,
     market_value_eur, contract_end, photo_url, status, injury_note,
     source, fotmob_id, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, ?,?,CURRENT_TIMESTAMP)`),
  upSeason: () => db.prepare(`INSERT OR REPLACE INTO player_seasons
    (id, player_id, season, competition, minutes, matches, starts,
     goals, assists, npg, np_xg, xa, xg_chain, xg_buildup, sca, gca,
     prog_passes, prog_carries, prog_distance, passes_final3, passes_pen_area, carries_pen_area,
     xt_p90, pass_pct, pass_pct_pressure, dispossessed, miscontrols, turnovers_own3,
     padj_tackles, padj_interceptions, pressures, pressure_regains,
     aerial_win_pct, ball_recoveries, blocks, yellow_cards, red_cards,
     psxg_minus_ga, save_pct, cross_claim_pct, sweeper_actions, form_index,
     rating, source, updated_at)
    VALUES (?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?,?, ?,?,?,?,?,?, ?,?,?,?,?,?,
            ?,?,?,?, ?,?,?,?,?, ?,?,?,?,?, ?,?, CURRENT_TIMESTAMP)`),
  upMatch: () => db.prepare(`INSERT OR REPLACE INTO player_match_stats
    (id, player_id, season, match_date, opponent, home_away, result, minutes,
     goals, assists, np_xg, xa, shots, sot, key_passes, prog_passes, prog_carries,
     tackles, interceptions, pressures, recoveries, pass_pct, rating, perf_index, yellow, red)
    VALUES (?,?,?,?,?,?,?,?,  ?,?,?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?,?)`),
  upActions: () => db.prepare(`INSERT OR REPLACE INTO player_actions
    (id, player_id, match_date, season, layer, grid_json, total_actions, fidelity)
    VALUES (?,?,?,?,?,?,?,?)`),
  upMV: () => db.prepare(`INSERT OR REPLACE INTO player_market_value_history
    (id, player_id, as_of_date, value_eur, source) VALUES (?,?,?,?,?)`),
  upInj: () => db.prepare(`INSERT OR REPLACE INTO player_injuries
    (id, player_id, injury, started_on, ended_on, days_out, matches_missed, source)
    VALUES (?,?,?,?,?,?,?,?)`),
};

// ── Write one club's worth of players + supplementary tables. ────────
// `players` and `seasons` carry already-shaped rows; their `source`
// field reflects where the headline data came from ('fotmob' or 'synth').
// Per-match log + heatmap grids + MV timeline + injuries stay synth in
// Phase 1 (no public real source).
function writeClub(club, players, seasons) {
  const stmts = {
    delPlayers: STMT.delPlayers(),
    upPlayer:   STMT.upPlayer(),
    upSeason:   STMT.upSeason(),
    upMatch:    STMT.upMatch(),
    upActions:  STMT.upActions(),
    upMV:       STMT.upMV(),
    upInj:      STMT.upInj(),
  };
  stmts.delPlayers.run(club.id);
  const tx = db.transaction(() => {
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const s = seasons[i] || {};
      stmts.upPlayer.run(
        p.id, p.entity_id || null, p.name, p.club_id, p.club_name, p.position, p.position_detail || null,
        p.nationality_code || null, p.nationality_name || null, p.dob || null, p.age || null,
        p.height_cm || null, p.foot || null, p.shirt_number || null,
        p.market_value_eur || null, p.contract_end || null, p.photo_url || null,
        p.status || 'fit', p.injury_note || null,
        s.source || 'synth', p.fotmob_id || null,
      );

      // Pull synth supplementary outputs (match log, grids, MV history, injuries).
      // For FotMob-sourced players these are still synth — clearly flagged via
      // the `source` column on the parent row and on player_actions.fidelity.
      const seasonInputs = src.synthSeasonStats(p);
      const p90 = seasonInputs.per90;
      const totals = seasonInputs.totals;
      // Prefer real values from s where present, else fall back to synth totals/per90.
      const minutes = s.minutes != null ? s.minutes : totals.minutes;
      const matches = s.matches != null ? s.matches : totals.matches;
      const starts  = totals.starts;
      stmts.upSeason.run(
        `${p.id}-2025-26`, p.id, '2025-26', 'serie_a',
        minutes, matches, starts,
        s.goals  ?? totals.goals,
        s.assists?? totals.assists,
        (s.goals ?? totals.goals),
        round2(s.np_xg ?? p90.np_xg),
        round2(s.xa    ?? p90.xa),
        round2((s.np_xg ?? p90.np_xg) * 1.2),
        round2((s.np_xg ?? p90.np_xg) * 0.9),
        round2(s.sca ?? (p90.sca || 0)),
        round2(s.gca ?? (p90.gca || 0)),
        round2(s.prog_passes  ?? p90.prog_passes),
        round2(s.prog_carries ?? p90.prog_carries),
        round2((s.prog_carries ?? p90.prog_carries) * 12),
        round2((p90.prog_passes||0) * 0.55),
        round2((p90.prog_passes||0) * 0.18),
        round2((p90.prog_carries||0) * 0.22),
        round2(s.xt_p90 ?? (p90.xt_p90 || 0)),
        round2(s.pass_pct ?? p90.pass_pct),
        round2((p90.pass_pct||0) - 8),
        round2(((p90.pass_pct||80)/95) * 1.6),
        round2(0.8), round2(0.4),
        round2(s.padj_tackles      ?? p90.padj_tackles),
        round2(s.padj_interceptions?? p90.padj_interceptions),
        round2(p90.pressures), round2((p90.pressures||0) * 0.32),
        round2(p90.aerial_win_pct), round2(5 + Math.random() * 4), round2(1.0),
        s.yellow_cards ?? totals.yellow_cards,
        s.red_cards    ?? totals.red_cards,
        round2(p90.psxg_minus_ga || 0), round2(p90.save_pct || 0),
        round2(0), round2(0), s.form_index ?? 0,
        s.rating || null, s.source || 'synth',
      );

      // Per-match log (synth-derived; real source would replace this loop).
      const ml = src.synthMatchLog(p);
      for (const m of ml) {
        stmts.upMatch.run(uuid(), p.id, '2025-26', m.match_date, m.opponent, m.home_away, m.result,
          m.minutes, m.goals, m.assists, m.np_xg, m.xa, m.shots, m.sot, m.key_passes,
          m.prog_passes, m.prog_carries, m.tackles, m.interceptions, m.pressures, m.recoveries,
          m.pass_pct, m.rating, m.perf_index, m.yellow, m.red);
        const grids = src.synthActionGrids(p, m.match_date);
        for (const layer of Object.keys(grids)) {
          stmts.upActions.run(uuid(), p.id, m.match_date, '2025-26', layer,
            JSON.stringify(grids[layer].grid), grids[layer].total, 'zone_aggregated');
        }
      }
      // Recompute synth form-index unless we already have a real rating-based one.
      if (s.form_index == null) {
        const fi = metrics.formIndex(ml);
        db.prepare(`UPDATE player_seasons SET form_index=? WHERE player_id=?`).run(fi, p.id);
      }

      const mvh = src.synthMarketValueHistory(p);
      for (const mv of mvh) stmts.upMV.run(uuid(), p.id, mv.as_of_date, mv.value_eur, 'synth');
      const injs = src.synthInjuries(p);
      for (const inj of injs) stmts.upInj.run(uuid(), p.id, inj.injury, inj.started_on, inj.ended_on, inj.days_out, inj.matches_missed, 'synth');
    }
  });
  tx();
}

// ── Pure synth path (used when FotMob is unreachable for a club). ────
function synthClub(club) {
  const overrides = club.id === 'cagliari' ? getCagliariEntities() : [];
  const squad = src.synthSquad(club.id, club.name, overrides);
  // Build season records the same way the legacy ingest did.
  const seasons = squad.map(p => ({ source: 'synth' }));
  return { players: squad, seasons };
}

// ── FotMob path: normalise team payload + leaderboards into our shape.
// Returns { ok, players, seasons }. If ok=false, caller falls back to synth.
function fotmobClubResult(club, teamBody, leaderboards) {
  try {
    const norm = adapters.fotmob.normalizeSquad(club, teamBody, leaderboards);
    if (!norm.players?.length) return { ok: false, reason: 'empty_squad' };

    // For Cagliari, splice in dashboard_entities overrides so the home
    // team uses the names/photos/contracts the dashboard already manages.
    let players = norm.players;
    let seasons = norm.seasons;
    if (club.id === 'cagliari') {
      const overrides = getCagliariEntities();
      // Add any overrides that didn't match an existing FotMob player.
      const have = new Set(players.map(p => p.name.toLowerCase().split(' ').pop()));
      for (const ov of overrides) {
        const last = ov.name.toLowerCase().split(' ').pop();
        if (!have.has(last)) {
          players.push({ ...ov, source: 'manual' });
          seasons.push({ source: 'manual' });
        }
      }
    }
    return { ok: true, players, seasons, season_id: norm.season_id };
  } catch (e) {
    return { ok: false, reason: 'normalize_failed', error: e.message };
  }
}

// ── Main entry point ─────────────────────────────────────────────────
async function ingestAll() {
  const startedAt = Date.now();
  const active = adapters.activeSources();
  const results = [];
  let fotmobOk = 0, fotmobFail = 0;

  // 1) Fetch every club in parallel (the disk cache means warm runs are
  //    near-instant; cold runs cost ~20 fetches in parallel).
  const teamFetches = await Promise.allSettled(
    src.SERIE_A_CLUBS.map(c => adapters.fotmob.fetchClub(c))
  );

  // 2) Pull one leaderboard set from the season id any successful team
  //    payload exposes. All Serie A clubs share the same season id.
  let seasonId = null;
  for (const tf of teamFetches) {
    if (tf.status === 'fulfilled' && tf.value?.ok) {
      seasonId = adapters.fotmob.extractSeasonId(tf.value.team);
      if (seasonId) break;
    }
  }
  const leaderboards = seasonId
    ? await adapters.fotmob.fetchAllLeaderboards(seasonId)
    : new Map();

  // 3) Write each club; FotMob path first, synth fallback per-club.
  for (let i = 0; i < src.SERIE_A_CLUBS.length; i++) {
    const club = src.SERIE_A_CLUBS[i];
    const tf = teamFetches[i];
    let path = 'synth', detail = null;
    if (tf.status === 'fulfilled' && tf.value?.ok) {
      const fm = fotmobClubResult(club, tf.value.team, leaderboards);
      if (fm.ok) {
        writeClub(club, fm.players, fm.seasons);
        path = 'fotmob'; detail = { players: fm.players.length, season_id: fm.season_id };
        fotmobOk++;
      } else {
        const synth = synthClub(club);
        writeClub(club, synth.players, synth.seasons);
        detail = { reason: fm.reason, players: synth.players.length };
        fotmobFail++;
      }
    } else {
      const synth = synthClub(club);
      writeClub(club, synth.players, synth.seasons);
      detail = { reason: tf.reason?.message || tf.value?.reason || 'fetch_failed', players: synth.players.length };
      fotmobFail++;
    }
    results.push({ club: club.id, source: path, ...detail });
  }

  // 4) Team style metrics (synth — public per-team style data is gnarly to scrape).
  const upStyle = db.prepare(`INSERT OR REPLACE INTO team_style_metrics
    (club_id, club_name, season, ppda, possession_pct, direct_speed, buildup_shape, defensive_line_height, updated_at)
    VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)`);
  for (const club of src.SERIE_A_CLUBS) {
    const tier = src.clubTierMultiplier(club.id);
    const ppda = 8 + (3 - tier) * 2 + Math.random() * 2;
    const poss = 42 + tier * 6 + Math.random() * 5;
    const direct = 1.4 + (3 - tier) * 0.3 + Math.random() * 0.4;
    const shape = poss > 55 ? 'short' : poss > 48 ? 'mixed' : 'long';
    upStyle.run(club.id, club.name, '2025-26', +ppda.toFixed(1), +poss.toFixed(1),
      +direct.toFixed(2), shape, Math.round(40 + tier * 6));
  }

  // 5) Derived layers.
  metrics.recomputePercentiles();
  metrics.classifyRoles();

  // 6) Provenance.
  db.prepare(`INSERT OR REPLACE INTO players_meta (key,value,updated_at) VALUES ('last_ingest', ?, CURRENT_TIMESTAMP)`)
    .run(new Date().toISOString());
  db.prepare(`INSERT OR REPLACE INTO players_meta (key,value,updated_at) VALUES ('ingest_duration_ms', ?, CURRENT_TIMESTAMP)`)
    .run(String(Date.now() - startedAt));
  db.prepare(`INSERT OR REPLACE INTO players_meta (key,value,updated_at) VALUES ('sources_active', ?, CURRENT_TIMESTAMP)`)
    .run(JSON.stringify(active));
  db.prepare(`INSERT OR REPLACE INTO players_meta (key,value,updated_at) VALUES ('fotmob_season_id', ?, CURRENT_TIMESTAMP)`)
    .run(String(seasonId || ''));
  db.prepare(`INSERT OR REPLACE INTO players_meta (key,value,updated_at) VALUES ('fotmob_clubs_ok', ?, CURRENT_TIMESTAMP)`)
    .run(`${fotmobOk}/${src.SERIE_A_CLUBS.length}`);

  return {
    ms: Date.now() - startedAt,
    results,
    sources_active: active,
    fotmob_ok: fotmobOk,
    fotmob_fail: fotmobFail,
    fotmob_season_id: seasonId,
  };
}

function lastIngestAt() {
  const row = db.prepare(`SELECT value FROM players_meta WHERE key='last_ingest'`).get();
  return row ? row.value : null;
}

module.exports = { ingestAll, lastIngestAt };
