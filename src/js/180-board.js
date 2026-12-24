// ---------- the board: a little map you lay cells on ----------
// A field of one tile says whether that tile repeats. It says nothing about whether grass
// meets the grass-to-sand edge, or whether the corners turn. The board is a small map you
// paint with cells, drawn at the game's pitch so the laps overlap as they will in play.
var PV_DPR = 1;   // screen pixels to one of the preview's
var BOARD_SIZES = [[6, 4], [10, 6], [16, 9]];
function boardOf(s) {
  if (!sheetOf(s)) return null;
  var b = s.board;
  if (!b || !(b.cols > 0) || !(b.rows > 0)) b = s.board = { cols: 10, rows: 6, cells: [] };
  if (!Array.isArray(b.cells)) b.cells = [];
  b.cells.length = b.cols * b.rows;
  return b;
}
// the board is kept with the sprite but is no part of its picture, so only the preview follows
function boardChanged() { scheduleSave(); drawPreview(); }
function clearBoard() {
  var s = spr(), b = boardOf(s); if (!b) return;
  b.cells = new Array(b.cols * b.rows);
  boardChanged();
}
// scattered with the same hash the game uses, so a filled board looks like a piece of map
function fillBoard() {
  var s = spr(), b = boardOf(s); if (!b) return;
  var f = s.frames[s.cur], cur = curCell(s); if (!cur) return;
  var cols = sheetCols(s), pool = [], cx;
  for (cx = 0; cx < cols; cx++) if (!cellEmpty(s, f, cx, cur.cy)) pool.push({ cx: cx, cy: cur.cy });
  if (!pool.length) { say('Nothing is painted in row ' + cur.cy + ' to fill with', 'bad'); return; }
  for (var i = 0; i < b.cols * b.rows; i++) {
    b.cells[i] = pool[variantAt(i % b.cols, Math.floor(i / b.cols), pool.length)];
  }
  boardChanged();
}
function paintBoard(i, what) {
  var s = spr(), b = boardOf(s); if (!b) return;
  if (i < 0 || i >= b.cols * b.rows) return;
  // a drag crosses the same square many times; only a real change is worth a redraw
  var was = b.cells[i] || null;
  if ((!was && !what) || (was && what && was.cx === what.cx && was.cy === what.cy)) return;
  b.cells[i] = what ? { cx: what.cx, cy: what.cy } : null;
  boardChanged();
}
function cycleBoardSize() {
  var s = spr(), b = boardOf(s); if (!b) return;
  var at = 0;
  for (var i = 0; i < BOARD_SIZES.length; i++) if (BOARD_SIZES[i][0] === b.cols && BOARD_SIZES[i][1] === b.rows) at = i;
  var next = BOARD_SIZES[(at + 1) % BOARD_SIZES.length];
  // the cells keep their place on the map rather than sliding along as the width changes
  var was = b.cells, wc = b.cols;
  b.cols = next[0]; b.rows = next[1];
  b.cells = new Array(b.cols * b.rows);
  for (var y = 0; y < b.rows; y++) for (var x = 0; x < b.cols; x++) {
    if (x < wc) b.cells[y * b.cols + x] = was[y * wc + x] || null;
  }
  boardChanged();
}
// where the board landed last time it was drawn, so a click can be turned back into a square
var BOARD_GEO = null;
function drawBoard(s, W, H) {
  BOARD_GEO = null;
  var g = sheetOf(s), b = boardOf(s);
  if (!g || !b) { $('boardNote').textContent = 'This sprite is not ruled as a sheet.'; return; }
  if (!curCell(s)) { $('boardNote').textContent = 'The sheet has no whole cells to lay down.'; return; }
  var scale = S.scale, f = s.frames[s.cur];
  var pitch = cellPitch(s), lap = g.cw - pitch;
  var stepX = pitch * scale, stepY = Math.max(1, g.ch - lap) * scale;
  var bw = (b.cols - 1) * stepX + g.cw * scale, bh = (b.rows - 1) * stepY + g.ch * scale;
  var x0 = Math.round((W - bw) / 2), y0 = Math.round((H - bh) / 2);
  BOARD_GEO = { x0: x0, y0: y0, stepX: stepX, stepY: stepY, cols: b.cols, rows: b.rows };
  // the empty map under it, so you can see where the next square goes
  pctx.strokeStyle = 'rgba(255,255,255,0.09)';
  pctx.lineWidth = 1 / (PV_DPR || 1);
  for (var gx = 0; gx <= b.cols; gx++) { var lx = x0 + gx * stepX + 0.25; pctx.beginPath(); pctx.moveTo(lx, y0); pctx.lineTo(lx, y0 + b.rows * stepY); pctx.stroke(); }
  for (var gy = 0; gy <= b.rows; gy++) { var ly = y0 + gy * stepY + 0.25; pctx.beginPath(); pctx.moveTo(x0, ly); pctx.lineTo(x0 + b.cols * stepX, ly); pctx.stroke(); }

  var art = [], img = [], seen = {}, idx = new Array(b.cols * b.rows), i, x, y;
  var gcols = sheetCols(s), grows = sheetRows(s);
  for (i = 0; i < b.cols * b.rows; i++) {
    var cell = b.cells[i] || null;
    idx[i] = -1;
    // a square laid from a cell the grid no longer has (the sheet was cut down or ruled
    // afresh) is left out rather than drawn as a blank tile, and comes back if the cell does
    if (!cell || cell.cx >= gcols || cell.cy >= grows) continue;
    var key = cell.cx + ',' + cell.cy;
    if (!(key in seen)) {
      seen[key] = art.length;
      art.push(cellPixels(s, f, cell.cx, cell.cy));
      img.push(blitCopy(art[art.length - 1], g.cw, g.ch));
    }
    idx[i] = seen[key];
  }
  // laid in reading order, so a lap falls over the neighbour above and to the left, the
  // same way the game lays its ground down
  var laid = 0;
  for (y = 0; y < b.rows; y++) for (x = 0; x < b.cols; x++) {
    var v = idx[y * b.cols + x];
    if (v < 0) continue;
    laid++;
    pctx.drawImage(img[v], Math.round(x0 + x * stepX), Math.round(y0 + y * stepY), g.cw * scale, g.ch * scale);
  }
  var joins = 0, bad = 0;
  if (UI.showSeams !== false && art.length) {
    var judge = joinChecker(art, g.cw, g.ch, lap);
    for (y = 0; y < b.rows; y++) for (x = 0; x < b.cols; x++) {
      var a = idx[y * b.cols + x]; if (a < 0) continue;
      var px = Math.round(x0 + x * stepX), py = Math.round(y0 + y * stepY), k;
      var rt = x + 1 < b.cols ? idx[y * b.cols + x + 1] : -1;
      if (rt >= 0) { joins++; k = judge(a, rt, false); if (k) { bad++; seamMark(px + stepX, py, stepY, false, k); } }
      var dn = y + 1 < b.rows ? idx[(y + 1) * b.cols + x] : -1;
      if (dn >= 0) { joins++; k = judge(a, dn, true); if (k) { bad++; seamMark(px, py + stepY, stepX, true, k); } }
    }
  }
  var note = b.cols + ' by ' + b.rows + ', ' + (laid ? laid + (laid === 1 ? ' square' : ' squares') + ' laid' : 'empty') + '. ';
  if (!laid) note = 'Drag on the board to lay cell ' + (curCell(s) ? curCell(s).cx + ',' + curCell(s).cy : '0,0') +
    ' down. Right-click or hold Alt to lift it, Shift-click to pick one up.';
  else if (UI.showSeams === false) note += 'Seams are off.';
  else if (!joins) note += 'Nothing touches yet.';
  else note += bad ? bad + ' of ' + joins + ' joins look rough.' : 'All joins line up.';
  $('boardNote').textContent = note;
}
// how tall the panel has to be for the whole board to show
function boardHeight(s) {
  var g = sheetOf(s), b = boardOf(s);
  if (!g || !b) return 150;
  var lap = g.cw - cellPitch(s);
  var stepY = Math.max(1, g.ch - lap) * S.scale;
  return Math.max(120, Math.min(440, (b.rows - 1) * stepY + g.ch * S.scale + 16));
}
// a click on the panel, turned into a square of the board, or -1 off the edge
function boardIndexAt(mx, my) {
  var geo = BOARD_GEO; if (!geo) return -1;
  var x = Math.floor((mx - geo.x0) / geo.stepX), y = Math.floor((my - geo.y0) / geo.stepY);
  if (x < 0 || y < 0 || x >= geo.cols || y >= geo.rows) return -1;
  return y * geo.cols + x;
}
// ---------- picking which cell you mean ----------
function setSheetCell(cx, cy) {
  var s = spr(); if (!sheetOf(s)) return;
  var cols = sheetCols(s), rows = sheetRows(s);
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
  s.sheetCur = { cx: cx, cy: cy };
  redraw();
}
// the whole sheet, small enough to sit in the panel, with the cell you are on ringed
function drawCellMap(s) {
  var g = sheetOf(s), cv2 = $('cellMap');
  if (!g) return;
  var avail = Math.max(40, ($('tileRow').clientWidth || 280) - 24);
  // whole steps while the sheet fits, and smaller than a pixel a pixel only when a wide
  // sheet would otherwise run out of the panel
  var z = Math.min(avail / s.w, Math.max(1, Math.min(Math.floor(avail / s.w), Math.floor(64 / s.h))));
  var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  // the box is sized border and all, so the picture inside it is exactly s.w * z wide
  cv2.style.width = (s.w * z + 2) + 'px'; cv2.style.height = (s.h * z + 2) + 'px';
  cv2.width = Math.round(s.w * z * dpr); cv2.height = Math.round(s.h * z * dpr);
  var c2 = cv2.getContext('2d');
  c2.setTransform(dpr, 0, 0, dpr, 0, 0);
  c2.imageSmoothingEnabled = false;
  c2.clearRect(0, 0, s.w * z, s.h * z);
  c2.drawImage(blit(s.frames[s.cur], s.w, s.h), 0, 0, s.w * z, s.h * z);
  var cur = curCell(s);
  if (!cur) return;
  var r = cellRect(s, cur.cx, cur.cy);
  c2.strokeStyle = '#c9a24a'; c2.lineWidth = 1;
  c2.strokeRect(r.x * z - 0.5, r.y * z - 0.5, r.w * z + 1, r.h * z + 1);
  $('cellNote').textContent = 'cell ' + cur.cx + ',' + cur.cy;
}
function previewMode() {
  // board only makes sense for a sheet, so a sheet-less sprite falls back to plain tiles
  if (UI.pvMode === 'board') return sheetOf(spr()) ? 'board' : 'tile';
  return UI.pvMode === 'tile' ? 'tile' : 'cast';
}
function setPreviewMode(m) {
  if (m !== 'cast' && groundEditing) editGround(false);   // its tiles would cover the ground being painted
  UI.pvMode = m; saveUI();
  drawPreviewMode();
  drawPreview();
}
function drawPreviewMode() {
  var m = previewMode(), s = spr(), g = sheetOf(s);
  Array.prototype.forEach.call($('pvModes').children, function (b) {
    var id = b.getAttribute('data-mode');
    b.className = id === m ? 'on' : '';
    if (id === 'board') b.style.display = g ? '' : 'none';
  });
  $('castRow').style.display = m === 'cast' ? 'flex' : 'none';
  $('tileRow').style.display = m === 'tile' ? 'flex' : 'none';
  $('boardRow').style.display = m === 'board' ? 'flex' : 'none';
  $('bPlay2').style.display = m === 'cast' ? '' : 'none';
  // terrain does not stand on the strip, so with it open only the others can be outlined
  var mine = !(s && (g || s.family === 'terrain'));
  $('rimRow').style.display = m === 'cast' && (mine || REF_LIST.length) ? 'flex' : 'none';
  $('rimMine').style.display = mine ? 'flex' : 'none';
  $('rimRefs').style.display = REF_LIST.length ? 'flex' : 'none';
  $('bTileOffset').className = UI.tileOffset ? 'on' : '';
  // the sheet-only switches keep out of the way of a plain sprite
  $('bRowVariants').style.display = g ? '' : 'none';
  $('bRowVariants').className = UI.rowVariants === false ? '' : 'on';
  $('bSeams').style.display = g ? '' : 'none';
  $('bSeams').className = UI.showSeams === false ? '' : 'on';
  $('bBoardSeams').className = UI.showSeams === false ? '' : 'on';
  $('cellPick').style.display = g && m === 'tile' ? 'flex' : 'none';
  if (g && m === 'tile') drawCellMap(s);
  if (m === 'board' && g) { var b = boardOf(s); $('boardSize').textContent = b.cols + ' × ' + b.rows; }
  if (s) {
    $('tilePitch').max = g ? g.cw : 1024;
    if (document.activeElement !== $('tilePitch')) $('tilePitch').value = pitchOf(s);
  }
}
var CAST_GEO = [];   // where each reference stands on the preview, for the click that swaps it
function drawPreview() {
  // everything this draws is in the Game tab, which showTab redraws as it comes back, so
  // behind the Checks tab it was a field of tiles painted after every stroke for no one
  if (UI.tab === 'Checks') return;
  var s = spr();
  var W = pv.clientWidth || 296;
  var scale = S.scale;
  // every drawn pixel is one size, the ground's included, as the game draws them. Only a
  // picture too big for the strip is shrunk to fit it, and the note says so
  // terrain is under the creatures, not one of them: it shows in the ground it is laid in
  var stands = !s || !(sheetOf(s) || s.family === 'terrain');
  var rim = rimLook(), edge = (rim.on && stands) || (rim.refs && REF_LIST.length) ? rim.px : 0;
  var side = 2 * Math.max(6, edge), under = Math.max(0, edge - 6);   // room for a thick outline at the sides and over the names
  var mineFit = s && stands ? Math.min(1, (W - side) / (s.w * scale), 280 / (s.h * scale)) : 1;
  var tallest = Math.max(s && stands ? s.h * scale * mineFit : 16 * scale, REF_LIST.reduce(function (a, r) {
    var i = refImg[r.id];
    return Math.max(a, (i && i.naturalHeight || 16) * scale * refSize(r));
  }, 0));
  var mode = previewMode();
  // the board sets its own height, so a whole little map fits rather than being cropped
  var H = mode === 'board' && s ? Math.round(boardHeight(s)) : Math.round(Math.max(120, Math.min(320, tallest + 40))) + under;
  var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  PV_DPR = dpr;
  pv.style.height = H + 'px';
  pv.width = Math.round(W * dpr); pv.height = Math.round(H * dpr);
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pctx.imageSmoothingEnabled = false;

  var g = S.ground, tile = TILE_IN_PIXELS * scale;
  findLive();
  paintGround(g, W, H, tile);

  drawGroundTiles();
  drawPreviewMode();
  if (mode === 'board') {
    if (s) drawBoard(s, W, H);
    else { BOARD_GEO = null; $('boardNote').textContent = 'Open a sheet to lay a board out.'; }
    return;
  }
  if (mode === 'tile') {
    if (s) drawTiled(s, W, H);
    else $('tileNote').textContent = 'Open a sprite to see it tiled.';
    return;
  }

  var base = H - 20 - under;   // the line every creature's feet stand on

  // who is on the strip: your references, with yours in the middle
  var cast = REF_LIST.map(function (r) { var i = refImg[r.id]; return { ref: r, w: Math.round((i && i.naturalWidth || 16) * scale * refSize(r)) }; });
  if (stands) cast.splice(Math.floor(cast.length / 2), 0, { ref: null, w: Math.round((s ? s.w : 16) * scale * mineFit), label: 'yours' });
  var gap = 8;
  var width = function (list) { return list.reduce(function (a, c) { return a + c.w; }, 0) + gap * (list.length - 1); };
  // when there is not room for everyone, the references leave from the ends, never yours
  while (cast.length > 1 && width(cast) > W - side) {   // with terrain open there is no yours, and they leave from the right
    var last = cast.length - 1;
    if (cast[last].ref) cast.splice(last, 1);
    else if (cast[0].ref) cast.splice(0, 1);
    else break;
  }

  var x = Math.round((W - width(cast)) / 2);
  CAST_GEO = [];
  var light = isLight(groundColour(g));
  pctx.font = '9px ui-monospace, Menlo, Consolas, monospace';
  pctx.textAlign = 'center';
  cast.forEach(function (c) {
    var img = null, label = c.label, ch = c.w;
    if (c.ref) {
      img = refImg[c.ref.id]; label = c.ref.label;
      if (img && img.naturalWidth) ch = Math.round(c.w * img.naturalHeight / img.naturalWidth);
    } else if (s) {
      img = blit(s.frames[S.playing ? (S.playFrame % s.frames.length) : s.cur], s.w, s.h);
      ch = Math.round(c.w * s.h / s.w);   // a squashed sprite is refused, but show it squashed
    }
    if (c.ref) CAST_GEO.push({ ref: c.ref, x: x, y: base - ch, w: c.w, h: H - base + ch });
    paintShadow(x + c.w / 2, base, c.w);
    if (img && (c.ref ? img.complete && img.naturalWidth : true)) {
      if (c.ref ? rim.refs : rim.on) if (edge) paintRim(img, x, base - ch, c.w, ch, rim);
      pctx.drawImage(img, x, base - ch, c.w, ch);
    } else if (!c.ref) {
      pctx.strokeStyle = light ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.28)';
      pctx.setLineDash([3, 3]);
      pctx.strokeRect(x + .5, base - c.w + .5, c.w - 1, c.w - 1);
      pctx.setLineDash([]);
    }
    pctx.fillStyle = light ? 'rgba(0,0,0,.62)' : 'rgba(255,255,255,.62)';
    pctx.fillText(label, x + c.w / 2, H - 6);
    x += c.w + gap;
  });
  pctx.textAlign = 'left';

  // only said when it is not the true size
  $('pvNote').textContent = mineFit < 1 ? 'Yours is shrunk to fit this strip.' : '';
  $('pvNote').style.display = mineFit < 1 ? '' : 'none';
}
// the reference list, in edit mode
var refsEditing = false;
$('bEditRefs').onclick = function () { refsEditing = !refsEditing; drawRefs(); };
function refSize(r) { return r.x >= 0.25 && r.x <= 8 ? +r.x : 1; }
function drawRefs() {
  $('refsEdit').style.display = refsEditing ? '' : 'none';
  $('bEditRefs').textContent = refsEditing ? 'Done' : 'Edit references';
  $('bEditRefs').className = 'lnk' + (refsEditing ? ' on' : '');
  if (!refsEditing) return;
  var box = $('refsList'), fk = focusMark(box);
  box.innerHTML = '';
  if (!REF_LIST.length) box.innerHTML = '<div class="hint">No references. Yours stands alone until you add some.</div>';
  REF_LIST.forEach(function (r, i) {
    var row = document.createElement('div');
    row.className = 'lrow';
    var img = new Image(); img.src = r.png; img.style.cssText = 'width:12px;height:12px;image-rendering:pixelated;flex:none';
    var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = r.label;
    var sz = document.createElement('span'); sz.className = 'sz';
    var im = refImg[r.id];
    sz.textContent = im && im.naturalWidth ? im.naturalWidth + '\u00d7' + im.naturalHeight : '';
    var x = document.createElement('span'); x.className = 'x'; x.textContent = '\u00d7'; x.title = 'Remove this reference';
    asButton(x, 'Remove ' + r.label);
    x.onclick = function () { REF_LIST.splice(i, 1); saveRefs(); drawRefs(); drawPreview(); say('Removed ' + r.label + ' from the references', 'good'); };
    // how big it stands: 1 is the same pixel size as yours
    var big = document.createElement('input');
    big.type = 'number'; big.min = 0.25; big.max = 8; big.step = 0.25; big.style.width = '56px';
    big.value = refSize(r);
    big.title = 'How big it stands: 1 is its own pixel size, the same as yours';
    big.setAttribute('aria-label', 'Size of ' + r.label);
    big.oninput = function () {
      var v = parseFloat(this.value);
      if (!(v >= 0.25 && v <= 8)) return;
      r.x = v; saveRefs(); drawPreview();
    };
    row.appendChild(img); row.appendChild(nm); row.appendChild(sz); row.appendChild(big); row.appendChild(x);
    box.appendChild(row);
  });
  focusBack(box, fk);
}
function addRefSprite(name) {
  var k = cleanName(name);
  var s = null;
  S.sprites.forEach(function (sp) { if (sp.key === k) s = sp; });
  if (!s) { say('No open sprite is called ' + (k || 'that') + '. Type the name of one in the list, or pick a PNG.', 'bad'); return; }
  addRefPng(s.key, frameDataURI(s, s.cur));
}
// a new reference, or with `at` one that takes another's place and stands as big as it did
function addRefPng(label, png, at) {
  var i = at ? REF_LIST.indexOf(at) : -1;
  var r = { id: 'u' + Date.now() + Math.random().toString(36).slice(2, 6), label: cleanName(label) || 'ref', x: i >= 0 ? refSize(at) : 1, png: png };
  if (i >= 0) { REF_LIST[i] = r; delete refImg[at.id]; } else REF_LIST.push(r);
  var kept = saveRefs(); loadRefImages(); drawRefs(); drawPreview();
  var what = i >= 0 ? r.label + ' stands in for ' + at.label : r.label + ' stands next to yours';
  if (kept) say(what + ' now', 'good');
  else say(what + ' for now, but the browser has no room to keep it for next time', 'bad');
}
// `pics` are { w, h, px }. Null puts the game's own ground back
function setGround(g, pics, from) {
  if (pics) {
    pics = pics.filter(function (d) { return d.w <= 256 && d.h <= 256; }).slice(0, 16);
    if (!pics.length) { say('A ground tile is at most 256 pixels across', 'bad'); return; }
    var sum = [0, 0, 0], n = 0;
    pics.forEach(function (d) {
      for (var i = 0; i < d.px.length; i += 4) if (d.px[i + 3] > 127) { sum[0] += d.px[i]; sum[1] += d.px[i + 1]; sum[2] += d.px[i + 2]; n++; }
    });
    GROUND_ART[g.id] = {
      tiles: pics.map(function (d) { return { u: tileURI(d.px, d.w, d.h), src: d.src || (d.file ? { file: d.file } : null) }; }),
      colour: n ? rgb2hex(sum.map(function (v) { return Math.round(v / n); })) : g.tiles[0]
    };
  } else delete GROUND_ART[g.id];
  var fits = keepGrounds();
  drawGrounds(); drawFrames(); drawPreview();
  if (!pics) say(g.name + ' is the game\u2019s own again', 'good');
  else say(g.name + ' is ' + from + ' now' + (pics.length > 1 ? ', ' + pics.length + ' variants' : '') +
    (fits ? '' : ', but the browser has no room to keep it for next time'), fits ? 'good' : 'bad');
}
// what an open sprite is as ground: its frames, or on a sheet the row being worked on
function groundFrom(s) {
  var g = sheetOf(s), c = g && curCell(s), f = s.frames[s.cur], id = tileId(s);
  if (!c) return s.frames.map(function (x, i) { return { w: s.w, h: s.h, px: x, src: { id: id, f: i } }; });
  var out = [];
  for (var cx = 0; cx < sheetCols(s); cx++) if (!cellEmpty(s, f, cx, c.cy)) {
    out.push({ w: g.cw, h: g.ch, px: cellPixels(s, f, cx, c.cy), src: { id: id, f: s.cur, cx: cx, cy: c.cy, cw: g.cw, ch: g.ch } });
  }
  return out;
}
// a sprite's own mark, for tiles taken from it: its name can change. The file it came from
// goes with it, so the tiles find it again when that is opened another day
function tileId(s) { return s.tid || (s.tid = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)); }
function keepGrounds() {
  var kept = {};
  Object.keys(GROUND_ART).forEach(function (k) { kept[k] = { tiles: packTiles(GROUND_ART[k].tiles), colour: GROUND_ART[k].colour }; });
  try { window.localStorage.setItem(GROUND_KEY, JSON.stringify(kept)); return true; } catch (e) { return false; }
}
// the kept pictures caught up with the sprites they come from: with every save of the
// work, and before a sprite is closed
function freshenTiles() {
  var fresh = function (list) {
    return list.reduce(function (any, t) {
      var c = liveTile(t), u = c && c.toDataURL('image/png');
      if (!u || u === t.u) return any;
      t.u = u;
      return true;
    }, false);
  };
  findLive();
  var own = Object.keys(GROUND_ART).reduce(function (any, k) { return fresh(GROUND_ART[k].tiles) || any; }, false);
  var map = fresh(MAP.tiles), mine = fresh(MAP.mine);
  if (own) { keepGrounds(); drawGrounds(); }
  if (map || mine) saveMap();
}
// the PNG picker, for whichever of these asked: hands over every picture that could be read
var artFor = null;
function pickArt(then) { artFor = then; $('refFile').click(); }
function artWanted() { var then = artFor; artFor = null; return then; }
// the open sprite first, then the newest; a menu longer than this is a list to hunt through
function menuSprites() { var s = spr(); return (s ? [s] : []).concat(S.sprites.filter(function (x) { return x !== s; }).reverse()).slice(0, 8); }
function groundMenu(e, g) {
  openCtx(e, [{ label: 'Paint with tiles\u2026', act: function () { editGround(true); } }, '-', { label: g.name + ' from PNGs\u2026', act: function () { pickArt(function (all) { setGround(g, all, all[0].label); }); } }]
    .concat(menuSprites().map(function (s) { return { label: g.name + ' from ' + s.key, act: function () { setGround(g, groundFrom(s), s.key); } }; }))
    .concat(['-', { label: 'Back to the game\u2019s ' + g.name.toLowerCase(), disabled: !GROUND_ART[g.id], act: function () { setGround(g, null); } },
      { label: 'Add a sprite to compare\u2026', act: function () { pickArt(function (all) { all.forEach(function (d) { addRefPng(d.label, d.uri); }); }); } }]));
}
function refMenu(e, r) {
  openCtx(e, [{ label: 'Replace ' + r.label + ' with a PNG\u2026', act: function () { pickArt(function (all) { addRefPng(all[0].label, all[0].uri, r); }); } }]
    .concat(menuSprites().map(function (s) { return { label: 'Replace with ' + s.key, act: function () { addRefPng(s.key, frameDataURI(s, s.cur), r); } }; }))
    .concat(['-', { label: 'Change its size\u2026', act: function () { refsEditing = true; drawRefs(); $('refsEdit').scrollIntoView({ block: 'nearest' }); } },
      { label: 'Remove ' + r.label, danger: true, act: function () { var i = REF_LIST.indexOf(r); if (i >= 0) { REF_LIST.splice(i, 1); saveRefs(); drawRefs(); drawPreview(); } } }]));
}
