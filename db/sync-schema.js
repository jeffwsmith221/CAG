// db/sync-schema.js — schema for external data sync (idempotent).
// Adds: external ID mappings, player on-pitch snapshots, player social
// snapshots, provider call log (rate-limit / daily-cap accounting), and a
// view that returns the latest snapshot per (entity_id, provider).
module.exports = function applySyncSchema(db) {
  // Migration: earlier dev builds shipped entity_external_refs with a composite
  // PK (entity_id, provider) — drop it so the table is recreated below with a
  // surrogate `id` PK (admin CRUD assumes a single-column PK).
  try {
    const cols = db.prepare(`PRAGMA table_info(entity_external_refs)`).all();
    if (cols.length && !cols.find(c => c.name === 'id')) {
      db.exec('DROP TABLE entity_external_refs');
    }
  } catch {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_external_refs (
      id                 TEXT PRIMARY KEY,
      entity_id          TEXT NOT NULL,
      provider           TEXT NOT NULL,
      external_id        TEXT NOT NULL,
      external_url       TEXT,
      verified           INTEGER NOT NULL DEFAULT 0,
      last_verified_at   TEXT,
      last_synced_at     TEXT,
      last_error         TEXT,
      created_at         TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at         TEXT DEFAULT CURRENT_TIMESTAMP,
      archived           INTEGER DEFAULT 0,
      UNIQUE (entity_id, provider)
    );
    CREATE INDEX IF NOT EXISTS idx_refs_provider ON entity_external_refs(provider, external_id);
    CREATE INDEX IF NOT EXISTS idx_refs_entity   ON entity_external_refs(entity_id);

    CREATE TABLE IF NOT EXISTS player_stats_snapshots (
      id               TEXT PRIMARY KEY,
      entity_id        TEXT NOT NULL,
      provider         TEXT NOT NULL,
      external_id      TEXT,
      season           TEXT,
      captured_at      TEXT DEFAULT CURRENT_TIMESTAMP,
      appearances      INTEGER,
      minutes          INTEGER,
      goals            INTEGER,
      assists          INTEGER,
      yellow_cards     INTEGER,
      red_cards        INTEGER,
      rating           REAL,
      market_value_eur REAL,
      injury_status    TEXT,
      run_id           TEXT,
      payload_json     TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_stats_entity ON player_stats_snapshots(entity_id, captured_at DESC);
    CREATE INDEX IF NOT EXISTS idx_stats_provider ON player_stats_snapshots(provider, captured_at DESC);

    CREATE TABLE IF NOT EXISTS player_social_snapshots (
      id              TEXT PRIMARY KEY,
      entity_id       TEXT NOT NULL,
      platform        TEXT NOT NULL,
      provider        TEXT NOT NULL,
      handle          TEXT,
      captured_at     TEXT DEFAULT CURRENT_TIMESTAMP,
      followers       INTEGER,
      engagement_rate REAL,
      delta_30d       INTEGER,
      run_id          TEXT,
      payload_json    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_social_entity ON player_social_snapshots(entity_id, platform, captured_at DESC);

    CREATE TABLE IF NOT EXISTS provider_call_log (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      provider     TEXT NOT NULL,
      endpoint     TEXT,
      status       INTEGER,
      ok           INTEGER NOT NULL DEFAULT 0,
      ms           INTEGER,
      error        TEXT,
      cost_eur     REAL NOT NULL DEFAULT 0,
      day_bucket   TEXT NOT NULL,
      month_bucket TEXT NOT NULL DEFAULT '',
      created_at   TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_provider_calls_day  ON provider_call_log(provider, day_bucket);
  `);
  // Add new columns to legacy provider_call_log tables (idempotent) — must
  // run BEFORE the month_bucket index, since older dev DBs may have shipped
  // the table without those columns.
  try {
    const cols = db.prepare('PRAGMA table_info(provider_call_log)').all().map(c => c.name);
    if (!cols.includes('cost_eur'))     db.exec('ALTER TABLE provider_call_log ADD COLUMN cost_eur REAL NOT NULL DEFAULT 0');
    if (!cols.includes('month_bucket')) db.exec("ALTER TABLE provider_call_log ADD COLUMN month_bucket TEXT NOT NULL DEFAULT ''");
  } catch {}
  db.exec(`CREATE INDEX IF NOT EXISTS idx_provider_calls_mo ON provider_call_log(provider, month_bucket);`);

  // Latest-per-(entity,provider) view used by the AI agents and dashboard.
  db.exec(`
    DROP VIEW IF EXISTS player_stats_current;
    -- "Current" is defined as the single most recent snapshot per player
    -- across providers — NOT per (player, provider). This avoids duplicate
    -- rows in admin lists when a player has refs to multiple providers.
    -- The chosen provider is whichever ran most recently for that player.
    CREATE VIEW player_stats_current AS
    SELECT s.* FROM player_stats_snapshots s
    JOIN (
      SELECT entity_id, MAX(captured_at) AS cap FROM player_stats_snapshots
      GROUP BY entity_id
    ) m ON m.entity_id = s.entity_id AND m.cap = s.captured_at;

    DROP VIEW IF EXISTS player_social_current;
    CREATE VIEW player_social_current AS
    SELECT s.* FROM player_social_snapshots s
    JOIN (
      SELECT entity_id, platform, MAX(captured_at) AS cap FROM player_social_snapshots
      GROUP BY entity_id, platform
    ) m ON m.entity_id = s.entity_id AND m.platform = s.platform AND m.cap = s.captured_at;
  `);
};
