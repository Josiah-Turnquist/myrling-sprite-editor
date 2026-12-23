// how many screen pixels one drawn pixel is. The game runs at 2, 3 and 4; games that
// scale everything up can go further
var SCALES = [1, 2, 3, 4, 6, 8];

var S = {
  sprites: [],      // { key, family, w, h, frames:[Uint8ClampedArray], cur, hist, hi }
  si: -1,
  tool: 'pencil',
  color: [139, 194, 80],
  alpha: 100,       // brush opacity, percent
  zoom: 16,
  grid: true, guides: true, onion: true,
  sel: null,        // { x, y, w, h }
  ground: GROUNDS[0],
  scale: 3,
  fps: 6, playing: false, playFrame: 0,
  store: { on: false, why: '', at: 0, bytes: 0, stuck: false }   // stuck: a kept copy we cannot read, not to be written over
};

var cv = $('cv'), ctx = cv.getContext('2d');
var pv = $('preview'), pctx = pv.getContext('2d');
var off = document.createElement('canvas'), octx = off.getContext('2d', { willReadFrequently: true });
var blitF = null;     // last frame drawn into `off`; one slot, so a redraw can reuse it
var canvasRaf = 0;    // coalesces paint-only redraws while a stroke is in flight
var viewW = 0, viewH = 0, viewDpr = 0;
var chkTile = null;

// Zoom is 1–48, the same for a 16 px creature and a 1000 px picture. The canvas
// itself is only ever as big as the visible hole in the window: the wrap scrolls
// a sizer the size of the zoomed sprite, and we paint that window. Pictures
// bigger than MAX_SIDE are refused on open so a 20 000 px drop cannot eat RAM;
// anything already kept still comes back.
var MAX_SIDE = 4096, MAX_ZOOM = 48, PAL_MAX = 64, MAX_BACK = 4096;
// Above this many pixels the editor still opens and draws the picture, but it
// skips the live palette and checks until the UI has had a frame to breathe.
// A game screenshot at 473×1024 has hundreds of thousands of colours; counting
// them on every redraw is what froze the app on open, not zoom.
var HEAVY_PX = 128 * 128;
function isHeavy(s) { return !!(s && s.w * s.h > HEAVY_PX); }
var panelTimer = null, deepCheck = false;

function spr() { return S.si >= 0 ? S.sprites[S.si] : null; }
function frm() { var s = spr(); return s ? s.frames[s.cur] : null; }

// ---------- colour helpers ----------
function hex2rgb(h) {
  h = String(h).trim().replace(/^#/, '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgb2hex(c) {
  return '#' + c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
}
function isLight(hex) {
  var c = hex2rgb(hex) || [0, 0, 0];
  return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) > 128;
}

// for the few places that build markup: anything that came from a person, a file or the
// browser's store goes in as text, never as tags
function escHtml(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// only a picture held in the page itself may be drawn from the store: a kept entry that
// names a web address would have the page fetch it, and nothing is meant to go out
function isImageData(u) { return typeof u === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(u); }

// a row, a swatch or a chip that is clicked like a button answers the keyboard like one:
// Tab reaches it, Enter and Space press it (see the keydown handler), and it has a name
function asButton(el, name) {
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  if (name) el.setAttribute('aria-label', name);
  return el;
}
// Most lists here are drawn afresh on every change, which dropped the keyboard's place
// the moment a key pressed something in them. The place is noted before the redraw and
// handed to whatever stands in the same spot after it. Only a place the keyboard put
// there: after a click the focus is let go as it always was, so Space is still Play.
var FOCUSABLE = 'button,input,select,[tabindex]';
// Whether the keyboard put the focus where it is. :focus-visible cannot say: both engines
// turn a clicked control focus-visible the moment any key is pressed after the click, so
// Space after clicking Onion pressed Onion again instead of playing. The page notes the
// last kind of input instead, and marks each element as the focus reaches it
var lastInput = 'pointer', keyFocused = null;
document.addEventListener('pointerdown', function () { lastInput = 'pointer'; }, true);
document.addEventListener('keydown', function () { lastInput = 'key'; }, true);
document.addEventListener('focusin', function (e) { keyFocused = lastInput === 'key' ? e.target : null; }, true);
function byKeyboard(el) { return !!el && el === keyFocused; }
function focusMark(box) {
  var a = document.activeElement;
  if (!a || !box || box === a || !box.contains(a)) return -1;
  return byKeyboard(a) ? Array.prototype.indexOf.call(box.querySelectorAll(FOCUSABLE), a) : -1;
}
function focusBack(box, at) {
  if (at < 0 || box.contains(document.activeElement)) return;
  var n = box.querySelectorAll(FOCUSABLE)[at];
  if (n) n.focus();
  // a close cross that has gone back to hiding cannot take it; its row can
  if (n && document.activeElement !== n && n.parentNode && n.parentNode.closest) {
    var up = n.parentNode.closest('[tabindex]');
    if (up && box.contains(up)) up.focus();
  }
}

var sayTimer = null;
function say(msg, kind) {
  var el = $('status');
  el.textContent = msg || '';
  el.title = msg || '';
  el.className = (kind || '') + (msg ? ' show' : '');
  if (sayTimer) clearTimeout(sayTimer);
  if (msg) sayTimer = setTimeout(function () { el.className = kind || ''; }, kind === 'bad' ? 9000 : 5000);
}

// ---------- names, exactly the packer's rule ----------
// pack-art.mjs: the file must be `<key>-<frame>.png`, all lowercase, and the key must
// match ^[a-z0-9][a-z0-9_-]*$ . Hyphens are legal and the game uses them (knight-side).
function cleanName(v) {
  var k = String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return k.replace(/^[^a-z0-9]+/, '');
}

// ---------- document ----------
function blank(w, h) { return new Uint8ClampedArray(w * h * 4); }

function makeSprite(key, w, h, frames, family) {
  var s = {
    key: key, family: family || 'creatures', w: w, h: h,
    frames: frames && frames.length ? frames : [blank(w, h)], cur: 0, hist: [], hi: 0, bytes: [],
    handles: []   // FileSystemFileHandles from opening, so Save over can write back in place
  };
  s.hist = [snapshot(s)];
  return s;
}
