// =====================================================================================
// The game size view. A sprite at 16 pixels tells you nothing on its own, so this draws
// it the size a player actually sees, on the game's own ground, next to three creatures
// already in the game.
//
// The one number behind all of it: every drawn pixel is the same size on screen, whoever
// it belongs to, and a map tile is 16 of them (the game's "one pixel size", v3.817).
// =====================================================================================
var TILE_IN_PIXELS = 16;   // a map tile is 16 drawn pixels, the same size as everyone else's

function groundTile(g, tx, ty) {
  var h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
  return g.tiles[h % g.tiles.length];
}
function paintGround(g, W, H, tile) {
  paintBaseGround(g, W, H, tile);
  for (var ty = 0; ty * tile < H; ty++) for (var tx = 0; tx * tile < W; tx++) {
    var n = MAP.at[tx + ',' + ty], im = tilePic(MAP.tiles[n === undefined ? MAP.fill : n]);
    if (im) drawSquare(im, tx, ty, tile);
    if (groundEditing) { pctx.strokeStyle = 'rgba(255,255,255,.22)'; pctx.lineWidth = 1; pctx.strokeRect(tx * tile + .5, ty * tile + .5, tile, tile); }
  }
}
function paintBaseGround(g, W, H, tile) {
  var light = isLight(groundColour(g)), art = groundImages(g);
  if (art) {
    for (var ay = 0; ay * tile < H; ay++) for (var ax = 0; ax * tile < W; ax++) {
      // a picture two squares wide is one variant over both of them
      var k = Math.max(1, Math.floor((art[0].naturalWidth || art[0].width) / TILE_IN_PIXELS));
      drawSquare(art[groundPick(Math.floor(ax / k), Math.floor(ay / k), art.length, groundArt(g).base)], ax, ay, tile);
    }
    return;
  }
  for (var ty = 0; ty * tile < H + tile; ty++) {
    for (var tx = 0; tx * tile < W + tile; tx++) {
      pctx.fillStyle = groundTile(g, tx, ty);
      pctx.fillRect(Math.floor(tx * tile), Math.floor(ty * tile), Math.ceil(tile) + 1, Math.ceil(tile) + 1);
      // the game speckles its ground; the same hash keeps it from shimmering
      var h = ((tx * 668265263) ^ (ty * 2246822519)) >>> 0;
      var step = Math.max(3, Math.round(tile / 5));
      for (var i = 0; i < 5; i++) {
        var hx = (h >> (i * 3)) % 5, hy = (h >> (i * 3 + 7)) % 5;
        pctx.fillStyle = i % 2 ? g.dark : g.light;
        pctx.globalAlpha = 0.5;
        pctx.fillRect(Math.floor(tx * tile + hx * step), Math.floor(ty * tile + hy * step), 2, 2);
      }
      pctx.globalAlpha = 1;
    }
  }
  // one faint seam so a map tile is visible
  pctx.strokeStyle = light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.07)';
  pctx.lineWidth = 1;
  for (var x = 0; x < W + tile; x += tile) { pctx.beginPath(); pctx.moveTo(Math.floor(x) + .5, 0); pctx.lineTo(Math.floor(x) + .5, H); pctx.stroke(); }
  for (var y = 0; y < H + tile; y += tile) { pctx.beginPath(); pctx.moveTo(0, Math.floor(y) + .5); pctx.lineTo(W, Math.floor(y) + .5); pctx.stroke(); }
}
// the game lays two black ellipses under an ordinary creature; this is both of them
function paintShadow(cx, base, w) {
  var u = S.scale / 2;  // screen pixels to one world unit
  pctx.fillStyle = 'rgba(0,0,0,0.30)';
  pctx.beginPath(); pctx.ellipse(cx, base + u, w / 2, 3 * u, 0, 0, 6.2832); pctx.fill();
  pctx.fillStyle = 'rgba(0,0,0,0.34)';
  pctx.beginPath(); pctx.ellipse(cx, base + u, Math.max(1, w / 2 - 2 * u), 3.4 * u, 0, 0, 6.2832); pctx.fill();
}
// An outline around your sprite, in the preview only. Grown the way the game grows its
// rims: the sprite's silhouette laid down at every offset in a square, so corners are
// filled, at a thickness in screen pixels whatever the window's scale. #101018 is its ink.
// The others on the strip can have the same one, switched on apart from yours
function rimLook() {
  var k = UI.rim && typeof UI.rim === 'object' ? UI.rim : {};
  return { on: k.on === true, refs: k.refs === true, c: isHex(k.c) ? k.c : '#101018', px: k.px >= 1 && k.px <= 8 ? Math.round(k.px) : 1 };
}
function keepRim(part, v) { var k = rimLook(); k[part] = v; UI.rim = k; saveUI(); drawRim(); drawPreview(); }
function drawRim() {
  var k = rimLook();
  $('rimOn').checked = k.on; $('rimOthers').checked = k.refs;
  $('rimSet').style.display = k.on || k.refs ? '' : 'none';
  $('rimInk').value = k.c; $('rimPx').value = k.px;
  $('rimPxN').textContent = k.px + ' px';
}
var rimCv = [];
function paintRim(img, x, y, w, h, k) {
  var dpr = PV_DPR, e = Math.round(k.px * dpr), i, c;
  // whole device pixels, so the silhouette lands exactly where the sprite will
  var ox = Math.floor(x * dpr) - e, oy = Math.floor(y * dpr) - e;
  var cw = Math.ceil(w * dpr) + 2 * e + 1, ch = Math.ceil(h * dpr) + 2 * e + 1;
  for (i = 0; i < 3; i++) {
    c = rimCv[i] || (rimCv[i] = document.createElement('canvas'));
    c.width = cw; c.height = ch;   // setting it clears it
  }
  var a = rimCv[0].getContext('2d'), b = rimCv[1].getContext('2d'), d = rimCv[2].getContext('2d');
  a.imageSmoothingEnabled = false;
  a.setTransform(dpr, 0, 0, dpr, -ox, -oy);
  a.drawImage(img, x, y, w, h);
  a.setTransform(1, 0, 0, 1, 0, 0);
  a.globalCompositeOperation = 'source-in';
  a.fillStyle = k.c; a.fillRect(0, 0, cw, ch);
  // across, then down: the same square as every offset in it, for far fewer copies
  for (i = -e; i <= e; i++) b.drawImage(rimCv[0], i, 0);
  for (i = -e; i <= e; i++) d.drawImage(rimCv[1], 0, i);
  pctx.save();
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.drawImage(rimCv[2], ox, oy);
  pctx.restore();
}
// ---------- the preview, tiled ----------
// The game lays ground at a pitch of 32 units and stretches every tile's picture over 33,
// so the last unit laps onto the next tile. Only art drawn a pixel a unit, 33 wide (or
// 66 at two), laps whole pixels: it repeats every 32 of them. Art at any other size, the
// 16 px terrain above all, laps a fraction of a pixel, so it repeats at its own width.
// Repeating at the wrong one would look seamless here and show a seam in the game, so
// the pitch is a number you can see.
function lapPitch(w) { return w > 0 && w % 33 === 0 ? w / 33 * 32 : w; }
function tilePitch(s) {
  if (!s) return 1;
  if (s.tilePitch) return Math.max(1, Math.min(s.w, s.tilePitch));
  return s.family === 'terrain' ? lapPitch(s.w) : s.w;
}
// the cell being worked: the one last clicked, clamped to the grid, or the first one
// before anything has been clicked, so a sheet always has a current cell
function curCell(s) {
  var cols = sheetCols(s), rows = sheetRows(s);
  if (!cols || !rows) return null;
  var c = s.sheetCur, cx = c ? c.cx : 0, cy = c ? c.cy : 0;
  return { cx: Math.max(0, Math.min(cols - 1, cx | 0)), cy: Math.max(0, Math.min(rows - 1, cy | 0)) };
}
// On a sheet the tile is one cell, not the whole picture, so the pitch is the cell's, by
// the same rule: 16 px cells repeat at 16, and a sheet of 33 px terrain laps like the
// tiles it will be split into.
function cellPitch(s) {
  var g = sheetOf(s); if (!g) return tilePitch(s);
  return Math.max(1, Math.min(g.cw, s.cellPitch || (s.family === 'terrain' ? lapPitch(g.cw) : g.cw)));
}
// the pitch that actually governs the preview, cell or whole picture
function pitchOf(s) { return sheetOf(s) ? cellPitch(s) : tilePitch(s); }
// the game picks a tile's frame from its world hash, so variants scatter rather than
// blink together; the same hash here shows how they sit side by side
function variantAt(tx, ty, n) {
  if (n < 2) return 0;
  var h = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
  return h % n;
}
// a row of a sheet is one terrain type and its columns are that type's variants, so the
// painted cells of the current row are exactly what the game would scatter for it
function variantCells(s, f, cur) {
  if (UI.rowVariants === false) return [cur];
  var cols = sheetCols(s), out = [], cx;
  for (cx = 0; cx < cols; cx++) if (!cellEmpty(s, f, cx, cur.cy)) out.push({ cx: cx, cy: cur.cy });
  return out.length ? out : [cur];
}
// How badly two tiles disagree where they touch. With a lap one tile's edge is drawn over
// the other's, so the two have to be identical or paint is quietly lost. With no lap there
// is nothing overlaid, so the only question is whether the two edges read as one picture:
// a join where most pairs jump a long way in colour is a join the eye catches.
var ROUGH_DIST = 96, ROUGH_SHARE = 0.35;
function pxFar(a, ia, b, ib) {
  var aa = a[ia + 3], ba = b[ib + 3];
  var d = Math.abs(aa - ba);
  // two clear pixels agree whatever colour is left lying underneath them
  if (aa && ba) d = Math.max(d, Math.abs(a[ia] - b[ib]), Math.abs(a[ia + 1] - b[ib + 1]), Math.abs(a[ia + 2] - b[ib + 2]));
  return d > ROUGH_DIST;
}
// '' when the join is fine, 'lap' when overlapped pixels differ, 'rough' when the edges
// simply do not line up. down means b sits below a rather than to its right.
function roughJoin(a, b, w, h, lap, down) {
  var n = 0, bad = 0, i, k, ia, ib;
  if (lap > 0) {
    for (i = 0; i < (down ? w : h); i++) for (k = 0; k < lap; k++) {
      ia = down ? ((h - lap + k) * w + i) * 4 : (i * w + w - lap + k) * 4;
      ib = down ? (k * w + i) * 4 : (i * w + k) * 4;
      n++;
      if (a[ia] !== b[ib] || a[ia + 1] !== b[ib + 1] || a[ia + 2] !== b[ib + 2] || a[ia + 3] !== b[ib + 3]) bad++;
    }
    return bad ? 'lap' : '';
  }
  for (i = 0; i < (down ? w : h); i++) {
    ia = down ? ((h - 1) * w + i) * 4 : (i * w + w - 1) * 4;
    ib = down ? i * 4 : (i * w) * 4;
    n++;
    if (pxFar(a, ia, b, ib)) bad++;
  }
  return n && bad > n * ROUGH_SHARE ? 'rough' : '';
}
// a hair laid along a bad join: one screen pixel whatever the display, red where the
// edges do not line up and amber where a lap covers paint that differs
var PV_DPR = 1;
function seamMark(x, y, len, down, kind) {
  // drawn from the join rather than centred on it, so the mark lands on one whole screen
  // pixel instead of being smeared half over two and half lost
  var t = 1 / (PV_DPR || 1);
  pctx.fillStyle = kind === 'lap' ? '#ffb000' : '#ff5f5f';
  if (down) pctx.fillRect(x, y, len, t);
  else pctx.fillRect(x, y, t, len);
}
// the same pair of tiles turns up over and over in a field, so the verdict is remembered
function joinChecker(art, w, h, lap) {
  var memo = {};
  return function (i, j, down) {
    var k = i + '|' + j + '|' + (down ? 1 : 0);
    if (!(k in memo)) memo[k] = roughJoin(art[i], art[j], w, h, lap, down);
    return memo[k];
  };
}
function drawTiled(s, W, H) {
  var g = sheetOf(s), scale = S.scale, f = s.frames[s.cur];
  var cur = g ? curCell(s) : null;
  if (g && !cur) { $('tileNote').textContent = 'The sheet has no cells to show.'; return; }
  var aw = g ? g.cw : s.w, ah = g ? g.ch : s.h;
  var pitch = pitchOf(s), lap = aw - pitch;
  var stepX = pitch * scale, stepY = Math.max(1, ah - lap) * scale;
  if (stepX < 1 || stepY < 1) return;
  // on a sheet the tile is the current cell, and the row beside it supplies the variants
  var cells = g ? variantCells(s, f, cur) : null;
  var art = [], img = [], i;
  if (g) for (i = 0; i < cells.length; i++) art.push(cellPixels(s, f, cells[i].cx, cells[i].cy));
  else for (i = 0; i < s.frames.length; i++) art.push(s.frames[i]);
  for (i = 0; i < art.length; i++) img.push(blitCopy(art[i], aw, ah));
  var offX = UI.tileOffset ? Math.round(stepX / 2) : 0, offY = UI.tileOffset ? Math.round(stepY / 2) : 0;
  var cols = Math.ceil(W / stepX) + 2, rows = Math.ceil(H / stepY) + 2;
  var grid = [], tx, ty, r, c;
  for (ty = -1; ty < rows; ty++) {
    var line = [];
    for (tx = -1; tx < cols; tx++) {
      var v = variantAt(tx, ty, img.length);
      line.push(v);
      pctx.drawImage(img[v], Math.round(tx * stepX - offX), Math.round(ty * stepY - offY), aw * scale, ah * scale);
    }
    grid.push(line);
  }
  // the joins, marked: a sheet is worth checking pair by pair, a lone picture is not
  var seams = !!g && UI.showSeams !== false, joins = 0, bad = 0;
  if (seams) {
    var judge = joinChecker(art, aw, ah, lap);
    for (r = 0; r < grid.length; r++) for (c = 0; c < grid[r].length; c++) {
      var x0 = Math.round((c - 1) * stepX - offX), y0 = Math.round((r - 1) * stepY - offY);
      var k;
      if (c + 1 < grid[r].length) {
        joins++; k = judge(grid[r][c], grid[r][c + 1], false);
        if (k) { bad++; seamMark(x0 + stepX, y0, stepY, false, k); }
      }
      if (r + 1 < grid.length) {
        joins++; k = judge(grid[r][c], grid[r + 1][c], true);
        if (k) { bad++; seamMark(x0, y0 + stepY, stepX, true, k); }
      }
    }
  }
  var note;
  if (g) {
    note = 'Cell ' + cur.cx + ',' + cur.cy + ', a tile every ' + pitch + ' px' +
      (lap ? ', lapping ' + lap + ' px over the next' : '') + '. ' +
      (img.length > 1 ? img.length + ' variants from row ' + cur.cy + ', scattered the way the game scatters them. ' : 'This cell on its own. ');
    if (seams && joins) note += bad ? bad + ' of ' + joins + ' joins look rough.' : 'All joins line up.';
    else if (!seams) note += 'Seams are off.';
  } else {
    // the seam the pitch implies: with a one pixel lap, the last column is drawn over the
    // next tile's first, so the two have to agree or a painted pixel is quietly lost
    note = 'A tile every ' + pitch + ' px' + (lap ? ', lapping ' + lap + ' px over the next' : '') +
      (img.length > 1 ? '. ' + img.length + ' variants, scattered the way the game scatters them' : '') + '.';
    if (lap > 0) {
      var seam = tileSeam(f, s.w, s.h, lap);
      note += seam ? ' The edges do not meet: ' + seam + '.' : ' The edges meet.';
    }
  }
  $('tileNote').textContent = note;
}
// how many pixels differ where the lap puts one edge on top of the other
function tileSeam(f, w, h, lap) {
  var cols = 0, rows = 0, i, j;
  for (var y = 0; y < h; y++) for (i = 0; i < lap; i++) {
    var a = ((y * w) + (w - lap + i)) * 4, b = ((y * w) + i) * 4;
    if (f[a] !== f[b] || f[a + 1] !== f[b + 1] || f[a + 2] !== f[b + 2] || f[a + 3] !== f[b + 3]) { cols++; break; }
  }
  for (var x = 0; x < w; x++) for (j = 0; j < lap; j++) {
    var c = (((h - lap + j) * w) + x) * 4, d = ((j * w) + x) * 4;
    if (f[c] !== f[d] || f[c + 1] !== f[d + 1] || f[c + 2] !== f[d + 2] || f[c + 3] !== f[d + 3]) { rows++; break; }
  }
  if (!cols && !rows) return '';
  var parts = [];
  if (cols) parts.push(cols + (cols === 1 ? ' row' : ' rows') + ' along the left and right');
  if (rows) parts.push(rows + (rows === 1 ? ' column' : ' columns') + ' along the top and bottom');
  return parts.join(', ');
}
// blit() hands back one shared canvas, so a grid of tiles needs its own copies
function blitCopy(f, w, h) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(blit(f, w, h), 0, 0);
  return c;
}
