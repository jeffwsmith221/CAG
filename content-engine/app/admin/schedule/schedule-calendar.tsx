"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/useLocale";
import { assetUrl } from "@/lib/asset-url";
import { PLATFORM_COLORS, PUBLISHABLE_PLATFORMS } from "@/lib/integrations/platforms";
import { ScheduleComposer } from "./schedule-composer";

interface ScheduleItem {
  id: string;
  batchId: string;
  concept: string | null;
  platform: string;
  format: string;
  language: string;
  templateId: string;
  copyText: string;
  imagePath: string | null;
  videoPath: string | null;
  status: string;
  scheduledFor: string | null;
  publishedAt: string | null;
}

const PLATFORMS = [...PUBLISHABLE_PLATFORMS];

const platformColor = (p: string): string =>
  (PLATFORM_COLORS as Record<string, string>)[p] || "#888";

function startOfMonth(d: Date): Date {
  const r = new Date(d);
  r.setDate(1);
  r.setHours(0, 0, 0, 0);
  return r;
}

function endOfMonth(d: Date): Date {
  const r = startOfMonth(d);
  r.setMonth(r.getMonth() + 1);
  r.setMilliseconds(-1);
  return r;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtMonth(d: Date, locale: string): string {
  return d.toLocaleDateString(locale === "it" ? "it-IT" : "en-US", {
    month: "long",
    year: "numeric",
  });
}

function buildMonthGrid(anchor: Date): Date[] {
  const start = startOfMonth(anchor);
  // Monday-first grid (Italian convention; matches most football calendars).
  const dow = (start.getDay() + 6) % 7;
  const gridStart = addDays(start, -dow);
  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(gridStart, i));
  return cells;
}

type ViewMode = "month" | "week";

function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const dow = (r.getDay() + 6) % 7; // Monday = 0
  r.setDate(r.getDate() - dow);
  r.setHours(0, 0, 0, 0);
  return r;
}

function endOfWeek(d: Date): Date {
  const r = startOfWeek(d);
  r.setDate(r.getDate() + 7);
  r.setMilliseconds(-1);
  return r;
}

