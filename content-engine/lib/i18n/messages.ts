/**
 * Lightweight admin-UI i18n.
 *
 * We avoid the full `next-intl` dependency because we only need a single
 * top-bar switcher and a thin set of UI strings. The active locale is
 * persisted in a cookie (`ce_locale`) so server components can read it via
 * `cookies()` and client components can read/write it via the
 * `useLocale()` hook.
 */

export type Locale = "en" | "it";

export const LOCALE_COOKIE = "ce_locale";
export const DEFAULT_LOCALE: Locale = "en";

export interface Messages {
  nav: {
    dashboard: string;
    content: string;
    schedule: string;
    workflows: string;
    templates: string;
    social: string;
    plans: string;
    signOut: string;
  };
  schedule: {
    title: string;
    subtitle: string;
    filterAll: string;
    previousMonth: string;
    nextMonth: string;
    today: string;
    monthView: string;
    weekView: string;
    noItems: string;
    open: string;
    reschedule: string;
    unschedule: string;
    approve: string;
    publishNow: string;
    saved: string;
  };
  common: {
    cancel: string;
    save: string;
    close: string;
    language: string;
    en: string;
    it: string;
  };
}

const en: Messages = {
  nav: {
    dashboard: "Dashboard",
    content: "Content",
    schedule: "Schedule",
    workflows: "Workflows",
    templates: "Templates",
    social: "Accounts",
    plans: "Plans",
    signOut: "Sign out",
  },
  schedule: {
    title: "Schedule",
    subtitle: "Month view of scheduled content. Click a dot to inspect or reschedule.",
    filterAll: "All platforms",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    today: "Today",
    monthView: "Month",
    weekView: "Week",
    noItems: "Nothing scheduled.",
    open: "Open batch",
    reschedule: "Reschedule",
    unschedule: "Unschedule",
    approve: "Approve",
    publishNow: "Publish now",
    saved: "Saved",
  },
  common: {
    cancel: "Cancel",
    save: "Save",
    close: "Close",
    language: "Language",
    en: "English",
    it: "Italian",
  },
};

const it: Messages = {
  nav: {
    dashboard: "Cruscotto",
    content: "Contenuti",
    schedule: "Calendario",
    workflows: "Flussi",
    templates: "Modelli",
    social: "Account",
    plans: "Piani",
    signOut: "Esci",
  },
  schedule: {
    title: "Calendario",
    subtitle: "Vista mensile dei contenuti programmati. Clicca un punto per visualizzare o riprogrammare.",
    filterAll: "Tutte le piattaforme",
    previousMonth: "Mese precedente",
    nextMonth: "Mese successivo",
    today: "Oggi",
    monthView: "Mese",
    weekView: "Settimana",
    noItems: "Nessun contenuto programmato.",
    open: "Apri batch",
    reschedule: "Riprogramma",
    unschedule: "Annulla programmazione",
    approve: "Approva",
    publishNow: "Pubblica ora",
    saved: "Salvato",
  },
  common: {
    cancel: "Annulla",
    save: "Salva",
    close: "Chiudi",
    language: "Lingua",
    en: "Inglese",
    it: "Italiano",
  },
};

export const MESSAGES: Record<Locale, Messages> = { en, it };

export function getMessages(locale: Locale): Messages {
  return MESSAGES[locale] ?? MESSAGES[DEFAULT_LOCALE];
}

export function isLocale(v: unknown): v is Locale {
  return v === "en" || v === "it";
}
