// CHG-192 Kick live checker for the Featured rows (used by lib/featured.js).
// Question answered: "is this Kick channel live right now?" for the channels that are a `kick` place with "liveCheck": true in the
// Featured roster. (Not Featured does not use it.)
// Two interchangeable methods, picked once at start-up:
//   public   (default, NO credentials): GET https://kick.com/api/v2/channels/<slug>, one request per channel (a handful of channels,
//            a few at a time). The channel is live only when the answer has livestream.is_live === true; "livestream": null means offline.
//            This is the endpoint Kick's own website uses; it is not a documented API, and Kick sits behind Cloudflare, which may
//            refuse some server addresses. If it does, every answer is an HTTP error and the check fails closed (nobody shows live on Kick).
//   official: used instead when BOTH KICK_CLIENT_ID and KICK_CLIENT_SECRET are set (a free app made at kick.com/settings/developer).
//            Gets an app access token (client-credentials at id.kick.com, cached until just before it expires) and calls
//            GET https://api.kick.com/public/v1/channels?slug=a&slug=b... (up to 50 per request); live = data[].stream.is_live === true.
//            Nothing needs to change in the roster or the card to switch; set the two env vars and restart.
// Fails closed: a channel whose answer is an error, timeout, non-200, oversize body, non-JSON, or an unexpected shape is "not live"
// (and logged without any body). If EVERY channel fails, check() throws, and the caller shows all Kick channels as not live for that
// cycle. The checker never returns a guess.
// Only the live yes/no is read. No stream title, viewer count, thumbnail or image is requested, stored or served, so nothing is
// hotlinked from Kick. Secrets are never logged.
const PUBLIC_URL = 'https://kick.com/api/v2/channels/';
const TOKEN_URL = 'https://id.kick.com/oauth/token';
const OFFICIAL_URL = 'https://api.kick.com/public/v1/channels';
const SLUG_RE = /^[A-Za-z0-9_-]{3,25}$/;
const CHANNEL_URL_RE = /^https:\/\/kick\.com\/([A-Za-z0-9_-]{3,25})$/;
// Kick site paths that look like channel names but are not channels.
const RESERVED = new Set(['categories', 'category', 'browse', 'following', 'search', 'dashboard', 'settings', 'terms-of-service', 'privacy-policy', 'community-guidelines', 'help', 'about', 'video', 'videos', 'clips', 'clip', 'emotes', 'api', 'login', 'signup', 'support', 'store']);
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_BODY = 2 * 1024 * 1024;
const OFFICIAL_BATCH = 50;
const PUBLIC_PARALLEL = 4;
const UA = 'EaglesNest-Featured/1.0 (+https://chat.afirstflag.com; cached 2 min)';

// "https://kick.com/asmongold" -> "asmongold" (lower case); anything else -> null.
function slugFromUrl(u) {
  const m = typeof u === 'string' ? CHANNEL_URL_RE.exec(u) : null;
  return m && !RESERVED.has(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
}

function cleanSlugs(slugs) {
  const out = [];
  for (const s of Array.isArray(slugs) ? slugs : []) {
    if (typeof s !== 'string' || !SLUG_RE.test(s)) throw new Error('kick: bad slug');
    const v = s.toLowerCase();
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

// body = parsed JSON from the public channel endpoint. Returns true/false. Throws unless the shape is the expected one.
function parsePublic(body, slug) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('kick public: no data');
  if (typeof body.slug !== 'string' || body.slug.toLowerCase() !== slug) throw new Error('kick public: wrong channel');
  if (!('livestream' in body)) throw new Error('kick public: format changed');
  const ls = body.livestream;
  if (ls === null) return false;
  if (typeof ls !== 'object' || Array.isArray(ls) || typeof ls.is_live !== 'boolean') throw new Error('kick public: format changed');
  return ls.is_live === true;
}

// body = parsed JSON from the official /public/v1/channels. Returns Map(slug -> boolean). A requested slug that is not in
// the answer (no such channel) is not live. Throws on an unexpected shape.
function parseOfficial(body, slugs) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.data)) throw new Error('kick official: no data');
  const live = new Map();
  for (const ch of body.data) {
    if (!ch || typeof ch !== 'object' || typeof ch.slug !== 'string') throw new Error('kick official: format changed');
    const s = ch.stream;
    if (s !== null && s !== undefined && (typeof s !== 'object' || Array.isArray(s))) throw new Error('kick official: format changed');
    live.set(ch.slug.toLowerCase(), !!(s && s.is_live === true));
  }
  return new Map(slugs.map((s) => [s, live.get(s) === true]));
}

