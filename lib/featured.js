// CHG-171 "Featured" card, expanded by CHG-184 and CHG-187, avatars CHG-185/186/187, live-label override CHG-188.
// CHG-189 adds a second list, "Not Featured" (lib/notFeaturedRoster.json, GET /api/not-featured), built with the same code:
// createFeatured({creators: NOT_FEATURED}) gives it its own cache, limiter and live flags.
// GET /api/featured -> {credit, polling, cacheSeconds, checkedAt, creators:[{id,name,avatar,href,platform,places,checked,live,
//   channel?,liveOn?,watchUrl?,liveLink?}]}
// The roster lives in lib/featuredRoster.json: one entry per creator with one or more official "places" (Rumble, YouTube, X,
// Kick, Twitch, Truth Social, official site). The first place is the row's click target. Only a creator with a "liveCheck"
// (an official https://rumble.com/c/<name> channel that is also one of its places) gets a live badge; everyone else is a link.
// Optional liveLabel + liveLink (both or neither) override the badge text and the live-row link. The live flag is still
// decided only by that Rumble liveCheck. liveLabel is an allow-listed platform name; liveLink is an https URL on an
// allowed host that matches that label and is also one of the creator's places. Alex Jones uses liveLabel "X" and
// liveLink https://x.com/RealAlexJones.
// Every URL is validated at load time against exact hostnames (see PLATFORMS), so a typo in the data file fails the tests.
// Avatars are official Rumble CDN profile images (hotlinked, not copied) or a same-origin file under /featured-avatars/
// (Donald Trump's official 2025 White House portrait, Joel Webbon's official-site portrait, Elon Musk's 2022 USAF photo,
// Zherka's official-site cutout, and the CHG-187 local files: Jess Elofson, James Fishback, John McEntee, Kanye West,
// Ryad Fudl and Robert Greene). A creator with neither has null and the card shows initials. Nothing is hotlinked
// from X or YouTube (Jess Elofson's X profile picture is saved locally, never linked).
// Live checks reuse Tailgate's findLiveVideo parser on each liveCheck channel page. No oEmbed (the shared Tailgate is
// admin-controlled and is not switched from this card). Checks run on demand when the cache is stale, at most once per
// FEATURED_CACHE_MS (default 120 s, clamped 60-300 s), and only if FEATURED_POLL is not '0'. Channels are checked one after
// another. A fresh Tailgate "live" result for nickjfuentes is reused so that channel is not fetched twice. Failed checks keep
// the last known flag for that creator. 30/min per client. The default badge is "LIVE on Rumble" and the live row
// opens the Rumble watch page; a liveLabel/liveLink pair changes the badge to "LIVE on <label>" and the live link.
// The card never shows a stream title.
// CHG-190: every `twitch` place in a roster (plain https://www.twitch.tv/<channel>) is also live-checked, by lib/twitchLive.js, in
// one batched request per refresh (same 120 s cache, same 30/min client limit, 10 s timeout). The check needs no credentials
// (public gql endpoint; official Helix is used instead if TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are set) and fails closed:
// any error shows those channels as not live. Row is live if Rumble OR Twitch is live. Precedence: Rumble live -> as before
// (roster liveLabel/liveLink override if any, else "LIVE on Rumble" + watch page); otherwise Twitch live -> "LIVE on Twitch",
// link = that Twitch channel. Asmongold gets twitch.tv/zackrawrr (his main live channel; twitch.tv/asmongold last streamed in 2023).
// CHG-192 (Featured list only, createFeatured({multiLive:true})): (1) every `kick` place with "liveCheck": true in the roster (a plain
// https://kick.com/<channel> URL of a verified, official channel) is live-checked by lib/kickLive.js, same 120 s cache, same
// fail-closed rule. (2) Each creator also gets `lives: [{platform, link}]`, one entry per platform the creator is live on right now
// (order: Rumble, Twitch, Kick; Alex Jones's Rumble entry is his "X" override, exactly as before). liveOn/liveLink/watchUrl are
// untouched and stay the primary (Rumble, else Twitch, else Kick), so an older page keeps working. Not Featured is created without
// multiLive: no Kick check and no `lives` field, so its answer is exactly what it was.
const { rateKey } = require('./safeLink');
const { createRateLimiter } = require('./serverStats');
const { findLiveVideo } = require('./tailgate');
const { createTwitchChecker, loginFromUrl } = require('./twitchLive');
const { createKickChecker, slugFromUrl } = require('./kickLive');

