"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PLATFORM_LABELS,
  PLATFORM_COLORS,
  PUBLISHABLE_PLATFORMS,
} from "@/lib/integrations/platforms";

interface PlanSummary {
  id: string;
  title: string;
  status: string;
  rationale: string | null;
  horizonDays: number;
  postCount: number;
  counts: Record<string, number>;
  createdAt: string;
}

interface PlannedPost {
  id: string;
  itemId: string | null;
  researchId: string | null;
  platform: string;
  scheduledFor: string;
  caption: string;
  hashtags: string;
  rationale: string | null;
  status: string;
  committedItemId: string | null;
  sourceItem: {
    id: string;
    platform: string;
    copyText: string;
    imagePath: string | null;
    videoPath: string | null;
    status: string;
  } | null;
}

interface PlanDetail {
  id: string;
  title: string;
  status: string;
  rationale: string | null;
  horizonDays: number;
  createdAt: string;
  posts: PlannedPost[];
}

const STATUS_COLOR: Record<string, string> = {
  proposed: "text-amber-300 bg-amber-500/10 border-amber-500/30",
  approved: "text-emerald-300 bg-emerald-500/10 border-emerald-500/30",
  rejected: "text-red-300 bg-red-500/10 border-red-500/30",
  committed: "text-sky-300 bg-sky-500/10 border-sky-500/30",
};

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function SocialPlans({ stubMode }: { stubMode: boolean }) {
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New-plan form
  const [objective, setObjective] = useState("");
  const [horizonDays, setHorizonDays] = useState(7);
  const [maxPosts, setMaxPosts] = useState(7);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/ce/api/social/plans");
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Failed to load plans");
      setPlans(json.data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`/ce/api/social/plans/${id}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Failed to load plan");
      setDetail(json.data);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const runAgent = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/ce/api/social/plan/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objective, horizonDays, maxPosts }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Agent run failed");
      setObjective("");
      await loadPlans();
      await loadDetail(json.data.planId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const patchPost = async (postId: string, body: Record<string, unknown>) => {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/social/plans/${detail.id}/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Update failed");
      await loadDetail(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const approveAll = async () => {
    if (!detail) return;
    const pending = detail.posts.filter((p) => p.status === "proposed");
    setBusy(true);
    setError(null);
    try {
      for (const p of pending) {
        const res = await fetch(`/ce/api/social/plans/${detail.id}/posts/${p.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "approved" }),
        });
        const json = await res.json();
        if (!json.success) {
          throw new Error(json.error?.message ?? `Failed to approve a post`);
        }
      }
      await loadDetail(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const commitPlan = async () => {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/social/plans/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "commit" }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Commit failed");
      await loadPlans();
      await loadDetail(detail.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const approvedCount = detail?.posts.filter((p) => p.status === "approved").length ?? 0;

  return (
    <div className="text-white">
      <header className="mb-6">
        <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
          Social Marketing
        </div>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Publishing Plans</h1>
        <p className="mt-1 text-sm text-white/60">
          The Social Marketing Agent proposes a plan; you approve posts before they hit the calendar.
        </p>
        {stubMode && (
          <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            Publishing is in <strong>stub mode</strong> (no upload-post key). Plans and commits work,
            but nothing is posted to live networks.
          </div>
        )}
      </header>

      {error && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* New plan */}
      <section className="mb-6 rounded-lg border border-white/10 bg-[#161620] p-4">
        <h2 className="mb-3 text-sm font-semibold">Generate a new plan</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-[220px] text-xs text-white/60">
            Objective
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="e.g. match-day hype, jersey drop"
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-white/60">
            Horizon (days)
            <input
              type="number"
              min={1}
              max={30}
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
              className="mt-1 w-24 rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-white/60">
            Max posts
            <input
              type="number"
              min={3}
              max={14}
              value={maxPosts}
              onChange={(e) => setMaxPosts(Number(e.target.value))}
              className="mt-1 w-24 rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm text-white"
            />
          </label>
          <button
            type="button"
            onClick={runAgent}
            disabled={busy}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
          >
            {busy ? "Working…" : "Run Agent"}
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        {/* Plan list */}
        <aside className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-white/45">Plans</h2>
          {loading ? (
            <div className="text-sm text-white/40">Loading…</div>
          ) : plans.length === 0 ? (
            <div className="text-sm text-white/40">No plans yet.</div>
          ) : (
            plans.map((p) => (
              <button
                key={p.id}
                onClick={() => void loadDetail(p.id)}
                className={`block w-full rounded-md border px-3 py-2 text-left text-sm transition ${
                  detail?.id === p.id
                    ? "border-red-500/50 bg-red-500/10"
                    : "border-white/10 bg-[#161620] hover:bg-white/5"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{p.title}</span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      STATUS_COLOR[p.status] ?? "border-white/20 text-white/60"
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-white/45">
                  {p.postCount} post(s) · {fmtDate(p.createdAt)}
                </div>
              </button>
            ))
          )}
        </aside>

        {/* Plan detail */}
        <section>
          {!detail ? (
            <div className="rounded-lg border border-white/10 bg-[#161620] p-6 text-sm text-white/40">
              Select a plan to review its posts.
            </div>
          ) : (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{detail.title}</h2>
                  {detail.rationale && (
                    <p className="mt-1 max-w-2xl text-sm text-white/55">{detail.rationale}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={approveAll}
                    disabled={busy || detail.status === "committed"}
                    className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-40"
                  >
                    Approve all
                  </button>
                  <button
                    type="button"
                    onClick={commitPlan}
                    disabled={busy || approvedCount === 0 || detail.status === "committed"}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    Commit {approvedCount > 0 ? `(${approvedCount})` : ""} to calendar
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {detail.posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    busy={busy}
                    onPatch={(body) => patchPost(post.id, body)}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function PostCard({
  post,
  busy,
  onPatch,
}: {
  post: PlannedPost;
  busy: boolean;
  onPatch: (body: Record<string, unknown>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(post.caption);
  const [hashtags, setHashtags] = useState(post.hashtags);
  const [platform, setPlatform] = useState(post.platform);
  const [scheduledFor, setScheduledFor] = useState(post.scheduledFor.slice(0, 16));

  const locked = post.status === "committed";
  const color = PLATFORM_COLORS[post.platform as keyof typeof PLATFORM_COLORS] ?? "#888";

  const saveEdit = () => {
    onPatch({
      caption,
      hashtags,
      platform,
      scheduledFor: new Date(scheduledFor).toISOString(),
    });
    setEditing(false);
  };

  return (
    <div className="rounded-lg border border-white/10 bg-[#161620] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="rounded px-2 py-0.5 text-[11px] font-bold text-white"
            style={{ backgroundColor: color }}
          >
            {PLATFORM_LABELS[post.platform as keyof typeof PLATFORM_LABELS] ?? post.platform}
          </span>
          <span className="text-xs text-white/50">{fmtDate(post.scheduledFor)}</span>
          {post.itemId && (
            <span className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/50">
              existing content
            </span>
          )}
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
            STATUS_COLOR[post.status] ?? "border-white/20 text-white/60"
          }`}
        >
          {post.status}
        </span>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm text-white"
          />
          <input
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            placeholder="#hashtags"
            className="w-full rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm text-white"
          />
          <div className="flex flex-wrap gap-2">
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-sm text-white"
            >
              {PUBLISHABLE_PLATFORMS.map((pf) => (
                <option key={pf} value={pf}>
                  {PLATFORM_LABELS[pf]}
                </option>
              ))}
            </select>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-sm text-white"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveEdit}
              disabled={busy}
              className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2 whitespace-pre-wrap text-sm text-white/85">{post.caption}</p>
          {post.hashtags && <p className="mt-1 text-xs text-sky-300/80">{post.hashtags}</p>}
          {post.rationale && (
            <p className="mt-2 text-[11px] italic text-white/40">{post.rationale}</p>
          )}
          {!locked && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onPatch({ status: "approved" })}
                disabled={busy || post.status === "approved"}
                className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-40"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => onPatch({ status: "rejected" })}
                disabled={busy || post.status === "rejected"}
                className="rounded-md border border-red-500/40 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/10 disabled:opacity-40"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                disabled={busy}
                className="rounded-md border border-white/15 px-2.5 py-1 text-xs text-white/70 hover:bg-white/5 disabled:opacity-40"
              >
                Edit
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
