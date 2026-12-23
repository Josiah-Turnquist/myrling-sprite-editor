// ---------- pixel ops ----------
function get(f, w, x, y) { var i = (y * w + x) * 4; return [f[i], f[i + 1], f[i + 2], f[i + 3]]; }
function set(f, w, x, y, r, g, b, a) {
  var i = (y * w + x) * 4;
  if (a === 0) { f[i] = 0; f[i + 1] = 0; f[i + 2] = 0; f[i + 3] = 0; return; }
  f[i] = r; f[i + 1] = g; f[i + 2] = b; f[i + 3] = 255;   // alpha is only ever 0 or 255
}
function inside(s, x, y) { return x >= 0 && y >= 0 && x < s.w && y < s.h; }

// ---------- mirror drawing ----------
// What you draw on one side lands on the other as well, across the middle of the picture,
// or of the tile on a tilesheet, since each tile is its own picture. Every brush goes
// through paint, so they all mirror; fill mirrors in mirrorFill. It is off at each launch,
// so a stray mirror never turns up in a drawing a day later; M brings back the last axis.
var MIRRORS = [['', 'Off', 'Draw as usual'], ['x', '\u2194', 'Left and right: what you draw on one side appears on the other'],
  ['y', '\u2195', 'Top and bottom: what you draw above the middle appears below it'], ['xy', 'Both', 'Both ways: four copies, one in each corner']];
