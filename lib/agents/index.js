// lib/agents/index.js — registers every agent with the workflow engine and
// maps WF-01..WF-16 to either a real agent or a clearly-marked manual stub
// (so the DAIS Work tab is honest about what is automated today).
const engine = require('../workflow-engine');
const db     = require('../../db/database');

const realAgents = [
  require('./content-brief'),
  require('./performance-ingest'),
  require('./deal-drafter'),
  require('./revenue-forecast'),
  require('./risk-watcher'),
  require('./china-market'),
  require('./weekly-digest'),
  require('./player-stats-sync'),
  require('./player-social-sync'),
  require('./player-data-refresh'),
];

// Map DAIS workflow number → existing agent key (or null for "manual for now").
const WF_AGENT_MAP = {
  'WF-01': 'weekly_digest',
  'WF-02': null,                 // Player Addendum Compliance — manual
  'WF-03': null,                 // Brand-Deal Conflict Clearance — manual (legal)
  'WF-04': null,                 // Image-Rights Pool Allocation — manual
  'WF-05': null,                 // Match-Day Content Orchestration — manual
  'WF-06': null,                 // Multi-Market Content Adaptation — manual
  'WF-07': 'content_brief',
  'WF-08': 'china_market',
  'WF-09': null,                 // TikTok Trend Response — manual
  'WF-10': 'deal_drafter',
  'WF-11': null,                 // Capsule Drop & Social Commerce — manual
  'WF-12': 'revenue_forecast',
  'WF-13': null,                 // Fan Token Utility — out of scope (compliance)
  'WF-14': 'performance_ingest',
  'WF-15': 'risk_watcher',
  'WF-16': null,                 // Player Posting Permissions — out of scope (3-4mo)
};

function registerAll() {
  for (const a of realAgents) engine.register(a);
}

// Mark each workflows row with automation status so the DAIS tab can render
// "🤖 Automated · agent_key" vs "👤 Manual for now".
function syncWorkflowsAutomation() {
  try {
    db.prepare(`CREATE TABLE IF NOT EXISTS workflow_automation (
      wf_num     TEXT PRIMARY KEY,
      agent_key  TEXT,
      status     TEXT NOT NULL DEFAULT 'manual',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`).run();
    const ins = db.prepare(`INSERT OR REPLACE INTO workflow_automation (wf_num,agent_key,status) VALUES (?,?,?)`);
    for (const [num, key] of Object.entries(WF_AGENT_MAP)) {
      ins.run(num, key || null, key ? 'automated' : 'manual');
    }
  } catch (e) { console.warn('syncWorkflowsAutomation:', e.message); }
}

module.exports = { registerAll, syncWorkflowsAutomation, WF_AGENT_MAP, realAgents };
