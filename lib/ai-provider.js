// lib/ai-provider.js — single abstraction for LLM calls. Reads OPENAI_API_KEY
// from the platform secret store. Never logs the key. Designed so the rest of
// the system fails clearly when no key is configured (no silent fallbacks).
const DEFAULT_MODEL           = process.env.AI_MODEL           || 'gpt-4o-mini';
const DEFAULT_EMBEDDING_MODEL = process.env.AI_EMBEDDING_MODEL || 'text-embedding-3-small';
const OPENAI_CHAT_URL      = 'https://api.openai.com/v1/chat/completions';
const OPENAI_EMBEDDING_URL = 'https://api.openai.com/v1/embeddings';

// Approximate $/1K tokens for cost tracking. Underestimates are fine — this is
// for operational visibility, not billing accuracy.
const PRICING = {
  'gpt-4o-mini':            { in: 0.00015, out: 0.0006 },
  'gpt-4o':                 { in: 0.0025,  out: 0.01   },
  'gpt-4.1-mini':           { in: 0.0004,  out: 0.0016 },
  'text-embedding-3-small': { in: 0.00002, out: 0      },
  'text-embedding-3-large': { in: 0.00013, out: 0      },
};

function isConfigured() {
  return !!process.env.OPENAI_API_KEY;
}

function estimateCost(model, tokensIn, tokensOut) {
  const p = PRICING[model] || PRICING[DEFAULT_MODEL];
  return ((tokensIn / 1000) * p.in) + ((tokensOut / 1000) * p.out);
}

// Chat completion. opts: { system, user, messages, model, jsonSchema, temperature, maxTokens }
async function chat(opts = {}) {
  if (!isConfigured()) {
    const err = new Error('OPENAI_API_KEY not configured. Set it in platform secrets to enable AI agents.');
    err.code = 'ai_not_configured';
    throw err;
  }
  const model = opts.model || DEFAULT_MODEL;
  const messages = opts.messages || [
    ...(opts.system ? [{ role: 'system', content: opts.system }] : []),
    { role: 'user', content: opts.user || '' },
  ];

  const body = {
    model,
    messages,
    temperature: opts.temperature ?? 0.4,
    max_tokens:  opts.maxTokens ?? 1200,
  };
  if (opts.jsonSchema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: { name: opts.jsonSchema.name || 'output', schema: opts.jsonSchema, strict: false },
    };
  } else if (opts.json) {
    body.response_format = { type: 'json_object' };
  }

  const data = await postJson(OPENAI_CHAT_URL, body, opts.timeoutMs ?? 60000);
  const text     = data.choices?.[0]?.message?.content || '';
  const usage    = data.usage || {};
  const tokensIn  = usage.prompt_tokens     || 0;
  const tokensOut = usage.completion_tokens || 0;
  return {
    text,
    parsed: opts.json || opts.jsonSchema ? safeJson(text) : null,
    model,
    tokensIn,
    tokensOut,
    costUsd: estimateCost(model, tokensIn, tokensOut),
    raw: data,
  };
}

function safeJson(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch {}
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// Shared HTTP helper so chat + embeddings + future endpoints share auth,
// timeout, and error-shape handling.
async function postJson(url, body, timeoutMs = 60000) {
  if (!isConfigured()) {
    const err = new Error('OPENAI_API_KEY not configured. Set it in platform secrets to enable AI agents.');
    err.code = 'ai_not_configured';
    throw err;
  }
  const ctrl = new AbortController();
  const to   = setTimeout(() => ctrl.abort(), timeoutMs);
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(to);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data?.error?.message || `OpenAI HTTP ${r.status}`;
    const err = new Error(msg); err.status = r.status; err.code = 'ai_http_error';
    throw err;
  }
  return data;
}

// Embeddings. opts: { input: string|string[], model? }
// Returns { vectors, model, tokensIn, tokensOut: 0, costUsd, raw } — same
// usage/cost shape as chat() so callers can record runs uniformly.
async function embed(opts = {}) {
  const model = opts.model || DEFAULT_EMBEDDING_MODEL;
  const input = Array.isArray(opts.input) ? opts.input : [opts.input || ''];
  if (!input.length || input.some(s => typeof s !== 'string')) {
    throw new Error('embed: input must be a string or array of strings');
  }
  const data = await postJson(OPENAI_EMBEDDING_URL, { model, input }, opts.timeoutMs ?? 30000);
  const vectors  = (data.data || []).map(d => d.embedding);
  const usage    = data.usage || {};
  const tokensIn = usage.prompt_tokens || usage.total_tokens || 0;
  return {
    vectors,
    model,
    tokensIn,
    tokensOut: 0,
    costUsd: estimateCost(model, tokensIn, 0),
    raw: data,
  };
}

// Convenience wrapper that pairs chat() with a JSON-shape contract from
// lib/contract.js, so callers get a uniform "structured output" surface.
async function structured(opts = {}) {
  const r = await chat({ ...opts, json: true });
  if (opts.outputSchema) {
    const { validate } = require('./contract');
    const errs = validate(r.parsed, opts.outputSchema, 'output');
    if (errs.length) {
      const err = new Error('structured_output_invalid: ' + errs.join('; '));
      err.code = 'ai_output_invalid'; err.validationErrors = errs;
      throw err;
    }
  }
  return r;
}

module.exports = {
  chat, embed, structured,
  isConfigured, estimateCost,
  DEFAULT_MODEL, DEFAULT_EMBEDDING_MODEL,
};
