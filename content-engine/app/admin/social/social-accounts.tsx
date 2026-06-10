"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  UPLOAD_POST_PLATFORMS,
  PLATFORM_LABELS,
  PLATFORM_COLORS,
  PLATFORM_REQUIREMENTS,
  type UploadPostPlatform,
} from "@/lib/integrations/platforms";

interface Account {
  id: string;
  platform: string;
  displayName: string;
  profile: string;
  externalId: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface FormState {
  platform: UploadPostPlatform;
  displayName: string;
  profile: string;
  externalId: string;
}

const emptyForm: FormState = {
  platform: UPLOAD_POST_PLATFORMS[0],
  displayName: "",
  profile: "",
  externalId: "",
};

export function SocialAccounts({ stubMode }: { stubMode: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/ce/api/social/accounts");
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Failed to load");
      setAccounts(json.data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const requirement = PLATFORM_REQUIREMENTS[form.platform];
  const externalIdLabel = requirement?.externalIdLabel ?? null;

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/ce/api/social/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message ?? "Failed to create");
      setForm(emptyForm);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (a: Account) => {
    await fetch(`/ce/api/social/accounts/${a.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !a.active }),
    });
    await load();
  };

  const remove = async (a: Account) => {
    if (!confirm(`Remove ${a.displayName} (${PLATFORM_LABELS[a.platform as UploadPostPlatform] ?? a.platform})?`)) {
      return;
    }
    await fetch(`/ce/api/social/accounts/${a.id}`, { method: "DELETE" });
    await load();
  };

  const grouped = useMemo(() => {
    const map = new Map<string, Account[]>();
    for (const a of accounts) {
      const arr = map.get(a.platform) ?? [];
      arr.push(a);
      map.set(a.platform, arr);
    }
    return map;
  }, [accounts]);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Social Accounts</h1>
        <p className="mt-1 text-sm text-white/55">
          Connect upload-post profiles per network. Publishing routes through{" "}
          <span className="font-mono text-white/70">upload-post.com</span>.
        </p>
      </header>

      {stubMode && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <strong>Stub mode:</strong> the <span className="font-mono">DAIS01</span> API key is not
          set, so posts are recorded as stubs and never actually published. Add the key to go live.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Add form */}
      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-white/60">Add account</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs text-white/50">Platform</span>
            <select
              value={form.platform}
              onChange={(e) =>
                setForm((f) => ({ ...f, platform: e.target.value as UploadPostPlatform }))
              }
              className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
            >
              {UPLOAD_POST_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-white/50">Display name</span>
            <input
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              placeholder="Cagliari Calcio — Official"
              className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs text-white/50">
              upload-post profile <span className="text-white/30">(the “user”)</span>
            </span>
            <input
              value={form.profile}
              onChange={(e) => setForm((f) => ({ ...f, profile: e.target.value }))}
              placeholder="cagliari"
              className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
            />
          </label>
          {externalIdLabel && (
            <label className="block">
              <span className="text-xs text-white/50">{externalIdLabel}</span>
              <input
                value={form.externalId}
                onChange={(e) => setForm((f) => ({ ...f, externalId: e.target.value }))}
                placeholder={externalIdLabel}
                className="mt-1 w-full rounded-md border border-white/10 bg-[#15151b] px-3 py-2 text-sm text-white"
              />
            </label>
          )}
        </div>
        <div className="mt-4">
          <button
            type="button"
            onClick={create}
            disabled={saving || !form.displayName || !form.profile}
            className="rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Add account"}
          </button>
        </div>
      </section>

      {/* List */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-white/60">
          Connected ({accounts.length})
        </h2>
        {loading ? (
          <p className="text-sm text-white/40">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="text-sm text-white/40">No accounts connected yet.</p>
        ) : (
          <div className="space-y-4">
            {[...grouped.entries()].map(([platform, items]) => (
              <div key={platform}>
                <div className="mb-1.5 flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: (PLATFORM_COLORS as Record<string, string>)[platform] || "#888" }}
                  />
                  <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
                    {PLATFORM_LABELS[platform as UploadPostPlatform] ?? platform}
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-white/10">
                  {items.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 border-b border-white/5 bg-white/[0.02] px-4 py-3 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-white">{a.displayName}</div>
                        <div className="truncate text-xs text-white/45">
                          profile: <span className="font-mono">{a.profile}</span>
                          {a.externalId ? ` · ${a.externalId}` : ""}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleActive(a)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            a.active
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-white/10 text-white/50"
                          }`}
                        >
                          {a.active ? "Active" : "Inactive"}
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(a)}
                          className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-white/60 hover:bg-red-500/10 hover:text-red-300"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
