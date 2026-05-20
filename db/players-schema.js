// db/players-schema.js — Player Console schema (idempotent).
//
// Phase 1 ships all tables for Cagliari + every Serie A squad so the
// percentile engine has league-wide context. Phase 2 will reuse the
// same tables — only the UI grows.
//
// Tables:
//   players                       — every Serie A player (incl. Cagliari)
//   player_seasons                — season-level aggregates per (player, season)
//   player_match_stats            — per-match log for each player
//   player_actions                — zone-density action coordinates per match
//   team_style_metrics            — team-level style proxies (PPDA, possession, etc.)
//   player_role_clusters          — derived role bucket + confidence
//   player_market_value_history   — TM-style market value timeline
//   player_injuries               — TM-style injury history
//   player_watchlist              — owner-pinned players
//   player_tags                   — sell/keep/monitor/etc.
//   player_notes                  — free-form decision notes
//   player_percentile_cache       — precomputed per-metric per-position percentiles
//   players_meta                  — last refresh, ingest run log
//
// All writes go through lib/players/ingest.js so the schema can evolve
// without touching call sites.

module.exports = function applyPlayersSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id                TEXT PRIMARY KEY,           -- e.g. 'cag-mina', 'inter-lautaro'
      entity_id         TEXT,                       -- link to dashboard_entities (if Cagliari)
      name              TEXT NOT NULL,
      club_id           TEXT NOT NULL,              -- 'cagliari','inter',...
      club_name         TEXT NOT NULL,
      position          TEXT NOT NULL,              -- GK/CB/FB/DM/CM/AM/W/ST
      position_detail   TEXT,                       -- 'inverted FB', 'mezzala', etc.
      nationality_code  TEXT,
      nationality_name  TEXT,
      dob               TEXT,
      age               INTEGER,
      height_cm         INTEGER,
      foot              TEXT,                       -- 'left'/'right'/'both'
      shirt_number      INTEGER,
      market_value_eur  REAL,
      contract_end      TEXT,
      photo_url         TEXT,
      status            TEXT DEFAULT 'fit',         -- 'fit'/'injured'/'suspended'/'doubtful'
      injury_note       TEXT,
      source            TEXT DEFAULT 'synth',       -- 'fotmob','synth','manual',...
      fotmob_id         INTEGER,
      created_at        TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at        TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_players_club ON players(club_id);
    CREATE INDEX IF NOT EXISTS idx_players_position ON players(position);

    CREATE TABLE IF NOT EXISTS player_seasons (
      id                TEXT PRIMARY KEY,
      player_id         TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      season            TEXT NOT NULL,              -- '2025-26'
      competition       TEXT DEFAULT 'serie_a',
      minutes           INTEGER DEFAULT 0,
      matches           INTEGER DEFAULT 0,
      starts            INTEGER DEFAULT 0,
      goals             INTEGER DEFAULT 0,
      assists           INTEGER DEFAULT 0,
      npg               INTEGER DEFAULT 0,          -- non-penalty goals
      np_xg             REAL DEFAULT 0,
      xa                REAL DEFAULT 0,
      xg_chain          REAL DEFAULT 0,
      xg_buildup        REAL DEFAULT 0,
      sca               REAL DEFAULT 0,             -- shot-creating actions
      gca               REAL DEFAULT 0,             -- goal-creating actions
      prog_passes       REAL DEFAULT 0,
      prog_carries      REAL DEFAULT 0,
      prog_distance     REAL DEFAULT 0,
      passes_final3     REAL DEFAULT 0,
      passes_pen_area   REAL DEFAULT 0,
      carries_pen_area  REAL DEFAULT 0,
      xt_p90            REAL DEFAULT 0,             -- expected threat per 90
      pass_pct          REAL DEFAULT 0,
      pass_pct_pressure REAL DEFAULT 0,
      dispossessed      REAL DEFAULT 0,
      miscontrols       REAL DEFAULT 0,
      turnovers_own3    REAL DEFAULT 0,
      padj_tackles      REAL DEFAULT 0,
      padj_interceptions REAL DEFAULT 0,
      pressures         REAL DEFAULT 0,
      pressure_regains  REAL DEFAULT 0,
      aerial_win_pct    REAL DEFAULT 0,
      ball_recoveries   REAL DEFAULT 0,
      blocks            REAL DEFAULT 0,
      yellow_cards      INTEGER DEFAULT 0,
      red_cards         INTEGER DEFAULT 0,
      -- GK
      psxg_minus_ga     REAL DEFAULT 0,             -- shot-stopping value
      save_pct          REAL DEFAULT 0,
      cross_claim_pct   REAL DEFAULT 0,
      sweeper_actions   REAL DEFAULT 0,
      -- derived
      form_index        REAL DEFAULT 0,             -- 0-100, last 10 matches blended
      rating            REAL,                       -- FotMob 0-10 season rating
      source            TEXT DEFAULT 'synth',       -- 'fotmob','synth',...
      updated_at        TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(player_id, season, competition)
    );

    CREATE TABLE IF NOT EXISTS player_match_stats (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      season          TEXT NOT NULL,
      match_date      TEXT NOT NULL,
      opponent        TEXT,
      home_away       TEXT,                         -- 'H'/'A'
      result          TEXT,                         -- 'W'/'D'/'L'
      minutes         INTEGER DEFAULT 0,
      goals           INTEGER DEFAULT 0,
      assists         INTEGER DEFAULT 0,
      np_xg           REAL DEFAULT 0,
      xa              REAL DEFAULT 0,
      shots           INTEGER DEFAULT 0,
      sot             INTEGER DEFAULT 0,
      key_passes      INTEGER DEFAULT 0,
      prog_passes     INTEGER DEFAULT 0,
      prog_carries    INTEGER DEFAULT 0,
      tackles         INTEGER DEFAULT 0,
      interceptions   INTEGER DEFAULT 0,
      pressures       INTEGER DEFAULT 0,
      recoveries      INTEGER DEFAULT 0,
      pass_pct        REAL DEFAULT 0,
      rating          REAL,                          -- 0-10 match rating
      perf_index      REAL,                          -- our 0-100 composite
      yellow          INTEGER DEFAULT 0,
      red             INTEGER DEFAULT 0,
      created_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_pms_player_date ON player_match_stats(player_id, match_date);

    -- player_actions stores a compact JSON grid (16x10 zones) of action density
    -- per layer (touches, defensive, progressive_pass_starts, shots, pressures)
    -- for each match. This is the source for the pitch heatmap.
    CREATE TABLE IF NOT EXISTS player_actions (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      match_date      TEXT NOT NULL,
      season          TEXT NOT NULL,
      layer           TEXT NOT NULL,                -- 'touches','defensive','prog_pass','shots','pressures'
      grid_json       TEXT NOT NULL,                -- JSON: number[16][10] density grid
      total_actions   INTEGER DEFAULT 0,
      fidelity        TEXT DEFAULT 'zone_aggregated',
      created_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_pa_player_date ON player_actions(player_id, match_date);

    CREATE TABLE IF NOT EXISTS team_style_metrics (
      club_id         TEXT PRIMARY KEY,
      club_name       TEXT,
      season          TEXT NOT NULL,
      ppda            REAL,                         -- pressing intensity (lower = more aggressive)
      possession_pct  REAL,
      direct_speed    REAL,                         -- m/s vertical progression
      buildup_shape   TEXT,                         -- 'short','mixed','long'
      defensive_line_height REAL,                   -- 0-100
      updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS player_role_clusters (
      player_id       TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      role_key        TEXT NOT NULL,                -- 'ball_playing_cb', 'mezzala', etc.
      role_label      TEXT NOT NULL,
      confidence      REAL DEFAULT 1.0,
      reasoning       TEXT,
      updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS player_market_value_history (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      as_of_date      TEXT NOT NULL,
      value_eur       REAL NOT NULL,
      source          TEXT DEFAULT 'transfermarkt'
    );
    CREATE INDEX IF NOT EXISTS idx_pmvh_player ON player_market_value_history(player_id, as_of_date);

    CREATE TABLE IF NOT EXISTS player_injuries (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      injury          TEXT,
      started_on      TEXT,
      ended_on        TEXT,
      days_out        INTEGER,
      matches_missed  INTEGER,
      source          TEXT DEFAULT 'transfermarkt'
    );

    CREATE TABLE IF NOT EXISTS player_watchlist (
      id              TEXT PRIMARY KEY,
      user_id         TEXT,                         -- nullable for shared list
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      note            TEXT,
      created_at      TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, player_id)
    );

    CREATE TABLE IF NOT EXISTS player_tags (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      tag             TEXT NOT NULL,                -- sell/keep/monitor/extend/loan_out
      user_id         TEXT,
      note            TEXT,
      created_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_ptags_player ON player_tags(player_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS player_notes (
      id              TEXT PRIMARY KEY,
      player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      user_id         TEXT,
      author_name     TEXT,
      body            TEXT NOT NULL,
      created_at      TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_pnotes_player ON player_notes(player_id, created_at DESC);

    -- Precomputed percentiles per (position, metric_key) so detail page is O(1).
    CREATE TABLE IF NOT EXISTS player_percentile_cache (
      player_id       TEXT NOT NULL,
      position        TEXT NOT NULL,
      metric_key      TEXT NOT NULL,
      raw_value       REAL,
      pct             REAL,                         -- 0-100
      sample_size     INTEGER,
      updated_at      TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (player_id, metric_key)
    );

    CREATE TABLE IF NOT EXISTS players_meta (
      key             TEXT PRIMARY KEY,
      value           TEXT,
      updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ── Idempotent migrations for pre-existing installs ────────────────
  // CREATE TABLE IF NOT EXISTS won't backfill new columns; add them via
  // PRAGMA + ALTER TABLE so re-runs on an existing DB pick up the new
  // `source` / `fotmob_id` / `rating` columns.
  const addCol = (table, name, type) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  };
  addCol('players',         'source',    `TEXT DEFAULT 'synth'`);
  addCol('players',         'fotmob_id', 'INTEGER');
  addCol('player_seasons',  'source',    `TEXT DEFAULT 'synth'`);
  addCol('player_seasons',  'rating',    'REAL');
};
