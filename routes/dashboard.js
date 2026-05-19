// routes/dashboard.js — read-only endpoints for all dashboard sections.
const express = require('express');
const router  = express.Router();
const db      = require('../db/database');

// helper: convert CSV string → array
const csv = s => (s ? String(s).split(',').map(x => x.trim()).filter(Boolean) : []);

// ── /api/platforms ─ returns { all:{...}, instagram:{...}, ... } shape that matches PLATFORM_DATA
router.get('/platforms', (_req, res) => {
  const rows = db.prepare('SELECT * FROM dashboard_platforms ORDER BY sort_order').all();
  const out  = {};
  let mostRecent = null;
  rows.forEach(r => {
    out[r.code] = {
      label: r.label, icon: r.icon, accent: r.accent,
      y1_base: r.y1_base, y1_ytd: r.y1_ytd, y1_str: r.y1_str, y2_base: r.y2_base,
      followers_base: r.followers_base, followers_curr: r.followers_curr, followers_str: r.followers_str,
      eng_base: r.eng_base, eng_curr: r.eng_curr, eng_str: r.eng_str,
      reach_base: r.reach_base, reach_curr: r.reach_curr, reach_str: r.reach_str,
      china_base: r.china_base, china_curr: r.china_curr, china_str: r.china_str,
    };
    if (!mostRecent || r.updated_at > mostRecent) mostRecent = r.updated_at;
  });
  res.json({ data: out, updated_at: mostRecent });
});

router.get('/streams', (_req, res) => {
  const rows = db.prepare('SELECT * FROM revenue_streams ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({
      id: r.id, label: r.label, platforms: csv(r.platforms),
      base: r.base, ytd: r.ytd, str: r.str, y2: r.y2,
    })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/creator-programs', (_req, res) => {
  const rows = db.prepare('SELECT * FROM creator_programs ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({
      id: r.id, platform: r.platform, program: r.program, rate: r.rate,
      base_mo: r.base_mo, base_yr: r.base_yr, ytd: r.ytd, str_yr: r.str_yr,
    })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/drops', (_req, res) => {
  const rows = db.prepare('SELECT * FROM commerce_drops ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({
      id: r.id, n: r.n, name: r.name, month: r.month, plat: r.plat,
      base: r.base, ytd: r.ytd, str: r.str,
    })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/sponsor-deals', (_req, res) => {
  const rows = db.prepare('SELECT * FROM sponsor_deals ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({
      id: r.id, name: r.name, platforms: csv(r.platforms),
      base: r.base, ytd: r.ytd, str: r.str, y2: r.y2,
    })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/entities', (_req, res) => {
  const ents = db.prepare('SELECT * FROM dashboard_entities ORDER BY sort_order').all();
  const fol  = db.prepare('SELECT * FROM entity_platform_followers').all();
  const folByEnt = {};
  fol.forEach(f => {
    folByEnt[f.entity_id] = folByEnt[f.entity_id] || {};
    folByEnt[f.entity_id][f.platform] = f.followers;
  });
  res.json({
    data: ents.map(e => ({
      id: e.id, name: e.name, type: e.type,
      tier: e.tier === 'club' || e.tier === 'coach' ? e.tier : parseInt(e.tier, 10),
      flag: e.flag, pos: e.pos,
      ig: e.ig, target: e.target, stretch: e.stretch, rev_y1: e.rev_y1,
      active: !!e.active,
      photo: e.photo, avatarBg: e.avatar_bg, initials: e.initials,
      platFollowers: folByEnt[e.id] || {},
    })),
    updated_at: ents.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/profiles', (_req, res) => {
  const rows = db.prepare('SELECT * FROM entity_profiles').all();
  const out  = {};
  let mostRecent = '';
  rows.forEach(r => {
    try { out[r.entity_id] = JSON.parse(r.data); } catch (_) { out[r.entity_id] = null; }
    if (r.updated_at > mostRecent) mostRecent = r.updated_at;
  });
  res.json({ data: out, updated_at: mostRecent });
});

router.get('/profiles/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM entity_profiles WHERE entity_id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'profile_not_found' });
  try { return res.json({ data: JSON.parse(row.data), updated_at: row.updated_at }); }
  catch (_) { return res.status(500).json({ error: 'profile_corrupt' }); }
});

