// CHG-179 — owner-only streaming proof of concept on the existing MediaMTX (CHG-177).
//
// Publish: OBS (Settings -> Stream -> Service WHIP) to https://chat.afirstflag.com/mtx/live/<STREAM_POC_PATH>/whip
// with "Bearer Token" = STREAM_POC_TOKEN. The token lives only in ~/chat-app/.env (written by
// tools/stream-poc-token.sh, never printed) and is never returned, logged or sent to a browser.
// Watch: GET /stream-poc (owner only, same owner check as /admin), which mints a 30-minute in-memory read token
// via POST /api/stream-poc/watch and plays the WHEP stream with Authorization: Bearer <readToken>.
//
// verifyHook(payload) answers ONLY for the reserved path live/<STREAM_POC_PATH> (deny everything when disabled)
// and returns null for every other path, so Go Live keeps its CHG-177 rules unchanged.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createRateLimiter } = require('./serverStats');

const PATH_NAME_RE = /^[A-Za-z0-9_-]{8,32}$/;
const DEFAULT_PATH_NAME = 'poc-andy-test';
const MIN_TOKEN_LEN = 32;
const READ_TTL_MS = 30 * 60 * 1000;
const READ_MAX = 50;
const LIMIT = 20; // owner token mints / page loads per minute
const ASSETS = {
  '/stream-poc/player.js': ['player.js', 'application/javascript; charset=utf-8'],
  '/stream-poc/player.css': ['player.css', 'text/css; charset=utf-8']
};
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; " +
  "media-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function readConfig(env = process.env) {
  const enabledFlag = env.STREAM_POC_ENABLED === '1' || env.STREAM_POC_ENABLED === 'true';
  const token = String(env.STREAM_POC_TOKEN || '').trim();
  const rawName = String(env.STREAM_POC_PATH || '').trim() || DEFAULT_PATH_NAME;
  const pathName = PATH_NAME_RE.test(rawName) ? rawName : DEFAULT_PATH_NAME;
  const tokenOk = token.length >= MIN_TOKEN_LEN && !/\s/.test(token);
  return { enabled: enabledFlag && tokenOk, enabledFlag, tokenOk, token, pathName, streamPath: 'live/' + pathName };
}

