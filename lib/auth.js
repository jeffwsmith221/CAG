// lib/auth.js — session-based auth, RBAC, CSRF, rate limiting.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db     = require('../db/database');

const SESSION_COOKIE = 'cc_admin_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const ROLES = ['admin', 'editor', 'viewer'];

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

function createSession(user, req) {
  const id    = randomToken(32);
  const csrf  = randomToken(24);
  const exp   = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const ip    = req.ip || req.headers['x-forwarded-for'] || '';
  const ua    = (req.headers['user-agent'] || '').slice(0, 255);
  db.prepare(`INSERT INTO sessions (id,user_id,csrf_token,expires_at,ip,user_agent) VALUES (?,?,?,?,?,?)`)
    .run(id, user.id, csrf, exp, ip, ua);
  return { id, csrf, expires_at: exp };
}

function destroySession(sid) {
  if (!sid) return;
  db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
}

function purgeExpiredSessions() {
  db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
}

function getSessionFromReq(req) {
  const sid = req.cookies && req.cookies[SESSION_COOKIE];
  if (!sid) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE id=?').get(sid);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(sid);
    return null;
  }
  const user = db.prepare('SELECT id,email,name,role,active FROM users WHERE id=?').get(row.user_id);
  if (!user || !user.active) return null;
  return { sid, csrf: row.csrf_token, user };
}

function setSessionCookie(res, sid) {
  const parts = [
    `${SESSION_COOKIE}=${sid}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

// ── Middleware: requires authenticated user
function requireAuth(req, res, next) {
  const s = getSessionFromReq(req);
  if (!s) return res.status(401).json({ error: 'unauthorized' });
  req.session = s;
  req.user    = s.user;
  next();
}

// ── Middleware: CSRF check for state-changing requests
function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = req.headers['x-csrf-token'];
  if (!sent || !req.session || sent !== req.session.csrf) {
    return res.status(403).json({ error: 'csrf_invalid' });
  }
  next();
}

// ── RBAC: role hierarchy: admin > editor > viewer
const ROLE_RANK = { admin: 3, editor: 2, viewer: 1 };
function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    if ((ROLE_RANK[req.user.role] || 0) < (ROLE_RANK[minRole] || 99)) {
      return res.status(403).json({ error: 'forbidden', required: minRole });
    }
    next();
  };
}

// ── Login rate limiting: max 10 failures per IP per 15 minutes
function checkLoginRateLimit(ip) {
  const row = db.prepare(`
    SELECT COUNT(*) AS n FROM login_attempts
    WHERE ip=? AND success=0 AND created_at > datetime('now','-15 minutes')
  `).get(ip);
  return row.n < 10;
}
function recordLoginAttempt(ip, email, success) {
  db.prepare('INSERT INTO login_attempts (ip,email,success) VALUES (?,?,?)')
    .run(ip, email, success ? 1 : 0);
  // light cleanup
  if (Math.random() < 0.05) {
    db.prepare("DELETE FROM login_attempts WHERE created_at < datetime('now','-24 hours')").run();
  }
}

async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}
async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

module.exports = {
  SESSION_COOKIE, ROLES,
  createSession, destroySession, purgeExpiredSessions, getSessionFromReq,
  setSessionCookie, clearSessionCookie,
  requireAuth, requireCsrf, requireRole,
  checkLoginRateLimit, recordLoginAttempt,
  verifyPassword, hashPassword,
};