router.get('/posts', (_req, res) => {
  const rows = db.prepare('SELECT * FROM content_posts ORDER BY sort_order').all();
  res.json({ data: rows, updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') });
});

router.get('/benchmarks', (_req, res) => {
  const rows = db.prepare('SELECT * FROM content_benchmarks ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({ type: r.type, plat: r.plat, base: r.base, curr: r.curr, str: r.str, rev: r.rev })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/revshare', (_req, res) => {
  const rows = db.prepare('SELECT * FROM revshare_rows ORDER BY sort_order').all();
  res.json({
    data: rows.map(r => ({
      entity: r.entity, tier: r.tier, deal: r.deal, plat: r.plat, split: r.split,
      eg: r.eg, cg: r.cg, annual: r.annual, paid: r.paid, out: r.outstanding,
    })),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/workflows', (_req, res) => {
  const rows = db.prepare('SELECT * FROM workflows ORDER BY sort_order').all();
  // Join automation state so the DAIS Work tab is honest about which
  // WF-01..WF-16 are actually wired to a live agent vs still manual.
  const automation = {};
  try {
    db.prepare(`SELECT wa.wf_num, wa.agent_key, wa.status AS automation_status,
                       aj.enabled, aj.schedule, aj.last_status, aj.last_run_at,
                       aj.success_count, aj.failure_count
                FROM workflow_automation wa
                LEFT JOIN agent_jobs aj ON aj.key = wa.agent_key`).all()
      .forEach(r => { automation[r.wf_num] = r; });
  } catch {}
  res.json({
    data: rows.map(r => {
      const a = automation[r.num] || null;
      return {
        num: r.num, title: r.title, owner: r.owner, pillar: r.pillar, phase: r.phase,
        cost: r.cost, desc: r.descr, plats: csv(r.plats),
        flag: !!r.flag, flagNote: r.flag_note,
        automation: a ? {
          status:        a.automation_status || 'manual',
          agent_key:     a.agent_key || null,
          enabled:       a.enabled === 1,
          schedule:      a.schedule || null,
          last_status:   a.last_status || null,
          last_run_at:   a.last_run_at || null,
          success_count: a.success_count || 0,
          failure_count: a.failure_count || 0,
        } : { status: 'manual', agent_key: null, enabled: false, schedule: null,
              last_status: null, last_run_at: null, success_count: 0, failure_count: 0 },
      };
    }),
    updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/china-platforms', (_req, res) => {
  const rows = db.prepare('SELECT * FROM china_platforms ORDER BY sort_order').all();
  res.json({ data: rows, updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') });
});

router.get('/fan-token-kpis', (req, res) => {
  const sec  = req.query.section;
  const rows = sec
    ? db.prepare('SELECT * FROM fan_token_kpis WHERE section = ? ORDER BY sort_order').all(sec)
    : db.prepare('SELECT * FROM fan_token_kpis ORDER BY sort_order').all();
  res.json({ data: rows, updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') });
});

router.get('/risks', (_req, res) => {
  const rows = db.prepare('SELECT * FROM risks ORDER BY sort_order').all();
  res.json({ data: rows, updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') });
});

router.get('/sensitivity', (_req, res) => {
  const params = db.prepare('SELECT * FROM sensitivity_params ORDER BY sort_order').all();
  const globs  = db.prepare('SELECT * FROM sensitivity_globals').all();
  const globals = {};
  globs.forEach(g => { globals[g.key] = g.value; });
  res.json({
    data: { params, globals },
    updated_at: params.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''),
  });
});

router.get('/kpi-targets', (_req, res) => {
  const rows = db.prepare('SELECT * FROM kpi_targets ORDER BY sort_order').all();
  res.json({ data: rows, updated_at: rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') });
});

// ── /api/bootstrap — one-shot bundle that the frontend uses on first load.
router.get('/bootstrap', (_req, res) => {
  const safe = (sql) => db.prepare(sql).all();

  const platRows = safe('SELECT * FROM dashboard_platforms ORDER BY sort_order');
  const platforms = {};
  platRows.forEach(r => {
    platforms[r.code] = {
      label: r.label, icon: r.icon, accent: r.accent,
      y1_base: r.y1_base, y1_ytd: r.y1_ytd, y1_str: r.y1_str, y2_base: r.y2_base,
      followers_base: r.followers_base, followers_curr: r.followers_curr, followers_str: r.followers_str,
      eng_base: r.eng_base, eng_curr: r.eng_curr, eng_str: r.eng_str,
      reach_base: r.reach_base, reach_curr: r.reach_curr, reach_str: r.reach_str,
      china_base: r.china_base, china_curr: r.china_curr, china_str: r.china_str,
    };
  });

  const ents = safe('SELECT * FROM dashboard_entities ORDER BY sort_order');
  const fol  = safe('SELECT * FROM entity_platform_followers');
  const folByEnt = {};
  fol.forEach(f => {
    folByEnt[f.entity_id] = folByEnt[f.entity_id] || {};
    folByEnt[f.entity_id][f.platform] = f.followers;
  });
  const entities = ents.map(e => ({
    id: e.id, name: e.name, type: e.type,
    tier: e.tier === 'club' || e.tier === 'coach' ? e.tier : parseInt(e.tier, 10),
    flag: e.flag, pos: e.pos,
    ig: e.ig, target: e.target, stretch: e.stretch, rev_y1: e.rev_y1,
    active: !!e.active,
    photo: e.photo, avatarBg: e.avatar_bg, initials: e.initials,
    platFollowers: folByEnt[e.id] || {},
    // FotMob-sourced bio (null if integration not yet synced)
    fotmobId: e.fotmob_id || null,
    dob: e.dob || null,
    age: e.age || null,
    nationalityCode: e.nationality_code || null,
    nationalityName: e.nationality_name || null,
    heightCm: e.height_cm || null,
    shirtNumber: e.shirt_number || null,
    positionsDesc: e.positions_desc || null,
    marketValueEur: e.market_value_eur || null,
    fotmobSyncedAt: e.fotmob_last_synced || null,
  }));

  // Per-entity FotMob stats + non-numeric facts (only if migration has run).
  const statRows = safe('SELECT * FROM entity_stats');
  const factRows = safe('SELECT * FROM entity_facts');
  const fotmobStats = {};
  statRows.forEach(r => {
    (fotmobStats[r.entity_id] = fotmobStats[r.entity_id] || []).push({
      key: r.stat_key, label: r.stat_label, value: r.stat_value,
      format: r.stat_format, rank: r.rank_in_league,
    });
  });
  const fotmobFacts = {};
  factRows.forEach(r => {
    (fotmobFacts[r.entity_id] = fotmobFacts[r.entity_id] || []).push({
      key: r.fact_key, label: r.fact_label, value: r.fact_value,
    });
  });

  const profRows = safe('SELECT * FROM entity_profiles');
  const profiles = {};
  profRows.forEach(r => { try { profiles[r.entity_id] = JSON.parse(r.data); } catch (_) {} });

  const sensParams = safe('SELECT * FROM sensitivity_params ORDER BY sort_order');
  const sensGlobs  = safe('SELECT * FROM sensitivity_globals');
  const sensGlobals = {};
  sensGlobs.forEach(g => { sensGlobals[g.key] = g.value; });

  res.json({
    platforms,
    streams: safe('SELECT * FROM revenue_streams ORDER BY sort_order').map(r => ({
      id: r.id, label: r.label, platforms: csv(r.platforms),
      base: r.base, ytd: r.ytd, str: r.str, y2: r.y2,
    })),
    creator_programs: safe('SELECT * FROM creator_programs ORDER BY sort_order').map(r => ({
      id: r.id, platform: r.platform, program: r.program, rate: r.rate,
      base_mo: r.base_mo, base_yr: r.base_yr, ytd: r.ytd, str_yr: r.str_yr,
    })),
    drops: safe('SELECT * FROM commerce_drops ORDER BY sort_order').map(r => ({
      id: r.id, n: r.n, name: r.name, month: r.month, plat: r.plat,
      base: r.base, ytd: r.ytd, str: r.str,
    })),
    sponsor_deals: safe('SELECT * FROM sponsor_deals ORDER BY sort_order').map(r => ({
      id: r.id, name: r.name, platforms: csv(r.platforms),
      base: r.base, ytd: r.ytd, str: r.str, y2: r.y2,
    })),
    entities,
    profiles,
    fotmobStats,
    fotmobFacts,
    posts: safe('SELECT * FROM content_posts ORDER BY sort_order'),
    benchmarks: safe('SELECT * FROM content_benchmarks ORDER BY sort_order').map(r => ({
      type: r.type, plat: r.plat, base: r.base, curr: r.curr, str: r.str, rev: r.rev,
    })),
    revshare: safe('SELECT * FROM revshare_rows ORDER BY sort_order').map(r => ({
      entity: r.entity, tier: r.tier, deal: r.deal, plat: r.plat, split: r.split,
      eg: r.eg, cg: r.cg, annual: r.annual, paid: r.paid, out: r.outstanding,
    })),
    workflows: safe('SELECT * FROM workflows ORDER BY sort_order').map(r => ({
      num: r.num, title: r.title, owner: r.owner, pillar: r.pillar, phase: r.phase,
      cost: r.cost, desc: r.descr, plats: csv(r.plats),
      flag: !!r.flag, flagNote: r.flag_note,
    })),
    china_platforms: safe('SELECT * FROM china_platforms ORDER BY sort_order'),
    china_kpis:     safe("SELECT * FROM fan_token_kpis WHERE section='china' ORDER BY sort_order"),
    fan_token_kpis: safe("SELECT * FROM fan_token_kpis WHERE section='fan_token' ORDER BY sort_order"),
    risks: safe('SELECT * FROM risks ORDER BY sort_order'),
    sensitivity: { params: sensParams, globals: sensGlobals },
    kpi_targets: safe('SELECT * FROM kpi_targets ORDER BY sort_order'),
    derived: computeDerived(db),
    section_updated: collectSectionTimestamps(db),
    generated_at: new Date().toISOString(),
  });
});

// ── Derived metrics: server-side rollups for ROI, reach concentration, overdue counts.
function computeDerived(db) {
  const ents     = db.prepare('SELECT * FROM dashboard_entities').all();
  const streams  = db.prepare('SELECT * FROM revenue_streams').all();
  const rev      = db.prepare('SELECT * FROM revshare_rows').all();
  const dels     = (() => { try { return db.prepare('SELECT * FROM deliverables').all(); } catch (_) { return []; } })();
  const pays     = (() => { try { return db.prepare('SELECT * FROM payments').all(); } catch (_) { return []; } })();
  const brands   = (() => { try { return db.prepare('SELECT * FROM brands').all(); } catch (_) { return []; } })();
  const dealsCRM = (() => { try { return db.prepare('SELECT * FROM deals').all(); } catch (_) { return []; } })();
  const obls     = (() => { try { return db.prepare('SELECT * FROM revenue_obligations').all(); } catch (_) { return []; } })();
  const platRow  = db.prepare("SELECT * FROM dashboard_platforms WHERE code='all'").get();

  const sumRevY1Base    = streams.reduce((s, r) => s + (r.base || 0), 0);
  const sumRevY1Stretch = streams.reduce((s, r) => s + (r.str  || 0), 0);
  const sumRevY1Ytd     = streams.reduce((s, r) => s + (r.ytd  || 0), 0);

  // Reach concentration: % of total IG followers held by the single top entity.
  const ranked = ents
    .filter(e => (e.tier !== 'club' && e.tier !== 'coach'))
    .map(e => ({ id: e.id, name: e.name, ig: e.ig || 0 }))
    .sort((a, b) => b.ig - a.ig);
  const totalIg = ranked.reduce((s, r) => s + r.ig, 0);
  const topEntity = ranked[0] || null;
  const reachConcentration = topEntity && totalIg
    ? { entity: topEntity.name, share: +(topEntity.ig / totalIg * 100).toFixed(1), followers: topEntity.ig }
    : null;

  // Outstanding revenue-share payments — values stored as formatted strings
  // like "€1,680K" / "€90K" / "€0", so parse before summing.
  const parseEUR = v => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    const s = String(v).replace(/€|,|\s/g, '');
    const m = s.match(/^([0-9.]+)([KM]?)/i);
    if (!m) return 0;
    const n = parseFloat(m[1]) || 0;
    return n * (m[2].toUpperCase() === 'M' ? 1_000_000 : m[2].toUpperCase() === 'K' ? 1_000 : 1);
  };
  const outstandingRevshare = rev.reduce((s, r) => s + parseEUR(r.outstanding), 0);
  const paidRevshareYTD     = rev.reduce((s, r) => s + parseEUR(r.paid), 0);
  const annualRevshare      = rev.reduce((s, r) => s + parseEUR(r.annual), 0);

  // Overdue deliverables / pending obligations from legacy CRM if present.
  const overdueDeliverables = dels.filter(d => d.status === 'pending' && d.due_date && d.due_date < new Date().toISOString().slice(0, 10)).length;
  const pendingObligations  = obls.filter(o => o.status === 'pending').reduce((s, o) => s + (o.amount_owed || 0), 0);
  const paidYTD             = pays.filter(p => p.status === 'paid').reduce((s, p) => s + (p.amount_received || 0), 0);
  const outstandingCRM      = pays.filter(p => p.status !== 'paid').reduce((s, p) => s + (p.amount || 0), 0);

  // ROI: stretch revenue ÷ investment. Sourced from sensitivity_globals so it
  // stays a single source of truth shared with the sensitivity slider page.
  const invRow    = db.prepare("SELECT value FROM sensitivity_globals WHERE key='investment'").get();
  const investment = (invRow && invRow.value) ? invRow.value : 2310000;
  const roiBase    = sumRevY1Base    / investment;
  const roiStretch = sumRevY1Stretch / investment;

  return {
    revenue: {
      y1_base:    platRow ? platRow.y1_base    : sumRevY1Base,
      y1_ytd:     platRow ? platRow.y1_ytd     : sumRevY1Ytd,
      y1_stretch: platRow ? platRow.y1_str     : sumRevY1Stretch,
      y2_base:    platRow ? platRow.y2_base    : 0,
      streams_sum_base:    sumRevY1Base,
      streams_sum_ytd:     sumRevY1Ytd,
      streams_sum_stretch: sumRevY1Stretch,
    },
    roi: {
      investment,
      base:    +roiBase.toFixed(2),
      stretch: +roiStretch.toFixed(2),
    },
    reach: {
      total_ig: totalIg,
      top_entity: topEntity,
      concentration_pct: reachConcentration ? reachConcentration.share : 0,
      concentration: reachConcentration,
    },
    revshare: {
      annual_total:    annualRevshare,
      paid_ytd:        paidRevshareYTD,
      outstanding:     outstandingRevshare,
      pct_collected:   annualRevshare ? +(paidRevshareYTD / annualRevshare * 100).toFixed(1) : 0,
    },
    crm: {
      total_brands:        brands.length,
      total_deals:         dealsCRM.length,
      paid_ytd:            paidYTD,
      outstanding:         outstandingCRM,
      overdue_deliverables: overdueDeliverables,
      pending_obligations:  pendingObligations,
    },
  };
}

function collectSectionTimestamps(db) {
  const tables = [
    'dashboard_platforms','revenue_streams','creator_programs','commerce_drops',
    'sponsor_deals','dashboard_entities','content_posts','content_benchmarks',
    'revshare_rows','workflows','china_platforms','fan_token_kpis',
    'risks','sensitivity_params','kpi_targets','entity_profiles',
  ];
  const out = {};
  for (const t of tables) {
    try {
      const r = db.prepare(`SELECT MAX(updated_at) AS u FROM ${t}`).get();
      out[t] = r && r.u ? r.u : null;
    } catch (_) { out[t] = null; }
  }
  return out;
}

router.get('/summary', (_req, res) => {
  const derived = computeDerived(db);
  // Legacy CRM pipeline aggregate, preserved from the previous /api/summary
  // contract so existing consumers keep working.
  let pipeline = [];
  try {
    pipeline = db.prepare(
      "SELECT status, COUNT(*) as count, SUM(total_value) as value FROM deals GROUP BY status"
    ).all();
  } catch (_) { pipeline = []; }
  res.json({
    // ── Backward-compatible flat fields (original /api/summary contract) ──
    totalBrands:          derived.crm.total_brands,
    pipeline,
    paidYTD:              derived.crm.paid_ytd,
    outstanding:          derived.crm.outstanding,
    overdueDeliverables:  derived.crm.overdue_deliverables,
    pendingObligations:   derived.crm.pending_obligations,
    // ── New derived rollups sourced from the expanded dashboard model ──
    data:            derived,
    section_updated: collectSectionTimestamps(db),
    generated_at:    new Date().toISOString(),
  });
});

module.exports = router;
