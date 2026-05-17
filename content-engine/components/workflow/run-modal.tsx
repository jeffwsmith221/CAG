"use client";

import { useState } from "react";

const PLATFORM_OPTIONS = [
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X / Twitter" },
  { value: "weibo", label: "Weibo" },
  { value: "email", label: "Email" },
];

const LANGUAGE_OPTIONS: { value: "en" | "it"; label: string }[] = [
  { value: "en", label: "English" },
  { value: "it", label: "Italian" },
];

export interface RunModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: {
    concept: string;
    platforms: string[];
    languages: ("en" | "it")[];
  }) => Promise<void>;
}

export function RunModal({ open, onClose, onSubmit }: RunModalProps) {
  const [concept, setConcept] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["instagram"]);
  const [languages, setLanguages] = useState<("en" | "it")[]>(["en", "it"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const togglePlatform = (v: string) =>
    setPlatforms((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  const toggleLanguage = (v: "en" | "it") =>
    setLanguages((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));

  const valid =
    concept.trim().length > 0 && platforms.length > 0 && languages.length > 0;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        concept: concept.trim(),
        platforms,
        languages,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={() => !busy && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[480px] max-w-[92vw] rounded-lg border border-white/10 bg-[#0F0F13] p-5 text-white shadow-2xl"
      >
        <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
          Run Workflow
        </div>
        <h2 className="mt-1 text-lg font-semibold">New content batch</h2>
        <p className="mt-0.5 text-xs text-white/50">
          Describe the concept and pick which platforms and languages to generate.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-white/70">
              Concept
            </label>
            <textarea
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="e.g. Match day vs Juventus — hero player Lapadula"
              className="min-h-[80px] w-full rounded-md border border-white/10 bg-[#161620] px-3 py-2 text-sm outline-none focus:border-white/30"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-white/70">
              Platforms
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORM_OPTIONS.map((p) => {
                const on = platforms.includes(p.value);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => togglePlatform(p.value)}
                    className={`rounded px-2.5 py-1 text-xs ${on ? "bg-white text-black" : "bg-white/5 text-white/70 hover:bg-white/10"}`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-white/70">
              Languages
            </label>
            <div className="flex gap-1.5">
              {LANGUAGE_OPTIONS.map((l) => {
                const on = languages.includes(l.value);
                return (
                  <button
                    key={l.value}
                    type="button"
                    onClick={() => toggleLanguage(l.value)}
                    className={`rounded px-2.5 py-1 text-xs ${on ? "bg-white text-black" : "bg-white/5 text-white/70 hover:bg-white/10"}`}
                  >
                    {l.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!valid || busy}
            onClick={submit}
            className="rounded-md bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? "Starting…" : "▶ Run"}
          </button>
        </div>
      </div>
    </div>
  );
}
