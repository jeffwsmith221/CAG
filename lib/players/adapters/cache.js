// Shared disk cache + retry helper for real-source player adapters.
//
// All real adapters (FBref, Understat, Transfermarkt) use this so we can:
//   - throttle network calls
//   - persist raw payloads for debugging + offline ingest
//   - record provenance (source URL, fetched_at) on every row
//
// Cache layout:
//   db/cache/players/<source>/<safe_key>.json
//
// Each cached file is { fetched_at, url, status, body } — body is the
// parsed JSON or the raw HTML text. TTL is enforced at read time.

const fs = require('fs');
const path = require('path');
const CACHE_DIR = path.join(__dirname, '..', '..', '..', 'db', 'cache', 'players');

function ensureDir(dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch {} }
function safeKey(k) { return k.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 200); }

function cachePath(source, key) {
  ensureDir(path.join(CACHE_DIR, source));
  return path.join(CACHE_DIR, source, safeKey(key) + '.json');
}

function readCache(source, key, ttlSec = 86400) {
  const p = cachePath(source, key);
  try {
    const st = fs.statSync(p);
    if ((Date.now() - st.mtimeMs) / 1000 > ttlSec) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch { return null; }
}
function writeCache(source, key, payload) {
  const p = cachePath(source, key);
  try { fs.writeFileSync(p, JSON.stringify(payload)); } catch {}
}

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  'Accept': 'text/html,application/json,application/xhtml+xml,*/*',
  'Accept-Language': 'en-US,en;q=0.9',
};

async function fetchWithCache({ source, key, url, ttlSec = 86400, parser = 'json', extraHeaders = {} }) {
  const hit = readCache(source, key, ttlSec);
  if (hit) return { ...hit, cached: true };
  let body = null, status = 0, error = null;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 20000);
    const r = await fetch(url, { headers: { ...DEFAULT_HEADERS, ...extraHeaders }, signal: ac.signal });
    clearTimeout(timer);
    status = r.status;
    const text = await r.text();
    if (parser === 'json') { try { body = JSON.parse(text); } catch { body = null; error = 'json_parse_failed'; } }
    else { body = text; }
  } catch (e) { error = e.message; }
  const payload = { fetched_at: new Date().toISOString(), url, status, body, error, cached: false };
  writeCache(source, key, payload);
  return payload;
}

module.exports = { fetchWithCache, readCache, writeCache, CACHE_DIR };
