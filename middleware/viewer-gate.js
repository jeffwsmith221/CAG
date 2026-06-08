// Simple partner gate for the published public dashboard.
//
// Sits in front of `/` and the read-only `/api/*` routes. Partners log in
// once with one of the hardcoded credentials below; a signed cookie keeps
// them logged in for 30 days. `/admin/*` and `/ce/*` are NOT gated by this
// middleware — they have their own (stronger) auth flows.

const crypto = require('crypto');

// ── Hardcoded partner credentials ────────────────────────────
// Update this map when you need to add / rotate access.
const PARTNERS = {
  'matt@dais.co':     'cagliari2026',
  'prashant@dais.co': 'cagliari2026',
};

const COOKIE_NAME = 'cag_viewer';
const COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
// Sign the cookie with a stable server secret so it can't be forged. Falls
// back to a constant string in dev — fine for partner-share use.
const SIGNING_SECRET =
  process.env.VIEWER_COOKIE_SECRET ||
  process.env.SESSION_SECRET ||
  'cag-viewer-static-secret-2026';

// Paths that should bypass the gate entirely.
const ALLOWLIST = [
  '/viewer-login',          // the login page itself
  '/api/viewer-login',      // login POST endpoint
  '/api/viewer-logout',     // logout POST endpoint
  '/api/health',            // uptime probes
  '/admin',                 // CRM has its own auth
  '/api/admin',             // CRM API has its own auth
  '/ce',                    // content engine has its own auth
  '/_next',                 // Next.js static chunks (some proxied paths)
  '/assets',                // brand logos used by the login page
  '/favicon',
];

function sign(value) {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(value).digest('hex');
}

