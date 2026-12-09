// CHG-190: Twitch live checker (lib/twitchLive.js) and its use by Featured / Not Featured rows (lib/featured.js).
// No real network: every fetch here is a fake, and a guard makes any stray globalThis.fetch call fail the test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = require('../lib/twitchLive');
const F = require('../lib/featured');

const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => { throw new Error('real network is not allowed in tests: ' + u); };
test.after(() => { globalThis.fetch = realFetch; });

const jres = (o, extra) => ({ ok: true, text: async () => JSON.stringify(o), ...extra });

// ---- fixtures (shapes recorded from the real gql endpoint on 2026-12-06, titles and ids removed) ----
const GQL_LIVE_OFFLINE = [{ data: {
  u0: { login: 'zackrawrr', stream: { type: 'live' } },
  u1: { login: 'hasanabi', stream: null },
  u2: null,
}, extensions: { durationMilliseconds: 25, requestID: 'x' } }];
const LOGINS = ['zackrawrr', 'hasanabi', 'nonexistentxyz'];

test('loginFromUrl: only plain https://www.twitch.tv/<channel>, lower-cased', () => {
  assert.strictEqual(W.loginFromUrl('https://www.twitch.tv/zackrawrr'), 'zackrawrr');
  assert.strictEqual(W.loginFromUrl('https://www.twitch.tv/HasanAbi'), 'hasanabi');
  for (const bad of ['https://twitch.tv/x1x', 'http://www.twitch.tv/abc', 'https://www.twitch.tv/ab', 'https://www.twitch.tv/a/b',
    'https://www.twitch.tv/abc?x=1', 'https://www.twitch.tv/abc/', 'https://www.twitch.tv/a-b', 'https://x.com/abc', 'https://www.twitch.tv/directory', null, 5]) {
    assert.strictEqual(W.loginFromUrl(bad), null, String(bad));
  }
});

test('gqlQuery: one aliased user() per channel, stream type only, nothing else requested', () => {
  const q = W.gqlQuery(['a_b', 'cde']);
  assert.strictEqual(q, 'query{u0:user(login:"a_b"){login stream{type}} u1:user(login:"cde"){login stream{type}}}');
  assert.ok(!/title|viewer|preview|thumbnail|image|logo/i.test(q));
});

test('parseGql: live, offline and unknown channel', () => {
  const m = W.parseGql(GQL_LIVE_OFFLINE, LOGINS);
  assert.deepStrictEqual([...m], [['zackrawrr', true], ['hasanabi', false], ['nonexistentxyz', false]]);
});

test('parseGql: a stream that is not type "live" (e.g. rerun) is not live; plain object body also accepted', () => {
  const m = W.parseGql({ data: { u0: { login: 'a1b', stream: { type: 'rerun' } }, u1: { login: 'c1d', stream: { type: 'live' } } } }, ['a1b', 'c1d']);
  assert.deepStrictEqual([...m], [['a1b', false], ['c1d', true]]);
});

test('parseGql: any unexpected shape throws (fail closed)', () => {
  const bad = [
    null, 'x', [], [{}], [{ data: null }], [{ errors: [{ message: 'nope' }] }], [{ data: {} }],
    [{ data: { u0: { login: 'a1b' } } }],                          // stream key gone
    [{ data: { u0: { login: 'a1b', stream: 'live' } } }],          // stream not an object
    [{ data: { u0: { login: 'a1b', stream: { type: 5 } } } }],
    [{ data: { u0: 'x' } }],
  ];
  for (const b of bad) assert.throws(() => W.parseGql(b, ['a1b']), /twitch gql/, JSON.stringify(b));
  // an answer that covers fewer channels than were asked for is never trusted
  assert.throws(() => W.parseGql([{ data: { u0: { login: 'a1b', stream: null } } }], ['a1b', 'c1d']), /missing/);
});

