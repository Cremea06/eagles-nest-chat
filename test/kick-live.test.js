// CHG-192: Kick live checker (lib/kickLive.js), the multi-platform `lives` list for Featured (lib/featured.js, multiLive),
// and the card side: one pill per platform with short labels, and the "LIVE NOW" summary line (public/featured-card.js).
// No real network: every fetch here is a fake, and a guard makes any stray globalThis.fetch call fail the test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const K = require('../lib/kickLive');
const F = require('../lib/featured');
const Card = require('../public/featured-card.js');

const ROOT = path.join(__dirname, '..');
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => { throw new Error('real network is not allowed in tests: ' + u); };
test.after(() => { globalThis.fetch = realFetch; });

const jres = (o, extra) => ({ ok: true, text: async () => JSON.stringify(o), ...extra });
// Shapes recorded from the real public endpoint on 2026-12-09 (title, viewer count, thumbnail and ids removed).
const pubLive = (slug) => ({ id: 1, slug, verified: true, livestream: { id: 9, is_live: true, viewer_count: 5, session_title: 'x' } });
const pubOff = (slug) => ({ id: 1, slug, verified: true, livestream: null });

// ---- helpers: slugs ----
test('slugFromUrl: only plain https://kick.com/<channel>, lower-cased', () => {
  assert.strictEqual(K.slugFromUrl('https://kick.com/asmongold'), 'asmongold');
  assert.strictEqual(K.slugFromUrl('https://kick.com/Kagan_Dunlap'), 'kagan_dunlap');
  assert.strictEqual(K.slugFromUrl('https://kick.com/some-name'), 'some-name');
  for (const bad of ['https://www.kick.com/abc', 'http://kick.com/abc', 'https://kick.com/ab', 'https://kick.com/a/b', 'https://kick.com/abc?x=1',
    'https://kick.com/abc/', 'https://kick.com/categories', 'https://kick.com/browse', 'https://x.com/abc', null, 5]) {
    assert.strictEqual(K.slugFromUrl(bad), null, String(bad));
  }
});

test('cleanSlugs: lower-cases, de-duplicates, rejects anything that is not a channel name', () => {
  assert.deepStrictEqual(K.cleanSlugs(['Asmongold', 'asmongold', 'a_b-c']), ['asmongold', 'a_b-c']);
  for (const bad of [['a'], ['a b c'], ['../x'], ['a'.repeat(26)], [5], ['abc?x=1']]) assert.throws(() => K.cleanSlugs(bad), /bad slug/, JSON.stringify(bad));
  assert.deepStrictEqual(K.cleanSlugs(undefined), []);
});

// ---- parsers ----
test('parsePublic: live, offline; the answer must be about the channel we asked for', () => {
  assert.strictEqual(K.parsePublic(pubLive('asmongold'), 'asmongold'), true);
  assert.strictEqual(K.parsePublic(pubOff('asmongold'), 'asmongold'), false);
  assert.strictEqual(K.parsePublic({ slug: 'AsmonGold', livestream: { is_live: false } }, 'asmongold'), false, 'a livestream object that says not live is not live');
});

test('parsePublic: any unexpected shape throws (fail closed)', () => {
  const bad = [null, 'x', [], {}, { slug: 'asmongold' }, { slug: 'other', livestream: null }, { slug: 'asmongold', livestream: 'live' },
    { slug: 'asmongold', livestream: {} }, { slug: 'asmongold', livestream: { is_live: 'yes' } }, { slug: 'asmongold', livestream: [] }, { livestream: null }];
  for (const b of bad) assert.throws(() => K.parsePublic(b, 'asmongold'), /kick public/, JSON.stringify(b));
});

test('parseOfficial: live set from data[], missing channel is not live; bad shapes throw', () => {
  const body = { data: [{ slug: 'Asmongold', stream: { is_live: true } }, { slug: 'abc1', stream: { is_live: false } }, { slug: 'def2' }], message: 'OK' };
  assert.deepStrictEqual([...K.parseOfficial(body, ['asmongold', 'abc1', 'def2', 'gone9'])], [['asmongold', true], ['abc1', false], ['def2', false], ['gone9', false]]);
  for (const b of [null, [], {}, { data: {} }, { data: [null] }, { data: [{}] }, { data: [{ slug: 'a1b', stream: 'x' }] }]) {
    assert.throws(() => K.parseOfficial(b, ['a1b']), /kick official/, JSON.stringify(b));
  }
});

