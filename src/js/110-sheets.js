// ---------- tilesheets: ruling the grid, working a cell, splitting and joining ----------
// The model and the cell maths sit up beside makeSprite. What follows is the part you
// touch: the dialog that rules the grid, the cell the pointer is in, and the two doors
// between a sheet and the sprites the game actually reads.

// a first guess at how an image is ruled. 16 comes first rather than the biggest that
// fits, because the game's terrain is 16 px and a 128 by 64 sheet is nearly always
// eight tiles by four, not four by two. A sheet of one terrain type is one row, so a
// 16 or bigger cell only needs two cells in all; 8 needs two each way, or every 16 by 16
// tile would read as four 8 px cells.
function guessCell(w, h) {
  var tries = [16, 32, 33, 24, 48, 64, 8], i, n, c, r;
  for (i = 0; i < tries.length; i++) {
    n = tries[i];
    if (w % n || h % n) continue;
    c = w / n; r = h / n;
    if (n >= 16 ? c * r >= 2 : (c >= 2 && r >= 2)) return n;
  }
  return 16;
}
function boxAnd(a, b) {
  var x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  var r = Math.min(a.x + a.w, b.x + b.w), t = Math.min(a.y + a.h, b.y + b.h);
  return { x: x, y: y, w: Math.max(0, r - x), h: Math.max(0, t - y) };
}
// ruling is a step of history (see snapshot). later: the caller commits, so a ruling and
// the growing that goes with it are one step, not two
function setSheet(s, cw, ch, gap, ox, oy, later) {
  s = s || spr(); if (!s) return;
  var whole = function (v, lo) { v = Math.round(parseFloat(v) || 0); return v < lo ? lo : v; };
  var was = sheetOf(s);
  var now = { cw: whole(cw, 1), ch: whole(ch, 1), gap: whole(gap, 0), ox: whole(ox, 0), oy: whole(oy, 0) };
  // the old cell means nothing under new rules, but Grow to fit keeps the rules and
  // only adds cells, so there the cell you were on is still the same tile
  var changed = !sameGrid(was, now);
  if (changed) {
    dropSelection();   // a paste still floating lands as its own step, under the old rule
    noteWhere(s);
    s.gridGen = ++GRID_GEN;
    s.sheetCur = null;
  }
  s.sheet = now;
  touched(s);   // the checks read the grid
  if (changed && !later) commit(s);
  scheduleSave();
}
function clearSheet(s) {
  s = s || spr(); if (!s) return;
  if (!sheetOf(s)) { say('There is no grid on this one', 'bad'); return; }
  dropSelection();
  noteWhere(s);
  s.gridGen = ++GRID_GEN;
  s.sheet = null; s.sheetCur = null;
  clipCell = null;
  touched(s); commit(s); scheduleSave(); redraw();
  say('Grid cleared. This is one plain picture again. Undo rules it again.', 'good');
}
// the cell last worked in. Kept on the sprite so the other panels can read it, and
// clamped back into the grid whenever the rules change under it.
function setCur(s, cx, cy) {
  if (!s) return;
  var cols = sheetCols(s), rows = sheetRows(s);
  if (!cols || !rows) { s.sheetCur = null; return; }
  s.sheetCur = { cx: Math.max(0, Math.min(cols - 1, cx)), cy: Math.max(0, Math.min(rows - 1, cy)) };
}
// the cell a pixel is in, or the nearest one when it lands in a gutter or a margin, so
// an Alt drag that starts a pixel wide of a tile still means that tile
function nearCell(s, px, py) {
  var g = sheetOf(s); if (!g) return null;
  var cols = sheetCols(s), rows = sheetRows(s);
  if (!cols || !rows) return null;
  var cx = Math.floor((px - g.ox) / (g.cw + g.gap)), cy = Math.floor((py - g.oy) / (g.ch + g.gap));
  return { cx: Math.max(0, Math.min(cols - 1, cx)), cy: Math.max(0, Math.min(rows - 1, cy)) };
}
// the box two cells span, corner to corner
function cellSpan(s, x0, y0, x1, y1) {
  var a = nearCell(s, x0, y0), b = nearCell(s, x1, y1);
  if (!a || !b) return null;
  var ra = cellRect(s, Math.min(a.cx, b.cx), Math.min(a.cy, b.cy));
  var rb = cellRect(s, Math.max(a.cx, b.cx), Math.max(a.cy, b.cy));
  if (!ra || !rb) return null;
  return { x: ra.x, y: ra.y, w: rb.x + rb.w - ra.x, h: rb.y + rb.h - ra.y };
}

// the sheet most recently selected, so Add to a sheet offers it before the others
var lastSheet = null;

// ---------- staying in the cell ----------
var clipCell = null;   // the rect a stroke is penned into, set at pointerdown, null when off
function clipCellOn() { return UI.clipCell !== false; }   // on until you turn it off
function toggleClipCell() {
  UI.clipCell = !clipCellOn();
  saveUI(); drawSheetRow();
  say(clipCellOn()
    ? 'Strokes stay in the cell they start in.'
    : 'Strokes run across the whole sheet again.', 'good');
}
// the sheet buttons: the dialog always, the clip toggle only once a grid is ruled
function drawSheetRow() {
  var s = spr(), has = !!sheetOf(s);
  var onMac = /(^| )mac( |$)/.test(document.documentElement.className);   // the Mac app has the dialog in its Image menu
  $('bClipCell').style.display = has ? '' : 'none';
  $('bClipCell').className = clipCellOn() ? 'on' : '';
  $('bClipCell').title = clipCellOn()
    ? 'Every stroke stays inside the cell it starts in. Click to let it run across the sheet.'
    : 'Strokes run across the whole sheet. Click to pen them into one cell.';
  $('sheetRow').style.display = (s && (has || !onMac)) ? 'flex' : 'none';
}

