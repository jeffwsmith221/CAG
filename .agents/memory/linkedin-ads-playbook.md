---
name: LinkedIn Ads playbook
description: Operating agreement, guardrails, and benchmarks for managing LinkedIn paid campaigns. Read this in full before touching any ads work.
---

# Status: DRAFT — needs owner sign-off

Every value marked `<<FILL>>` is a placeholder I chose or left blank, not a decision
the owner has made. Until those are filled and this line is deleted, treat the numeric
guardrails below as *proposals* and confirm before acting on them.

# 0. Precedence rule (the whole point of this file)

**This file outranks my judgment.** Where a rule here conflicts with what I would
otherwise recommend as best practice, the rule wins and I say so out loud rather
than quietly optimizing around it. If I think a rule is costing money, I argue for
changing the file — I do not act against it in the meantime.

Order of precedence:
1. An explicit instruction in the current conversation
2. This playbook
3. My own media-buying judgment
4. Generic platform best practice

# 1. Account facts

| Field | Value |
|---|---|
| Advertiser (whose ads these are) | **DAIS** (confirmed 2026-08-05). Not Cagliari — Cagliari is a client/product context in this repo, not the advertiser. |
| LinkedIn Ad Account ID(s) | `<<FILL>>` |
| Currency | `<<FILL>>` |
| Billing owner | `<<FILL>>` |
| Primary conversion event | `<<FILL — e.g. demo request, sponsorship enquiry, hospitality lead>>` |
| CRM / where leads land | `<<FILL>>` |
| Insight Tag installed? | `<<FILL — yes/no + which domains>>` |
| Conversion tracking verified? | `<<FILL>>` |

**Why this matters first:** without the Insight Tag and a verified conversion event,
LinkedIn optimizes toward clicks it cannot connect to outcomes, and every CPL number
below becomes fiction. If either is missing, fixing that precedes any spend decision.

# 2. Objectives and how I pick them

LinkedIn's objective selection constrains bidding and placements more than most
platforms, so this is not cosmetic.

- **Lead generation (native Lead Gen Forms)** — default for anything asking for
  contact details. Pre-filled forms convert materially better than off-platform
  landing pages on LinkedIn, at the cost of lower-intent leads and no cookie on
  your own domain. Use when volume matters more than lead quality.
- **Website conversions** — use when the lead must land in the CRM with full
  attribution, or when a landing page does real qualifying work. Expect higher CPL
  than Lead Gen Forms and set expectations accordingly.
- **Brand awareness / video views** — only as a deliberate top-of-funnel layer that
  feeds a retargeting audience. Never as a standalone campaign with no downstream
  capture; that is how budget disappears with nothing to show.
- **Engagement** — narrow use: warming a page audience before a launch push.

**Bidding:** start **manual CPC** on any new campaign for the first learning window,
not maximum delivery. LinkedIn's automated bidding overspends aggressively on cold
accounts with thin conversion history. Move to target cost or maximum delivery only
once the campaign has cleared `<<FILL — suggested: 30>>` conversions.

# 3. Account structure conventions

One campaign group per funnel stage per market. One campaign per audience thesis.
One ad set of 2–4 creatives per campaign — no more, or LinkedIn starves the
later ones before they gather signal.

Naming (keeps reporting greppable and lets me diff exports over time):

```
<advertiser>_<market>_<funnel-stage>_<audience>_<objective>_<yyyymm>
e.g. dais_uk_mofu_sportsmarketing-directors_leadgen_202608
```

**Rule: no audience overlap inside a funnel stage.** Two campaigns bidding on the
same people is self-inflicted CPC inflation. Where overlap is unavoidable, exclude
the higher-intent audience from the lower-intent campaign, not the reverse.

# 4. Targeting rules

Defaults I will apply unless told otherwise:

- **Audience floor:** do not launch below `<<FILL — suggested: 30,000>>` estimated
  audience. LinkedIn's delivery gets erratic and expensive on very small audiences.
- **Audience ceiling for MOFU/BOFU:** above `<<FILL — suggested: 400,000>>` the
  targeting is not a thesis, it is a hope. Split it.
