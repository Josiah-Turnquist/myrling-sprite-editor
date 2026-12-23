// ---------- the whole picture: canvas size, scale, crop, trim, flip, rotate ----------
// each one changes every frame together and lands as a single undo step
function padFrame(f, w, h, nw, nh, ox, oy) {
  var out = blank(nw, nh);
  for (var y = 0; y < h; y++) {
    var ty = y + oy; if (ty < 0 || ty >= nh) continue;
    for (var x = 0; x < w; x++) {
      var tx = x + ox; if (tx < 0 || tx >= nw) continue;
      var si = (y * w + x) * 4, di = (ty * nw + tx) * 4;
      out[di] = f[si]; out[di + 1] = f[si + 1]; out[di + 2] = f[si + 2]; out[di + 3] = f[si + 3];
    }
  }
  return out;
}
function resampleFrame(f, w, h, nw, nh) {
  var out = blank(nw, nh);
  for (var y = 0; y < nh; y++) {
    var sy = Math.min(h - 1, Math.floor(y * h / nh));
    for (var x = 0; x < nw; x++) {
      var sx = Math.min(w - 1, Math.floor(x * w / nw));
      var si = (sy * w + sx) * 4, di = (y * nw + x) * 4;
      out[di] = f[si]; out[di + 1] = f[si + 1]; out[di + 2] = f[si + 2]; out[di + 3] = f[si + 3];
    }
  }
  return out;
}
// A picture made smaller by picking every other pixel loses half its outline and any part a
// pixel wide. So a shrink goes by vote, the way Clean up AI art does it, unless picking loses
// nothing (art that was enlarged comes back exactly) or the vote cannot serve: it makes every
// pixel solid or clear, and it is slow on a very big picture.
function scaleFrame(f, w, h, nw, nh, slow) {
  var out = resampleFrame(f, w, h, nw, nh), i;
  if (slow || nw > w || nh > h || (nw === w && nh === h)) return out;
  for (i = 3; i < f.length; i += 4) if (f[i] !== 0 && f[i] !== 255) return out;
  var back = resampleFrame(out, nw, nh, w, h), same = true;
  for (i = 0; same && i < f.length; i++) if (back[i] !== f[i]) same = false;
  return same ? out : dsShrink({ w: w, h: h, px: f }, nw, nh).px;
}
function slowToShrink(s) { return s.w * s.h * s.frames.length > 1 << 20; }
function clampSide(n) { return Math.max(1, Math.min(MAX_SIDE, Math.round(n))); }
// A sheet's grid is ruled on the pixels, so whatever moves the pixels has to move the grid
// with them, or a trim or a turn leaves every cell straddling two tiles. One axis at a
// time: o is the margin, c the cell, f a scale, d a shift, and flip the old length when
// the axis is mirrored. A margin pushed off the picture comes back inside the first cell,
// and map turns an old cell number into the new number of the same tile.
function carryAxis(o, c, gap, f, d, flip) {
  var nc = Math.max(1, Math.round(c * f)), ng = Math.max(0, Math.round(gap * f)), p = nc + ng;
  var raw = flip ? flip - o - c : Math.round(o * f) + d;
  var no = flip || raw < 0 ? ((raw % p) + p) % p : raw;
  var k0 = (raw - no) / p;
  return { o: no, c: nc, gap: ng, map: function (k) { return flip ? k0 - k : k0 + k; } };
}
// t is { fx, fy, dx, dy } for a scale and a shift, { flipX } or { flipY } for a mirror,
// { turn } for a quarter turn clockwise. It runs before s.w and s.h change. The cell you
// were on and the squares of the board go with their tiles.
function carryGrid(s, t) {
  var g = sheetOf(s); if (!g) return;
  noteWhere(s);               // the step being left keeps the cell you were on
  s.gridGen = ++GRID_GEN;     // and from here the cell numbers mean other tiles
  var ax, ay;
  if (t.turn) {
    // the new x runs up the old y from the bottom, the new y along the old x
    ax = carryAxis(g.oy, g.ch, g.gap, 1, 0, s.h);
    ay = carryAxis(g.ox, g.cw, g.gap, 1, 0, 0);
  } else {
    ax = carryAxis(g.ox, g.cw, g.gap, t.fx || 1, t.dx || 0, t.flipX ? s.w : 0);
    ay = carryAxis(g.oy, g.ch, g.gap, t.fy || 1, t.dy || 0, t.flipY ? s.h : 0);
  }
  s.sheet = { cw: ax.c, ch: ay.c, gap: ax.gap, ox: ax.o, oy: ay.o };
  var move = function (c) {
    if (!c) return null;
    var n = t.turn ? { cx: ax.map(c.cy), cy: ay.map(c.cx) } : { cx: ax.map(c.cx), cy: ay.map(c.cy) };
    return n.cx >= 0 && n.cy >= 0 ? n : null;
  };
  s.sheetCur = move(s.sheetCur);
  if (s.board && Array.isArray(s.board.cells)) s.board.cells = s.board.cells.map(move);
}
function applyFrames(s, nw, nh, fn, carry) {
  dropSelection(true);
  s.frames = s.frames.map(function (f) { return sameFile(fn(f, s.w, s.h), f); });
  if (carry) carryGrid(s, carry);
  s.w = nw; s.h = nh;
  s.cur = Math.min(s.cur, s.frames.length - 1);
  s.bytes = [];
  commit(); checkAlpha();
  fitZoom(); redraw();
}
// grow or shrink by a given amount on each side; a negative number takes pixels away
function resizeByEdges(top, bottom, left, right) {
  var s = spr(); if (!s) return;
  var nw = clampSide(s.w + left + right), nh = clampSide(s.h + top + bottom);
  applyFrames(s, nw, nh, function (f, w, h) { return padFrame(f, w, h, nw, nh, left, top); }, { dx: left, dy: top });
  say('Canvas is ' + nw + ' by ' + nh + ' now', 'good');
}
// grow or shrink to a size; the anchor (0, .5, 1 on each axis) says which part stays put
function resizeCanvas(nw, nh, ax, ay) {
  var s = spr(); if (!s) return;
  nw = clampSide(nw); nh = clampSide(nh);
  var ox = Math.round((nw - s.w) * ax), oy = Math.round((nh - s.h) * ay);
  applyFrames(s, nw, nh, function (f, w, h) { return padFrame(f, w, h, nw, nh, ox, oy); }, { dx: ox, dy: oy });
  say('Canvas is ' + nw + ' by ' + nh + ' now', 'good');
}
function scaleSprite(nw, nh) {
  var s = spr(); if (!s) return;
  nw = clampSide(nw); nh = clampSide(nh);
  var was = s.w + ' by ' + s.h, slow = slowToShrink(s);
  applyFrames(s, nw, nh, function (f, w, h) { return scaleFrame(f, w, h, nw, nh, slow); }, { fx: nw / s.w, fy: nh / s.h });
  say('Scaled from ' + was + ' to ' + nw + ' by ' + nh, 'good');
}
// scale the picture but keep the canvas: the resampled picture is set back into a
// canvas of the old size, anchored, so it is cropped or padded as needed
function scaleImageOnly(factor, ax, ay) {
  var s = spr(); if (!s) return;
  var iw = clampSide(s.w * factor), ih = clampSide(s.h * factor), W = s.w, H = s.h, slow = slowToShrink(s);
  var ox = Math.round((W - iw) * ax), oy = Math.round((H - ih) * ay);
  applyFrames(s, W, H, function (f, w, h) { return padFrame(scaleFrame(f, w, h, iw, ih, slow), iw, ih, W, H, ox, oy); },
    { fx: iw / W, fy: ih / H, dx: ox, dy: oy });
  say('Picture scaled to ' + iw + ' by ' + ih + ' inside the same ' + W + ' by ' + H + ' canvas', 'good');
}
function cropTo(x, y, w, h) {
  var s = spr(); if (!s) return;
  applyFrames(s, w, h, function (f, fw, fh) { return padFrame(f, fw, fh, w, h, -x, -y); }, { dx: -x, dy: -y });
}
function cropToSelection() {
  var s = spr(); if (!s) return;
  if (!S.sel) { say('Drag a box with the Select tool first, then crop to it.', 'bad'); return; }
  var b = S.sel;
  cropTo(b.x, b.y, b.w, b.h);
  say('Cropped to ' + b.w + ' by ' + b.h, 'good');
}
function trimSprite() {
  var s = spr(); if (!s) return;
  var x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
  s.frames.forEach(function (f) {
    for (var y = 0; y < s.h; y++) for (var x = 0; x < s.w; x++) {
      if (f[(y * s.w + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  });
  if (x1 < 0) { say('Nothing painted, nothing to trim to', 'bad'); return; }
  // a sheet trims to whole cells: cutting to the ink would slice through the tiles at the
  // edges and leave a grid with no whole cell in it
  var box = sheetOf(s) ? cellSpan(s, x0, y0, x1, y1) : null;
  if (box) {
    x0 = Math.min(x0, box.x); y0 = Math.min(y0, box.y);
    x1 = Math.max(x1, box.x + box.w - 1); y1 = Math.max(y1, box.y + box.h - 1);
  }
  if (x0 === 0 && y0 === 0 && x1 === s.w - 1 && y1 === s.h - 1) { say('The picture already fills the canvas', 'good'); return; }
  cropTo(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  say(box ? 'Trimmed to the painted cells, ' + (x1 - x0 + 1) + ' by ' + (y1 - y0 + 1) + '.'
    : 'Trimmed to the painted pixels, ' + (x1 - x0 + 1) + ' by ' + (y1 - y0 + 1) + '. The bottom row is the feet now.', 'good');
}
function flipVertical() {
  var s = spr(); if (!s) return;
  applyFrames(s, s.w, s.h, function (f, w, h) {
    var out = new Uint8ClampedArray(f.length);
    for (var y = 0; y < h; y++) out.set(f.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
    return out;
  }, { flipY: true });
  say('Flipped top to bottom. Mind the feet: the game plants the bottom row.', 'good');
}
function rotateSprite() {
  var s = spr(); if (!s) return;
  var nw = s.h, nh = s.w;
  applyFrames(s, nw, nh, function (f, w, h) {
    var out = blank(nw, nh);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var si = (y * w + x) * 4, di = (x * nw + (h - 1 - y)) * 4;
      out[di] = f[si]; out[di + 1] = f[si + 1]; out[di + 2] = f[si + 2]; out[di + 3] = f[si + 3];
    }
    return out;
  }, { turn: true });
  say('Rotated a quarter turn clockwise', 'good');
}

// the canvas size dialog: by edge, to a size, or by a scale factor
var szAnchorX = 0.5, szAnchorY = 1;   // feet on the ground, centred
function sizeOpen() { return $('sizeModal').className === 'show'; }
function szMode() { return document.querySelector('input[name=szMode]:checked').value; }
function drawSzAnchor() {
  var g = $('szAnchor'), fk = focusMark(g);
  g.innerHTML = '';
  [0, 0.5, 1].forEach(function (ay) {
    [0, 0.5, 1].forEach(function (ax) {
      var b = document.createElement('b');
      b.className = (ax === szAnchorX && ay === szAnchorY) ? 'on' : '';
      b.onclick = function () { szAnchorX = ax; szAnchorY = ay; drawSzAnchor(); };
      asButton(b, (ay === 0 ? 'top' : ay === 1 ? 'bottom' : 'middle') + ' ' + (ax === 0 ? 'left' : ax === 1 ? 'right' : 'centre') + ' stays put');
      b.setAttribute('aria-pressed', b.className === 'on' ? 'true' : 'false');
      g.appendChild(b);
    });
  });
  focusBack(g, fk);
  var v = szAnchorY === 1 ? 'Feet stay on the ground' : (szAnchorY === 0 ? 'The top stays put' : 'The middle stays put');
  var h = szAnchorX === 0.5 ? ', centred.' : (szAnchorX === 0 ? ', against the left edge.' : ', against the right edge.');
  $('szAnchorNote').textContent = v + h;
  szPreview();
}
var SZ_QUICK = [['1/4 \u00d7', 0.25, 'A quarter of the size'], ['1/3 \u00d7', 0.3333, 'A third of the size'], ['1/2 \u00d7', 0.5, 'Half the size'],
  ['2\u00d7', 2, 'Twice the size'], ['3\u00d7', 3, 'Three times the size'], ['4\u00d7', 4, 'Four times the size']];
SZ_QUICK.forEach(function (q) {
  var b = document.createElement('button');
  b.type = 'button'; b.textContent = q[0]; b.title = q[2]; b.setAttribute('aria-label', q[2]);
  b.onclick = function () { $('szF').value = q[1]; szPreview(); };
  $('szQuick').appendChild(b);
});
// what the numbers add up to, said before Apply
function szPreview() {
  var s = spr(); if (!s) return;
  var m = szMode(), txt = '';
  var num = function (id) { return parseFloat($(id).value) || 0; };
  if (m === 'edge') {
    var nw = s.w + num('szL') + num('szR'), nh = s.h + num('szT') + num('szB');
    txt = 'Becomes ' + clampSide(nw) + ' by ' + clampSide(nh) + '.';
  } else if (m === 'size') {
    txt = 'Becomes ' + clampSide(num('szW') || s.w) + ' by ' + clampSide(num('szH') || s.h) + '.';
  } else {
    var f = num('szF') || 1, what = $('szWhat').value;
    var iw = clampSide(s.w * f), ih = clampSide(s.h * f);
    txt = what === 'both' ? 'Becomes ' + iw + ' by ' + ih + ', picture and canvas.'
      : what === 'canvas' ? 'Canvas becomes ' + iw + ' by ' + ih + '; the picture stays ' + s.w + ' by ' + s.h + '.'
      : 'Picture becomes ' + iw + ' by ' + ih + ' inside the same ' + s.w + ' by ' + s.h + ' canvas' + (iw > s.w || ih > s.h ? ', so some of it is cropped away.' : '.');
  }
  $('szBecomes').textContent = txt;
  SZ_QUICK.forEach(function (q, i) {
    var on = num('szF') === q[1], b = $('szQuick').children[i];
    b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('szEdge').style.display = m === 'edge' ? '' : 'none';
  $('szSizeRow').style.display = m === 'size' ? '' : 'none';
  $('szScaleRow').style.display = m === 'scale' ? '' : 'none';
  $('szAnchorRow').style.display = (m === 'edge' || (m === 'scale' && $('szWhat').value === 'both')) ? 'none' : '';
}
function openSizeModal() {
  var s = spr(); if (!s) { say('Nothing open', 'bad'); return; }
  ['szT', 'szB', 'szL', 'szR'].forEach(function (id) { $(id).value = 0; });
  $('szW').value = s.w; $('szH').value = s.h;
  $('szSquare').checked = s.w === s.h;
  $('szNow').textContent = s.w + ' \u00d7 ' + s.h + (s.frames.length > 1 ? ' \u00b7 ' + s.frames.length + ' frames, all changed together' : '');
  drawSzAnchor();
  $('sizeModal').className = 'show';
  $('szT').focus(); $('szT').select();
}
function closeSizeModal() { $('sizeModal').className = ''; }
function applySize() {
  var s = spr(); if (!s) return;
  var num = function (id) { return parseFloat($(id).value) || 0; };
  var m = szMode();
  if (m === 'edge') {
    var T = Math.round(num('szT')), B = Math.round(num('szB')), L = Math.round(num('szL')), R = Math.round(num('szR'));
    if (!T && !B && !L && !R) { say('Nothing to add or take away', 'bad'); return; }
    if (s.w + L + R < 1 || s.h + T + B < 1) { say('That takes away more than there is', 'bad'); return; }
    closeSizeModal();
    resizeByEdges(T, B, L, R);
    return;
  }
  if (m === 'size') {
    var nw = parseInt($('szW').value, 10), nh = parseInt($('szH').value, 10);
    if (!(nw >= 1) || !(nh >= 1)) { say('Give it a width and a height, whole pixels', 'bad'); return; }
    if (nw > MAX_SIDE || nh > MAX_SIDE) { say('This editor goes up to ' + MAX_SIDE + ' a side', 'bad'); return; }
    closeSizeModal();
    if (nw === s.w && nh === s.h) { say('Same size as before, nothing changed'); return; }
    resizeCanvas(nw, nh, szAnchorX, szAnchorY);
    return;
  }
  var f = num('szF');
  if (!(f > 0)) { say('The factor has to be more than nothing', 'bad'); return; }
  if (s.w * f > MAX_SIDE || s.h * f > MAX_SIDE) { say('That would pass ' + MAX_SIDE + ' a side', 'bad'); return; }
  var what = $('szWhat').value;
  closeSizeModal();
  if (what === 'both') scaleSprite(s.w * f, s.h * f);
  else if (what === 'canvas') resizeCanvas(s.w * f, s.h * f, szAnchorX, szAnchorY);
  else scaleImageOnly(f, szAnchorX, szAnchorY);
}

