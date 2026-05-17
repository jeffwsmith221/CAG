"use client";

import { useLocale } from "@/lib/i18n/useLocale";
import type { Locale } from "@/lib/i18n/messages";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useLocale();
  const options: { value: Locale; label: string }[] = [
    { value: "en", label: "EN" },
    { value: "it", label: "IT" },
  ];
  return (
    <div
      className="flex items-center rounded-md border border-white/10 bg-[#0F0F13] p-0.5"
      role="group"
      aria-label={t.common.language}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => setLocale(o.value)}
          className={`rounded px-2 py-1 text-[10px] font-bold tracking-wider transition ${
            locale === o.value
              ? "bg-white/15 text-white"
              : "text-white/55 hover:text-white"
          }`}
          aria-pressed={locale === o.value}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
