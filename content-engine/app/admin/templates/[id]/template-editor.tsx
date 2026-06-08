"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CodeEditor } from "@/components/code-editor";

interface VariableSpec {
  key: string;
  type?: string;
  required?: boolean;
  description?: string;
  default?: unknown;
  examples?: unknown[];
}

interface TemplateDetail {
  id: string;
  name: string;
  folder: string;
  platform: string;
  width: number;
  height: number | null;
  html: string;
  variables: VariableSpec[];
  tokens: string[];
  sample: Record<string, unknown>;
  sampleLanguage: "en" | "it";
}

const COMPLEX_TYPES = new Set(["array", "object", "json"]);

function isComplexType(type?: string): boolean {
  return COMPLEX_TYPES.has((type ?? "").toLowerCase());
}

/** Auto-derived fields (e.g. HEADLINE_SIZE) shouldn't be hand-edited. */
function isAutoField(key: string): boolean {
  return key.endsWith("_SIZE");
}

export function TemplateEditor({ templateId }: { templateId: string }) {
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [html, setHtml] = useState<string>("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [language, setLanguage] = useState<"en" | "it">("en");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [renderInfo, setRenderInfo] = useState<string | null>(null);

  const apiId = encodeURIComponent(templateId.replace(/\//g, "__"));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/templates/${apiId}`);
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Failed to load");
      const data: TemplateDetail = body.data;
      setDetail(data);
      setHtml(data.html);
      setLanguage(data.sampleLanguage ?? "en");

      // Seed the editable values panel from the template's sample payload (and
      // any declared defaults). Complex values (arrays/objects) are surfaced as
      // editable JSON text.
      const fields = data.variables.length
        ? data.variables.map((v) => v.key)
        : data.tokens;
      const init: Record<string, string> = {};
      for (const key of Array.from(new Set(fields))) {
        const raw = data.sample[key];
        if (raw === undefined || raw === null) {
          init[key] = "";
        } else if (typeof raw === "object") {
          init[key] = JSON.stringify(raw, null, 2);
        } else {
          init[key] = String(raw);
        }
      }
      setValues(init);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [apiId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Build the variables payload for the server render from the editable panel,
  // coercing types so numbers/booleans/JSON arrive in the right shape.
  const buildVariables = useCallback((): Record<string, unknown> => {
    if (!detail) return {};
    const specByKey = new Map(detail.variables.map((v) => [v.key, v]));
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(values)) {
      if (isAutoField(key)) continue;
      if (raw === "") continue; // let the server fall back to the sample
      const spec = specByKey.get(key);
      const type = (spec?.type ?? "").toLowerCase();
      const trimmed = raw.trim();
      if (type === "number") {
        const n = Number(trimmed);
        out[key] = Number.isFinite(n) ? n : trimmed;
      } else if (type === "boolean") {
        // Only coerce recognised boolean literals; otherwise pass through so a
        // typo doesn't silently become `false`.
        out[key] = trimmed === "true" || trimmed === "false" ? trimmed === "true" : raw;
      } else if (isComplexType(type) || trimmed.startsWith("[") || trimmed.startsWith("{")) {
        try {
          out[key] = JSON.parse(trimmed);
        } catch {
          out[key] = raw;
        }
      } else {
        out[key] = raw;
      }
    }
    return out;
  }, [detail, values]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/ce/api/templates/${apiId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ html }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Save failed");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const testRender = async () => {
    setRendering(true);
    setError(null);
    setRenderInfo(null);
    try {
      const t0 = Date.now();
      const res = await fetch(`/ce/api/templates/${apiId}/test-render`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ html, variables: buildVariables(), language }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || "Render failed");
      setPreview(`${body.data.publicPath}?t=${Date.now()}`);
      setRenderInfo(`Rendered ${body.data.width}×${body.data.height ?? "auto"} in ${Date.now() - t0}ms`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRendering(false);
    }
  };

  // Editing the HTML or the content values makes the last server render stale,
  // so we drop it and fall back to the live (approximate) preview.
  const onHtmlChange = (next: string) => {
    setHtml(next);
    if (preview) setPreview(null);
  };
  const onValueChange = (key: string, next: string) => {
    setValues((v) => ({ ...v, [key]: next }));
    if (preview) setPreview(null);
  };

  // Live HTML preview: substitute the editable values into the source and strip
  // Handlebars block helpers so the iframe shows a clean structural preview.
  // Puppeteer ("Test render") remains the pixel-perfect source of truth.
  const livePreviewSrcDoc = useMemo(() => {
    if (!detail) return "";
    const fallbacks: Record<string, string> = {
      CLUB_LOGO_URL: "/assets/CAG-01.png",
      HERO_IMAGE_URL: "https://placehold.co/1080x1080/0a0a0a/ffffff/png?text=HERO",
      LANGUAGE: language,
      HEADLINE_SIZE: "64px",
    };
    return html
      // Drop block helpers ({{#if}}, {{/if}}, {{#each}}, {{else}}) for a cleaner
      // structural preview — they can't be evaluated client-side.
      .replace(/\{\{\s*[#/][^}]*\}\}/g, "")
      .replace(/\{\{\s*else\s*\}\}/g, "")
      // Substitute remaining simple tokens with the user's values (or fallbacks).
      .replace(/\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g, (full, key: string) => {
        const v = values[key];
        if (v !== undefined && v.trim() !== "" && !v.trim().startsWith("[") && !v.trim().startsWith("{")) {
          return v;
        }
        return fallbacks[key] ?? "";
      });
  }, [html, values, detail, language]);

  if (loading) {
    return <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/50">Loading template…</div>;
  }
  if (!detail) {
    return <div className="text-sm text-red-300">{error || "Template not found"}</div>;
  }

  const editableVars: VariableSpec[] = detail.variables.length
    ? detail.variables
    : detail.tokens.map((t) => ({ key: t }));

  return (
    <>
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
            Template
          </div>
          <h1 className="mt-1 truncate font-mono text-xl font-bold sm:text-2xl">{detail.id}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider text-white/40">
            <span>{detail.platform}</span>
            <span>·</span>
            <span>{detail.width}×{detail.height ?? "auto"}</span>
            <span>·</span>
            <span>{detail.variables.length} variables</span>
            <span>·</span>
            <Link href="/admin/templates/preview" className="text-amber-300/80 hover:text-amber-300">
              Cross-platform preview ↗
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-md border border-white/10">
            {(["en", "it"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setLanguage(l);
                  if (preview) setPreview(null);
                }}
                className={`px-2.5 py-1.5 text-[11px] font-semibold uppercase ${
                  language === l ? "bg-white/15 text-white" : "bg-transparent text-white/50"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={testRender}
            disabled={rendering}
            className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
          >
            {rendering ? "Rendering…" : "▶ Test render"}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-4 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]">
        <section className="rounded-lg border border-white/10 bg-[#0F0F13]">
          <div className="border-b border-white/10 px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-white/50">
            HTML
          </div>
          <div className="h-[60vh] overflow-auto">
            <CodeEditor value={html} onChange={onHtmlChange} minHeight="60vh" />
          </div>
        </section>

        <section className="rounded-lg border border-white/10 bg-white">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#161620] px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-white/50">
              {preview ? "Test render (exact)" : "Live preview (approx)"}
            </div>
            {renderInfo && <div className="text-[10px] text-white/40">{renderInfo}</div>}
          </div>
          <div className="h-[60vh] overflow-auto bg-checkered">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Rendered preview" className="h-auto w-full" />
            ) : (
              <iframe
                title="Live HTML preview"
                srcDoc={livePreviewSrcDoc}
                className="h-full w-full bg-white"
                sandbox=""
              />
            )}
          </div>
        </section>

        <aside className="rounded-lg border border-white/10 bg-[#161620] p-3 lg:max-h-[60vh] lg:overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="text-[10px] font-medium uppercase tracking-wider text-white/50">
              Content values
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="text-[10px] text-white/40 hover:text-white/70"
            >
              Reset
            </button>
          </div>
          <p className="mt-1 text-[10px] leading-snug text-white/40">
            Type real content, then hit Test render to see it exactly.
          </p>
          <ul className="mt-3 space-y-3">
            {editableVars.map((v, i) => {
              const auto = isAutoField(v.key);
              const complex = isComplexType(v.type) || (values[v.key]?.trim().startsWith("[") ?? false) || (values[v.key]?.trim().startsWith("{") ?? false);
              return (
                <li key={`${v.key}-${i}`}>
                  <div className="mb-1 flex items-center gap-1.5">
                    <code className="text-[11px] font-semibold text-emerald-300">{v.key}</code>
                    {v.required && (
                      <span className="rounded bg-red-500/20 px-1 text-[8px] uppercase tracking-wider text-red-300">
                        req
                      </span>
                    )}
                    {v.type && (
                      <span className="ml-auto text-[9px] uppercase tracking-wider text-white/40">
                        {v.type}
                      </span>
                    )}
                  </div>
                  {auto ? (
                    <div className="rounded border border-white/5 bg-[#0F0F13] px-2 py-1.5 text-[10px] italic text-white/30">
                      auto-calculated
                    </div>
                  ) : complex ? (
                    <textarea
                      value={values[v.key] ?? ""}
                      onChange={(e) => onValueChange(v.key, e.target.value)}
                      rows={4}
                      spellCheck={false}
                      className="w-full rounded border border-white/10 bg-[#0F0F13] px-2 py-1.5 font-mono text-[10px] text-white/90 outline-none focus:border-white/30"
                    />
                  ) : (
                    <input
                      type="text"
                      value={values[v.key] ?? ""}
                      onChange={(e) => onValueChange(v.key, e.target.value)}
                      placeholder="(uses sample)"
                      className="w-full rounded border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-[11px] text-white/90 outline-none focus:border-white/30"
                    />
                  )}
                  {v.description && (
                    <p className="mt-1 text-[10px] leading-snug text-white/40">{v.description}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <style jsx>{`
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
    </>
  );
}
