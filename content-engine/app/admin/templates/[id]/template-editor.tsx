"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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

export function TemplateEditor({ templateId }: { templateId: string }) {
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [html, setHtml] = useState<string>("");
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
      setDetail(body.data);
      setHtml(body.data.html);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [apiId]);

  useEffect(() => {
    void load();
  }, [load]);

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
        body: JSON.stringify({ html }),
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

  // Live HTML preview: render the in-editor source into an iframe via srcdoc.
  // This is a structural preview only — Puppeteer is the source of truth for
  // pixel-perfect output, surfaced via the "Test render" button.
  const livePreviewSrcDoc = useMemo(() => {
    if (!detail) return "";
    // Structural preview: substitute every `{{TOKEN}}` with a sensible
    // placeholder so the iframe doesn't issue 404s for raw Handlebars tokens
    // (e.g. `<img src="{{HERO_IMAGE_URL}}">`). Pixel-perfect output still
    // comes from the "Test render" Puppeteer path.
    const placeholders: Record<string, string> = {
      CLUB_LOGO_URL: "/assets/CAG-01.png",
      HERO_IMAGE_URL: "https://placehold.co/1080x1080/0a0a0a/ffffff/png?text=HERO",
      SPONSOR_LOGO: "https://placehold.co/240x80/0a0a0a/ffffff/png?text=SPONSOR",
      PLAYER_PHOTO_URL: "https://placehold.co/1080x1080/0a0a0a/ffffff/png?text=PLAYER",
      HEADLINE: "Headline goes here",
      SUBHEADLINE: "Subheadline goes here",
      BODY_HTML: "<p>Body content</p>",
      BODY_TEXT: "Body text",
      CTA: "Find out more",
      CTA_TEXT: "Find out more",
      CTA_URL: "#",
      HOOK_TEXT: "Hook text",
      PLAYER_NAME: "Player Name",
      PRODUCT_NAME: "Product Name",
      PRICE: "€49,90",
      SUBJECT: "Subject line",
      PREHEADER: "Preheader text",
      STATS: "—",
      HEADLINE_CN: "标题示例",
      HEADLINE_SIZE: "64px",
    };
    return html.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (full, key) =>
      placeholders[key] ?? full,
    );
  }, [html, detail]);

  if (loading) {
    return <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/50">Loading template…</div>;
  }
  if (!detail) {
    return <div className="text-sm text-red-300">{error || "Template not found"}</div>;
  }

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
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_280px]">
        <section className="rounded-lg border border-white/10 bg-[#0F0F13]">
          <div className="border-b border-white/10 px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-white/50">
            HTML
          </div>
          <textarea
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            spellCheck={false}
            className="block h-[60vh] w-full resize-none bg-transparent p-3 font-mono text-[12px] leading-relaxed text-white/90 outline-none"
          />
        </section>

        <section className="rounded-lg border border-white/10 bg-white">
          <div className="flex items-center justify-between border-b border-white/10 bg-[#161620] px-3 py-2">
            <div className="text-[10px] font-medium uppercase tracking-wider text-white/50">
              {preview ? "Test render" : "Live preview"}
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
          <div className="text-[10px] font-medium uppercase tracking-wider text-white/50">
            Variables
          </div>
          <ul className="mt-2 space-y-2">
            {(detail.variables.length ? detail.variables : detail.tokens.map((t) => ({ key: t }))).map((v: VariableSpec, i) => (
              <li key={`${v.key}-${i}`} className="rounded border border-white/5 bg-[#0F0F13] p-2">
                <div className="flex items-center gap-1.5">
                  <code className="text-[11px] font-semibold text-emerald-300">{`{{${v.key}}}`}</code>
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
                {v.description && (
                  <p className="mt-1 text-[11px] leading-snug text-white/60">{v.description}</p>
                )}
              </li>
            ))}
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