// ---- checker: public method ----
test('checker (public, no credentials): one GET per channel, plain headers, no credentials, no redirects, nothing but the live flag kept', async () => {
  const calls = [];
  const fetch = async (u, init) => { calls.push([u, init]); const slug = u.split('/').pop(); return jres(slug === 'asmongold' ? pubLive(slug) : pubOff(slug)); };
  const c = K.createKickChecker({ fetch, env: {} });
  assert.strictEqual(c.method, 'public');
  const m = await c.check(['asmongold', 'nickfuentes', 'Asmongold']);
  assert.deepStrictEqual([...m], [['asmongold', true], ['nickfuentes', false]]);
  assert.deepStrictEqual(calls.map((x) => x[0]).sort(), ['https://kick.com/api/v2/channels/asmongold', 'https://kick.com/api/v2/channels/nickfuentes']);
  for (const [, init] of calls) {
    assert.strictEqual(init.method, 'GET');
    assert.strictEqual(init.redirect, 'error');
    assert.ok(init.signal);
    assert.deepStrictEqual(Object.keys(init.headers).sort(), ['Accept', 'User-Agent']);
    assert.match(init.headers['User-Agent'], /^EaglesNest-Featured\//);
    assert.ok(!init.body);
  }
  assert.ok(!('viewer_count' in Object.fromEntries(m)) && [...m.values()].every((v) => typeof v === 'boolean'));
});

test('checker (public): a channel that errors is not live and logged (no body); the others still answer', async () => {
  const warns = [];
  const fetch = async (u) => {
    const slug = u.split('/').pop();
    if (slug === 'bad1') return { ok: false, status: 403, text: async () => '<html>Just a moment... secret-page-body</html>' };
    if (slug === 'bad2') return { ok: true, text: async () => '<html>not json</html>' };
    return jres(slug === 'asmongold' ? pubLive(slug) : pubOff(slug));
  };
  const c = K.createKickChecker({ fetch, env: {}, warn: (m) => warns.push(m) });
  const m = await c.check(['asmongold', 'bad1', 'bad2', 'nickfuentes']);
  assert.deepStrictEqual([...m].sort(), [['asmongold', true], ['bad1', false], ['bad2', false], ['nickfuentes', false]]);
  assert.strictEqual(warns.length, 2);
  assert.ok(warns.every((w) => !/secret-page-body|Just a moment/.test(w)));
  assert.match(warns.join('\n'), /http_403/);
  assert.match(warns.join('\n'), /not_json/);
});

test('checker (public) fails closed: if every channel fails (Cloudflare 403, network error, timeout, oversize) check() throws', async () => {
  const mk = (fetch, o) => K.createKickChecker({ fetch, env: {}, warn: () => {}, ...o });
  await assert.rejects(mk(async () => ({ ok: false, status: 403, text: async () => '' })).check(['abc1', 'def2']), /http_403/);
  await assert.rejects(mk(async () => { throw new Error('ECONNRESET'); }).check(['abc1']), /ECONNRESET/);
  await assert.rejects(mk(async () => ({ ok: true, text: async () => 'x'.repeat(2 * 1024 * 1024 + 1) })).check(['abc1']), /too_big/);
  await assert.rejects(mk(async (u, init) => new Promise((res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), { timeoutMs: 20 }).check(['abc1']), /aborted/);
  assert.deepStrictEqual([...await mk(async () => jres({})).check([])], []); // nothing asked: nothing to fail
});

// ---- checker: official method ----
test('checker (official): used only when BOTH env vars are set; token fetched once and reused; Bearer; slugs batched; secrets never logged', async () => {
  const calls = [];
  let clock = 1000000;
  const fetch = async (u, init) => {
    calls.push([u, init]);
    if (u === K.TOKEN_URL) return jres({ access_token: 'TOK-abc', token_type: 'Bearer', expires_in: 3600 });
    const slugs = new URL(u).searchParams.getAll('slug');
    return jres({ data: slugs.filter((s) => s !== 'gone1').map((s) => ({ slug: s, stream: { is_live: s === 'asmongold' } })), message: 'OK' });
  };
  const env = { KICK_CLIENT_ID: 'cid-123', KICK_CLIENT_SECRET: 'sec-456' };
  assert.strictEqual(K.createKickChecker({ fetch, env: { KICK_CLIENT_ID: 'only-id' } }).method, 'public');
  assert.strictEqual(K.createKickChecker({ fetch, env: { KICK_CLIENT_SECRET: 'only-secret' } }).method, 'public');
  const c = K.createKickChecker({ fetch, env, now: () => clock });
  assert.strictEqual(c.method, 'official');
  const m1 = await c.check(['asmongold', 'nickfuentes', 'gone1']);
  assert.deepStrictEqual([...m1], [['asmongold', true], ['nickfuentes', false], ['gone1', false]]);
  clock += 120000;
  await c.check(['asmongold']);
  assert.strictEqual(calls.filter((x) => x[0] === K.TOKEN_URL).length, 1, 'token reused');
  const tokenCall = calls.find((x) => x[0] === K.TOKEN_URL);
  assert.strictEqual(tokenCall[1].method, 'POST');
  assert.match(tokenCall[1].body, /grant_type=client_credentials/);
  const dataCalls = calls.filter((x) => x[0] !== K.TOKEN_URL);
  assert.strictEqual(dataCalls.length, 2);
  assert.match(dataCalls[0][0], /^https:\/\/api\.kick\.com\/public\/v1\/channels\?slug=asmongold&slug=nickfuentes&slug=gone1$/);
  assert.strictEqual(dataCalls[0][1].headers.Authorization, 'Bearer TOK-abc');
  assert.ok(!JSON.stringify(dataCalls.map((x) => x[0])).includes('sec-456'), 'the secret is never in a URL');
  // 60 channels = two requests (50 per request)
  const many = Array.from({ length: 60 }, (_, i) => 'chan' + String(i).padStart(2, '0'));
  calls.length = 0;
  await c.check(many);
  assert.strictEqual(calls.filter((x) => x[0] !== K.TOKEN_URL).length, 2);
});

test('checker (official): 401 drops the token and throws; a bad token answer throws; errors never print the secret', async () => {
  let tokens = 0;
  const fetch = async (u) => {
    if (u === K.TOKEN_URL) { tokens++; return jres({ access_token: 'T' + tokens, expires_in: 3600 }); }
    return { ok: false, status: 401, text: async () => 'nope' };
  };
  const c = K.createKickChecker({ fetch, env: { KICK_CLIENT_ID: 'cid-123', KICK_CLIENT_SECRET: 'sec-456' } });
  await assert.rejects(c.check(['abc1']), /http_401/);
  await assert.rejects(c.check(['abc1']), /http_401/);
  assert.strictEqual(tokens, 2, 'a new token was fetched after the 401');
  const bad = K.createKickChecker({ fetch: async () => jres({ nope: 1 }), env: { KICK_CLIENT_ID: 'cid-123', KICK_CLIENT_SECRET: 'sec-456' } });
  await assert.rejects(bad.check(['abc1']), (e) => /bad token answer/.test(e.message) && !/sec-456|cid-123/.test(e.message + (e.stack || '')));
});

// ---- rosters ----
const kickPlaces = (list) => list.filter((c) => c.kick.length).map((c) => [c.id, c.kick.map((k) => k.slug)]);

test('rosters: which Featured rows get a Kick check (verified, official channels only); Not Featured gets none', () => {
  assert.deepStrictEqual(kickPlaces(F.CREATORS), [
    ['nickjfuentes', ['nickfuentes']], ['Asmongold', ['asmongold']], ['myrongaines', ['freshandfit', 'myrongainesx']],
    ['beardsonbeardly', ['beardsonbeardly']], ['clavicular', ['clavicular']], ['kagandunlap', ['kagan_dunlap']],
    ['johnmcentee', ['johnmcentee']], ['ryadfudl', ['ryadsreport']],
  ]);
  assert.deepStrictEqual(kickPlaces(F.NOT_FEATURED), []);
  for (const c of F.CREATORS) for (const k of c.kick) assert.ok(c.places.some((p) => p.platform === 'kick' && p.url === k.url));
  // kick places that stay plain links (not checked): Alex Jones (unverified, 24/7 loop), Gypsy Crusader (unverified); Sam Hyde has none
  const linkOnlyKick = F.CREATORS.filter((c) => c.places.some((p) => p.platform === 'kick') && !c.kick.length).map((c) => c.id);
  assert.deepStrictEqual(linkOnlyKick, ['alexjones', 'gypsycrusader']);
  // the places a card shows never expose the liveCheck flag
  const snap = F.createFeatured({ poll: false, multiLive: true }).snapshot();
  assert.ok(snap.creators.every((c) => c.places.every((p) => Object.keys(p).sort().join() === 'platform,url')));
});

test('loadRoster: liveCheck on a place is only for kick and must be true; a kick liveCheck place must be a plain channel URL', () => {
  const mk = (pl) => ({ creators: [{ id: 'x1', name: 'X', avatar: null, liveCheck: null, places: [pl] }] });
  assert.strictEqual(F.loadRoster(mk({ platform: 'kick', url: 'https://kick.com/abcd', liveCheck: true }))[0].kick[0].slug, 'abcd');
  assert.deepStrictEqual([...F.loadRoster(mk({ platform: 'kick', url: 'https://kick.com/abcd' }))[0].kick], [], 'a plain kick place is only a link');
  assert.throws(() => F.loadRoster(mk({ platform: 'kick', url: 'https://kick.com/categories', liveCheck: true })), /kick liveCheck place/);
  assert.throws(() => F.loadRoster(mk({ platform: 'kick', url: 'https://kick.com/abc/videos', liveCheck: true })), /invalid place|kick liveCheck place/);
  assert.throws(() => F.loadRoster(mk({ platform: 'kick', url: 'https://kick.com/abcd', liveCheck: 'yes' })), /liveCheck on a place/);
  assert.throws(() => F.loadRoster(mk({ platform: 'x', url: 'https://x.com/abcd', liveCheck: true })), /liveCheck on a place/);
});

// ---- API: lives list and precedence ----
const rumbleOnly = (ids) => async (c) => ({ live: ids.includes(c.id), watchUrl: 'https://rumble.com/v1abc-ep.html' });
const twitchSet = (logins) => async (asked) => new Map(asked.map((l) => [l, logins.includes(l)]));
const kickSet = (slugs) => async (asked) => new Map(asked.map((l) => [l, slugs.includes(l)]));
async function snap(rumbleIds, twitchLogins, kickSlugs, extra = {}) {
  const api = F.createFeatured({ poll: true, multiLive: true, checkChannel: rumbleOnly(rumbleIds), checkTwitch: twitchSet(twitchLogins), checkKick: kickSet(kickSlugs), ...extra });
  const s = await api.refresh();
  return Object.fromEntries(s.creators.map((c) => [c.id, c]));
}

test('lives: Twitch + Kick -> two entries, Twitch first; liveOn/liveLink stay the primary (Twitch)', async () => {
  const m = await snap([], ['zackrawrr'], ['asmongold']);
  assert.strictEqual(m.Asmongold.live, true);
  assert.deepStrictEqual(m.Asmongold.lives, [{ platform: 'Twitch', link: 'https://www.twitch.tv/zackrawrr' }, { platform: 'Kick', link: 'https://kick.com/asmongold' }]);
  assert.strictEqual(m.Asmongold.liveOn, 'Twitch');
  assert.strictEqual(m.Asmongold.liveLink, 'https://www.twitch.tv/zackrawrr');
  assert.ok(!('watchUrl' in m.Asmongold));
  assert.strictEqual(m.Asmongold.href, 'https://rumble.com/c/Asmongold');
});

test('lives: Rumble wins the primary fields; Rumble + Twitch + Kick all appear, in that order', async () => {
  const m = await snap(['Asmongold'], ['zackrawrr'], ['asmongold']);
  assert.deepStrictEqual(m.Asmongold.lives.map((l) => l.platform), ['Rumble', 'Twitch', 'Kick']);
  assert.strictEqual(m.Asmongold.lives[0].link, 'https://rumble.com/v1abc-ep.html');
  assert.strictEqual(m.Asmongold.liveOn, 'Rumble');
  assert.strictEqual(m.Asmongold.watchUrl, 'https://rumble.com/v1abc-ep.html');
  assert.ok(!('liveLink' in m.Asmongold));
});

test('lives: Kick only -> primary is Kick (liveOn "Kick", liveLink = the channel); a Rumble row without a watch page links its channel', async () => {
  const m = await snap([], [], ['nickfuentes']);
  assert.strictEqual(m.nickjfuentes.live, true);
  assert.strictEqual(m.nickjfuentes.liveOn, 'Kick');
  assert.strictEqual(m.nickjfuentes.liveLink, 'https://kick.com/nickfuentes');
  assert.deepStrictEqual(m.nickjfuentes.lives, [{ platform: 'Kick', link: 'https://kick.com/nickfuentes' }]);
  const noWatch = await snap(['nickjfuentes'], [], [], { checkChannel: async () => ({ live: true }) });
  assert.deepStrictEqual(noWatch.nickjfuentes.lives, [{ platform: 'Rumble', link: 'https://rumble.com/c/nickjfuentes' }]);
  assert.ok(!('watchUrl' in noWatch.nickjfuentes));
});

test('lives: Alex Jones keeps his "X" override exactly (primary fields and the X entry); Twitch adds a second entry, his unchecked Kick place never does', async () => {
  const m = await snap(['alexjones'], [], ['alexjonesnetwork']);
  assert.strictEqual(m.alexjones.liveOn, 'X');
  assert.strictEqual(m.alexjones.liveLink, 'https://x.com/RealAlexJones');
  assert.ok(!('watchUrl' in m.alexjones));
  assert.deepStrictEqual(m.alexjones.lives, [{ platform: 'X', link: 'https://x.com/RealAlexJones' }]);
  const t = await snap(['alexjones'], ['alexjonesnetwork'], []);
  assert.deepStrictEqual(t.alexjones.lives.map((l) => l.platform), ['X', 'Twitch']);
  assert.strictEqual(t.alexjones.liveOn, 'X');
  const none = await snap([], [], ['alexjonesnetwork', 'gypsycrusader']);
  assert.strictEqual(none.alexjones.live, false);
  assert.strictEqual(none.gypsycrusader.live, false);
});

test('lives: nobody live -> empty list, live false; every Featured row has the list; creators without a Kick place are unaffected', async () => {
  const m = await snap([], [], []);
  for (const c of Object.values(m)) { assert.strictEqual(c.live, false); assert.deepStrictEqual(c.lives, []); assert.ok(!('liveOn' in c)); }
  assert.strictEqual(m.elonmusk.checked, false);
  assert.strictEqual(m.ryadfudl.checked, true, 'a Kick check makes the row a checked row');
  const k = await snap([], [], ['kagan_dunlap', 'freshandfit', 'myrongainesx']);
  assert.deepStrictEqual(k.kagandunlap.lives, [{ platform: 'Kick', link: 'https://kick.com/kagan_dunlap' }]);
  assert.deepStrictEqual(k.myrongaines.lives, [{ platform: 'Kick', link: 'https://kick.com/freshandfit' }], 'two Kick channels: one Kick entry, the first live one');
  assert.strictEqual(k.elonmusk.live, false);
});

test('Not Featured is unchanged: no lives field, no Kick check even when the checker would say live, same keys as before', async () => {
  let kickCalls = 0;
  const api = F.createFeatured({ poll: true, creators: F.NOT_FEATURED, checkChannel: rumbleOnly(['sneako']), checkTwitch: twitchSet(['hasanabi']), checkKick: async () => { kickCalls++; return new Map(); } });
  const s = await api.refresh();
  assert.strictEqual(kickCalls, 0);
  for (const c of s.creators) assert.ok(!('lives' in c), c.id);
  const m = Object.fromEntries(s.creators.map((c) => [c.id, c]));
  assert.strictEqual(m.hasanpiker.liveOn, 'Twitch');
  assert.strictEqual(m.sneako.liveOn, 'Rumble');
  assert.strictEqual(m.sneako.watchUrl, 'https://rumble.com/v1abc-ep.html');
  // a Not Featured row with a Kick check in its roster is still never Kick-checked without multiLive
  const roster = F.loadRoster({ creators: [{ id: 'k1', name: 'K', avatar: null, liveCheck: null, places: [{ platform: 'kick', url: 'https://kick.com/kone', liveCheck: true }] }] });
  const solo = F.createFeatured({ poll: true, creators: roster, checkKick: async () => { kickCalls++; return new Map([['kone', true]]); } });
  const r = (await solo.refresh()).creators[0];
  assert.strictEqual(kickCalls, 0);
  assert.strictEqual(r.live, false);
  assert.strictEqual(r.checked, false);
  assert.ok(!('lives' in r));
});

test('fail closed: a Kick error shows nobody live on Kick (never the last known flag); Rumble and Twitch carry on', async () => {
  let kickMode = 'ok';
  const api = F.createFeatured({
    poll: true, multiLive: true, now: (() => { let t = 0; return () => (t += 200000); })(),
    checkChannel: rumbleOnly(['Asmongold']), checkTwitch: twitchSet(['zackrawrr']),
    checkKick: async (asked) => { if (kickMode === 'throw') throw new Error('http_403'); if (kickMode === 'garbage') return null; return new Map(asked.map((l) => [l, l === 'asmongold'])); },
  });
  const warn = console.warn; const warns = []; console.warn = (...a) => warns.push(a.join(' '));
  try {
    const a = (await api.refresh()).creators.find((c) => c.id === 'Asmongold');
    assert.deepStrictEqual(a.lives.map((l) => l.platform), ['Rumble', 'Twitch', 'Kick']);
    kickMode = 'throw';
    const b = (await api.refresh()).creators.find((c) => c.id === 'Asmongold');
    assert.deepStrictEqual(b.lives.map((l) => l.platform), ['Rumble', 'Twitch']);
    kickMode = 'garbage';
    const c = (await api.refresh()).creators.find((x) => x.id === 'Asmongold');
    assert.deepStrictEqual(c.lives.map((l) => l.platform), ['Rumble', 'Twitch']);
  } finally { console.warn = warn; }
  assert.match(warns.join('\n'), /kick check failed: http_403/);
});

test('cadence: one Kick call per refresh with every Kick channel, the 120 s cache is shared, poll off means no Kick call', async () => {
  let t = 1000000; const asked = [];
  const mk = (poll) => F.createFeatured({ poll, multiLive: true, now: () => t, checkChannel: rumbleOnly([]), checkTwitch: twitchSet([]), checkKick: async (s) => { asked.push(s); return new Map(); } });
  const api = mk(true);
  await api.maybeRefresh();
  assert.strictEqual(asked.length, 1);
  assert.deepStrictEqual(asked[0], ['nickfuentes', 'asmongold', 'freshandfit', 'myrongainesx', 'beardsonbeardly', 'clavicular', 'kagan_dunlap', 'johnmcentee', 'ryadsreport']);
  t += 60000; await api.maybeRefresh();
  assert.strictEqual(asked.length, 1, 'inside the cache window: no new call');
  t += 61000; await api.maybeRefresh();
  assert.strictEqual(asked.length, 2);
  await mk(false).refresh();
  assert.strictEqual(asked.length, 2, 'FEATURED_POLL=0: nothing leaves the process');
});

test('default wiring: the Kick checker goes through the injected fetch (one public GET per Kick channel), nothing else leaves the process', async () => {
  const urls = [];
  const fetch = async (u, init) => {
    urls.push(u);
    if (u.startsWith(K.PUBLIC_URL)) { const slug = u.slice(K.PUBLIC_URL.length); return jres(slug === 'asmongold' ? pubLive(slug) : pubOff(slug)); }
    return { ok: true, text: async () => '<html></html>' }; // Rumble pages: not a Rumble video page, so those checks just fail quietly
  };
  const warn = console.warn; console.warn = () => {};
  let s;
  try {
    const api = F.createFeatured({ poll: true, multiLive: true, fetch, checkTwitch: twitchSet([]), env: {} });
    s = await api.refresh();
  } finally { console.warn = warn; }
  const kickUrls = urls.filter((u) => u.startsWith(K.PUBLIC_URL)).map((u) => u.slice(K.PUBLIC_URL.length)).sort();
  assert.deepStrictEqual(kickUrls, ['asmongold', 'beardsonbeardly', 'clavicular', 'freshandfit', 'johnmcentee', 'kagan_dunlap', 'myrongainesx', 'nickfuentes', 'ryadsreport']);
  assert.ok(urls.every((u) => u.startsWith(K.PUBLIC_URL) || u.startsWith('https://rumble.com/c/')));
  const a = s.creators.find((c) => c.id === 'Asmongold');
  assert.deepStrictEqual(a.lives, [{ platform: 'Kick', link: 'https://kick.com/asmongold' }]);
  // no title, viewer count, thumbnail or image fields in the payload
  assert.ok(!/session_title|viewer|thumbnail|livestream/.test(JSON.stringify(s)));
});

test('every link in a lives list passes the card\'s own link check', async () => {
  const m = await snap(['nickjfuentes', 'Asmongold', 'alexjones'], ['zackrawrr', 'alexjonesnetwork', 'clavicular', 'kagan_dunlap'], ['nickfuentes', 'asmongold', 'freshandfit', 'beardsonbeardly', 'clavicular', 'kagan_dunlap', 'johnmcentee', 'ryadsreport']);
  let n = 0;
  for (const c of Object.values(m)) for (const l of c.lives) { n++; assert.strictEqual(Card.safeUrl(l.link), l.link, l.link); assert.ok(Card.LIVE_ON[l.platform], l.platform); }
  assert.ok(n >= 12);
});

// ---- card: pills ----
function fakeDoc() {
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.attrs = {}; this.hidden = false; this.className = ''; this.textContent = ''; this.scrollTop = 0; }
    get firstChild() { return this.children[0] || null; }
    appendChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    find(cls) { if ((' ' + this.className + ' ').includes(' ' + cls + ' ')) return this; for (const c of this.children) { const f = c.find(cls); if (f) return f; } return null; }
    text() { return this.textContent + this.children.map((c) => c.text()).join(''); }
  }
  return { createElement: (tag) => new El(tag) };
}
const mkRow = (id, name, o = {}) => ({ id, name, avatar: null, href: 'https://x.com/' + id, platform: 'x', places: [], checked: true, live: !!(o.lives && o.lives.length), ...o });
const liveRow = (id, name, lives, extra) => mkRow(id, name, { lives, liveOn: lives[0].platform, liveLink: lives[0].link, ...extra });
const T = { platform: 'Twitch', link: 'https://www.twitch.tv/zackrawrr' };
const KI = { platform: 'Kick', link: 'https://kick.com/asmongold' };
const RU = { platform: 'Rumble', link: 'https://rumble.com/v7abc-ep.html' };
const X = { platform: 'X', link: 'https://x.com/RealAlexJones' };

