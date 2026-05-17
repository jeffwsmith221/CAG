// lib/providers/social-aggregator.js — pluggable social-follower client.
// In v1 we only wire the contract; without a paid aggregator key the client
// is a clean "not configured" stub so the social-sync agent runs to
// completion and reports zero updates rather than crashing.
//
// To enable real syncing, set one of:
//   SOCIALBLADE_API_KEY — used against socialblade.com Matrix API
//   SOCIAL_AGGREGATOR_API_KEY + SOCIAL_AGGREGATOR_URL — generic JSON
// Without a key, fetchFollowers returns { code: 'provider_not_configured' }.
const base = require('./base');

const PROVIDER = 'social_aggregator';

function isConfigured() {
  return !!(process.env.SOCIALBLADE_API_KEY ||
            (process.env.SOCIAL_AGGREGATOR_API_KEY && process.env.SOCIAL_AGGREGATOR_URL));
}

async function fetchFollowers({ platform, handle }) {
  if (!isConfigured()) {
    const e = new Error('No social aggregator key configured (SOCIALBLADE_API_KEY or SOCIAL_AGGREGATOR_API_KEY).');
    e.code = 'provider_not_configured';
    throw e;
  }
  const cleanHandle = String(handle || '').replace(/^@/, '').trim();
  if (!cleanHandle) {
    const e = new Error('handle_required'); e.code = 'bad_input'; throw e;
  }
  // Generic provider path — caller endpoint must accept ?platform=&handle=
  // and return { followers, engagement_rate, delta_30d } in JSON.
  if (process.env.SOCIAL_AGGREGATOR_URL) {
    const url = `${process.env.SOCIAL_AGGREGATOR_URL.replace(/\/+$/, '')}/lookup?platform=${encodeURIComponent(platform)}&handle=${encodeURIComponent(cleanHandle)}`;
    const body = await base.throttledFetch(PROVIDER, url, {
      headers: { 'Authorization': `Bearer ${process.env.SOCIAL_AGGREGATOR_API_KEY}` },
      endpoint: '/lookup', minIntervalMs: 500,
    });
    return {
      provider: PROVIDER,
      platform,
      handle: cleanHandle,
      followers: body && Number.isFinite(+body.followers) ? +body.followers : null,
      engagement_rate: body && Number.isFinite(+body.engagement_rate) ? +body.engagement_rate : null,
      delta_30d: body && Number.isFinite(+body.delta_30d) ? +body.delta_30d : null,
      payload: body,
    };
  }
  // SocialBlade-style fallback — many endpoints, normalize to followers count.
  const url = `https://matrix.sbapis.com/b/${encodeURIComponent(platform)}/statistics?query=${encodeURIComponent(cleanHandle)}`;
  const body = await base.throttledFetch(PROVIDER, url, {
    headers: {
      'clientid':  process.env.SOCIALBLADE_CLIENT_ID || '',
      'token':     process.env.SOCIALBLADE_API_KEY,
    },
    endpoint: '/matrix/statistics', minIntervalMs: 500,
  });
  const d = body && body.data && body.data.statistics ? body.data.statistics : {};
  return {
    provider: PROVIDER,
    platform,
    handle: cleanHandle,
    followers: Number.isFinite(+d.total) ? +d.total : (Number.isFinite(+d.followers) ? +d.followers : null),
    engagement_rate: Number.isFinite(+d.engagement_rate) ? +d.engagement_rate : null,
    delta_30d: Number.isFinite(+d.growth_30) ? +d.growth_30 : null,
    payload: body,
  };
}

module.exports = {
  PROVIDER,
  isConfigured,
  fetchFollowers,
  getQuota: () => base.getQuota(PROVIDER),
};
