// CHG-182/183: static wiring checks for local walking in public/world/index.html.
// CHG-183: tank controls (turn in place, walk along facing). Movement is client-only;
// other members do not see you move (shared movement is a later change).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'world', 'index.html'), 'utf8');

function sceneBlock() {
  const start = html.indexOf('function buildCourtyardScene()');
  const end = html.indexOf('var params = new URLSearchParams');
  assert.ok(start > 0 && end > start, 'buildCourtyardScene not found');
  return html.slice(start, end);
}

function walkHelpers() {
  const start = html.indexOf('function reduceMotion()');
  const end = html.indexOf('function buildCourtyardScene()');
  assert.ok(start > 0 && end > start, 'walk helpers not found');
  return html.slice(start, end);
}

test('courtyard colors, theme toggle, pass and roster wiring stay the same', () => {
  assert.match(html, /var NAVY = 0x1e3a5f/);
  assert.match(html, /var STONE = 0x9aa3ad/);
  assert.match(html, /var STONE_DARK = 0x6f7883/);
  assert.match(html, /var WOOD = 0x8b5a2b/);
  assert.match(html, /var GOLD = 0xd4a017/);
  assert.match(html, /var WATER = 0x3b6ea5/);
  assert.match(html, /box\(64, 0\.6, 64, STONE/);
  assert.match(html, /data-theme-toggle/);
  assert.match(html, /theme-toggle-label-alt/);
  assert.match(html, /io\('\/nest'/);
  assert.match(html, /socket\.on\('joined'/);
  assert.match(html, /socket\.on\('currentPlayers'/);
  assert.match(html, /socket\.on\('playerJoined'/);
  assert.match(html, /socket\.on\('playerLeft'/);
  assert.match(html, /query: \{ token: token \}/);
  assert.match(html, /id="player-list"/);
  assert.doesNotMatch(html, /No walking yet/);
});

test('local figure is site gold with navy accents and a canvas sprite name label, never innerHTML', () => {
  assert.match(html, /var FIG_GOLD = 0xf4c430/);
  assert.match(html, /var FIG_NAVY = 0x001433/);
  const helpers = walkHelpers();
  assert.match(helpers, /function makeLocalAvatar/);
  assert.match(helpers, /function makeNameSprite/);
  assert.match(helpers, /makeNameSprite\(name\)/);
  assert.match(helpers, /fillText\(text/);
  assert.match(helpers, /THREE\.CanvasTexture/);
  assert.match(helpers, /THREE\.Sprite/);
  assert.match(helpers, /THREE\.SpriteMaterial/);
  assert.doesNotMatch(helpers, /innerHTML/);
  // label text comes from the joined handle, not a HTML string build
  assert.match(html, /makeLocalAvatar\(myHandle\)/);
  assert.match(helpers, /textContent/);
});

test('WASD and arrow keys move, and key presses are ignored while typing in an input or textarea', () => {
  const helpers = walkHelpers();
  assert.match(helpers, /function applyWalkKey/);
  assert.match(helpers, /ArrowUp/);
  assert.match(helpers, /ArrowDown/);
  assert.match(helpers, /ArrowLeft/);
  assert.match(helpers, /ArrowRight/);
  assert.match(helpers, /key === 'w' \|\| key === 'W'/);
  assert.match(helpers, /key === 'a' \|\| key === 'A'/);
  assert.match(helpers, /key === 's' \|\| key === 'S'/);
  assert.match(helpers, /key === 'd' \|\| key === 'D'/);
  assert.match(helpers, /function isTypingTarget/);
  assert.match(helpers, /tag === 'input'/);
  assert.match(helpers, /tag === 'textarea'/);
  assert.match(helpers, /isTypingTarget\(document\.activeElement\)/);
  assert.match(helpers, /addEventListener\('keydown'/);
  assert.match(helpers, /addEventListener\('keyup'/);
});

test('movement is frame-rate independent and the camera follows in third person, without easing when reduced motion is set', () => {
  const scene = sceneBlock();
  assert.match(html, /var WALK_SPEED = 8/);
  assert.match(html, /var WALK_BACK_SPEED = 5\.5/);
  assert.match(html, /var TURN_RATE = 135 \* Math\.PI \/ 180/);
  assert.match(scene, /WALK_SPEED/);
  assert.match(scene, /WALK_BACK_SPEED/);
  assert.match(scene, /TURN_RATE \* dt/);
  assert.match(scene, /speed \* dt/);
  assert.match(scene, /\(now - lastTick\) \/ 1000/);
  assert.match(scene, /function placeCamera/);
  assert.match(scene, /CAM_BACK/);
  assert.match(scene, /Math\.sin\(walkYaw\)/);
  assert.match(scene, /Math\.cos\(walkYaw\)/);
  assert.match(scene, /camera\.lookAt\(avatar\.position\.x/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(scene, /reduceMotion\(\)/);
  assert.match(scene, /Math\.exp\(-CAM_FOLLOW \* dt\)/);
  assert.match(scene, /if \(reduceMotion\(\) \|\| dt == null\)/);
});

test('on-screen walk pad supports press-and-hold, and the hint switches for touch vs desktop', () => {
  assert.match(html, /id="walk-pad"/);
  assert.match(html, /id="walk-hint"/);
  assert.match(html, /data-walk="n"/);
  assert.match(html, /data-walk="s"/);
  assert.match(html, /data-walk="e"/);
  assert.match(html, /data-walk="w"/);
  assert.match(html, /aria-label="Walk forward"/);
  assert.match(html, /aria-label="Turn left"/);
  assert.match(html, /aria-label="Turn right"/);
  assert.match(html, /width: 56px/);
  assert.match(html, /height: 56px/);
  const helpers = walkHelpers();
  assert.match(helpers, /pointerdown/);
  assert.match(helpers, /pointerup/);
  assert.match(helpers, /pointercancel/);
  assert.match(helpers, /setPointerCapture/);
  assert.match(helpers, /Turn: ← → \/ A D · Walk: ↑ ↓ \/ W S/);
  assert.match(helpers, /Turn: ← → · Walk: ↑ ↓/);
  assert.match(helpers, /pointer: coarse/);
  assert.match(helpers, /walkHint\.textContent/);
  // pad markup is static HTML, not built with innerHTML
  const padStart = html.indexOf('<div id="walk-pad"');
  const padEnd = html.indexOf('</div>', html.indexOf('data-walk="s"', padStart));
  const pad = html.slice(padStart, padEnd);
  assert.ok(padStart > 0 && padEnd > padStart, 'walk-pad markup not found');
  assert.doesNotMatch(pad, /innerHTML/);
  assert.match(pad, /<button type="button"/);
});


test('tank controls: left/right rotate in place, up/down walk along facing, backward is slower, turning while walking is allowed', () => {
  const scene = sceneBlock();
  assert.match(html, /var walkYaw = Math\.PI/);
  assert.match(scene, /walkYaw \+= turn \* TURN_RATE \* dt/);
  assert.match(scene, /avatar\.rotation\.y = walkYaw/);
  assert.match(scene, /faceX \* step/);
  assert.match(scene, /faceZ \* step/);
  // left/right are turn, not a world-fixed strafe
  assert.doesNotMatch(scene, /walkFacingX = vx/);
  assert.doesNotMatch(scene, /Math\.atan2\(vx, vz\)/);
  assert.match(scene, /WALK_BACK_SPEED/);
  assert.match(scene, /walkKeys\.n && !walkKeys\.s/);
  assert.match(scene, /walkKeys\.s && !walkKeys\.n/);
  // camera stays behind along the current heading
  assert.match(scene, /desiredX = avatar\.position\.x - faceX \* CAM_BACK/);
  assert.match(scene, /desiredZ = avatar\.position\.z - faceZ \* CAM_BACK/);
});

test('the figure stays inside the gold border and cannot walk through the platform, posts, or pool', () => {
  const helpers = walkHelpers();
  assert.match(html, /var COURT_LIMIT = 32 - 1\.2 - 0\.7/);
  assert.match(helpers, /function walkBlocked/);
  assert.match(helpers, /COURT_LIMIT/);
  assert.match(helpers, /7 \+ AVATAR_R/);
  assert.match(helpers, /11\.4 \+ AVATAR_R/);
  assert.match(helpers, /\[18, 18\]/);
  assert.match(helpers, /x - \(-18\)/);
  assert.match(helpers, /z - \(-10\)/);
  const scene = sceneBlock();
  assert.match(scene, /walkBlocked\(nx, avatar\.position\.z\)/);
  assert.match(scene, /walkBlocked\(avatar\.position\.x, nz\)/);
});

test('walking is local only: the world page does not emit movement, and the start is on the stone', () => {
  assert.doesNotMatch(html, /socket\.emit\(/);
  assert.match(html, /var START_X = 0/);
  assert.match(html, /var START_Z = 16/);
  assert.match(html, /g\.position\.set\(START_X, 0, START_Z\)/);
  assert.match(html, /local-only figure/);
});
