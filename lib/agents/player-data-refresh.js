// lib/agents/player-data-refresh.js — Nightly ingest for the Player Console.
//
// Re-runs lib/players/ingest.ingestAll() which:
//   - fetches each Serie A squad through the configured adapter chain
//     (real source if env flag set, synth otherwise)
//   - recomputes percentile cache and role clusters
//   - updates team-style metrics
//   - stamps players_meta.last_ingest
//
// Runs daily at 03:30 local. The workflow engine de-duplicates
// concurrent runs.

const ingest = require('../players/ingest');
const adapters = require('../players/adapters');

module.exports = {
  key: 'player_data_refresh',
  label: 'Player Console — Nightly Refresh',
  wfNum: null,
  schedule: '@daily',
  description: 'Refreshes player stats, market values, injuries, percentiles and role clusters from the configured data sources.',
  inputSchema: { type: 'object', properties: {} },
  outputSchema: {
    type: 'object',
    required: ['clubs_ingested','duration_ms'],
    properties: {
      clubs_ingested: { type: 'integer' },
      duration_ms:    { type: 'integer' },
      sources_active: { type: 'object' },
    },
  },
  async run(ctx) {
    const sources = adapters.activeSources();
    ctx.log(`Active real sources: ${JSON.stringify(sources)}`);
    const r = await ingest.ingestAll();
    ctx.log(`Ingested ${r.results.length} clubs in ${r.ms}ms — fotmob ok: ${r.fotmob_ok}/${r.results.length}, season ${r.fotmob_season_id || '?'}`);
    return {
      output: {
        clubs_ingested: r.results.length,
        duration_ms: r.ms,
        sources_active: sources,
        fotmob_ok: r.fotmob_ok,
        fotmob_season_id: r.fotmob_season_id,
      },
    };
  },
};
