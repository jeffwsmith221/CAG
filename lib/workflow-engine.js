// lib/workflow-engine.js — in-process job runner with cron-lite scheduling,
// manual triggers, persisted run history, retries with backoff, and a per-job
// concurrency limit of 1. Designed so individual agents can later be lifted
// into a separate worker without rewriting them — they only see `ctx`.
const { v4: uuid } = require('uuid');
const db = require('../db/database');
const { validate } = require('./contract');
const { logAudit } = require('./audit');

const registry  = new Map();   // key -> { key, label, agentKey, wfNum, schedule, automated, run, defaultEnabled }
const inFlight  = new Set();   // job keys currently running
let scheduler   = null;
let started     = false;

// ── Schedule parser: supports "@hourly", "@daily", "@weekly", "every Nm/h/d",
//    or "HH:MM" (daily at time, local). Returns nextRun(Date) -> Date|null.
function parseSchedule(expr) {
  if (!expr) return null;
  const s = String(expr).trim();
  if (s === '@hourly') return d => new Date(d.getTime() + 60*60*1000);
  if (s === '@daily')  return d => new Date(d.getTime() + 24*60*60*1000);
  if (s === '@weekly') return d => new Date(d.getTime() + 7*24*60*60*1000);
  let m = s.match(/^every\s+(\d+)\s*(m|min|minute|h|hour|d|day)s?$/i);
  if (m) {
    const n = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    const ms = unit.startsWith('m') ? n*60*1000 : unit.startsWith('h') ? n*60*60*1000 : n*24*60*60*1000;
    return d => new Date(d.getTime() + ms);
  }
  m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const hh = parseInt(m[1], 10), mm = parseInt(m[2], 10);
    return (from) => {
      const next = new Date(from);
      next.setSeconds(0, 0);
      next.setHours(hh, mm, 0, 0);
      if (next <= from) next.setDate(next.getDate() + 1);
      return next;
    };
  }
  return null;
}

function register(def) {
  if (!def.key || typeof def.run !== 'function') throw new Error('register: key + run required');
  registry.set(def.key, {
    key:            def.key,
    label:          def.label || def.key,
    agentKey:       def.agentKey || def.key,
    wfNum:          def.wfNum || null,
    schedule:       def.schedule || null,
    automated:      def.automated !== false,
    defaultEnabled: def.defaultEnabled !== false,
    description:    def.description || '',
    inputSchema:    def.inputSchema  || null,
    outputSchema:   def.outputSchema || null,
    run:            def.run,
  });
  // upsert job row
  const row = db.prepare('SELECT * FROM agent_jobs WHERE key=?').get(def.key);
  if (!row) {
    db.prepare(`INSERT INTO agent_jobs (key,label,agent_key,wf_num,schedule,enabled,automated)
                VALUES (?,?,?,?,?,?,?)`).run(
      def.key, def.label || def.key, def.agentKey || def.key,
      def.wfNum || null, def.schedule || null,
      def.defaultEnabled === false ? 0 : 1,
      def.automated === false ? 0 : 1
    );
  } else {
    // keep operator-set enabled state; refresh static metadata.
    db.prepare(`UPDATE agent_jobs SET label=?, agent_key=?, wf_num=?, schedule=COALESCE(?, schedule), automated=?
                WHERE key=?`).run(
      def.label || def.key, def.agentKey || def.key, def.wfNum || null,
      def.schedule || null, def.automated === false ? 0 : 1, def.key
    );
  }
}

function listJobs() {
  const rows = db.prepare('SELECT * FROM agent_jobs ORDER BY wf_num NULLS LAST, key').all();
  return rows.map(r => {
    const reg = registry.get(r.key);
    return {
      ...r, available: !!reg,
      description:  reg?.description  || '',
      inputSchema:  reg?.inputSchema  || null,
      outputSchema: reg?.outputSchema || null,
    };
  });
}

function getJob(key) {
  const r = db.prepare('SELECT * FROM agent_jobs WHERE key=?').get(key);
  if (!r) return null;
  const reg = registry.get(key);
  return {
    ...r, available: !!reg,
    description:  reg?.description  || '',
    inputSchema:  reg?.inputSchema  || null,
    outputSchema: reg?.outputSchema || null,
  };
}

function getRegistered(key) { return registry.get(key) || null; }

function setEnabled(key, enabled) {
  db.prepare('UPDATE agent_jobs SET enabled=?, updated_at=CURRENT_TIMESTAMP WHERE key=?')
    .run(enabled ? 1 : 0, key);
}

function recentRuns(jobKey, limit = 20) {
  return db.prepare(`SELECT * FROM agent_runs WHERE job_key=? ORDER BY started_at DESC LIMIT ?`)
    .all(jobKey, limit);
}