test('parseHelix: live set from data[], case-insensitive; bad shapes throw', () => {
  const body = { data: [{ user_login: 'ZackRawrr', type: 'live' }, { user_login: 'other', type: '' }], pagination: {} };
  assert.deepStrictEqual([...W.parseHelix(body, ['zackrawrr', 'hasanabi', 'other'])], [['zackrawrr', true], ['hasanabi', false], ['other', false]]);
  assert.deepStrictEqual([...W.parseHelix({ data: [] }, ['a1b'])], [['a1b', false]]);
  for (const b of [null, {}, { data: {} }, { data: [{}] }, { data: [null] }]) assert.throws(() => W.parseHelix(b, ['a1b']), /twitch helix/);
});

test('cleanLogins: lower-cases, de-duplicates, rejects anything that is not a channel name', () => {
  assert.deepStrictEqual(W.cleanLogins(['HasanAbi', 'hasanabi', 'zackrawrr']), ['hasanabi', 'zackrawrr']);
  for (const bad of [['a"b'], ['ab'], ['a b c'], ['a'.repeat(26)], [5], ['x}{y']]) assert.throws(() => W.cleanLogins(bad), /bad login/);
});

test('checker (gql, no credentials): ONE POST for all channels, public Client-ID, no secrets, no redirects', async () => {
  const calls = [];
  const fake = async (u, o) => { calls.push([u, o]); return jres(GQL_LIVE_OFFLINE); };
  const c = W.createTwitchChecker({ fetch: fake, env: {} });
  assert.strictEqual(c.method, 'gql');
  const m = await c.check(LOGINS);
  assert.strictEqual(calls.length, 1);
  const [u, o] = calls[0];
  assert.strictEqual(u, 'https://gql.twitch.tv/gql');
  assert.strictEqual(o.method, 'POST');
  assert.strictEqual(o.headers['Client-ID'], W.GQL_CLIENT_ID);
  assert.ok(!('Authorization' in o.headers));
  assert.strictEqual(o.redirect, 'error');
  assert.ok(o.signal);
  assert.strictEqual(JSON.parse(o.body)[0].query, W.gqlQuery(LOGINS));
  assert.strictEqual(m.get('zackrawrr'), true);
  assert.strictEqual(m.get('hasanabi'), false);
});

test('checker (gql): more than 25 channels are sent in batches', async () => {
  const sizes = [];
  const fake = async (u, o) => {
    const q = JSON.parse(o.body)[0].query;
    const n = (q.match(/user\(login/g) || []).length;
    sizes.push(n);
    const data = {}; for (let i = 0; i < n; i++) data['u' + i] = { login: 'x', stream: null };
    return jres([{ data }]);
  };
  const logins = Array.from({ length: 60 }, (_, i) => 'chan' + String(i).padStart(3, '0'));
  const m = await W.createTwitchChecker({ fetch: fake, env: {} }).check(logins);
  assert.deepStrictEqual(sizes, [25, 25, 10]);
  assert.strictEqual(m.size, 60);
});

test('checker fails closed: http error, bad json, oversize body, network error and timeout all throw', async () => {
  const mk = (fake, ms) => W.createTwitchChecker({ fetch: fake, env: {}, timeoutMs: ms || 1000 });
  await assert.rejects(mk(async () => ({ ok: false, status: 503, text: async () => '' })).check(['a1b']), /http_503/);
  await assert.rejects(mk(async () => ({ ok: true, text: async () => '<html>' })).check(['a1b']), /not_json/);
  await assert.rejects(mk(async () => ({ ok: true, text: async () => ' '.repeat(2 * 1024 * 1024) })).check(['a1b']), /too_big/);
  await assert.rejects(mk(async () => { throw new Error('ECONNRESET'); }).check(['a1b']), /ECONNRESET/);
  await assert.rejects(mk(async () => jres([{ data: null, errors: [{ message: 'x' }] }])).check(['a1b']), /no data/);
  const hang = (u, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); });
  const t0 = Date.now();
  await assert.rejects(mk(hang, 50).check(['a1b']), /aborted/);
  assert.ok(Date.now() - t0 < 1000, 'the timeout must fire');
});

