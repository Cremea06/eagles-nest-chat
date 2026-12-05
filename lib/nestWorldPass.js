// CHG-180 — shared Nest World pass mint, used by /nest and the Open World "Enter" button (socket 'world:enter').
// One active pass per handle (~2 min), single-use JWT (sub/sid/jti/nonce, expires in 120 s). Does not increment
// nestCount (that still happens when a pass is consumed by the /nest handshake). Callers emit the result: /nest
// sends the same system lines as before; 'world:enter' sends 'world:pass' {url} or 'world:error' {message}.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const MESSAGES = {
  full: 'The Nest World is full right now (32). Try again later.',
  notRegistered: 'Only registered members can enter Nest World. Type /register or /login first.',
  alreadyActive: 'You already have an active Nest World pass. Open that link or wait for it to expire (~2 min).',
  notConfigured: 'Nest World is not configured yet. Try again later.',
  mintedPrefix: 'Nest World pass minted (single-use, expires in ~2 minutes). Enter: '
};

const PASS_TTL_MS = 120000;
const PASS_TTL_S = 120;
const WORLD_URL_BASE = 'https://chat.afirstflag.com/world?token=';

function purgeExpired(nestMints, now = Date.now()) {
  for (const [handle, info] of nestMints) {
    if (!info || info.exp <= now) nestMints.delete(handle);
  }
}

function isRegisteredAuthed(socket) {
  return socket.authState === 'authed' && !socket.isGuest;
}

// -> { url } on success, or { error } with the same wording /nest has always used.
function mint(socket, opts) {
  const nestMints = opts.nestMints;
  const nestCount = opts.nestCount;
  const nestCap = opts.nestCap;
  const secret = opts.secret;
  const now = opts.now != null ? opts.now : Date.now();

  purgeExpired(nestMints, now);

  if (nestCount >= nestCap) {
    return { error: MESSAGES.full };
  }

  if (!isRegisteredAuthed(socket)) {
    return { error: MESSAGES.notRegistered };
  }

  const handle = String(socket.username || '').trim();
  if (!handle) {
    return { error: MESSAGES.notRegistered };
  }

  const existing = nestMints.get(handle.toLowerCase());
  if (existing && existing.exp > now) {
    return { error: MESSAGES.alreadyActive };
  }

  if (!secret) {
    if (typeof opts.onMissingSecret === 'function') opts.onMissingSecret();
    return { error: MESSAGES.notConfigured };
  }

  const jti = crypto.randomUUID();
  const nonce = crypto.randomBytes(16).toString('hex');
  const token = jwt.sign(
    {
      sub: handle,
      sid: socket.id,
      jti,
      nonce
    },
    secret,
    { expiresIn: PASS_TTL_S }
  );

  nestMints.set(handle.toLowerCase(), {
    exp: now + PASS_TTL_MS,
    jti
  });

  const url = WORLD_URL_BASE + encodeURIComponent(token);
  return { url };
}

module.exports = { mint, purgeExpired, isRegisteredAuthed, MESSAGES, PASS_TTL_MS, PASS_TTL_S, WORLD_URL_BASE };
