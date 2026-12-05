// CHG-179: lib/streamPoc.js unit tests + tools/stream-poc-token.sh on a temp .env (nothing leaves this machine).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');
const poc = require('../lib/streamPoc');
const mediamtx = require('../lib/mediamtx');

const ROOT = path.join(__dirname, '..');
const TOKEN = 'poc-' + crypto.randomBytes(24).toString('hex'); // 52 chars, test only
const ON = { STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: TOKEN };

test('readConfig: off by default, needs flag + a 32+ char token, path validated with fallback', () => {
  assert.strictEqual(poc.readConfig({}).enabled, false);
  assert.strictEqual(poc.readConfig({ STREAM_POC_ENABLED: '1' }).enabled, false);
  assert.strictEqual(poc.readConfig({ STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: 'short-token' }).enabled, false);
  assert.strictEqual(poc.readConfig({ STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: 'a'.repeat(31) }).enabled, false);
  assert.strictEqual(poc.readConfig({ STREAM_POC_ENABLED: '0', STREAM_POC_TOKEN: TOKEN }).enabled, false);
  assert.strictEqual(poc.readConfig({ STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: 'a'.repeat(20) + ' ' + 'b'.repeat(20) }).enabled, false);
  const c = poc.readConfig(ON);
  assert.strictEqual(c.enabled, true);
  assert.strictEqual(c.streamPath, 'live/poc-andy-test');
  assert.strictEqual(poc.readConfig(Object.assign({ STREAM_POC_PATH: 'other_path1' }, ON)).streamPath, 'live/other_path1');
  for (const bad of ['short', '../etc/passwd', 'a b c d e f g h', 'x'.repeat(33)]) {
    assert.strictEqual(poc.readConfig(Object.assign({ STREAM_POC_PATH: bad }, ON)).streamPath, 'live/poc-andy-test', bad);
  }
  // the reserved path fits the CHG-177 MediaMTX path rule, so no MediaMTX config change is needed
  assert.ok(mediamtx.STREAM_PATH_RE.test('live/poc-andy-test'));
});

test('verifyHook: null for every other path (Go Live keeps its own rules)', () => {
  const p = poc.createStreamPoc({ env: ON });
  for (const pth of ['live/abcdefghABCDEFGH', 'live/poc-andy-tes', 'live/poc-andy-test/x', 'other', '', 'live/POC-ANDY-TEST']) {
    assert.strictEqual(p.verifyHook({ action: 'read', path: pth }), null, pth);
    assert.strictEqual(p.verifyHook({ action: 'publish', path: pth, token: TOKEN }), null, pth);
  }
  assert.strictEqual(poc.createStreamPoc({ env: {} }).verifyHook({ action: 'read', path: 'live/abcdefghABCDEFGH' }), null);
});

test('verifyHook: disabled denies every action on the reserved path, even with the right token', () => {
  for (const env of [{}, { STREAM_POC_ENABLED: '0', STREAM_POC_TOKEN: TOKEN }, { STREAM_POC_ENABLED: '1', STREAM_POC_TOKEN: 'short' }]) {
    const p = poc.createStreamPoc({ env });
    assert.strictEqual(p.enabled, false);
    for (const action of ['publish', 'read', 'playback', 'api']) {
      const r = p.verifyHook({ action, path: 'live/poc-andy-test', token: TOKEN });
      assert.strictEqual(r.ok, false);
      assert.strictEqual(r.status, 403);
    }
    assert.strictEqual(p.mintReadToken(), null);
  }
});

test('verifyHook: publish needs the exact token (token or password field); other actions refused', () => {
  const p = poc.createStreamPoc({ env: ON });
  const P = 'live/poc-andy-test';
  assert.deepStrictEqual(p.verifyHook({ action: 'publish', path: P, token: TOKEN }), { ok: true, status: 200 });
  assert.deepStrictEqual(p.verifyHook({ action: 'publish', path: '/' + P, password: TOKEN }), { ok: true, status: 200 });
  for (const bad of ['', TOKEN.slice(0, -1), TOKEN + 'x', TOKEN.toUpperCase(), 'x'.repeat(TOKEN.length)]) {
    const r = p.verifyHook({ action: 'publish', path: P, token: bad });
    assert.strictEqual(r.ok, false); assert.strictEqual(r.status, 401);
  }
  assert.strictEqual(p.verifyHook({ action: 'publish', path: P }).status, 401);
  assert.strictEqual(p.verifyHook({ action: 'playback', path: P, token: TOKEN }).status, 403);
  assert.strictEqual(p.verifyHook({ action: 'api', path: P, token: TOKEN }).status, 403);
  // the publish token is not a read token
  assert.strictEqual(p.verifyHook({ action: 'read', path: P, token: TOKEN }).status, 401);
});