test('checker (helix): used only when BOTH env vars are set; token fetched once and reused; Bearer + Client-ID; live set parsed', async () => {
  const calls = [];
  let t = 1000;
  const fake = async (u, o) => {
    calls.push([u, o]);
    if (u === W.TOKEN_URL) return jres({ access_token: 'tok-abc', expires_in: 3600, token_type: 'bearer' });
    return jres({ data: [{ user_login: 'zackrawrr', type: 'live' }] });
  };
  assert.strictEqual(W.createTwitchChecker({ fetch: fake, env: { TWITCH_CLIENT_ID: 'cid' } }).method, 'gql');
  assert.strictEqual(W.createTwitchChecker({ fetch: fake, env: { TWITCH_CLIENT_SECRET: 'sec' } }).method, 'gql');
  const c = W.createTwitchChecker({ fetch: fake, env: { TWITCH_CLIENT_ID: 'cid', TWITCH_CLIENT_SECRET: 'sec' }, now: () => t });
  assert.strictEqual(c.method, 'helix');
  let m = await c.check(['zackrawrr', 'HasanAbi']);
  assert.deepStrictEqual([...m], [['zackrawrr', true], ['hasanabi', false]]);
  assert.strictEqual(calls[0][0], W.TOKEN_URL);
  assert.match(calls[0][1].body, /grant_type=client_credentials/);
  const [u, o] = calls[1];
  assert.strictEqual(u, W.HELIX_URL + '?user_login=zackrawrr&user_login=hasanabi&type=live&first=100');
  assert.strictEqual(o.headers.Authorization, 'Bearer tok-abc');
  assert.strictEqual(o.headers['Client-ID'], 'cid');
  t += 120000;
  await c.check(['zackrawrr']);
  assert.strictEqual(calls.filter(([x]) => x === W.TOKEN_URL).length, 1, 'token reused');
  t += 3600 * 1000;
  await c.check(['zackrawrr']);
  assert.strictEqual(calls.filter(([x]) => x === W.TOKEN_URL).length, 2, 'token refreshed after it expires');
});

test('checker (helix): 401 drops the token (new one next time), then fails closed; bad token answer throws', async () => {
  let tokens = 0; let mode = '401';
  const fake = async (u) => {
    if (u === W.TOKEN_URL) { tokens++; return jres({ access_token: 't' + tokens, expires_in: 3600 }); }
    if (mode === '401') return { ok: false, status: 401, text: async () => '{}' };
    return jres({ data: [] });
  };
  const c = W.createTwitchChecker({ fetch: fake, env: { TWITCH_CLIENT_ID: 'a', TWITCH_CLIENT_SECRET: 'b' } });
  await assert.rejects(c.check(['a1b']), /http_401/);
  mode = 'ok';
  assert.deepStrictEqual([...await c.check(['a1b'])], [['a1b', false]]);
  assert.strictEqual(tokens, 2);
  const bad = W.createTwitchChecker({ fetch: async () => jres({ nope: 1 }), env: { TWITCH_CLIENT_ID: 'a', TWITCH_CLIENT_SECRET: 'b' } });
  await assert.rejects(bad.check(['a1b']), /bad token/);
});

test('helix errors never print the client secret', async () => {
  const warns = [];
  const orig = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try {
    const api = F.createFeatured({
      poll: true, creators: F.NOT_FEATURED, checkChannel: async () => ({ live: false }),
      fetch: async () => ({ ok: false, status: 400, text: async () => '' }),
      env: { TWITCH_CLIENT_ID: 'idvalue', TWITCH_CLIENT_SECRET: 'supersecretvalue' },
    });
    await api.refresh();
  } finally { console.warn = orig; }
  assert.ok(warns.some((w) => /twitch check failed/.test(w)));
  assert.ok(!warns.join(' ').includes('supersecretvalue'));
});

