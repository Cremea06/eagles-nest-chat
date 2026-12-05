// CHG-179: /stream-poc, POST /api/stream-poc/watch and the MediaMTX hook rule against a real local server.js on temp
// data (127.0.0.1 only). The owner is a test account via the same preload trick as test/admin.server.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const memberToken = require('../lib/memberToken');

const ROOT = path.join(__dirname, '..');
const SECRET = crypto.randomBytes(24).toString('hex');
const HOOK_SECRET = 'mtx-hook-' + crypto.randomBytes(12).toString('hex');
const POC_TOKEN = 'poctest-' + crypto.randomBytes(24).toString('hex');
const ORIGIN = 'http://127.0.0.1:3000'; // in MEMBER_ORIGINS
const logs = [];
const bodies = [];
let dir, port, child;

function freePort() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}
function setup() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chg179-srv-'));
  for (const f of ['server.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  for (const d of ['lib', 'public', 'assets', 'admin', 'streampoc']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify([
    { username: 'Andy', email: 'owner@test.invalid', createdAt: '2026-01-01T00:00:00.000Z', verified: true, tokenVersion: 9 },
    { username: 'Alice', email: 'alice@test.invalid', createdAt: '2026-01-02T00:00:00.000Z', verified: true, tokenVersion: 7 }
  ], null, 2));
  fs.writeFileSync(path.join(dir, 'clips.json'), JSON.stringify({ clips: [] }));
  fs.mkdirSync(path.join(dir, 'clips-img'));
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, 'spy.js'),
    "globalThis.fetch = async () => ({ json: async () => ({ choices: [{ message: { content: 'spy reply' } }], usage: { total_tokens: 1 } }) });\n" +
    "const u = require(" + JSON.stringify(path.join(dir, 'lib', 'username.js')) + ");\n" +
    "const real = u.isOwnerAccountEmail;\n" +
    "u.isOwnerAccountEmail = (e) => e === 'owner@test.invalid' || real(e);\n");
}
async function startServer(extra = {}) {
  const env = Object.assign({
    PATH: process.env.PATH, HOME: dir, NEST_PORT: String(port), MEMBER_TOKEN_SECRET: SECRET,
    TAILGATE_POLL: '0', FEATURED_POLL: '0', LAST5_PATH: path.join(dir, 'data', 'last5.txt'),
    MEDIAMTX_ENABLED: '1', MEDIAMTX_PUBLIC_BASE: '/mtx', MEDIAMTX_AUTH_SECRET: HOOK_SECRET,
    STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: POC_TOKEN, STREAM_POC_PATH: 'poc-andy-test',
    NODE_OPTIONS: '--require ' + path.join(dir, 'spy.js')
  }, extra);
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  logs.length = 0;
  child = spawn(process.execPath, ['server.js'], { cwd: dir, env });
  const onData = (d) => { for (const l of d.toString().split('\n')) if (l.trim()) logs.push(l); };
  child.stdout.on('data', onData); child.stderr.on('data', onData);
  const t0 = Date.now();
  while (!logs.some((l) => l.includes('Milliway chat running'))) {
    if (Date.now() - t0 > 15000) throw new Error('server did not start: ' + logs.slice(-8).join(' | '));
    await new Promise((r) => setTimeout(r, 50));
  }
}
async function stopServer() {
  if (!child) return;
  const c = child; child = null;
  await new Promise((r) => { c.once('exit', r); c.kill('SIGTERM'); setTimeout(() => { try { c.kill('SIGKILL'); } catch (e) {} }, 3000); });
}
function req(p, { cookie, method = 'GET', headers = {}, body } = {}) {
  return new Promise((res, rej) => {
    const h = Object.assign({}, headers);
    if (cookie) h.Cookie = cookie;
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: h }, (x) => {
      let b = ''; x.on('data', (d) => (b += d)); x.on('end', () => { bodies.push(b); res({ status: x.statusCode, headers: x.headers, body: b }); });
    });
    r.on('error', rej); r.end(body);
  });
}
const hook = (payload) => req('/api/mediamtx/auth?secret=' + HOOK_SECRET, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
});
const cookieFor = (name, tv) => 'nest_member=' + encodeURIComponent(memberToken.sign(SECRET, { u: name, tv }, 3600 * 1000));
const OWNER = () => cookieFor('Andy', 9);
const PATHS = ['/stream-poc', '/stream-poc/', '/stream-poc/player.js', '/stream-poc/player.css'];
const P = 'live/poc-andy-test';

