// routes/admin/crud.js — generic CRUD for every editable resource.
const express = require('express');
const router  = express.Router();
const { v4: uuid } = require('uuid');
const db = require('../../db/database');
const { getResource, listResources, canAccessResource, canWriteResource, buildPayload } = require('../../lib/resources');
const { requireAuth, requireCsrf } = require('../../lib/auth');
const { logAudit } = require('../../lib/audit');

// Cache of actual DB columns per table — used so soft-delete works for every
// table that has an `archived` column, even if the resource registry omits it.
const _tableColsCache = {};
function tableHasColumn(table, col) {
  if (!_tableColsCache[table]) {
    try { _tableColsCache[table] = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name); }
    catch { _tableColsCache[table] = []; }
  }
  return _tableColsCache[table].includes(col);
}

router.use(requireAuth);

// ── Resource catalog (sidebar) ──
router.get('/resources', (req, res) => {
  const role = req.user.role;
  res.json({
    resources: listResources().filter(r => canAccessResource(role, r.key)),
    role,
  });
});

// ── Resource schema (form metadata) ──
router.get('/resources/:key/schema', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!canAccessResource(req.user.role, req.params.key)) return res.status(403).json({ error: 'forbidden' });
  const canArchive = tableHasColumn(r.table, 'archived') ||
    !!r.columns.find(c => c.name === 'status' && c.options && c.options.includes('archived'));
  res.json({
    key: req.params.key, label: r.label, group: r.group, pk: r.pk, displayCol: r.displayCol,
    columns: r.columns, csv: !!r.csv,
    canWrite: canWriteResource(req.user.role, req.params.key),
    canArchive,
  });
});

// ── List rows ──
router.get('/resources/:key', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!canAccessResource(req.user.role, req.params.key)) return res.status(403).json({ error: 'forbidden' });

  const { q, includeArchived } = req.query;
  const params = [];
  let sql = `SELECT * FROM ${r.table} WHERE 1=1`;
  if (q && r.searchCols && r.searchCols.length) {
    sql += ' AND (' + r.searchCols.map(c => `LOWER(COALESCE(${c},'')) LIKE ?`).join(' OR ') + ')';
    const like = `%${String(q).toLowerCase()}%`;
    r.searchCols.forEach(() => params.push(like));
  }
  // hide archived rows by default (uniform soft-delete via archived column)
  if (tableHasColumn(r.table, 'archived') && !includeArchived) sql += ' AND COALESCE(archived,0)=0';
  // also respect status='archived' for tables that use it
  const statusCol = r.columns.find(c => c.name === 'status' && c.options && c.options.includes('archived'));
  if (statusCol && !includeArchived) sql += ` AND COALESCE(status,'') != 'archived'`;

  sql += ` ORDER BY ${r.columns.find(c => c.name === 'sort_order') ? 'sort_order ASC, ' : ''}${r.pk} ASC LIMIT 1000`;
  const rows = db.prepare(sql).all(...params);
  res.json({ rows, count: rows.length });
});

// ── Get one row ──
router.get('/resources/:key/:id', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!canAccessResource(req.user.role, req.params.key)) return res.status(403).json({ error: 'forbidden' });
  const row = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json(row);
});

// All writes require CSRF + write role
router.use(requireCsrf);

function ensureWrite(req, res) {
  if (!canWriteResource(req.user.role, req.params.key)) {
    res.status(403).json({ error: 'forbidden' });
    return false;
  }
  return true;
}

