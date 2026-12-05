// CHG-180/181: unit tests for the shared Nest World pass mint (lib/nestWorldPass.js) and
// the Open World card wiring in public/index.html (CHG-181: blank-tab open, short fallback label).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const pass = require('../lib/nestWorldPass');

const SECRET = 'chg-180-unit-secret-not-used-anywhere-else';
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

function member(overrides = {}) {
  return Object.assign({ authState: 'authed', isGuest: false, username: 'Alice', id: 'sock-alice' }, overrides);
}

function mint(socket, extra = {}) {
  return pass.mint(socket, Object.assign({
    nestMints: extra.nestMints || new Map(),
    nestCount: extra.nestCount != null ? extra.nestCount : 0,
    nestCap: extra.nestCap != null ? extra.nestCap : 32,
    secret: extra.secret === undefined ? SECRET : extra.secret,
    now: extra.now,
    onMissingSecret: extra.onMissingSecret
  }, extra.opts || {}));
}

test('mint: registered member gets a world URL and a 120 s JWT with sub/sid/jti/nonce', () => {
  const nestMints = new Map();
  const r = mint(member(), { nestMints });
  assert.ok(r.url, r);
  assert.ok(r.url.startsWith('https://chat.afirstflag.com/world?token='));
  const token = decodeURIComponent(r.url.slice(r.url.indexOf('token=') + 6));
  const payload = jwt.verify(token, SECRET);
  assert.strictEqual(payload.sub, 'Alice');
  assert.strictEqual(payload.sid, 'sock-alice');
  assert.equal(typeof payload.jti, 'string');
  assert.ok(payload.jti.length > 0);
  assert.equal(typeof payload.nonce, 'string');
  assert.match(payload.nonce, /^[0-9a-f]{32}$/);
  const ttl = payload.exp - payload.iat;
  assert.ok(ttl >= 119 && ttl <= 121, 'expiresIn ~120s, got ' + ttl);
  const stored = nestMints.get('alice');
  assert.ok(stored);
  assert.strictEqual(stored.jti, payload.jti);
  assert.ok(stored.exp > Date.now() + 100000 && stored.exp <= Date.now() + pass.PASS_TTL_MS + 50);
});

test('mint: guest, unauthed, or blank handle get the not-registered message and no map entry', () => {
  for (const sock of [
    member({ authState: null, isGuest: true, username: 'Guest-User 1' }),
    member({ authState: 'authed', isGuest: true, username: 'Alice' }),
    member({ authState: null, isGuest: false, username: 'Alice' }),
    member({ username: '   ' }),
    member({ username: '' })
  ]) {
    const nestMints = new Map();
    const r = mint(sock, { nestMints });
    assert.deepStrictEqual(r, { error: pass.MESSAGES.notRegistered }, sock);
    assert.strictEqual(nestMints.size, 0);
  }
});

test('mint: one active pass per handle (any case) is the spam guard; a later now after expiry is allowed', () => {
  const nestMints = new Map();
  const t0 = 1_000_000_000_000;
  const first = mint(member(), { nestMints, now: t0 });
  assert.ok(first.url);
  const again = mint(member({ username: 'ALICE', id: 'other' }), { nestMints, now: t0 + 1000 });
  assert.deepStrictEqual(again, { error: pass.MESSAGES.alreadyActive });
  assert.strictEqual(nestMints.size, 1);
  // expired: purge + new mint
  const later = mint(member({ id: 'later' }), { nestMints, now: t0 + pass.PASS_TTL_MS });
  assert.ok(later.url, later);
  assert.notStrictEqual(later.url, first.url);
  assert.strictEqual(nestMints.size, 1);
  assert.strictEqual(nestMints.get('alice').exp, t0 + pass.PASS_TTL_MS + pass.PASS_TTL_MS);
});

test('mint: missing secret is fail-closed, logs via hook, and does not store a pass', () => {
  const nestMints = new Map();
  let n = 0;
  const r = mint(member(), { nestMints, secret: '', onMissingSecret() { n += 1; } });
  assert.deepStrictEqual(r, { error: pass.MESSAGES.notConfigured });
  assert.strictEqual(n, 1);
  assert.strictEqual(nestMints.size, 0);
  const r2 = mint(member(), { nestMints, secret: null });
  assert.deepStrictEqual(r2, { error: pass.MESSAGES.notConfigured });
});

