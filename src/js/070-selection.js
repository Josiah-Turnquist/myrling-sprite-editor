// ---------- selection ----------
var lift = null; // { buf, w, h, base, s }: s is the sprite the pixels float over
function ptInSel(x, y) {
  var s = S.sel;
  return s && x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h;
}
function beginLift() {
  var s = spr(), f = frm(), b = S.sel;
  var buf = new Uint8ClampedArray(b.w * b.h * 4);
  var base = f.slice();
  // a box nudged part way off the edge only holds the pixels still on the picture;
  // reading past the edge would pick up the far end of the row above
  for (var y = 0; y < b.h; y++) for (var x = 0; x < b.w; x++) {
    if (!inside(s, b.x + x, b.y + y)) continue;
    var si = ((b.y + y) * s.w + (b.x + x)) * 4, di = (y * b.w + x) * 4;
    buf[di] = f[si]; buf[di + 1] = f[si + 1]; buf[di + 2] = f[si + 2]; buf[di + 3] = f[si + 3];
    base[si] = 0; base[si + 1] = 0; base[si + 2] = 0; base[si + 3] = 0;
  }
  lift = { buf: buf, w: b.w, h: b.h, base: base, s: s };
}
function stampLift(nx, ny) {
  var s = spr();
  var f = s.frames[s.cur], b = lift.buf;
  f.set(lift.base);
  // the box clipped to the picture once rather than tested a pixel at a time, and a pixel
  // moved as one four-byte word: dragging a 700 by 1400 box was 7 ms a pointer move
  var x0 = Math.max(0, -nx), x1 = Math.min(lift.w, s.w - nx), y0 = Math.max(0, -ny), y1 = Math.min(lift.h, s.h - ny);
  var word = !(f.byteOffset & 3) && !(b.byteOffset & 3);
  var f32 = word ? new Uint32Array(f.buffer, f.byteOffset, f.length >> 2) : null;
  var b32 = word ? new Uint32Array(b.buffer, b.byteOffset, b.length >> 2) : null;
  for (var y = y0; y < y1; y++) {
    var srow = y * lift.w, drow = (ny + y) * s.w + nx;
    for (var x = x0; x < x1; x++) {
      var si = srow + x, di = drow + x;
      if (b[si * 4 + 3] === 0) continue;
      if (word) { f32[di] = b32[si]; continue; }
      f[di * 4] = b[si * 4]; f[di * 4 + 1] = b[si * 4 + 1]; f[di * 4 + 2] = b[si * 4 + 2]; f[di * 4 + 3] = b[si * 4 + 3];
    }
  }
  S.sel.x = nx; S.sel.y = ny;
}
// quiet: the caller is about to put the pixels back itself (undo, redo) or commit them
// with its own change (a resize), so the floating pixels are not made a step of their own
function dropSelection(quiet) {
  // committed into the sprite they float over, which is not always the one on screen by
  // now: a close or a reorder can move the list under a paste
  if (quiet) lift = null; else setDown();
  S.sel = null;
}
// pixels on the move become part of the picture where they are; the box stays
function setDown() { if (lift) { var on = lift.s; lift = null; commit(on, true); } }
// pixels from somewhere else, on the move over the frame on screen
function float(s, buf, w, h) { lift = { buf: buf, w: w, h: h, base: frm().slice(), s: s }; }
function clearSelection() {
  var s = spr(), f = frm(), b = S.sel; if (!s || !b) return;
  if (lift) {
    // pixels on the move are what the box holds: putting back what lay under them takes
    // them away, and leaves the picture they were floating over alone. Clearing the box
    // and keeping the lift brought them back on the next nudge.
    f.set(lift.base);
    lift = null;
    // the box stays where the pixels were, but only the part of it still on the picture:
    // one carried off the edge would otherwise be left at rest out of sight, where it
    // holds nothing and a crop to it makes a blank picture
    var on = boxAnd(b, { x: 0, y: 0, w: s.w, h: s.h });
    S.sel = on.w > 0 && on.h > 0 ? on : null;
  } else {
    for (var y = Math.max(0, b.y); y < Math.min(s.h, b.y + b.h); y++) {
      for (var x = Math.max(0, b.x); x < Math.min(s.w, b.x + b.w); x++) {
        var i = (y * s.w + x) * 4;
        f[i] = 0; f[i + 1] = 0; f[i + 2] = 0; f[i + 3] = 0;
      }
    }
  }
  commit(null, true);
}
// Arrows move the pixels inside the box, or the whole picture when there is no box.
// Moving the whole picture must NOT leave a box behind: a box changes where paint lands.
// The move is a step when the key comes up, and it is a step of the sprite that moved:
// with the key still held another sprite can be opened, duplicated or chosen, and the
// commit landed on that one, leaving the move out of the history.
var nudged = null;
function nudge(dx, dy) {
  var s = spr(); if (!s) return;
  if (S.sel) {
    if (!lift) beginLift();
    stampLift(S.sel.x + dx, S.sel.y + dy);
    redraw();
    return;
  }
  var f = s.frames[s.cur], out = new Uint8ClampedArray(f.length);
  for (var y = 0; y < s.h; y++) for (var x = 0; x < s.w; x++) {
    var tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) continue;
    var si = (y * s.w + x) * 4, di = (ty * s.w + tx) * 4;
    out[di] = f[si]; out[di + 1] = f[si + 1]; out[di + 2] = f[si + 2]; out[di + 3] = f[si + 3];
  }
  s.frames[s.cur] = sameFile(out, s.frames[s.cur]);
  if (nudged && nudged !== s) settleNudge();   // a second arrow held over another sprite
  nudged = s;
  redraw();
}
function settleNudge() {
  var s = nudged; nudged = null;
  if (s && S.sprites.indexOf(s) >= 0) commit(s, true);
}

