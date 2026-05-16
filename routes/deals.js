const express = require('express');
const router  = express.Router();
const db      = require('../db/database');
const { v4: uuid } = require('uuid');

router.get('/', (req, res) => {
  try {
    const deals = db.prepare(`
      SELECT d.*, b.name as brand_name, b.category as brand_category
      FROM deals d LEFT JOIN brands b ON d.brand_id=b.id
      ORDER BY d.created_at DESC`).all();
    res.json(deals);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', (req, res) => {
  try {
    const deal = db.prepare('SELECT * FROM deals WHERE id=?').get(req.params.id);
    if (!deal) return res.status(404).json({ error: 'not found' });
    deal.deliverables = db.prepare('SELECT * FROM deliverables WHERE deal_id=? ORDER BY due_date').all(deal.id);
    deal.payments     = db.prepare('SELECT * FROM payments WHERE deal_id=? ORDER BY due_date').all(deal.id);
    deal.entities     = db.prepare('SELECT * FROM deal_entities WHERE deal_id=?').all(deal.id);
    res.json(deal);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { brand_id, title, platform, deal_type, split_type, total_value, currency, start_date, end_date, notes, entities } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });
    const id = uuid();
    db.prepare(`INSERT INTO deals (id,brand_id,title,platform,deal_type,split_type,total_value,currency,start_date,end_date,status,notes)
                VALUES (?,?,?,?,?,?,?,?,?,?,'negotiating',?)`)
      .run(id, brand_id||null, title, platform||'all', deal_type||null, split_type||'4060',
           total_value||null, currency||'EUR', start_date||null, end_date||null, notes||null);
    if (entities?.length) {
      const ins = db.prepare('INSERT INTO deal_entities (id,deal_id,entity_id,entity_type,split,amount) VALUES (?,?,?,?,?,?)');
      const split = split_type === '6040' ? 0.6 : split_type === '100' ? 0 : 0.4;
      entities.forEach(e => ins.run(uuid(), id, e.entity_id, e.entity_type||'player', split, Math.round((total_value||0)*split)));
    }
    res.status(201).json({ id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch('/:id', (req, res) => {
  try {
    const allowed = ['title','platform','deal_type','split_type','total_value','start_date','end_date','status','notes','contract_url'];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([k])=>allowed.includes(k)));
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'no valid fields' });
    const fields = Object.keys(updates).map(k=>`${k}=?`).join(',');
    db.prepare(`UPDATE deals SET ${fields}, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(...Object.values(updates), req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Deliverables nested under deals
router.get('/:id/deliverables', (req, res) => {
  try { res.json(db.prepare('SELECT * FROM deliverables WHERE deal_id=? ORDER BY due_date').all(req.params.id)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/deliverables', (req, res) => {
  try {
    const { platform, content_type, due_date, notes, player_entity_id } = req.body;
    const id = uuid();
    db.prepare(`INSERT INTO deliverables (id,deal_id,platform,content_type,due_date,notes,player_entity_id,status)
                VALUES (?,?,?,?,?,?,?,'pending')`)
      .run(id, req.params.id, platform||null, content_type||null, due_date||null, notes||null, player_entity_id||null);
    res.status(201).json({ id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
