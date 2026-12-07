// CHG-189: the "Not Featured" list (lib/notFeaturedRoster.json, GET /api/not-featured). Same card code as Featured.
// No network beyond 127.0.0.1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const F = require('../lib/featured');
const Card = require('../public/featured-card.js');

const ROOT = path.join(__dirname, '..');
const vid = (o) => '{"object_type":"video","videos":[{"url":"https://rumble.com/hls-vod/x/playlist.m3u8"}],"url":"https://rumble.com/' + o.id + '-ep.html","by":{"type":"channel","url":"' + o.ch + '","title":"X"},"live":' + o.live + ',"live_placeholder":false,"permalink_id":"' + o.id + '"}';

const ORDER = ['adammockler', 'deanwithers', 'hasanpiker', 'sneako', 'destiny', 'stephenking', 'billgates', 'piersmorgan', 'candaceowens', 'samharris'];
const NAMES = ['Adam Mockler', 'Dean Withers', 'Hasan Piker', 'Sneako', 'Destiny', 'Stephen King', 'Bill Gates', 'Piers Morgan', 'Candace Owens', 'Sam Harris'];
const PRIMARY = {
  adammockler: 'https://www.youtube.com/@adammockler',
  deanwithers: 'https://www.youtube.com/@deanwithrs',
  hasanpiker: 'https://www.twitch.tv/hasanabi',
  sneako: 'https://rumble.com/c/Sneako',
  destiny: 'https://kick.com/destiny',
  stephenking: 'https://x.com/StephenKing',
  billgates: 'https://www.youtube.com/@BillGates',
  piersmorgan: 'https://www.youtube.com/@PiersMorganUncensored',
  candaceowens: 'https://rumble.com/c/RealCandaceO',
  samharris: 'https://www.youtube.com/@samharrisorg',
};
const CHECKED = { sneako: 'https://rumble.com/c/Sneako', candaceowens: 'https://rumble.com/c/RealCandaceO' };
const byId = (id) => F.NOT_FEATURED.find((c) => c.id === id);

function serve(api) {
  const app = express();
  app.all('/api/not-featured', api.handler);
  return new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
}

test('NOT_FEATURED: Andy\'s ten, in the order he named them, ids distinct from Featured', () => {
  assert.deepStrictEqual(F.NOT_FEATURED.map((c) => c.id), ORDER);
  assert.deepStrictEqual(F.NOT_FEATURED.map((c) => c.name), NAMES);
  const feat = new Set(F.CREATORS.map((c) => c.id));
  for (const c of F.NOT_FEATURED) assert.ok(!feat.has(c.id), c.id + ' must not also be Featured');
  assert.ok(Object.isFrozen(F.NOT_FEATURED) && Object.isFrozen(F.NOT_FEATURED[0]) && Object.isFrozen(F.NOT_FEATURED[0].places));
  assert.deepStrictEqual(Object.fromEntries(F.NOT_FEATURED.map((c) => [c.id, c.primary.url])), PRIMARY);
});

test('NOT_FEATURED: only Sneako and Candace Owens have a Rumble liveCheck; no live override; every place valid', () => {
  assert.deepStrictEqual(Object.fromEntries(F.NOT_FEATURED.filter((c) => c.channel).map((c) => [c.id, c.channel])), CHECKED);
  for (const c of F.NOT_FEATURED) {
    assert.ok(!('liveLabel' in c) && !('liveLink' in c), c.id);
    assert.strictEqual(c.primary, c.places[0]);
    for (const p of c.places) assert.ok(F.validPlaceUrl(p.platform, p.url), c.id + ' ' + p.url);
  }
  // identity guards: the real Dean Withers channel is @deanwithrs (the lookalike @DeanWithers is a 72-subscriber channel); Adam's X is adammocklerr
  const all = JSON.stringify(F.NOT_FEATURED.map((c) => c.places));
  assert.ok(!all.includes('@DeanWithers') && !all.includes('x.com/DeanWithers') && !all.includes('x.com/AdamMockler"'));
  assert.ok(byId('deanwithers').places.some((p) => p.url === 'https://x.com/itsdeaann'));
  assert.ok(byId('adammockler').places.some((p) => p.url === 'https://x.com/adammocklerr'));
});

