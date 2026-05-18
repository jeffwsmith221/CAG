"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { assetUrl } from "@/lib/asset-url";

interface Item {
  id: string;
  platform: string;
  format: string;
  language: string;
  templateId: string;
  copyText: string;
  hashtags: string | null;
  imagePath: string | null;
  videoPath: string | null;
  status: string;
  createdAt: string;
}

interface Batch {
  id: string;
  runId: string;
  concept: string;
  language: string;
  status: string;
  createdAt: string;
  items: Item[];
}

export function BatchDetail({ batch }: { batch: Batch }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(batch.items);
  const [langFilter, setLangFilter] = useState<"all" | "en" | "it">("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(
    () => (langFilter === "all" ? items : items.filter((i) => i.language === langFilter)),
    [items, langFilter],
  );

  const approvedCount = items.filter((i) => i.status === "approved" || i.status === "published").length;

  const updateItem = (id: string, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const setStatus = async (id: string, status: "approved" | "rejected" | "ready") => {
    setError(null);
    const prev = items.find((i) => i.id === id);
    if (!prev) return;
    updateItem(id, { status });
    try {
      const res = await fetch(`/ce/api/content/items/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Update failed");
    } catch (e) {
      updateItem(id, { status: prev.status });
      setError((e as Error).message);
    }
  };

  const bulkApprove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/content/batches/${batch.id}/bulk-approve`, { method: "POST" });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Bulk approve failed");
      setItems((prev) =>
        prev.map((it) =>
          it.status === "ready" || it.status === "generating" ? { ...it, status: "approved" } : it,
        ),
      );
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const downloadZip = () => {
    window.location.href = `/api/content/batches/${batch.id}/zip`;
  };

  return (
    <>
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
            Batch
          </div>
          <h1 className="mt-1 truncate text-2xl font-bold sm:text-3xl">{batch.concept}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider text-white/40">
            <span>{batch.items.length} items</span>
            <span>·</span>
            <span>{approvedCount} approved</span>
            <span>·</span>
            <span>{batch.createdAt.slice(0, 10)}</span>
            <span>·</span>
            <span>{batch.status}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-white/10">
            {(["all", "en", "it"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLangFilter(l)}
                className={`px-2.5 py-1.5 text-xs ${
                  langFilter === l ? "bg-white text-black" : "bg-[#161620] text-white/70 hover:bg-white/5"
                }`}
              >
                {l === "all" ? "ALL" : l.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={bulkApprove}
            disabled={busy}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? "…" : "✓ Bulk approve"}
          </button>
          <button
            type="button"
            onClick={downloadZip}
            disabled={approvedCount === 0}
            className="rounded-md border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/5 disabled:opacity-40"
            title={approvedCount === 0 ? "Approve items first" : "Download approved PNGs as ZIP"}
          >
            ⬇ Download ZIP
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-4 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/60">
          No items match this filter.
        </div>
      ) : (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {visible.map((item) => (
            <div key={item.id} className="mb-4 break-inside-avoid">
              <ItemCard item={item} onSetStatus={setStatus} onUpdate={updateItem} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function ItemCard({
  item,
  onSetStatus,
  onUpdate,
}: {
  item: Item;
  onSetStatus: (id: string, status: "approved" | "rejected" | "ready") => Promise<void>;
  onUpdate: (id: string, patch: Partial<Item>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [copyText, setCopyText] = useState(item.copyText);
  const [hashtags, setHashtags] = useState(item.hashtags ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (rerender: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/content/items/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ copyText, hashtags, rerender }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Save failed");
      onUpdate(item.id, {
        copyText,
        hashtags,
        imagePath: body.data.imagePath ?? item.imagePath,
      });
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const isApproved = item.status === "approved" || item.status === "published";
  const isRejected = item.status === "rejected";

  return (
    <article className="overflow-hidden rounded-lg border border-white/10 bg-[#161620]">
      <div className="relative bg-black/40">
        {item.videoPath ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={assetUrl(item.videoPath)} controls className="w-full" />
        ) : item.imagePath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`${assetUrl(item.imagePath)}?t=${encodeURIComponent(item.copyText.length)}`}
            alt={item.platform}
            className="block w-full"
          />
        ) : (
          <div className="flex h-32 items-center justify-center text-[10px] uppercase text-white/40">
            No preview
          </div>
        )}
        <div className="absolute left-2 top-2 flex items-center gap-1">
          <span className="rounded-full bg-black/60 px-2 py-0.5 text-[9px] uppercase tracking-wider text-white/80">
            {item.platform}
          </span>
          <span className="rounded-full bg-black/60 px-2 py-0.5 text-[9px] uppercase tracking-wider text-white/80">
            {item.language}
          </span>
        </div>
        <div className="absolute right-2 top-2">
          <StatusPill status={item.status} />
        </div>
      </div>

      <div className="p-3">
        {editing ? (
          <div className="space-y-2">
            <label className="block text-[10px] font-medium uppercase tracking-wider text-white/50">
              Copy
            </label>
            <textarea
              value={copyText}
              onChange={(e) => setCopyText(e.target.value)}
              className="min-h-[80px] w-full rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-xs outline-none focus:border-white/30"
            />
            <label className="block text-[10px] font-medium uppercase tracking-wider text-white/50">
              Hashtags
            </label>
            <input
              value={hashtags}
              onChange={(e) => setHashtags(e.target.value)}
              className="w-full rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-xs outline-none focus:border-white/30"
            />
            {error && <div className="text-[10px] text-red-400">{error}</div>}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => save(true)}
                className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save & re-render"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => save(false)}
                className="rounded-md border border-white/20 px-2.5 py-1 text-[11px] text-white hover:bg-white/5 disabled:opacity-50"
              >
                Save text only
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setCopyText(item.copyText);
                  setHashtags(item.hashtags ?? "");
                  setError(null);
                }}
                className="rounded-md px-2 py-1 text-[11px] text-white/50 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/90">
              {item.copyText || <span className="text-white/40">No copy</span>}
            </p>
            {item.hashtags && (
              <p className="mt-2 text-[11px] leading-snug text-sky-300/90">{item.hashtags}</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetStatus(item.id, "approved")}
                disabled={isApproved}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  isApproved
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-emerald-500 text-black hover:bg-emerald-400"
                }`}
              >
                ✓ Approve
              </button>
              <button
                type="button"
                onClick={() => onSetStatus(item.id, "rejected")}
                disabled={isRejected}
                className={`rounded-md px-2.5 py-1 text-[11px] ${
                  isRejected
                    ? "bg-red-500/20 text-red-300"
                    : "border border-white/15 text-white/80 hover:bg-white/5"
                }`}
              >
                ✕ Reject
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/5"
              >
                ✎ Edit
              </button>
              {(isApproved || isRejected) && (
                <button
                  type="button"
                  onClick={() => onSetStatus(item.id, "ready")}
                  className="ml-auto rounded-md px-2 py-1 text-[10px] text-white/40 hover:text-white"
                >
                  reset
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    generating: "bg-white/15 text-white/70",
    ready: "bg-amber-500/25 text-amber-200",
    approved: "bg-emerald-500/25 text-emerald-200",
    rejected: "bg-red-500/25 text-red-200",
    published: "bg-sky-500/25 text-sky-200",
    failed: "bg-red-500/25 text-red-200",
  };
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
        map[status] || "bg-white/10 text-white/60"
      }`}
    >
      {status}
    </span>
  );
}