test('mint: nestCount at cap is refused; nestCount is not incremented by a successful mint', () => {
  const r = mint(member(), { nestCount: 32, nestCap: 32 });
  assert.deepStrictEqual(r, { error: pass.MESSAGES.full });
  const nestMints = new Map();
  let nestCount = 0;
  const ok = mint(member(), { nestMints, nestCount, nestCap: 32 });
  assert.ok(ok.url);
  assert.strictEqual(nestCount, 0);
});

test('messages match the historical /nest wording exactly', () => {
  assert.strictEqual(pass.MESSAGES.full, 'The Nest World is full right now (32). Try again later.');
  assert.strictEqual(pass.MESSAGES.notRegistered, 'Only registered members can enter Nest World. Type /register or /login first.');
  assert.strictEqual(pass.MESSAGES.alreadyActive, 'You already have an active Nest World pass. Open that link or wait for it to expire (~2 min).');
  assert.strictEqual(pass.MESSAGES.notConfigured, 'Nest World is not configured yet. Try again later.');
  assert.strictEqual(pass.MESSAGES.mintedPrefix, 'Nest World pass minted (single-use, expires in ~2 minutes). Enter: ');
});

function worldCardBlock() {
  const start = html.indexOf("var enterBtn = document.getElementById('enterWorldBtn')");
  const end = html.indexOf("socket.on('world:error'");
  assert.ok(start > 0 && end > start, 'Enter IIFE not found');
  return html.slice(start, html.indexOf('})();', end));
}

test('Open World card: Enter opens a blank tab in the click, then navigates it; fallback is a short safe label, not the URL', () => {
  assert.match(html, /<aside id="worldCard"/);
  assert.match(html, /id="enterWorldBtn"/);
  assert.match(html, /id="worldStatus"/);
  assert.match(html, /#worldCard #worldStatus \{ overflow-wrap: anywhere; \}/);
  const block = worldCardBlock();
  assert.match(block, /socket\.emit\('world:enter'\)/);
  assert.match(block, /socket\.on\('world:pass'/);
  assert.match(block, /socket\.on\('world:error'/);
  // CHG-181: open about:blank synchronously in the click (no noopener feature — that always returns null)
  assert.match(block, /window\.open\('about:blank', '_blank'\)/);
  assert.match(block, /addEventListener\('click'/);
  const clickStart = block.indexOf("addEventListener('click'");
  const clickEnd = block.indexOf('});', clickStart);
  const click = block.slice(clickStart, clickEnd);
  assert.match(click, /window\.open\('about:blank', '_blank'\)/);
  assert.match(click, /socket\.emit\('world:enter'\)/);
  assert.ok(click.indexOf("window.open('about:blank', '_blank')") < click.indexOf("socket.emit('world:enter')"));
  assert.doesNotMatch(block, /window\.open\([^)]*noopener/);
  // on world:pass, sever opener and navigate the already-open tab
  assert.match(block, /pendingWorldWin\.opener = null/);
  assert.match(block, /pendingWorldWin\.location = url/);
  assert.match(block, /Pass ready — Nest World opened in a new tab\./);
  // close the blank tab on world:error or if no reply arrives
  assert.match(block, /closePendingWorldWin/);
  assert.match(block, /pendingWorldWin\.close\(/);
  assert.match(block, /setTimeout/);
  assert.match(block, /15000/);
  // fallback: short label, DOM APIs only, never the raw token URL as text
  assert.match(block, /document\.createElement\('a'\)/);
  assert.match(block, /a\.textContent = 'Open Nest World'/);
  assert.match(block, /a\.target = '_blank'/);
  assert.match(block, /a\.rel = 'noopener noreferrer'/);
  assert.match(block, /document\.createTextNode\('Popup blocked\. '/);
  assert.doesNotMatch(block, /a\.textContent = url/);
  assert.doesNotMatch(block, /innerHTML/);
  assert.match(block, /parsed\.hostname === 'chat\.afirstflag\.com'/);
  assert.match(block, /parsed\.protocol === 'https:'/);
  assert.match(block, /parsed\.pathname === '\/world'/);
  assert.match(block, /setWorldStatus\(msg, 'err'\)/);
});
