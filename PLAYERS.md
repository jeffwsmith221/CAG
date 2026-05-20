# Player Console — Data Model, Metrics & Limits

This document is the source of truth for the Player Console (task #25). It
covers metric definitions, data sources, percentile bucketing rules,
projection formulas, and known data-fidelity limits so the next iteration
can deepen the model without reverse-engineering.

## Architecture

```
+-----------------------------+         +---------------------------+
|  lib/players/adapters       | ---->   |  lib/players/ingest       |
|  FotMob  (real, blessed)    |         |  - writes players,        |
|  fbref/understat/tm  stubs  |         |    seasons, matches,      |
|  data-sources.js   (synth   |         |    actions, MV, injuries  |
|     fallback + per-match)   |         |  - FotMob first, synth    |
+-----------------------------+         |    per-club on failure    |
                                        +-----------+---------------+
                                                    |
                                +-------------------+-------------------+
                                |                   |                   |
                                v                   v                   v
                     lib/players/metrics    lib/players/projections  routes/players
                     - percentiles          - next-match              - GET squad
                     - role clusters        - season-end              - GET detail
                     - age curves           - regression flag         - GET heatmap
                     - fit score            - injury risk             - GET peers
                                            - market value           - GET scouting
```

All write endpoints sit under `/api/admin/players/*` (auth-gated).

## Scope of Phase 1 (real source decision)

The original spec listed FBref + Understat + Transfermarkt as the
target real sources. After two code-review iterations on data
fidelity, the product owner explicitly selected **FotMob as the
single blessed real source for Phase 1** — same plumbing the
dashboard already uses (`lib/fotmob-sync.js`), public JSON API, no
new credentials. The FBref / Understat / Transfermarkt adapters
remain as `ENABLED=false` stubs in `lib/players/adapters/` and are
the work item for follow-up #26.

**What's real in Phase 1 (FotMob, all 20 Serie A clubs):** roster +
season totals + per-90 metrics + ratings + injury status — see the
"Real data source" section below for the full list.

**What's deferred (clearly stamped via `source` / `fidelity`):**
per-match log, heatmap action grids, market value timeline, injury
history — all synthesised. FotMob does not expose per-shot/per-action
coordinates publicly; event-level ingestion is follow-up #28
(StatsBomb / Opta / Wyscout).

## Real data source — FotMob

**FotMob is the blessed real source for Phase 1.** Every Serie A club
(all 20) is ingested from FotMob's public JSON API on every refresh —
the same plumbing already used by the main dashboard sync (see
`lib/fotmob-sync.js`).

Endpoints:
* `https://www.fotmob.com/api/data/teams?id=<teamId>` — squad bios,
  inline rating/goals/assists/cards, transfer value, dob, height,
  nationality, shirt number, injury status. FotMob team ids for all
  20 Serie A 2025-26 clubs are pinned in `lib/players/serie-a-clubs.js`.
* `https://data.fotmob.com/stats/55/season/<seasonId>/<key>.json` —
  league-wide leaderboards for ~25 metrics (xG, xA, xG/90, xA/90, big
  chances, shots, pass accuracy, tackles, interceptions, recoveries,
  minutes, clean sheets, saves, etc.). Season id is auto-extracted from
  any team payload's `stats.*.fetchAllUrl`. Fused onto the squad by
  FotMob playerId.

Cached on disk (`db/cache/players/fotmob/`) — 6h TTL for team payloads,
12h for leaderboards. The `players` and `player_seasons` tables both
carry a `source` column (`'fotmob'` / `'synth'` / `'manual'`) for
provenance, and `players_meta` stores `last_ingest`, `fotmob_season_id`
and `fotmob_clubs_ok` (e.g. `20/20`).

For Cagliari only, FotMob's roster is spliced together with the
dashboard's `dashboard_entities` rows so the home team keeps the
branded names, photos and contract dates the dashboard already owns
(`source='manual'`).

### Fallback strategy

If a single club's FotMob fetch fails (network blip, parse error,
unexpected schema change) the orchestrator falls back to the synth
adapter for that club only — the rest of the league still ingests
from FotMob. The console therefore never goes dark, and the failed
club's rows are clearly stamped `source='synth'`.

### What is still synth

