// CHG-190 Twitch live checker for the Featured and Not Featured rows (used by lib/featured.js).
// Question answered: "is this Twitch channel live right now?" for the channels that appear as a `twitch` place in a roster.
// Two interchangeable methods, picked once at start-up, both batched into ONE request per refresh cycle for the whole list:
//   gql   (default, NO credentials): POST https://gql.twitch.tv/gql with Twitch's own public web-player Client-ID. One query
//         asks for user(login){stream{type}} for every channel. A channel is live only when stream.type === "live".
//   helix (official): used instead when BOTH TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are set. Gets an app access token
//         (client-credentials, cached until just before it expires) and calls GET /helix/streams?user_login=...&type=live.
//         Nothing needs to change in the roster or the card to switch; set the two env vars and restart.
// Fails closed: any network error, timeout, non-200, oversize body, non-JSON, or unexpected shape THROWS, and the caller then
// shows every Twitch channel as not live for that cycle. The checker never returns a guess.
// Only the live yes/no is read. No stream title, viewer count, thumbnail or image is requested, stored or served, so nothing
// is hotlinked from Twitch. Secrets are never logged.
const GQL_URL = 'https://gql.twitch.tv/gql';
// The public Client-ID Twitch's own website sends; it is not a secret and not ours. It is the unofficial part of the gql method.
const GQL_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const HELIX_URL = 'https://api.twitch.tv/helix/streams';
const LOGIN_RE = /^[A-Za-z0-9_]{3,25}$/;
const CHANNEL_URL_RE = /^https:\/\/www\.twitch\.tv\/([A-Za-z0-9_]{3,25})$/;
// Twitch site paths that look like channel names but are not channels.
const RESERVED = new Set(['directory', 'videos', 'settings', 'search', 'downloads', 'turbo', 'jobs', 'store', 'friends', 'subscriptions', 'inventory', 'wallet', 'drops', 'prime', 'moderator', 'broadcast', 'popout', 'embed', 'login', 'signup', 'privacy', 'legal', 'about', 'help', 'bits', 'team', 'schedule']);
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_BODY = 1024 * 1024;
const GQL_BATCH = 25;
const HELIX_BATCH = 100;
const UA = 'EaglesNest-Featured/1.0 (+https://chat.afirstflag.com; cached 2 min)';

// "https://www.twitch.tv/hasanabi" -> "hasanabi" (lower case); anything else -> null.
function loginFromUrl(u) {
  const m = typeof u === 'string' ? CHANNEL_URL_RE.exec(u) : null;
  return m && !RESERVED.has(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
}

function cleanLogins(logins) {
  const out = [];
  for (const l of Array.isArray(logins) ? logins : []) {
    if (typeof l !== 'string' || !LOGIN_RE.test(l)) throw new Error('twitch: bad login');
    const v = l.toLowerCase();
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

// Logins are validated to [a-z0-9_] first, so they are safe to place in the query text.
function gqlQuery(logins) {
  return 'query{' + logins.map((l, i) => 'u' + i + ':user(login:"' + l + '"){login stream{type}}').join(' ') + '}';
}

// body = parsed JSON from gql. Returns Map(login -> boolean). Throws unless every requested channel has an answer.
function parseGql(body, logins) {
  const doc = Array.isArray(body) ? body[0] : body;
  if (!doc || typeof doc !== 'object' || !doc.data || typeof doc.data !== 'object') throw new Error('twitch gql: no data');
  const out = new Map();
  logins.forEach((l, i) => {
    const key = 'u' + i;
    if (!Object.prototype.hasOwnProperty.call(doc.data, key)) throw new Error('twitch gql: channel missing from answer');
    const u = doc.data[key];
    if (u === null) { out.set(l, false); return; } // no such channel
    if (typeof u !== 'object' || !('stream' in u)) throw new Error('twitch gql: format changed');
    const s = u.stream;
    if (s !== null && (typeof s !== 'object' || typeof s.type !== 'string')) throw new Error('twitch gql: format changed');
    out.set(l, !!(s && s.type === 'live'));
  });
  return out;
}

// body = parsed JSON from helix /streams (only live streams are returned). Returns Map(login -> boolean).
function parseHelix(body, logins) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.data)) throw new Error('twitch helix: no data');
  const live = new Set();
  for (const s of body.data) {
    if (!s || typeof s.user_login !== 'string') throw new Error('twitch helix: format changed');
    if (s.type === 'live') live.add(s.user_login.toLowerCase());
  }
  return new Map(logins.map((l) => [l, live.has(l)]));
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

function createTwitchChecker(opts = {}) {
  const fetchImpl = opts.fetch || globalThis.fetch;
  const timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const now = opts.now || Date.now;
  const env = opts.env || process.env;
  const id = typeof env.TWITCH_CLIENT_ID === 'string' ? env.TWITCH_CLIENT_ID.trim() : '';
  const secret = typeof env.TWITCH_CLIENT_SECRET === 'string' ? env.TWITCH_CLIENT_SECRET.trim() : '';
  const helix = !!(id && secret);
  let token = null; // { value, exp }

  async function helixToken() {
    if (token && token.exp > now()) return token.value;
    const body = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }).toString();
    const j = await request(fetchImpl, TOKEN_URL, {
      method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body,
    }, timeoutMs);
    if (!j || typeof j.access_token !== 'string' || !j.access_token || !Number.isFinite(j.expires_in)) throw new Error('twitch helix: bad token answer');
    token = { value: j.access_token, exp: now() + Math.max(0, j.expires_in * 1000 - 60000) };
    return token.value;
  }

  async function gqlBatch(batch) {
    const j = await request(fetchImpl, GQL_URL, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Client-ID': GQL_CLIENT_ID, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify([{ query: gqlQuery(batch) }]),
    }, timeoutMs);
    return parseGql(j, batch);
  }

  async function helixBatch(batch) {
    const tok = await helixToken();
    const qs = batch.map((l) => 'user_login=' + encodeURIComponent(l)).join('&') + '&type=live&first=100';
    let j;
    try {
      j = await request(fetchImpl, HELIX_URL + '?' + qs, {
        method: 'GET', headers: { 'User-Agent': UA, 'Client-ID': id, Authorization: 'Bearer ' + tok, Accept: 'application/json' },
      }, timeoutMs);
    } catch (e) {
      if (e && e.message === 'http_401') token = null; // expired or revoked: fetch a new one next cycle
      throw e;
    }
    return parseHelix(j, batch);
  }

  // logins -> Map(lower-case login -> boolean). Throws on any problem (the caller fails closed).
  async function check(logins) {
    const list = cleanLogins(logins);
    const out = new Map();
    const size = helix ? HELIX_BATCH : GQL_BATCH;
    for (let i = 0; i < list.length; i += size) {
      const m = await (helix ? helixBatch : gqlBatch)(list.slice(i, i + size));
      for (const [k, v] of m) out.set(k, v);
    }
    return out;
  }

  return { method: helix ? 'helix' : 'gql', check };
}

module.exports = {
  GQL_URL, GQL_CLIENT_ID, TOKEN_URL, HELIX_URL, LOGIN_RE, CHANNEL_URL_RE, UA,
  loginFromUrl, cleanLogins, gqlQuery, parseGql, parseHelix, createTwitchChecker,
};