// ---------- what a cell can be told to do ----------
function selectCell(cx, cy) {
  var s = spr(); if (!sheetOf(s)) return;
  var r = cellRect(s, cx, cy);
  if (!r || r.w < 1 || r.h < 1) return;
  dropSelection();
  setTool('select');
  S.sel = { x: r.x, y: r.y, w: r.w, h: r.h };
  setCur(s, cx, cy);
  $('selHint').style.display = 'flex';
  redraw();
}
// the cell goes into the same clipboard a dragged box does, so Cmd+V knows about it too
function copyCell(cx, cy) {
  var s = spr(), f = frm(); if (!sheetOf(s) || !f) return;
  // a cell the grid no longer has (the menu outlived a re-rule) has no pixels to copy
  var r = cellRect(s, cx, cy); if (!r || r.w < 1 || r.h < 1) return;
  var buf = new Uint8ClampedArray(r.w * r.h * 4);
  for (var y = 0; y < r.h; y++) {
    var si = ((r.y + y) * s.w + r.x) * 4;
    buf.set(f.subarray(si, si + r.w * 4), y * r.w * 4);
  }
  CLIP = { w: r.w, h: r.h, buf: buf };
  setCur(s, cx, cy); redraw();
  say('Copied cell ' + cx + ',' + cy + '. Cmd+V floats it, or right click a cell and paste into it.', 'good');
}
// unlike Cmd+V this one lands square in the cell and stops at its edge, rather than
// floating in the middle of the picture waiting to be dragged
function pasteCell(cx, cy) {
  var s = spr(), f = frm(); if (!sheetOf(s) || !f) return;
  if (!CLIP) { say('Nothing copied yet', 'bad'); return; }
  var r = cellRect(s, cx, cy); if (!r) return;
  dropSelection();
  f = frm();
  var w = Math.min(CLIP.w, r.w), h = Math.min(CLIP.h, r.h);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var si = (y * CLIP.w + x) * 4, di = ((r.y + y) * s.w + r.x + x) * 4;
    f[di] = CLIP.buf[si]; f[di + 1] = CLIP.buf[si + 1]; f[di + 2] = CLIP.buf[si + 2]; f[di + 3] = CLIP.buf[si + 3];
  }
  setCur(s, cx, cy);
  commit(); checkAlpha(); redraw();
  say('Pasted into cell ' + cx + ',' + cy + (w !== CLIP.w || h !== CLIP.h ? ', trimmed to the cell' : ''), 'good');
}
function clearCell(cx, cy) {
  var s = spr(), f = frm(); if (!sheetOf(s) || !f) return;
  var r = cellRect(s, cx, cy); if (!r) return;
  dropSelection();
  f = frm();
  for (var y = 0; y < r.h; y++) {
    var si = ((r.y + y) * s.w + r.x) * 4;
    f.fill(0, si, si + r.w * 4);
  }
  setCur(s, cx, cy);
  commit(); checkAlpha(); redraw();
  say('Cell ' + cx + ',' + cy + ' cleared. Undo brings it back.', 'good');
}
// the quickest road to a variant: copy a finished tile into the cell beside it, then
// change a few pixels rather than drawing the whole thing again
function dupCellRight(cx, cy) {
  var s = spr(), f = frm(); if (!sheetOf(s) || !f) return;
  if (cx + 1 >= sheetCols(s)) { say('That is the last column', 'bad'); return; }
  var a = cellRect(s, cx, cy), b = cellRect(s, cx + 1, cy);
  var w = Math.min(a.w, b.w), h = Math.min(a.h, b.h);
  dropSelection();
  f = frm();
  for (var y = 0; y < h; y++) {
    var si = ((a.y + y) * s.w + a.x) * 4;
    f.set(f.subarray(si, si + w * 4), ((b.y + y) * s.w + b.x) * 4);
  }
  setCur(s, cx + 1, cy);
  commit(); checkAlpha(); redraw();
  say('Cell ' + cx + ',' + cy + ' copied into ' + (cx + 1) + ',' + cy, 'good');
}
// [ and ] walk the sheet a cell at a time, wrapping onto the next row at the end
function stepCell(d, andSelect) {
  var s = spr(); if (!sheetOf(s)) return;
  var cols = sheetCols(s), rows = sheetRows(s);
  if (!cols || !rows) return;
  var c = curCell(s);
  var n = c ? c.cy * cols + c.cx + d : (d > 0 ? 0 : cols * rows - 1);
  n = (n % (cols * rows) + cols * rows) % (cols * rows);
  var cx = n % cols, cy = (n - cx) / cols;
  if (andSelect) { selectCell(cx, cy); }
  else { setCur(s, cx, cy); redraw(); }
  say('Cell ' + cx + ',' + cy);
}