const CREDIT = { text: 'Images and channels courtesy of Rumble', href: 'https://rumble.com/' };
const UA = 'EaglesNest-Featured/1.0 (+https://chat.afirstflag.com; cached 2 min)';
const DEFAULT_CACHE_MS = 120 * 1000;
const MIN_CACHE_MS = 60 * 1000;
const MAX_CACHE_MS = 300 * 1000;
const DEFAULT_TIMEOUT_MS = 15000;
const CHANNEL_RE = /^https:\/\/rumble\.com\/c\/[A-Za-z0-9_-]+$/;
// Official Rumble CDN profile images, or a same-origin /featured-avatars/<id>.(png|jpg|jpeg|webp) file.
// The local branch allows only a single path segment of [A-Za-z0-9_-]+ (no dots, slashes, or "..").
const AVATAR_RE = /^(?:https:\/\/hugh\.cdn\.rumble\.cloud\/video\/[A-Za-z0-9/_.-]+|\/featured-avatars\/[A-Za-z0-9_-]+)\.(?:png|jpe?g|webp)$/;
const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const PATH_RE = /^\/[A-Za-z0-9_@./-]*$/;

// Exact hostnames each kind of place may use. public/featured-card.js carries the union of these for the browser
// (a test keeps the two lists identical).
const PLATFORMS = Object.freeze({
  rumble: Object.freeze({ label: 'Rumble', hosts: Object.freeze(['rumble.com']) }),
  youtube: Object.freeze({ label: 'YouTube', hosts: Object.freeze(['www.youtube.com']) }),
  x: Object.freeze({ label: 'X', hosts: Object.freeze(['x.com']) }),
  kick: Object.freeze({ label: 'Kick', hosts: Object.freeze(['kick.com']) }),
  twitch: Object.freeze({ label: 'Twitch', hosts: Object.freeze(['www.twitch.tv']) }),
  truthsocial: Object.freeze({ label: 'Truth Social', hosts: Object.freeze(['truthsocial.com']) }),
  site: Object.freeze({
    label: 'Official site',
    hosts: Object.freeze([
      'joelwebbon.com', 'newchristianright.com', 'www.alexjoneslive.com', 'lawofselfdefense.com', 'www.mde.tv',
      'timcast.com', 'thezherkaofficial.com', 'www.louderwithcrowder.com',
    ]),
  }),
});
const ALLOWED_HOSTS = Object.freeze([...new Set(Object.values(PLATFORMS).flatMap((p) => p.hosts))].sort());
// Badge labels a liveLabel may use. "Official site" is not a live platform, so it is not in this list.
const LIVE_LABELS = Object.freeze(['Rumble', 'YouTube', 'X', 'Kick', 'Twitch', 'Truth Social']);

function hostsForLiveLabel(label) {
  const hit = Object.values(PLATFORMS).find((p) => p.label === label);
  return hit ? hit.hosts : [];
}

// A liveLink is https, an exact allowed host, a plain path, and nothing else (no query, hash, port, login).
function validLiveLink(u) {
  if (typeof u !== 'string' || u.length > 200) return false;
  let x;
  try { x = new URL(u); } catch (e) { return false; }
  if (x.protocol !== 'https:' || x.username || x.password || x.port || x.search || x.hash) return false;
  if (!ALLOWED_HOSTS.includes(x.hostname) || !PATH_RE.test(x.pathname)) return false;
  return x.href === u;
}

