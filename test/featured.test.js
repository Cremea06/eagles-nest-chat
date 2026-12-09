// CHG-171/184/187/188: Featured card (roster data file, cache, poll-off, HTTP, parser reuse, client renderer, liveLabel). No network beyond 127.0.0.1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const F = require('../lib/featured');
const T = require('../lib/tailgate');
const Card = require('../public/featured-card.js');

const vid = (o) => '{"object_type":"video","videos":[{"url":"https://rumble.com/hls-vod/x/playlist.m3u8"}],"url":"https://rumble.com/' + o.id + '-ep.html","by":{"type":"channel","url":"' + (o.ch || 'https://rumble.com/c/nickjfuentes') + '","title":"X"},"live":' + o.live + ',"live_placeholder":' + (o.ph || false) + ',"permalink_id":"' + o.id + '"}';

function serve(api) {
  const app = express();
  app.all('/api/featured', api.handler);
  return new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
}
const url = (s) => 'http://127.0.0.1:' + s.address().port + '/api/featured';

const ORDER = [
  'nickjfuentes', 'DrDisrespect', 'russellbrand', 'Asmongold', 'joelwebbon', 'myrongaines', 'alexjones', 'andrewbranca',
  'samhyde', 'donaldtrump', 'elonmusk', 'timpool', 'zherka', 'stevencrowder',
  'jaydyer', 'beardsonbeardly', 'harrisonsmith', 'clavicular', 'jesselofson', 'mikebenz', 'chudthebuilder',
  'jamesfishback', 'kagandunlap', 'gypsycrusader', 'johnmcentee', 'kanyewest', 'ryadfudl', 'robertgreene', 'justinwaller',
];
const LINK_ONLY = [
  'joelwebbon', 'elonmusk', 'zherka',
  'beardsonbeardly', 'clavicular', 'jesselofson', 'mikebenz', 'chudthebuilder', 'jamesfishback', 'kagandunlap',
  'gypsycrusader', 'johnmcentee', 'kanyewest', 'ryadfudl', 'robertgreene', 'justinwaller',
];
// CHG-190: link-only for Rumble, but their Twitch place is live-checked (see test/twitch-live.test.js).
const TWITCH_ONLY = ['clavicular', 'kagandunlap'];
const byId = (id) => F.CREATORS.find((c) => c.id === id);
const ROSTER_RAW = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lib', 'featuredRoster.json'), 'utf8'));
const hostOf = (u) => new URL(u).hostname;

test('CREATORS: the current four first, then Andy\'s ten (CHG-184), then Andy\'s fifteen (CHG-187) in the order he named them', () => {
  assert.strictEqual(F.CREATORS.length, 29);
  assert.deepStrictEqual(F.CREATORS.map((c) => c.id), ORDER);
  assert.deepStrictEqual(F.CREATORS.map((c) => c.name), [
    'Nicholas J. Fuentes', 'Dr Disrespect', 'Russell Brand', 'Asmongold', 'Joel Webbon', 'Myron Gaines', 'Alex Jones',
    'Andrew Branca', 'Sam Hyde', 'Donald Trump', 'Elon Musk', 'Tim Pool', 'Zherka', 'Steven Crowder',
    'Jay Dyer', 'Beardson Beardly', 'Harrison Smith', 'Clavicular', 'Jess Elofson', 'Mike Benz', 'Chud the Builder',
    'James Fishback', 'Kagan Dunlap', 'Gypsy Crusader', 'John McEntee', 'Kanye West', 'Ryad Fudl', 'Robert Greene',
    'Justin Waller',
  ]);
  assert.strictEqual(F.CREATORS[0].channel, 'https://rumble.com/c/nickjfuentes');
  assert.strictEqual(F.CREATORS[1].channel, 'https://rumble.com/c/DrDisrespect');
  assert.strictEqual(F.CREATORS[2].channel, 'https://rumble.com/c/russellbrand');
  assert.strictEqual(F.CREATORS[3].channel, 'https://rumble.com/c/Asmongold');
  assert.strictEqual(F.CREDIT.href, 'https://rumble.com/');
  assert.match(F.CREDIT.text, /courtesy of Rumble/);
});

test('CREATORS: primary place and live-check channel per creator match the approved plan', () => {
  const primary = Object.fromEntries(F.CREATORS.map((c) => [c.id, c.primary.url]));
  assert.deepStrictEqual(primary, {
    nickjfuentes: 'https://rumble.com/c/nickjfuentes',
    DrDisrespect: 'https://rumble.com/c/DrDisrespect',
    russellbrand: 'https://rumble.com/c/russellbrand',
    Asmongold: 'https://rumble.com/c/Asmongold',
    joelwebbon: 'https://www.youtube.com/@NXRStudios',
    myrongaines: 'https://rumble.com/c/freshandfit',
    alexjones: 'https://rumble.com/c/TheAlexJonesShowLive',
    andrewbranca: 'https://rumble.com/c/TheBrancaShow',
    samhyde: 'https://www.mde.tv/',
    donaldtrump: 'https://rumble.com/c/DonaldTrump',
    elonmusk: 'https://x.com/elonmusk',
    timpool: 'https://rumble.com/c/TimcastIRL',
    zherka: 'https://thezherkaofficial.com/',
    stevencrowder: 'https://rumble.com/c/StevenCrowder',
    jaydyer: 'https://rumble.com/c/JayDyer',
    beardsonbeardly: 'https://kick.com/beardsonbeardly',
    harrisonsmith: 'https://rumble.com/c/TheWarRoomLive',
    clavicular: 'https://kick.com/clavicular',
    jesselofson: 'https://x.com/ElofsonJess',
    mikebenz: 'https://rumble.com/user/MikeBenzCyber',
    chudthebuilder: 'https://x.com/ChudTheBuilder',
    jamesfishback: 'https://x.com/JamesFishback',
    kagandunlap: 'https://www.youtube.com/@kagan.dunlap',
    gypsycrusader: 'https://rumble.com/user/gypsycrusaderoffical',
    johnmcentee: 'https://kick.com/johnmcentee',
    kanyewest: 'https://x.com/kanyewest',
    ryadfudl: 'https://www.youtube.com/@Ryadsreport',
    robertgreene: 'https://www.youtube.com/@RobertGreeneOfficial',
    justinwaller: 'https://rumble.com/user/jwaller7',
  });
  const checked = F.CREATORS.filter((c) => c.channel).map((c) => c.id);
  assert.deepStrictEqual(checked, ORDER.filter((id) => !LINK_ONLY.includes(id)));
  for (const id of LINK_ONLY) assert.ok(!byId(id).channel, id + ' is link-only');
  assert.strictEqual(byId('samhyde').channel, 'https://rumble.com/c/TheSamHydeShow'); // badge via Rumble, primary link is MDE.tv
  assert.strictEqual(byId('myrongaines').channel, 'https://rumble.com/c/freshandfit');
  assert.ok(byId('samhyde').places.some((p) => p.url === 'https://x.com/wigger'), 'x.com/wigger confirmed from the MDE.tv site metadata');
  assert.strictEqual(byId('jaydyer').channel, 'https://rumble.com/c/JayDyer');
  assert.strictEqual(byId('harrisonsmith').channel, 'https://rumble.com/c/TheWarRoomLive');
  assert.ok(byId('harrisonsmith').places.some((p) => p.url === 'https://rumble.com/c/WarRoomRumble'), 'archive channel is a place, not a second liveCheck');
  assert.ok(!byId('kanyewest').channel, 'kanyeYEwest is a place only; no live badge (unconfirmed as his live show)');
  assert.ok(byId('kanyewest').places.some((p) => p.url === 'https://rumble.com/c/kanyeYEwest'));
  // known-wrong lookalikes must never be in the roster
  const all = JSON.stringify(ROSTER_RAW);
  for (const bad of ['rumble.com/c/TheAlexJonesShow"', 'c/NXRStudios', 'c/JoelWebbon', 'kick.com/zherka', 'c/JonZherk', 'c/ArmedAttorneys',
    'x.com/TimPool', 'youtube.com/@elonmusk', 'c/ElonMusk', 'c/elonmusk', 'c/TheZherkaOfficial', 'twitch.tv/jonzherka',
    'c/MikeBenz', 'kick.com/chudthebuilder', 'x.com/j_fishback', 'x.com/clavicular0', 'c/JWallerMindset', 'c/JustinWaller',
    'kick.com/kanyewgst', 'youtube.com/@JWallerStudios', 'c/KaganDunlap', 'pump.fun']) {
    assert.ok(!all.includes(bad), 'roster must not contain ' + bad);
  }
});

