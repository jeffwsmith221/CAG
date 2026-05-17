/**
 * Instrumentation hook is intentionally a no-op.
 *
 * Next.js 14 compiles `instrumentation.ts` for both the Node.js AND edge
 * runtimes, and webpack statically walks `await import(...)` calls when
 * building the edge bundle. Any chain through `bootstrap → cron →
 * handlers → puppeteer/handlebars/integrations` therefore explodes with
 * "Module not found: 'fs'/'path'/'crypto'" in the edge build, even when
 * the runtime branch is guarded with `process.env.NEXT_RUNTIME`.
 *
 * Bootstrap lives in `lib/bootstrap.ts` and is invoked from server-only
 * Node-runtime entry points that the admin/API surface always traverses:
 *   - `app/admin/layout.tsx` (every admin page render)
 *   - `app/api/health/route.ts` (probes + warm-up)
 *   - `app/api/content/batches/route.ts` (admin content list)
 *   - `app/api/content/schedule/route.ts` (admin calendar)
 * Each call is a no-op after the first because `ensureBootstrapped` is a
 * singleton promise.
 */
export async function register(): Promise<void> {
  // intentionally empty — see comment above
}