export function ScheduleCalendar() {
  const { locale, t } = useLocale();
  const [view, setView] = useState<ViewMode>("month");
  const [anchor, setAnchor] = useState<Date>(() => startOfMonth(new Date()));
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<Set<string>>(new Set());
  const [drawerDate, setDrawerDate] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<ScheduleItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rangeStart = view === "month" ? startOfMonth(anchor) : startOfWeek(anchor);
      const rangeEnd = view === "month" ? endOfMonth(anchor) : endOfWeek(anchor);
      const from = ymd(rangeStart);
      const to = ymd(rangeEnd);
      const res = await fetch(`/ce/api/content/schedule?from=${from}&to=${to}`);
      const body = await res.json();
      if (!res.ok || !body.success) throw new Error(body?.error?.message || "Load failed");
      setItems(body.data as ScheduleItem[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [anchor, view]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredItems = useMemo(() => {
    if (selectedPlatforms.size === 0) return items;
    return items.filter((i) => selectedPlatforms.has(i.platform));
  }, [items, selectedPlatforms]);

  const itemsByDay = useMemo(() => {
    const m = new Map<string, ScheduleItem[]>();
    for (const item of filteredItems) {
      const ts = item.scheduledFor || item.publishedAt;
      if (!ts) continue;
      const key = ymd(new Date(ts));
      const list = m.get(key) ?? [];
      list.push(item);
      m.set(key, list);
    }
    return m;
  }, [filteredItems]);

  const grid = useMemo(() => buildMonthGrid(anchor), [anchor]);
  const todayKey = ymd(new Date());

  const togglePlatform = (p: string) => {
    setSelectedPlatforms((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const reschedule = async (item: ScheduleItem, isoDateTime: string | null) => {
    setBusy(true);
    try {
      const res = await fetch(`/ce/api/content/items/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scheduledFor: isoDateTime }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) throw new Error(body?.error?.message || "Save failed");
      setToast(t.schedule.saved);
      setTimeout(() => setToast(null), 1500);
      await load();
      setActiveItem(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const approve = async (item: ScheduleItem) => {
    setBusy(true);
    try {
      await fetch(`/ce/api/content/items/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const publishNow = async (item: ScheduleItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/ce/api/content/items/${item.id}/publish`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok || !body.success) throw new Error(body?.error?.message || "Publish failed");
      await load();
      setActiveItem(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const weekdayLabels = useMemo(() => {
    const base = new Date(2024, 0, 1); // Monday
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(base, i);
      return d.toLocaleDateString(locale === "it" ? "it-IT" : "en-US", { weekday: "short" });
    });
  }, [locale]);

  return (
    <div className="text-white">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
            {t.schedule.title}
          </div>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{t.schedule.title}</h1>
          <p className="mt-1 text-sm text-white/60">{t.schedule.subtitle}</p>
        </div>
        <ScheduleComposer onCreated={() => void load()} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setAnchor(view === "month" ? startOfMonth(new Date()) : startOfWeek(new Date()))
            }
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5"
          >
            {t.schedule.today}
          </button>
          <div
            className="flex items-center rounded-md border border-white/10 bg-[#0F0F13] p-0.5"
            role="group"
            aria-label="View mode"
          >
            {(["month", "week"] as ViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setView(m)}
                className={`rounded px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                  view === m ? "bg-white/15 text-white" : "text-white/55 hover:text-white"
                }`}
                aria-pressed={view === m}
              >
                {m === "month" ? t.schedule.monthView : t.schedule.weekView}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={t.schedule.previousMonth}
            onClick={() => {
              const d = new Date(anchor);
              if (view === "month") {
                d.setMonth(d.getMonth() - 1);
                setAnchor(startOfMonth(d));
              } else {
                d.setDate(d.getDate() - 7);
                setAnchor(startOfWeek(d));
              }
            }}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5"
          >
            ‹
          </button>
          <div className="min-w-[160px] text-center text-sm font-semibold capitalize">
            {view === "month"
              ? fmtMonth(anchor, locale)
              : `${ymd(startOfWeek(anchor))} → ${ymd(addDays(startOfWeek(anchor), 6))}`}
          </div>
          <button
            type="button"
            aria-label={t.schedule.nextMonth}
            onClick={() => {
              const d = new Date(anchor);
              if (view === "month") {
                d.setMonth(d.getMonth() + 1);
                setAnchor(startOfMonth(d));
              } else {
                d.setDate(d.getDate() + 7);
                setAnchor(startOfWeek(d));
              }
            }}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5"
          >
            ›
          </button>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedPlatforms(new Set())}
          className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
            selectedPlatforms.size === 0
              ? "bg-white/15 text-white"
              : "border border-white/10 text-white/55 hover:text-white"
          }`}
        >
          {t.schedule.filterAll}
        </button>
        {PLATFORMS.map((p) => {
          const active = selectedPlatforms.has(p);
          return (
            <button
              key={p}
              type="button"
              onClick={() => togglePlatform(p)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-white/55 hover:text-white"
              }`}
              style={active ? { borderColor: PLATFORM_COLORS[p] } : {}}
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: PLATFORM_COLORS[p] || "#888" }}
              />
              {p}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}

      {view === "week" && (
        <div className="overflow-hidden rounded-lg border border-white/10 bg-[#161620]">
          <div className="grid grid-cols-7 border-b border-white/10 bg-black/30">
            {Array.from({ length: 7 }, (_, i) => {
              const d = addDays(startOfWeek(anchor), i);
              const isToday = ymd(d) === todayKey;
              return (
                <div key={i} className="px-3 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                    {d.toLocaleDateString(locale === "it" ? "it-IT" : "en-US", { weekday: "short" })}
                  </div>
                  <div
                    className={`mt-0.5 text-sm font-semibold ${
                      isToday ? "text-emerald-300" : "text-white/85"
                    }`}
                  >
                    {d.getDate()}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: 7 }, (_, i) => {
              const d = addDays(startOfWeek(anchor), i);
              const key = ymd(d);
              const dayItems = (itemsByDay.get(key) ?? []).slice().sort((a, b) => {
                const ta = new Date(a.scheduledFor || a.publishedAt || 0).getTime();
                const tb = new Date(b.scheduledFor || b.publishedAt || 0).getTime();
                return ta - tb;
              });
              return (
                <div key={key} className="min-h-[420px] border-r border-white/5 p-2">
                  {dayItems.length === 0 && (
                    <div className="mt-4 text-center text-[10px] text-white/30">—</div>
                  )}
                  <ul className="space-y-1.5">
                    {dayItems.map((item) => {
                      const ts = new Date(item.scheduledFor || item.publishedAt || 0);
                      const hhmm = `${String(ts.getHours()).padStart(2, "0")}:${String(ts.getMinutes()).padStart(2, "0")}`;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => setActiveItem(item)}
                            className="flex w-full items-start gap-2 rounded-md border border-white/10 bg-[#0F0F13] p-2 text-left transition hover:border-white/30"
                          >
                            <span
                              className="mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full"
                              style={{ background: platformColor(item.platform) }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                                {hhmm} · {item.platform}
                                {item.status === "published" && (
                                  <span className="ml-1 text-emerald-300">●</span>
                                )}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-white/90">
                                {item.concept || item.copyText.slice(0, 50)}
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "month" && (
      <div className="overflow-hidden rounded-lg border border-white/10 bg-[#161620]">
        <div className="grid grid-cols-7 border-b border-white/10 bg-black/30">
          {weekdayLabels.map((wd) => (
            <div
              key={wd}
              className="px-2 py-2 text-[10px] font-bold uppercase tracking-wider text-white/45"
            >
              {wd}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {grid.map((d) => {
            const inMonth = d.getMonth() === anchor.getMonth();
            const key = ymd(d);
            const dayItems = itemsByDay.get(key) ?? [];
            const isToday = key === todayKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setDrawerDate(key)}
                className={`relative flex min-h-[96px] flex-col items-start gap-1 border-b border-r border-white/5 px-2 py-2 text-left transition hover:bg-white/[0.04] ${
                  inMonth ? "" : "opacity-40"
                } ${isToday ? "bg-white/[0.04]" : ""}`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      isToday ? "text-emerald-300" : inMonth ? "text-white/85" : "text-white/45"
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  {dayItems.length > 0 && (
                    <span className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                      {dayItems.length}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {dayItems.slice(0, 8).map((item) => (
                    <span
                      key={item.id}
                      title={`${item.platform} · ${(item.concept || "").slice(0, 60)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveItem(item);
                      }}
                      className={`inline-block h-2.5 w-2.5 rounded-full ${
                        item.status === "published" ? "ring-2 ring-white/30" : ""
                      }`}
                      style={{ background: platformColor(item.platform) }}
                    />
                  ))}
                  {dayItems.length > 8 && (
                    <span className="text-[9px] font-semibold text-white/45">
                      +{dayItems.length - 8}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {loading && (
        <div className="mt-3 text-xs text-white/40">Loading…</div>
      )}

      {drawerDate && (
        <DayDrawer
          date={drawerDate}
          items={(itemsByDay.get(drawerDate) ?? [])}
          onClose={() => setDrawerDate(null)}
          onItemClick={(i) => {
            setDrawerDate(null);
            setActiveItem(i);
          }}
          tMessages={t}
        />
      )}

      {activeItem && (
        <ItemDrawer
          item={activeItem}
          onClose={() => setActiveItem(null)}
          onReschedule={reschedule}
          onUnschedule={(i) => reschedule(i, null)}
          onApprove={approve}
          onPublishNow={publishNow}
          busy={busy}
          tMessages={t}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-emerald-500 px-4 py-2 text-xs font-bold text-black shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function DayDrawer({
  date,
  items,
  onClose,
  onItemClick,
  tMessages,
}: {
  date: string;
  items: ScheduleItem[];
  onClose: () => void;
  onItemClick: (i: ScheduleItem) => void;
  tMessages: ReturnType<typeof useLocale>["t"];
}) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-md overflow-y-auto bg-[#161620] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm font-bold uppercase tracking-wider text-white/70">{date}</div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-white/60 hover:bg-white/10"
            aria-label={tMessages.common.close}
          >
            ×
          </button>
        </div>
        {items.length === 0 ? (
          <div className="text-sm text-white/50">{tMessages.schedule.noItems}</div>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onItemClick(item)}
                  className="flex w-full items-center gap-3 rounded-md border border-white/10 bg-[#0F0F13] p-3 text-left hover:bg-white/[0.04]"
                >
                  <span
                    className="inline-block h-3 w-3 shrink-0 rounded-full"
                    style={{ background: platformColor(item.platform) }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">
                      {item.concept || item.copyText.slice(0, 80) || item.platform}
                    </div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-wider text-white/45">
                      {item.platform} · {item.language} · {item.status}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ItemDrawer({
  item,
  onClose,
  onReschedule,
  onUnschedule,
  onApprove,
  onPublishNow,
  busy,
  tMessages,
}: {
  item: ScheduleItem;
  onClose: () => void;
  onReschedule: (i: ScheduleItem, iso: string) => void;
  onUnschedule: (i: ScheduleItem) => void;
  onApprove: (i: ScheduleItem) => void;
  onPublishNow: (i: ScheduleItem) => void;
  busy: boolean;
  tMessages: ReturnType<typeof useLocale>["t"];
}) {
  const initialDt = item.scheduledFor
    ? new Date(item.scheduledFor).toISOString().slice(0, 16)
    : new Date(Date.now() + 30 * 60_000).toISOString().slice(0, 16);
  const [dt, setDt] = useState<string>(initialDt);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-md overflow-y-auto bg-[#161620] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ background: platformColor(item.platform) }}
            />
            <span className="text-sm font-bold uppercase tracking-wider text-white/70">
              {item.platform}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-white/60 hover:bg-white/10"
            aria-label={tMessages.common.close}
          >
            ×
          </button>
        </div>

        {item.imagePath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={assetUrl(item.imagePath)}
            alt=""
            className="mb-4 max-h-72 w-full rounded-md object-contain bg-black/40"
          />
        ) : null}

        <div className="mb-1 text-xs uppercase tracking-wider text-white/45">
          {item.language} · {item.templateId}
        </div>
        <div className="mb-3 text-sm font-medium text-white">{item.concept}</div>
        <div className="mb-4 max-h-32 overflow-y-auto rounded border border-white/5 bg-black/30 p-3 text-xs text-white/70 whitespace-pre-wrap">
          {item.copyText}
        </div>

        <div className="mb-3">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/55">
            {tMessages.schedule.reschedule}
          </label>
          <input
            type="datetime-local"
            value={dt}
            onChange={(e) => setDt(e.target.value)}
            className="w-full rounded border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-sm text-white"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onReschedule(item, new Date(dt).toISOString())}
            className="rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
          >
            {tMessages.common.save}
          </button>
          {item.scheduledFor && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onUnschedule(item)}
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/5 disabled:opacity-50"
            >
              {tMessages.schedule.unschedule}
            </button>
          )}
          {item.status === "ready" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onApprove(item)}
              className="rounded-md bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {tMessages.schedule.approve}
            </button>
          )}
          {item.status !== "published" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onPublishNow(item)}
              className="rounded-md bg-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-500/40 disabled:opacity-50"
            >
              {tMessages.schedule.publishNow}
            </button>
          )}
          <Link
            href={`/admin/content/${item.batchId}`}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/5"
          >
            {tMessages.schedule.open}
          </Link>
        </div>
      </div>
    </div>
  );
}