test('CREATORS: every place and avatar is valid; the host allow-list is exactly the hosts the roster uses', () => {
  const used = new Set();
  for (const c of [...F.CREATORS, ...F.NOT_FEATURED]) { // CHG-189: the Not Featured roster uses the same host allow-list
    assert.ok(/^[A-Za-z0-9_-]{1,32}$/.test(c.id));
    assert.ok(c.places.length >= 1);
    assert.strictEqual(c.primary, c.places[0]);
    for (const p of c.places) {
      assert.ok(F.validPlaceUrl(p.platform, p.url), c.id + ' ' + p.url);
      used.add(hostOf(p.url));
    }
    if (c.channel) {
      assert.ok(F.CHANNEL_RE.test(c.channel), c.channel);
      assert.ok(c.places.some((p) => p.platform === 'rumble' && p.url === c.channel));
    }
    assert.ok(c.avatar === null || F.AVATAR_RE.test(c.avatar), c.id + ' avatar');
    if (c.avatar) {
      assert.ok(c.avatar.startsWith('https://hugh.cdn.rumble.cloud/') || c.avatar.startsWith('/featured-avatars/'), c.id);
    }
    assert.ok(!JSON.stringify(c).match(/ytimg|ggpht|googleusercontent|twimg/), c.id + ': no X/YouTube image hotlinks');
  }
  assert.deepStrictEqual([...used].sort(), [...F.ALLOWED_HOSTS].sort());
  // the original four keep their Rumble avatars; Branca and Hyde are official Rumble CDN;
  // Trump, Webbon, Musk, Zherka and the six CHG-187 local files are same-origin /featured-avatars/ files
  for (const id of ORDER.slice(0, 4)) assert.ok(byId(id).avatar, id);
  assert.ok(byId('andrewbranca').avatar.startsWith('https://hugh.cdn.rumble.cloud/'));
  assert.ok(byId('samhyde').avatar.startsWith('https://hugh.cdn.rumble.cloud/'));
  assert.strictEqual(byId('donaldtrump').avatar, '/featured-avatars/donaldtrump.jpg');
  assert.strictEqual(byId('joelwebbon').avatar, '/featured-avatars/joelwebbon.jpg');
  assert.strictEqual(byId('elonmusk').avatar, '/featured-avatars/elonmusk.jpg');
  assert.strictEqual(byId('zherka').avatar, '/featured-avatars/zherka.png');
  assert.strictEqual(byId('jesselofson').avatar, '/featured-avatars/jesselofson.jpg');
  assert.strictEqual(byId('jamesfishback').avatar, '/featured-avatars/jamesfishback.jpg');
  assert.strictEqual(byId('johnmcentee').avatar, '/featured-avatars/johnmcentee.jpg');
  assert.strictEqual(byId('kanyewest').avatar, '/featured-avatars/kanyewest.jpg');
  assert.strictEqual(byId('ryadfudl').avatar, '/featured-avatars/ryadfudl.jpg');
  assert.strictEqual(byId('robertgreene').avatar, '/featured-avatars/robertgreene.jpg');
  for (const id of ['jaydyer', 'beardsonbeardly', 'harrisonsmith', 'clavicular', 'mikebenz', 'chudthebuilder', 'kagandunlap', 'gypsycrusader', 'justinwaller']) {
    assert.ok(byId(id).avatar.startsWith('https://hugh.cdn.rumble.cloud/'), id);
  }
  // the file is frozen at load so nothing mutates the roster at runtime
  assert.ok(Object.isFrozen(F.CREATORS) && Object.isFrozen(F.CREATORS[0]) && Object.isFrozen(F.CREATORS[0].places));
});

test('CREATORS: only Alex Jones has a liveLabel/liveLink override; check is still his Rumble channel', () => {
  const aj = byId('alexjones');
  assert.strictEqual(aj.channel, 'https://rumble.com/c/TheAlexJonesShowLive');
  assert.strictEqual(aj.liveLabel, 'X');
  assert.strictEqual(aj.liveLink, 'https://x.com/RealAlexJones');
  assert.ok(aj.places.some((p) => p.platform === 'x' && p.url === aj.liveLink));
  assert.ok(F.AVATAR_RE.test(aj.avatar) && aj.avatar.startsWith('https://hugh.cdn.rumble.cloud/'), 'avatar stays the Rumble CDN portrait');
  assert.strictEqual(aj.primary.url, 'https://rumble.com/c/TheAlexJonesShowLive');
  for (const c of F.CREATORS) {
    if (c.id === 'alexjones') continue;
    assert.ok(!('liveLabel' in c) && !('liveLink' in c), c.id + ' must not have a live override');
  }
  assert.deepStrictEqual([...F.LIVE_LABELS], ['Rumble', 'YouTube', 'X', 'Kick', 'Twitch', 'Truth Social']);
  assert.deepStrictEqual(Object.keys(Card.LIVE_ON).sort(), [...F.LIVE_LABELS].sort(), 'browser and server live labels must match');
});