test('NOT_FEATURED: avatars are Rumble CDN (Sneako, Candace) or real 150x150 local files; nothing from X or YouTube', () => {
  for (const c of F.NOT_FEATURED) {
    assert.ok(c.avatar && F.AVATAR_RE.test(c.avatar), c.id);
    assert.ok(!JSON.stringify(c).match(/ytimg|ggpht|googleusercontent|twimg/), c.id);
    if (c.avatar.startsWith('/featured-avatars/')) {
      const buf = fs.readFileSync(path.join(ROOT, 'public', c.avatar));
      assert.ok(buf[0] === 0xff && buf[1] === 0xd8, c.id + ' is a JPEG');
      // JPEG SOF0/SOF2 marker holds height then width
      let i = 2; let dim = null;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xc0 || m === 0xc2) { dim = [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; break; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      assert.deepStrictEqual(dim, [150, 150], c.id + ' is 150x150');
    }
  }
  assert.ok(byId('sneako').avatar.startsWith('https://hugh.cdn.rumble.cloud/'));
  assert.ok(byId('candaceowens').avatar.startsWith('https://hugh.cdn.rumble.cloud/'));
  for (const id of ORDER.filter((x) => !CHECKED[x])) assert.strictEqual(byId(id).avatar, '/featured-avatars/' + id + '.jpg');
});

test('createFeatured({creators}): snapshot lists the ten, link-only except two Rumble checks; Featured is unchanged', () => {
  const s = F.createFeatured({ poll: false, creators: F.NOT_FEATURED }).snapshot();
  assert.deepStrictEqual(s.creators.map((c) => c.id), ORDER);
  for (const c of s.creators) {
    assert.strictEqual(c.live, false);
    assert.strictEqual(c.checked, !!CHECKED[c.id] || c.id === 'hasanpiker'); // CHG-190: Hasan's Twitch place is live-checked
    assert.strictEqual(c.href, PRIMARY[c.id]);
    assert.ok(!('liveOn' in c));
  }
  assert.strictEqual(F.createFeatured({ poll: false }).snapshot().creators.length, 29);
  assert.strictEqual(F.CREATORS.length, 29);
});

test('refresh checks only the two Rumble channels, in order; live badge says "LIVE on Rumble" with the watch page; link-only never fetched', async () => {
  const pages = {
    'https://rumble.com/c/Sneako': vid({ id: 'v1sn', live: true, ch: 'https://rumble.com/c/Sneako' }),
    'https://rumble.com/c/RealCandaceO': vid({ id: 'v2cd', live: false, ch: 'https://rumble.com/c/RealCandaceO' }),
  };
  const order = [];
  const fake = async (u) => { order.push(u); if (!pages[u]) throw new Error('unexpected ' + u); return { ok: true, text: async () => pages[u] }; };
  let t = 1000;
  const api = F.createFeatured({ poll: true, fetch: fake, now: () => t, cacheMs: 120000, timeoutMs: 1000, creators: F.NOT_FEATURED, checkTwitch: async () => new Map() });
  const s = await api.refresh();
  assert.deepStrictEqual(order, ['https://rumble.com/c/Sneako', 'https://rumble.com/c/RealCandaceO']);
  const m = Object.fromEntries(s.creators.map((c) => [c.id, c]));
  assert.strictEqual(m.sneako.live, true);
  assert.strictEqual(m.sneako.liveOn, 'Rumble');
  assert.strictEqual(m.sneako.watchUrl, 'https://rumble.com/v1sn-ep.html');
  assert.strictEqual(m.candaceowens.live, false);
  for (const id of ORDER.filter((x) => !CHECKED[x])) { assert.strictEqual(m[id].live, false); assert.strictEqual(m[id].checked, id === 'hasanpiker'); }
  const before = order.length;
  t += 30 * 1000; api.maybeRefresh(); await new Promise((r) => setImmediate(r));
  assert.strictEqual(order.length, before, 'fresh cache must not refetch');
  t += 91 * 1000; await api.maybeRefresh();
  assert.strictEqual(order.length, before + 2);
  // a refresh on this list never touches Featured's own cache
  assert.ok(!order.some((u) => u.includes('nickjfuentes')));
});

test('HTTP: GET /api/not-featured shape, HEAD ok, POST 405, 30/min rate limit, poll-off fetches nothing', async () => {
  let fetched = 0;
  const api = F.createFeatured({ poll: false, creators: F.NOT_FEATURED, fetch: async () => { fetched++; throw new Error('no'); } });
  const srv = await serve(api);
  const u = 'http://127.0.0.1:' + srv.address().port + '/api/not-featured';
  try {
    const r = await fetch(u);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('cache-control'), 'no-store');
    const j = await r.json();
    assert.strictEqual(j.polling, false);
    assert.deepStrictEqual(j.creators.map((c) => c.id), ORDER);
    assert.strictEqual((await fetch(u, { method: 'HEAD' })).status, 200);
    const p = await fetch(u, { method: 'POST' });
    assert.strictEqual(p.status, 405);
    let limited = 0;
    for (let i = 0; i < 40; i++) if ((await fetch(u)).status === 429) limited++;
    assert.ok(limited >= 1, 'rate limit applies');
    assert.strictEqual(fetched, 0);
  } finally { srv.close(); }
});