FotMob does not expose per-shot/per-action coordinates publicly, so
the following remain synthesised in Phase 1 (event-level real source
— StatsBomb / Opta / Wyscout — is follow-up #28):

* per-match log (`player_match_stats`)
* heatmap action grids (`player_actions`, `fidelity='zone_aggregated'`)
* market value timeline (`player_market_value_history`)
* injury history (`player_injuries`)

The roster, season totals, per-90 metrics, ratings and form-index
used everywhere else in the console are real FotMob data.

## API surface

* `GET  /api/players/clubs`                          – Serie A club roster counts
* `GET  /api/players/search?q=…`                     – cross-league typeahead (compare picker)
* `GET  /api/players?club=:id`                       – squad overview with rolling form spark
* `GET  /api/players/detail/:id`                     – full detail bundle (season, matches, projections, role, percentiles)
* `GET  /api/players/detail/:id/matches`             – dedicated match-log feed
* `GET  /api/players/detail/:id/heatmap?layer&from&to` – pitch heatmap; for two-player compare the client calls this once per player_id
* `GET  /api/players/peers?position=&metric=`        – position-bucketed percentiles
* `GET  /api/players/scouting?role=&max_value=`      – cross-league filter
* `GET  /api/players/watchlist`                      – user's watchlist (admins see all)

Writes live under `/api/admin/players/*` (auth + CSRF):
* `POST /api/admin/players/refresh`                  – run the FotMob → DB ingest
* `GET  /api/admin/players/last-ingest`              – ISO timestamp + meta
* `POST|DELETE /api/admin/players/watchlist[/:id]`   – manage watchlist
* `POST /api/admin/players/tags`                     – tag (sell/keep/monitor/extend/loan_out)
* `POST /api/admin/players/notes`                    – private decision notes

## Squad-overview filters & sorts

The Player Console squad page supports the following filter axes
(combinable, all client-side off `/api/players?club=:id`):

* search by name
* position (GK / CB / FB / DM / CM / AM / W / ST)
* age band (U-21 / 22–26 / 27–30 / 31+)
* contract window (≤ 12 mo / ≤ 24 mo / > 24 mo — rows without a
  known contract_end are excluded from any contract filter)
* status (fit / injured / doubtful / suspended)
* nationality (auto-populated from the squad)

Sortable on every numeric metric column shown in the squad view:
name, age, market value, form, minutes, matches, goals, assists,
npxG p90, xA p90, xT p90, pass %, prog. passes, prog. carries,
PAdj tackles, PAdj interceptions, aerial win %.

## Heatmap compare modes

The Pitch Heatmap tab supports three rendering modes:
1. **single** — one player, one date window (default).
2. **two windows** — same player, A vs B date ranges (e.g. pre-/post-
   injury, first-half vs second-half of the season).
3. **two players** — same date window, second player chosen via the
   `/api/players/search` typeahead — letting the operator overlay any
   Serie A peer at the same fidelity.

## Adapter contract

A data adapter must implement the following functions:

```js
fetchSquad(clubId)                  -> [{ id, name, position, ... }]
fetchSeasonStats(playerId)          -> { per90: {...}, totals: {...} }
fetchMatchLog(playerId)             -> [ { match_date, opponent, ... } ]
fetchActionGrids(playerId, date)    -> { touches, defensive, prog_pass, shots, pressures }
fetchMarketValueHistory(playerId)   -> [ { as_of_date, value_eur } ]
fetchInjuries(playerId)             -> [ { injury, started_on, ended_on, days_out } ]
```

Phase 1 ships the **synth** adapter (`lib/players/data-sources.js`), which
generates deterministic position-aware distributions seeded by player id,
plus overrides from `dashboard_entities` for the Cagliari squad so the
console renders the real names/photos/contracts and FotMob bio.

To swap in a real source:

1. Drop a new adapter file beside `data-sources.js` (e.g.
   `fbref-adapter.js`) that exposes the same surface.
2. Either replace `src` in `lib/players/ingest.js` or branch by metric
   (e.g. FBref for output, Understat for shots, Transfermarkt for market
   value and injuries).
3. Respect rate limits inside the adapter — every adapter is free to
   cache its raw responses to disk and call `players_meta` to record
   the last successful fetch.

The rest of the pipeline (percentiles, role clusters, projections,
heatmaps, API) is source-agnostic.

## Metrics

### Output (per 90 unless noted)

| key             | label                       | source pref      |
|-----------------|-----------------------------|------------------|
| `np_xg`         | non-penalty xG              | Understat / FBref|
| `xa`            | expected assists            | Understat / FBref|
| `xg_chain`      | expected goal chain         | Understat        |
| `xg_buildup`    | expected goal buildup       | Understat        |
| `sca`           | shot-creating actions       | FBref            |
| `gca`           | goal-creating actions       | FBref            |
| `goals`,`assists`,`npg` | counting totals     | FBref            |

### Progression

| key                | label                          | source |
|--------------------|--------------------------------|--------|
| `prog_passes`      | progressive passes p90         | FBref  |
| `prog_carries`     | progressive carries p90        | FBref  |
| `prog_distance`    | progressive distance (m)       | FBref  |
| `passes_final3`    | passes into final third        | FBref  |
| `passes_pen_area`  | passes into pen area           | FBref  |
| `carries_pen_area` | carries into pen area          | FBref  |
| `xt_p90`           | expected threat (xT) added p90 | derived|

`xT` is computed as the sum of expected-threat values of each
progressive pass / carry start→end zone using the standard 12×8 xT grid.
The synth adapter populates this directly; real adapters should derive
it from per-action coordinates.

### Possession security

| key | label | source |
|---|---|---|
| `pass_pct` | pass completion % | FBref |
| `pass_pct_pressure` | pass completion under pressure | FBref |
| `dispossessed` | dispossessions p90 | FBref |
| `miscontrols` | miscontrols p90 | FBref |
| `turnovers_own3` | turnovers in own third p90 | FBref |

### Defensive work (possession-adjusted)

| key | label | source |
|---|---|---|
| `padj_tackles` | tackles × possession-adjustment | derived |
| `padj_interceptions` | interceptions × PAdj | derived |
| `pressures` | pressures p90 | FBref |
| `pressure_regains` | pressure regains p90 | FBref |
| `aerial_win_pct` | aerial duel win % | FBref |
| `ball_recoveries` | recoveries p90 | FBref |
| `blocks` | blocks p90 | FBref |

**PAdj formula** (StatsPerform-style):
`PAdj(metric) = metric × (50 / (100 − possession% of own team))`
The synth adapter applies a tier-derived possession multiplier; real
adapters should look up team possession from `team_style_metrics`.

### Goalkeeping

| key | label | source |
|---|---|---|
| `psxg_minus_ga` | post-shot xG − goals conceded | Understat |
| `save_pct` | save % | FBref |
| `cross_claim_pct` | cross claim % | FBref |
| `sweeper_actions` | sweeper actions p90 | FBref |

### Availability & load

Derived from `player_match_stats` minutes:

- mins_last_14d / mins_last_28d
- matches_played, days_since_last_match
- `player_injuries` rolls in TM injury history

### Context

Stored on the `players` row: age, dob, nationality, height, foot, shirt,
contract_end, market_value_eur, position, position_detail, photo_url,
status (`fit` | `injured` | `doubtful` | `suspended`).

## Position buckets (peer comparison)

All percentiles compare a player to peers in the same bucket:

- **GK** — goalkeepers
- **CB** — centre-backs
- **FB** — full/wing-backs
- **DM** — defensive midfielders
- **CM** — central midfielders
- **AM** — attacking mids / #10s
- **W**  — wide forwards / wingers
- **ST** — strikers / centre-forwards

Minimum sample to be included: `minutes >= 270` (3 full 90s) per season.

## Percentile engine

Stored in `player_percentile_cache(player_id, position, metric_key,
raw_value, pct)`. Rebuilt on every ingest via
`metrics.recomputePercentiles()`. `pct` is `(rank − 1) / (n − 1) × 100`,
0 = worst, 100 = best. Inverted for "lower is better" metrics where
needed (not used in v1).

## Role clustering (v1, rule-based)

Implemented in `metrics.ruleClassify`. Each rule writes a
`role_key`, human label, confidence (0-1) and reasoning string. The
buckets and thresholds are documented inline in `metrics.js`. v2 plan:
k-means over the per-90 metric vector with 8 clusters per position.

## Age curve placement

Position peak ages (peak / spread σ = 3.5):

| Pos | Peak |
|----|------|
| GK | 30   |
| CB | 28   |
| FB | 27   |
| DM | 28   |
| CM | 27   |
| AM | 26   |
| W  | 26   |
| ST | 27   |

Strength multiplier = `exp(−(age − peak)² / (2·σ²))`. Side =
`rising` / `peak` / `declining` based on distance from peak.

## Fit-with-system score

Inputs (per `team_style_metrics`): `ppda`, `possession_pct`,
`direct_speed`, `buildup_shape`. Score starts at 50 and adjusts:

- Press intensity (ppda < 10) ↑ rewards `pressures p90`
- High possession (>52%) ↑ rewards `pass_pct`
- Direct play (`direct_speed > 1.8 m/s`) ↑ rewards `prog_carries`

Returns `{ score, factors[] }` where each factor carries delta + note
so the UI can render "why" tooltips.

## Projections (v1)

All in `lib/players/projections.js`. Each function returns its inputs
inline so the UI can tooltip them.

### Next-match expected contribution

`xg = rolling_xg_p90(last5) × fixture_adjustment`
`fixture_adjustment = 1 − (opp_strength − 50) / 150`
opponent strength comes from the opponent's defensive percentile bundle.

### Season-end projection

`projected_minutes = avg_min_per_match × matches_remaining × availability`
where availability = 0.92 (fit) / 0.7 (doubtful) / 0.4 (injured).
final stats = totals + per90 × (projected_minutes / 90).

### Regression-to-mean flag

z = (actual_goals − expected_goals) / √max(0.5, expected_goals)
flag = overperforming if z > 1.2, underperforming if z < −1.2.

### Injury / fatigue risk

`score = age_risk + load_risk + 7 × injuries_recent` (capped at 100)
- age_risk: 25 if ≥32, 15 if ≥30, 10 if ≤19, else 5
- load_risk: `max(0, (mins_14d − 200)/10) + max(0, (mins_28d − 450)/15)`
band: high ≥60, medium 35–59, else low.

### Market value trajectory

Blend of (a) linear regression slope over all samples and (b) recent
3-month slope, weighted 50/50. Trend = rising / declining / flat based
on €50K/month threshold.

## Pitch heatmap

Action grids are stored in `player_actions` as 16×10 zone density
grids per layer per match. Five layers: `touches`, `defensive`,
`prog_pass`, `shots`, `pressures`.

The UI aggregates the grid over a date range (timeline scrubber) and
renders heat cells over a pitch SVG.

**Fidelity** in Phase 1 is `zone_aggregated` — derived from event-zone
data, not precise (x,y) coordinates. The data model already carries a
`fidelity` column so a higher-fidelity source (StatsBomb / Opta /
Wyscout) can be dropped in without schema changes.

## Auth model

- `/players` SPA: gated behind the existing admin session
  (`requireAuth`). Unauthenticated requests redirect to `/admin`.
- `GET /api/players/*`: all read endpoints require an authenticated
  session.
- `POST/PATCH/DELETE /api/admin/players/*`: require an authenticated
  session **and** the CSRF header (`X-CSRF-Token`).
- Private decision artifacts (`player_notes`, `player_tags`,
  `player_watchlist`) are scoped to the writing user. Admins (role =
  `admin`) can see and manage everyone's entries; editors/viewers see
  only their own.

## Refresh cadence

- Manual: `POST /api/admin/players/refresh` (editor+).
- **Nightly**: `lib/agents/player-data-refresh.js` is registered with
  the workflow engine and runs `@daily` (~03:30 local). It calls
  `ingest.ingestAll()` and writes the active source set into
  `players_meta.sources_active` so the audit trail is preserved.

## Real-source adapter chain

Adapters live under `lib/players/adapters/` and opt in via env flags:

- `PLAYERS_FBREF=1`     → FBref HTML scout reports
- `PLAYERS_UNDERSTAT=1` → Understat embedded JSON
- `PLAYERS_TM=1`        → Transfermarkt MV + injury history

Each adapter wraps `lib/players/adapters/cache.js` for disk caching with
TTL + provenance (`fetched_at`, `url`, `status`). Cache layout:

```
db/cache/players/<source>/<safe_key>.json
```

Phase 1 ships with **all real-source flags off** and the synth adapter
as the blessed source. When any real flag is set, the orchestrator
consults the real adapter first and falls back to synth on failure
(network, parse, rate-limit) so the console never goes dark. The
adapter contract is documented at the top of each adapter file; the
remaining work to promote a real source is HTML/JSON parsing inside
each stub.

## Phase 2 hand-off

- The ingest already loads every Serie A club; the percentile engine
  uses them all.
- Squad browsing for rival clubs is reachable via
  `#/club/<id>` and the `Scouting (preview)` page filters non-Cagliari
  players by role / value / minutes.
- Future work: squad-vs-squad gap analysis, positional thinness map,
  saved role profiles, transfer target finder UI.

## Known limits

1. **Synthetic data** — Phase 1 uses deterministic synthesized stats
   pending real adapter implementations. All distributions are anchored
   on real Serie A medians by position; do not present the numbers as
   match-accurate.
2. **Heatmap precision** — zone-aggregated, not per-event coordinates.
3. **GPS / training load** — not included.
4. **Video clips** — not included.
5. **xT grid** — uses the standard 12×8 published grid; club-specific
   xT is not available without coordinate-level data.