test('loadRoster rejects bad data: lookalike hosts, http, query, login, bad avatars, bad liveCheck, duplicates', () => {
  const ok = { id: 'a', name: 'A', avatar: null, liveCheck: null, places: [{ platform: 'x', url: 'https://x.com/a' }] };
  assert.strictEqual(F.loadRoster({ creators: [ok] }).length, 1);
  const bad = (patch, why) => assert.throws(() => F.loadRoster({ creators: [{ ...ok, ...patch }] }), /featured roster/, why);
  bad({ places: [{ platform: 'x', url: 'http://x.com/a' }] }, 'http');
  bad({ places: [{ platform: 'x', url: 'https://x.com.evil.io/a' }] }, 'lookalike host');
  bad({ places: [{ platform: 'x', url: 'https://twitter.com/a' }] }, 'wrong host for platform');
  bad({ places: [{ platform: 'rumble', url: 'https://x.com/a' }] }, 'platform/host mismatch');
  bad({ places: [{ platform: 'x', url: 'https://x.com/a?utm=1' }] }, 'query');
  bad({ places: [{ platform: 'x', url: 'https://x.com/a#h' }] }, 'hash');
  bad({ places: [{ platform: 'x', url: 'https://user:pw@x.com/a' }] }, 'login');
  bad({ places: [{ platform: 'x', url: 'https://x.com:8443/a' }] }, 'port');
  bad({ places: [{ platform: 'x', url: 'javascript:alert(1)' }] }, 'js url');
  bad({ places: [{ platform: 'mastodon', url: 'https://x.com/a' }] }, 'unknown platform');
  bad({ places: [] }, 'no places');
  bad({ avatar: 'https://i.ytimg.com/vi/abc/hq.jpg' }, 'youtube thumbnail avatar');
  bad({ avatar: 'https://pbs.twimg.com/profile_images/1/a.jpg' }, 'x avatar');
  bad({ avatar: '/featured-avatars/../donaldtrump.jpg' }, 'local path traversal');
  bad({ avatar: 'https://whitehouse.gov/portrait.jpg' }, 'other host');
  bad({ liveCheck: 'https://rumble.com/user/NXRStudios' }, 'liveCheck must be a /c/ channel');
  bad({ liveCheck: 'https://rumble.com/c/other' }, 'liveCheck must be one of the places');
  bad({ id: 'bad id!' }, 'id');
  bad({ name: '' }, 'name');
  assert.throws(() => F.loadRoster({ creators: [ok, ok] }), /duplicate/);
  assert.throws(() => F.loadRoster({}), /featured roster/);
});

test('loadRoster rejects bad liveLabel/liveLink and requires them together, on a liveCheck, as a place, with a matching host', () => {
  const rumble = { platform: 'rumble', url: 'https://rumble.com/c/TheAlexJonesShowLive' };
  const x = { platform: 'x', url: 'https://x.com/RealAlexJones' };
  const base = { id: 'a', name: 'A', avatar: null, liveCheck: rumble.url, places: [rumble, x], liveLabel: 'X', liveLink: x.url };
  const got = F.loadRoster({ creators: [base] })[0];
  assert.strictEqual(got.liveLabel, 'X');
  assert.strictEqual(got.liveLink, x.url);
  const bad = (patch, why) => assert.throws(() => F.loadRoster({ creators: [{ ...base, ...patch }] }), /featured roster/, why);
  const { liveLink: _omitLink, ...noLink } = base;
  const { liveLabel: _omitLabel, ...noLabel } = base;
  assert.throws(() => F.loadRoster({ creators: [noLink] }), /featured roster/, 'liveLink missing');
  assert.throws(() => F.loadRoster({ creators: [noLabel] }), /featured roster/, 'liveLabel missing');
  bad({ liveLabel: 'Twitter' }, 'unknown label');
  bad({ liveLabel: 'x' }, 'wrong case');
  bad({ liveLabel: 'LIVE on X' }, 'badge sentence is not a label');
  bad({ liveLabel: 'X<script>' }, 'markup in label');
  bad({ liveLabel: 'Kick' }, 'Kick label with an x.com link');
  bad({ liveLink: 'https://twitter.com/RealAlexJones' }, 'twitter.com is not an allowed host');
  bad({ liveLink: 'http://x.com/RealAlexJones' }, 'http');
  bad({ liveLink: 'https://x.com.evil.io/RealAlexJones' }, 'lookalike host');
  bad({ liveLink: 'https://x.com/RealAlexJones?utm=1' }, 'query');
  bad({ liveLink: 'https://x.com/RealAlexJones#h' }, 'hash');
  bad({ liveLink: 'https://user:pw@x.com/RealAlexJones' }, 'login');
  bad({ liveLink: 'javascript:alert(1)' }, 'js url');
  bad({ liveLink: 'https://x.com/elonmusk' }, 'allowed host but not one of this creator\'s places');
  assert.throws(() => F.loadRoster({
    creators: [{ id: 'b', name: 'B', avatar: null, places: [x], liveLabel: 'X', liveLink: x.url }],
  }), /featured roster/, 'override requires a liveCheck');
  assert.ok(F.validLiveLink('https://x.com/RealAlexJones'));
  assert.ok(!F.validLiveLink('https://twitter.com/RealAlexJones'));
  assert.ok(!F.validLiveLink('https://pbs.twimg.com/profile_images/1/a.jpg'));
});

test('snapshot with polling off is live:false, checkedAt null, no fetches', async () => {
  const calls = [];
  const api = F.createFeatured({
    poll: false,
    fetch: async (u) => { calls.push(u); throw new Error('must not fetch'); },
  });
  const s = api.snapshot();
  assert.strictEqual(s.polling, false);
  assert.strictEqual(s.checkedAt, null);
  assert.strictEqual(s.cacheSeconds, 120);
  assert.strictEqual(s.creators.length, 29);
  for (const c of s.creators) {
    assert.strictEqual(c.live, false);
    assert.ok(!('watchUrl' in c));
    assert.ok(!('liveOn' in c));
    assert.ok(!('liveLink' in c));
    assert.ok(c.href.startsWith('https://') && c.places.length >= 1 && c.places[0].url === c.href);
    assert.strictEqual(c.checked, !LINK_ONLY.includes(c.id) || TWITCH_ONLY.includes(c.id)); // CHG-190: a Twitch place is checked too
    assert.strictEqual('channel' in c, !LINK_ONLY.includes(c.id));
  }
  await api.refresh();
  api.maybeRefresh();
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(api.snapshot().checkedAt, null);
});

