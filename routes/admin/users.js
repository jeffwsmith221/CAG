// routes/admin/users.js — user management (admin-only).
const express = require('express');
const router  = express.Router();
const { v4: uuid } = require('uuid');
const db = require('../../db/database');
const { requireAuth, requireCsrf, requireRole, hashPassword, ROLES } = require('../../lib/auth');
const { logAudit } = require('../../lib/audit');

router.use(requireAuth, requireRole('admin'));

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT id,email,name,role,active,created_at,last_login_at FROM users ORDER BY created_at DESC').all();
  res.json({ users: rows, roles: ROLES });
});

router.use(requireCsrf);

router.post('/', async (req, res) => {
  const { email, name, role, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email_and_password_required' });
  if (password.length < 8) return res.status(400).json({ error: 'password_too_short' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'invalid_role' });
  const existing = db.prepare('SELECT id FROM users WHERE email=?').get(String(email).toLowerCase());
  if (existing) return res.status(409).json({ error: 'email_taken' });
  const id = uuid();
  const hash = await hashPassword(password);
  let after;
  try {
    db.transaction(() => {
      db.prepare('INSERT INTO users (id,email,name,role,password_hash,active) VALUES (?,?,?,?,?,1)')
        .run(id, String(email).toLowerCase(), name || null, role, hash);
      after = db.prepare('SELECT id,email,name,role,active FROM users WHERE id=?').get(id);
      logAudit({ user: req.user, action: 'create_user', resource_type: 'user', resource_id: id, after, ip: req.ip });
    })();
  } catch (e) { return res.status(500).json({ error: 'db_error', message: e.message }); }
  res.status(201).json(after);
});

router.patch('/:id', async (req, res) => {
  const before = db.prepare('SELECT id,email,name,role,active FROM users WHERE id=?').get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });
  const { name, role, active } = req.body || {};
  const updates = [];
  const params  = [];
  if (name !== undefined)   { updates.push('name=?');   params.push(name); }
  if (role !== undefined)   {
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'invalid_role' });
    if (before.id === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'cannot_demote_self' });
    }
    updates.push('role=?'); params.push(role);
  }
  if (active !== undefined) {
    if (before.id === req.user.id && !active) return res.status(400).json({ error: 'cannot_deactivate_self' });
    updates.push('active=?'); params.push(active ? 1 : 0);
  }
  if (!updates.length) return res.status(400).json({ error: 'no_fields' });
  let after;
  try {
    db.transaction(() => {
      db.prepare(`UPDATE users SET ${updates.join(',')}, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(...params, req.params.id);
      after = db.prepare('SELECT id,email,name,role,active FROM users WHERE id=?').get(req.params.id);
      if (active === false || active === 0) {
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id);
      }
      logAudit({ user: req.user, action: 'update_user', resource_type: 'user', resource_id: req.params.id, before, after, ip: req.ip });
    })();
  } catch (e) { return res.status(500).json({ error: 'db_error', message: e.message }); }
  res.json(after);
});

router.post('/:id/reset-password', async (req, res) => {
  const before = db.prepare('SELECT id,email FROM users WHERE id=?').get(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });
  const { new_password } = req.body || {};
  if (!new_password || new_password.length < 8) return res.status(400).json({ error: 'password_too_short' });
  const hash = await hashPassword(new_password);
  try {
    db.transaction(() => {
      db.prepare('UPDATE users SET password_hash=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(hash, req.params.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id);
      logAudit({ user: req.user, action: 'reset_password', resource_type: 'user', resource_id: req.params.id, ip: req.ip });
    })();
  } catch (e) { return res.status(500).json({ error: 'db_error', message: e.message }); }
  res.json({ ok: true });
});

module.exports = router;