// ---- rosters ----
test('rosters: which rows get a Twitch check (every twitch place)', () => {
  const featured = F.CREATORS.filter((c) => c.twitch.length).map((c) => [c.id, c.twitch.map((t) => t.login)]);
  assert.deepStrictEqual(featured, [
    ['Asmongold', ['zackrawrr']], ['alexjones', ['alexjonesnetwork']], ['clavicular', ['clavicular']], ['kagandunlap', ['kagan_dunlap']],
  ]);
  const notFeatured = F.NOT_FEATURED.filter((c) => c.twitch.length).map((c) => [c.id, c.twitch.map((t) => t.login)]);
  assert.deepStrictEqual(notFeatured, [['hasanpiker', ['hasanabi']]]);
  for (const c of [...F.CREATORS, ...F.NOT_FEATURED]) for (const t of c.twitch) assert.ok(c.places.some((p) => p.url === t.url));
});

test('Asmongold: Rumble stays primary and keeps its Rumble check; Twitch place is zackrawrr (not the dormant asmongold login)', () => {
  const a = F.CREATORS.find((c) => c.id === 'Asmongold');
  assert.strictEqual(a.primary.url, 'https://rumble.com/c/Asmongold');
  assert.strictEqual(a.channel, 'https://rumble.com/c/Asmongold');
  assert.deepStrictEqual(a.places.map((p) => p.platform + ' ' + p.url), ['rumble https://rumble.com/c/Asmongold', 'twitch https://www.twitch.tv/zackrawrr', 'kick https://kick.com/asmongold']); // CHG-192 adds the Kick place
  assert.ok(!JSON.stringify(a).includes('twitch.tv/asmongold'));
});

test('loadRoster: a twitch place must be a plain channel URL', () => {
  const mk = (url) => ({ creators: [{ id: 'x1', name: 'X', avatar: null, liveCheck: null, places: [{ platform: 'twitch', url }] }] });
  assert.strictEqual(F.loadRoster(mk('https://www.twitch.tv/abcd'))[0].twitch[0].login, 'abcd');
  for (const bad of ['https://www.twitch.tv/directory', 'https://www.twitch.tv/ab', 'https://www.twitch.tv/abc/videos']) {
    assert.throws(() => F.loadRoster(mk(bad)), /twitch place|invalid place/, bad);
  }
  const noTw = F.loadRoster({ creators: [{ id: 'x1', name: 'X', avatar: null, liveCheck: null, places: [{ platform: 'x', url: 'https://x.com/abc' }] }] });
  assert.deepStrictEqual([...noTw[0].twitch], []);
});

// ---- precedence ----
const only = (ids) => async (c) => ({ live: ids.includes(c.id), watchUrl: 'https://rumble.com/v1abc-ep.html' });
const twitchLiveSet = (logins) => async (asked) => new Map(asked.map((l) => [l, logins.includes(l)]));
async function snap(rumbleIds, twitchLogins, creators, extra) {
  const api = F.createFeatured({ poll: true, creators, checkChannel: only(rumbleIds), checkTwitch: twitchLiveSet(twitchLogins), ...extra });
  const s = await api.refresh();
  return Object.fromEntries(s.creators.map((c) => [c.id, c]));
}

test('precedence: Twitch only -> LIVE on Twitch, link = that Twitch channel, no Rumble watchUrl, row still sorted/linked by the card', async () => {
  const m = await snap([], ['zackrawrr'], F.CREATORS);
  assert.strictEqual(m.Asmongold.live, true);
  assert.strictEqual(m.Asmongold.checked, true);
  assert.strictEqual(m.Asmongold.liveOn, 'Twitch');
  assert.strictEqual(m.Asmongold.liveLink, 'https://www.twitch.tv/zackrawrr');
  assert.ok(!('watchUrl' in m.Asmongold));
  assert.strictEqual(m.Asmongold.href, 'https://rumble.com/c/Asmongold'); // primary place unchanged
  assert.strictEqual(m.clavicular.live, false);
  assert.strictEqual(m.nickjfuentes.live, false);
});

