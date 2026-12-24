// ---------- tools ----------
var TOOLS = [
  ['pencil', 'Pencil'], ['eraser', 'Eraser'], ['fill', 'Fill'],
  ['line', 'Line'], ['square', 'Square'], ['spray', 'Spray'], ['pick', 'Pick'], ['select', 'Select']
];
// the tool icons, drawn inline from Lucide's shapes so nothing is fetched
var TOOL_GLYPH = {
  pencil: '<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
  eraser: '<path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13 3.2c.8-.8 2-.8 2.8 0l5 5c.8.8.8 2 0 2.8L11 21M22 21H7M5 11l9 9"/>',
  fill: '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11zM5 2l5 5M2 13h15M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4z"/>',
  line: '<path d="M4 20L20 4"/>',
  square: '<rect x="3" y="3" width="18" height="18" rx="1"/>',
  spray: '<path d="M8 21h8a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1zM10 10V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v6"/><path d="M18 4h.01M21 6h.01M19 9h.01M21 2h.01"/>',
  pick: '<path d="m2 22 1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4z"/>',
  select: '<path d="M5 3a2 2 0 0 0-2 2M19 3a2 2 0 0 1 2 2M21 19a2 2 0 0 1-2 2M5 21a2 2 0 0 1-2-2M9 3h1M9 21h1M14 3h1M14 21h1M3 9v1M21 9v1M3 14v1M21 14v1"/>'
};
function toolSvg(id) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + TOOL_GLYPH[id] + '</svg>'; }
function buildTools() {
  var g = $('tools'), fk = focusMark(g);
  g.innerHTML = '';
  TOOLS.forEach(function (t) {
    var b = document.createElement('button');
    b.className = 'tool' + (S.tool === t[0] ? ' on' : '');
    b.innerHTML = '<span class="g"></span><span class="n"></span><span class="keycap"></span>';
    b.children[0].innerHTML = toolSvg(t[0]) || '';
    b.children[1].textContent = t[1];
    b.children[2].textContent = (KEYS[t[0]] || '').toUpperCase();
    b.setAttribute('aria-pressed', S.tool === t[0] ? 'true' : 'false');
    b.onclick = function () { setTool(t[0]); };
    g.appendChild(b);
  });
  focusBack(g, fk);
}