function runLogs(runId) {
  return db.prepare('SELECT * FROM agent_logs WHERE run_id=? ORDER BY id ASC LIMIT 500').all(runId);
}

function runById(id) {
  return db.prepare('SELECT * FROM agent_runs WHERE id=?').get(id);
}

// ── Context passed to every agent
function makeContext(run, jobKey) {
  return {
    runId: run.id,
    jobKey,
    log(message, data) {
      db.prepare(`INSERT INTO agent_logs (run_id,level,message,data) VALUES (?,?,?,?)`)
        .run(run.id, 'info', String(message), data ? JSON.stringify(data) : null);
    },
    warn(message, data) {
      db.prepare(`INSERT INTO agent_logs (run_id,level,message,data) VALUES (?,?,?,?)`)
        .run(run.id, 'warn', String(message), data ? JSON.stringify(data) : null);
    },
    // Record an agent-driven direct write to the central audit_log so every
    // resulting DB write — not just approval-queued ones — is auditable.
    auditWrite({ action, resource_type, resource_id, before, after, note }) {
      try {
        logAudit({
          user: { id: null, email: `agent:${run.agent_key || jobKey}` },
          action: action || 'agent_write',
          resource_type, resource_id, before, after,
          note: note || `run:${run.id}`,
          ip: 'agent',
        });
      } catch (e) {
        // never fail the run because of audit logging; surface as a warning.
        db.prepare(`INSERT INTO agent_logs (run_id,level,message,data) VALUES (?,?,?,?)`)
          .run(run.id, 'warn', `audit_write_failed: ${e.message}`, null);
      }
    },
    proposeChange({ resource_type, resource_id, action, payload, summary }) {
      const id = uuid();
      db.prepare(`INSERT INTO pending_changes
        (id,run_id,agent_key,job_key,resource_type,resource_id,action,payload_json,summary)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(
        id, run.id, run.agent_key, jobKey,
        resource_type, resource_id || null, action,
        JSON.stringify(payload || {}), summary || null
      );
      notify({
        kind: 'pending_change',
        severity: 'info',
        title: `${jobKey}: proposed ${action} on ${resource_type}`,
        body: summary || null,
        ref_type: 'pending_change',
        ref_id: id,
      });
      return id;
    },
    db,
  };
}

function notify({ kind, severity, title, body, ref_type, ref_id }) {
  db.prepare(`INSERT INTO agent_notifications (id,kind,severity,title,body,ref_type,ref_id)
              VALUES (?,?,?,?,?,?,?)`).run(
    uuid(), kind, severity || 'info', title, body || null, ref_type || null, ref_id || null
  );
}

// ── Execute a job (manual or scheduled). Returns the run row.
async function executeJob(jobKey, { trigger = 'manual', triggeredBy = null, input = {}, retries = 1 } = {}) {
  const reg = registry.get(jobKey);
  if (!reg) throw new Error(`unknown_agent: ${jobKey}`);
  if (inFlight.has(jobKey)) {
    const e = new Error(`already_running: ${jobKey}`); e.code = 'already_running'; throw e;
  }
  inFlight.add(jobKey);

  const runId = uuid();
  const startedAt = new Date().toISOString();
  db.prepare(`INSERT INTO agent_runs (id,job_key,agent_key,trigger,triggered_by,status,started_at,input_json,attempts)
              VALUES (?,?,?,?,?,?,?,?,1)`).run(
    runId, jobKey, reg.agentKey, trigger, triggeredBy || null, 'running', startedAt,
    input ? JSON.stringify(input) : null
  );
  const run = db.prepare('SELECT * FROM agent_runs WHERE id=?').get(runId);
  const t0 = Date.now();

  // Input contract check — fail fast before invoking the agent.
  let validationErrors = [];
  if (reg.inputSchema) {
    const errs = validate(input || {}, reg.inputSchema, 'input');
    if (errs.length) {
      validationErrors = errs;
      const finishedAt = new Date().toISOString();
      db.prepare(`UPDATE agent_runs SET status='failed', finished_at=?, duration_ms=?, error=?, validation_errors=? WHERE id=?`)
        .run(finishedAt, Date.now() - t0, 'input_validation_failed: ' + errs.join('; '), JSON.stringify(errs), runId);
      db.prepare(`UPDATE agent_jobs SET last_run_at=?, last_run_id=?, last_status='failed',
                  failure_count=failure_count+1, updated_at=CURRENT_TIMESTAMP WHERE key=?`)
        .run(finishedAt, runId, jobKey);
      notify({
        kind: 'run_failed', severity: 'error',
        title: `${reg.label} input invalid`,
        body: errs.join('; ').slice(0, 500),
        ref_type: 'agent_run', ref_id: runId,
      });
      inFlight.delete(jobKey);
      return db.prepare('SELECT * FROM agent_runs WHERE id=?').get(runId);
    }
  }

  let attempt = 0, lastErr = null, result = null;
  while (attempt < Math.max(1, retries)) {
    attempt++;
    try {
      db.prepare('UPDATE agent_runs SET attempts=? WHERE id=?').run(attempt, runId);
      const ctx = makeContext(run, jobKey);
      result = await reg.run(ctx, input || {});
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      db.prepare(`INSERT INTO agent_logs (run_id,level,message,data) VALUES (?,?,?,?)`)
        .run(runId, 'error', `attempt ${attempt} failed: ${e.message}`, e.stack ? JSON.stringify({ stack: e.stack }) : null);
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 500 * Math.pow(2, attempt - 1)));
      }
    }
  }

  const finishedAt = new Date().toISOString();
  const duration   = Date.now() - t0;
  const out        = result?.output ?? result ?? null;
  const tokensIn   = result?.tokensIn  || 0;
  const tokensOut  = result?.tokensOut || 0;
  const cost       = result?.costUsd   || 0;
  const model      = result?.model     || null;

  // Output contract check — only run when the agent executed without errors.
  if (!lastErr && reg.outputSchema) {
    const errs = validate(out || {}, reg.outputSchema, 'output');
    if (errs.length) {
      validationErrors = errs;
      lastErr = new Error('output_validation_failed: ' + errs.join('; '));
    }
  }
  const status = lastErr ? 'failed' : 'success';

  db.prepare(`UPDATE agent_runs
              SET status=?, finished_at=?, duration_ms=?, output_json=?, error=?,
                  tokens_in=?, tokens_out=?, cost_usd=?, model=?, validation_errors=? WHERE id=?`).run(
    status, finishedAt, duration,
    out ? JSON.stringify(out).slice(0, 100000) : null,
    lastErr ? String(lastErr.message || lastErr).slice(0, 4000) : null,
    tokensIn, tokensOut, cost, model,
    validationErrors.length ? JSON.stringify(validationErrors) : null,
    runId
  );
  db.prepare(`UPDATE agent_jobs SET last_run_at=?, last_run_id=?, last_status=?,
              success_count=success_count+?, failure_count=failure_count+?,
              total_tokens=total_tokens+?, total_cost_usd=total_cost_usd+?,
              updated_at=CURRENT_TIMESTAMP WHERE key=?`).run(
    finishedAt, runId, status,
    status === 'success' ? 1 : 0, status === 'failed' ? 1 : 0,
    tokensIn + tokensOut, cost, jobKey
  );

  if (lastErr) {
    notify({
      kind: 'run_failed', severity: 'error',
      title: `${reg.label} failed`,
      body: String(lastErr.message || lastErr).slice(0, 500),
      ref_type: 'agent_run', ref_id: runId,
    });
  }

  inFlight.delete(jobKey);
  return db.prepare('SELECT * FROM agent_runs WHERE id=?').get(runId);
}

// ── Scheduler loop: every 30s, kick any job whose next_run_at is due.
function tick() {
  const now = new Date();
  const jobs = db.prepare('SELECT * FROM agent_jobs WHERE enabled=1 AND schedule IS NOT NULL').all();
  for (const j of jobs) {
    const reg = registry.get(j.key);
    if (!reg || inFlight.has(j.key)) continue;
    const stepper = parseSchedule(j.schedule);
    if (!stepper) continue;
    let next = j.next_run_at ? new Date(j.next_run_at) : null;
    if (!next || isNaN(next.getTime())) {
      next = stepper(j.last_run_at ? new Date(j.last_run_at) : now);
      db.prepare('UPDATE agent_jobs SET next_run_at=? WHERE key=?').run(next.toISOString(), j.key);
      continue;
    }
    if (next <= now) {
      const newNext = stepper(now).toISOString();
      db.prepare('UPDATE agent_jobs SET next_run_at=? WHERE key=?').run(newNext, j.key);
      executeJob(j.key, { trigger: 'scheduled', retries: 2 }).catch(() => {/* logged */});
    }
  }
}

function start() {
  if (started) return;
  started = true;
  scheduler = setInterval(tick, 30 * 1000);
  // First scan slightly after boot.
  setTimeout(tick, 5000);
  console.log(`🤖 Workflow engine started — ${registry.size} agents registered`);
}

function stop() {
  if (scheduler) clearInterval(scheduler);
  scheduler = null; started = false;
}

module.exports = {
  register, executeJob, listJobs, getJob, getRegistered, setEnabled,
  recentRuns, runLogs, runById, start, stop, notify, parseSchedule,
};
