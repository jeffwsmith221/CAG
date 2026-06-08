// ─────────────────────────────────────────────────────────────
// Cagliari Calcio Digital Dashboard — Server v2
// Node/Express + SQLite (better-sqlite3)
// ─────────────────────────────────────────────────────────────
require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const path       = require('path');

const db = require('./db/database');
require('./db/admin-schema')(db);
require('./db/seed-team-admins')(db);
require('./db/agents-schema')(db);
require('./db/sync-schema')(db);
require('./db/players-schema')(db);

// ── Workflow engine: register agents, sync WF mapping, start scheduler.
const agents = require('./lib/agents');
agents.registerAll();
agents.syncWorkflowsAutomation();
const workflowEngine = require('./lib/workflow-engine');
workflowEngine.start();

const app  = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ────────────────────────────────────────────────
app.set('trust proxy', 1);
app.use(compression());

// CORS: restrict to an explicit allowlist when credentials are involved.
// Same-origin requests (admin SPA, public dashboard) never trigger CORS at all,
// so we only need to enumerate trusted external origins. By default we allow
// the Replit dev domain (if set) plus anything in CORS_ORIGINS (comma list).
const corsAllowlist = new Set(
  (process.env.CORS_ORIGINS || '')
    .split(',').map(s => s.trim()).filter(Boolean)
);
if (process.env.REPLIT_DEV_DOMAIN) corsAllowlist.add(`https://${process.env.REPLIT_DEV_DOMAIN}`);
app.use(cors({
  origin(origin, cb) {
    // Allow same-origin / curl / server-to-server (no Origin header)
    if (!origin) return cb(null, true);
    if (corsAllowlist.has(origin)) return cb(null, true);
    return cb(null, false); // reject without throwing
  },
  credentials: true,
}));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('dev'));
app.use(cookieParser());
// ── Content Engine reverse proxy (Next.js on :3000 under /ce) ──
// MUST be mounted before express.json() — otherwise the body parser drains
// the request stream and POSTs to the proxied app hang forever.
const { createProxyMiddleware } = require('http-proxy-middleware');
const contentEngineProxy = createProxyMiddleware({
  target: 'http://localhost:3000',
  changeOrigin: true,
  ws: true,
  xfwd: true,
  logLevel: 'warn',
  // Next.js redirects `/ce/` → `/ce` (no trailing slash). Mirror that here:
  // when express strips `/ce` and leaves us with `/`, rewrite to `/ce` (not
  // `/ce/`) so the proxied URL matches the canonical form Next serves.
  pathRewrite: (path) => (path === '/' ? '/ce' : '/ce' + path),
  // Defensive: downgrade any 308 Permanent Redirect from Next to a 302 so
  // browsers don't permanently cache the redirect rule. (Chrome caches 308s
  // aggressively — a single misconfiguration can poison the cache for hours.)
  onProxyRes: (proxyRes) => {
    if (proxyRes.statusCode === 308) {
      proxyRes.statusCode = 302;
      proxyRes.headers['cache-control'] = 'no-store';
    }
  },
});
app.use('/ce', contentEngineProxy);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

// ── Partner gate (public dashboard only) ──────────────────────
// Hardcoded credentials for partners reviewing the published site.
// /admin and /ce keep their own (stronger) auth flows.
const viewerGate = require('./middleware/viewer-gate');
app.get('/viewer-login', (req, res) => {
  res.set('Cache-Control', 'no-store')
     .set('Content-Type', 'text/html; charset=utf-8')
     .send(viewerGate.loginPageHtml('', req.query.redirect || '/'));
});
app.post('/api/viewer-login', viewerGate.loginHandler);
// A GET on the POST-only login endpoint (e.g. a browser reload after a failed
// login) must land on the login page — never fall through to the SPA catch-all.
// no-store so browsers can't keep replaying a previously-cached response here.
app.get('/api/viewer-login', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.redirect('/viewer-login');
});
app.post('/api/viewer-logout', viewerGate.logoutHandler);
app.get('/api/viewer-logout',  viewerGate.logoutHandler);
app.use(viewerGate.gate);

// Gate the Player Console SPA before static serves it. Unauthenticated
// requests are redirected to /admin (the admin login page).
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const isPlayers   = req.path === '/players' || req.path.startsWith('/players/');
  const isSimulator = req.path === '/simulator' || req.path.startsWith('/simulator/');
  if (!isPlayers && !isSimulator) return next();
  const { getSessionFromReq } = require('./lib/auth');
  if (!getSessionFromReq(req)) return res.redirect('/admin');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), {
  // Never cache HTML shells — a stale, pre-auth-fix dashboard cached at a path
  // like /api/viewer-login could otherwise be replayed and loop on bootstrap.
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
  },
}));

// ── Admin API (auth-gated) ────────────────────────────────────
app.use('/api/admin', require('./routes/admin'));

// ── Legacy public API: READ-ONLY. All writes have been migrated to
//    /api/admin/resources/* which enforces auth, RBAC, CSRF and audit.
//    Reject any non-GET/HEAD/OPTIONS on these paths so legacy mutation
//    endpoints can't be reached without authentication.
const LEGACY_READONLY = ['/api/brands','/api/deals','/api/deliverables','/api/payments','/api/obligations'];
app.use((req, res, next) => {
  if (LEGACY_READONLY.some(p => req.path === p || req.path.startsWith(p + '/'))) {
    const m = req.method.toUpperCase();
    if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') {
      return res.status(405).json({
        error: 'method_not_allowed',
        message: 'Legacy public endpoint is read-only. Use /api/admin/resources/* (authenticated) for writes.',
      });
    }
  }
  next();
});

// ── Public API Routes (reads only — see middleware above) ─────
app.use('/api/brands',       require('./routes/brands'));
app.use('/api/deals',        require('./routes/deals'));
app.use('/api/deliverables', require('./routes/deliverables'));
app.use('/api/payments',     require('./routes/payments'));
app.use('/api/obligations',  require('./routes/obligations'));
app.use('/api/players',      require('./routes/players'));
app.use('/api/sim',          require('./routes/simulator'));
app.use('/api',              require('./routes/dashboard'));

// ── Health / summary ─────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '2.0.0', timestamp: new Date().toISOString() });
});

// /api/summary is now served by routes/dashboard.js (returns server-side derived
// rollups: revenue totals, ROI, reach concentration, revshare collection, and
// legacy CRM stats). Mounted above via app.use('/api', require('./routes/dashboard')).

// ── Admin SPA ────────────────────────────────────────────────
app.get(['/admin', '/admin/*'], (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// ── Player Console SPA — gated behind admin auth ────────────
// Pre-static middleware (above) redirects unauthenticated requests to
// /admin. Authenticated requests fall through to the static handler,
// which serves public/players/index.html; deep links like /players/123
// fall through to this catch-all and get the SPA shell.
app.get(['/players', '/players/*'], (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'players', 'index.html'));
});

// ── Catch-all → public SPA ───────────────────────────────────
app.get('*', (req, res) => {
  // Never serve the dashboard HTML for unmatched API paths — that caused the
  // SPA to boot in an unauthenticated context (bootstrap 401 → render crash).
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'not_found' });
  }
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🔵 Cagliari Dashboard v2 running on http://0.0.0.0:${PORT}`);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'}\n`);
});

module.exports = app;