test('card: one pill per live platform, side by side, short text, own link, title + aria-label keep "live on"; row link = primary', () => {
  const doc = fakeDoc(); const list = doc.createElement('ul');
  const card = Card.create({ doc, list, fetchFn: async () => null });
  assert.strictEqual(card.render({ creators: [mkRow('plain1', 'Plain'), liveRow('Asmongold', 'Asmongold', [T, KI])] }), true);
  const li = list.children[0];
  assert.strictEqual(li.children[0].getAttribute('data-featured-id'), 'Asmongold', 'live first');
  assert.strictEqual(li.children[0].getAttribute('href'), 'https://www.twitch.tv/zackrawrr');
  assert.strictEqual(li.children[0].getAttribute('title'), 'Asmongold is live on Twitch and Kick');
  const pills = li.children[2].children;
  assert.deepStrictEqual(pills.map((p) => p.text()), ['Twitch', 'Kick']);
  assert.deepStrictEqual(pills.map((p) => p.getAttribute('href')), ['https://www.twitch.tv/zackrawrr', 'https://kick.com/asmongold']);
  assert.deepStrictEqual(pills.map((p) => p.getAttribute('aria-label')), ['Asmongold is live on Twitch', 'Asmongold is live on Kick']);
  assert.deepStrictEqual(pills.map((p) => p.getAttribute('title')), ['Live on Twitch', 'Live on Kick']);
  for (const p of pills) { assert.strictEqual(p.tag, 'a'); assert.strictEqual(p.children[0].className, 'dot'); assert.ok(!/live on/i.test(p.text())); assert.strictEqual(p.getAttribute('rel'), 'noopener noreferrer'); }
  assert.strictEqual(list.children[1].children[2].children.length, 0, 'not live: no pills');
  // the pill link is never inside the name link
  assert.ok(!li.children[0].children.some((c) => c.tag === 'a'));
});