function makeToken(username) {
  const exp = Date.now() + COOKIE_MAX_AGE_MS;
  const payload = `${username}|${exp}`;
  return `${Buffer.from(payload).toString('base64url')}.${sign(payload)}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [b64, sig] = token.split('.');
  if (!b64 || !sig) return null;
  let payload;
  try { payload = Buffer.from(b64, 'base64url').toString('utf8'); }
  catch (_) { return null; }
  const expected = sign(payload);
  // timingSafeEqual requires equal-length buffers
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const [username, expStr] = payload.split('|');
  const exp = parseInt(expStr, 10);
  if (!username || !Number.isFinite(exp) || Date.now() > exp) return null;
  return { username };
}

function isAllowlisted(reqPath) {
  return ALLOWLIST.some(p => reqPath === p || reqPath.startsWith(p + '/'));
}

function loginPageHtml(error = '', redirect = '/') {
  const safeRedirect = String(redirect).startsWith('/') ? redirect : '/';
  const err = error
    ? `<div class="err">${error.replace(/</g, '&lt;')}</div>`
    : '';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cagliari Calcio — Partner Access</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
       min-height:100vh;display:flex;align-items:center;justify-content:center;
       color:#fff;padding:20px;position:relative;overflow:hidden;
       background:linear-gradient(135deg,#7a0f1f 0%,#9b1a2b 35%,#1e3a8a 100%);
       background-size:220% 220%;animation:bgShift 22s ease-in-out infinite}
  @keyframes bgShift{
    0%{background-position:0% 50%}
    50%{background-position:100% 50%}
    100%{background-position:0% 50%}
  }
  /* Two soft glowing orbs that drift behind the card — adds depth and motion
     without distracting from the form. Respects prefers-reduced-motion below. */
  body::before,body::after{content:"";position:absolute;border-radius:50%;
       filter:blur(80px);opacity:.45;pointer-events:none;z-index:0}
  body::before{width:420px;height:420px;background:#e6162d;top:-120px;left:-120px;
       animation:orb1 14s ease-in-out infinite}
  body::after{width:480px;height:480px;background:#2b54c4;bottom:-160px;right:-160px;
       animation:orb2 18s ease-in-out infinite}
  @keyframes orb1{
    0%,100%{transform:translate(0,0) scale(1);opacity:.45}
    50%{transform:translate(60px,40px) scale(1.15);opacity:.65}
  }
  @keyframes orb2{
    0%,100%{transform:translate(0,0) scale(1);opacity:.4}
    50%{transform:translate(-50px,-30px) scale(1.1);opacity:.6}
  }
  @media (prefers-reduced-motion: reduce){
    body,body::before,body::after{animation:none}
  }
  .card{background:rgba(0,0,0,.55);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.08);
        border-radius:14px;padding:36px 32px;width:100%;max-width:380px;
        position:relative;z-index:1;isolation:isolate;
        /* Natural floating shadow + soft red/blue glow */
        box-shadow:
          0 30px 60px -20px rgba(0,0,0,.55),
          0 18px 30px -12px rgba(0,0,0,.35),
          0 0 60px -10px rgba(230,22,45,.25),
          0 0 90px -20px rgba(43,84,196,.22);
        animation:cardFloat 7s ease-in-out infinite}
  @keyframes cardFloat{
    0%,100%{transform:translateY(0)}
    50%{transform:translateY(-8px)}
  }
  /* Light ray that races around the perimeter. An SVG stroke traces the
     rounded-rectangle border at the card's exact size; stroke-dasharray
     leaves a short bright dash that moves via dashoffset animation. */
  .ray-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  .ray-path{fill:none;stroke:rgba(255,255,255,.95);stroke-width:2;stroke-linecap:round;
        stroke-dasharray:7 93;animation:race 4.5s linear infinite;
        filter:drop-shadow(0 0 6px rgba(255,255,255,.85)) drop-shadow(0 0 12px rgba(255,255,255,.4))}
  @keyframes race{to{stroke-dashoffset:-100}}
  @media (prefers-reduced-motion: reduce){
    .card,.ray-path{animation:none}
  }
  .logo{width:84px;height:84px;margin:0 auto 18px;display:flex;align-items:center;justify-content:center;
        filter:drop-shadow(0 4px 14px rgba(0,0,0,.35))}
  .logo img{width:100%;height:100%;object-fit:contain}
  h1{margin:0 0 4px;font-size:18px;font-weight:600;text-align:center;letter-spacing:.3px}
  .sub{margin:0 0 24px;font-size:12px;text-align:center;color:rgba(255,255,255,.6);text-transform:uppercase;letter-spacing:.12em}
  label{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:rgba(255,255,255,.7);margin:14px 0 6px}
  input{width:100%;padding:11px 13px;border-radius:8px;border:1px solid rgba(255,255,255,.15);
        background:rgba(255,255,255,.06);color:#fff;font-size:14px;font-family:inherit;outline:none;transition:border-color .15s}
  input:focus{border-color:rgba(255,255,255,.45)}
  button{margin-top:22px;width:100%;padding:12px;border:none;border-radius:8px;background:#fff;color:#9b1a2b;
         font-weight:700;font-size:14px;cursor:pointer;letter-spacing:.3px}
  button:hover{background:#f4f4f4}
  .err{background:rgba(255,100,100,.18);border:1px solid rgba(255,100,100,.4);color:#ffd6d6;
       padding:10px 12px;border-radius:8px;font-size:12px;margin-bottom:14px}
  .ft{margin-top:18px;font-size:10px;text-align:center;color:rgba(255,255,255,.5);letter-spacing:.05em;
       display:flex;align-items:center;justify-content:center;gap:6px}
  .ft-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#22c55e;
          box-shadow:0 0 6px rgba(34,197,94,.7);animation:ftBlink 2.4s ease-in-out infinite}
  @keyframes ftBlink{0%,100%{opacity:1;box-shadow:0 0 6px rgba(34,197,94,.75)}50%{opacity:.25;box-shadow:0 0 2px rgba(34,197,94,.3)}}
</style></head><body>
<form class="card" method="POST" action="/api/viewer-login" autocomplete="on">
  <svg class="ray-svg" aria-hidden="true"><path class="ray-path" pathLength="100"></path></svg>
  <div class="logo"><img src="/assets/CAG-01.png" alt="Cagliari Calcio"></div>
  <h1>Cagliari Calcio</h1>
  <p class="sub">Digital Strategy · Partner Access</p>
  ${err}
  <input type="hidden" name="redirect" value="${safeRedirect}">
  <label for="u">Email</label>
  <input id="u" name="username" type="email" required autocomplete="username" autofocus>
  <label for="p">Password</label>
  <input id="p" name="password" type="password" required autocomplete="current-password">
  <button type="submit">Sign in</button>
  <div class="ft"><span class="ft-dot"></span>Powered by DAIS</div>
</form>
<script>
(function(){
  var card=document.querySelector('.card');
  var svg=document.querySelector('.ray-svg');
  var path=document.querySelector('.ray-path');
  function update(){
    var w=card.offsetWidth, h=card.offsetHeight, r=14;
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    path.setAttribute('d',
      'M '+r+' 0 H '+(w-r)+
      ' A '+r+' '+r+' 0 0 1 '+w+' '+r+
      ' V '+(h-r)+
      ' A '+r+' '+r+' 0 0 1 '+(w-r)+' '+h+
      ' H '+r+
      ' A '+r+' '+r+' 0 0 1 0 '+(h-r)+
      ' V '+r+
      ' A '+r+' '+r+' 0 0 1 '+r+' 0 Z');
  }
  update();
  window.addEventListener('resize',update);
  // The card has a floating Y-translate animation; size doesn't change, so
  // one update on load (plus resize) is enough.
})();
</script>
</body></html>`;
}

