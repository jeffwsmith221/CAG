"use client";

import { useState } from "react";
import {
  PUBLISHABLE_PLATFORMS,
  PLATFORM_LABELS,
  type PublishablePlatform,
} from "@/lib/integrations/platforms";

const LANGS = [
  { value: "en", label: "English" },
  { value: "it", label: "Italian" },
];

/**
 * Lightweight composer: create a brand-new post and either save it for review
 * or schedule it directly. Lives above the calendar on the schedule page.
 */
export function ScheduleComposer({ onCreated }: { onCreated?: () => void }) {
  const [open, setOpen] = useState(false);
  const [platforms, setPlatforms] = useState<PublishablePlatform[]>([
    PUBLISHABLE_PLATFORMS[0],
  ]);
  const [language, setLanguage] = useState("en");
  const [copyText, setCopyText] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [imagePath, setImagePath] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [approved, setApproved] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const reset = () => {
    setCopyText("");
    setHashtags("");
    setImagePath("");
    setScheduledFor("");
  };

  const togglePlatform = (p: PublishablePlatform) => {
    setPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p],
    );
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    setOkMsg(null);
    try {
      if (platforms.length === 0) throw new Error("Select at least one platform");
      const res = await fetch("/ce/api/content/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platforms,
          language,
          copyText,
          hashtags,
          imagePath: imagePath || null,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
          status: approved ? "approved" : "ready",
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Failed to create");
      const n = json.data?.created?.length ?? 1;
      setOkMsg(`Created ${n} post${n === 1 ? "" : "s"}.`);
      reset();
      onCreated?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-white/10 bg-white/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-3 text-left"
      >
        <span className="text-sm font-semibold">+ Compose a post</span>
        <span className="text-white/40">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="border-t border-white/10 p-5">
          {error && (
            <div className="mb-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {error}
            </div>
          )}
          {okMsg && (
            <div className="mb-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
              {okMsg}
            </div>
          )}
          <div className="grid gap-4">
            <div className="block">
              <span className="text-xs text-white/50">
                Target platforms ({platforms.length} selected)
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {PUBLISHABLE_PLATFORMS.map((p) => {
                  const on = platforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(p)}
                      className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                        on
                          ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                          : "border-white/10 bg-[#15151b] text-white/60 hover:bg-white/5"
                      }`}
                    >
                      {PLATFORM_LABELS[p]}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block sm:max-w-xs">
              <span className="text-xs text-white/50">Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
              >
                {LANGS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 block">
            <span className="text-xs text-white/50">Caption</span>
            <textarea
              value={copyText}
              onChange={(e) => setCopyText(e.target.value)}
              rows={3}
              placeholder="Forza Casteddu! …"
              className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
            />
          </label>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-white/50">Hashtags</span>
              <input
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#CagliariCalcio #ForzaCasteddu"
                className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs text-white/50">Media path (optional)</span>
              <input
                value={imagePath}
                onChange={(e) => setImagePath(e.target.value)}
                placeholder="/generated/…/image.png"
                className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="text-xs text-white/50">Schedule for (optional)</span>
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="mt-1 rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm text-white/70">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
              />
              Approved (auto-publish when due)
            </label>
            <button
              type="button"
              onClick={submit}
              disabled={saving || !copyText}
              className="ml-auto rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Create post"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
