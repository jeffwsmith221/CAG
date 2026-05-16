// lib/agents/revenue-forecast.js — recomputes baseline/stretch/ROI rollups
// from underlying revenue_streams + sponsor_deals + creator_programs.
// Writes are SAFE (re-derivable rollups, no editorial content) so they go
// straight to a small rollup table without approval.
module.exports = {
  key: 'revenue_forecast',
  label: 'Revenue Forecast Agent',
  wfNum: 'WF-12',
  schedule: '@daily',
  automated: true,
  description: 'Recomputes baseline/stretch projections and ROI from underlying tables.',
  inputSchema: { type: 'object' },
  outputSchema: {
    type: 'object',
    required: ['totals','roi'],
    properties: {
      totals: {
        type: 'object', required: ['base','ytd','str','y2'],
        properties: {
          base: { type: 'number' }, ytd: { type: 'number' },
          str: { type: 'number' },  y2: { type: 'number' },
        },
      },
      roi: {
        type: 'object', required: ['base_vs_str_pct','ytd_vs_base_pct'],
        properties: {
          base_vs_str_pct: { type: 'integer' },
          ytd_vs_base_pct: { type: 'integer' },
        },
      },
      snapshot_id: { type: 'integer' },
    },
  },
  async run(ctx) {
    const sumCol = (table, col) => {
      try { return ctx.db.prepare(`SELECT COALESCE(SUM(${col}),0) AS n FROM ${table} WHERE COALESCE(archived,0)=0`).get().n; }
      catch { return 0; }
    };
    const totals = {
      base: sumCol('revenue_streams','base') + sumCol('sponsor_deals','base') + sumCol('creator_programs','base_yr') + sumCol('commerce_drops','base'),
      ytd:  sumCol('revenue_streams','ytd')  + sumCol('sponsor_deals','ytd')  + sumCol('creator_programs','ytd')    + sumCol('commerce_drops','ytd'),
      str:  sumCol('revenue_streams','str')  + sumCol('sponsor_deals','str')  + sumCol('creator_programs','str_yr') + sumCol('commerce_drops','str'),
      y2:   sumCol('revenue_streams','y2')   + sumCol('sponsor_deals','y2'),
    };
    const roi = {
      base_vs_str_pct: totals.str ? Math.round(((totals.str - totals.base) / totals.str) * 100) : 0,
      ytd_vs_base_pct: totals.base ? Math.round(((totals.ytd - totals.base) / totals.base) * 100) : 0,
    };

    ctx.db.prepare(`CREATE TABLE IF NOT EXISTS forecast_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      base REAL, ytd REAL, str REAL, y2 REAL,
      base_vs_str_pct INTEGER, ytd_vs_base_pct INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`).run();
    const ins = ctx.db.prepare(`INSERT INTO forecast_snapshots (base,ytd,str,y2,base_vs_str_pct,ytd_vs_base_pct)
                    VALUES (?,?,?,?,?,?)`).run(
      totals.base, totals.ytd, totals.str, totals.y2, roi.base_vs_str_pct, roi.ytd_vs_base_pct
    );
    const snapshot_id = Number(ins.lastInsertRowid);
    ctx.auditWrite({
      action: 'agent_insert', resource_type: 'forecast_snapshots',
      resource_id: String(snapshot_id), after: { ...totals, ...roi, id: snapshot_id },
    });
    ctx.log('Forecast snapshot written', { snapshot_id, totals, roi });
    return { output: { totals, roi, snapshot_id } };
  },
};
