# Cagliari Calcio — Digital Strategy Platform
## Product Demo & Presentation Guide

*A complete walkthrough of the platform, built to take Cagliari Calcio's commercial and digital operations from raw data to revenue-generating, on-brand content — all in one place.*

---

## Presentation Outline

1. **Introduction — What This Platform Is**
2. **Access & Security** — Two front doors (Partners vs. Staff)
3. **The Public Strategy Dashboard** (`/`)
   - 3.1 Overview
   - 3.2 Revenue
   - 3.3 Entities (Players & Staff)
   - 3.4 Content Performance
   - 3.5 Workflows
   - 3.6 Risks & Sensitivity
   - 3.7 Global controls (Language, Theme, Platform lens)
4. **The Admin CRM Console** (`/admin`)
   - 4.1 Strategy data
   - 4.2 Commercial / CRM data
   - 4.3 Roster data
   - 4.4 Automation Center
   - 4.5 Approval Queue
   - 4.6 Player Stats Sync
   - 4.7 System tools (Audit, Users, API Console)
5. **The Player Console** (`/players`)
6. **The Match Simulator** (`/simulator`)
7. **The Content Engine** (`/ce`)
   - 7.1 Dashboard
   - 7.2 Workflow Editor (visual pipeline builder)
   - 7.3 Content Library & Review
   - 7.4 Template Gallery
   - 7.5 Schedule Calendar
   - 7.6 The AI behind it
8. **How It All Connects** — The end-to-end story
9. **Closing & Q&A**

---

## 1. Introduction — What This Platform Is

Good morning everyone. What you're looking at today is a single, unified platform built for Cagliari Calcio that brings together three things that normally live in three different tools: **commercial strategy**, **football analytics**, and **content production**. On one side, it gives our partners and executives a live view of the club's digital revenue strategy — what we're earning, where it comes from, and what we could earn if we invest more. On the other side, it gives our staff a full back-office to manage that data, and an AI-powered "content factory" that turns a moment on the pitch into ready-to-publish social posts in English and Italian. The goal of this demo is to walk through every part of the product, from the front door all the way to a finished, scheduled Instagram post.

---

## 2. Access & Security — Two Front Doors

Before we see anything, it's worth understanding how people get in, because the platform serves two very different audiences. There are **two separate, secure front doors**. The first is the **Partner door**, designed for external partners and stakeholders who should only ever *view* the strategy dashboard — they log in and get a read-only window into the numbers, nothing more. The second is the **Staff door**, for our own team, which unlocks full editing rights across the CRM, the analytics tools, and the content engine. Behind the scenes, staff accounts have three permission levels — **Admin** (full control, including managing other users), **Editor** (can create and change data but not manage users), and **Viewer** (read-only inside the back office) — so we can hand out exactly the right level of access. Sessions are protected with secure, expiring cookies and brute-force protection, and importantly, one staff login now works at *either* door, so our team never gets stuck on the wrong screen.

---

## 3. The Public Strategy Dashboard (`/`)

This is the centerpiece for partners and executives — a clean, tabbed command center that answers the question "how is our digital strategy performing?" at a glance. Let me walk through each tab.

### 3.1 Overview
The Overview tab is the executive summary. It surfaces the headline numbers a decision-maker cares about first: projected **revenue for Year 1 and Year 2**, the overall **return on investment (ROI)**, and how concentrated our **reach** is across channels. Think of this as the cover page of the strategy — if a board member only has thirty seconds, this is the screen they look at.

### 3.2 Revenue
The Revenue tab breaks the headline number down into its real-world sources. It itemizes each revenue stream — **sponsor deals**, **creator programs**, and **commerce drops** (limited merchandise releases) — so you can see exactly which activities drive the money. This turns an abstract total into a concrete, defensible plan that shows *how* the revenue is actually made.

### 3.3 Entities (Players & Staff)
This is one of the most engaging tabs. It's an interactive grid of the club's **players and staff**, and clicking any individual opens a rich drill-down profile. Each profile pulls together that person's **social media following and stats**, their **match data from FotMob**, and recent **news** — so a sponsor can instantly see the reach and relevance of, say, a specific player before attaching their brand to him. It connects the human stars of the club directly to their commercial value.

### 3.4 Content Performance
The Content tab tracks how our published posts are actually doing across every platform we care about — **Instagram, Weibo, X**, and more. It's the feedback loop: it shows which content is landing, on which platform, so the strategy can be tuned based on real performance rather than guesswork.

