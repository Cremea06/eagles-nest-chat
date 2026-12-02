/* CHG-178 - "N members" pill in the Who's here card. Reads the existing public GET /api/member-count ({"members": N},
   CHG-132; the same number the Shop's live-state pill shows). Number only, never names. Shown to guests and members.
   A failed or malformed fetch HIDES the pill (never a 0 and never an error). Refreshes are quiet (no alerts) and
   throttled so the 30/min server limit is never approached. Loaded by public/index.html; also required by test/. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AFF_memberPill = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MIN_GAP_MS = 10000;

  // Valid count -> label ('1 member' / 'N members'); anything else -> null (pill stays hidden).
  function labelFor(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || Math.floor(n) !== n) return null;
    return n.toLocaleString('en-US') + (n === 1 ? ' member' : ' members');
  }

  function parseMembers(body) {
    return body && typeof body === 'object' ? body.members : undefined;
  }

  // opts: { el, fetchFn, now, setTimer, clearTimer }; returns { refresh }.
  function create(opts) {
    var el = opts.el;
    var fetchFn = opts.fetchFn;
    var now = opts.now || Date.now;
    var setTimer = opts.setTimer || setTimeout;
    var last = -Infinity;
    var timer = null;
    var inflight = false;

    function hide() { el.hidden = true; el.textContent = ''; el.removeAttribute('title'); }
    function show(label, n) {
      el.textContent = label;
      el.title = n === 1 ? '1 registered member' : n.toLocaleString('en-US') + ' registered members';
      el.hidden = false;
    }

    function run() {
      timer = null;
      if (inflight) return;
      inflight = true;
      last = now();
      var p;
      try { p = Promise.resolve(fetchFn('/api/member-count', { cache: 'no-store', credentials: 'omit' })); }
      catch (e) { p = Promise.reject(e); }
      p.then(function (r) {
        if (!r || !r.ok) throw new Error('bad status');
        return r.json();
      }).then(function (body) {
        var n = parseMembers(body);
        var label = labelFor(n);
        if (label === null) hide(); else show(label, n);
      }).catch(function () {
        hide();
      }).then(function () { inflight = false; });
    }

    // Quiet refresh: at most one fetch per MIN_GAP_MS; extra calls collapse into one pending timer.
    function refresh() {
      if (timer !== null) return;
      var wait = MIN_GAP_MS - (now() - last);
      if (wait <= 0) run();
      else timer = setTimer(run, wait);
    }

    return { refresh: refresh };
  }

  return { labelFor: labelFor, create: create, MIN_GAP_MS: MIN_GAP_MS };
});