// A place URL is https, an exact allowed host for its platform, a plain path, and nothing else (no query, hash, port, login).
function validPlaceUrl(platform, u) {
  const spec = PLATFORMS[platform];
  if (!spec || typeof u !== 'string' || u.length > 200) return false;
  let x;
  try { x = new URL(u); } catch (e) { return false; }
  if (x.protocol !== 'https:' || x.username || x.password || x.port || x.search || x.hash) return false;
  if (!spec.hosts.includes(x.hostname) || !PATH_RE.test(x.pathname)) return false;
  return x.href === u; // exact, normalized form only
}

function loadRoster(raw) {
  const list = raw && Array.isArray(raw.creators) ? raw.creators : null;
  if (!list || !list.length) throw new Error('featured roster: creators array missing');
  const seen = new Set();
  return list.map((c, i) => {
    const where = 'featured roster #' + i + ' (' + (c && c.id) + ')';
    if (!c || !ID_RE.test(c.id) || seen.has(c.id)) throw new Error(where + ': bad or duplicate id');
    seen.add(c.id);
    if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 64) throw new Error(where + ': bad name');
    if (c.avatar != null && (typeof c.avatar !== 'string' || !AVATAR_RE.test(c.avatar))) throw new Error(where + ': avatar must be a Rumble CDN image, a /featured-avatars/ file, or null');
    if (!Array.isArray(c.places) || !c.places.length) throw new Error(where + ': needs at least one place');
    const places = c.places.map((pl) => {
      if (!pl || !validPlaceUrl(pl.platform, pl.url)) throw new Error(where + ': invalid place ' + JSON.stringify(pl));
      if (pl.liveCheck != null && (pl.liveCheck !== true || pl.platform !== 'kick')) throw new Error(where + ': liveCheck on a place must be true and only for kick');
      return Object.freeze({ platform: pl.platform, url: pl.url, ...(pl.liveCheck === true ? { liveCheck: true } : {}) });
    });
    // CHG-190: every Twitch place is also a Twitch live check; it must be a plain channel URL https://www.twitch.tv/<login>.
    const twitch = places.filter((pl) => pl.platform === 'twitch').map((pl) => {
      const login = loginFromUrl(pl.url);
      if (!login) throw new Error(where + ': twitch place must be https://www.twitch.tv/<channel>');
      return Object.freeze({ login, url: pl.url });
    });
    // CHG-192: a kick place with "liveCheck": true is a Kick live check; it must be a plain channel URL https://kick.com/<channel>.
    const kick = places.filter((pl) => pl.platform === 'kick' && pl.liveCheck === true).map((pl) => {
      const slug = slugFromUrl(pl.url);
      if (!slug) throw new Error(where + ': kick liveCheck place must be https://kick.com/<channel>');
      return Object.freeze({ slug, url: pl.url });
    });
    let channel;
    if (c.liveCheck != null) {
      if (typeof c.liveCheck !== 'string' || !CHANNEL_RE.test(c.liveCheck)) throw new Error(where + ': liveCheck must be a rumble.com/c/ channel');
      if (!places.some((pl) => pl.platform === 'rumble' && pl.url === c.liveCheck)) throw new Error(where + ': liveCheck must also be one of its places');
      channel = c.liveCheck;
    }
    let liveLabel, liveLink;
    if (c.liveLabel != null || c.liveLink != null) {
      if (!channel) throw new Error(where + ': liveLabel/liveLink require a liveCheck');
      if (typeof c.liveLabel !== 'string' || typeof c.liveLink !== 'string') {
        throw new Error(where + ': liveLabel and liveLink must be set together');
      }
      if (!LIVE_LABELS.includes(c.liveLabel)) throw new Error(where + ': liveLabel is not allowed');
      if (!validLiveLink(c.liveLink)) throw new Error(where + ': invalid liveLink');
      let hostOk = false;
      try { hostOk = hostsForLiveLabel(c.liveLabel).includes(new URL(c.liveLink).hostname); } catch (e) { hostOk = false; }
      if (!hostOk) throw new Error(where + ': liveLink host does not match liveLabel');
      if (!places.some((pl) => pl.url === c.liveLink)) throw new Error(where + ': liveLink must also be one of its places');
      liveLabel = c.liveLabel;
      liveLink = c.liveLink;
    }
    const out = { id: c.id, name: c.name.trim(), avatar: c.avatar || null, places: Object.freeze(places), primary: places[0], twitch: Object.freeze(twitch), kick: Object.freeze(kick) };
    if (channel) out.channel = channel;
    if (liveLabel) { out.liveLabel = liveLabel; out.liveLink = liveLink; }
    return Object.freeze(out);
  });
}

