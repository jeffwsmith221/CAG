"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  type Locale,
  type Messages,
  getMessages,
  isLocale,
} from "./messages";

function readLocale(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const m = document.cookie.match(
    new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]+)`),
  );
  const v = m ? decodeURIComponent(m[1]) : "";
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

function writeLocale(locale: Locale): void {
  if (typeof document === "undefined") return;
  // 1 year. Path=/ so all admin pages read the same value.
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function useLocale(): {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: Messages;
} {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    setLocaleState(readLocale());
  }, []);

  const setLocale = useCallback((l: Locale) => {
    writeLocale(l);
    setLocaleState(l);
    // Some server components depend on the locale cookie — refresh so they
    // re-render with the new strings.
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ce-locale-change", { detail: l }));
    }
  }, []);

  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (isLocale(detail)) setLocaleState(detail);
    };
    window.addEventListener("ce-locale-change", onChange);
    return () => window.removeEventListener("ce-locale-change", onChange);
  }, []);

  return { locale, setLocale, t: getMessages(locale) };
}
