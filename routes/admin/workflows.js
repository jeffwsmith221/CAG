// routes/admin/workflows.js — admin API for the workflow engine, agent runs,
// approval queue, and in-app notifications.
const express = require('express');
const router  = express.Router();
const db      = require('../../db/database');
const engine  = require('../../lib/workflow-engine');
const ai      = require('../../lib/ai-provider');
const { validate } = require('../../lib/contract');
const { requireAuth, requireCsrf, requireRole } = require('../../lib/auth');
const { logAudit } = require('../../lib/audit');
const { getResource, buildPayload } = require('../../lib/resources');
const { v4: uuid } = require('uuid');

router.use(requireAuth);

// ── Engine status + job catalog ──
router.get('/status', (req, res) => {
  const jobs = engine.listJobs();
  const wfMap = {};
  try { db.prepare('SELECT * FROM workflow_automation').all().forEach(r => { wfMap[r.wf_num] = r; }); } catch {}
  const summary = {
    ai_configured:    ai.isConfigured(),
    jobs_total:       jobs.length,
    jobs_enabled:     jobs.filter(j => j.enabled).length,
    pending_approvals: db.prepare(`SELECT COUNT(*) n FROM pending_changes WHERE status='pending'`).get().n,
    unread_notifs:    db.prepare(`SELECT COUNT(*) n FROM agent_notifications WHERE read_at IS NULL`).get().n,
    total_cost_usd:   db.prepare(`SELECT COALESCE(SUM(total_cost_usd),0) n FROM agent_jobs`).get().n,
  };
  // External provider quota + last-error visibility (Task #10).
  const providers = [];
  try {
    const base = require('../../lib/providers/base');
    const af = require('../../lib/providers/api-football');
    const fd = require('../../lib/providers/football-data');
    const sa = require('../../lib/providers/social-aggregator');
    for (const p of [af, fd, sa]) {
      const q = p.getQuota();
      const s = base.getProviderStats(q.provider);
      const last = db.prepare(`SELECT created_at, ok, status, error FROM provider_call_log
                               WHERE provider=? ORDER BY id DESC LIMIT 1`).get(q.provider);
      providers.push({
        provider: q.provider, configured: p.isConfigured(),
        day: q.day, used: q.used, cap: q.cap, remaining: q.remaining,
        month_bucket:       s.month_bucket,
        month_calls:        s.month_calls,
        month_cost_eur:     s.month_cost_eur,
        month_success_rate: s.month_success_rate,
        day_success_rate:   s.day_success_rate,
        cost_per_call_eur:  s.cost_per_call_eur,
        last_call_at: last ? last.created_at : null,
        last_call_ok: last ? !!last.ok : null,
        last_error:   last && !last.ok ? last.error : null,
      });
    }
  } catch (e) { /* providers optional */ }
  res.json({ summary, jobs, wf_automation: wfMap, providers });
});

router.get('/jobs/:key', (req, res) => {
  const job = engine.getJob(req.params.key);
  if (!job) return res.status(404).json({ error: 'not_found' });
  res.json({ job, runs: engine.recentRuns(req.params.key, 20) });
});

router.get('/jobs/:key/runs/:runId', (req, res) => {
  const run = engine.runById(req.params.runId);
  if (!run || run.job_key !== req.params.key) return res.status(404).json({ error: 'not_found' });
  res.json({ run, logs: engine.runLogs(run.id) });
});

// ── Mutations (editor+) ──
router.use(requireCsrf);
router.use(requireRole('editor'));

router.post('/jobs/:key/run', async (req, res) => {
  try {
    const job = engine.getJob(req.params.key);
    if (!job) return res.status(404).json({ error: 'unknown_job' });
    if (!job.available) return res.status(400).json({ error: 'no_implementation', message: 'This workflow is marked manual — no automated agent is wired.' });
    const run = await engine.executeJob(req.params.key, {
      trigger: 'manual', triggeredBy: req.user.email,
      input: req.body && req.body.input ? req.body.input : {},
    });
    logAudit({ user: req.user, action: 'agent_run', resource_type: 'agent_job', resource_id: req.params.key, after: { run_id: run.id }, ip: req.ip });
    res.json({ run });
  } catch (e) {
    if (e.code === 'already_running') return res.status(409).json({ error: 'already_running' });
    res.status(500).json({ error: 'run_failed', message: e.message });
  }
});