test('card: short labels are exactly the platform names; "LIVE on" is gone from the renderer', () => {
  const doc = fakeDoc(); const list = doc.createElement('ul');
  const card = Card.create({ doc, list, fetchFn: async () => null });
  card.render({ creators: [liveRow('a1', 'A', [RU]), liveRow('b2', 'B', [T]), liveRow('c3', 'C', [KI]), liveRow('d4', 'D', [X]), liveRow('e5', 'E', [{ platform: 'YouTube', link: 'https://www.youtube.com/@abc' }])] });
  assert.deepStrictEqual(list.children.map((li) => li.children[2].children[0].text()), ['Rumble', 'Twitch', 'Kick', 'X', 'YouTube']);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'featured-card.js'), 'utf8');
  assert.doesNotMatch(js, /'LIVE on '/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write|eval\(/);
});

test('card: an older answer (only liveOn/liveLink/watchUrl, e.g. Not Featured) gives one pill; bad platforms and bad links are dropped; one pill per platform', () => {
  const rows = Card.arrange([
    mkRow('old1', 'Old', { live: true, liveOn: 'Twitch', liveLink: 'https://www.twitch.tv/hasanabi' }),
    mkRow('old2', 'Old2', { live: true, liveOn: 'Rumble', watchUrl: 'https://rumble.com/v7abc-ep.html' }),
    mkRow('odd3', 'Odd', { live: true, lives: [{ platform: 'Twitter', link: 'https://x.com/a' }, { platform: 'Kick', link: 'https://evil.io/pwn' }, null, { platform: 'Kick', link: 'https://kick.com/abcd' }, { platform: 'Kick', link: 'https://kick.com/efgh' }] }),
    mkRow('off4', 'Off', { live: false, lives: [T] }),
    mkRow('nolive5', 'NoLive', { live: true, lives: [] }),
  ]);
  const by = Object.fromEntries(rows.map((r) => [r.c.id, r]));
  assert.deepStrictEqual(by.old1.lives, [{ platform: 'Twitch', link: 'https://www.twitch.tv/hasanabi' }]);
  assert.deepStrictEqual(by.old2.lives, [{ platform: 'Rumble', link: 'https://rumble.com/v7abc-ep.html' }]);
  assert.deepStrictEqual(by.odd3.lives.map((l) => l.platform), ['Kick'], 'unknown platform dropped, duplicate platform dropped');
  assert.ok(by.odd3.lives.every((l) => Card.safeUrl(l.link) === l.link), 'a bad link falls back to the creator\'s own safe link');
  assert.strictEqual(by.off4.live, false, 'live must be true');
  assert.strictEqual(by.nolive5.live, false);
});

