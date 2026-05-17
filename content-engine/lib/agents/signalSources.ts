import fs from "fs/promises";
import path from "path";

/**
 * A "signal" is one raw input to the research agent — a single trending tag,
 * a fixture, a player narrative, an ecommerce moment, etc. Sources are
 * uniform so the agent can mix and match them and the LLM scoring pass can
 * treat them homogeneously.
 */
export interface ResearchSignal {
  sourceId: string;
  kind: "fixture" | "result" | "trending" | "stat" | "ecommerce" | "anniversary";
  title: string;
  summary: string;
  date?: string;
  tags: string[];
  entities: string[];
  raw: Record<string, unknown>;
}

export interface SignalSource {
  id: string;
  describe(): string;
  fetch(): Promise<ResearchSignal[]>;
}

const FIXTURE_DIR = path.resolve(process.cwd(), "data", "research-fixtures");

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(path.join(FIXTURE_DIR, file), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// ─── Fixtures & results ─────────────────────────────────────────────────────

interface FixturesFile {
  competition: string;
  recentResults: Array<{
    matchId: string;
    date: string;
    home: string;
    away: string;
    score: string;
    venue: string;
    highlights?: string[];
  }>;
  upcomingFixtures: Array<{
    matchId: string;
    date: string;
    home: string;
    away: string;
    venue: string;
    kickoffLocal?: string;
    tv?: string;
    rivalryNote?: string;
  }>;
  anniversaries?: Array<{ date: string; label: string; tags?: string[] }>;
}

export class FixturesAndResultsSource implements SignalSource {
  id = "fixtures-results";
  describe() {
    return "Cagliari match results and upcoming fixtures (local fixture file).";
  }
  async fetch(): Promise<ResearchSignal[]> {
    const f = await readJson<FixturesFile>("fixtures-results.json");
    if (!f) return [];
    const signals: ResearchSignal[] = [];
    for (const r of f.recentResults ?? []) {
      signals.push({
        sourceId: this.id,
        kind: "result",
        title: `${r.home} ${r.score} ${r.away}`,
        summary: (r.highlights ?? []).join(" • ") || `Result at ${r.venue}`,
        date: r.date,
        tags: ["match", "result", r.venue.toLowerCase().replace(/\s+/g, "-")],
        entities: [r.home, r.away].filter((x) => x !== "Cagliari").concat(["Cagliari"]),
        raw: r,
      });
    }
    for (const u of f.upcomingFixtures ?? []) {
      signals.push({
        sourceId: this.id,
        kind: "fixture",
        title: `${u.home} v ${u.away} — ${u.date}`,
        summary: u.rivalryNote ?? `Kick-off ${u.kickoffLocal ?? "TBD"} at ${u.venue}.`,
        date: u.date,
        tags: ["match", "fixture", u.tv?.toLowerCase() ?? "tv"],
        entities: [u.home, u.away],
        raw: u,
      });
    }
    for (const a of f.anniversaries ?? []) {
      signals.push({
        sourceId: this.id,
        kind: "anniversary",
        title: a.label,
        summary: `Heritage moment on ${a.date}.`,
        date: a.date,
        tags: ["heritage", ...(a.tags ?? [])],
        entities: ["Cagliari"],
        raw: a,
      });
    }
    return signals;
  }
}

// ─── Trending hashtags ───────────────────────────────────────────────────────

interface TrendingFile {
  region: string;
  capturedAt: string;
  topics: Array<{
    tag: string;
    volume24h: number;
    growthPct: number;
    sentiment: string;
    context: string;
  }>;
}

export class TrendingHashtagsSource implements SignalSource {
  id = "trending-hashtags";
  describe() {
    return "Italian football trending hashtags snapshot (local fixture file).";
  }
  async fetch(): Promise<ResearchSignal[]> {
    const f = await readJson<TrendingFile>("trending-hashtags.json");
    if (!f) return [];
    return (f.topics ?? []).map((t) => ({
      sourceId: this.id,
      kind: "trending",
      title: `${t.tag} (+${t.growthPct.toFixed(1)}%)`,
      summary: t.context,
      tags: [t.tag.replace(/^#/, "").toLowerCase(), t.sentiment],
      entities: [],
      raw: t,
    }));
  }
}

// ─── Player stats ────────────────────────────────────────────────────────────

interface PlayerStatsFile {
  season: string;
  updatedAt: string;
  players: Array<{
    id: string;
    name: string;
    position: string;
    apps: number;
    goals?: number;
    assists?: number;
    cleanSheets?: number;
    saves?: number;
    minutes: number;
    lastFiveForm: string[];
    narratives: string[];
    birthday?: string;
  }>;
}

export class PlayerStatsSource implements SignalSource {
  id = "player-stats";
  describe() {
    return "Recent player stats and narratives (local fixture file).";
  }
  async fetch(): Promise<ResearchSignal[]> {
    const f = await readJson<PlayerStatsFile>("player-stats.json");
    if (!f) return [];
    const out: ResearchSignal[] = [];
    for (const p of f.players ?? []) {
      out.push({
        sourceId: this.id,
        kind: "stat",
        title: `${p.name} — ${p.position}`,
        summary:
          p.narratives.join(" • ") ||
          `${p.apps} apps, ${p.goals ?? 0}G ${p.assists ?? 0}A this season.`,
        tags: ["player", p.id, p.position.toLowerCase()],
        entities: [p.name, "Cagliari"],
        raw: p,
      });
    }
    return out;
  }
}

// ─── Ecommerce calendar ──────────────────────────────────────────────────────

interface EcommerceFile {
  timezone: string;
  events: Array<{
    id: string;
    date: string;
    type: string;
    title: string;
    sponsor?: string;
    discountPct?: number;
    hook: string;
    platforms: string[];
  }>;
}

export class EcommerceCalendarSource implements SignalSource {
  id = "ecommerce-calendar";
  describe() {
    return "Upcoming product, sale and event moments (local fixture file).";
  }
  async fetch(): Promise<ResearchSignal[]> {
    const f = await readJson<EcommerceFile>("ecommerce-calendar.json");
    if (!f) return [];
    return (f.events ?? []).map((e) => ({
      sourceId: this.id,
      kind: "ecommerce",
      title: e.title,
      summary: e.hook,
      date: e.date,
      tags: ["commercial", e.type, ...(e.sponsor ? [e.sponsor.toLowerCase()] : [])],
      entities: e.sponsor ? [e.sponsor] : [],
      raw: e,
    }));
  }
}

// ─── CRM via dashboard REST ──────────────────────────────────────────────────

/**
 * Pulls a handful of high-signal endpoints from the existing Express dashboard
 * (`DASHBOARD_API_URL`). Each row becomes a `trending`/`stat` signal so the
 * scorer can incorporate live CRM data alongside the local fixtures. Failures
 * are non-fatal: the source returns an empty array so the rest of the agent
 * keeps working.
 */
export class CrmDashboardSource implements SignalSource {
  id = "crm-dashboard";
  constructor(private baseUrl: string | undefined = process.env.DASHBOARD_API_URL) {}
  describe() {
    return `CRM dashboard REST source (${this.baseUrl ?? "disabled"}).`;
  }
  async fetch(): Promise<ResearchSignal[]> {
    if (!this.baseUrl) return [];
    const tryGet = async (suffix: string): Promise<unknown> => {
      try {
        const res = await fetch(`${this.baseUrl}${suffix}`, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(2500),
        });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };
    const signals: ResearchSignal[] = [];

    const drops = (await tryGet("/api/dashboard/drops")) as
      | { data?: Array<Record<string, unknown>> }
      | null;
    const dropList = Array.isArray(drops?.data) ? drops!.data : Array.isArray(drops) ? (drops as unknown[]) : [];
    for (const d of dropList as Array<Record<string, unknown>>) {
      const name = String(d.name ?? d.title ?? "Drop");
      signals.push({
        sourceId: this.id,
        kind: "ecommerce",
        title: name,
        summary: String(d.description ?? d.note ?? "Upcoming product/content drop from CRM."),
        date: typeof d.date === "string" ? d.date : undefined,
        tags: ["crm", "drop"],
        entities: [],
        raw: d,
      });
    }

    const profiles = (await tryGet("/api/dashboard/profiles")) as
      | { data?: Array<Record<string, unknown>> }
      | null;
    const profileList = Array.isArray(profiles?.data)
      ? profiles!.data
      : Array.isArray(profiles)
        ? (profiles as unknown[])
        : [];
    for (const p of (profileList as Array<Record<string, unknown>>).slice(0, 5)) {
      const name = String(p.name ?? p.handle ?? "Profile");
      signals.push({
        sourceId: this.id,
        kind: "stat",
        title: `${name} — CRM profile`,
        summary: String(p.bio ?? p.summary ?? "Tracked profile from CRM."),
        tags: ["crm", "profile"],
        entities: [name],
        raw: p,
      });
    }

    return signals;
  }
}

/** Default signal source set used by the research agent. */
export function defaultSignalSources(): SignalSource[] {
  return [
    new FixturesAndResultsSource(),
    new TrendingHashtagsSource(),
    new PlayerStatsSource(),
    new EcommerceCalendarSource(),
    new CrmDashboardSource(),
  ];
}
