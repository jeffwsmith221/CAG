// Canonical list of Serie A 2025-26 clubs used across the Player Console.
// `fotmobId` is the team id used by the FotMob unofficial API
// (https://www.fotmob.com/api/data/teams?id=<id>) — discovered from
// /api/data/leagues?id=55 in May 2026; verify after promotion/relegation.
module.exports = [
  { id: 'cagliari',    name: 'Cagliari',     short: 'CAG', fotmobId: 8529  },
  { id: 'inter',       name: 'Inter',        short: 'INT', fotmobId: 8636  },
  { id: 'milan',       name: 'Milan',        short: 'MIL', fotmobId: 8564  },
  { id: 'juventus',    name: 'Juventus',     short: 'JUV', fotmobId: 9885  },
  { id: 'napoli',      name: 'Napoli',       short: 'NAP', fotmobId: 9875  },
  { id: 'roma',        name: 'Roma',         short: 'ROM', fotmobId: 8686  },
  { id: 'lazio',       name: 'Lazio',        short: 'LAZ', fotmobId: 8543  },
  { id: 'atalanta',    name: 'Atalanta',     short: 'ATA', fotmobId: 8524  },
  { id: 'fiorentina',  name: 'Fiorentina',   short: 'FIO', fotmobId: 8535  },
  { id: 'bologna',     name: 'Bologna',      short: 'BOL', fotmobId: 9857  },
  { id: 'torino',      name: 'Torino',       short: 'TOR', fotmobId: 9804  },
  { id: 'udinese',     name: 'Udinese',      short: 'UDI', fotmobId: 8600  },
  { id: 'genoa',       name: 'Genoa',        short: 'GEN', fotmobId: 10233 },
  { id: 'verona',      name: 'Hellas Verona',short: 'VER', fotmobId: 9876  },
  { id: 'lecce',       name: 'Lecce',        short: 'LEC', fotmobId: 9888  },
  { id: 'parma',       name: 'Parma',        short: 'PAR', fotmobId: 10167 },
  { id: 'como',        name: 'Como',         short: 'COM', fotmobId: 10171 },
  { id: 'pisa',        name: 'Pisa',         short: 'PIS', fotmobId: 6479  },
  { id: 'cremonese',   name: 'Cremonese',    short: 'CRE', fotmobId: 7801  },
  { id: 'sassuolo',    name: 'Sassuolo',     short: 'SAS', fotmobId: 7943  },
];