test('read tokens: minted only when enabled, required for read, expire after 30 minutes', () => {
  let t = 1_000_000;
  const p = poc.createStreamPoc({ env: ON, now: () => t });
  const P = 'live/poc-andy-test';
  assert.strictEqual(p.verifyHook({ action: 'read', path: P }).status, 401);
  const m = p.mintReadToken();
  assert.strictEqual(m.expiresInSec, 1800);
  assert.ok(m.readToken.length >= 32);
  assert.notStrictEqual(m.readToken, TOKEN);
  assert.deepStrictEqual(p.verifyHook({ action: 'read', path: P, token: m.readToken }), { ok: true, status: 200 });
  assert.strictEqual(p.verifyHook({ action: 'read', path: P, token: m.readToken + 'x' }).status, 401);
  t += 29 * 60 * 1000;
  assert.strictEqual(p.verifyHook({ action: 'read', path: P, token: m.readToken }).ok, true);
  t += 61 * 1000;
  assert.strictEqual(p.verifyHook({ action: 'read', path: P, token: m.readToken }).status, 401);
  assert.strictEqual(p._readTokenCount(), 0);
  for (let i = 0; i < 80; i++) p.mintReadToken();
  assert.ok(p._readTokenCount() <= 50, 'capped');
});

test('wrapStore: our answer for the reserved path, the Go Live store for everything else', () => {
  const p = poc.createStreamPoc({ env: ON });
  const calls = [];
  const live = { verifyHook: (x) => { calls.push(x.path); return { ok: true, status: 200 }; } };
  const s = p.wrapStore(live);
  assert.strictEqual(s.verifyHook({ action: 'read', path: 'live/poc-andy-test' }).status, 401);
  assert.deepStrictEqual(calls, []);
  assert.strictEqual(s.verifyHook({ action: 'read', path: 'live/abcdefghABCDEFGH' }).ok, true);
  assert.deepStrictEqual(calls, ['live/abcdefghABCDEFGH']);
  // disabled: reserved path still never reaches the Go Live store (no public read on it)
  const off = poc.createStreamPoc({ env: {} }).wrapStore(live);
  assert.strictEqual(off.verifyHook({ action: 'read', path: 'live/poc-andy-test' }).status, 403);
  assert.strictEqual(calls.length, 1);
});

test('page files live outside public/, have no inline script, and never mention a token value', () => {
  assert.ok(poc.assetsPresent(path.join(ROOT, 'streampoc')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'stream-poc')));
  const html = fs.readFileSync(path.join(ROOT, 'streampoc', 'page.html'), 'utf8');
  assert.ok(!/<script>(?!<)|<script(?![^>]*src=)[^>]*>/.test(html), 'no inline script');
  assert.ok(!/\son[a-z]+=/i.test(html), 'no inline handlers');
  assert.ok(/src="\/stream-poc\/player\.js"/.test(html));
  const js = fs.readFileSync(path.join(ROOT, 'streampoc', 'player.js'), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js));
  assert.ok(/'Bearer ' \+ watch\.readToken/.test(js));
  assert.ok(/\/api\/stream-poc\/watch/.test(js));
  assert.ok(!/STREAM_POC_TOKEN/.test(js), 'player never refers to the publish token');
  assert.ok(/media-src 'self' blob:/.test(poc.PAGE_CSP) && /script-src 'self'/.test(poc.PAGE_CSP) && /frame-ancestors 'none'/.test(poc.PAGE_CSP));
});

