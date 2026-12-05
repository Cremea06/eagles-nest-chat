// CHG-179 — owner-only stream test player (WHEP with a short-lived read token).
// Same-origin only: /api/ice-servers, POST /api/stream-poc/watch, /mtx/live/<path>/whep. Text via textContent only.
(function () {
  'use strict';
  var video = document.getElementById('video');
  var viewport = document.getElementById('viewport');
  var badge = document.getElementById('badge');
  var statusEl = document.getElementById('status');
  var soundBtn = document.getElementById('soundBtn');
  var stopBtn = document.getElementById('stopBtn');
  var startBtn = document.getElementById('startBtn');
  var whipUrlEl = document.getElementById('whipUrl');

  var RETRY_MS = 2000;
  var rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  var watch = null;      // { whepUrl, readToken, expiresAt }
  var sess = null;       // current WHEP session
  var stopped = false;
  var authFails = 0;     // consecutive 401s on WHEP

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
  }

  function parseOfferSdp(sdp) {
    var ret = { iceUfrag: '', icePwd: '', medias: [] };
    String(sdp || '').split(/\r?\n/).forEach(function (line) {
      if (line.indexOf('m=') === 0) ret.medias.push(line.slice(2));
      else if (!ret.iceUfrag && line.indexOf('a=ice-ufrag:') === 0) ret.iceUfrag = line.slice(12);
      else if (!ret.icePwd && line.indexOf('a=ice-pwd:') === 0) ret.icePwd = line.slice(10);
    });
    return ret;
  }
  function buildFrag(od, cands) {
    var byMid = {};
    cands.forEach(function (c) {
      if (!c || !c.candidate) return;
      var i = c.sdpMLineIndex != null ? c.sdpMLineIndex : 0;
      (byMid[i] = byMid[i] || []).push(c);
    });
    var frag = 'a=ice-ufrag:' + od.iceUfrag + '\r\na=ice-pwd:' + od.icePwd + '\r\n';
    for (var i = 0; i < od.medias.length; i++) {
      if (!byMid[i]) continue;
      frag += 'm=' + od.medias[i] + '\r\na=mid:' + i + '\r\n';
      byMid[i].forEach(function (c) { frag += 'a=' + c.candidate + '\r\n'; });
    }
    return frag;
  }
  function authHeaders(extra) {
    var h = extra || {};
    if (watch && watch.readToken) h.Authorization = 'Bearer ' + watch.readToken;
    return h;
  }
  function trickle(s, cands) {
    var valid = cands.filter(function (c) { return c && c.candidate; });
    if (!valid.length || !s.sessionUrl || !s.offerData) return;
    fetch(s.sessionUrl, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/trickle-ice-sdpfrag', 'If-Match': '*' }),
      body: buildFrag(s.offerData, valid)
    }).catch(function () {});
  }

  function loadIce() {
    return fetch('/api/ice-servers', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && Array.isArray(d.iceServers) && d.iceServers.length) rtcConfig = { iceServers: d.iceServers }; })
      .catch(function () {});
  }

  function mint() {
    return fetch('/api/stream-poc/watch', { method: 'POST', cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Could not get a watch pass (' + r.status + ').');
        return r.json();
      })
      .then(function (d) {
        if (!d || typeof d.whepUrl !== 'string' || typeof d.readToken !== 'string') throw new Error('Bad watch pass.');
        watch = { whepUrl: d.whepUrl, readToken: d.readToken, expiresAt: Date.now() + (Number(d.expiresInSec) || 1800) * 1000 - 60000 };
        try {
          var whip = new URL(d.whepUrl.replace(/\/whep$/, '/whip'), location.href).toString();
          whipUrlEl.textContent = whip;
        } catch (e) { /* keep placeholder */ }
      });
  }
  function ensurePass() {
    if (watch && Date.now() < watch.expiresAt) return Promise.resolve();
    return mint();
  }

  function closeSession() {
    var s = sess;
    sess = null;
    if (!s) return;
    s.closed = true;
    if (s.retryTimer) clearTimeout(s.retryTimer);
    if (s.connectTimer) clearTimeout(s.connectTimer);
    try { if (s.pc) s.pc.close(); } catch (e) {}
    if (s.sessionUrl) fetch(s.sessionUrl, { method: 'DELETE', keepalive: true, headers: authHeaders({}) }).catch(function () {});
  }

  function showOffline(text) {
    viewport.classList.remove('streaming');
    badge.classList.remove('on');
    soundBtn.hidden = true;
    try { video.srcObject = null; } catch (e) {}
    setStatus(text || 'Waiting for OBS…');
  }

  function scheduleRetry(s) {
    if (stopped) return;
    s.retryTimer = setTimeout(function () { if (!stopped && sess === s) connect(); }, RETRY_MS);
  }

  function connect() {
    closeSession();
    if (stopped) return;
    var s = { pc: null, sessionUrl: null, offerData: null, queued: [], retryTimer: null, connectTimer: null, closed: false };
    sess = s;
    ensurePass().then(function () {
      if (s.closed) return;
      var pc = new RTCPeerConnection(rtcConfig);
      s.pc = pc;
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.onicecandidate = function (e) {
        if (s.closed || !e.candidate) return;
        if (!s.sessionUrl) s.queued.push(e.candidate); else trickle(s, [e.candidate]);
      };
      pc.ontrack = function (e) {
        if (s.closed) return;
        if (video.srcObject !== (e.streams[0] || null)) video.srcObject = e.streams[0] || new MediaStream([e.track]);
        video.muted = true;
        video.play().catch(function () {});
        setStatus('Connecting…');
      };
      pc.onconnectionstatechange = function () {
        if (s.closed) return;
        if (pc.connectionState === 'connected' && s.connectTimer) { clearTimeout(s.connectTimer); s.connectTimer = null; }
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
          showOffline('Stream ended or connection lost. Waiting for OBS…');
          scheduleRetry(s);
        }
      };
      return pc.createOffer().then(function (offer) {
        s.offerData = parseOfferSdp(offer.sdp);
        return pc.setLocalDescription(offer).then(function () {
          return fetch(watch.whepUrl, { method: 'POST', headers: authHeaders({ 'Content-Type': 'application/sdp' }), body: offer.sdp });
        });
      }).then(function (res) {
        if (s.closed) return;
        if (res.status === 404 || res.status === 400) {
          // no publisher on the path yet
          try { pc.close(); } catch (e) {}
          showOffline('Waiting for OBS… (no stream yet)');
          scheduleRetry(s);
          return;
        }
        if (res.status === 401 && authFails < 2) {
          authFails += 1;
          watch = null; // pass expired or server restarted: mint a new one
          try { pc.close(); } catch (e) {}
          scheduleRetry(s);
          return;
        }
        if (res.status === 401) authFails = 0; // fall through to the error below, then keep retrying slowly
        if (res.status !== 201) throw new Error('Watch refused (' + res.status + ').');
        authFails = 0;
        var loc = res.headers.get('location');
        if (!loc) throw new Error('Missing WHEP Location.');
        s.sessionUrl = new URL(loc, new URL(watch.whepUrl, location.href)).toString();
        return res.text().then(function (answer) {
          if (s.closed) return;
          setStatus('Connecting…');
          // Media must connect (UDP 8189 or TURN) within 15 s, else say so and retry.
          s.connectTimer = setTimeout(function () {
            if (s.closed || pc.connectionState === 'connected') return;
            showOffline('Signalling worked but media did not connect (UDP 8189 / TURN?). Retrying…');
            statusEl.className = 'status err';
            scheduleRetry(s);
          }, 15000);
          return pc.setRemoteDescription({ type: 'answer', sdp: answer }).then(function () {
            if (s.queued.length) trickle(s, s.queued.splice(0));
          });
        });
      });
    }).catch(function (err) {
      if (s.closed) return;
      showOffline((err && err.message) || 'Could not watch.');
      statusEl.className = 'status err';
      scheduleRetry(s);
    });
  }

  // "Live" only once frames actually play (not just when the track is announced).
  video.addEventListener('playing', function () {
    if (!sess || sess.closed) return;
    viewport.classList.add('streaming');
    badge.classList.add('on');
    if (video.muted) { soundBtn.hidden = false; setStatus('Live. Tap for sound.', 'ok'); } else setStatus('Live.', 'ok');
  });

  soundBtn.addEventListener('click', function () {
    video.muted = false;
    video.play().catch(function () {});
    soundBtn.hidden = true;
    setStatus('Live.', 'ok');
  });
  stopBtn.addEventListener('click', function () {
    stopped = true;
    closeSession();
    showOffline('Stopped. Not watching.');
    stopBtn.hidden = true;
    startBtn.hidden = false;
  });
  startBtn.addEventListener('click', function () {
    stopped = false;
    startBtn.hidden = true;
    stopBtn.hidden = false;
    connect();
  });
  window.addEventListener('pagehide', closeSession);

  setStatus('Waiting for OBS…');
  loadIce().then(connect);
})();
