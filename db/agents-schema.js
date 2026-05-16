// db/agents-schema.js — schema for workflow engine + AI agents (idempotent).
module.exports = function applyAgentsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_jobs (
      key            TEXT PRIMARY KEY,
      label          TEXT NOT NULL,
      agent_key      TEXT,
      wf_num         TEXT,
      schedule       TEXT,
      enabled        INTEGER NOT NULL DEFAULT 0,
      automated      INTEGER NOT NULL DEFAULT 0,
      last_run_at    TEXT,
      next_run_at    TEXT,
      last_status    TEXT,
      last_run_id    TEXT,
      success_count  INTEGER NOT NULL DEFAULT 0,
      failure_count  INTEGER NOT NULL DEFAULT 0,
      total_tokens   INTEGER NOT NULL DEFAULT 0,
      total_cost_usd REAL    NOT NULL DEFAULT 0,
      config_json    TEXT,
      updated_at     TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id             TEXT PRIMARY KEY,
      job_key        TEXT NOT NULL,
      agent_key      TEXT,
      trigger        TEXT NOT NULL,
      triggered_by   TEXT,
      status         TEXT NOT NULL DEFAULT 'running',
      started_at     TEXT DEFAULT CURRENT_TIMESTAMP,
      finished_at    TEXT,
      duration_ms    INTEGER,
      attempts       INTEGER NOT NULL DEFAULT 1,
      input_json     TEXT,
      output_json    TEXT,
      error          TEXT,
      tokens_in      INTEGER NOT NULL DEFAULT 0,
      tokens_out     INTEGER NOT NULL DEFAULT 0,
      cost_usd       REAL    NOT NULL DEFAULT 0,
      model          TEXT,
      validation_errors TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_agent_runs_job ON agent_runs(job_key, started_at DESC);

    CREATE TABLE IF NOT EXISTS agent_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id      TEXT NOT NULL,
      level       TEXT NOT NULL DEFAULT 'info',
      message     TEXT,
      data        TEXT,
      created_at  TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_agent_logs_run ON agent_logs(run_id, id);

    CREATE TABLE IF NOT EXISTS pending_changes (
      id            TEXT PRIMARY KEY,
      run_id        TEXT,
      agent_key     TEXT,
      job_key       TEXT,
      resource_type TEXT NOT NULL,
      resource_id   TEXT,
      action        TEXT NOT NULL,
      payload_json  TEXT NOT NULL,
      summary       TEXT,
      status        TEXT NOT NULL DEFAULT 'pending',
      reviewed_by   TEXT,
      reviewed_at   TEXT,
      reviewer_note TEXT,
      apply_error   TEXT,
      created_at    TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_pending_status ON pending_changes(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS agent_notifications (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      severity    TEXT NOT NULL DEFAULT 'info',
      title       TEXT NOT NULL,
      body        TEXT,
      ref_type    TEXT,
      ref_id      TEXT,
      read_at     TEXT,
      created_at  TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_notifs_unread ON agent_notifications(read_at, created_at DESC);

    CREATE TABLE IF NOT EXISTS agent_eval_cases (
      id          TEXT PRIMARY KEY,
      agent_key   TEXT NOT NULL,
      label       TEXT,
      input_json  TEXT NOT NULL,
      assertions  TEXT,
      created_at  TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS agent_eval_results (
      id           TEXT PRIMARY KEY,
      case_id      TEXT NOT NULL,
      agent_key    TEXT NOT NULL,
      run_id       TEXT,
      passed       INTEGER NOT NULL DEFAULT 0,
      score        REAL,
      failures     TEXT,
      output_json  TEXT,
      created_at   TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_eval_results_case ON agent_eval_results(case_id, created_at DESC);
  `);

  // Idempotent column add for older DBs.
  try {
    const cols = db.prepare(`PRAGMA table_info(agent_runs)`).all().map(c => c.name);
    if (!cols.includes('validation_errors')) {
      db.prepare(`ALTER TABLE agent_runs ADD COLUMN validation_errors TEXT`).run();
    }
  } catch {}
};
