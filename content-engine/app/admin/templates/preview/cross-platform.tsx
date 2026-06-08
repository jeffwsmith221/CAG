"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

interface TemplateListItem {
  id: string;
  name: string;
  folder: string;
  platform: string;
  format: string;
  width: number;
  height: number | null;
}

interface RenderResult {
  templateId: string;
  platform?: string;
  width?: number;
  height?: number | null;
  publicPath?: string;
  error?: string;
}

// Common content fields applied across every selected template. Keys match the
// Handlebars tokens used by the templates; any template that doesn't use a key
// simply ignores it, and any key left blank falls back to that template's sample.
const COMMON_FIELDS: { key: string; label: string; type: "text" | "textarea" | "url" }[] = [
  { key: "HEADLINE", label: "Headline", type: "text" },
  { key: "SUBHEADLINE", label: "Subheadline", type: "textarea" },
  { key: "LABEL_TEXT", label: "Label / eyebrow", type: "text" },
  { key: "CTA_TEXT", label: "Call to action", type: "text" },
  { key: "HERO_IMAGE_URL", label: "Hero image URL", type: "url" },
];

export function CrossPlatformPreview() {
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [values, setValues] = useState<Record<string, string>>({});
  const [language, setLanguage] = useState<"en" | "it">("en");
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [results, setResults] = useState<RenderResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/ce/api/templates");
        const body = await res.json();
        if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Failed to load templates");
        const list: TemplateListItem[] = body.data;
        setTemplates(list);
        setSelected(new Set(list.map((t) => t.id)));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, TemplateListItem[]>();
    for (const t of templates) {
      const key = t.folder;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [templates]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleGroup = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const byId = useMemo(() => {
    const m = new Map<string, TemplateListItem>();
    for (const t of templates) m.set(t.id, t);
    return m;
  }, [templates]);

  const renderAll = useCallback(async () => {
    setRendering(true);
    setError(null);
    setInfo(null);
    try {
      const t0 = Date.now();
      const res = await fetch("/ce/api/templates/preview-all", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          variables: values,
          language,
          ids: Array.from(selected),
        }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Render failed");
      const stamp = Date.now();
      const withBust: RenderResult[] = (body.data.results as RenderResult[]).map((r) => ({
        ...r,
        publicPath: r.publicPath ? `${r.publicPath}?t=${stamp}` : r.publicPath,
      }));
      setResults(withBust);
      const okCount = withBust.filter((r) => r.publicPath && !r.error).length;
      setInfo(`Rendered ${okCount}/${withBust.length} templates in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRendering(false);
    }
  }, [values, language, selected]);

  if (loading) {
    return (
      <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/50">
        Loading templates…
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Controls */}
      <aside className="space-y-5">
        <section className="rounded-lg border border-white/10 bg-[#161620] p-4">
          <div className="mb-3 text-[10px] font-medium uppercase tracking-wider text-white/50">
            Content
          </div>
          <div className="space-y-3">
            {COMMON_FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="mb-1 block text-[11px] text-white/60">{f.label}</span>
                {f.type === "textarea" ? (
                  <textarea
                    rows={3}
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    placeholder="Leave blank to use each template's sample"
                    className="w-full rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-[12px] text-white/90 outline-none focus:border-white/30"
                  />
                ) : (
                  <input
                    type="text"
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    placeholder={f.type === "url" ? "https://… (optional)" : "Leave blank for sample"}
                    className="w-full rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-[12px] text-white/90 outline-none focus:border-white/30"
                  />
                )}
              </label>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2">
            <span className="text-[11px] text-white/60">Language</span>
            <div className="inline-flex overflow-hidden rounded-md border border-white/10">
              {(["en", "it"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLanguage(l)}
                  className={`px-3 py-1 text-[11px] font-semibold uppercase ${
                    language === l ? "bg-amber-400 text-black" : "bg-[#0F0F13] text-white/60"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={renderAll}
            disabled={rendering || selected.size === 0}
            className="mt-4 w-full rounded-md bg-amber-400 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
          >
            {rendering ? "Rendering…" : `▶ Render ${selected.size} template${selected.size === 1 ? "" : "s"}`}
          </button>
          {info && <div className="mt-2 text-[10px] text-white/40">{info}</div>}
        </section>

        <section className="rounded-lg border border-white/10 bg-[#161620] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-[10px] font-medium uppercase tracking-wider text-white/50">
              Templates ({selected.size}/{templates.length})
            </div>
            <div className="flex gap-2 text-[10px]">
              <button type="button" onClick={() => setSelected(new Set(templates.map((t) => t.id)))} className="text-white/50 hover:text-white">
                All
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="text-white/50 hover:text-white">
                None
              </button>
            </div>
          </div>
          <div className="space-y-3">
            {grouped.map(([folder, items]) => {
              const ids = items.map((i) => i.id);
              const allOn = ids.every((id) => selected.has(id));
              return (
                <div key={folder}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(ids, !allOn)}
                    className="mb-1 text-[10px] font-bold uppercase tracking-wider text-white/40 hover:text-white/70"
                  >
                    {folder}
                  </button>
                  <ul className="space-y-1">
                    {items.map((t) => (
                      <li key={t.id}>
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-white/70">
                          <input
                            type="checkbox"
                            checked={selected.has(t.id)}
                            onChange={() => toggle(t.id)}
                            className="accent-amber-400"
                          />
                          <span className="truncate">{t.name}</span>
                          <span className="ml-auto shrink-0 text-[9px] text-white/30">
                            {t.width}×{t.height ?? "auto"}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      </aside>

      {/* Results */}
      <section>
        {error && (
          <div className="mb-4 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {!results && !rendering && (
          <div className="rounded-lg border border-dashed border-white/15 bg-[#0F0F13] p-12 text-center text-sm text-white/40">
            Fill in your content on the left and hit <span className="text-white/70">Render</span> to
            see it on every platform.
          </div>
        )}
        {rendering && (
          <div className="rounded-lg border border-white/10 bg-[#161620] p-12 text-center text-sm text-white/50">
            Rendering {selected.size} templates… this can take a moment.
          </div>
        )}
        {results && !rendering && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((r) => {
              const meta = byId.get(r.templateId);
              return (
                <div key={r.templateId} className="overflow-hidden rounded-lg border border-white/10 bg-[#161620]">
                  <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-white/80">
                        {meta?.name ?? r.templateId}
                      </div>
                      <div className="text-[9px] uppercase tracking-wider text-white/40">
                        {r.platform ?? meta?.platform} · {(r.width ?? meta?.width) ?? "?"}×
                        {(r.height ?? meta?.height) ?? "auto"}
                      </div>
                    </div>
                    <Link
                      href={`/admin/templates/${encodeURIComponent(r.templateId.replace(/\//g, "__"))}`}
                      className="shrink-0 rounded bg-white/10 px-2 py-1 text-[10px] text-white/70 hover:bg-white/20"
                    >
                      Edit
                    </Link>
                  </div>
                  <div className="bg-checkered flex h-[300px] items-center justify-center overflow-auto p-2">
                    {r.error ? (
                      <div className="px-4 text-center text-[11px] text-red-300">{r.error}</div>
                    ) : r.publicPath ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.publicPath} alt={r.templateId} className="max-h-full max-w-full object-contain" />
                    ) : (
                      <div className="text-[11px] text-white/40">No output</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <style jsx global>{`
        .bg-checkered {
          background-image:
            linear-gradient(45deg, #1a1a22 25%, transparent 25%),
            linear-gradient(-45deg, #1a1a22 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, #1a1a22 75%),
            linear-gradient(-45deg, transparent 75%, #1a1a22 75%);
          background-size: 24px 24px;
          background-position: 0 0, 0 12px, 12px -12px, -12px 0;
          background-color: #0f0f13;
        }
      `}</style>
    </div>
  );
}