// ---- tools/stream-poc-token.sh on a temp .env ----
const SCRIPT = path.join(ROOT, 'tools', 'stream-poc-token.sh');
function runTool(envFile, cmd) {
  return spawnSync('bash', [SCRIPT, cmd], { env: { PATH: process.env.PATH, ENV_FILE: envFile, HOME: os.tmpdir() }, encoding: 'utf8' });
}
function parseEnv(file) {
  const out = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const i = l.indexOf('='); if (i > 0) out[l.slice(0, i)] = l.slice(i + 1); }
  return out;
}

test('stream-poc-token.sh: set writes a 64-char token without printing it, keeps other lines, owner, mode and inode', { skip: process.getuid && process.getuid() === 0 ? 'running as root' : false }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'chg179-env-'));
  const f = path.join(d, '.env');
  fs.writeFileSync(f, 'MEDIAMTX_ENABLED=1\nMEDIAMTX_PUBLIC_BASE=/mtx\nSECRET_THING=keepme\nSTREAM_POC_ENABLED=0\n');
  fs.chmodSync(f, 0o600);
  const before = fs.statSync(f);
  const r = runTool(f, 'set');
  assert.strictEqual(r.status, 0, r.stderr);
  const e = parseEnv(f);
  assert.strictEqual(e.STREAM_POC_ENABLED, '1');
  assert.strictEqual(e.STREAM_POC_PATH, 'poc-andy-test');
  assert.match(e.STREAM_POC_TOKEN, /^[A-Za-z0-9_-]{64}$/);
  assert.strictEqual(e.SECRET_THING, 'keepme');
  assert.strictEqual(e.MEDIAMTX_ENABLED, '1');
  assert.ok(!r.stdout.includes(e.STREAM_POC_TOKEN) && !r.stderr.includes(e.STREAM_POC_TOKEN), 'token never printed');
  const after = fs.statSync(f);
  assert.strictEqual(after.ino, before.ino); assert.strictEqual(after.uid, before.uid); assert.strictEqual(after.mode & 0o777, 0o600);
  assert.strictEqual(fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('STREAM_POC_ENABLED=')).length, 1);
  assert.strictEqual(poc.readConfig(e).enabled, true, 'the app accepts what the script writes');

  const first = e.STREAM_POC_TOKEN;
  assert.strictEqual(runTool(f, 'set').status, 0);
  assert.notStrictEqual(parseEnv(f).STREAM_POC_TOKEN, first, 'set again rotates');

  const st = runTool(f, 'status');
  assert.strictEqual(st.status, 0);
  assert.match(st.stdout, /STREAM_POC_ENABLED=1/);
  assert.match(st.stdout, /present \(64 characters, value not shown\)/);
  assert.ok(!st.stdout.includes(parseEnv(f).STREAM_POC_TOKEN));

  const dis = runTool(f, 'disable');
  assert.strictEqual(dis.status, 0);
  const e2 = parseEnv(f);
  assert.strictEqual(e2.STREAM_POC_ENABLED, '0');
  assert.strictEqual(e2.STREAM_POC_TOKEN, undefined);
  assert.strictEqual(e2.SECRET_THING, 'keepme');
  assert.strictEqual(poc.readConfig(e2).enabled, false);
  assert.strictEqual(fs.statSync(f).ino, before.ino);
  fs.rmSync(d, { recursive: true, force: true });
});

test('stream-poc-token.sh: refuses a missing .env, bad commands, and (by code) root', () => {
  const r = runTool(path.join(os.tmpdir(), 'no-such-dir-chg179', '.env'), 'set');
  assert.notStrictEqual(r.status, 0);
  assert.ok(!fs.existsSync(path.join(os.tmpdir(), 'no-such-dir-chg179')));
  assert.strictEqual(runTool('/dev/null', 'rotate-all').status, 2);
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.ok(/id -u\)" -eq 0/.test(src) && /Refusing to run as root/.test(src));
  assert.ok(!/echo[^\n]*\$TOKEN|echo[^\n]*\$\{TOKEN/.test(src), 'never echoes the token');
  assert.ok(/cat "\$TMP" > "\$ENV_FILE"/.test(src) && !/mv "\$TMP"/.test(src), 'in-place rewrite, not mv');
});
