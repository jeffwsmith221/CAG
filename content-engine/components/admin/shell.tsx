"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useLocale } from "@/lib/i18n/useLocale";
import { LanguageSwitcher } from "./language-switcher";

export interface AdminShellProps {
  pendingApprovals?: number;
  children: React.ReactNode;
}

export function AdminShell({ pendingApprovals = 0, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { t } = useLocale();

  const NAV = [
    { href: "/admin/dashboard", label: t.nav.dashboard, key: "dashboard" },
    { href: "/admin/content", label: t.nav.content, key: "content" },
    { href: "/admin/schedule", label: t.nav.schedule, key: "schedule" },
    { href: "/admin/social/plans", label: t.nav.plans, key: "plans" },
    { href: "/admin/social", label: t.nav.social, key: "social" },
    { href: "/admin/workflows", label: t.nav.workflows, key: "workflows" },
    { href: "/admin/templates", label: t.nav.templates, key: "templates" },
  ];

  const logout = async () => {
    setBusy(true);
    try {
      await fetch("/ce/api/admin/auth/logout", { method: "POST" });
    } finally {
      router.push("/admin/login");
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen bg-[#0F0F13] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0F0F13]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-6">
            <Link href="/admin/dashboard" className="flex items-center gap-2 shrink-0">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: "var(--brand-red)" }} />
              <span className="text-sm font-bold tracking-tight">Content Engine</span>
            </Link>
            <nav className="flex items-center gap-1 overflow-x-auto sm:gap-2">
              {NAV.map((n) => {
                const active = pathname === n.href || pathname.startsWith(n.href + "/");
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={`relative rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                      active ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {n.label}
                    {n.key === "content" && pendingApprovals > 0 && (
                      <span className="ml-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-black">
                        {pendingApprovals > 99 ? "99+" : pendingApprovals}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={logout}
              disabled={busy}
              className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5 disabled:opacity-50"
            >
              {busy ? "…" : t.nav.signOut}
            </button>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