// ── Create ──
router.post('/resources/:key', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!ensureWrite(req, res)) return;

  const { payload, errors } = buildPayload(r, req.body || {}, { isCreate: true });
  if (errors.length) return res.status(400).json({ error: 'validation', details: errors });

  // Auto-assign primary key when the client didn't send one.
  // - Columns declared as type 'id' get a UUID.
  // - Tables with a semantic text/key PK (e.g. dashboard_entities.id,
  //   dashboard_platforms.code, kpi_targets.key, sensitivity_params.key)
  //   get a slug built from the displayCol value, with a uuid suffix on
  //   collision. Falls back to a uuid when no display value is present.
  // We retry on UNIQUE-constraint failures to handle TOCTOU races between
  // the existence check and INSERT.
  const pkCol = r.columns.find(c => c.name === r.pk);
  const clientSuppliedPk = !!payload[r.pk];
  function generatePk(attempt) {
    if (pkCol && pkCol.type === 'id') return uuid();
    const seed = r.displayCol && payload[r.displayCol] ? String(payload[r.displayCol]) : '';
    const slug = seed.toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    const base = slug || uuid().replace(/-/g, '').slice(0, 12);
    if (attempt === 0 && slug) {
      const exists = !!db.prepare(`SELECT 1 FROM ${r.table} WHERE ${r.pk}=?`).get(base);
      if (!exists) return base;
    }
    return `${base}_${uuid().replace(/-/g, '').slice(0, 10)}`;
  }

  const MAX_ATTEMPTS = 5;
  let after, lastError;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (!clientSuppliedPk) payload[r.pk] = generatePk(attempt);
    const cols = Object.keys(payload);
    const placeholders = cols.map(() => '?').join(',');
    try {
      const tx = db.transaction(() => {
        db.prepare(`INSERT INTO ${r.table} (${cols.join(',')}) VALUES (${placeholders})`)
          .run(...cols.map(c => payload[c]));
        after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(payload[r.pk]);
        logAudit({
          user: req.user, action: 'create', resource_type: req.params.key, resource_id: payload[r.pk],
          after, note: req.body._note, ip: req.ip,
        });
      });
      tx();
      return res.status(201).json(after);
    } catch (e) {
      lastError = e;
      const isUniqueViolation = /UNIQUE constraint failed/i.test(e.message);
      // If the client supplied the PK, treat a collision as a 409 immediately.
      if (isUniqueViolation && clientSuppliedPk) {
        return res.status(409).json({ error: 'duplicate_pk', message: `${r.pk} already exists` });
      }
      // Otherwise, retry with a fresh PK on unique-violations; bail on other errors.
      if (!isUniqueViolation) break;
    }
  }
  res.status(500).json({ error: 'db_error', message: lastError ? lastError.message : 'unknown' });
});

// ── Update ──
router.patch('/resources/:key/:id', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!ensureWrite(req, res)) return;

  const before = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });

  const { payload, errors } = buildPayload(r, req.body || {}, { isCreate: false });
  if (errors.length) return res.status(400).json({ error: 'validation', details: errors });
  delete payload[r.pk]; // never update PK
  if (!Object.keys(payload).length) return res.status(400).json({ error: 'no_fields' });

  const fields = Object.keys(payload);
  const sql = `UPDATE ${r.table} SET ${fields.map(f => `${f}=?`).join(',')}${
    r.columns.find(c => c.name === 'updated_at') ? ', updated_at=CURRENT_TIMESTAMP' : ''
  } WHERE ${r.pk}=?`;
  let after;
  try {
    const tx = db.transaction(() => {
      db.prepare(sql).run(...fields.map(f => payload[f]), req.params.id);
      after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
      logAudit({
        user: req.user, action: 'update', resource_type: req.params.key, resource_id: req.params.id,
        before, after, note: req.body._note, ip: req.ip,
      });
    });
    tx();
    res.json(after);
  } catch (e) {
    res.status(500).json({ error: 'db_error', message: e.message });
  }
});

