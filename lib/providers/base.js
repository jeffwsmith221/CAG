// lib/providers/base.js — shared helpers for external data providers.
// Every provider client uses these to: (a) gate calls behind a configurable
// daily cap (env: <PROVIDER>_DAILY_CAP, default 100); (b) record every call
// to provider_call_log so the admin UI can show headroom; (c) apply a small
// in-process minimum interval between calls (rate-limit politeness).
const db = require('../../db/database');

const STATE = new Map(); // provider -> { lastCallMs }

function today() { return new Date().toISOString().slice(0, 10); }

function dailyCap(provider) {
  const k = `${provider.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DAILY_CAP`;
  const v = parseInt(process.env[k], 10);
  return Number.isFinite(v) && v > 0 ? v : 100;
}

function callsToday(provider) {
  const r = db.prepare(`SELECT COUNT(*) n FROM provider_call_log WHERE provider=? AND day_bucket=?`)
    .get(provider, today());
  return r.n;
}

function getQuota(provider) {
  const cap = dailyCap(provider);
  const used = callsToday(provider);
  return { provider, day: today(), cap, used, remaining: Math.max(0, cap - used) };
}

function recordCall(provider, { endpoint, status = 0, ok = false, ms = 0, error = null }) {
  db.prepare(`INSERT INTO provider_call_log (provider,endpoint,status,ok,ms,error,day_bucket)
              VALUES (?,?,?,?,?,?,?)`)
    .run(provider, endpoint || null, status, ok ? 1 : 0, ms, error ? String(error).slice(0, 500) : null, today());
}

// Throttled fetch with bounded exponential backoff + jitter on transient
// failures (network errors, 429, and 5xx). Honors the daily cap, a per-
// provider min-interval, and a request timeout. Every attempt — success or
// failure — is recorded in provider_call_log so the admin UI can show
// headroom and last-error telemetry.
//
// opts:
//   headers, minIntervalMs, timeoutMs, endpoint
//   retries        (default 3)
//   backoffBaseMs  (default 500)  — initial backoff before retry
//   backoffMaxMs   (default 8000) — cap on each individual sleep
function isTransient(status) {
  return status === 0 || status === 408 || status === 429 || (status >= 500 && status < 600);
}

async function throttledFetch(provider, url, {
  headers = {}, minIntervalMs = 250, timeoutMs = 15000, endpoint = null,
  retries = 3, backoffBaseMs = 500, backoffMaxMs = 8000,
} = {}) {
  let attempt = 0;
  // We re-check quota and re-throttle before EVERY attempt so a long
  // backoff doesn't allow piggy-backed callers to slip past the cap.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const q = getQuota(provider);
    if (q.remaining <= 0) {
      const err = new Error(`provider_quota_exhausted: ${provider} (${q.used}/${q.cap} today)`);
      err.code = 'quota_exhausted';
      throw err;
    }
    const st = STATE.get(provider) || { lastCallMs: 0 };
    const since = Date.now() - st.lastCallMs;
    if (since < minIntervalMs) await new Promise(r => setTimeout(r, minIntervalMs - since));
    st.lastCallMs = Date.now();
    STATE.set(provider, st);

    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = Date.now();
    let resp, netErr = null;
    try {
      resp = await fetch(url, { headers, signal: ctrl.signal });
    } catch (e) { netErr = e; }
    finally { clearTimeout(to); }
    const ms = Date.now() - t0;

    // Hard network error (DNS/timeout/abort).
    if (netErr) {
      recordCall(provider, { endpoint, status: 0, ok: false, ms, error: netErr.message });
      if (attempt < retries) {
        await sleepBackoff(provider, attempt, backoffBaseMs, backoffMaxMs, null);
        attempt++; continue;
      }
      throw netErr;
    }
    const ok = resp.ok;
    let body = null;
    try { body = await resp.json(); } catch { body = null; }
    recordCall(provider, {
      endpoint, status: resp.status, ok, ms,
      error: ok ? null : ((body && body.message) || `HTTP ${resp.status}`),
    });
    if (ok) return body;

    // Retry on transient HTTP statuses; honor Retry-After when present.
    if (isTransient(resp.status) && attempt < retries) {
      const retryAfter = parseRetryAfter(resp.headers && resp.headers.get && resp.headers.get('Retry-After'));
      await sleepBackoff(provider, attempt, backoffBaseMs, backoffMaxMs, retryAfter);
      attempt++; continue;
    }
    const e = new Error((body && body.message) || `HTTP ${resp.status}`);
    e.status = resp.status; e.body = body;
    throw e;
  }
}

function parseRetryAfter(v) {
  if (!v) return null;
  const secs = parseFloat(v);
  if (Number.isFinite(secs)) return Math.min(60000, Math.max(0, secs * 1000));
  const when = Date.parse(v);
  if (Number.isFinite(when)) return Math.min(60000, Math.max(0, when - Date.now()));
  return null;
}

async function sleepBackoff(provider, attempt, base, max, retryAfterMs) {
  // Honor server Retry-After when supplied; otherwise exponential w/ jitter.
  const exp = Math.min(max, base * Math.pow(2, attempt));
  const jitter = Math.floor(Math.random() * (exp / 2));
  const ms = retryAfterMs != null ? Math.min(max, retryAfterMs) : (exp + jitter);
  await new Promise(r => setTimeout(r, ms));
}

module.exports = { today, dailyCap, callsToday, getQuota, recordCall, throttledFetch };