test('refresh uses findLiveVideo; live watchUrl + "Rumble" except Alex Jones (LIVE on X); checkable channels in roster order; link-only never fetched; cache skips rerun', async () => {
  const pages = {};
  for (const c of F.CREATORS) if (c.channel) pages[c.channel] = vid({ id: 'v1' + c.id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6), live: false, ch: c.channel });
  pages['https://rumble.com/c/DrDisrespect'] = vid({ id: 'v9zz', live: true, ch: 'https://rumble.com/c/DrDisrespect' });
  pages['https://rumble.com/c/russellbrand'] = vid({ id: 'v2bb', live: true, ch: 'https://rumble.com/c/other' });
  pages['https://rumble.com/c/Asmongold'] = vid({ id: 'v3cc', live: true, ph: true, ch: 'https://rumble.com/c/Asmongold' });
  pages['https://rumble.com/c/StevenCrowder'] = vid({ id: 'v4dd', live: true, ch: 'https://rumble.com/c/StevenCrowder' });
  pages['https://rumble.com/c/TheSamHydeShow'] = vid({ id: 'v5ee', live: true, ch: 'https://rumble.com/c/TheSamHydeShow' });
  pages['https://rumble.com/c/TheAlexJonesShowLive'] = vid({ id: 'v7eh', live: true, ch: 'https://rumble.com/c/TheAlexJonesShowLive' });
  const order = [];
  const fake = async (u) => {
    order.push(u);
    const page = pages[u];
    if (!page) throw new Error('unexpected ' + u);
    return { ok: true, text: async () => page };
  };
  let t = 1000;
  const api = F.createFeatured({ poll: true, fetch: fake, now: () => t, cacheMs: 120000, timeoutMs: 1000, checkTwitch: async () => new Map() }); // Twitch is tested in twitch-live.test.js
  const s = await api.refresh();
  const checkable = F.CREATORS.filter((c) => c.channel).map((c) => c.channel);
  assert.strictEqual(checkable.length, 13);
  assert.deepStrictEqual(order, checkable);
  assert.ok(!order.some((u) => u.includes('oembed')), 'featured must not call oEmbed');
  assert.ok(!order.some((u) => /youtube|x\.com|kick|twitch|truthsocial|mde\.tv|\/user\//.test(u)), 'only Rumble /c/ pages are fetched');
  const m = Object.fromEntries(s.creators.map((c) => [c.id, c]));
  assert.strictEqual(m.nickjfuentes.live, false);
  assert.strictEqual(m.DrDisrespect.live, true);
  assert.strictEqual(m.DrDisrespect.liveOn, 'Rumble');
  assert.strictEqual(m.DrDisrespect.watchUrl, 'https://rumble.com/v9zz-ep.html');
  assert.strictEqual(m.russellbrand.live, false); // different channel in the video "by" url
  assert.strictEqual(m.Asmongold.live, false);    // live_placeholder
  assert.strictEqual(m.stevencrowder.live, true);
  assert.strictEqual(m.stevencrowder.watchUrl, 'https://rumble.com/v4dd-ep.html');
  assert.strictEqual(m.samhyde.live, true);       // primary link stays MDE.tv, the badge comes from the Rumble channel
  assert.strictEqual(m.samhyde.href, 'https://www.mde.tv/');
  assert.strictEqual(m.samhyde.liveOn, 'Rumble');
  assert.ok(!('liveLink' in m.samhyde));
  assert.strictEqual(m.stevencrowder.liveOn, 'Rumble');
  assert.ok(!('liveLink' in m.stevencrowder));
  assert.strictEqual(m.alexjones.live, true);
  assert.strictEqual(m.alexjones.checked, true);
  assert.strictEqual(m.alexjones.channel, 'https://rumble.com/c/TheAlexJonesShowLive');
  assert.strictEqual(m.alexjones.href, 'https://rumble.com/c/TheAlexJonesShowLive'); // primary stays the Rumble channel
  assert.strictEqual(m.alexjones.liveOn, 'X');
  assert.strictEqual(m.alexjones.liveLink, 'https://x.com/RealAlexJones');
  assert.ok(!('watchUrl' in m.alexjones), 'a liveLink override does not also send the Rumble watch URL');
  assert.ok(m.alexjones.avatar.startsWith('https://hugh.cdn.rumble.cloud/'));
  for (const id of LINK_ONLY) { assert.strictEqual(m[id].live, false); assert.strictEqual(m[id].checked, TWITCH_ONLY.includes(id)); assert.ok(!('liveOn' in m[id])); assert.ok(!('liveLink' in m[id])); }
  for (const c of s.creators) assert.ok(!('title' in c) && !JSON.stringify(c).includes('"ep"'), 'no stream titles in the payload');
  assert.ok(s.checkedAt);
  const before = order.length;
  t += 30 * 1000;
  api.maybeRefresh();
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(order.length, before, 'fresh cache must not refetch');
  t += 91 * 1000;
  const p = api.maybeRefresh();
  assert.ok(p);
  await p;
  assert.strictEqual(order.length, before + 13);
});

test('failed check keeps last known live flag; format change does not flip to false', async () => {
  let mode = 'live';
  const fake = async (u) => {
    if (mode === 'fail') return { ok: false, status: 503 };
    if (mode === 'captcha') return { ok: true, text: async () => '<html>captcha</html>' };
    const live = u.includes('DrDisrespect');
    const ch = u;
    return { ok: true, text: async () => vid({ id: live ? 'v9zz' : 'v1aa', live, ch }) };
  };
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try {
    const api = F.createFeatured({ poll: true, fetch: fake, cacheMs: 60000, timeoutMs: 1000 });
    let s = await api.refresh();
    assert.strictEqual(s.creators.find((c) => c.id === 'DrDisrespect').live, true);
    mode = 'fail';
    s = await api.refresh();
    assert.strictEqual(s.creators.find((c) => c.id === 'DrDisrespect').live, true);
    mode = 'captcha';
    s = await api.refresh();
    assert.strictEqual(s.creators.find((c) => c.id === 'DrDisrespect').live, true);
    assert.ok(warns.some((w) => /featured/.test(w)));
  } finally { console.warn = orig; }
});

test('reuses a fresh Tailgate live result for nickjfuentes and skips that fetch', async () => {
  const order = [];
  const fake = async (u) => {
    order.push(u);
    return { ok: true, text: async () => vid({ id: 'v1aa', live: false, ch: u }) };
  };
  const api = F.createFeatured({
    poll: true,
    fetch: fake,
    timeoutMs: 1000,
    getTailgate: () => ({ live: true, source: 'rumble', embedId: 'v7endym' }),
  });
  const s = await api.refresh();
  assert.strictEqual(s.creators[0].id, 'nickjfuentes');
  assert.strictEqual(s.creators[0].live, true);
  assert.ok(!order.includes('https://rumble.com/c/nickjfuentes'));
  assert.ok(order.includes('https://rumble.com/c/DrDisrespect'));
});

test('HTTP: GET shape, HEAD ok, POST 405, rate limit 30/min, poll-off does not touch Rumble', async () => {
  const calls = [];
  const api = F.createFeatured({
    poll: false,
    fetch: async (u) => { calls.push(u); throw new Error('no fetch'); },
  });
  const s = await serve(api);
  try {
    const g = await fetch(url(s));
    const gt = await g.text();
    assert.strictEqual(g.status, 200);
    assert.strictEqual(g.headers.get('cache-control'), 'no-store');
    const body = JSON.parse(gt);
    assert.deepStrictEqual(Object.keys(body).sort(), ['cacheSeconds', 'checkedAt', 'creators', 'credit', 'polling']);
    assert.strictEqual(body.polling, false);
    assert.strictEqual(body.credit.href, 'https://rumble.com/');
    assert.strictEqual(body.creators.length, 29);
    assert.ok(!/token|secret|TAILGATE/i.test(gt));
    assert.ok(!/ytimg|twimg|googleusercontent/.test(gt));
    const h = await fetch(url(s), { method: 'HEAD' });
    assert.strictEqual(h.status, 200);
    const p = await fetch(url(s), { method: 'POST' });
    assert.strictEqual(p.status, 405);
    assert.ok((p.headers.get('allow') || '').includes('GET'));
    for (let i = 0; i < 28; i++) assert.strictEqual((await fetch(url(s))).status, 200);
    assert.strictEqual((await fetch(url(s))).status, 429);
    assert.strictEqual(calls.length, 0);
  } finally { s.close(); }
});

test('cacheMs is clamped to 60–300 s; FEATURED_POLL=0 and FEATURED_CACHE_MS respected', () => {
  assert.strictEqual(F.clampCacheMs(1000), 60000);
  assert.strictEqual(F.clampCacheMs(120000), 120000);
  assert.strictEqual(F.clampCacheMs(9999999), 300000);
  assert.strictEqual(F.pollEnabledFromEnv({ FEATURED_POLL: '0' }), false);
  assert.strictEqual(F.pollEnabledFromEnv({}), true);
  assert.strictEqual(F.cacheMsFromEnv({ FEATURED_CACHE_MS: '90000' }), 90000);
  const api = F.createFeatured({ env: { FEATURED_POLL: '0', FEATURED_CACHE_MS: '90000' } });
  assert.strictEqual(api.pollEnabled(), false);
  assert.strictEqual(api.cacheMs(), 90000);
});

test('index.html: Featured card first paint (the four), credit, scroll CSS, renderer script, no Tailgate POST', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /id="featuredCard"/);
  assert.match(html, /<h3>Featured<\/h3>/);
  assert.match(html, /Images and channels courtesy of/);
  assert.match(html, /Other rows open each creator's own official pages/);
  assert.match(html, /href="https:\/\/rumble\.com\/"/);
  for (const c of F.CREATORS.slice(0, 4)) {
    assert.ok(html.includes(c.channel), c.channel);
    assert.ok(html.includes(c.avatar), c.avatar);
    assert.ok(html.includes(c.name), c.name);
  }
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /<script src="\/featured-card\.js"><\/script>/);
  assert.match(html, /AFF_featuredCard\.create\(/);
  // 29 rows scroll inside the card: about five rows and a peek of the sixth
  const css = html.slice(html.indexOf('#featuredList, #notFeaturedList {'), html.indexOf('#featuredList, #notFeaturedList {') + 400); // CHG-189: shared with Not Featured
  assert.match(css, /max-height:\s*286px/);
  assert.match(css, /overflow-y:\s*auto/);
  assert.match(html, /id="featuredList"[^>]*tabindex="0"[^>]*aria-label="Featured creators"/);
  assert.doesNotMatch(html, /Watch in Tailgate/);
  assert.doesNotMatch(html, /featuredApi|applyFeatured/);
  // Card must not change the shared Tailgate or call the admin POST
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'featured-card.js'), 'utf8');
  assert.match(js, /\/api\/featured/);
  assert.doesNotMatch(js, /method:\s*['"]?POST/i);
  assert.doesNotMatch(js, /fetch\w*\(\s*['"]\/api\/tailgate/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write|eval\(/);
});

// ---- public/featured-card.js (client renderer) ----

// A tiny DOM, enough for the renderer: createElement, appendChild (moves), removeChild, attributes, classList, children.
function fakeDoc() {
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.attrs = {}; this.hidden = false; this.className = ''; this.textContent = ''; this.scrollTop = 0; this._cls = new Set(); const self = this; this.classList = { add: (c) => self._cls.add(c), remove: (c) => self._cls.delete(c), has: (c) => self._cls.has(c) }; }
    get firstChild() { return this.children[0] || null; }
    appendChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    find(cls) { if ((' ' + this.className + ' ').includes(' ' + cls + ' ')) return this; for (const c of this.children) { const f = c.find(cls); if (f) return f; } return null; }
  }
  return { createElement: (tag) => new El(tag), El };
}
const apiCreator = (id, name, o = {}) => {
  const c = F.CREATORS.find((x) => x.id === id);
  return {
    id, name, avatar: c ? c.avatar : null, href: c ? c.primary.url : 'https://x.com/a', platform: c ? c.primary.platform : 'x',
    places: [], checked: !!(c && c.channel), live: !!o.live, ...(o.live ? { liveOn: 'Rumble' } : {}), ...(o.watchUrl ? { watchUrl: o.watchUrl } : {}), ...o.extra,
  };
};
const fullSnapshot = (liveIds = [], watch = {}) => ({
  creators: F.createFeatured({ poll: false }).snapshot().creators.map((c) => (liveIds.includes(c.id)
    ? { ...c, live: true, liveOn: 'Rumble', ...(watch[c.id] ? { watchUrl: watch[c.id] } : {}) } : c)),
});

test('featured-card.js: its host list is exactly the server allow-list; safeUrl rejects everything else', () => {
  assert.deepStrictEqual([...Card.HOSTS].sort(), [...F.ALLOWED_HOSTS].sort());
  for (const c of F.CREATORS) for (const p of c.places) assert.strictEqual(Card.safeUrl(p.url), p.url, p.url);
  for (const u of ['http://x.com/a', 'https://x.com.evil.io/a', 'https://evil.io/x.com', 'javascript:alert(1)', 'https://x.com/a?b=1',
    'https://x.com/a#b', 'https://u:p@x.com/a', 'https://x.com:444/a', 'https://twitter.com/a', 'https://youtube.com/@a', '//x.com/a', '', null, 5]) {
    assert.strictEqual(Card.safeUrl(u), null, String(u));
  }
  assert.strictEqual(Card.safeWatch('https://rumble.com/v9zz-ep.html'), 'https://rumble.com/v9zz-ep.html');
  assert.strictEqual(Card.safeWatch('https://rumble.com/c/DrDisrespect'), null);
  assert.strictEqual(Card.safeWatch('https://evil.io/v9zz-ep.html'), null);
  assert.strictEqual(Card.safeAvatar(F.CREATORS[0].avatar), F.CREATORS[0].avatar);
  assert.strictEqual(Card.safeAvatar('https://i.ytimg.com/vi/a/hq.jpg'), null);
  assert.strictEqual(Card.safeAvatar('https://pbs.twimg.com/a.jpg'), null);
});

test('AVATAR_RE: official Rumble CDN and same-origin /featured-avatars/ only; traversal and other hosts rejected', () => {
  const fs = require('fs');
  const path = require('path');
  assert.strictEqual(Card.AVATAR_RE.source, F.AVATAR_RE.source, 'browser and server must use the same avatar rule');
  const okRoster = { id: 'a', name: 'A', liveCheck: null, places: [{ platform: 'x', url: 'https://x.com/a' }] };
  const accepted = [
    byId('nickjfuentes').avatar,
    byId('andrewbranca').avatar,
    byId('samhyde').avatar,
    '/featured-avatars/donaldtrump.jpg',
    '/featured-avatars/joelwebbon.jpg',
    '/featured-avatars/elonmusk.jpg',
    '/featured-avatars/zherka.png',
    '/featured-avatars/jesselofson.jpg',
    '/featured-avatars/jamesfishback.jpg',
    '/featured-avatars/johnmcentee.jpg',
    '/featured-avatars/kanyewest.jpg',
    '/featured-avatars/ryadfudl.jpg',
    '/featured-avatars/robertgreene.jpg',
    '/featured-avatars/a.png',
    '/featured-avatars/a-b_1.webp',
    '/featured-avatars/x.jpeg',
  ];
  for (const u of accepted) {
    assert.ok(F.AVATAR_RE.test(u), 'accept ' + u);
    assert.strictEqual(Card.safeAvatar(u), u, 'safeAvatar accept ' + u);
  }
  assert.strictEqual(F.loadRoster({ creators: [{ ...okRoster, avatar: '/featured-avatars/donaldtrump.jpg' }] })[0].avatar, '/featured-avatars/donaldtrump.jpg');
  const avatarsDir = path.join(__dirname, '..', 'public', 'featured-avatars');
  for (const name of ['donaldtrump.jpg', 'joelwebbon.jpg', 'elonmusk.jpg', 'zherka.png', 'jesselofson.jpg', 'jamesfishback.jpg', 'johnmcentee.jpg', 'kanyewest.jpg', 'ryadfudl.jpg', 'robertgreene.jpg']) {
    assert.ok(fs.existsSync(path.join(avatarsDir, name)), name);
  }

  const rejected = [
    '/featured-avatars/../donaldtrump.jpg',
    '/featured-avatars/..%2Fsecret.jpg',
    '/featured-avatars/%2e%2e/secret.jpg',
    '/featured-avatars/foo/bar.jpg',
    '/featured-avatars//donaldtrump.jpg',
    '/featured-avatars/./donaldtrump.jpg',
    '/featured-avatars/donaldtrump.jpg/../x.jpg',
    'featured-avatars/donaldtrump.jpg',
    '/featured-avatars/donaldtrump.jpg?x=1',
    '/featured-avatars/donaldtrump.jpg#x',
    '/FEATURED-AVATARS/donaldtrump.jpg',
    '/featured-avatars/donald trump.jpg',
    '/public/featured-avatars/donaldtrump.jpg',
    '//featured-avatars/donaldtrump.jpg',
    '/featured-avatars/donaldtrump.JPG',
    'https://evil.example/featured-avatars/donaldtrump.jpg',
    'https://whitehouse.gov/portrait.jpg',
    'https://commons.wikimedia.org/wiki/Special:FilePath/x.jpg',
    'https://pbs.twimg.com/profile_images/1/a.jpg',
    'https://i.ytimg.com/vi/abc/hq.jpg',
    'https://hugh.cdn.rumble.cloud/featured-avatars/x.jpg',
    'http://hugh.cdn.rumble.cloud/video/z8/x.jpg',
    '/featured-avatars/../etc/passwd',
    '/featured-avatars/..\\donaldtrump.jpg',
  ];
  for (const u of rejected) {
    assert.ok(!F.AVATAR_RE.test(u), 'reject ' + u);
    assert.strictEqual(Card.safeAvatar(u), null, 'safeAvatar reject ' + u);
    assert.throws(() => F.loadRoster({ creators: [{ ...okRoster, avatar: u }] }), /featured roster/, 'loadRoster reject ' + u);
  }
});

test('featured-card.js: initials fallback', () => {
  assert.strictEqual(Card.initials('Elon Musk'), 'EM');
  assert.strictEqual(Card.initials('Zherka'), 'Z');
  assert.strictEqual(Card.initials('Nicholas J. Fuentes'), 'NF');
  assert.strictEqual(Card.initials('  '), '?');
  assert.strictEqual(Card.initials(undefined), '?');
});

test('featured-card.js: arrange puts live creators first, keeps roster order otherwise, drops bad rows', () => {
  const snap = fullSnapshot(['stevencrowder', 'DrDisrespect']);
  const rows = Card.arrange(snap.creators);
  assert.deepStrictEqual(rows.slice(0, 2).map((r) => r.c.id), ['DrDisrespect', 'stevencrowder']);
  assert.deepStrictEqual(rows.slice(2).map((r) => r.c.id), ORDER.filter((id) => !['DrDisrespect', 'stevencrowder'].includes(id)));
  assert.strictEqual(rows.length, 29);
  assert.deepStrictEqual(Card.arrange(fullSnapshot([]).creators).map((r) => r.c.id), ORDER, 'nobody live: roster order');
  const mixed = Card.arrange([
    apiCreator('ok', 'Ok', { extra: { href: 'https://x.com/ok' } }),
    apiCreator('evilhref', 'Evil', { extra: { href: 'javascript:alert(1)' } }),
    apiCreator('look', 'Look', { extra: { href: 'https://x.com.evil.io/a' } }),
    apiCreator('bad id!', 'Bad', { extra: { href: 'https://x.com/bad' } }),
    { id: 'noname', href: 'https://x.com/n' }, null, 7,
  ]);
  assert.deepStrictEqual(mixed.map((r) => r.c.id), ['ok']);
  // "live" must name an allow-listed liveOn; an unknown platform name is ignored (no badge, primary link)
  const odd = Card.arrange([apiCreator('a', 'A', { live: true, extra: { liveOn: 'Twitter', href: 'https://x.com/a' } })]);
  assert.strictEqual(odd[0].live, false);
  // live row links to the Rumble watch page only when it is a real watch URL, else to the primary place
  const w = Card.arrange([apiCreator('samhyde', 'Sam Hyde', { live: true, watchUrl: 'https://rumble.com/v5ee-ep.html', extra: { href: 'https://www.mde.tv/' } })]);
  assert.strictEqual(w[0].href, 'https://rumble.com/v5ee-ep.html');
  const w2 = Card.arrange([apiCreator('samhyde', 'Sam Hyde', { live: true, watchUrl: 'https://evil.io/v5ee-ep.html', extra: { href: 'https://www.mde.tv/' } })]);
  assert.strictEqual(w2[0].href, 'https://www.mde.tv/');
  assert.strictEqual(w2[0].live, true);
  // liveLink (allowed host) wins over a Rumble watchUrl
  const xlive = Card.arrange([apiCreator('alexjones', 'Alex Jones', {
    live: true, watchUrl: 'https://rumble.com/v7eh-ep.html',
    extra: { liveOn: 'X', liveLink: 'https://x.com/RealAlexJones', href: 'https://rumble.com/c/TheAlexJonesShowLive' },
  })]);
  assert.strictEqual(xlive[0].live, true);
  assert.strictEqual(xlive[0].href, 'https://x.com/RealAlexJones');
  // a bad liveLink is ignored; a real watchUrl is still used
  const badLink = Card.arrange([apiCreator('alexjones', 'Alex Jones', {
    live: true, watchUrl: 'https://rumble.com/v7eh-ep.html',
    extra: { liveOn: 'X', liveLink: 'https://evil.io/pwn', href: 'https://rumble.com/c/TheAlexJonesShowLive' },
  })]);
  assert.strictEqual(badLink[0].live, true);
  assert.strictEqual(badLink[0].href, 'https://rumble.com/v7eh-ep.html');
});

test('featured-card.js render: 29 rows, live first, one "Rumble" pill (old-shape answer), initials without an image, safe hrefs', () => {
  const doc = fakeDoc();
  const list = doc.createElement('ul');
  const stale = doc.createElement('li'); list.appendChild(stale); // the static first-paint row
  const card = Card.create({ doc, list, fetchFn: async () => { throw new Error('unused'); } });
  assert.strictEqual(card.render(fullSnapshot(['stevencrowder', 'samhyde'], { stevencrowder: 'https://rumble.com/v4dd-ep.html', samhyde: 'https://rumble.com/v5ee-ep.html' })), true);
  assert.strictEqual(list.children.length, 29);
  assert.ok(!list.children.includes(stale), 'first-paint rows are replaced');
  const ids = list.children.map((li) => li.children[0].getAttribute('data-featured-id'));
  assert.deepStrictEqual(ids.slice(0, 2), ['samhyde', 'stevencrowder'], 'live first, roster order between them');
  const li = (id) => list.children.find((x) => x.children[0].getAttribute('data-featured-id') === id);
  const row = (id) => li(id).children[0]; // the link (the name); the photo is li.children[1], the pills li.children[2]
  assert.strictEqual(row('stevencrowder').getAttribute('href'), 'https://rumble.com/v4dd-ep.html');
  assert.strictEqual(row('samhyde').getAttribute('href'), 'https://rumble.com/v5ee-ep.html');
  assert.strictEqual(row('elonmusk').getAttribute('href'), 'https://x.com/elonmusk');
  assert.strictEqual(row('joelwebbon').getAttribute('href'), 'https://www.youtube.com/@NXRStudios');
  assert.strictEqual(row('zherka').getAttribute('href'), 'https://thezherkaofficial.com/');
  assert.strictEqual(row('elonmusk').getAttribute('target'), '_blank');
  assert.strictEqual(row('elonmusk').getAttribute('rel'), 'noopener noreferrer');
  // CHG-192: the pill says just the platform; its own link goes to the stream; title and aria-label keep "live on"
  const pillsOf = (id) => li(id).children[2].children;
  assert.strictEqual(pillsOf('stevencrowder').length, 1);
  const pill = pillsOf('stevencrowder')[0];
  assert.strictEqual(pill.tag, 'a');
  assert.deepStrictEqual(pill.className.split(' '), ['live-badge', 'featured-live', 'on']);
  assert.strictEqual(pill.find('featured-live-text').textContent, 'Rumble');
  assert.strictEqual(pill.getAttribute('href'), 'https://rumble.com/v4dd-ep.html');
  assert.strictEqual(pill.getAttribute('aria-label'), 'Steven Crowder is live on Rumble');
  assert.strictEqual(pill.getAttribute('title'), 'Live on Rumble');
  assert.strictEqual(pill.getAttribute('target'), '_blank');
  assert.strictEqual(pill.getAttribute('rel'), 'noopener noreferrer');
  assert.strictEqual(pillsOf('elonmusk').length, 0);
  // image rule: allowed avatars (Rumble CDN or /featured-avatars/) are <img>; never X/YouTube; initials only if avatar is null
  const av = (id) => li(id).children[1];
  assert.strictEqual(av('stevencrowder').tag, 'img');
  assert.ok(F.AVATAR_RE.test(av('stevencrowder').getAttribute('src')));
  assert.strictEqual(av('stevencrowder').getAttribute('referrerpolicy'), 'no-referrer');
  assert.strictEqual(av('andrewbranca').tag, 'img');
  assert.strictEqual(av('andrewbranca').getAttribute('src'), byId('andrewbranca').avatar);
  assert.strictEqual(av('samhyde').tag, 'img');
  assert.strictEqual(av('samhyde').getAttribute('src'), byId('samhyde').avatar);
  assert.strictEqual(av('donaldtrump').tag, 'img');
  assert.strictEqual(av('donaldtrump').getAttribute('src'), '/featured-avatars/donaldtrump.jpg');
  assert.strictEqual(av('donaldtrump').getAttribute('referrerpolicy'), 'no-referrer');
  assert.strictEqual(av('joelwebbon').tag, 'img');
  assert.strictEqual(av('joelwebbon').getAttribute('src'), '/featured-avatars/joelwebbon.jpg');
  assert.strictEqual(av('joelwebbon').getAttribute('referrerpolicy'), 'no-referrer');
  assert.strictEqual(av('elonmusk').tag, 'img');
  assert.strictEqual(av('elonmusk').getAttribute('src'), '/featured-avatars/elonmusk.jpg');
  assert.strictEqual(av('zherka').tag, 'img');
  assert.strictEqual(av('zherka').getAttribute('src'), '/featured-avatars/zherka.png');
  assert.strictEqual(av('jesselofson').tag, 'img');
  assert.strictEqual(av('jesselofson').getAttribute('src'), '/featured-avatars/jesselofson.jpg');
  assert.strictEqual(av('jamesfishback').getAttribute('src'), '/featured-avatars/jamesfishback.jpg');
  assert.strictEqual(av('johnmcentee').getAttribute('src'), '/featured-avatars/johnmcentee.jpg');
  assert.strictEqual(av('kanyewest').getAttribute('src'), '/featured-avatars/kanyewest.jpg');
  assert.strictEqual(av('ryadfudl').getAttribute('src'), '/featured-avatars/ryadfudl.jpg');
  assert.strictEqual(av('robertgreene').getAttribute('src'), '/featured-avatars/robertgreene.jpg');
  assert.strictEqual(row('jaydyer').getAttribute('href'), 'https://rumble.com/c/JayDyer');
  assert.strictEqual(row('harrisonsmith').getAttribute('href'), 'https://rumble.com/c/TheWarRoomLive');
  assert.strictEqual(row('robertgreene').getAttribute('href'), 'https://www.youtube.com/@RobertGreeneOfficial');
  const imgs = list.children.map((x) => x.children[1]).filter((e) => e.tag === 'img');
  assert.strictEqual(imgs.length, F.CREATORS.filter((c) => c.avatar).length);
  assert.strictEqual(imgs.length, 29);
  assert.strictEqual(list.children.map((x) => x.children[1]).filter((e) => e.tag === 'span' && e.classList.has('featured-initials')).length, 0);
});

test('featured-card.js render: Alex Jones live pill is "X" and the row opens his X profile; others stay "Rumble"', () => {
  const doc = fakeDoc();
  const list = doc.createElement('ul');
  const card = Card.create({ doc, list, fetchFn: async () => { throw new Error('unused'); } });
  const snap = fullSnapshot(
    ['alexjones', 'stevencrowder'],
    { stevencrowder: 'https://rumble.com/v4dd-ep.html', alexjones: 'https://rumble.com/v7eh-ep.html' },
  );
  const aj = snap.creators.find((c) => c.id === 'alexjones');
  aj.liveOn = 'X';
  aj.liveLink = 'https://x.com/RealAlexJones';
  delete aj.watchUrl;
  assert.strictEqual(card.render(snap), true);
  const li = (id) => list.children.find((x) => x.children[0].getAttribute('data-featured-id') === id);
  const row = (id) => li(id).children[0];
  assert.strictEqual(list.children[0].children[0].getAttribute('data-featured-id'), 'alexjones');
  assert.strictEqual(row('alexjones').getAttribute('href'), 'https://x.com/RealAlexJones');
  assert.strictEqual(row('alexjones').getAttribute('title'), 'Alex Jones is live on X');
  const ajPills = li('alexjones').children[2].children;
  assert.strictEqual(ajPills.length, 1);
  assert.strictEqual(ajPills[0].find('featured-live-text').textContent, 'X');
  assert.strictEqual(ajPills[0].getAttribute('href'), 'https://x.com/RealAlexJones');
  assert.strictEqual(ajPills[0].getAttribute('aria-label'), 'Alex Jones is live on X');
  assert.strictEqual(li('alexjones').children[1].tag, 'img');
  assert.strictEqual(li('alexjones').children[1].getAttribute('src'), byId('alexjones').avatar);
  assert.ok(!/twimg|ytimg|googleusercontent/.test(li('alexjones').children[1].getAttribute('src')));
  assert.strictEqual(row('stevencrowder').getAttribute('href'), 'https://rumble.com/v4dd-ep.html');
  assert.strictEqual(li('stevencrowder').children[2].children[0].find('featured-live-text').textContent, 'Rumble');
  assert.strictEqual(row('stevencrowder').getAttribute('title'), 'Steven Crowder is live on Rumble');
  assert.strictEqual(row('elonmusk').getAttribute('href'), 'https://x.com/elonmusk');
  assert.strictEqual(li('elonmusk').children[2].children.length, 0);
});

test('featured-card.js render: a refresh updates badges and reorders only when needed; scroll and rows are kept', () => {
  const doc = fakeDoc();
  const list = doc.createElement('ul');
  const card = Card.create({ doc, list, fetchFn: async () => { throw new Error('unused'); } });
  card.render(fullSnapshot([]));
  const before = list.children.slice();
  list.scrollTop = 120;
  card.render(fullSnapshot([]));
  assert.ok(list.children.every((li, i) => li === before[i]), 'same data: same nodes, same order');
  card.render(fullSnapshot(['timpool']));
  assert.strictEqual(list.children.length, 29);
  assert.strictEqual(list.children[0].children[0].getAttribute('data-featured-id'), 'timpool', 'went live: moves to the top');
  assert.ok(before.every((li) => list.children.includes(li)), 'rows are moved, not rebuilt');
  assert.strictEqual(list.scrollTop, 120, 'scroll position kept');
  card.render(fullSnapshot([]));
  assert.deepStrictEqual(list.children.map((li) => li.children[0].getAttribute('data-featured-id')), ORDER, 'offline again: back to roster order');
  assert.strictEqual(list.children[ORDER.indexOf('timpool')].children[2].children.length, 0, 'offline again: the pill is gone');
  // an empty or malformed payload keeps what is showing
  assert.strictEqual(card.render({ creators: [] }), false);
  assert.strictEqual(card.render(null), false);
  assert.strictEqual(list.children.length, 29);
});

test('featured-card.js load: GET /api/featured only, quiet on failure, keeps the last render', async () => {
  const doc = fakeDoc();
  const list = doc.createElement('ul');
  const calls = [];
  let mode = 'ok';
  const fetchFn = async (u, o) => {
    calls.push([u, o]);
    if (mode === 'throw') throw new Error('offline');
    if (mode === 'bad') return { ok: false, status: 429 };
    return { ok: true, json: async () => fullSnapshot(['donaldtrump']) };
  };
  const card = Card.create({ doc, list, fetchFn });
  await card.load();
  assert.strictEqual(list.children.length, 29);
  assert.strictEqual(list.children[0].children[0].getAttribute('data-featured-id'), 'donaldtrump');
  mode = 'throw'; await card.load();
  mode = 'bad'; await card.load();
  assert.strictEqual(list.children.length, 29);
  assert.strictEqual(list.children[0].children[0].getAttribute('data-featured-id'), 'donaldtrump');
  for (const [u, o] of calls) { assert.strictEqual(u, '/api/featured'); assert.ok(!o || !o.method || o.method === 'GET'); }
});

test('server.js mounts GET /api/featured and honors FEATURED_POLL', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /lib\/featured/);
  assert.match(src, /\/api\/featured/);
  assert.match(src, /FEATURED_POLL/);
  assert.doesNotMatch(src, /app\.(post|all)\(\s*['"]\/login/);
});
