// Adapter selector.
//
// `fotmob` is the blessed real source for the Player Console — always
// enabled, mirroring lib/fotmob-sync.js (which we already use for the
// main dashboard). When a FotMob fetch fails for a given club, the
// orchestrator (lib/players/ingest.js) falls back to the synth adapter
// for that club so the console never goes dark. Every row carries a
// `source` column for provenance.
//
// Optional secondary sources gated by env flags (provide deeper metrics
// or higher fidelity if/when their stubs are implemented):
//   PLAYERS_FBREF=1, PLAYERS_UNDERSTAT=1, PLAYERS_TM=1
const fotmob = require('./fotmob');
const fbref = require('./fbref');
const understat = require('./understat');
const tm = require('./transfermarkt');

function activeSources() {
  return {
    fotmob:        fotmob.ENABLED,
    fbref:         fbref.ENABLED,
    understat:     understat.ENABLED,
    transfermarkt: tm.ENABLED,
  };
}

module.exports = { fotmob, fbref, understat, transfermarkt: tm, activeSources };
