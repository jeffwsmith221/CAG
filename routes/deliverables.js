// routes/deliverables.js
const express = require('express');
const router  = express.Router();
const db      = require('../db/database');

router.patch('/:id', (req, res) => {
  try {
    const { status, post_url, views, engagement_rate, completed_at, notes } = req.body;
    db.prepare(`UPDATE deliverables SET status=COALESCE(?,status), post_url=COALESCE(?,post_url),
                views=COALESCE(?,views), engagement_rate=COALESCE(?,engagement_rate),
                completed_at=COALESCE(?,completed_at), notes=COALESCE(?,notes),
                updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(status||null, post_url||null, views||null, engagement_rate||null, completed_at||null, notes||null, req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
