// ---------- tilesheets ----------
// A sheet is one image holding many tiles in a grid: s.sheet says how it is ruled.
//   cw, ch   a cell's size in pixels (the game's terrain is 16 by 16)
//   gap      empty pixels between cells, 0 when they touch
//   ox, oy   the margin before the first cell
// s.sheetCur is the cell the user last worked in, {cx, cy}, or null. The game never sees
// a sheet: it reads one file per tile, so a sheet is split into sprites before it ships.
function sheetOf(s) { return s && s.sheet && s.sheet.cw > 0 && s.sheet.ch > 0 ? s.sheet : null; }
function sheetCols(s) { var g = sheetOf(s); return g ? Math.max(0, Math.floor((s.w - g.ox + g.gap) / (g.cw + g.gap))) : 0; }
function sheetRows(s) { var g = sheetOf(s); return g ? Math.max(0, Math.floor((s.h - g.oy + g.gap) / (g.ch + g.gap))) : 0; }
// where a cell sits on the image, clipped to the image's edge
function cellRect(s, cx, cy) {
  var g = sheetOf(s); if (!g) return null;
  var x = g.ox + cx * (g.cw + g.gap), y = g.oy + cy * (g.ch + g.gap);
  return { x: x, y: y, w: Math.min(g.cw, s.w - x), h: Math.min(g.ch, s.h - y) };
}
// the cell under a pixel, or null in a gutter or margin
function cellAt(s, px, py) {
  var g = sheetOf(s); if (!g) return null;
  var u = px - g.ox, v = py - g.oy;
  if (u < 0 || v < 0) return null;
  var cx = Math.floor(u / (g.cw + g.gap)), cy = Math.floor(v / (g.ch + g.gap));
  if (u - cx * (g.cw + g.gap) >= g.cw || v - cy * (g.ch + g.gap) >= g.ch) return null;
  if (cx >= sheetCols(s) || cy >= sheetRows(s)) return null;
  return { cx: cx, cy: cy };
}
// one cell's pixels as their own RGBA block, cw by ch
function cellPixels(s, f, cx, cy) {
  var r = cellRect(s, cx, cy), g = sheetOf(s);
  var out = blank(g.cw, g.ch);
  for (var y = 0; y < r.h; y++) out.set(f.subarray(((r.y + y) * s.w + r.x) * 4, ((r.y + y) * s.w + r.x + r.w) * 4), y * g.cw * 4);
  return out;
}
function cellEmpty(s, f, cx, cy) {
  var r = cellRect(s, cx, cy); if (!r) return true;
  for (var y = 0; y < r.h; y++) for (var x = 0; x < r.w; x++) if (f[((r.y + y) * s.w + r.x + x) * 4 + 3]) return false;
  return true;
}
// A sheet's grid is ruled on its pixels, so a step of history holds the grid as well: a
// turn or a trim moves the grid with the picture, and undoing it has to move it back.
// Ruling the grid by hand is a step of its own, the same as a stroke. That is the only
// way it can stay put: were the grid kept outside the history, undoing a stroke made
// after a re-rule would bring back whatever grid the step before it held. As a step,
// undoing the stroke leaves the new grid alone, and only undoing the ruling itself (the
// status line says so) takes the grid back.
// The cell you are on and the squares of the board are where you are, not what you
// made, so they are not steps: they are held beside each step only to come back when
// an undo crosses a turn, a flip, a trim or a re-rule and the old numbers mean another
// tile. gridGen marks each such change, so an undo can tell whether it crossed one.
var GRID_GEN = 0;
function newRuling(s) { s.gridGen = ++GRID_GEN; }
function copyGrid(g) { return g ? { cw: g.cw, ch: g.ch, gap: g.gap, ox: g.ox, oy: g.oy } : null; }
function sameGrid(a, b) {
  if (!a || !b) return !a && !b;
  return a.cw === b.cw && a.ch === b.ch && a.gap === b.gap && a.ox === b.ox && a.oy === b.oy;
}
function copyCells(cells) { return (cells || []).map(function (c) { return c ? { cx: c.cx, cy: c.cy } : null; }); }
// the same pixels, compared four bytes at a time: a byte at a time was 27 ms for eight
// 1000 by 2000 frames, and a stroke's commit asks it of every frame
function samePixels(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  if (!(a.byteOffset & 3) && !(b.byteOffset & 3) && !(a.length & 3)) {
    var x = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2), y = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  for (var j = 0; j < a.length; j++) if (a[j] !== b[j]) return false;
  return true;
}
// ---------- frames as undo keeps them ----------
// A step holds each frame cut into squares of 64, and a square that is the same as in the
// step before is that step's own square, not another copy. One pixel on a 2048 sheet used to
// cost 16 MB a step, which left room for a single undo; it costs 16 KB. A square with nothing
// in it is null. Sharing is safe because nothing ever writes into a step: pack() and unpack()
// both copy. A frame with no square changed is the step before's packed frame itself, so
// "is it the same object" is all commit has to ask.
const TILE = 64;
function eachTile(w, h, fn) {
  let k = 0;
  for (let y = 0; y < h; y += TILE) for (let x = 0; x < w; x += TILE) fn(k++, x, y, Math.min(TILE, w - x), Math.min(TILE, h - y));
}
function words(f) { return f.byteOffset & 3 ? new Uint32Array(f.slice().buffer) : new Uint32Array(f.buffer, f.byteOffset, f.length >> 2); }
function sameSquare(px, w, x, y, tw, th, tile) {
  for (let r = 0, k = 0; r < th; r++) {
    for (let at = (y + r) * w + x, end = at + tw; at < end; at++, k++) if (px[at] !== (tile ? tile[k] : 0)) return false;
  }
  return true;
}
// { w, h, tiles, own }, own being the bytes that were not already in `was`
function pack(f, w, h, was) {
  const px = words(f), like = was && was.w === w && was.h === h ? was : null, tiles = [];
  let own = 0, changed = !like;
  eachTile(w, h, (k, x, y, tw, th) => {
    if (like && sameSquare(px, w, x, y, tw, th, like.tiles[k])) { tiles.push(like.tiles[k]); return; }
    changed = true;
    if (sameSquare(px, w, x, y, tw, th, null)) { tiles.push(null); return; }
    const tile = new Uint32Array(tw * th);
    for (let r = 0; r < th; r++) tile.set(px.subarray((y + r) * w + x, (y + r) * w + x + tw), r * tw);
    own += tile.byteLength;
    tiles.push(tile);
  });
  return changed ? { w, h, tiles, own } : like;
}
function unpack(p) {
  const px = new Uint32Array(p.w * p.h);
  eachTile(p.w, p.h, (k, x, y, tw, th) => {
    const tile = p.tiles[k];
    if (tile) for (let r = 0; r < th; r++) px.set(tile.subarray(r * tw, (r + 1) * tw), (y + r) * p.w + x);
  });
  return new Uint8ClampedArray(px.buffer);
}
function samePacked(f, w, h, p) {
  if (!p || p.w !== w || p.h !== h || f.length !== w * h * 4) return false;
  const px = words(f);
  let same = true;
  eachTile(w, h, (k, x, y, tw, th) => { if (same) same = sameSquare(px, w, x, y, tw, th, p.tiles[k]); });
  return same;
}
// `own` is what a step added to the one before it, which is what the undo budget counts.
var HIST_CLOCK = 0;
// The file a frame came from, for a sprite made out of differently named files (a folder
// holding up-0, side-0 and side-walk-0 to 3 opened as one animation). It rides on the
// frame itself, so it goes where the frame goes when frames are moved or deleted, and a
// duplicate, being a new frame, has none. Anything that swaps a frame's pixels for a new
// array hands the name across.
function sameFile(to, from) { if (from && from.file) to.file = from.file; return to; }
function snapshot(s, prev) {
  var own = 0;
  var frames = s.frames.map(function (f, i) {
    var was = prev && prev.frames[i], p = pack(f, s.w, s.h, was);
    if (p !== was) own += p.own;
    return p;
  });
  return {
    w: s.w, h: s.h, cur: s.cur, frames: frames, own: own, t: ++HIST_CLOCK,
    files: s.frames.map(function (f) { return f.file || ''; }),
    sheet: copyGrid(sheetOf(s)), gen: s.gridGen || 0,
    sheetCur: s.sheetCur ? { cx: s.sheetCur.cx, cy: s.sheetCur.cy } : null,
    board: s.board && s.board.cols > 0 ? { cols: s.board.cols, rows: s.board.rows, cells: copyCells(s.board.cells) } : null
  };
}
// the step on screen learns where you are now, so an undo that crosses back over a
// turn and a redo that crosses forward again land on the cell you left
function noteWhere(s) {
  var h = s && s.hist[s.hi];
  if (!h || h.gen !== (s.gridGen || 0)) return;
  h.sheetCur = s.sheetCur ? { cx: s.sheetCur.cx, cy: s.sheetCur.cy } : null;
  h.board = s.board && s.board.cols > 0 ? { cols: s.board.cols, rows: s.board.rows, cells: copyCells(s.board.cells) } : null;
}
// a sprite that arrives ruled (opened, brought back, made as a sheet) starts its history
// ruled: the grid it came with is where undo stops, not a step undo takes away
function freshHistory(s) { s.hist = [snapshot(s)]; s.hi = 0; }
function sameAsHead(s) {
  var a = s.hist[s.hi];
  if (!a || a.w !== s.w || a.h !== s.h || a.frames.length !== s.frames.length) return false;
  if (!sameGrid(a.sheet, sheetOf(s))) return false;
  for (var i = 0; i < s.frames.length; i++) if (!samePacked(s.frames[i], s.w, s.h, a.frames[i])) return false;
  return true;
}