S.mirror = '';
function mirrorBox(s, x, y) {
  if (clipCell) return clipCell;
  if (sheetOf(s)) { var c = cellAt(s, x, y); return c ? cellRect(s, c.cx, c.cy) : null; }
  return { x: 0, y: 0, w: s.w, h: s.h };
}
function mirrorPts(s, x, y) {
  var m = S.mirror, out = [[x, y]];
  if (!m) return out;
  var b = mirrorBox(s, x, y); if (!b) return out;
  var mx = 2 * b.x + b.w - 1 - x, my = 2 * b.y + b.h - 1 - y;
  if (m.indexOf('x') >= 0 && mx !== x) out.push([mx, y]);
  if (m.indexOf('y') >= 0 && my !== y) out.push([x, my]);
  if (m === 'xy' && mx !== x && my !== y) out.push([mx, my]);
  return out;
}
function setMirror(m) {
  S.mirror = m;
  if (m) { UI.mirrorAxis = m; saveUI(); }
  drawMirrorRow(); redraw();
  MIRRORS.forEach(function (o) { if (o[0] === m) say(m ? 'Mirror on. ' + o[2] + '.' : 'Mirror off'); });
}
function drawMirrorRow() {
  var box = $('mirrorSeg'), fk = focusMark(box);
  box.innerHTML = '';
  MIRRORS.forEach(function (o) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = o[1]; b.title = o[2] + ' (' + KEYS.mirror.toUpperCase() + ' turns it on and off)';
    b.setAttribute('aria-label', 'Mirror: ' + (o[0] ? o[2].split(':')[0] : 'off'));
    b.className = S.mirror === o[0] ? 'on' : '';
    b.setAttribute('aria-pressed', S.mirror === o[0] ? 'true' : 'false');
    b.onclick = function () { setMirror(o[0]); };
    box.appendChild(b);
  });
  focusBack(box, fk);
}
function toggleMirror() {
  var last = UI.mirrorAxis === 'y' || UI.mirrorAxis === 'xy' ? UI.mirrorAxis : 'x';
  setMirror(S.mirror ? '' : last);
}
// a flood at each mirrored point, unless the flood before it already reached that point
function mirrorFill(x, y, erase) {
  var s = spr(), f = frm(), pts = mirrorPts(s, x, y);
  var was = pts.map(function (p) { return inside(s, p[0], p[1]) ? get(f, s.w, p[0], p[1]).join() : null; });
  pts.forEach(function (p, i) {
    if (i && was[i] !== null && get(frm(), s.w, p[0], p[1]).join() !== was[i]) return;
    fill(p[0], p[1], erase);
  });
}
function paint(x, y, erase) {
  var s = spr();
  if (!S.mirror || !s) { paintAt(x, y, erase); return; }
  mirrorPts(s, x, y).forEach(function (p) { paintAt(p[0], p[1], erase); });
}
function paintAt(x, y, erase) {
  var s = spr(), f = frm();
  if (!inside(s, x, y)) return;
  if (S.sel && !ptInSel(x, y)) return;   // a box in place limits where paint lands
  // every tool goes through here, so one test keeps them all inside the sheet cell the
  // stroke started in: a brush that runs into the next tile ruins two tiles at once
  if (clipCell && (x < clipCell.x || y < clipCell.y || x >= clipCell.x + clipCell.w || y >= clipCell.y + clipCell.h)) return;
  if (erase) { set(f, s.w, x, y, 0, 0, 0, 0); return; }
  if (S.alpha >= 100) { set(f, s.w, x, y, S.color[0], S.color[1], S.color[2], 255); return; }
  // one blend per pixel per stroke, or a slow drag would darken its own line
  if (strokeSeen) {
    var si = y * s.w + x;
    if (strokeSeen[si]) return;
    strokeSeen[si] = 1;
  }
  blendPx(f, s.w, x, y, S.color, S.alpha / 100);
}
// source over: the brush at opacity o laid over what the pixel already holds. With the
// game's rules on, a painted pixel always comes out solid: over a colour it blends, over
// nothing it lands at full strength, because the packer refuses part see-through pixels.
function blendPx(f, w, x, y, c, o) {
  var i = (y * w + x) * 4;
  var da = f[i + 3] / 255;
  if (hardOn()) {
    f[i]     = Math.round(c[0] * o + f[i] * da * (1 - o) + c[0] * (1 - da) * (1 - o));
    f[i + 1] = Math.round(c[1] * o + f[i + 1] * da * (1 - o) + c[1] * (1 - da) * (1 - o));
    f[i + 2] = Math.round(c[2] * o + f[i + 2] * da * (1 - o) + c[2] * (1 - da) * (1 - o));
    f[i + 3] = 255;
    return;
  }
  var oa = o + da * (1 - o);
  f[i]     = Math.round((c[0] * o + f[i] * da * (1 - o)) / oa);
  f[i + 1] = Math.round((c[1] * o + f[i + 1] * da * (1 - o)) / oa);
  f[i + 2] = Math.round((c[2] * o + f[i + 2] * da * (1 - o)) / oa);
  f[i + 3] = Math.round(oa * 255);
}
var strokeSeen = null;   // marks pixels already blended in the stroke under way
var sprayTimer = null;   // keeps a held spray puffing while the pointer stands still
function line(x0, y0, x1, y1, erase) {
  var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx - dy;
  for (;;) {
    paint(x0, y0, erase);
    if (x0 === x1 && y0 === y1) break;
    var e2 = 2 * e;
    if (e2 > -dy) { e -= dy; x0 += sx; }
    if (e2 < dx) { e += dx; y0 += sy; }
  }
}
// a handful of pixels thrown into a disc under the cursor, like a spray can. Held
// still it keeps building, so texture grows where you dwell, which is the whole point
// of it for stone, dirt and rust. Size is the disc, Flow is how many pixels a puff.
// + and round: a kept "5" or a kept word must read as a number or as unset, never NaN
function sprayRadius() { return Math.max(1, Math.min(16, Math.round(+UI.sprayR) || 3)); }
function sprayFlow() { return Math.max(1, Math.min(30, Math.round(+UI.sprayD) || 5)); }
function spray(cx, cy, erase) {
  var r = sprayRadius(), n = sprayFlow();
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2;
    var d = Math.sqrt(Math.random()) * r;     // sqrt keeps the disc even, not clumped in the middle
    paint(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), erase);
  }
}
// a rectangle from corner to corner: its edges, or filled through. Shift makes it a
// true square, and holding Alt fills it, both read as the pointer moves.
function rect(x0, y0, x1, y1, erase, solid) {
  var xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  var ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  if (solid) {
    for (var y = ya; y <= yb; y++) for (var x = xa; x <= xb; x++) paint(x, y, erase);
    return;
  }
  for (var tx = xa; tx <= xb; tx++) { paint(tx, ya, erase); paint(tx, yb, erase); }
  for (var ty = ya; ty <= yb; ty++) { paint(xa, ty, erase); paint(xb, ty, erase); }
}
// the far corner, squared off against the near one when Shift is held
function squareEnd(x0, y0, x, y, even) {
  if (!even) return { x: x, y: y };
  var n = Math.max(Math.abs(x - x0), Math.abs(y - y0));
  return { x: x0 + (x < x0 ? -n : n), y: y0 + (y < y0 ? -n : n) };
}
// erase floods the patch back to clear, for the right button
function fill(x, y, erase) {
  var s = spr(), f = frm();
  if (!inside(s, x, y)) return;
  var t = get(f, s.w, x, y);
  var want = [S.color[0], S.color[1], S.color[2], 255];
  if (erase ? t[3] === 0 : (S.alpha >= 100 && t[3] === want[3] && t[0] === want[0] && t[1] === want[1] && t[2] === want[2])) return;
  var lo = S.sel ? S.sel : { x: 0, y: 0, w: s.w, h: s.h };
  // the flood writes its own pixels rather than going through paint, so the cell has to
  // bound it here as well, or one bucket would run the colour across the whole sheet
  if (clipCell) lo = boxAnd(lo, clipCell);
  if (lo.w < 1 || lo.h < 1) return;
  // flat index stack and inline reads: a two-megapixel flood was half a second of
  // little array allocations, and is a blink now. seen marks queued-once, at push,
  // so the stack can never outgrow one slot a pixel.
  var w = s.w, n = w * s.h;
  var st = new Int32Array(n), sp = 0, seen = new Uint8Array(n);
  st[sp++] = y * w + x; seen[y * w + x] = 1;
  var t0 = t[0], t1 = t[1], t2 = t[2], t3 = t[3];
  while (sp) {
    var idx = st[--sp];
    var px = idx % w, py = (idx - px) / w;
    if (px < lo.x || py < lo.y || px >= lo.x + lo.w || py >= lo.y + lo.h) continue;
    var i4 = idx * 4;
    if (f[i4 + 3] !== t3) continue;
    if (t3 !== 0 && (f[i4] !== t0 || f[i4 + 1] !== t1 || f[i4 + 2] !== t2)) continue;
    if (erase) set(f, w, px, py, 0, 0, 0, 0);
    else if (S.alpha >= 100) set(f, w, px, py, want[0], want[1], want[2], 255);
    else blendPx(f, w, px, py, S.color, S.alpha / 100);
    if (px + 1 < w && !seen[idx + 1]) { seen[idx + 1] = 1; st[sp++] = idx + 1; }
    if (px > 0 && !seen[idx - 1]) { seen[idx - 1] = 1; st[sp++] = idx - 1; }
    if (idx + w < n && !seen[idx + w]) { seen[idx + w] = 1; st[sp++] = idx + w; }
    if (idx >= w && !seen[idx - w]) { seen[idx - w] = 1; st[sp++] = idx - w; }
  }
}
function eyedrop(x, y) {
  var s = spr(), f = frm();
  if (!inside(s, x, y)) return;
  var c = get(f, s.w, x, y);
  if (c[3] === 0) { say('That pixel is clear, nothing to pick up'); return; }
  setColor([c[0], c[1], c[2]]);
  setTool('pencil');
}
// Mirror left to right. Creatures are always drawn facing right and the game flips them
// itself when they walk the other way, so this is for fixing one you drew facing left.
function flipFrame() {
  var s = spr(); if (!s) return;
  dropSelection(true);
  var f = s.frames[s.cur], out = new Uint8ClampedArray(f.length);
  for (var y = 0; y < s.h; y++) for (var x = 0; x < s.w; x++) {
    var si = (y * s.w + x) * 4, di = (y * s.w + (s.w - 1 - x)) * 4;
    out[di] = f[si]; out[di + 1] = f[si + 1]; out[di + 2] = f[si + 2]; out[di + 3] = f[si + 3];
  }
  s.frames[s.cur] = sameFile(out, s.frames[s.cur]);
  // a one-frame sheet is mirrored whole, so its grid is too; with more frames the others
  // stay as they were, and the grid stays with them
  if (s.frames.length === 1) carryGrid(s, { flipX: true });
  commit(); redraw();
  say('Frame ' + s.cur + ' mirrored');
}

