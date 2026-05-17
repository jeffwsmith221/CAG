"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const rawNext = search.get("next");
  // Constrain `next` to internal relative paths to avoid open-redirects via
  // crafted /admin/login?next=https://evil.example links.
  const next =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : "/admin/dashboard";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/ce/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) {
        throw new Error(body?.error?.message || "Login failed");
      }
      router.push(next);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0F0F13] px-6 text-white">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-lg border border-white/10 bg-[#161620] p-6 shadow-2xl"
      >
        <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
          Cagliari Content Engine
        </div>
        <h1 className="mt-1 text-2xl font-bold">Staff login</h1>
        <p className="mt-1 text-xs text-white/50">
          Enter your username and password to access the dashboard.
        </p>
        <label className="mt-5 block text-[11px] font-medium uppercase tracking-wider text-white/70">
          Username
        </label>
        <input
          type="text"
          autoFocus
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="mt-1 w-full rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm outline-none focus:border-white/30"
        />
        <label className="mt-4 block text-[11px] font-medium uppercase tracking-wider text-white/70">
          Password
        </label>
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-md border border-white/10 bg-[#0F0F13] px-3 py-2 text-sm outline-none focus:border-white/30"
        />
        {error && (
          <div className="mt-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={busy || !password || !username}
          className="mt-5 w-full rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#0F0F13] text-white" />
      }
    >
      <LoginForm />
    </Suspense>
  );
}