// ---- card: summary ----
const sumText = (el) => (el.hidden ? '(hidden)' : el.children.map((c) => (c.className === 'featured-summary-label' ? c.text().toUpperCase() : c.text())).join(' | '));

test('summary: counts people per platform, fixed order, only platforms with 1+, hidden when nobody is live', () => {
  const doc = fakeDoc(); const el = doc.createElement('div'); el.hidden = true;
  const s = Card.createSummary({ doc, el, include: ['featured'] });
  const rows = Card.arrange([
    liveRow('a1', 'A', [RU]), liveRow('b2', 'B', [RU]), liveRow('c3', 'C', [T, KI]), liveRow('d4', 'D', [X]), mkRow('e5', 'E'),
  ]);
  s.update('featured', rows);
  assert.strictEqual(el.hidden, false);
  assert.strictEqual(sumText(el), 'LIVE NOW | Twitch 1 | Rumble 2 | Kick 1 | X 1');
  assert.deepStrictEqual(Card.countLives(rows), { Rumble: 2, Twitch: 1, Kick: 1, X: 1 });
  // the label and each count are separate nodes (bold count)
  assert.strictEqual(el.children[1].children[0].tag, 'b');
  assert.strictEqual(el.children[1].children[0].textContent, '1');
  // one platform at a time and nobody live
  s.update('featured', Card.arrange([liveRow('a1', 'A', [KI]), mkRow('b2', 'B')]));
  assert.strictEqual(sumText(el), 'LIVE NOW | Kick 1');
  s.update('featured', Card.arrange([mkRow('a1', 'A'), mkRow('b2', 'B')]));
  assert.strictEqual(el.hidden, true);
  assert.strictEqual(el.children.length, 0);
});