// Official verified places, first recorded 2026-11-10 (the original four), 2026-12-05 (CHG-184) and 2026-12-06 (CHG-187/188), data in lib/featuredRoster.json.
const CREATORS = Object.freeze(loadRoster(require('./featuredRoster.json')));
// CHG-189: the Not Featured list, same schema and rules, its own data file.
const NOT_FEATURED = Object.freeze(loadRoster(require('./notFeaturedRoster.json')));

function clampCacheMs(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_CACHE_MS;
  return Math.min(MAX_CACHE_MS, Math.max(MIN_CACHE_MS, Math.floor(n)));
}

function cacheMsFromEnv(env) {
  const e = env || process.env;
  return clampCacheMs(e.FEATURED_CACHE_MS);
}

function pollEnabledFromEnv(env) {
  const e = env || process.env;
  return e.FEATURED_POLL !== '0';
}

function validWatchUrl(u) {
  return typeof u === 'string' && /^https:\/\/rumble\.com\/v[A-Za-z0-9_-]+\.html$/.test(u);
}

// Live precedence (CHG-190, CHG-192). Rumble first: when the Rumble check says live, the row is exactly as before (the roster
// liveLabel/liveLink override if there is one, else "LIVE on Rumble" and the watch page). Only when Rumble is not live and
// a Twitch channel is does the row say "LIVE on Twitch" and link to that Twitch channel (twitchUrl = the first live one);
// only when neither is live and a Kick channel is does it say Kick (kickUrl = the first live one). CHG-192 (multi = Featured only):
// `lives` lists every platform live at once, in that same order, one entry each. The primary fields never change meaning.
function staticCreator(c, live, watchUrl, twitchUrl, kickUrl, multi) {
  const rumbleLive = !!(c.channel && live);
  const twitchLive = !!(c.twitch.length && twitchUrl);
  const kickLive = !!(multi && c.kick.length && kickUrl);
  const out = {
    id: c.id, name: c.name, avatar: c.avatar, href: c.primary.url, platform: c.primary.platform,
    places: c.places.map((pl) => ({ platform: pl.platform, url: pl.url })),
    checked: !!c.channel || c.twitch.length > 0 || (!!multi && c.kick.length > 0), live: rumbleLive || twitchLive || kickLive,
  };
  if (c.channel) out.channel = c.channel;
  const lives = [];
  if (rumbleLive) {
    if (c.liveLabel && c.liveLink) {
      out.liveOn = c.liveLabel;
      out.liveLink = c.liveLink;
      lives.push({ platform: c.liveLabel, link: c.liveLink });
    } else {
      out.liveOn = PLATFORMS.rumble.label;
      if (validWatchUrl(watchUrl)) out.watchUrl = watchUrl;
      lives.push({ platform: PLATFORMS.rumble.label, link: validWatchUrl(watchUrl) ? watchUrl : c.channel });
    }
  }
  if (twitchLive) {
    if (!rumbleLive) { out.liveOn = PLATFORMS.twitch.label; out.liveLink = twitchUrl; }
    lives.push({ platform: PLATFORMS.twitch.label, link: twitchUrl });
  }
  if (kickLive) {
    if (!rumbleLive && !twitchLive) { out.liveOn = PLATFORMS.kick.label; out.liveLink = kickUrl; }
    lives.push({ platform: PLATFORMS.kick.label, link: kickUrl });
  }
  if (multi) out.lives = lives;
  return out;
}