function createStreamPoc(opts = {}) {
  const env = opts.env || process.env;
  const now = opts.now || Date.now;
  const readTtlMs = opts.readTtlMs || READ_TTL_MS;
  const cfg = readConfig(env);
  /** @type {Map<string, number>} read token -> expiresAt (ms) */
  const readTokens = new Map();

  function purge() {
    const t = now();
    for (const [k, exp] of readTokens) if (exp <= t) readTokens.delete(k);
  }

  function mintReadToken() {
    if (!cfg.enabled) return null;
    purge();
    while (readTokens.size >= READ_MAX) readTokens.delete(readTokens.keys().next().value);
    const tok = crypto.randomBytes(24).toString('base64url');
    const exp = now() + readTtlMs;
    readTokens.set(tok, exp);
    return { readToken: tok, expiresInSec: Math.round(readTtlMs / 1000), expiresAt: exp };
  }

  function readTokenValid(tok) {
    if (typeof tok !== 'string' || !tok) return false;
    purge();
    for (const k of readTokens.keys()) if (safeEqualStr(k, tok)) return true;
    return false;
  }

  // -> null (not our path: let the Go Live store decide) or { ok, status, reason? }
  function verifyHook(payload = {}) {
    const p = typeof payload.path === 'string' ? payload.path.replace(/^\/+/, '') : '';
    if (p !== cfg.streamPath) return null;
    if (!cfg.enabled) return { ok: false, status: 403, reason: 'poc_disabled' };
    const presented = typeof payload.token === 'string' && payload.token
      ? payload.token
      : (typeof payload.password === 'string' ? payload.password : '');
    const action = typeof payload.action === 'string' ? payload.action : '';
    if (action === 'publish') {
      return safeEqualStr(cfg.token, presented) ? { ok: true, status: 200 } : { ok: false, status: 401, reason: 'unauthorized' };
    }
    if (action === 'read') {
      return readTokenValid(presented) ? { ok: true, status: 200 } : { ok: false, status: 401, reason: 'unauthorized' };
    }
    return { ok: false, status: 403, reason: 'forbidden_action' };
  }

  // Composite store for mediamtx.authRoute: our rule first, the Go Live store for everything else.
  function wrapStore(liveStore) {
    return { verifyHook: (payload) => verifyHook(payload) || liveStore.verifyHook(payload) };
  }

  // Owner-only routes. Not the owner / disabled / wrong method: next('router') -> the app's normal 404.
  function router(ropts = {}) {
    const dir = ropts.dir || path.join(__dirname, '..', 'streampoc');
    const resolveUser = ropts.resolveUser || (() => null);
    const isOwnerEmail = ropts.isOwnerEmail || (() => false);
    const originOk = ropts.originOk || (() => false);
    const publicBase = String(ropts.publicBase || '/mtx').replace(/\/+$/, '') || '/mtx';
    const audit = ropts.audit || null;
    const limiter = ropts.limiter || createRateLimiter({ limit: LIMIT });
    const r = express.Router();

    function ownerOf(req) {
      try {
        const user = resolveUser(req.get('cookie'));
        if (user && isOwnerEmail(user.email)) return String(user.username || '');
      } catch (e) { /* not the owner */ }
      return null;
    }
    function baseHeaders(res) {
      res.removeHeader('X-Powered-By');
      res.set({
        'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'same-origin'
      });
    }

    r.use(['/stream-poc', '/api/stream-poc'], (req, res, next) => {
      if (!cfg.enabled) return next('router');
      const owner = ownerOf(req);
      if (!owner) return next('router');
      const isWatch = req.path === '/watch' && req.baseUrl === '/api/stream-poc';
      if (isWatch ? req.method !== 'POST' : (req.method !== 'GET' && req.method !== 'HEAD')) return next('router');
      if (req.baseUrl === '/api/stream-poc' && !isWatch) return next('router');
      baseHeaders(res);
      const hit = limiter.hit('o:' + owner.toLowerCase());
      if (!hit.ok) {
        res.set('Retry-After', String(hit.retryAfterSec));
        return res.status(429).json({ error: 'rate_limit' });
      }
      return next();
    });

    r.get(['/stream-poc', '/stream-poc/'], (req, res, next) => {
      if (audit) audit.add('admin_view', { page: 'stream-poc' }); // existing CHG-173 audit type; never a token
      res.set({ 'Content-Security-Policy': PAGE_CSP });
      res.sendFile(path.join(dir, 'page.html'), (err) => { if (err && !res.headersSent) next('router'); });
    });

    for (const [url, [file, type]] of Object.entries(ASSETS)) {
      r.get(url, (req, res, next) => {
        res.type(type);
        res.sendFile(path.join(dir, file), (err) => { if (err && !res.headersSent) next('router'); });
      });
    }

    r.post('/api/stream-poc/watch', (req, res) => {
      if (!originOk(req.get('origin'))) return res.status(403).json({ error: 'origin' });
      const m = mintReadToken();
      if (!m) return res.status(503).json({ error: 'disabled' });
      return res.json({
        whepUrl: `${publicBase}/${cfg.streamPath}/whep`,
        readToken: m.readToken,
        expiresInSec: m.expiresInSec
      });
    });

    return r;
  }

  return {
    enabled: cfg.enabled,
    streamPath: cfg.streamPath,
    pathName: cfg.pathName,
    verifyHook,
    wrapStore,
    mintReadToken,
    router,
    _readTokenCount: () => { purge(); return readTokens.size; }
  };
}

function assetsPresent(dir = path.join(__dirname, '..', 'streampoc')) {
  return ['page.html', 'player.js', 'player.css'].every((f) => fs.existsSync(path.join(dir, f)));
}

module.exports = {
  PATH_NAME_RE, DEFAULT_PATH_NAME, MIN_TOKEN_LEN, READ_TTL_MS, PAGE_CSP,
  readConfig, createStreamPoc, safeEqualStr, assetsPresent
};