### 3.5 Workflows
This tab gives partners visibility into the **16 strategic workflows** that power the operation, clearly marked as either **manual** or **automated**. It's how we demonstrate that this isn't just a spreadsheet — there's an engine running behind it, and stakeholders can see which parts of the machine run themselves and which need a human hand.

### 3.6 Risks & Sensitivity
This is the tab that earns trust in the boardroom. It lays out the **financial risks** honestly, and then — this is the impressive part — it includes **interactive sensitivity sliders**. You can drag a slider to change an assumption, like the level of investment, and watch the projected ROI recalculate live. It lets a partner ask "what if we doubled the budget?" and get an immediate, visual answer.

### 3.7 Global Controls
Wrapping the whole dashboard are three controls that make it feel premium and flexible. There's a **language toggle** between **English and Italian**, a **dark/light mode** switch, and — my favorite — a **platform lens** that lets you view the *entire* dashboard through the perspective of a single channel, such as seeing every number "through an Instagram lens" or "through a China lens." It reframes the whole strategy for whichever conversation you're in.

---

## 4. The Admin CRM Console (`/admin`)

Now let's go behind the curtain. The Admin Console is where our staff actually manage all the data that the public dashboard displays. It's a complete back-office built around clean, spreadsheet-like editing screens, organized into logical groups.

### 4.1 Strategy Data
Here the team maintains the strategic backbone: the **platforms** we operate on, the **revenue streams**, the **KPI targets** we're aiming for, and the documented **risks**. Editing these directly updates what executives see on the public dashboard.