function gate(req, res, next) {
  // Only gate GET/HEAD for HTML and read-only data. Skip everything else
  // the allowlist covers (admin, content engine, health, login itself).
  if (isAllowlisted(req.path)) return next();

  const token = req.cookies?.[COOKIE_NAME];
  const session = verifyToken(token);
  if (session) {
    req.viewer = session;
    return next();
  }

  // A logged-in admin/editor/viewer (CRM auth) should be able to view the
  // partner dashboard without a separate partner login. Honor a valid admin
  // session cookie here too.
  try {
    const { getSessionFromReq } = require('../lib/auth');
    const adminSession = getSessionFromReq(req);
    if (adminSession && ['admin', 'editor', 'viewer'].includes(adminSession.user.role)) {
      req.viewer = { username: adminSession.user.email };
      return next();
    }
  } catch (_) { /* lib/auth unavailable — fall through to partner gate */ }

  // If they're asking for an API endpoint, return 401 JSON so the SPA
  // can react (rather than serving HTML into a fetch).
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'viewer_auth_required' });
  }

  // Otherwise serve the login page, preserving the original URL as redirect.
  res.status(200)
     .set('Cache-Control', 'no-store')
     .set('Content-Type', 'text/html; charset=utf-8')
     .send(loginPageHtml('', req.originalUrl || '/'));
}

async function loginHandler(req, res) {
  const ip       = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const redirect = String(req.body?.redirect || '/');
  const safe = redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/';

  // lib/auth provides the same per-IP brute-force throttle used by /admin.
  let auth = null;
  try { auth = require('../lib/auth'); } catch (_) { /* dev/edge: no throttle */ }

  if (auth && !auth.checkLoginRateLimit(ip)) {
    return res.status(429)
      .set('Cache-Control', 'no-store')
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(loginPageHtml('Too many attempts. Please wait a minute and try again.', redirect));
  }

  const fail = () => {
    if (auth) auth.recordLoginAttempt(ip, username, false);
    return res.status(401)
      .set('Cache-Control', 'no-store')
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(loginPageHtml('Invalid email or password.', redirect));
  };

  // 1) Hardcoded partner credentials (constant-time compare on the password).
  const expected = PARTNERS[username];
  let ok = false;
  if (expected) {
    const a = Buffer.from(password);
    const b = Buffer.from(expected);
    ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (ok) {
    if (auth) auth.recordLoginAttempt(ip, username, true);
    res.cookie(COOKIE_NAME, makeToken(username), {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
      maxAge: COOKIE_MAX_AGE_MS,
      path: '/',
    });
    return res.redirect(safe);
  }

  // 2) CRM users (admin/editor/viewer) may also log in at the public front
  //    door. A successful match establishes a real CRM session, so the same
  //    login lets them view this dashboard AND reach /admin without a second
  //    sign-in (the gate above already honors a valid CRM session).
  try {
    const db = require('../db/database');
    const { verifyPassword, createSession, setSessionCookie } = auth || require('../lib/auth');
    const user = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(username);
    if (user
        && ['admin', 'editor', 'viewer'].includes(user.role)
        && await verifyPassword(password, user.password_hash)) {
      const sess = createSession(user, req);
      setSessionCookie(res, sess.id);
      try { db.prepare('UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?').run(user.id); } catch (_) {}
      if (auth) auth.recordLoginAttempt(ip, username, true);
      return res.redirect(safe);
    }
  } catch (_) { /* auth/db unavailable — fall through to the failure response */ }

  return fail();
}

function logoutHandler(req, res) {
  // Clear the partner cookie AND any CRM session — otherwise a CRM-authenticated
  // user who "logs out" here would still pass the gate (it honors CRM sessions).
  res.clearCookie(COOKIE_NAME, { path: '/' });
  try {
    const { getSessionFromReq, destroySession, clearSessionCookie } = require('../lib/auth');
    const s = getSessionFromReq(req);
    if (s) destroySession(s.sid);
    clearSessionCookie(res);
  } catch (_) { /* lib/auth unavailable — partner cookie already cleared */ }
  res.redirect('/viewer-login');
}

module.exports = { gate, loginHandler, logoutHandler, loginPageHtml, PARTNERS };
