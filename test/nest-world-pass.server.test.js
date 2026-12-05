// CHG-180: /nest and socket 'world:enter' against a REAL server process, on temp data only.
// Throwaway MEMBER_TOKEN_SECRET / WORLD_TOKEN_SECRET; nothing is sent off box.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const memberToken = require('../lib/memberToken');
const { MESSAGES } = require('../lib/nestWorldPass');

const ROOT = path.join(__dirname, '..');
const SECRET = crypto.randomBytes(24).toString('hex'); // 48 chars
const WORLD = crypto.randomBytes(24).toString('hex');
const logs = [];
let dir; let port; let child;

function freePort() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

const usersSeed = () => [
  { username: 'Alice', email: 'alice@test.invalid', createdAt: '2026-01-01T00:00:00.000Z', verified: true, tokenVersion: 1 },
  { username: 'Bob', email: 'bob@test.invalid', createdAt: '2026-01-02T00:00:00.000Z', verified: true, tokenVersion: 2 },
  { username: 'Carol', email: 'carol@test.invalid', createdAt: '2026-01-03T00:00:00.000Z', verified: true, tokenVersion: 1 }
];

function makeCopy() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'chg180-srv-'));
  for (const f of ['server.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(d, f));
  for (const sub of ['lib', 'public', 'assets', 'admin', 'streampoc']) {
    const src = path.join(ROOT, sub);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(d, sub), { recursive: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(d, 'node_modules'), 'dir');
  fs.writeFileSync(path.join(d, 'users.json'), JSON.stringify(usersSeed(), null, 2));
  fs.mkdirSync(path.join(d, 'data'));
  return d;
}

function startServer(cwd, listenPort, extraEnv, logBuf) {
  const env = Object.assign({
    PATH: process.env.PATH,
    HOME: cwd,
    NEST_PORT: String(listenPort),
    MEMBER_TOKEN_SECRET: SECRET,
    WORLD_TOKEN_SECRET: WORLD,
    TAILGATE_POLL: '0',
    TRUST_PROXY: '1',
    LAST5_PATH: path.join(cwd, 'data', 'last5.txt')
  }, extraEnv || {});
  const proc = spawn(process.execPath, ['server.js'], { cwd, env });
  const onData = (d) => { for (const l of d.toString().split('\n')) if (l.trim()) logBuf.push(l); };
  proc.stdout.on('data', onData); proc.stderr.on('data', onData);
  return proc;
}

async function waitStarted(logBuf, ms = 15000) {
  const t0 = Date.now();
  while (!logBuf.some((l) => l.includes('Milliway chat running'))) {
    if (Date.now() - t0 > ms) throw new Error('server did not start: ' + logBuf.slice(-5).join(' | '));
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function stopProc(proc) {
  if (!proc) return;
  await new Promise((r) => { proc.once('exit', r); proc.kill('SIGTERM'); });
}

function client({ cookie, ip, ns, token, listenPort } = {}) {
  const headers = { 'X-Forwarded-For': ip || '198.51.100.10', Origin: 'http://127.0.0.1:3000' };
  if (cookie) headers.Cookie = cookie;
  const p = listenPort != null ? listenPort : port;
  const url = 'ws://127.0.0.1:' + p + '/socket.io/?EIO=4&transport=websocket' + (token ? '&token=' + encodeURIComponent(token) : '');
  const ws = new WebSocket(url, { headers });
  const c = { events: [], closed: false, ws, ready: null };
  const waiters = [];
  const pump = () => {
    for (const w of waiters.slice()) {
      const e = c.events.find((x, i) => i >= w.from && w.pred(x));
      if (e) { waiters.splice(waiters.indexOf(w), 1); w.res(e); }
    }
  };
  c.ready = new Promise((resolve, reject) => {
    ws.on('message', (m) => {
      const s = m.toString();
      if (s === '2') return ws.send('3');
      if (s[0] === '0') return ws.send(ns ? '40/' + ns + ',' : '40');
      if (s.startsWith('40')) { resolve(); return; }
      if (s.startsWith('44')) { c.events.push({ name: 'connect_error', data: s }); pump(); reject(new Error(s)); return; }
      if (s.startsWith('42')) {
        const body = ns ? s.slice(('42/' + ns + ',').length) : s.slice(2);
        try { const a = JSON.parse(body); c.events.push({ name: a[0], data: a[1] }); pump(); } catch (e) { /* ignore */ }
      }
    });
    ws.on('close', () => { c.closed = true; pump(); });
    ws.on('error', reject);
  });
  c.send = (name, data) => ws.send((ns ? '42/' + ns + ',' : '42') + JSON.stringify(data === undefined ? [name] : [name, data]));
  c.mark = () => c.events.length;
  c.wait = (name, pred = () => true, ms = 4000, from = c.events.length) => new Promise((res, rej) => {
    const w = { from, pred: (e) => e.name === name && pred(e.data), res };
    waiters.push(w);
    const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); rej(new Error('timeout waiting for ' + name + ' (seen: ' + c.events.slice(from).map((e) => e.name).join(', ') + ')')); }, ms);
    const r = w.res; w.res = (e) => { clearTimeout(t); r(e); };
    pump();
  });
  c.system = (re, ms, from) => c.wait('system', (t) => re.test(String(t)), ms, from).then((e) => e.data);
  c.close = () => { try { ws.close(); } catch (e) { /* ignore */ } };
  c.namesSince = (from) => c.events.slice(from).map((e) => e.name);
  return c;
}

const cookieFor = (name, tv) => 'nest_member=' + encodeURIComponent(memberToken.sign(SECRET, { u: name, tv }, 3600 * 1000));
async function join(opts) { const c = client(opts); await c.ready; c.send('join', {}); const j = await c.wait('joined'); c.joined = j.data; return c; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tokenFromUrl(url) {
  assert.ok(typeof url === 'string' && url.startsWith('https://chat.afirstflag.com/world?token='), 'unexpected url prefix');
  return decodeURIComponent(url.slice('https://chat.afirstflag.com/world?token='.length));
}

function assertWorldJwt(url, handle, socketId) {
  const tok = tokenFromUrl(url);
  const payload = jwt.verify(tok, WORLD);
  assert.strictEqual(payload.sub, handle);
  if (socketId) assert.strictEqual(payload.sid, socketId);
  assert.equal(typeof payload.jti, 'string');
  assert.equal(typeof payload.nonce, 'string');
  assert.ok(payload.exp - payload.iat >= 119 && payload.exp - payload.iat <= 121);
  return tok;
}

function assertSecretsNotLogged(logBuf, urls) {
  assert.ok(!logBuf.some((l) => l.includes(SECRET)), 'MEMBER_TOKEN_SECRET must not be logged');
  assert.ok(!logBuf.some((l) => l.includes(WORLD)), 'WORLD_TOKEN_SECRET must not be logged');
  for (const url of urls || []) {
    if (!url) continue;
    const tok = tokenFromUrl(url);
    assert.ok(!logBuf.some((l) => l.includes(tok)), 'pass token must not be logged');
  }
}

test.describe('shared server', { concurrency: 1 }, () => {
test.before(async () => {
  dir = makeCopy();
  port = await freePort();
  child = startServer(dir, port, null, logs);
  await waitStarted(logs);
});
test.after(async () => {
  await stopProc(child);
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('guest world:enter gets world:error with the /nest wording, and no system line or world:pass', async () => {
  const g = await join();
  assert.match(g.joined.username, /^Guest-User \d+$/);
  const from = g.mark();
  g.send('world:enter');
  const ev = await g.wait('world:error', () => true, 4000, from);
  assert.deepStrictEqual(ev.data, { message: MESSAGES.notRegistered });
  assert.ok(!g.namesSince(from).includes('world:pass'));
  const nestSys = g.events.slice(from).filter((e) => e.name === 'system' && /Nest World/.test(String(e.data)));
  assert.deepStrictEqual(nestSys, [], 'Enter must not also emit a /nest system line');
  g.close();
});

test('guest /nest still emits the same system line (not world:error)', async () => {
  const g = await join();
  const from = g.mark();
  g.send('chat message', '/nest');
  const t = await g.system(/Only registered members can enter Nest World/, 4000, from);
  assert.strictEqual(t, MESSAGES.notRegistered);
  assert.ok(!g.namesSince(from).includes('world:error'));
  assert.ok(!g.namesSince(from).includes('world:pass'));
  g.close();
});

test('member world:enter mints a pass to that socket only; /nest messages stay the same; one-active-pass is shared', async () => {
  const alice1 = await join({ cookie: cookieFor('Alice', 1) });
  const alice2 = await join({ cookie: cookieFor('Alice', 1) });
  const bob = await join({ cookie: cookieFor('Bob', 2) });
  assert.strictEqual(alice1.joined.username, 'Alice');
  assert.strictEqual(alice2.joined.username, 'Alice');
  assert.strictEqual(bob.joined.username, 'Bob');

  const a2from = alice2.mark();
  const bfrom = bob.mark();
  const a1from = alice1.mark();
  alice1.send('world:enter');
  const passEv = await alice1.wait('world:pass', (d) => d && d.url, 4000, a1from);
  const url = passEv.data.url;
  const tok = assertWorldJwt(url, 'Alice');
  const nestSys = alice1.events.slice(a1from).filter((e) => e.name === 'system' && /Nest World/.test(String(e.data)));
  assert.deepStrictEqual(nestSys, [], '/nest system line must not also be sent on Enter');

  // the other Alice tab and Bob must not receive this pass
  await sleep(300);
  assert.ok(!alice2.namesSince(a2from).includes('world:pass'), 'pass must not go to Alice\'s other tab');
  assert.ok(!bob.namesSince(bfrom).includes('world:pass'), 'pass must not go to Bob');

  // second Enter (same handle, other tab) is the already-active error
  const a2from2 = alice2.mark();
  alice2.send('world:enter');
  const err = await alice2.wait('world:error', () => true, 4000, a2from2);
  assert.deepStrictEqual(err.data, { message: MESSAGES.alreadyActive });

  // /nest on the first tab uses the same map and the same wording
  const nestFrom = alice1.mark();
  alice1.send('chat message', '/nest');
  const nestMsg = await alice1.system(/already have an active Nest World pass/, 4000, nestFrom);
  assert.strictEqual(nestMsg, MESSAGES.alreadyActive);
  assert.ok(!alice1.namesSince(nestFrom).includes('world:error'));

  // Bob can still mint (per-handle guard, not global)
  const bfrom2 = bob.mark();
  bob.send('world:enter');
  const bobPass = await bob.wait('world:pass', (d) => d && d.url, 4000, bfrom2);
  assertWorldJwt(bobPass.data.url, 'Bob');
  assert.notStrictEqual(bobPass.data.url, url);

  // the token works on the /nest namespace (same as a /nest-minted pass)
  const nest = client({ ns: 'nest', token: tok });
  await nest.ready;
  await nest.wait('joined');
  nest.close();

  assertSecretsNotLogged(logs, [url, bobPass.data.url]);
  alice1.close(); alice2.close(); bob.close();
});

test('/nest success wording is unchanged; a following world:enter is already-active', async () => {
  // Carol is unused in earlier tests so she has no active mint (Alice/Bob may still hold one for ~2 min).
  const carol = await join({ cookie: cookieFor('Carol', 1) });
  assert.strictEqual(carol.joined.username, 'Carol');
  const from = carol.mark();
  carol.send('chat message', '/nest');
  const line = await carol.system(/Nest World pass minted/, 4000, from);
  assert.ok(line.startsWith(MESSAGES.mintedPrefix), 'prefix mismatch');
  const url = line.slice(MESSAGES.mintedPrefix.length);
  assertWorldJwt(url, 'Carol');
  assert.ok(!carol.namesSince(from).includes('world:pass'));

  const from2 = carol.mark();
  carol.send('world:enter');
  const err = await carol.wait('world:error', () => true, 4000, from2);
  assert.deepStrictEqual(err.data, { message: MESSAGES.alreadyActive });
  assertSecretsNotLogged(logs, [url]);
  carol.close();
});
}); // shared server (serial: one nestMints map)

test('world:enter with no WORLD_TOKEN_SECRET: not-configured, same wording as /nest', async () => {
  const cwd = makeCopy();
  const logBuf = [];
  const p = await freePort();
  const proc = startServer(cwd, p, { WORLD_TOKEN_SECRET: '' }, logBuf);
  try {
    await waitStarted(logBuf);
    const a = await join({ cookie: cookieFor('Alice', 1), listenPort: p });
    const from = a.mark();
    a.send('world:enter');
    const ev = await a.wait('world:error', () => true, 4000, from);
    assert.deepStrictEqual(ev.data, { message: MESSAGES.notConfigured });
    const from2 = a.mark();
    a.send('chat message', '/nest');
    const line = await a.system(/not configured yet/, 4000, from2);
    assert.strictEqual(line, MESSAGES.notConfigured);
    assert.ok(logBuf.some((l) => l.includes('[nest] WORLD_TOKEN_SECRET is not set')));
    assert.ok(!logBuf.some((l) => l.includes(WORLD)), 'the main-suite secret must not appear here');
    a.close();
  } finally {
    await stopProc(proc);
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test('world:enter when Nest World is full: same wording as /nest', async () => {
  const cwd = makeCopy();
  const logBuf = [];
  const p = await freePort();
  const proc = startServer(cwd, p, { NEST_SIMULATE_FULL: '1' }, logBuf);
  try {
    await waitStarted(logBuf);
    const a = await join({ cookie: cookieFor('Alice', 1), listenPort: p });
    const from = a.mark();
    a.send('world:enter');
    const ev = await a.wait('world:error', () => true, 4000, from);
    assert.deepStrictEqual(ev.data, { message: MESSAGES.full });
    const from2 = a.mark();
    a.send('chat message', '/nest');
    const line = await a.system(/full right now/, 4000, from2);
    assert.strictEqual(line, MESSAGES.full);
    a.close();
  } finally {
    await stopProc(proc);
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