async function request(fetchImpl, url, init, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  if (typeof t.unref === 'function') t.unref();
  try {
    const r = await fetchImpl(url, { ...init, signal: ctl.signal, redirect: 'error' });
    if (!r.ok) throw new Error('http_' + r.status);
    const txt = await r.text();
    if (txt.length > MAX_BODY) throw new Error('too_big');
    try { return JSON.parse(txt); } catch (e) { throw new Error('not_json'); }
  } finally { clearTimeout(t); }
}

function createKickChecker(opts = {}) {
  const fetchImpl = opts.fetch || globalThis.fetch;
  const timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const now = opts.now || Date.now;
  const env = opts.env || process.env;
  const warn = opts.warn || ((m) => console.warn(m));
  const id = typeof env.KICK_CLIENT_ID === 'string' ? env.KICK_CLIENT_ID.trim() : '';
  const secret = typeof env.KICK_CLIENT_SECRET === 'string' ? env.KICK_CLIENT_SECRET.trim() : '';
  const official = !!(id && secret);
  let token = null; // { value, exp }

  async function officialToken() {
    if (token && token.exp > now()) return token.value;
    const body = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }).toString();
    const j = await request(fetchImpl, TOKEN_URL, {
      method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body,
    }, timeoutMs);
    const exp = Number(j && j.expires_in);
    if (!j || typeof j.access_token !== 'string' || !j.access_token || !Number.isFinite(exp)) throw new Error('kick official: bad token answer');
    token = { value: j.access_token, exp: now() + Math.max(0, exp * 1000 - 60000) };
    return token.value;
  }

  async function officialBatch(batch) {
    const tok = await officialToken();
    const qs = batch.map((s) => 'slug=' + encodeURIComponent(s)).join('&');
    let j;
    try {
      j = await request(fetchImpl, OFFICIAL_URL + '?' + qs, {
        method: 'GET', headers: { 'User-Agent': UA, Authorization: 'Bearer ' + tok, Accept: 'application/json' },
      }, timeoutMs);
    } catch (e) {
      if (e && e.message === 'http_401') token = null; // expired or revoked: fetch a new one next cycle
      throw e;
    }
    return parseOfficial(j, batch);
  }

  async function publicOne(slug) {
    const j = await request(fetchImpl, PUBLIC_URL + encodeURIComponent(slug), {
      method: 'GET', headers: { 'User-Agent': UA, Accept: 'application/json' },
    }, timeoutMs);
    return parsePublic(j, slug);
  }

  // slugs -> Map(lower-case slug -> boolean). Public method: a channel that errors is false and logged; throws only if every
  // channel failed. Official method: throws on any problem. Either way the caller fails closed.
  async function check(slugs) {
    const list = cleanSlugs(slugs);
    const out = new Map();
    if (official) {
      for (let i = 0; i < list.length; i += OFFICIAL_BATCH) {
        for (const [k, v] of await officialBatch(list.slice(i, i + OFFICIAL_BATCH))) out.set(k, v);
      }
      return out;
    }
    let failed = 0;
    let firstErr = null;
    for (let i = 0; i < list.length; i += PUBLIC_PARALLEL) {
      await Promise.all(list.slice(i, i + PUBLIC_PARALLEL).map(async (slug) => {
        try { out.set(slug, await publicOne(slug)); } catch (e) {
          failed++;
          if (!firstErr) firstErr = e;
          out.set(slug, false);
          warn('[kick] check failed for ' + slug + ': ' + (e && e.message ? e.message : e));
        }
      }));
    }
    if (list.length && failed === list.length) throw firstErr;
    return out;
  }

  return { method: official ? 'official' : 'public', check };
}

module.exports = {
  PUBLIC_URL, TOKEN_URL, OFFICIAL_URL, SLUG_RE, CHANNEL_URL_RE, UA,
  slugFromUrl, cleanSlugs, parsePublic, parseOfficial, createKickChecker,
};