test('precedence: Rumble and Twitch both live -> Rumble wins (LIVE on Rumble + watch page)', async () => {
  const m = await snap(['Asmongold'], ['zackrawrr'], F.CREATORS);
  assert.strictEqual(m.Asmongold.live, true);
  assert.strictEqual(m.Asmongold.liveOn, 'Rumble');
  assert.strictEqual(m.Asmongold.watchUrl, 'https://rumble.com/v1abc-ep.html');
  assert.ok(!('liveLink' in m.Asmongold));
});

test('precedence: Rumble only -> unchanged (LIVE on Rumble)', async () => {
  const m = await snap(['Asmongold'], [], F.CREATORS);
  assert.strictEqual(m.Asmongold.liveOn, 'Rumble');
  assert.strictEqual(m.Asmongold.watchUrl, 'https://rumble.com/v1abc-ep.html');
});

test('precedence: roster override (Alex Jones "LIVE on X") wins over Rumble and Twitch when his Rumble is live', async () => {
  for (const tw of [[], ['alexjonesnetwork']]) {
    const m = await snap(['alexjones'], tw, F.CREATORS);
    assert.strictEqual(m.alexjones.live, true);
    assert.strictEqual(m.alexjones.liveOn, 'X');
    assert.strictEqual(m.alexjones.liveLink, 'https://x.com/RealAlexJones');
    assert.ok(!('watchUrl' in m.alexjones));
  }
});

test('precedence: Alex Jones live on Twitch only -> LIVE on Twitch (the X override relabels his Rumble signal, it is not a claim about Twitch)', async () => {
  const m = await snap([], ['alexjonesnetwork'], F.CREATORS);
  assert.strictEqual(m.alexjones.live, true);
  assert.strictEqual(m.alexjones.liveOn, 'Twitch');
  assert.strictEqual(m.alexjones.liveLink, 'https://www.twitch.tv/alexjonesnetwork');
});

test('Not Featured: Hasan Piker (twitch hasanabi) is checked, others unchanged; Rumble rows still win', async () => {
  const m = await snap([], ['hasanabi'], F.NOT_FEATURED);
  assert.strictEqual(m.hasanpiker.live, true);
  assert.strictEqual(m.hasanpiker.checked, true);
  assert.strictEqual(m.hasanpiker.liveOn, 'Twitch');
  assert.strictEqual(m.hasanpiker.liveLink, 'https://www.twitch.tv/hasanabi');
  assert.strictEqual(m.hasanpiker.href, 'https://www.twitch.tv/hasanabi');
  for (const id of ['adammockler', 'deanwithers', 'destiny', 'stephenking', 'billgates', 'piersmorgan', 'samharris']) {
    assert.strictEqual(m[id].live, false); assert.strictEqual(m[id].checked, false);
  }
  const both = await snap(['sneako'], ['hasanabi'], F.NOT_FEATURED);
  assert.strictEqual(both.sneako.liveOn, 'Rumble');
  assert.strictEqual(both.hasanpiker.liveOn, 'Twitch');
});

test('a channel with no Twitch place is never reported live by Twitch, even if the checker invents an answer', async () => {
  const m = await snap([], ['zackrawrr', 'adammockler', 'sneako', 'whoever'], F.NOT_FEATURED);
  assert.strictEqual(m.sneako.live, false);
  assert.strictEqual(m.adammockler.live, false);
});

