// lib/agents/risk-watcher.js — flags reach concentration, regulatory exposure,
// and overdue deliverables. Writes to `risks` are proposed (approval queue);
// alerts go straight to notifications.
module.exports = {
  key: 'risk_watcher',
  label: 'Risk Watcher Agent',
  wfNum: 'WF-15',
  schedule: '@hourly',
  automated: true,
  description: 'Flags reach concentration, MiCA/CONSOB exposure, and overdue deliverables.',
  inputSchema: { type: 'object' },
  outputSchema: {
    type: 'object',
    required: ['findings','proposed'],
    properties: {
      findings: { type: 'integer', minimum: 0 },
      proposed: { type: 'integer', minimum: 0 },
    },
  },
  async run(ctx) {
    const findings = [];

    // 1) Reach concentration — single entity > 40% of total IG followers.
    const entities = ctx.db.prepare('SELECT id,name,ig FROM dashboard_entities WHERE COALESCE(archived,0)=0 AND active=1').all();
    const totalIg = entities.reduce((s,e) => s + (e.ig || 0), 0);
    for (const e of entities) {
      if (totalIg > 0 && (e.ig / totalIg) > 0.4) {
        findings.push({
          level: 'high',
          title: `Reach concentration: ${e.name}`,
          descr: `${e.name} represents ${Math.round((e.ig/totalIg)*100)}% of total IG reach. Diversify Tier 1.`,
          ref_type: 'dashboard_entities', ref_id: e.id,
        });
      }
    }

    // 2) Overdue deliverables.
    const overdue = ctx.db.prepare(`
      SELECT id, deal_id, content_type, due_date FROM deliverables
      WHERE status IN ('pending','in_progress') AND due_date IS NOT NULL AND due_date < date('now')
    `).all();
    for (const d of overdue) {
      findings.push({
        level: 'medium',
        title: `Overdue deliverable ${d.id}`,
        descr: `${d.content_type || 'item'} due ${d.due_date} on deal ${d.deal_id} is past due.`,
        ref_type: 'deliverables', ref_id: d.id,
      });
    }

    // 3) Sudden drops in market value or rating from player_stats_snapshots.
    //    Compare each player's two most recent snapshots; flag a high-severity
    //    risk when market value falls ≥ 20% or rating drops ≥ 0.5.
    try {
      const watched = ctx.db.prepare(`SELECT DISTINCT entity_id FROM player_stats_snapshots`).all();
      for (const w of watched) {
        const recent = ctx.db.prepare(`SELECT entity_id, market_value_eur, rating, captured_at
                                       FROM player_stats_snapshots
                                       WHERE entity_id=? ORDER BY captured_at DESC LIMIT 2`).all(w.entity_id);
        if (recent.length < 2) continue;
        const [now, prev] = recent;
        const ent = ctx.db.prepare('SELECT name FROM dashboard_entities WHERE id=?').get(w.entity_id);
        if (now.market_value_eur && prev.market_value_eur && now.market_value_eur < prev.market_value_eur * 0.8) {
          const drop = Math.round((1 - now.market_value_eur / prev.market_value_eur) * 100);
          findings.push({
            level: 'high',
            title: `Market value drop: ${ent ? ent.name : w.entity_id}`,
            descr: `${ent ? ent.name : w.entity_id} market value fell ${drop}% (€${Math.round(prev.market_value_eur).toLocaleString()} → €${Math.round(now.market_value_eur).toLocaleString()}).`,
            ref_type: 'dashboard_entities', ref_id: w.entity_id,
          });
        }
        if (now.rating != null && prev.rating != null && (prev.rating - now.rating) >= 0.5) {
          findings.push({
            level: 'medium',
            title: `Form alert: ${ent ? ent.name : w.entity_id}`,
            descr: `Rating dropped from ${prev.rating} to ${now.rating} between snapshots.`,
            ref_type: 'dashboard_entities', ref_id: w.entity_id,
          });
        }
      }
    } catch (e) {
      ctx.warn(`stats-based risk scan skipped: ${e.message}`);
    }

    // 4) Regulatory exposure — any active deal flagged 'gaming' or 'crypto'.
    const regulated = ctx.db.prepare(`
      SELECT d.id, d.title, b.category FROM deals d LEFT JOIN brands b ON d.brand_id=b.id
      WHERE d.status NOT IN ('lost','archived','cancelled')
        AND LOWER(COALESCE(b.category,'')) IN ('gaming','crypto')`).all();
    for (const r of regulated) {
      findings.push({
        level: 'medium',
        title: `Regulatory review needed: ${r.title}`,
        descr: `Deal involves ${r.category}. Confirm CONSOB / MiCA / FIGC compliance.`,
        ref_type: 'deals', ref_id: r.id,
      });
    }

    // Notify + propose new risks rows (no duplicates of identical title).
    let proposed = 0;
    for (const f of findings) {
      const exists = ctx.db.prepare('SELECT 1 FROM risks WHERE title=? AND COALESCE(archived,0)=0').get(f.title);
      if (!exists) {
        ctx.proposeChange({
          resource_type: 'risks', action: 'create',
          payload: { level: f.level, title: f.title, descr: f.descr, sort_order: 999 },
          summary: f.title,
        });
        proposed++;
      }
      const { notify } = require('../workflow-engine');
      notify({
        kind: 'risk', severity: f.level === 'high' ? 'error' : 'warning',
        title: f.title, body: f.descr,
        ref_type: f.ref_type, ref_id: f.ref_id,
      });
    }
    ctx.log(`Risk scan complete`, { findings: findings.length, proposed });
    return { output: { findings: findings.length, proposed } };
  },
};
