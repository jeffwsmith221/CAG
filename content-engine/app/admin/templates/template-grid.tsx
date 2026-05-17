"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

interface TemplateSummary {
  id: string;
  name: string;
  folder: string;
  platform: string;
  format: string;
  width: number;
  height: number | null;
  thumbnail: string | null;
}

const PLATFORM_FILTERS = [
  { value: "", label: "All" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "email", label: "Email" },
];

const FORMAT_FILTERS = [
  { value: "", label: "All" },
  { value: "square", label: "Square" },
  { value: "story", label: "Story" },
  { value: "wide", label: "Wide" },
  { value: "email", label: "Email" },
];

export function TemplateGrid() {
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState("");
  const [format, setFormat] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch("/ce/api/templates")
      .then((r) => r.json())
      .then((b) => {
        if (cancelled) return;
        if (!b?.success) throw new Error(b?.error?.message || "Failed to load");
        setTemplates(b.data);
      })
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () =>
      templates.filter(
        (t) =>
          (!platform || t.platform.startsWith(platform)) && (!format || t.format === format),
      ),
    [templates, platform, format],
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap gap-3 rounded-lg border border-white/10 bg-[#161620] p-3">
        <FilterChips label="Platform" value={platform} options={PLATFORM_FILTERS} onChange={setPlatform} />
        <FilterChips label="Format" value={format} options={FORMAT_FILTERS} onChange={setFormat} />
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/50">
          Loading templates and rendering thumbnails…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/60">
          No templates match.
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t) => (
            <li key={t.id}>
              <Link
                href={`/admin/templates/${encodeURIComponent(t.id.replace(/\//g, "__"))}`}
                className="group block overflow-hidden rounded-lg border border-white/10 bg-[#161620] transition hover:border-white/30"
              >
                <div className="flex aspect-video items-center justify-center overflow-hidden bg-black/40">
                  {t.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.thumbnail} alt={t.id} className="h-full w-full object-contain" />
                  ) : (
                    <div className="text-[10px] uppercase text-white/30">No preview</div>
                  )}
                </div>
                <div className="p-3">
                  <div className="truncate text-sm font-semibold">{t.id}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/40">
                    <span>{t.platform}</span>
                    <span>·</span>
                    <span>
                      {t.width}×{t.height ?? "auto"}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FilterChips({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-white/50">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded px-2.5 py-1 text-xs ${
              value === o.value
                ? "bg-white text-black"
                : "bg-white/5 text-white/70 hover:bg-white/10"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
