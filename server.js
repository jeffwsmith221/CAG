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
const path       = require('path');

const app  = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ────────────────────────────────────────────────
app.use(compression());
app.use(cors());
app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── API Routes ────────────────────────────────────────────────
app.use('/api/brands',       require('./routes/brands'));
app.use('/api/deals',        require('./routes/deals'));
app.use('/api/deliverables', require('./routes/deliverables'));
app.use('/api/payments',     require('./routes/payments'));
app.use('/api/obligations',  require('./routes/obligations'));
app.use('/api',              require('./routes/dashboard'));

// ── Health / summary ─────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '2.0.0', timestamp: new Date().toISOString() });
});

// /api/summary is now served by routes/dashboard.js (returns server-side derived
// rollups: revenue totals, ROI, reach concentration, revshare collection, and
// legacy CRM stats). Mounted above via app.use('/api', require('./routes/dashboard')).

// ── Catch-all → SPA ──────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🔵 Cagliari Dashboard v2 running on http://0.0.0.0:${PORT}`);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'}\n`);
});

module.exports = app;
