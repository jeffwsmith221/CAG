"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/lib/i18n/useLocale";

interface BatchSummary {
  id: string;
  concept: string;
  language: string;
  status: string;
  createdAt: string;
  itemCount: number;
  approvedCount: number;
  thumbs: {
    id: string;
    imagePath: string | null;
    videoPath: string | null;
    platform: string;
    status: string;
  }[];
}

const PLATFORM_OPTIONS = ["", "instagram", "tiktok", "facebook", "x", "weibo", "email", "video"];
const LANGUAGE_OPTIONS = ["", "en", "it", "both"];
const STATUS_OPTIONS = ["", "draft", "review", "approved", "published"];
const ITEM_STATUS_OPTIONS = ["", "ready", "approved", "rejected", "published"];

export function ContentList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useLocale();
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState(() => searchParams.get("platform") ?? "");
  // Default the language filter to the active admin locale (EN/IT). If the
  // URL already specifies one, it wins. Reviewers usually want to see the
  // language they're working in first; they can still flip to "All" or the
  // other locale via the dropdown.
  const [language, setLanguage] = useState(
    () => searchParams.get("language") ?? (locale === "it" ? "it" : "en"),
  );
  // Keep the language filter in sync when the user flips the top-bar
  // switcher, unless the user has explicitly overridden it via the URL.
  useEffect(() => {
    const urlLang = searchParams.get("language");
    if (urlLang) return;
    const target = locale === "it" ? "it" : "en";
    setLanguage((prev) => (prev === "en" || prev === "it" || prev === "" ? target : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [itemStatus, setItemStatus] = useState(() => searchParams.get("itemStatus") ?? "");
  const [from, setFrom] = useState(() => searchParams.get("from") ?? "");
  const [to, setTo] = useState(() => searchParams.get("to") ?? "");

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (platform) p.set("platform", platform);
    if (language) p.set("language", language);
    if (status) p.set("status", status);
    if (itemStatus) p.set("itemStatus", itemStatus);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    return p.toString();
  }, [platform, language, status, itemStatus, from, to]);

  // Keep the URL in sync with the active filters so deep links work.
  useEffect(() => {
    const current = searchParams.toString();
    if (current === qs) return;
    router.replace(qs ? `/admin/content?${qs}` : "/admin/content", { scroll: false });
  }, [qs, router, searchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/ce/api/content/batches${qs ? `?${qs}` : ""}`)
      .then((r) => r.json())
      .then((body) => {
        if (cancelled) return;
        if (!body?.success) throw new Error(body?.error?.message || "Failed to load");
        setBatches(body.data);
      })
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [qs]);

  return (
    <>
      <div className="mb-5 grid gap-2 rounded-lg border border-white/10 bg-[#161620] p-3 sm:grid-cols-2 lg:grid-cols-6">
        <FilterSelect label="Platform" value={platform} options={PLATFORM_OPTIONS} onChange={setPlatform} />
        <FilterSelect label="Language" value={language} options={LANGUAGE_OPTIONS} onChange={setLanguage} />
        <FilterSelect label="Batch status" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <FilterSelect
          label="Item status"
          value={itemStatus}
          options={ITEM_STATUS_OPTIONS}
          onChange={setItemStatus}
          optionLabels={{ ready: "pending approval" }}
        />
        <FilterDate label="From" value={from} onChange={setFrom} />
        <FilterDate label="To" value={to} onChange={setTo} />
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/50">
          Loading batches…
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center text-sm text-white/60">
          No batches match these filters.
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {batches.map((b) => (
            <li key={b.id}>
              <Link
                href={`/admin/content/${b.id}`}
                className="group block rounded-lg border border-white/10 bg-[#161620] p-3 transition hover:border-white/30"
              >
                <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-md bg-black/40">
                  {Array.from({ length: 6 }).map((_, i) => {
                    const t = b.thumbs[i];
                    if (!t) return <div key={i} className="aspect-square bg-white/[0.02]" />;
                    if (t.imagePath) {
                      return (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={i}
                          src={t.imagePath}
                          alt=""
                          className="aspect-square w-full object-cover"
                        />
                      );
                    }
                    return (
                      <div
                        key={i}
                        className="flex aspect-square items-center justify-center bg-white/[0.03] text-[9px] uppercase text-white/30"
                      >
                        {t.videoPath ? "▶ Video" : t.platform}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{b.concept}</div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-wider text-white/40">
                      {b.itemCount} items · {b.approvedCount} approved ·{" "}
                      {b.createdAt.slice(0, 10)}
                    </div>
                  </div>
                  <StatusPill status={b.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  optionLabels,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  optionLabels?: Record<string, string>;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-white/50">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-xs text-white outline-none focus:border-white/30"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o ? (optionLabels?.[o] ?? o) : "All"}
          </option>
        ))}
      </select>
    </label>
  );
}

function FilterDate({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-wider text-white/50">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-white/10 bg-[#0F0F13] px-2 py-1.5 text-xs text-white outline-none focus:border-white/30"
      />
    </label>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: "bg-white/10 text-white/60",
    review: "bg-amber-500/20 text-amber-300",
    approved: "bg-emerald-500/20 text-emerald-300",
    published: "bg-sky-500/20 text-sky-300",
  };
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
        map[status] || "bg-white/10 text-white/60"
      }`}
    >
      {status}
    </span>
  );
}