async function fetchText(url, fetchImpl, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  if (typeof t.unref === 'function') t.unref();
  try {
    const r = await fetchImpl(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json' },
      signal: ctl.signal,
      redirect: 'follow',
    });
    if (!r.ok) throw new Error('http_' + r.status);
    const txt = await r.text();
    if (txt.length > 5 * 1024 * 1024) throw new Error('too_big');
    return txt;
  } finally { clearTimeout(t); }
}

function checkChannel(creator, opts = {}) {
  const fetchImpl = opts.fetch || globalThis.fetch;
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  return (async () => {
    const html = await fetchText(creator.channel, fetchImpl, timeoutMs);
    if (!/"object_type":"video"/.test(html)) throw new Error('page_format_changed');
    const watch = findLiveVideo(html, creator.channel);
    if (!watch) return { live: false };
    return { live: true, watchUrl: watch };
  })();
}

function createFeatured(opts = {}) {
  const fetchImpl = opts.fetch || globalThis.fetch;
  const now = opts.now || Date.now;
  const cacheMs = opts.cacheMs != null ? clampCacheMs(opts.cacheMs) : cacheMsFromEnv(opts.env);
  const timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const poll = opts.poll != null ? !!opts.poll : pollEnabledFromEnv(opts.env);
  const getTailgate = opts.getTailgate || null;
  const creators = opts.creators || CREATORS; // CHG-189: Not Featured passes NOT_FEATURED
  const limiter = opts.limiter || createRateLimiter({ limit: opts.limit || 30, windowMs: 60000 });
  const trustProxy = opts.trustProxy != null ? !!opts.trustProxy : process.env.TRUST_PROXY === '1';
  const check = opts.checkChannel || ((c) => checkChannel(c, { fetch: fetchImpl, timeoutMs }));
  // CHG-190: one batched Twitch call per refresh for every Twitch place on this list. opts.checkTwitch(logins) -> Map(login -> bool)
  // replaces it (tests; or a future checker). Default: lib/twitchLive.js (no credentials; official Helix when TWITCH_CLIENT_ID/SECRET are set).
  const twitchLogins = [...new Set(creators.flatMap((c) => c.twitch.map((t) => t.login)))];
  const checkTwitch = opts.checkTwitch || (twitchLogins.length
    ? createTwitchChecker({ fetch: opts.twitchFetch || fetchImpl, env: opts.env, timeoutMs: opts.twitchTimeoutMs, now }).check
    : null);

  // CHG-192: Featured only (multiLive). One Kick live check per refresh for every `kick` place with liveCheck:true on this list.
  // opts.checkKick(slugs) -> Map(slug -> bool) replaces it (tests). Default: lib/kickLive.js (public channel endpoint; the official
  // API instead when KICK_CLIENT_ID and KICK_CLIENT_SECRET are set).
  const multi = !!opts.multiLive;
  const kickSlugs = multi ? [...new Set(creators.flatMap((c) => c.kick.map((k) => k.slug)))] : [];
  const checkKick = opts.checkKick || (kickSlugs.length
    ? createKickChecker({ fetch: opts.kickFetch || fetchImpl, env: opts.env, timeoutMs: opts.kickTimeoutMs, now }).check
    : null);

  const last = new Map(); // id -> {live, watchUrl?}
  let twitchLive = new Map(); // login -> true, replaced whole on every refresh (fail closed: empty after any error)
  let kickLive = new Map(); // slug -> true, replaced whole on every refresh (fail closed: empty after any error)
  let checkedAt = 0;
  let inflight = null;

  function creatorsPayload() {
    return creators.map((c) => {
      const prev = last.get(c.id);
      const tw = c.twitch.find((t) => twitchLive.get(t.login) === true);
      const kk = multi ? c.kick.find((k) => kickLive.get(k.slug) === true) : null;
      return staticCreator(c, prev && prev.live, prev && prev.watchUrl, tw ? tw.url : null, kk ? kk.url : null, multi);
    });
  }

  function snapshot() {
    return {
      credit: { text: CREDIT.text, href: CREDIT.href },
      polling: poll,
      cacheSeconds: Math.round(cacheMs / 1000),
      checkedAt: checkedAt ? new Date(checkedAt).toISOString() : null,
      creators: creatorsPayload(),
    };
  }

  function reuseTailgate(creator) {
    if (!getTailgate || creator.id !== 'nickjfuentes') return null;
    try {
      const st = getTailgate();
      if (st && st.live === true && st.source === 'rumble') return { live: true };
    } catch (e) { /* ignore */ }
    return null;
  }

  async function refresh() {
    if (!poll) return snapshot();
    for (const c of creators) {
      if (!c.channel) continue; // link-only creator: nothing to check
      const reused = reuseTailgate(c);
      if (reused) { last.set(c.id, reused); continue; }
      try {
        const r = await check(c);
        last.set(c.id, r && r.live ? { live: true, watchUrl: r.watchUrl } : { live: false });
      } catch (e) {
        // keep last known flag; log once per failure without dumping the body
        console.warn('[featured] check failed for', c.id + ':', e && e.message ? e.message : e);
      }
    }
    if (checkTwitch && twitchLogins.length) {
      try {
        const m = await checkTwitch(twitchLogins);
        twitchLive = new Map(twitchLogins.map((l) => [l, !!(m && typeof m.get === 'function' && m.get(l) === true)]));
      } catch (e) {
        twitchLive = new Map(); // fail closed: an unanswered Twitch check shows not live, never the last known flag
        console.warn('[featured] twitch check failed:', e && e.message ? e.message : e);
      }
    }
    if (checkKick && kickSlugs.length) {
      try {
        const m = await checkKick(kickSlugs);
        kickLive = new Map(kickSlugs.map((l) => [l, !!(m && typeof m.get === 'function' && m.get(l) === true)]));
      } catch (e) {
        kickLive = new Map(); // fail closed: an unanswered Kick check shows not live, never the last known flag
        console.warn('[featured] kick check failed:', e && e.message ? e.message : e);
      }
    }
    checkedAt = now();
    return snapshot();
  }

  function maybeRefresh() {
    if (!poll) return;
    if (inflight) return inflight;
    if (checkedAt && now() - checkedAt < cacheMs) return;
    inflight = refresh().catch((e) => {
      console.warn('[featured] refresh failed:', e && e.message ? e.message : e);
      return snapshot();
    }).finally(() => { inflight = null; });
    return inflight;
  }

  function handler(req, res) {
    res.removeHeader('X-Powered-By');
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.set('Allow', 'GET, HEAD');
      return res.status(405).json({ error: 'method' });
    }
    const r = limiter.hit(rateKey(req, trustProxy));
    if (!r.ok) {
      res.set('Retry-After', String(r.retryAfterSec));
      return res.status(429).json({ error: 'rate_limit' });
    }
    maybeRefresh(); // stale-while-revalidate: never block the response on Rumble
    return res.json(snapshot());
  }

  return {
    snapshot,
    refresh,
    maybeRefresh,
    handler,
    pollEnabled: () => poll,
    cacheMs: () => cacheMs,
  };
}

module.exports = {
  CREATORS, NOT_FEATURED, CREDIT, CHANNEL_RE, AVATAR_RE, UA, PLATFORMS, ALLOWED_HOSTS, LIVE_LABELS,
  validPlaceUrl, validLiveLink, hostsForLiveLabel, loadRoster,
  DEFAULT_CACHE_MS, MIN_CACHE_MS, MAX_CACHE_MS,
  clampCacheMs, cacheMsFromEnv, pollEnabledFromEnv,
  validWatchUrl, checkChannel, createFeatured,
};