test('summary: a person counts once per platform they are live on (never twice on one), Alex counts under X', () => {
  const doc = fakeDoc(); const el = doc.createElement('div');
  const s = Card.createSummary({ doc, el, include: ['featured'] });
  s.update('featured', Card.arrange([liveRow('alexjones', 'Alex Jones', [X]), liveRow('dup1', 'Dup', [T, T, KI])]));
  assert.strictEqual(sumText(el), 'LIVE NOW | Twitch 1 | Kick 1 | X 1');
});

test('summary: which cards count is the one include list: Featured only now; add Not Featured later and both are summed', () => {
  const featured = Card.arrange([liveRow('a1', 'A', [T, KI]), liveRow('b2', 'B', [RU])]);
  const notFeatured = Card.arrange([liveRow('h1', 'Hasan', [T])]);
  const run = (include) => {
    const doc = fakeDoc(); const el = doc.createElement('div');
    const s = Card.createSummary({ doc, el, include });
    s.update('featured', featured); s.update('notFeatured', notFeatured);
    return sumText(el);
  };
  assert.strictEqual(run(['featured']), 'LIVE NOW | Twitch 1 | Rumble 1 | Kick 1');
  assert.strictEqual(run(['featured', 'notFeatured']), 'LIVE NOW | Twitch 2 | Rumble 1 | Kick 1');
  assert.strictEqual(run(['notFeatured']), 'LIVE NOW | Twitch 1');
  assert.strictEqual(run([]), '(hidden)');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.match(html, /var LIVE_NOW_COUNTS = \['featured'\];/, 'the shipped setting is Featured only');
  assert.match(html, /createSummary\(\{ doc: document, el: document\.getElementById\('featuredSummary'\), include: LIVE_NOW_COUNTS \}\)/);
  assert.match(html, /id="featuredSummary"[^>]*hidden/);
  assert.match(html, /liveNow\.update\('featured', rows\)/);
  assert.match(html, /liveNow\.update\('notFeatured', rows\)/);
});

