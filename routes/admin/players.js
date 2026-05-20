// routes/admin/players.js — Player Console writes (auth-gated, CSRF).
const express = require('express');
const router  = express.Router();
const { v4: uuid } = require('uuid');
const db = require('../../db/database');
const { requireAuth, requireRole, requireCsrf } = require('../../lib/auth');
const ingest = require('../../lib/players/ingest');

router.use(requireAuth);
router.use(requireCsrf);

function isAdmin(req) { return req.user && req.user.role === 'admin'; }

// POST /api/admin/players/refresh — re-run the ingest pipeline.
let _ingestInFlight = false;
router.post('/refresh', requireRole('editor'), async (_req, res) => {
  if (_ingestInFlight) return res.status(409).json({ error: 'ingest_in_progress' });
  _ingestInFlight = true;
  try {
    const result = await ingest.ingestAll();
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  } finally {
    _ingestInFlight = false;
  }
});

router.get('/last-ingest', (_req, res) => {
  res.json({ last_ingest: ingest.lastIngestAt() });
});

// ── Watchlist (user-scoped) ────────────────────────────────────────
router.post('/watchlist', (req, res) => {
  const { player_id, note } = req.body || {};
  if (!player_id) return res.status(400).json({ error: 'player_id required' });
  try {
    const id = uuid();
    db.prepare(`INSERT INTO player_watchlist (id, user_id, player_id, note)
                VALUES (?,?,?,?)`).run(id, req.user.id, player_id, note || null);
    res.json({ ok: true, id });
  } catch (e) {
    if (/UNIQUE/.test(e.message)) return res.status(200).json({ ok: true, duplicate: true });
    res.status(500).json({ error: e.message });
  }
});
router.delete('/watchlist/:player_id', (req, res) => {
  db.prepare(`DELETE FROM player_watchlist WHERE player_id=? AND user_id=?`)
    .run(req.params.player_id, req.user.id);
  res.json({ ok: true });
});

// ── Tags (user-scoped) ─────────────────────────────────────────────
router.post('/tags', (req, res) => {
  const { player_id, tag, note } = req.body || {};
  if (!player_id || !tag) return res.status(400).json({ error: 'player_id and tag required' });
  const valid = ['sell','keep','monitor','extend','loan_out'];
  if (!valid.includes(tag)) return res.status(400).json({ error: 'invalid tag', valid });
  const id = uuid();
  db.prepare(`INSERT INTO player_tags (id, player_id, tag, user_id, note)
              VALUES (?,?,?,?,?)`).run(id, player_id, tag, req.user.id, note || null);
  res.json({ ok: true, id });
});
router.delete('/tags/:id', (req, res) => {
  const sql = isAdmin(req)
    ? `DELETE FROM player_tags WHERE id=?`
    : `DELETE FROM player_tags WHERE id=? AND user_id=?`;
  if (isAdmin(req)) db.prepare(sql).run(req.params.id);
  else db.prepare(sql).run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// ── Notes (user-scoped) ────────────────────────────────────────────
router.post('/notes', (req, res) => {
  const { player_id, body } = req.body || {};
  if (!player_id || !body) return res.status(400).json({ error: 'player_id and body required' });
  const id = uuid();
  db.prepare(`INSERT INTO player_notes (id, player_id, user_id, author_name, body)
              VALUES (?,?,?,?,?)`).run(id, player_id, req.user.id, req.user.name || req.user.email, body);
  res.json({ ok: true, id });
});
router.patch('/notes/:id', (req, res) => {
  const { body } = req.body || {};
  if (!body) return res.status(400).json({ error: 'body required' });
  const sql = isAdmin(req)
    ? `UPDATE player_notes SET body=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
    : `UPDATE player_notes SET body=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?`;
  if (isAdmin(req)) db.prepare(sql).run(body, req.params.id);
  else db.prepare(sql).run(body, req.params.id, req.user.id);
  res.json({ ok: true });
});
router.delete('/notes/:id', (req, res) => {
  const sql = isAdmin(req)
    ? `DELETE FROM player_notes WHERE id=?`
    : `DELETE FROM player_notes WHERE id=? AND user_id=?`;
  if (isAdmin(req)) db.prepare(sql).run(req.params.id);
  else db.prepare(sql).run(req.params.id, req.user.id);
  res.json({ ok: true });
});

module.exports = router;