// ── Archive (soft-delete) ──
router.post('/resources/:key/:id/archive', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!ensureWrite(req, res)) return;
  const before = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });

  const dbHasArchived = tableHasColumn(r.table, 'archived');
  const statusCol     = r.columns.find(c => c.name === 'status' && c.options && c.options.includes('archived'));
  const updatedAt     = tableHasColumn(r.table, 'updated_at') ? ', updated_at=CURRENT_TIMESTAMP' : '';
  let after;
  try {
    const tx = db.transaction(() => {
      if (dbHasArchived) {
        db.prepare(`UPDATE ${r.table} SET archived=1${updatedAt} WHERE ${r.pk}=?`).run(req.params.id);
      } else if (statusCol) {
        db.prepare(`UPDATE ${r.table} SET status='archived'${updatedAt} WHERE ${r.pk}=?`).run(req.params.id);
      } else {
        throw new Error('cannot_archive');
      }
      after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
      logAudit({ user: req.user, action: 'archive', resource_type: req.params.key, resource_id: req.params.id, before, after, note: req.body && req.body._note, ip: req.ip });
    });
    tx();
  } catch (e) {
    if (e.message === 'cannot_archive') return res.status(400).json({ error: 'cannot_archive', message: 'Resource does not support archiving.' });
    return res.status(500).json({ error: 'db_error', message: e.message });
  }
  res.json({ ok: true, row: after });
});

// ── Restore ──
// For status-based archiving we look up the most recent audit entry where the
// record's status was non-archived and restore that exact prior value. If no
// such history exists, fall back to the first non-'archived' enum option.
router.post('/resources/:key/:id/restore', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (!ensureWrite(req, res)) return;
  const before = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });

  const dbHasArchived = tableHasColumn(r.table, 'archived');
  const statusCol     = r.columns.find(c => c.name === 'status' && c.options && c.options.includes('archived'));
  const updatedAt     = tableHasColumn(r.table, 'updated_at') ? ', updated_at=CURRENT_TIMESTAMP' : '';

  // Pre-compute prior status outside the transaction (read-only work)
  let priorStatus = null;
  if (!dbHasArchived && statusCol) {
    const history = db.prepare(`
      SELECT before_json FROM audit_log
      WHERE resource_type=? AND resource_id=? AND before_json IS NOT NULL
      ORDER BY created_at DESC
    `).all(req.params.key, req.params.id);
    for (const h of history) {
      try {
        const snap = JSON.parse(h.before_json);
        if (snap && snap.status && snap.status !== 'archived') { priorStatus = snap.status; break; }
      } catch {}
    }
    if (!priorStatus) priorStatus = statusCol.options.find(o => o !== 'archived') || null;
    if (!priorStatus) return res.status(400).json({ error: 'cannot_restore', message: 'No prior non-archived status available.' });
  } else if (!dbHasArchived && !statusCol) {
    return res.status(400).json({ error: 'cannot_restore' });
  }

  let after;
  try {
    const tx = db.transaction(() => {
      if (dbHasArchived) {
        db.prepare(`UPDATE ${r.table} SET archived=0${updatedAt} WHERE ${r.pk}=?`).run(req.params.id);
      } else {
        db.prepare(`UPDATE ${r.table} SET status=?${updatedAt} WHERE ${r.pk}=?`).run(priorStatus, req.params.id);
      }
      after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
      logAudit({ user: req.user, action: 'restore', resource_type: req.params.key, resource_id: req.params.id, before, after, note: req.body && req.body._note, ip: req.ip });
    });
    tx();
  } catch (e) {
    return res.status(500).json({ error: 'db_error', message: e.message });
  }
  res.json({ ok: true, row: after });
});

// ── Hard delete (admin only) ──
router.delete('/resources/:key/:id', (req, res) => {
  const r = getResource(req.params.key);
  if (!r) return res.status(404).json({ error: 'unknown_resource' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden_admin_only' });
  const before = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });
  try {
    db.transaction(() => {
      db.prepare(`DELETE FROM ${r.table} WHERE ${r.pk}=?`).run(req.params.id);
      logAudit({ user: req.user, action: 'delete', resource_type: req.params.key, resource_id: req.params.id, before, note: req.body && req.body._note, ip: req.ip });
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'db_error', message: e.message });
  }
});

module.exports = router;
