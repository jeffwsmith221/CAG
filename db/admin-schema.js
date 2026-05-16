// db/admin-schema.js — adds users, sessions, audit log tables (idempotent).
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');

module.exports = function applyAdminSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT UNIQUE NOT NULL,
      name          TEXT,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'viewer',
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at    TEXT DEFAULT CURRENT_TIMESTAMP,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id),
      csrf_token  TEXT NOT NULL,
      created_at  TEXT DEFAULT CURRENT_TIMESTAMP,
      expires_at  TEXT NOT NULL,
      ip          TEXT,
      user_agent  TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id            TEXT PRIMARY KEY,
      user_id       TEXT,
      user_email    TEXT,
      action        TEXT NOT NULL,
      resource_type TEXT,
      resource_id   TEXT,
      before_json   TEXT,
      after_json    TEXT,
      note          TEXT,
      ip            TEXT,
      created_at    TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_log(resource_type, resource_id);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS login_attempts (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ip          TEXT NOT NULL,
      email       TEXT,
      success     INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip, created_at);
  `);

  // ── Add `archived` column to every admin-managed table so soft-delete works
  //    uniformly. Tables whose status enum already includes 'archived'
  //    (brands, deals) keep that pathway too — both work.
  const ARCHIVABLE_TABLES = [
    'brands','deals','deliverables','payments','revenue_obligations',
    'dashboard_entities','content_posts','dashboard_platforms','revenue_streams',
    'creator_programs','commerce_drops','sponsor_deals','fan_token_kpis',
    'kpi_targets','china_platforms','risks','sensitivity_params','workflows',
    'content_benchmarks','revshare_rows',
  ];
  for (const t of ARCHIVABLE_TABLES) {
    try {
      const cols = db.prepare(`PRAGMA table_info(${t})`).all();
      if (cols.length && !cols.find(c => c.name === 'archived')) {
        db.exec(`ALTER TABLE ${t} ADD COLUMN archived INTEGER DEFAULT 0`);
      }
    } catch (e) { /* table might not exist yet */ }
  }

  // ── Bootstrap admin from env vars (ADMIN_EMAIL + ADMIN_PASSWORD).
  //    No fallback credentials — refuse to create a known/default account.
  //    If not set, leave users table empty; operator must either set the env
  //    vars before first boot or run `node db/bootstrap-admin.js` once.
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (userCount === 0) {
    const email    = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (email && password) {
      if (password.length < 8) {
        throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
      }
      const name = process.env.ADMIN_NAME || 'Bootstrap Admin';
      const hash = bcrypt.hashSync(password, 10);
      db.prepare(`INSERT INTO users (id,email,name,password_hash,role,active) VALUES (?,?,?,?, 'admin', 1)`)
        .run(uuid(), email.toLowerCase(), name, hash);
      console.log(`👤 Bootstrap admin created from env: ${email}`);
    } else {
      const isProd = process.env.NODE_ENV === 'production';
      const msg = '⚠️  No admin users exist. Set ADMIN_EMAIL + ADMIN_PASSWORD env vars, or run: node db/bootstrap-admin.js';
      if (isProd) {
        // Hard fail in production rather than running with no admin access.
        throw new Error(msg + ' (refusing to start in production without an admin)');
      }
      console.log(msg);
    }
  }
};