test('summary is fed by the card: onRender gets the arranged rows after each render; a throwing summary never breaks the list', () => {
  const doc = fakeDoc(); const list = doc.createElement('ul'); const el = doc.createElement('div');
  const s = Card.createSummary({ doc, el, include: ['featured'] });
  const card = Card.create({ doc, list, fetchFn: async () => null, onRender: (rows) => s.update('featured', rows) });
  card.render({ creators: [liveRow('a1', 'A', [T, KI]), mkRow('b2', 'B')] });
  assert.strictEqual(sumText(el), 'LIVE NOW | Twitch 1 | Kick 1');
  card.render({ creators: [mkRow('a1', 'A'), mkRow('b2', 'B')] });
  assert.strictEqual(el.hidden, true);
  const bad = Card.create({ doc, list: doc.createElement('ul'), fetchFn: async () => null, onRender: () => { throw new Error('boom'); } });
  assert.strictEqual(bad.render({ creators: [mkRow('a1', 'A')] }), true);
});

test('card refresh: pills are rebuilt only when the live platforms change (focus is not lost on a refresh)', () => {
  const doc = fakeDoc(); const list = doc.createElement('ul');
  const card = Card.create({ doc, list, fetchFn: async () => null });
  card.render({ creators: [liveRow('a1', 'A', [T])] });
  const first = list.children[0].children[2].children[0];
  card.render({ creators: [liveRow('a1', 'A', [T])] });
  assert.strictEqual(list.children[0].children[2].children[0], first, 'same data: same pill node');
  card.render({ creators: [liveRow('a1', 'A', [T, KI])] });
  assert.deepStrictEqual(list.children[0].children[2].children.map((p) => p.text()), ['Twitch', 'Kick']);
  card.render({ creators: [mkRow('a1', 'A')] });
  assert.strictEqual(list.children[0].children[2].children.length, 0);
});

