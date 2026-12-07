/* CHG-184 - the Featured card. Renders the creators from the public GET /api/featured (lib/featured.js, roster in
   lib/featuredRoster.json) into #featuredList. GET only: it never POSTs /api/tailgate and never changes the shared Tailgate.
   Live creators sort to the top (stable, otherwise roster order). Each row is one link: the creator's primary official place,
   or the live Rumble watch page while they are live, unless the API sends a liveLink (CHG-188: Alex Jones opens
   his official X profile). Badge text is "LIVE on " plus an allow-listed liveOn value (never a stream title).
   Every URL is re-checked here against exact hostnames before it becomes an href. Images are official Rumble CDN avatars
   or a same-origin /featured-avatars/ file; a creator without one gets initials. Nothing is hotlinked from X or YouTube.
   CHG-189: the same renderer fills the Not Featured list (#notFeaturedList) from GET /api/not-featured.
   Loaded by public/index.html; also required by test/. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AFF_featuredCard = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Exact hostnames, same list as ALLOWED_HOSTS in lib/featured.js (test/featured.test.js keeps them identical).
  var HOSTS = [
    'joelwebbon.com', 'kick.com', 'lawofselfdefense.com', 'newchristianright.com', 'rumble.com', 'thezherkaofficial.com',
    'timcast.com', 'truthsocial.com', 'www.alexjoneslive.com', 'www.louderwithcrowder.com', 'www.mde.tv', 'www.twitch.tv',
    'www.youtube.com', 'x.com'
  ];
  var ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
  var WATCH_RE = /^https:\/\/rumble\.com\/v[A-Za-z0-9_-]+\.html$/;
  // Same rule as AVATAR_RE in lib/featured.js: official Rumble CDN, or /featured-avatars/<id>.png|jpg|jpeg|webp.
  var AVATAR_RE = /^(?:https:\/\/hugh\.cdn\.rumble\.cloud\/video\/[A-Za-z0-9/_.-]+|\/featured-avatars\/[A-Za-z0-9_-]+)\.(?:png|jpe?g|webp)$/;
  var PLATFORM_LABEL = { rumble: 'Rumble', youtube: 'YouTube', x: 'X', kick: 'Kick', twitch: 'Twitch', truthsocial: 'Truth Social', site: 'official site' };
  // Allow-listed liveOn values, same set as LIVE_LABELS in lib/featured.js (a test keeps the two lists identical).
  var LIVE_ON = { Rumble: 'Rumble', YouTube: 'YouTube', X: 'X', Kick: 'Kick', Twitch: 'Twitch', 'Truth Social': 'Truth Social' };

  // https, an exact allowed host, no login/port/query/hash. Returns the URL or null.
  function safeUrl(u) {
    if (typeof u !== 'string' || u.length > 200) return null;
    var x;
    try { x = new URL(u); } catch (e) { return null; }
    if (x.protocol !== 'https:' || x.username || x.password || x.port || x.search || x.hash) return null;
    if (HOSTS.indexOf(x.hostname) < 0) return null;
    return x.href === u ? u : null;
  }

  function safeWatch(u) { return typeof u === 'string' && WATCH_RE.test(u) ? u : null; }
  function safeAvatar(u) { return typeof u === 'string' && AVATAR_RE.test(u) ? u : null; }

  // "Elon Musk" -> "EM", "Zherka" -> "Z", "Nicholas J. Fuentes" -> "NF".
  function initials(name) {
    var words = String(name || '').split(/\s+/).filter(function (w) { return /[A-Za-z0-9]/.test(w); });
    if (!words.length) return '?';
    var first = words[0].match(/[A-Za-z0-9]/)[0];
    if (words.length === 1) return first.toUpperCase();
    var last = words[words.length - 1].match(/[A-Za-z0-9]/)[0];
    return (first + last).toUpperCase();
  }

  // Keep only well-formed creators, then live ones first; ties keep the order the server sent (the roster order).
  function arrange(list) {
    var rows = [];
    (Array.isArray(list) ? list : []).forEach(function (c, i) {
      if (!c || typeof c.id !== 'string' || !ID_RE.test(c.id) || typeof c.name !== 'string' || !c.name) return;
      var live = c.live === true && LIVE_ON[c.liveOn] !== undefined;
      var href = (live && safeUrl(c.liveLink)) || (live && safeWatch(c.watchUrl)) || safeUrl(c.href);
      if (!href) return;
      rows.push({ c: c, i: i, live: live, href: href });
    });
    rows.sort(function (a, b) { return (b.live ? 1 : 0) - (a.live ? 1 : 0) || a.i - b.i; });
    return rows;
  }

  // opts: { doc, list, fetchFn, url? }; url defaults to /api/featured (CHG-189: the Not Featured list passes /api/not-featured).
  // Returns { render, load }.
  function create(opts) {
    var doc = opts.doc;
    var list = opts.list;
    var fetchFn = opts.fetchFn;
    var apiUrl = opts.url === '/api/not-featured' ? '/api/not-featured' : '/api/featured'; // only these two same-origin GETs
    var els = {}; // id -> {li, a, badge, text}
    var built = '';

    function make(tag, cls) { var e = doc.createElement(tag); if (cls) e.className = cls; return e; }

    function build(r) {
      var c = r.c;
      var li = make('li');
      var a = make('a', 'featured-item');
      a.setAttribute('data-featured-id', c.id);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      var av = safeAvatar(c.avatar);
      var pic;
      if (av) {
        pic = make('img', 'featured-avatar');
        pic.setAttribute('src', av);
        pic.setAttribute('alt', '');
        pic.setAttribute('width', '40');
        pic.setAttribute('height', '40');
        pic.setAttribute('referrerpolicy', 'no-referrer');
      } else {
        pic = make('span', 'featured-avatar featured-initials');
        pic.setAttribute('aria-hidden', 'true');
        pic.textContent = initials(c.name);
      }
      var box = make('span', 'featured-text');
      var nm = make('span', 'featured-name');
      nm.textContent = c.name;
      var badge = make('span', 'live-badge featured-live');
      badge.hidden = true;
      var dot = make('span', 'dot');
      var text = make('span', 'featured-live-text');
      badge.appendChild(dot);
      badge.appendChild(text);
      box.appendChild(nm);
      box.appendChild(badge);
      a.appendChild(pic);
      a.appendChild(box);
      li.appendChild(a);
      return { li: li, a: a, badge: badge, text: text };
    }

    function update(r) {
      var e = els[r.c.id];
      e.a.setAttribute('href', r.href);
      var label = PLATFORM_LABEL[r.c.platform];
      e.a.setAttribute('title', r.live ? r.c.name + ' is live on ' + LIVE_ON[r.c.liveOn] : (label ? r.c.name + ' on ' + label : r.c.name));
      if (r.live) {
        e.text.textContent = 'LIVE on ' + LIVE_ON[r.c.liveOn];
        e.badge.hidden = false;
        e.badge.classList.add('on');
      } else {
        e.text.textContent = '';
        e.badge.hidden = true;
        e.badge.classList.remove('on');
      }
    }

    function render(data) {
      if (!data || !Array.isArray(data.creators)) return false;
      var rows = arrange(data.creators);
      if (!rows.length) return false; // keep whatever is showing (the static first-paint rows)
      var sig = rows.map(function (r) { return r.c.id; }).slice().sort().join(',');
      if (sig !== built) { // first render, or the roster changed: rebuild the rows
        while (list.firstChild) list.removeChild(list.firstChild);
        els = {};
        rows.forEach(function (r) { els[r.c.id] = build(r); });
        built = sig;
      }
      rows.forEach(update);
      // Reorder only when the order actually changed, so a refresh does not move focus or jump the scroll position.
      var want = rows.map(function (r) { return els[r.c.id].li; });
      var have = list.children ? Array.prototype.slice.call(list.children) : [];
      var same = have.length === want.length && want.every(function (li, i) { return have[i] === li; });
      if (!same) {
        var top = list.scrollTop;
        want.forEach(function (li) { list.appendChild(li); });
        list.scrollTop = top;
      }
      return true;
    }

    function load() {
      var p;
      try { p = Promise.resolve(fetchFn(apiUrl, { cache: 'no-store' })); } catch (e) { p = Promise.reject(e); }
      return p.then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (st) { if (st) render(st); })
        .catch(function () { /* quiet: keep what is showing */ });
    }

    return { render: render, load: load };
  }

  return { HOSTS: HOSTS, AVATAR_RE: AVATAR_RE, LIVE_ON: LIVE_ON, safeUrl: safeUrl, safeWatch: safeWatch, safeAvatar: safeAvatar, initials: initials, arrange: arrange, create: create };
});
