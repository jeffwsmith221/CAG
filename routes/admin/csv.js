// routes/admin/csv.js — CSV import/export for high-volume tables.
const express = require('express');
const router  = express.Router();
const { v4: uuid } = require('uuid');
const db = require('../../db/database');
const { getResource, canWriteResource, buildPayload } = require('../../lib/resources');
const { requireAuth, requireCsrf } = require('../../lib/auth');
const { logAudit } = require('../../lib/audit');

router.use(requireAuth);

const escapeCsv = v => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get('/:key/export', (req, res) => {
  const r = getResource(req.params.key);
  if (!r || !r.csv) return res.status(404).json({ error: 'csv_not_supported' });
  const rows = db.prepare(`SELECT * FROM ${r.table}`).all();
  const cols = r.columns.map(c => c.name);
  const lines = [cols.join(',')];
  for (const row of rows) lines.push(cols.map(c => escapeCsv(row[c])).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.key}-${Date.now()}.csv"`);
  res.send(lines.join('\n'));
});

// very small CSV parser (supports quoted fields, escaped quotes, commas, newlines)
function parseCsv(text) {
  const rows = [];
  let cur = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { cur.push(field); field = ''; }
      else if (ch === '\n') { cur.push(field); rows.push(cur); cur = []; field = ''; }
      else if (ch === '\r') { /* skip */ }
      else field += ch;
    }
  }
  if (field.length || cur.length) { cur.push(field); rows.push(cur); }
  return rows.filter(r => r.length > 1 || (r.length === 1 && r[0] !== ''));
}

router.post('/:key/import', requireCsrf, express.text({ type: '*/*', limit: '10mb' }), (req, res) => {
  const r = getResource(req.params.key);
  if (!r || !r.csv) return res.status(404).json({ error: 'csv_not_supported' });
  if (!canWriteResource(req.user.role, req.params.key)) return res.status(403).json({ error: 'forbidden' });
  const text = typeof req.body === 'string' ? req.body : '';
  if (!text.trim()) return res.status(400).json({ error: 'empty_body' });

  const rows = parseCsv(text);
  if (rows.length < 2) return res.status(400).json({ error: 'no_data_rows' });
  const header = rows[0].map(h => h.trim());
  const created = [], updated = [], failed = [];
  // We collect audit events inside the transaction and write them
  // afterwards so the audit_log stays consistent with committed state.
  const auditEvents = [];

  const tx = db.transaction(() => {
    for (let i = 1; i < rows.length; i++) {
      const obj = {};
      header.forEach((h, idx) => obj[h] = rows[i][idx]);
      const id = obj[r.pk];
      const { payload, errors } = buildPayload(r, obj, { isCreate: !id });
      if (errors.length) { failed.push({ row: i, errors }); continue; }
      try {
        if (id) {
          const before = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(id);
          if (before) {
            delete payload[r.pk];
            const fields = Object.keys(payload);
            if (fields.length) {
              db.prepare(`UPDATE ${r.table} SET ${fields.map(f => `${f}=?`).join(',')}${
                r.columns.find(c => c.name === 'updated_at') ? ', updated_at=CURRENT_TIMESTAMP' : ''
              } WHERE ${r.pk}=?`).run(...fields.map(f => payload[f]), id);
            }
            const after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(id);
            updated.push(id);
            auditEvents.push({ action: 'update', resource_id: id, before, after, note: `csv import row ${i}` });
          } else {
            payload[r.pk] = id;
            const cols = Object.keys(payload);
            db.prepare(`INSERT INTO ${r.table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`)
              .run(...cols.map(c => payload[c]));
            const after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(id);
            created.push(id);
            auditEvents.push({ action: 'create', resource_id: id, after, note: `csv import row ${i}` });
          }
        } else {
          payload[r.pk] = uuid();
          const cols = Object.keys(payload);
          db.prepare(`INSERT INTO ${r.table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`)
            .run(...cols.map(c => payload[c]));
          const after = db.prepare(`SELECT * FROM ${r.table} WHERE ${r.pk}=?`).get(payload[r.pk]);
          created.push(payload[r.pk]);
          auditEvents.push({ action: 'create', resource_id: payload[r.pk], after, note: `csv import row ${i}` });
        }
      } catch (e) {
        failed.push({ row: i, errors: [e.message] });
      }
    }
  });
  // Wrap row writes AND their audit events in a single transaction so both
  // succeed or roll back together (strict audit policy).
  const fullTx = db.transaction(() => {
    tx();
    for (const ev of auditEvents) {
      logAudit({
        user: req.user, action: ev.action, resource_type: req.params.key,
        resource_id: ev.resource_id, before: ev.before, after: ev.after,
        note: ev.note, ip: req.ip,
      });
    }
    logAudit({
      user: req.user, action: 'csv_import', resource_type: req.params.key,
      after: { created: created.length, updated: updated.length, failed: failed.length },
      note: `imported ${rows.length - 1} rows`, ip: req.ip,
    });
  });
  try { fullTx(); } catch (e) { return res.status(500).json({ error: 'tx_failed', message: e.message }); }

  res.json({ ok: true, created: created.length, updated: updated.length, failed });
});

module.exports = router;