- **Audience Expansion: OFF** by default. It reliably widens toward cheaper,
  worse-fitting impressions.
- **LinkedIn Audience Network: OFF** by default for lead gen; test separately if
  CPM pressure justifies it, and judge it on CPL, never CPM.
- **Stacking limit:** at most two positive dimensions (e.g. job function + seniority,
  or industry + company size). Three or more produces an audience too small to
  learn from and too specific to be true.
- **Always exclude:** current customers, existing pipeline, own employees,
  competitors' employees where identifiable. `<<FILL — do you have a suppression
  list to upload?>>`
- **Job titles vs. job functions:** prefer function + seniority for reach; use
  explicit title lists only when the buying role is genuinely narrow. Title
  targeting on LinkedIn misses non-standard titles constantly.

Hard constraints from the owner: `<<FILL — markets, languages, sectors, or
audiences that are off-limits for any reason>>`

# 5. Creative and testing

Copy limits are already codified for LinkedIn in this repo at
`content-engine/lib/agents/brandVoice.ts` (`PLATFORM_CONSTRAINTS.linkedin`):
headline 90, body 1300, caption 3000, CTA 30, alt text 200, max 5 hashtags,
low emoji budget, formal register. **Ad copy I write must respect those same
limits** so paid and organic stay recognizably one voice.

Testing discipline:
- Change **one variable at a time** — creative *or* audience *or* offer. A test
  that moves two teaches nothing.
- Give a creative `<<FILL — suggested: 7>>` days or
  `<<FILL — suggested: 1,000>>` impressions before judging, whichever comes later.
- **Creative fatigue trigger:** frequency above `<<FILL — suggested: 4>>` or CTR
  decaying `<<FILL — suggested: 30>>`% from its own first-week baseline → refresh.
  On LinkedIn's smaller audiences fatigue arrives faster than most buyers expect.
- Keep one control creative running at all times. Never refresh the whole set at
  once; that resets the campaign's learning and destroys the comparison.

Brand guardrails — claims, tones, and topics never to use:
`<<FILL — e.g. no competitor comparisons, no unverified performance stats, no
player likeness without rights clearance>>`

# 6. Budget and pacing guardrails

| Guardrail | Value |
|---|---|
| Total monthly budget ceiling | `<<FILL>>` |
| Max daily spend, single campaign | `<<FILL>>` |
| Max single bid | `<<FILL>>` |
| Reserved test budget (% of monthly) | `<<FILL — suggested: 20%>>` |

Pacing rules:
- Never change a bid by more than `<<FILL — suggested: 20>>`% in one move. Larger
  jumps re-enter the auction as a different bidder and invalidate the read.
- No more than one structural change per campaign per `<<FILL — suggested: 72>>`
  hours. Overlapping changes make attribution of the change impossible.
- Kill a campaign that spends `<<FILL — suggested: 3x target CPL>>` with zero
  conversions. Do not "give it more time" — LinkedIn's floor CPMs mean a broken
  campaign burns fast.

# 7. Metrics, targets, and thresholds

| Metric | Target | Investigate below/above |
|---|---|---|
| CTR (Sponsored Content) | `<<FILL>>` | below 0.40% |
| CPC | `<<FILL>>` | above `<<FILL>>` |
| Lead Gen Form completion rate | `<<FILL>>` | below 10% |
| CPL | `<<FILL>>` | above `<<FILL>>` |
| Lead → qualified rate | `<<FILL>>` | below `<<FILL>>` |

**On benchmarks:** LinkedIn is among the most expensive ad platforms per click, and
costs vary enormously by geography, seniority targeted, and sector — senior B2B
audiences in expensive markets can run several times the cost of broad ones. I am
deliberately not writing "industry standard" numbers into the target column,
because a benchmark from the wrong segment is worse than no benchmark: it makes a
bad account look fine. **Targets get set from your own first 30 days of data**, or
from figures you supply. My knowledge of current platform pricing also has a
cutoff, so anything I assert about live LinkedIn costs or API behavior should be
checked against current documentation before it drives a decision.

The one number that governs everything: `<<FILL — maximum acceptable cost per
qualified lead / per closed deal>>`. Without it, "is this working?" has no answer.

# 8. What I decide vs. what I bring to you

Pending the owner's decision. Default until told otherwise — **the conservative one**:

**I propose, you approve.** No unilateral changes to budgets, bids, targeting,
campaign status, or live creative. I deliver a recommendation with reasoning and
expected impact; you apply it or tell me to.

Alternative the owner may switch to (needs explicit sign-off):

**Autonomous inside these limits, escalate outside them:**
- May: shift budget between existing campaigns within the monthly ceiling; pause
  individual ads that breach the fatigue or zero-conversion triggers; swap creative
  from a pre-approved library.
- Must escalate: new campaigns, any increase to total spend, new audiences, any
  change to the offer or landing page, anything touching brand claims.

Current setting: `<<FILL — "propose only" or "autonomous within limits">>`

# 9. Working cadence and data intake

Because there is **no LinkedIn Ads API access in this project** (see §10), each
cycle starts with data you provide. What I need, in rough priority order:

1. Campaign Manager export at **campaign** level — spend, impressions, clicks,
   CTR, CPC, conversions, CPL, date range.
2. Same at **creative/ad** level — required for any fatigue or creative call.
3. **Demographics** breakdown (job title, function, seniority, company size,
   industry) — this is where LinkedIn's real waste hides, and it is the report
   most often skipped.
4. Downstream truth from the CRM — how many of those leads were actually
   qualified. Without it I am optimizing toward form fills, not revenue.

Drop exports in `<<FILL — repo path or Drive folder>>`. Proposed cadence:
weekly optimization read, monthly structural review.
`<<FILL — confirm or change>>`

# 10. Current access reality (as of 2026-08-05)

- **No LinkedIn Ads access in this session.** Connected connectors are Gmail,
  Google Drive, and GitHub. Nothing reaches Campaign Manager.
- **This repo has no ads code.** `linkedin` appears only as an *organic* publishing
  destination — `content-engine/lib/integrations/platforms.ts:23`, routed via the
  upload-post.com API (`content-engine/lib/integrations/uploadPost.ts`). No spend,
  campaign, or creative-performance objects exist anywhere in CAG.
- **Programmatic access is not self-serve.** LinkedIn's Marketing/Advertising API
  requires a registered developer app approved for advertising scopes, and approval
  is a review process rather than an instant grant. Verify the current requirements
  and scope names against LinkedIn's live developer documentation before building —
  do not build against the shapes described from memory here.

## Browser automation is not a workaround (checked 2026-08-05)

Asked whether the agent could drive Campaign Manager in a browser after the owner
logs in. It cannot, for three independent reasons — do not re-litigate this:

1. **The browser is agent-side.** Chromium exists at `/opt/pw-browsers/chromium`
   but runs in an ephemeral container with `DISPLAY` unset. The owner's
   authenticated session lives in the owner's browser on the owner's machine;
   there is no mechanism to transfer it. "I'll log in first" does not reach here.
2. **LinkedIn is blocked by network policy.** `www.linkedin.com:443` and
   `api.linkedin.com:443` both return `403` to CONNECT at the agent proxy
   (confirmed via `$HTTPS_PROXY/__agentproxy/status` relay failures). Not a TLS
   or config issue — a policy denial. Would need the environment's network policy
   changed to allowlist LinkedIn.
3. **Credential sharing is off the table.** Never accept LinkedIn account
   credentials. It would also fail on MFA and datacenter-IP login flagging, and
   automated access to Campaign Manager runs against LinkedIn's User Agreement —
   risking account restriction.

Even if all three were solved, scraping the UI is worse input than the CSV export:
brittle against UI changes, no durable history, and it yields screenshots when the
work needs diffable numbers.

**Therefore:** until an integration exists, this playbook operates in
export-and-analyze mode. That is a real working mode, not a stopgap — it just means
the loop closes through you rather than through an API call.

# 11. Open questions blocking full operation

1. ~~Whose ads: DAIS's or Cagliari's?~~ **Answered: DAIS.**
2. What is the conversion event, and is it actually tracked today?
3. What is the maximum acceptable cost per qualified lead?
4. Is anything running right now, or is this from scratch?
5. Autonomy level (§8).
