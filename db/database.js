// db/database.js
const Database = require('better-sqlite3');
const path     = require('path');

const dbPath = path.join(__dirname, 'cagliari.db');
const db     = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─────────────────────────────────────────────────────────────
// Existing CRM schema (commercial deals + revenue share)
// ─────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS brands (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    category      TEXT,
    country       TEXT,
    contact_name  TEXT,
    contact_email TEXT,
    notes         TEXT,
    tier          INTEGER DEFAULT 2,
    status        TEXT DEFAULT 'prospect',
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS deals (
    id            TEXT PRIMARY KEY,
    brand_id      TEXT REFERENCES brands(id),
    title         TEXT NOT NULL,
    platform      TEXT,
    deal_type     TEXT,
    split_type    TEXT DEFAULT '4060',
    total_value   REAL,
    currency      TEXT DEFAULT 'EUR',
    start_date    TEXT,
    end_date      TEXT,
    renewal_date  TEXT,
    status        TEXT DEFAULT 'negotiating',
    contract_url  TEXT,
    notes         TEXT,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS deal_entities (
    id            TEXT PRIMARY KEY,
    deal_id       TEXT REFERENCES deals(id),
    entity_id     TEXT NOT NULL,
    entity_type   TEXT NOT NULL,
    split         REAL NOT NULL,
    amount        REAL,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS deliverables (
    id               TEXT PRIMARY KEY,
    deal_id          TEXT REFERENCES deals(id),
    player_entity_id TEXT,
    platform         TEXT,
    content_type     TEXT,
    due_date         TEXT,
    status           TEXT DEFAULT 'pending',
    post_url         TEXT,
    views            INTEGER,
    engagement_rate  REAL,
    completed_at     TEXT,
    notes            TEXT,
    updated_at       TEXT DEFAULT CURRENT_TIMESTAMP,
    created_at       TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payments (
    id               TEXT PRIMARY KEY,
    deal_id          TEXT REFERENCES deals(id),
    amount           REAL NOT NULL,
    currency         TEXT DEFAULT 'EUR',
    due_date         TEXT,
    invoice_number   TEXT,
    status           TEXT DEFAULT 'invoiced',
    paid_date        TEXT,
    amount_received  REAL,
    notes            TEXT,
    updated_at       TEXT DEFAULT CURRENT_TIMESTAMP,
    created_at       TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS revenue_obligations (
    id            TEXT PRIMARY KEY,
    payment_id    TEXT REFERENCES payments(id),
    entity_id     TEXT NOT NULL,
    entity_type   TEXT NOT NULL,
    split         REAL NOT NULL,
    amount_owed   REAL NOT NULL,
    status        TEXT DEFAULT 'pending',
    paid_date     TEXT,
    notes         TEXT,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id          TEXT PRIMARY KEY,
    table_name  TEXT,
    record_id   TEXT,
    action      TEXT,
    detail      TEXT,
    user        TEXT DEFAULT 'system',
    created_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  INSERT OR IGNORE INTO brands (id,name,category,country,tier,status) VALUES
    ('b-001','Regione Sardegna','Tourism','Italy',1,'prospect'),
    ('b-002','Banco di Sardegna','Banking','Italy',1,'prospect'),
    ('b-003','Sisal','Gaming','Italy',1,'prospect'),
    ('b-004','MSC Cruises','Travel','Switzerland',1,'prospect'),
    ('b-005','Booking.com','Travel','Netherlands',2,'prospect'),
    ('b-006','Alfa Romeo','Automotive','Italy',2,'prospect'),
    ('b-007','Ryanair','Aviation','Ireland',2,'prospect'),
    ('b-008','Red Bull','Beverage','Austria',2,'prospect'),
    ('b-009','OKX','Crypto','Global',3,'prospect'),
    ('b-010','Hublot','Luxury','Switzerland',3,'prospect');
`);

// ─────────────────────────────────────────────────────────────
// Dashboard data tables (additive, all idempotent)
// ─────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS dashboard_platforms (
    code            TEXT PRIMARY KEY,
    label           TEXT NOT NULL,
    icon            TEXT,
    accent          TEXT,
    y1_base         REAL DEFAULT 0,
    y1_ytd          REAL DEFAULT 0,
    y1_str          REAL DEFAULT 0,
    y2_base         REAL DEFAULT 0,
    followers_base  TEXT,
    followers_curr  TEXT,
    followers_str   TEXT,
    eng_base        TEXT,
    eng_curr        TEXT,
    eng_str         TEXT,
    reach_base      TEXT,
    reach_curr      TEXT,
    reach_str       TEXT,
    china_base      TEXT,
    china_curr      TEXT,
    china_str       TEXT,
    sort_order      INTEGER DEFAULT 0,
    updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS revenue_streams (
    id          TEXT PRIMARY KEY,
    label       TEXT NOT NULL,
    platforms   TEXT,
    base        REAL DEFAULT 0,
    ytd         REAL DEFAULT 0,
    str         REAL DEFAULT 0,
    y2          REAL DEFAULT 0,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS creator_programs (
    id          TEXT PRIMARY KEY,
    platform    TEXT,
    program     TEXT,
    rate        TEXT,
    base_mo     REAL DEFAULT 0,
    base_yr     REAL DEFAULT 0,
    ytd         REAL DEFAULT 0,
    str_yr      REAL DEFAULT 0,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS commerce_drops (
    id          TEXT PRIMARY KEY,
    n           INTEGER,
    name        TEXT,
    month       TEXT,
    plat        TEXT,
    base        REAL DEFAULT 0,
    ytd         REAL DEFAULT 0,
    str         REAL DEFAULT 0,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sponsor_deals (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    platforms   TEXT,
    base        REAL DEFAULT 0,
    ytd         REAL DEFAULT 0,
    str         REAL DEFAULT 0,
    y2          REAL DEFAULT 0,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS dashboard_entities (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    type        TEXT,
    tier        TEXT,
    flag        TEXT,
    pos         TEXT,
    ig          INTEGER DEFAULT 0,
    target      INTEGER DEFAULT 0,
    stretch     INTEGER DEFAULT 0,
    rev_y1      REAL DEFAULT 0,
    active      INTEGER DEFAULT 1,
    photo       TEXT,
    avatar_bg   TEXT,
    initials    TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS entity_platform_followers (
    entity_id   TEXT NOT NULL,
    platform    TEXT NOT NULL,
    followers   INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (entity_id, platform)
  );

  CREATE TABLE IF NOT EXISTS content_posts (
    id          TEXT PRIMARY KEY,
    platform    TEXT,
    title       TEXT,
    views       TEXT,
    likes       TEXT,
    comments    TEXT,
    shares      TEXT,
    eng         REAL DEFAULT 0,
    player      TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS content_benchmarks (
    id          TEXT PRIMARY KEY,
    type        TEXT,
    plat        TEXT,
    base        TEXT,
    curr        TEXT,
    str         TEXT,
    rev         TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS revshare_rows (
    id          TEXT PRIMARY KEY,
    entity      TEXT,
    tier        TEXT,
    deal        TEXT,
    plat        TEXT,
    split       TEXT,
    eg          TEXT,
    cg          TEXT,
    annual      TEXT,
    paid        TEXT,
    outstanding TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS workflows (
    id          TEXT PRIMARY KEY,
    num         TEXT,
    title       TEXT,
    owner       TEXT,
    pillar      TEXT,
    phase       TEXT,
    cost        REAL DEFAULT 0,
    descr       TEXT,
    plats       TEXT,
    flag        INTEGER DEFAULT 0,
    flag_note   TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS china_platforms (
    id          TEXT PRIMARY KEY,
    name        TEXT,
    mau         TEXT,
    base        TEXT,
    curr        TEXT,
    str         TEXT,
    model       TEXT,
    priority    TEXT,
    priority_tag TEXT,
    curr_class  TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS fan_token_kpis (
    id          TEXT PRIMARY KEY,
    section     TEXT DEFAULT 'fan_token',
    label       TEXT,
    base        TEXT,
    curr        TEXT,
    curr_sub    TEXT,
    str         TEXT,
    accent      TEXT,
    base_lbl    TEXT,
    curr_lbl    TEXT,
    str_lbl     TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS risks (
    id          TEXT PRIMARY KEY,
    level       TEXT,
    title       TEXT,
    descr       TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sensitivity_params (
    key             TEXT PRIMARY KEY,
    initial_value   INTEGER DEFAULT 50,
    base_revenue    REAL DEFAULT 0,
    label           TEXT,
    sub_label       TEXT,
    result_template TEXT,
    sort_order      INTEGER DEFAULT 0,
    updated_at      TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sensitivity_globals (
    key   TEXT PRIMARY KEY,
    value REAL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS kpi_targets (
    key         TEXT PRIMARY KEY,
    label       TEXT,
    base_val    TEXT,
    curr_val    TEXT,
    str_val     TEXT,
    base_lbl    TEXT,
    curr_lbl    TEXT,
    str_lbl     TEXT,
    accent      TEXT,
    sort_order  INTEGER DEFAULT 0,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS entity_profiles (
    entity_id   TEXT PRIMARY KEY,
    data        TEXT,
    updated_at  TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

console.log('✅ Database ready:', dbPath);

// Run seed only on first boot — never overwrite live data on subsequent restarts.
// Set FORCE_RESEED=1 in the environment to override (useful for fresh dev sessions).
const seeded = db.prepare('SELECT COUNT(*) AS n FROM dashboard_platforms').get().n > 0;
if (!seeded || process.env.FORCE_RESEED === '1') {
  console.log(seeded ? '🌱 FORCE_RESEED=1 — re-applying seed (overwrites edits)' : '🌱 Empty database — seeding initial data');
  require('./seed')(db);
} else {
  console.log('✓ Database already seeded — preserving live edits');
}

// FotMob integration schema — additive columns on dashboard_entities + the
// entity_stats / entity_facts tables. Idempotent; safe on every boot.
try { require('../lib/fotmob-sync').ensureSchema(db); }
catch (e) { console.warn('⚠ fotmob ensureSchema failed:', e.message); }

module.exports = db;
