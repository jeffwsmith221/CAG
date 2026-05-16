// routes/obligations.js
const express = require('express');
const router  = express.Router();
const db      = require('../db/database');

router.get('/', (req, res) => {
  try {
    const { entity_id, status } = req.query;
    let q = 'SELECT * FROM revenue_obligations WHERE 1=1';
    const p = [];
    if (entity_id) { q += ' AND entity_id=?'; p.push(entity_id); }
    if (status)    { q += ' AND status=?';    p.push(status); }
    q += ' ORDER BY created_at DESC';
    res.json(db.prepare(q).all(...p));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch('/:id', (req, res) => {
  try {
    const { status, paid_date, notes } = req.body;
    db.prepare(`UPDATE revenue_obligations SET status=COALESCE(?,status), paid_date=COALESCE(?,paid_date),
                notes=COALESCE(?,notes) WHERE id=?`)
      .run(status||null, paid_date||null, notes||null, req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