// ---- page ----
test('index.html: static first-paint rows use the new row structure; stretched-link CSS; light-theme rules for the summary', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.strictEqual((html.match(/<li class="featured-row">/g) || []).length, 4);
  assert.doesNotMatch(html, /class="live-badge featured-live" hidden/);
  assert.match(html, /\.featured-item::after \{ content: ""; position: absolute; inset: 0;/);
  assert.match(html, /\.featured-pills \{[^}]*z-index: 1;/);
  assert.match(html, /\.featured-summary\[hidden\] \{ display: none; \}/);
  assert.match(html, /html\[data-theme="light"\] #featuredCard \.sum-item/);
  // Not Featured gets no summary element
  assert.doesNotMatch(html.slice(html.indexOf('id="notFeaturedCard"'), html.indexOf('id="notFeaturedCard"') + 400), /featured-summary/);
});

test('server.js: Featured is created with multiLive, Not Featured is not; no new route and no POST', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(src, /featuredApi = featured\.createFeatured\(\{ getTailgate: \(\) => tailgateState\.get\(\), multiLive: true \}\)/);
  assert.match(src, /notFeaturedApi = featured\.createFeatured\(\{ creators: featured\.NOT_FEATURED \}\)/);
  const lib = fs.readFileSync(path.join(ROOT, 'lib', 'kickLive.js'), 'utf8');
  assert.doesNotMatch(lib, /method: 'PUT'|method: 'DELETE'|method: 'PATCH'/);
  assert.doesNotMatch(lib, /console\.(log|warn|error)\([^)]*(secret|KICK_CLIENT)/i);
});
