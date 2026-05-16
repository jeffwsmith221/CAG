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

// ── Health / summary ─────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '2.0.0', timestamp: new Date().toISOString() });
});

app.get('/api/summary', (req, res) => {
  try {
    const db = require('./db/database');
    const totalBrands       = db.prepare('SELECT COUNT(*) as n FROM brands').get().n;
    const pipeline          = db.prepare("SELECT status, COUNT(*) as count, SUM(total_value) as value FROM deals GROUP BY status").all();
    const paidYTD           = db.prepare("SELECT COALESCE(SUM(amount_received),0) as total FROM payments WHERE status='paid' AND paid_date >= date('now','start of year')").get().total;
    const outstanding       = db.prepare("SELECT COALESCE(SUM(amount),0) as total FROM payments WHERE status != 'paid'").get().total;
    const overdueDeliverables = db.prepare("SELECT COUNT(*) as n FROM deliverables WHERE status='pending' AND due_date < date('now')").get().n;
    const pendingObligations  = db.prepare("SELECT COALESCE(SUM(amount_owed),0) as total FROM revenue_obligations WHERE status='pending'").get().total;
    res.json({ totalBrands, pipeline, paidYTD, outstanding, overdueDeliverables, pendingObligations });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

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