router.post('/jobs/:key/pause', (req, res) => {
  const job = engine.getJob(req.params.key);
  if (!job) return res.status(404).json({ error: 'unknown_job' });
  engine.setEnabled(req.params.key, false);
  logAudit({ user: req.user, action: 'agent_pause', resource_type: 'agent_job', resource_id: req.params.key, ip: req.ip });
  res.json({ ok: true });
});
router.post('/jobs/:key/resume', (req, res) => {
  const job = engine.getJob(req.params.key);
  if (!job) return res.status(404).json({ error: 'unknown_job' });
  engine.setEnabled(req.params.key, true);
  logAudit({ user: req.user, action: 'agent_resume', resource_type: 'agent_job', resource_id: req.params.key, ip: req.ip });
  res.json({ ok: true });
});

// ── Approval queue ──
router.get('/pending', (req, res) => {
  const status = req.query.status || 'pending';
  const rows = db.prepare(`SELECT * FROM pending_changes WHERE status=? ORDER BY created_at DESC LIMIT 200`).all(status);
  res.json({ rows, count: rows.length });
});

router.post('/pending/:id/approve', (req, res) => {
  const pc = db.prepare('SELECT * FROM pending_changes WHERE id=?').get(req.params.id);
  if (!pc) return res.status(404).json({ error: 'not_found' });
  if (pc.status !== 'pending') return res.status(400).json({ error: 'already_'+pc.status });
  const resource = getResource(pc.resource_type);
  if (!resource) return res.status(400).json({ error: 'unknown_resource_type' });

  let applied;
  let payload;
  try { payload = JSON.parse(pc.payload_json || '{}'); }
  catch { return res.status(400).json({ error: 'bad_payload' }); }

  try {
    db.transaction(() => {
      if (pc.action === 'create') {
        const { payload: clean, errors } = buildPayload(resource, payload, { isCreate: true });
        if (errors.length) throw new Error('validation: ' + errors.join('; '));
        if (!clean[resource.pk]) clean[resource.pk] = uuid();
        const cols = Object.keys(clean);
        db.prepare(`INSERT INTO ${resource.table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`)
          .run(...cols.map(c => clean[c]));
        applied = db.prepare(`SELECT * FROM ${resource.table} WHERE ${resource.pk}=?`).get(clean[resource.pk]);
      } else if (pc.action === 'update') {
        if (!pc.resource_id) throw new Error('missing_resource_id');
        const before = db.prepare(`SELECT * FROM ${resource.table} WHERE ${resource.pk}=?`).get(pc.resource_id);
        if (!before) throw new Error('target_not_found');
        const { payload: clean, errors } = buildPayload(resource, payload, { isCreate: false });
        if (errors.length) throw new Error('validation: ' + errors.join('; '));
        delete clean[resource.pk];
        const fields = Object.keys(clean);
        if (!fields.length) throw new Error('no_fields');
        const updatedAt = resource.columns.find(c => c.name === 'updated_at') ? ', updated_at=CURRENT_TIMESTAMP' : '';
        db.prepare(`UPDATE ${resource.table} SET ${fields.map(f=>`${f}=?`).join(',')}${updatedAt} WHERE ${resource.pk}=?`)
          .run(...fields.map(f => clean[f]), pc.resource_id);
        applied = db.prepare(`SELECT * FROM ${resource.table} WHERE ${resource.pk}=?`).get(pc.resource_id);
      } else {
        throw new Error('unsupported_action');
      }
      db.prepare(`UPDATE pending_changes SET status='approved', reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP, reviewer_note=? WHERE id=?`)
        .run(req.user.email, req.body?.note || null, pc.id);
      logAudit({
        user: req.user, action: 'approve_pending', resource_type: pc.resource_type,
        resource_id: applied ? applied[resource.pk] : null, after: applied, note: req.body?.note, ip: req.ip,
      });
    })();
  } catch (e) {
    db.prepare(`UPDATE pending_changes SET status='error', apply_error=?, reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(String(e.message).slice(0, 1000), req.user.email, pc.id);
    return res.status(400).json({ error: 'apply_failed', message: e.message });
  }
  res.json({ ok: true, applied });
});

router.post('/pending/:id/reject', (req, res) => {
  const pc = db.prepare('SELECT * FROM pending_changes WHERE id=?').get(req.params.id);
  if (!pc) return res.status(404).json({ error: 'not_found' });
  if (pc.status !== 'pending') return res.status(400).json({ error: 'already_'+pc.status });
  db.prepare(`UPDATE pending_changes SET status='rejected', reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP, reviewer_note=? WHERE id=?`)
    .run(req.user.email, req.body?.note || null, pc.id);
  logAudit({ user: req.user, action: 'reject_pending', resource_type: pc.resource_type, resource_id: pc.resource_id, note: req.body?.note, ip: req.ip });
  res.json({ ok: true });
});

// ── Notifications ──
router.get('/notifications', (req, res) => {
  const unreadOnly = String(req.query.unread || '') === '1';
  const sql = `SELECT * FROM agent_notifications ${unreadOnly ? 'WHERE read_at IS NULL' : ''} ORDER BY created_at DESC LIMIT 100`;
  res.json({ rows: db.prepare(sql).all() });
});
router.post('/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE agent_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND read_at IS NULL').run(req.params.id);
  res.json({ ok: true });
});
router.post('/notifications/read-all', (req, res) => {
  db.prepare('UPDATE agent_notifications SET read_at=CURRENT_TIMESTAMP WHERE read_at IS NULL').run();
  res.json({ ok: true });
});

// ── Eval harness ──
//   Cases live in `agent_eval_cases`. Each case stores an `input_json` and
//   `assertions` JSON: { contains?: string[], notContains?: string[], output?: {schema} }.
//   Running an eval re-executes the agent against every case for that key, scores
//   the result, and stores it in agent_eval_results.
router.get('/agents/:key/eval', (req, res) => {
  const key = req.params.key;
  const cases = db.prepare('SELECT * FROM agent_eval_cases WHERE agent_key=? ORDER BY created_at').all(key);
  const results = db.prepare(`SELECT * FROM agent_eval_results WHERE agent_key=? ORDER BY created_at DESC LIMIT 200`).all(key);
  // Aggregate pass-rate per case.
  const byCase = {};
  for (const r of results) {
    if (!byCase[r.case_id]) byCase[r.case_id] = { runs: 0, passed: 0 };
    byCase[r.case_id].runs++; if (r.passed) byCase[r.case_id].passed++;
  }
  res.json({ cases, results: results.slice(0, 50), aggregate: byCase });
});

router.post('/agents/:key/eval/cases', (req, res) => {
  const key = req.params.key;
  if (!engine.getRegistered(key)) return res.status(404).json({ error: 'unknown_agent' });
  const { label, input, assertions } = req.body || {};
  if (!input || typeof input !== 'object') return res.status(400).json({ error: 'input_required' });
  const id = uuid();
  db.prepare(`INSERT INTO agent_eval_cases (id,agent_key,label,input_json,assertions) VALUES (?,?,?,?,?)`)
    .run(id, key, label || null, JSON.stringify(input), assertions ? JSON.stringify(assertions) : null);
  logAudit({ user: req.user, action: 'eval_case_create', resource_type: 'agent_eval_cases', resource_id: id, after: { agent_key: key, label }, ip: req.ip });
  res.json({ id });
});

router.delete('/agents/:key/eval/cases/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM agent_eval_cases WHERE id=? AND agent_key=?').get(req.params.id, req.params.key);
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.prepare('DELETE FROM agent_eval_cases WHERE id=?').run(req.params.id);
  logAudit({ user: req.user, action: 'eval_case_delete', resource_type: 'agent_eval_cases', resource_id: req.params.id, before: row, ip: req.ip });
  res.json({ ok: true });
});

router.post('/agents/:key/eval/run', async (req, res) => {
  const key = req.params.key;
  const reg = engine.getRegistered(key);
  if (!reg) return res.status(404).json({ error: 'unknown_agent' });
  const cases = db.prepare('SELECT * FROM agent_eval_cases WHERE agent_key=?').all(key);
  if (!cases.length) return res.json({ runs: 0, passed: 0, results: [] });

  const out = [];
  let passed = 0;
  for (const c of cases) {
    let input = {}; try { input = JSON.parse(c.input_json || '{}'); } catch {}
    let assertions = {}; try { assertions = JSON.parse(c.assertions || '{}'); } catch {}
    const failures = [];
    let runRow = null;
    let outputBody = null;
    try {
      runRow = await engine.executeJob(key, { trigger: 'eval', triggeredBy: req.user.email, input, retries: 1 });
      try { outputBody = JSON.parse(runRow.output_json || 'null'); } catch { outputBody = null; }
      if (runRow.status !== 'success') failures.push(`run_status=${runRow.status}: ${runRow.error || ''}`);
      // schema assertion
      if (assertions.output && outputBody) {
        const errs = validate(outputBody, assertions.output, 'output');
        errs.forEach(e => failures.push('schema:' + e));
      }
      // substring assertions on serialized output
      const blob = JSON.stringify(outputBody || {});
      (assertions.contains || []).forEach(s => { if (!blob.includes(s)) failures.push(`missing:"${s}"`); });
      (assertions.notContains || []).forEach(s => { if (blob.includes(s)) failures.push(`forbidden:"${s}"`); });
    } catch (e) {
      failures.push('exec_error: ' + e.message);
    }
    const ok = failures.length === 0;
    if (ok) passed++;
    const id = uuid();
    db.prepare(`INSERT INTO agent_eval_results (id,case_id,agent_key,run_id,passed,score,failures,output_json)
                VALUES (?,?,?,?,?,?,?,?)`).run(
      id, c.id, key, runRow ? runRow.id : null,
      ok ? 1 : 0, ok ? 1 : 0,
      failures.length ? JSON.stringify(failures) : null,
      outputBody ? JSON.stringify(outputBody).slice(0, 50000) : null
    );
    out.push({ case_id: c.id, label: c.label, passed: ok, failures, run_id: runRow ? runRow.id : null });
  }
  logAudit({ user: req.user, action: 'eval_run', resource_type: 'agent', resource_id: key, after: { runs: cases.length, passed }, ip: req.ip });
  res.json({ runs: cases.length, passed, pass_rate: cases.length ? passed / cases.length : 0, results: out });
});

// ── Aggregated current-values list across all players, with trend history
//    used by the sparkline in the admin player-stats dashboard.
router.get('/sync/player-stats/current', (req, res) => {
  const rows = db.prepare(`
    SELECT e.id, e.name, e.role_key AS role_label, e.active,
           c.season, c.appearances, c.goals, c.assists, c.yellow_cards, c.red_cards,
           c.rating, c.market_value_eur, c.captured_at, c.provider, c.external_id
    FROM dashboard_entities e
    LEFT JOIN player_stats_current c ON c.entity_id = e.id
    WHERE e.type='player' AND COALESCE(e.archived,0)=0
    ORDER BY COALESCE(c.goals,-1) DESC, e.name ASC
  `).all();
  // Last 12 captures per player for the sparkline (goals series).
  const hist = db.prepare(`
    SELECT entity_id, captured_at, goals, assists, market_value_eur, rating
    FROM player_stats_snapshots
    WHERE entity_id IN (SELECT id FROM dashboard_entities WHERE type='player')
    ORDER BY captured_at ASC
  `).all();
  const history = {};
  for (const h of hist) {
    (history[h.entity_id] = history[h.entity_id] || []).push(h);
  }
  // Trim each to last 12.
  for (const id of Object.keys(history)) history[id] = history[id].slice(-12);
  res.json({ rows, history });
});

// ── External-provider search for the manual mapping widget.
//    GET /api/admin/sync/player/:id/search?provider=football_data&q=Adopo
router.get('/sync/player/:id/search', async (req, res) => {
  const id = req.params.id;
  const ent = db.prepare('SELECT id, type, name FROM dashboard_entities WHERE id=?').get(id);
  if (!ent) return res.status(404).json({ error: 'unknown_entity' });
  if (ent.type !== 'player') return res.status(400).json({ error: 'not_player' });
  const af = require('../../lib/providers/api-football');
  const fd = require('../../lib/providers/football-data');
  // Default to whichever provider is configured; api_football wins when both are.
  const requested = req.query.provider;
  const provider = requested || (af.isConfigured() ? af.PROVIDER : fd.PROVIDER);
  const q = String(req.query.q || ent.name || '').trim();
  const client = provider === af.PROVIDER ? af : provider === fd.PROVIDER ? fd : null;
  if (!client) return res.status(400).json({ error: 'unsupported_provider' });
  if (!client.isConfigured()) {
    const envName = provider === af.PROVIDER ? 'API_FOOTBALL_KEY' : 'FOOTBALL_DATA_API_KEY';
    return res.status(400).json({ error: 'provider_not_configured', message: `Set ${envName} to enable ${provider} search.` });
  }
  try {
    const hits = await client.searchPlayer(q);
    res.json({ provider, query: q, hits });
  } catch (e) {
    res.status(500).json({ error: 'search_failed', message: e.message });
  }
});

// ── Manual mapping confirm/override.
//    POST /api/admin/sync/player/:id/map  { provider, external_id, external_url?, verified? }
router.post('/sync/player/:id/map', requireRole('editor'), (req, res) => {
  const id = req.params.id;
  const ent = db.prepare('SELECT id, type FROM dashboard_entities WHERE id=?').get(id);
  if (!ent) return res.status(404).json({ error: 'unknown_entity' });
  if (ent.type !== 'player') return res.status(400).json({ error: 'not_player' });
  const { provider, external_id, external_url, verified } = req.body || {};
  if (!provider || !external_id) return res.status(400).json({ error: 'bad_input' });
  const before = db.prepare(`SELECT * FROM entity_external_refs WHERE entity_id=? AND provider=?`).get(id, provider);
  db.prepare(`INSERT INTO entity_external_refs (id, entity_id, provider, external_id, external_url, verified, last_verified_at, updated_at)
              VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
              ON CONFLICT(entity_id, provider) DO UPDATE SET
                external_id=excluded.external_id, external_url=excluded.external_url,
                verified=excluded.verified, last_verified_at=excluded.last_verified_at,
                updated_at=CURRENT_TIMESTAMP`).run(
    before ? before.id : uuid(), id, provider, String(external_id),
    external_url || null, verified ? 1 : 0,
    verified ? new Date().toISOString() : null,
  );
  const after = db.prepare(`SELECT * FROM entity_external_refs WHERE entity_id=? AND provider=?`).get(id, provider);
  logAudit({ user: req.user, action: before ? 'update' : 'create',
             resource_type: 'entity_external_refs', resource_id: after.id, before, after, ip: req.ip });
  res.json({ ok: true, ref: after });
});

// ── Read current state for the per-entity Stats panel (Task #10).
router.get('/sync/player/:id/state', (req, res) => {
  const id = req.params.id;
  const ent = db.prepare('SELECT id, type FROM dashboard_entities WHERE id=?').get(id);
  if (!ent) return res.status(404).json({ error: 'unknown_entity' });
  if (ent.type !== 'player') return res.status(400).json({ error: 'not_player' });
  const refs = db.prepare(`SELECT * FROM entity_external_refs WHERE entity_id=? AND COALESCE(archived,0)=0 ORDER BY provider`).all(id);
  const stats = db.prepare(`SELECT * FROM player_stats_snapshots WHERE entity_id=? ORDER BY captured_at DESC LIMIT 10`).all(id);
  const social = db.prepare(`SELECT * FROM player_social_snapshots WHERE entity_id=? ORDER BY captured_at DESC LIMIT 20`).all(id);
  res.json({ refs, stats, social });
});

// ── Per-entity sync trigger (Task #10).
//   POST /api/admin/sync/player/:id { kind?: 'stats'|'social'|'both' }
router.post('/sync/player/:id', async (req, res) => {
  const id = req.params.id;
  const row = db.prepare('SELECT id, type FROM dashboard_entities WHERE id=?').get(id);
  if (!row) return res.status(404).json({ error: 'unknown_entity' });
  if (row.type !== 'player') return res.status(400).json({ error: 'not_player' });
  const kind = (req.body && req.body.kind) || 'both';
  const out = {};
  try {
    if (kind === 'stats' || kind === 'both') {
      out.stats = await engine.executeJob('player_stats_sync', {
        trigger: 'manual', triggeredBy: req.user.email, input: { entity_ids: [id] },
      });
    }
    if (kind === 'social' || kind === 'both') {
      out.social = await engine.executeJob('player_social_sync', {
        trigger: 'manual', triggeredBy: req.user.email, input: { entity_ids: [id] },
      });
    }
    logAudit({ user: req.user, action: 'agent_run', resource_type: 'dashboard_entities',
               resource_id: id, after: { kind, stats_run: out.stats?.id, social_run: out.social?.id }, ip: req.ip });
    res.json({ ok: true, runs: out });
  } catch (e) {
    res.status(500).json({ error: 'sync_failed', message: e.message });
  }
});

// ── Performance ingest webhook (CSV-as-JSON / external poster) ──
//   POST /api/admin/ingest/performance  { entries: [ { id, views, likes, ... } ] }
router.post('/ingest/performance', async (req, res) => {
  try {
    const run = await engine.executeJob('performance_ingest', {
      trigger: 'webhook', triggeredBy: req.user.email,
      input: { entries: Array.isArray(req.body?.entries) ? req.body.entries : [] },
    });
    res.json({ run });
  } catch (e) {
    res.status(500).json({ error: 'ingest_failed', message: e.message });
  }
});

module.exports = router;
