// CHG-178: the "N members" pill in the Who's here card (public/member-pill.js + public/index.html markup).
// No network beyond 127.0.0.1. Run: npm test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const pill = require('../public/member-pill.js');
const { memberCountRoute } = require('../lib/memberCount');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

function fakeEl() {
  const attrs = {};
  return {
    hidden: true, textContent: '', title: '',
    removeAttribute(k) { if (k === 'title') this.title = ''; delete attrs[k]; }
  };
}
function json(body, ok = true, status = 200) { return { ok, status, json: async () => body }; }
const tick = () => new Promise((r) => setImmediate(r));
function harness(fetchImpl) {
  let t = 0;
  const calls = [];
  const timers = [];
  const el = fakeEl();
  const api = pill.create({
    el,
    fetchFn: (u, o) => { calls.push({ u, o }); return fetchImpl(u, o); },
    now: () => t,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }
  });
  return { el, api, calls, timers, advance: (ms) => { t += ms; } };
}

test('labelFor: "1 member" singular, "N members" otherwise, junk -> null', () => {
  assert.strictEqual(pill.labelFor(1), '1 member');
  assert.strictEqual(pill.labelFor(0), '0 members');
  assert.strictEqual(pill.labelFor(2), '2 members');
  assert.strictEqual(pill.labelFor(1234), '1,234 members');
  for (const bad of [-1, 1.5, NaN, Infinity, '5', null, undefined, {}, [], true]) {
    assert.strictEqual(pill.labelFor(bad), null, String(bad));
  }
});

test('success shows the pill with the number only', async () => {
  const h = harness(async () => json({ members: 27 }));
  h.api.refresh();
  await tick(); await tick(); await tick();
  assert.strictEqual(h.el.hidden, false);
  assert.strictEqual(h.el.textContent, '27 members');
  assert.strictEqual(h.calls[0].u, '/api/member-count');
  assert.strictEqual(h.calls[0].o.credentials, 'omit');
  assert.strictEqual(h.calls[0].o.cache, 'no-store');
});

test('singular: one member reads "1 member"', async () => {
  const h = harness(async () => json({ members: 1 }));
  h.api.refresh();
  await tick(); await tick(); await tick();
  assert.strictEqual(h.el.textContent, '1 member');
});

test('failures hide the pill: network error, 503, 429, bad JSON shape, non-number', async () => {
  const cases = [
    async () => { throw new Error('offline'); },
    async () => json({ error: 'unavailable' }, false, 503),
    async () => json({ error: 'rate_limit' }, false, 429),
    async () => json({ nope: 1 }),
    async () => json({ members: '12' }),
    async () => json(null),
    async () => ({ ok: true, json: async () => { throw new Error('bad json'); } })
  ];
  for (const c of cases) {
    const h = harness(c);
    h.el.hidden = false; h.el.textContent = '9 members'; // was showing a good value
    h.api.refresh();
    await tick(); await tick(); await tick();
    assert.strictEqual(h.el.hidden, true);
    assert.strictEqual(h.el.textContent, ''); // never "0 members", never an error string
  }
});

test('a synchronous throw from fetch also hides the pill', async () => {
  const h = harness(() => { throw new Error('boom'); });
  h.api.refresh();
  await tick(); await tick(); await tick();
  assert.strictEqual(h.el.hidden, true);
});

test('refreshes are throttled: extra calls inside 10 s collapse into one timer', async () => {
  const h = harness(async () => json({ members: 5 }));
  h.api.refresh();
  await tick(); await tick(); await tick();
  assert.strictEqual(h.calls.length, 1);
  h.advance(2000);
  h.api.refresh(); h.api.refresh(); h.api.refresh();
  assert.strictEqual(h.calls.length, 1);
  assert.strictEqual(h.timers.length, 1);
  assert.strictEqual(h.timers[0].ms, pill.MIN_GAP_MS - 2000);
  h.advance(8000);
  h.timers[0].fn();
  await tick(); await tick(); await tick();
  assert.strictEqual(h.calls.length, 2);
  h.advance(pill.MIN_GAP_MS);
  h.api.refresh(); // enough time has passed: runs straight away
  assert.strictEqual(h.calls.length, 3);
});

test('end to end against the real memberCountRoute: number only, no names or emails reach the pill', async () => {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mp-')), 'users.json');
  fs.writeFileSync(p, JSON.stringify([{ username: 'Andy', email: 'andy@example.com' }, { username: 'Pete', email: 'pete@example.com' }, { username: 'Sam', email: 'sam@example.com' }]));
  const app = express();
  app.all('/api/member-count', memberCountRoute(p, { trustProxy: false }).handler);
  const s = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const base = 'http://127.0.0.1:' + s.address().port;
  const h = harness((u, o) => fetch(base + u, o));
  h.api.refresh();
  for (let i = 0; i < 20 && h.el.hidden; i++) await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(h.el.textContent, '3 members');
  assert.ok(!/andy|pete|sam|example/i.test(h.el.textContent + h.el.title));
  s.close();
});

test('markup: pill is in the Who\'s here header row next to "N online", hidden by default, gold, loaded before the page script', () => {
  const card = html.slice(html.indexOf('id="whoCard"'), html.indexOf('id="whoList"'));
  assert.match(card, /<div id="whoMeta"><span id="whoCount">0 online<\/span><span id="whoMembers" hidden><\/span><\/div>/);
  assert.ok(card.indexOf('id="whoCount"') < card.indexOf('id="whoMembers"'), 'pill sits after the online count');
  assert.ok(card.indexOf('class="live-head"') >= 0 && card.indexOf('id="whoMembers"') > card.indexOf('class="live-head"'));
  const rule = html.match(/#whoMembers\s*\{([^}]+)\}/);
  assert.ok(rule, '#whoMembers rule');
  assert.match(rule[1], /color:\s*#ffd700/);
  assert.match(rule[1], /rgba\(255,\s*215,\s*0,\s*0\.12\)/);
  assert.match(rule[1], /border-radius:\s*999px/);
  assert.match(rule[1], /white-space:\s*nowrap/);
  assert.match(html, /#whoMembers\[hidden\]\s*\{\s*display:\s*none;?\s*\}/);
  assert.match(html, /#whoMeta\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(html, /html\[data-theme="light"\] #whoMembers/);
  assert.ok(html.indexOf('/member-pill.js') > 0 && html.indexOf('/member-pill.js') < html.indexOf('AFF_memberPill.create') || html.indexOf('window.AFF_memberPill') > html.indexOf('/member-pill.js'));
});

test('page wiring: loads on page start, refreshes on presence join/update, uses no alerts, leaves /login and /auth alone', () => {
  assert.match(html, /window\.AFF_memberPill\.create\(/);
  const join = html.match(/socket\.on\('presence:join'[\s\S]*?\}\);/)[0];
  assert.match(join, /memberPill\.refresh\(\)/);
  const upd = html.match(/socket\.on\('presence:update'[\s\S]*?\}\);/)[0];
  assert.match(upd, /memberPill\.refresh\(\)/);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'member-pill.js'), 'utf8');
  assert.doesNotMatch(js, /alert\(|confirm\(|console\.(error|warn)/);
  assert.doesNotMatch(js, /\/login|\/auth/);
});

test('server serves /member-pill.js and /api/member-count is the unchanged CHG-132 route', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(server, /app\.all\('\/api\/member-count', memberCount\.handler\)/);
  assert.match(server, /express\.static\(path\.join\(__dirname, 'public'\)\)/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'member-pill.js')));
});
