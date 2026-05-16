// db/database.js
const Database = require('better-sqlite3');
const path     = require('path');
const fs       = require('fs');

const dbPath = path.join(__dirname, 'cagliari.db');
const db     = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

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

console.log('✅ Database ready:', dbPath);
module.exports = db;