// ---------- the keys, yours to change ----------
// every single-letter key lives here; click one in the Keys panel and press a new one.
// The choice is kept in the browser, apart from the sprites, so Forget all spares it.
var KEY_ACTIONS = [
  ['pencil', 'Pencil', function () { setTool('pencil'); }],
  ['eraser', 'Eraser', function () { setTool('eraser'); }],
  ['fill', 'Fill', function () { setTool('fill'); }],
  ['line', 'Line', function () { setTool('line'); }],
  ['square', 'Square', function () { setTool('square'); }],
  ['spray', 'Spray', function () { setTool('spray'); }],
  ['pick', 'Pick', function () { setTool('pick'); }],
  ['select', 'Select', function () { setTool('select'); }],
  ['onion', 'Onion skin', function () { $('bOnion').click(); }],
  ['grid', 'Grid', function () { $('bGrid').click(); }],
  ['mirror', 'Mirror', toggleMirror]
];
var KEY_DEFAULTS = { pencil: 'd', eraser: 'e', fill: 'f', line: 'l', square: 'r', spray: 'a', pick: 's', select: 'v', onion: 'o', grid: 'g', mirror: 'm' };
var KEYS_KEY = 'eldermyr-sprite-editor-keys-v1';
function loadKeys() {
  var out = {}, a;
  for (a in KEY_DEFAULTS) out[a] = KEY_DEFAULTS[a];
  try {
    var kept = JSON.parse(window.localStorage.getItem(KEYS_KEY) || '{}');
    for (a in kept) if (KEY_DEFAULTS[a] && /^[a-z0-9]$/.test(String(kept[a]))) out[a] = String(kept[a]);
  } catch (e) { /* unreadable is the same as unset */ }
  return out;
}
var KEYS = loadKeys();
function saveKeys() {
  try { window.localStorage.setItem(KEYS_KEY, JSON.stringify(KEYS)); } catch (e) { /* nowhere to keep it */ }
}
var keyWait = null;   // the action waiting for its new key
function stopKeyWait() { if (keyWait) { keyWait = null; drawKeys(); } }
function usualKeys() { KEYS = Object.assign({}, KEY_DEFAULTS); keyWait = null; saveKeys(); }
function drawKeys() {
  var box = $('keyRows'), fk = focusMark(box);
  box.innerHTML = '';
  KEY_ACTIONS.forEach(function (a) {
    var row = document.createElement('span');
    var cap = document.createElement('button');
    cap.className = 'keycap' + (keyWait === a[0] ? ' waiting' : '');
    cap.textContent = keyWait === a[0] ? '?' : KEYS[a[0]].toUpperCase();
    cap.title = 'Press this, then the key ' + a[1].toLowerCase() + ' should answer to';
    cap.onclick = function () {
      keyWait = keyWait === a[0] ? null : a[0];
      drawKeys();
      if (keyWait) say('Press a key for ' + a[1].toLowerCase() + '. Esc keeps it as it is.');
    };
    row.appendChild(cap);
    row.appendChild(document.createTextNode(a[1].toLowerCase()));
    box.appendChild(row);
  });
  focusBack(box, fk);
}
function assignKey(raw) {
  var act = keyWait;
  keyWait = null;
  var k = String(raw).toLowerCase();
  if (raw === 'Escape' || !/^[a-z0-9]$/.test(k)) {
    drawKeys();
    if (raw !== 'Escape') say('One letter or digit, please. The key stays as it was.', 'bad');
    else say('Kept as it was');
    return;
  }
  // 0 is Fit, a key of its own that is not in this list: taking it would bury Fit
  if (k === '0') { drawKeys(); say('0 fits the picture to the window. Pick another key.', 'bad'); return; }
  var label = '', swapped = null;
  KEY_ACTIONS.forEach(function (a) { if (a[0] === act) label = a[1]; });
  // a key already doing another job swaps, so no two things ever answer to one key
  for (var a in KEYS) if (a !== act && KEYS[a] === k) { KEYS[a] = KEYS[act]; swapped = a; }
  KEYS[act] = k;
  saveKeys(); drawKeys(); buildTools(); drawMirrorRow();
  var msg = label + ' is ' + k.toUpperCase() + ' now';
  if (swapped) {
    KEY_ACTIONS.forEach(function (a) { if (a[0] === swapped) msg += ', and ' + a[1].toLowerCase() + ' took ' + KEYS[swapped].toUpperCase(); });
  }
  say(msg, 'good');
}
function shapeFilled() { return !!UI.shapeFill; }
function drawSprayRow() {
  var on = S.tool === 'spray';
  $('sprayRow').style.display = on ? 'flex' : 'none';
  if (!on) return;
  $('sprayR').value = sprayRadius(); $('sprayRN').textContent = sprayRadius();
  $('sprayD').value = sprayFlow(); $('sprayDN').textContent = sprayFlow();
}
function drawShapeRow() {
  drawSprayRow();
  var on = S.tool === 'square';
  $('shapeRow').style.display = on ? 'flex' : 'none';
  if (!on) return;
  $('bShapeFill').className = shapeFilled() ? 'on' : '';
  $('bShapeOutline').className = shapeFilled() ? '' : 'on';
  $('bShapeFill').title = 'Fill the box through. Alt while dragging flips this for one drag.';
  $('bShapeOutline').title = 'Draw the four edges only. Alt while dragging flips this for one drag.';
}
function setTool(t) {
  if (t !== 'select') dropSelection();
  S.tool = t;
  buildTools();
  drawShapeRow();
  $('canvasWrap').style.cursor = toolCursor();
}
function toolCursor() { return S.tool === 'pick' ? 'copy' : (S.tool === 'select' ? 'cell' : 'crosshair'); }
function setColor(c) {
  S.color = c.slice();
  var h = rgb2hex(c);
  $('pick').value = h; $('hex').value = h;
  drawPalette();
}

