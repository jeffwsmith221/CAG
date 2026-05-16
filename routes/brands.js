const express = require('express');
const router  = express.Router();
const db      = require('../db/database');
const { v4: uuid } = require('uuid');

router.get('/', (req, res) => {
  try { res.json(db.prepare('SELECT * FROM brands ORDER BY tier ASC, created_at DESC').all()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { name, category, country, contact_name, contact_email, notes, tier } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const id = uuid();
    db.prepare(`INSERT INTO brands (id,name,category,country,contact_name,contact_email,notes,tier,status)
                VALUES (?,?,?,?,?,?,?,?,'prospect')`)
      .run(id, name, category||null, country||null, contact_name||null, contact_email||null, notes||null, tier||2);
    res.status(201).json({ id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch('/:id', (req, res) => {
  try {
    const allowed = ['name','category','country','contact_name','contact_email','notes','tier','status'];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([k])=>allowed.includes(k)));
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'no valid fields' });
    const fields = Object.keys(updates).map(k=>`${k}=?`).join(',');
    db.prepare(`UPDATE brands SET ${fields}, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(...Object.values(updates), req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id', (req, res) => {
  try { db.prepare('DELETE FROM brands WHERE id=?').run(req.params.id); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
