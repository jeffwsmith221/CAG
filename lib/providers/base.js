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

// Throttled fetch that respects a per-provider min-interval, the daily cap,
// and a request timeout. Records every attempt to provider_call_log.
async function throttledFetch(provider, url, {
  headers = {}, minIntervalMs = 250, timeoutMs = 15000, endpoint = null,
} = {}) {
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
  let resp, err = null;
  try {
    resp = await fetch(url, { headers, signal: ctrl.signal });
  } catch (e) {
    err = e;
  } finally { clearTimeout(to); }
  const ms = Date.now() - t0;

  if (err) {
    recordCall(provider, { endpoint, status: 0, ok: false, ms, error: err.message });
    throw err;
  }
  const ok = resp.ok;
  let body = null;
  try { body = await resp.json(); } catch { body = null; }
  recordCall(provider, { endpoint, status: resp.status, ok, ms, error: ok ? null : (body && body.message) || `HTTP ${resp.status}` });
  if (!ok) {
    const e = new Error((body && body.message) || `HTTP ${resp.status}`);
    e.status = resp.status; e.body = body;
    throw e;
  }
  return body;
}

module.exports = { today, dailyCap, callsToday, getQuota, recordCall, throttledFetch };
