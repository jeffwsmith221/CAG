// routes/admin/audit.js — browse the audit log.
const express = require('express');
const router  = express.Router();
const db = require('../../db/database');
const { requireAuth } = require('../../lib/auth');

router.use(requireAuth);

router.get('/', (req, res) => {
  const { user_id, user_email, resource_type, resource_id, action, from, to, limit } = req.query;
  const cond = [];
  const params = [];
  if (user_id)       { cond.push('user_id=?');       params.push(user_id); }
  if (user_email)    { cond.push('LOWER(user_email) LIKE ?'); params.push('%' + String(user_email).toLowerCase() + '%'); }
  if (resource_type) { cond.push('resource_type=?'); params.push(resource_type); }
  if (resource_id)   { cond.push('resource_id=?');   params.push(resource_id); }
  if (action)        { cond.push('action=?');        params.push(action); }
  if (from)          { cond.push('created_at >= ?'); params.push(from); }
  if (to)            { cond.push('created_at <= ?'); params.push(to); }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
  const max = Math.min(parseInt(limit, 10) || 200, 1000);
  const rows = db.prepare(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT ${max}`).all(...params);
  res.json({ rows, count: rows.length });
});

router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM audit_log WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json(row);
});

module.exports = router;
