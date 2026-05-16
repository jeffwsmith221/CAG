// routes/admin/auth.js — login, logout, me.
const express = require('express');
const router  = express.Router();
const db      = require('../../db/database');
const {
  createSession, destroySession, getSessionFromReq,
  setSessionCookie, clearSessionCookie,
  checkLoginRateLimit, recordLoginAttempt,
  verifyPassword, requireAuth, requireCsrf,
} = require('../../lib/auth');
const { logAudit } = require('../../lib/audit');

router.post('/login', async (req, res) => {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    return res.status(429).json({ error: 'too_many_attempts', message: 'Too many failed attempts. Try again later.' });
  }
  const { email, password } = req.body || {};
  if (!email || !password) {
    recordLoginAttempt(ip, email || '', false);
    return res.status(400).json({ error: 'missing_credentials' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(String(email).toLowerCase());
  if (!user) {
    recordLoginAttempt(ip, email, false);
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    recordLoginAttempt(ip, email, false);
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  const sess = createSession(user, req);
  setSessionCookie(res, sess.id);
  try {
    db.transaction(() => {
      db.prepare('UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?').run(user.id);
      logAudit({ user, action: 'login', resource_type: 'session', resource_id: sess.id, ip });
    })();
  } catch (e) {
    return res.status(500).json({ error: 'db_error', message: e.message });
  }
  recordLoginAttempt(ip, email, true);
  res.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    csrf: sess.csrf,
  });
});

router.post('/logout', requireAuth, requireCsrf, (req, res) => {
  const s = getSessionFromReq(req);
  if (s) {
    destroySession(s.sid);
    logAudit({ user: s.user, action: 'logout', resource_type: 'session', resource_id: s.sid, ip: req.ip });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user, csrf: req.session.csrf });
});

router.post('/change-password', requireAuth, requireCsrf, async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) return res.status(400).json({ error: 'missing_fields' });
  if (new_password.length < 8) return res.status(400).json({ error: 'password_too_short', message: 'Must be 8+ characters.' });
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  const ok = await verifyPassword(current_password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'invalid_current_password' });
  const { hashPassword } = require('../../lib/auth');
  const hash = await hashPassword(new_password);
  try {
    db.transaction(() => {
      db.prepare('UPDATE users SET password_hash=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(hash, user.id);
      logAudit({ user: req.user, action: 'change_password', resource_type: 'user', resource_id: user.id, ip: req.ip });
    })();
  } catch (e) {
    return res.status(500).json({ error: 'db_error', message: e.message });
  }
  res.json({ ok: true });
});

module.exports = router;
