import { ensureBootstrapped } from "@/lib/bootstrap";

/**
 * Server-side admin layout. Its sole job is to fire-and-forget the
 * background bootstrap (cron + schedule worker) on the very first admin
 * page render in the process, so the worker is guaranteed to be ticking
 * long before any scheduled item comes due — without relying on the
 * `/api/health` probe being called.
 *
 * `ensureBootstrapped` is a singleton promise, so subsequent renders are
 * a no-op. We deliberately do NOT `await` it: the worker boot path
 * imports puppeteer/handlebars transitively, and we don't want every
 * admin page to wait on chromium to spin up before serving HTML.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  void ensureBootstrapped();
  return children;
}
