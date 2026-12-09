/* CHG-184 - the Featured card. Renders the creators from the public GET /api/featured (lib/featured.js, roster in
   lib/featuredRoster.json) into #featuredList. GET only: it never POSTs /api/tailgate and never changes the shared Tailgate.
   Live creators sort to the top (stable, otherwise roster order). Each row is one link: the creator's primary official place,
   or the live Rumble watch page while they are live, unless the API sends a liveLink (CHG-188: Alex Jones opens
   his official X profile). Badge text is "LIVE on " plus an allow-listed liveOn value (never a stream title).
   Every URL is re-checked here against exact hostnames before it becomes an href. Images are official Rumble CDN avatars
   or a same-origin /featured-avatars/ file; a creator without one gets initials. Nothing is hotlinked from X or YouTube.
   CHG-189: the same renderer fills the Not Featured list (#notFeaturedList) from GET /api/not-featured.
   CHG-192: a live creator gets one red pill per platform they are live on, side by side (from the API's `lives` list; an older
   answer with only liveOn/liveLink becomes a single pill). The pill says just the platform ("Rumble", "Twitch", "Kick", "X"),
   and its title/aria-label says "Live on <platform>". Each pill is its own link to that platform's stream; the rest of the row
   (photo and name) is one link, so pills are not nested inside it. createSummary() draws the "LIVE NOW  Twitch 1 · Rumble 2" line
   from the rows a card reports (opts.onRender); which cards count is chosen where it is created (see public/index.html).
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
  // Order of the platforms in the "LIVE NOW" summary line (fixed, so the line does not reshuffle as counts change).
  var LIVE_ORDER = ['Twitch', 'Rumble', 'Kick', 'X', 'YouTube', 'Truth Social'];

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

  // The platforms a creator is live on right now, as [{platform, link}] (platform allow-listed, link a safe https URL, one per platform).
  // Uses the API's `lives` list; an older answer with only liveOn/liveLink/watchUrl gives one entry. Needs live === true.
  function livesOf(c) {
    if (!c || c.live !== true) return [];
    var src = Array.isArray(c.lives) ? c.lives : (typeof c.liveOn === 'string' ? [{ platform: c.liveOn, link: safeUrl(c.liveLink) || safeWatch(c.watchUrl) }] : []);
    var out = [];
    var seen = {};
    src.forEach(function (l) {
      if (!l || typeof l.platform !== 'string' || LIVE_ON[l.platform] === undefined || seen[l.platform]) return;
      var link = safeUrl(l.link) || safeWatch(l.link) || safeUrl(c.href);
      if (!link) return;
      seen[l.platform] = true;
      out.push({ platform: l.platform, link: link });
    });
    return out;
  }

  // Keep only well-formed creators, then live ones first; ties keep the order the server sent (the roster order).
  function arrange(list) {
    var rows = [];
    (Array.isArray(list) ? list : []).forEach(function (c, i) {
      if (!c || typeof c.id !== 'string' || !ID_RE.test(c.id) || typeof c.name !== 'string' || !c.name) return;
      var lives = livesOf(c);
      var live = lives.length > 0;
      var href = (live && lives[0].link) || safeUrl(c.href);
      if (!href) return;
      rows.push({ c: c, i: i, live: live, lives: lives, href: href });
    });
    rows.sort(function (a, b) { return (b.live ? 1 : 0) - (a.live ? 1 : 0) || a.i - b.i; });
    return rows;
  }

  // rows (from arrange) -> { Platform: number of creators live on it }. A creator counts once per platform.
  function countLives(rows) {
    var n = {};
    (rows || []).forEach(function (r) { (r.lives || []).forEach(function (l) { n[l.platform] = (n[l.platform] || 0) + 1; }); });
    return n;
  }

  // The "LIVE NOW  Twitch 1 · Rumble 2 · Kick 1 · X 1" line. opts: { doc, el, include } where include lists the sources that count,
  // e.g. ['featured'] (CHG-192) or ['featured', 'notFeatured']. update(source, rows) is called by each card (via onRender).
  // Only platforms with at least one live creator are shown; the whole line is hidden when nobody counted is live.
  function createSummary(opts) {
    var doc = opts.doc;
    var el = opts.el;
    var include = Array.isArray(opts.include) ? opts.include : [];
    var per = {};
    function make(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function draw() {
      var total = {};
      include.forEach(function (src) {
        var n = per[src] || {};
        Object.keys(n).forEach(function (p) { total[p] = (total[p] || 0) + n[p]; });
      });
      var shown = LIVE_ORDER.filter(function (p) { return total[p] > 0; });
      while (el.firstChild) el.removeChild(el.firstChild);
      if (!shown.length) { el.hidden = true; return; }
      el.appendChild(make('span', 'featured-summary-label', 'Live now'));
      shown.forEach(function (p) {
        var item = make('span', 'sum-item', p + ' ');
        item.appendChild(make('b', null, String(total[p])));
        el.appendChild(item);
      });
      el.hidden = false;
    }
    function update(source, rows) { per[source] = countLives(rows); draw(); }
    return { update: update, draw: draw };
  }

  // opts: { doc, list, fetchFn, url?, onRender? }; url defaults to /api/featured (CHG-189: the Not Featured list passes /api/not-featured).
  // onRender(rows) is called after every successful render (CHG-192: feeds the "LIVE NOW" summary). Returns { render, load }.
  function create(opts) {
    var doc = opts.doc;
    var list = opts.list;
    var fetchFn = opts.fetchFn;
    var apiUrl = opts.url === '/api/not-featured' ? '/api/not-featured' : '/api/featured'; // only these two same-origin GETs
    var els = {}; // id -> {li, a, pills, sig}
    var built = '';

    function make(tag, cls) { var e = doc.createElement(tag); if (cls) e.className = cls; return e; }

    function build(r) {
      var c = r.c;
      var li = make('li', 'featured-row');
      // The link: the name. A stretched ::after (public/index.html) makes the whole row, photo included, click through to it.
      var a = make('a', 'featured-item');
      a.setAttribute('data-featured-id', c.id);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      var nm = make('span', 'featured-name');
      nm.textContent = c.name;
      a.appendChild(nm);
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
      // The live pills: each its own link, so they sit beside the name's link, never inside it.
      var pills = make('span', 'featured-pills');
      li.appendChild(a);
      li.appendChild(pic);
      li.appendChild(pills);
      return { li: li, a: a, pills: pills, sig: '' };
    }

    function pill(name, l) {
      var p = make('a', 'live-badge featured-live on');
      p.setAttribute('href', l.link);
      p.setAttribute('target', '_blank');
      p.setAttribute('rel', 'noopener noreferrer');
      p.setAttribute('title', 'Live on ' + LIVE_ON[l.platform]);
      p.setAttribute('aria-label', name + ' is live on ' + LIVE_ON[l.platform]);
      p.appendChild(make('span', 'dot'));
      var t = make('span', 'featured-live-text');
      t.textContent = LIVE_ON[l.platform];
      p.appendChild(t);
      return p;
    }

    function update(r) {
      var e = els[r.c.id];
      e.a.setAttribute('href', r.href);
      var label = PLATFORM_LABEL[r.c.platform];
      var names = r.lives.map(function (l) { return LIVE_ON[l.platform]; });
      e.a.setAttribute('title', r.live ? r.c.name + ' is live on ' + names.join(' and ') : (label ? r.c.name + ' on ' + label : r.c.name));
      // Rebuild the pills only when they actually changed, so a refresh does not move focus.
      var sig = r.lives.map(function (l) { return l.platform + ' ' + l.link; }).join('\n');
      if (sig !== e.sig) {
        while (e.pills.firstChild) e.pills.removeChild(e.pills.firstChild);
        r.lives.forEach(function (l) { e.pills.appendChild(pill(r.c.name, l)); });
        e.sig = sig;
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
      if (typeof opts.onRender === 'function') { try { opts.onRender(rows); } catch (e) { /* the summary must never break the list */ } }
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

  return {
    HOSTS: HOSTS, AVATAR_RE: AVATAR_RE, LIVE_ON: LIVE_ON, LIVE_ORDER: LIVE_ORDER, safeUrl: safeUrl, safeWatch: safeWatch, safeAvatar: safeAvatar,
    initials: initials, livesOf: livesOf, arrange: arrange, countLives: countLives, createSummary: createSummary, create: create,
  };
});