// ---- fail closed and cadence ----
test('fail closed: a Twitch error shows not live (never the last known flag); Rumble keeps its own last-known behaviour', async () => {
  let twitchMode = 'ok';
  const warns = []; const orig = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try {
    const api = F.createFeatured({
      poll: true, checkChannel: only([]),
      checkTwitch: async (l) => { if (twitchMode === 'throw') throw new Error('http_500'); return new Map(l.map((x) => [x, x === 'zackrawrr'])); },
    });
    let s = await api.refresh();
    assert.strictEqual(s.creators.find((c) => c.id === 'Asmongold').live, true);
    twitchMode = 'throw';
    s = await api.refresh();
    const a = s.creators.find((c) => c.id === 'Asmongold');
    assert.strictEqual(a.live, false);
    assert.ok(!('liveOn' in a) && !('liveLink' in a));
    assert.ok(warns.some((w) => /twitch check failed: http_500/.test(w)));
    assert.ok(s.checkedAt, 'cycle still completes');
    twitchMode = 'ok';
    s = await api.refresh();
    assert.strictEqual(s.creators.find((c) => c.id === 'Asmongold').live, true);
  } finally { console.warn = orig; }
});

test('fail closed: a checker that returns garbage means not live', async () => {
  for (const out of [null, undefined, {}, new Map([['zackrawrr', 'yes']]), new Map([['zackrawrr', 1]])]) {
    const m = await snap([], [], F.CREATORS, { checkTwitch: async () => out });
    assert.strictEqual(m.Asmongold.live, false);
  }
});

test('cadence: one batched Twitch call per refresh, reusing the 120 s cache; poll off means no Twitch call', async () => {
  const asked = [];
  let t = 1000;
  const api = F.createFeatured({ poll: true, now: () => t, cacheMs: 120000, checkChannel: only([]), checkTwitch: async (l) => { asked.push(l); return new Map(); } });
  await api.refresh();
  assert.deepStrictEqual(asked, [['zackrawrr', 'alexjonesnetwork', 'clavicular', 'kagan_dunlap']]);
  t += 30000; api.maybeRefresh(); await new Promise((r) => setImmediate(r));
  assert.strictEqual(asked.length, 1, 'fresh cache: no new Twitch call');
  t += 91000; await api.maybeRefresh();
  assert.strictEqual(asked.length, 2);
  const off = F.createFeatured({ poll: false, checkTwitch: async () => { throw new Error('must not run'); } });
  await off.refresh(); off.maybeRefresh();
  const nf = []; const api2 = F.createFeatured({ poll: true, creators: F.NOT_FEATURED, checkChannel: only([]), checkTwitch: async (l) => { nf.push(l); return new Map(); } });
  await api2.refresh();
  assert.deepStrictEqual(nf, [['hasanabi']]);
});

test('default wiring: the Twitch checker goes through the injected fetch (gql, one POST), nothing else leaves the process', async () => {
  const calls = [];
  const fake = async (u, o) => {
    calls.push(u);
    if (u === W.GQL_URL) {
      const n = (JSON.parse(o.body)[0].query.match(/user\(login/g) || []).length;
      const data = {}; for (let i = 0; i < n; i++) data['u' + i] = { login: 'x', stream: i === 0 ? { type: 'live' } : null };
      return jres([{ data }]);
    }
    throw new Error('unexpected ' + u);
  };
  const api = F.createFeatured({ poll: true, creators: F.NOT_FEATURED, checkChannel: only([]), fetch: fake, env: {} });
  const s = await api.refresh();
  assert.deepStrictEqual(calls, [W.GQL_URL]);
  assert.strictEqual(s.creators.find((c) => c.id === 'hasanpiker').liveOn, 'Twitch');
});

test('payload has no stream title and no image fields; liveLink for Twitch passes the card\'s own link check', async () => {
  const Card = require('../public/featured-card.js');
  const m = await snap([], ['zackrawrr'], F.CREATORS);
  const json = JSON.stringify(m.Asmongold);
  assert.ok(!/title|thumbnail|preview|viewer/i.test(json));
  const rows = Card.arrange(Object.values(m));
  assert.strictEqual(rows[0].c.id, 'Asmongold'); // live first
  assert.strictEqual(rows[0].live, true);
  assert.strictEqual(rows[0].c.liveOn, 'Twitch');
  assert.strictEqual(rows[0].href, 'https://www.twitch.tv/zackrawrr');
});
