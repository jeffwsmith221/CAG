// routes/payments.js
const express = require('express');
const router  = express.Router();
const db      = require('../db/database');
const { v4: uuid } = require('uuid');

router.get('/', (req, res) => {
  try {
    res.json(db.prepare(`
      SELECT p.*, d.title as deal_title, b.name as brand_name
      FROM payments p
      LEFT JOIN deals d ON p.deal_id=d.id
      LEFT JOIN brands b ON d.brand_id=b.id
      ORDER BY p.due_date ASC`).all());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { deal_id, amount, currency, due_date, invoice_number, notes } = req.body;
    if (!deal_id || !amount) return res.status(400).json({ error: 'deal_id and amount required' });
    const id = uuid();
    db.prepare(`INSERT INTO payments (id,deal_id,amount,currency,due_date,invoice_number,notes,status)
                VALUES (?,?,?,?,?,?,?,'invoiced')`)
      .run(id, deal_id, amount, currency||'EUR', due_date||null, invoice_number||null, notes||null);
    res.status(201).json({ id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch('/:id/mark-paid', (req, res) => {
  try {
    const { amount_received, paid_date } = req.body;
    const paidOn = paid_date || new Date().toISOString().slice(0,10);
    db.prepare(`UPDATE payments SET status='paid', paid_date=?, amount_received=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(paidOn, amount_received||null, req.params.id);
    // Auto-compute revenue share obligations
    const payment  = db.prepare('SELECT * FROM payments WHERE id=?').get(req.params.id);
    const entities = db.prepare('SELECT * FROM deal_entities WHERE deal_id=?').all(payment.deal_id);
    const ins = db.prepare(`INSERT OR IGNORE INTO revenue_obligations (id,payment_id,entity_id,entity_type,split,amount_owed,status)
                             VALUES (?,?,?,?,?,?,'pending')`);
    const received = amount_received || payment.amount;
    entities.forEach(e => ins.run(uuid(), req.params.id, e.entity_id, e.entity_type, e.split, Math.round(received * e.split)));
    res.json({ ok: true, obligations_created: entities.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