### 4.2 Commercial / CRM Data
This is the commercial heart of the system. Staff manage **brands**, **deals**, **deliverables** (what we've promised to deliver to a sponsor), **payments**, and **obligations**. In other words, it's a purpose-built CRM for the club's sponsorship business — every agreement and every payment tracked in one place.

### 4.3 Roster Data
This section manages the people: the **dashboard entities** (players and staff), their detailed **profiles**, and their **social follower** counts. This is the data that feeds those rich player drill-downs on the public side.

### 4.4 Automation Center
This is where the magic of automation is monitored. Staff can see the **health of the automated agents**, read their **logs**, and **manually trigger** any job on demand. It's mission control for the parts of the platform that run on their own.

### 4.5 Approval Queue
Because we let AI agents propose changes, we never let them act unchecked. The **Approval Queue** is where a human reviews changes that the automated agents have suggested and either **approves or rejects** them. It's the safety valve that keeps a human in charge of the automation.

### 4.6 Player Stats Sync
This tool keeps our roster data fresh by **syncing players with external data providers** like **FotMob** and **API-Football**. Staff can search for a player in the external provider, **map** them to our internal record, and pull in up-to-date stats and sparkline trends automatically.

### 4.7 System Tools
Finally, the console includes the essentials for running a serious system: a complete **audit log** that records every single change (who changed what, and when), **user management** for administrators, and an **API console** for testing the platform's data endpoints. Nothing happens in this system without a trace.

---

## 5. The Player Console (`/players`)

Switching gears from commerce to football, the Player Console is a dedicated **scouting and performance analysis** tool for our football staff. It opens with a **filterable squad overview** — a grid or table of the Cagliari squad and other Serie A clubs. Click into any player and you get a genuinely deep analytics profile: **percentile radar charts** comparing him to his positional peers, **match-by-match trend charts** for advanced metrics like expected goals and assists, **age curves** that show where he sits relative to the typical peak age for his position, and **pitch heatmaps** of his touches with the ability to compare different time windows. There's also a **scouting watchlist** where staff can "star" players to track them through the recruitment pipeline. This is a professional-grade tool that would normally require a separate analytics subscription.

---

## 6. The Match Simulator (`/simulator`)

The Match Simulator is the most interactive, "wow-factor" feature for the football side. Under the hood it runs a **Monte-Carlo simulation — 20,000 simulated matches** — based on squad ratings and expected-goals metrics to forecast a fixture's likely outcome. But it doesn't just give you a number: it includes a **live 2D pitch visualizer** that animates a 90-minute match in real time, complete with a goal-event ticker. When the match finishes, the platform generates a plain-English **narrative explaining the result** — for example, "the decisive factor was that Cagliari won the attacking-output battle." It turns cold statistics into a story anyone in the room can follow.

---

## 7. The Content Engine (`/ce`)

Now for the part that ties strategy to execution: the **Content Engine**. This is a full "content factory" that takes raw signals — a goal, a player milestone, a trending hashtag — and turns them into finished, on-brand, bilingual content ready to publish. It's seamlessly built into the same platform, so staff never leave the environment. Let me walk through its screens.

### 7.1 Dashboard
The Content Engine opens on its own dashboard showing **recent workflow runs**, items **pending approval**, and what's **scheduled** to go out. A live **activity feed** gives real-time visibility into everything the engine is doing in the background.

### 7.2 Workflow Editor — Visual Pipeline Builder
This is the standout feature. It's a **visual, drag-and-drop canvas** where staff design content pipelines by connecting nodes — much like a flowchart. You start with a **trigger** (manual, scheduled, research-driven, or a webhook), add **AI agents** (a Research agent, a Copy agent, an Image-prompt agent, a Video-prompt agent, a Translation agent), insert **logic** to split content by platform or language, attach **renderers** to produce the actual images and videos, and finish with **actions** that schedule and publish. So a single pipeline might read: *Research → Write Copy → Render Image → Schedule → Publish.* Non-technical staff can design sophisticated automation without writing a line of code.

### 7.3 Content Library & Review
Every run produces a **batch** of content — for example, a batch for "Yerry Mina's 94th-minute goal" containing an Instagram-English version, an Instagram-Italian version, a Facebook version, an X version, and a Weibo version. The review interface shows the **rendered image or video side-by-side with the generated caption and hashtags**, and from here a reviewer can **edit the copy, trigger a re-render, bulk-approve**, or hit **Publish Now**. This is the quality-control checkpoint before anything goes live.

### 7.4 Template Gallery
The engine ships with **21+ pre-built, on-brand templates** — matchday graphics, player-stat cards, quote cards, promos, newsletters — all using Cagliari's official colors and identity. Staff can pick any template and see a **live preview** rendered with sample data instantly, so they always know exactly what the output will look like.

### 7.5 Schedule Calendar
The Schedule view is a familiar **month-grid calendar** showing all planned content across every platform, with filter chips to focus on one channel at a time. Clicking any item opens a drawer to **reschedule** it — either to a specific date and time or by a quick relative offset like "+2 hours." It's the single source of truth for what's going out and when.

### 7.6 The AI Behind It
What makes all of this work is a layer of AI. **Claude (Anthropic)** powers the thinking: the **Research agent** scans signals and ranks the best content concepts, the **Copy agent** writes platform-aware captions and calls-to-action, and the **Translation agent** adapts content between English and Italian in a culturally aware way — not a literal word-swap, but preserving hashtags and proper nouns. For visuals, the engine integrates **AI image generation** (Higgsfield) for high-fidelity images and **AI video generation** (Seedance) for short 5–10 second clips perfect for Reels and TikTok. The final brand assets themselves are rendered automatically into pixel-perfect sizes for each platform — 1080×1080 for Instagram, 1600×900 for X, and so on.

---

## 8. How It All Connects — The End-to-End Story

Let me tie the whole demo together with a single story. A player scores a dramatic late goal. The Content Engine's **Research agent** picks up the signal and the moment's trending data. A **workflow** kicks off: the **Copy agent** drafts captions in English and Italian, the engine **renders** branded graphics in every platform size, and the batch lands in the **review queue**. A staff member approves it in seconds, and it's **scheduled** to publish across Instagram, X, and Weibo. Days later, the **public dashboard's Content tab** shows how that post performed, the **Revenue tab** reflects the commerce drop it drove, and a **partner** — logged in through their read-only door — sees the ROI tick upward in real time. That's the full loop: from a moment on the pitch to measurable revenue, all inside one platform.

---

## 9. Closing & Q&A

To summarize, this platform unifies three things Cagliari Calcio would normally juggle separately: a **partner-facing strategy dashboard** that makes the commercial case, a **staff back-office** that manages every deal and data point with full audit trails, and an **AI content factory** that produces and schedules on-brand, bilingual content at speed. It's secure, it keeps humans in control of the automation, and it connects football performance directly to commercial outcomes. I'm happy to dive deeper into any feature you'd like to see again — let's open it up for questions.