async function assertPlain404(p, opts, nf) {
  const r = await req(p, opts);
  const m = (opts && opts.method) || 'GET';
  assert.strictEqual(r.status, 404, m + ' ' + p);
  assert.strictEqual(r.body.replace('Cannot ' + m + ' ' + p, 'X'), nf.body.replace('Cannot GET /no-such-page', 'X'), p);
  assert.strictEqual(r.headers['content-type'], nf.headers['content-type']);
  assert.strictEqual(r.headers['x-robots-tag'], undefined);
}

test.before(async () => { setup(); port = await freePort(); await startServer(); });
test.after(async () => { await stopServer(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

test('guest, other member, stale and forged cookies get the plain 404 on every PoC route', async () => {
  const nf = await req('/no-such-page');
  const forged = 'nest_member=' + encodeURIComponent(memberToken.sign('x'.repeat(40), { u: 'Andy', tv: 9 }, 3600 * 1000));
  for (const cookie of [null, cookieFor('Alice', 7), cookieFor('Andy', 1), forged, 'nest_member=garbage']) {
    for (const p of PATHS) await assertPlain404(p, { cookie }, nf);
    await assertPlain404('/api/stream-poc/watch', { cookie, method: 'POST', headers: { Origin: ORIGIN } }, nf);
  }
  // static never serves the page files
  for (const p of ['/page.html', '/player.js', '/streampoc/page.html', '/stream-poc/page.html']) {
    assert.strictEqual((await req(p, { cookie: OWNER() })).status, 404, p);
  }
});

test('owner: page with strict CSP and no-store, assets with the right types, nothing secret in them', async () => {
  const pg = await req('/stream-poc', { cookie: OWNER() });
  assert.strictEqual(pg.status, 200);
  assert.match(pg.headers['content-type'], /text\/html/);
  assert.match(pg.headers['content-security-policy'], /default-src 'none'; script-src 'self'.*media-src 'self' blob:.*frame-ancestors 'none'/);
  assert.strictEqual(pg.headers['cache-control'], 'no-store');
  assert.match(pg.headers['x-robots-tag'], /noindex/);
  assert.strictEqual(pg.headers['x-frame-options'], 'DENY');
  assert.match(pg.body, /Stream test/);
  const js = await req('/stream-poc/player.js', { cookie: OWNER() });
  assert.strictEqual(js.status, 200); assert.match(js.headers['content-type'], /javascript/);
  const css = await req('/stream-poc/player.css', { cookie: OWNER() });
  assert.strictEqual(css.status, 200); assert.match(css.headers['content-type'], /text\/css/);
  // wrong verbs are the plain 404 even for the owner
  const nf = await req('/no-such-page');
  await assertPlain404('/stream-poc', { cookie: OWNER(), method: 'POST' }, nf);
  await assertPlain404('/api/stream-poc/watch', { cookie: OWNER() }, nf);
  await assertPlain404('/api/stream-poc/other', { cookie: OWNER(), method: 'POST', headers: { Origin: ORIGIN } }, nf);
});

test('owner watch pass: needs a member origin, returns the WHEP url + a read token that the hook accepts', async () => {
  assert.strictEqual((await req('/api/stream-poc/watch', { cookie: OWNER(), method: 'POST' })).status, 403, 'no Origin');
  assert.strictEqual((await req('/api/stream-poc/watch', { cookie: OWNER(), method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
  const w = await req('/api/stream-poc/watch', { cookie: OWNER(), method: 'POST', headers: { Origin: ORIGIN } });
  assert.strictEqual(w.status, 200);
  assert.strictEqual(w.headers['cache-control'], 'no-store');
  const d = JSON.parse(w.body);
  assert.deepStrictEqual(Object.keys(d).sort(), ['expiresInSec', 'readToken', 'whepUrl']);
  assert.strictEqual(d.whepUrl, '/mtx/' + P + '/whep');
  assert.strictEqual(d.expiresInSec, 1800);
  assert.strictEqual((await hook({ action: 'read', path: P, token: d.readToken, protocol: 'webrtc' })).status, 200);
  assert.strictEqual((await hook({ action: 'read', path: P, protocol: 'webrtc' })).status, 401);
  assert.strictEqual((await hook({ action: 'read', path: P, token: d.readToken.slice(1), protocol: 'webrtc' })).status, 401);
});

test('hook: PoC publish needs the exact token; Go Live paths behave as in CHG-177; hook stays loopback-only', async () => {
  assert.strictEqual((await hook({ action: 'publish', path: P, token: POC_TOKEN, protocol: 'webrtc' })).status, 200);
  assert.strictEqual((await hook({ action: 'publish', path: P, token: POC_TOKEN + 'x', protocol: 'webrtc' })).status, 401);
  assert.strictEqual((await hook({ action: 'publish', path: P, protocol: 'webrtc' })).status, 401);
  assert.strictEqual((await hook({ action: 'read', path: P, token: POC_TOKEN, protocol: 'webrtc' })).status, 401, 'publish token is not a read token');
  assert.strictEqual((await hook({ action: 'playback', path: P, token: POC_TOKEN })).status, 403);
  // Go Live (CHG-177) rules unchanged: public read on live/<key>, publish without a session refused, bad path refused
  assert.strictEqual((await hook({ action: 'read', path: 'live/abcdefghABCDEFGH', protocol: 'webrtc' })).status, 200);
  assert.strictEqual((await hook({ action: 'publish', path: 'live/abcdefghABCDEFGH', token: POC_TOKEN, protocol: 'webrtc' })).status, 401);
  assert.strictEqual((await hook({ action: 'read', path: 'other/x' })).status, 403);
  // proxied (nginx-forwarded) and wrong-secret calls still refused
  const fwd = await req('/api/mediamtx/auth?secret=' + HOOK_SECRET, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.9' }, body: JSON.stringify({ action: 'publish', path: P, token: POC_TOKEN }) });
  assert.strictEqual(fwd.status, 404);
  const bad = await req('/api/mediamtx/auth?secret=nope', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'publish', path: P, token: POC_TOKEN }) });
  assert.strictEqual(bad.status, 401);
});

test('the publish token never appears in any response or log line; /api/ice-servers unchanged', async () => {
  const ice = JSON.parse((await req('/api/ice-servers')).body);
  assert.deepStrictEqual(Object.keys(ice).filter((k) => /poc|stream/i.test(k)), []);
  assert.deepStrictEqual(ice.mediamtx, { enabled: true, base: '/mtx' });
  for (const b of bodies) assert.ok(!b.includes(POC_TOKEN), 'token in a response body');
  for (const l of logs) assert.ok(!l.includes(POC_TOKEN), 'token in a log line');
});

test('kill switch: STREAM_POC_ENABLED=0 -> page 404 for the owner and every action on the PoC path denied', async () => {
  await stopServer();
  await startServer({ STREAM_POC_ENABLED: '0' });
  const nf = await req('/no-such-page');
  for (const p of PATHS) await assertPlain404(p, { cookie: OWNER() }, nf);
  await assertPlain404('/api/stream-poc/watch', { cookie: OWNER(), method: 'POST', headers: { Origin: ORIGIN } }, nf);
  assert.strictEqual((await hook({ action: 'publish', path: P, token: POC_TOKEN })).status, 403);
  assert.strictEqual((await hook({ action: 'read', path: P })).status, 403);
  assert.strictEqual((await hook({ action: 'read', path: 'live/abcdefghABCDEFGH' })).status, 200, 'Go Live untouched');
  // token removed entirely (what `stream-poc-token.sh disable` leaves) behaves the same
  await stopServer();
  await startServer({ STREAM_POC_ENABLED: '0', STREAM_POC_TOKEN: undefined });
  assert.strictEqual((await hook({ action: 'publish', path: P, token: POC_TOKEN })).status, 403);
  assert.strictEqual((await req('/stream-poc', { cookie: OWNER() })).status, 404);
});