test('index.html: Not Featured card sits directly below Featured, title only, same row classes, hidden until loaded', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.match(html, /<h3>Not Featured<\/h3>/);
  const a = html.indexOf('<aside id="featuredCard"');
  const b = html.indexOf('<aside id="notFeaturedCard"');
  const closeA = html.indexOf('</aside>', a);
  assert.ok(a > 0 && b > closeA, 'Not Featured comes after Featured closes');
  assert.strictEqual(html.slice(closeA + '</aside>'.length, b).replace(/<!--[\s\S]*?-->/g, '').trim(), '', 'nothing between the two cards');
  const card = html.slice(b, html.indexOf('</aside>', b));
  assert.match(card, /class="glass" hidden/);
  assert.match(card, /<ul id="notFeaturedList" class="featured-list" tabindex="0" aria-label="Not Featured creators"><\/ul>/);
  // no extra copy: the only text in the card is the title
  assert.strictEqual(card.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), 'Not Featured');
  assert.match(html, /#notFeaturedCard\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(html, /url:\s*'\/api\/not-featured'/);
  assert.match(html, /<script src="\/featured-card\.js"><\/script>/);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'featured-card.js'), 'utf8');
  assert.doesNotMatch(js, /method:\s*['"]?POST/i);
});

test('featured-card.js: url option only accepts /api/not-featured, otherwise /api/featured; GET only; quiet on failure', async () => {
  const calls = [];
  const mk = (url) => {
    const tags = [];
    const El = function (tag) { this.tag = tag; this.children = []; this.attrs = {}; this.hidden = false; this.className = ''; this.textContent = ''; this.scrollTop = 0; const s = new Set(); this.classList = { add: (c) => s.add(c), remove: (c) => s.delete(c), has: (c) => s.has(c) }; tags.push(this); };
    El.prototype = {
      get firstChild() { return this.children[0] || null; },
      appendChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    };
    const d = { createElement: (t) => new El(t) };
    const list = d.createElement('ul');
    let mode = 'ok';
    const fetchFn = async (u, o) => { calls.push([u, o]); if (mode === 'throw') throw new Error('offline'); return { ok: true, json: async () => F.createFeatured({ poll: false, creators: F.NOT_FEATURED }).snapshot() }; };
    return { card: Card.create({ doc: d, list, fetchFn, url }), list, setMode: (m) => { mode = m; } };
  };
  const nf = mk('/api/not-featured');
  await nf.card.load();
  assert.strictEqual(nf.list.children.length, 10);
  const ids = nf.list.children.map((li) => li.children[0].getAttribute('data-featured-id'));
  assert.deepStrictEqual(ids, ORDER);
  const href = (id) => nf.list.children.find((li) => li.children[0].getAttribute('data-featured-id') === id).children[0].getAttribute('href');
  assert.strictEqual(href('hasanpiker'), 'https://www.twitch.tv/hasanabi');
  assert.strictEqual(nf.list.children.map((li) => li.children[0].children[0]).filter((e) => e.tag === 'img').length, 10);
  nf.setMode('throw'); await nf.card.load();
  assert.strictEqual(nf.list.children.length, 10, 'a failed load keeps the rows');
  const other = mk('/api/tailgate'); await other.card.load();
  const plain = mk(undefined); await plain.card.load();
  assert.deepStrictEqual(calls.map((c) => c[0]), ['/api/not-featured', '/api/not-featured', '/api/featured', '/api/featured']);
  for (const [, o] of calls) assert.ok(!o || !o.method || o.method === 'GET');
});

test('server.js mounts GET /api/not-featured with the NOT_FEATURED roster, no live POST', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(src, /app\.all\('\/api\/not-featured', notFeaturedApi\.handler\)/);
  assert.match(src, /creators:\s*featured\.NOT_FEATURED/);
});
