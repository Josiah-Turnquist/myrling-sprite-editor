// ---------- the grid dialog ----------
function sheetModalOpen() { return $('sheetModal').className === 'show'; }
function openSheetModal() {
  var s = spr(); if (!s) { say('Nothing open', 'bad'); return; }
  var g = sheetOf(s), n = guessCell(s.w, s.h);
  $('shCW').value = g ? g.cw : n;
  $('shCH').value = g ? g.ch : n;
  $('shGap').value = g ? g.gap : 0;
  $('shOX').value = g ? g.ox : 0;
  $('shOY').value = g ? g.oy : 0;
  $('shNow').textContent = s.w + ' \u00d7 ' + s.h + (g ? '' : ' \u00b7 likely cell ' + n + ' px');
  $('shCols').value = Math.max(1, sheetCols(s) || Math.floor(s.w / n) || 1);
  $('shRows').value = Math.max(1, sheetRows(s) || Math.floor(s.h / n) || 1);
  drawSheetReadout();
  $('sheetModal').className = 'show';
  $('shCW').focus(); $('shCW').select();
}
function closeSheetModal() { $('sheetModal').className = ''; }
function sheetFields() {
  var n = function (id, lo) { var v = Math.round(parseFloat($(id).value) || 0); return v < lo ? lo : v; };
  return { cw: n('shCW', 1), ch: n('shCH', 1), gap: n('shGap', 0), ox: n('shOX', 0), oy: n('shOY', 0) };
}
// the live line under the fields: what those numbers rule the picture into, and what
// is left over at the far edges, which is the number people get wrong
function drawSheetReadout() {
  var s = spr(); if (!s) return;
  var v = sheetFields(), probe = { w: s.w, h: s.h, sheet: v };
  var cols = sheetCols(probe), rows = sheetRows(probe);
  if (!cols || !rows) {
    $('shReadout').textContent = 'No whole cell fits in ' + s.w + ' by ' + s.h + ' at those numbers.';
  } else {
    var overW = s.w - (v.ox + cols * (v.cw + v.gap) - v.gap);
    var overH = s.h - (v.oy + rows * (v.ch + v.gap) - v.gap);
    $('shReadout').textContent = cols + (cols === 1 ? ' column' : ' columns') + ' × ' +
      rows + (rows === 1 ? ' row' : ' rows') + ', ' +
      (overW || overH ? overW + ' px unused at the right, ' + overH + ' px at the bottom' : 'nothing left over');
  }
  var wantC = Math.max(1, Math.round(parseFloat($('shCols').value) || 1));
  var wantR = Math.max(1, Math.round(parseFloat($('shRows').value) || 1));
  var nw = v.ox + wantC * (v.cw + v.gap) - v.gap, nh = v.oy + wantR * (v.ch + v.gap) - v.gap;
  var same = nw === s.w && nh === s.h;
  $('bSheetGrow').disabled = same;
  $('shGrowNote').textContent = same ? ''
    : 'Grow makes the canvas ' + nw + ' by ' + nh +
      (nw >= s.w && nh >= s.h ? ', clear pixels added at the right and the bottom.' : ', and cuts away what falls outside. One undo takes it back.');
}
function applySheet() {
  var s = spr(); if (!s) return;
  var v = sheetFields(), probe = { w: s.w, h: s.h, sheet: v };
  var cols = sheetCols(probe), rows = sheetRows(probe);
  if (!cols || !rows) { say('No whole cell fits at those numbers', 'bad'); return; }
  closeSheetModal();
  setSheet(s, v.cw, v.ch, v.gap, v.ox, v.oy);
  redraw();
  say('Ruled as ' + cols + ' × ' + rows + ' cells of ' + v.cw + ' by ' + v.ch + ' px', 'good');
}
// grow to fit: the canvas becomes exactly as big as the asked-for grid, padded at the
// right and the bottom so nothing already drawn moves out from under its cell
function growSheet() {
  var s = spr(); if (!s) return;
  var v = sheetFields();
  var cols = Math.max(1, Math.round(parseFloat($('shCols').value) || 1));
  var rows = Math.max(1, Math.round(parseFloat($('shRows').value) || 1));
  var nw = v.ox + cols * (v.cw + v.gap) - v.gap, nh = v.oy + rows * (v.ch + v.gap) - v.gap;
  if (nw > MAX_SIDE || nh > MAX_SIDE) { say('That would pass ' + MAX_SIDE + ' a side', 'bad'); return; }
  var ow = s.w, oh = s.h;
  closeSheetModal();
  setSheet(s, v.cw, v.ch, v.gap, v.ox, v.oy, true);   // the resize below commits both at once
  if (nw === ow && nh === oh) { commit(s); redraw(); say('Already ' + cols + ' × ' + rows + ' cells', 'good'); return; }
  resizeCanvas(nw, nh, 0, 0);
  say('Ruled ' + cols + ' × ' + rows + ' cells of ' + v.cw + ' by ' + v.ch + ' on a ' + nw + ' by ' + nh + ' canvas' +
    (nw < ow || nh < oh ? '. Some of the picture was cut away; undo takes it back.' : ''), 'good');
}

// ---------- a sheet on the way in ----------
// a terrain PNG, or one whose size reads as a grid of 16s, is ruled on open. It is only
// a reading of the file, not a change to it, and the dialog undoes it in one click.
function autoRule(s) {
  if (!s || sheetOf(s)) return null;
  // frames are a tile's variants, so a file that arrives as several frames (the game's own
  // four 32 px mountains) is one tile, and a split would only ever cut up the first
  if (s.frames.length > 1) return null;
  var terrain = s.family === 'terrain';
  if (!terrain && (s.w <= 64 || s.h <= 64)) return null;   // a small PNG is one sprite, not a sheet
  var n = guessCell(s.w, s.h);
  // 8 is only ever a guess for the dialog: a 16 by 16 tile opened is one tile, not four
  if (n < 16 || s.w % n || s.h % n) return null;
  var cols = s.w / n, rows = s.h / n;
  if (cols * rows < 2) return null;                        // one cell is not a sheet
  // off terrain the bar is higher: a clean multiple of 16, at least two cells each way,
  // which is the same as saying no cell is bigger than half the picture
  if (!terrain && (n % 16 || cols < 2 || rows < 2)) return null;
  s.sheet = { cw: n, ch: n, gap: 0, ox: 0, oy: 0 };
  s.sheetCur = null;
  if (s.hist.length <= 1) freshHistory(s); else commit(s);   // arrives ruled, see freshHistory
  return { cols: cols, rows: rows, n: n };
}

// ---------- splitting a sheet back into sprites ----------
// the game never sees a sheet: it reads `<key>-<n>.png`, one file a tile, where the
// frames of a tile are its variants. So a sheet is cut up before it ships.
function splitSheet(s, how) {
  s = (s && s.frames) ? s : spr();
  if (!s) { say('Nothing open', 'bad'); return; }
  var g = sheetOf(s);
  if (!g) { say('There is no grid on this one. Rule one under Tilesheet grid first.', 'bad'); return; }
  var cols = sheetCols(s), rows = sheetRows(s);
  if (!cols || !rows) { say('The grid holds no whole cells', 'bad'); return; }
  var f = s.frames[s.cur];
  var taken = {}; S.sprites.forEach(function (x) { taken[x.key] = 1; });
  var base = cleanName(s.key) || 'sheet';
  var uniq = function (want) {
    var k = cleanName(want) || 'tile', out = k, n = 2;
    while (taken[out]) out = cleanName(k + '-' + n++);
    taken[out] = 1;
    return out;
  };
  // the tiles go in the sheet's own folder, so they take its family with its folder
  var made = [], cx, cy, fam = s.family || 'terrain';
  if (how === 'cells') {
    var seq = 0;
    for (cy = 0; cy < rows; cy++) for (cx = 0; cx < cols; cx++) {
      if (cellEmpty(s, f, cx, cy)) continue;
      made.push(makeSprite(uniq(base + '-c' + seq++), g.cw, g.ch, [cellPixels(s, f, cx, cy)], fam));
    }
  } else {
    for (cy = 0; cy < rows; cy++) {
      var fr = [];
      for (cx = 0; cx < cols; cx++) if (!cellEmpty(s, f, cx, cy)) fr.push(cellPixels(s, f, cx, cy));
      if (!fr.length) continue;
      made.push(makeSprite(uniq(base + '-r' + cy), g.cw, g.ch, fr, fam));
    }
  }
  if (!made.length) { say('Every cell is empty, so there was nothing to cut out', 'bad'); return; }
  var frames = 0;
  made.forEach(function (c) {
    frames += c.frames.length;
    c.dest = s.dest || null;   // the tiles belong where the sheet belongs
    if (!c.dest) defaultDest(c);
    if (s.cellPitch) c.tilePitch = cellPitch(s);   // a pitch you set on the sheet goes with its tiles
  });
  var at = S.sprites.indexOf(s);
  var where = at < 0 ? S.sprites.length : at + 1;
  Array.prototype.splice.apply(S.sprites, [where, 0].concat(made));
  selectSprite(where);
  scheduleSave();
  say('Split ' + s.key + ' into ' + made.length + (made.length === 1 ? ' sprite' : ' sprites') +
    ', ' + frames + (frames === 1 ? ' frame' : ' frames') + ' in all. Rename them before you save; the game reads the name.', 'good');
}
function openSplitModal() {
  var s = spr();
  if (!sheetOf(s)) { say('There is no grid on this one. Rule one under Tilesheet grid first.', 'bad'); return; }
  var cols = sheetCols(s), rows = sheetRows(s), f = s.frames[s.cur];
  var full = 0, fullRows = 0, cx, cy;
  for (cy = 0; cy < rows; cy++) {
    var any = false;
    for (cx = 0; cx < cols; cx++) if (!cellEmpty(s, f, cx, cy)) { full++; any = true; }
    if (any) fullRows++;
  }
  $('spNow').textContent = s.key + ' is ruled ' + cols + ' × ' + rows + ', and ' + full +
    (full === 1 ? ' cell has' : ' cells have') + ' something in ' + (full === 1 ? 'it' : 'them') + '.';
  $('spNote').textContent = 'One per row makes ' + fullRows + (fullRows === 1 ? ' sprite' : ' sprites') +
    '; one per cell makes ' + full + '.' +
    (s.frames.length > 1 ? ' Only frame ' + s.cur + ', the one on the canvas, is cut up; the other ' +
      (s.frames.length - 1) + (s.frames.length === 2 ? ' is' : ' are') + ' left out.' : '');
  $('splitModal').className = 'show';
  $('bSplitGo').focus();
}
function closeSplitModal() { $('splitModal').className = ''; }
function splitModalOpen() { return $('splitModal').className === 'show'; }

// ---------- a sheet from nothing ----------
// an empty picture already ruled, for when the sheet comes before the tiles. Square
// cells only: the grid dialog is there for anything odder.
function newSheet(cw, cols, rows, key) {
  cw = Math.max(1, Math.round(parseFloat(cw) || 16));
  cols = Math.max(1, Math.round(parseFloat(cols) || 1));
  rows = Math.max(1, Math.round(parseFloat(rows) || 1));
  var w = cw * cols, h = cw * rows;
  if (w > MAX_SIDE || h > MAX_SIDE) {
    say('That sheet would be ' + w + ' by ' + h + ', past the ' + MAX_SIDE + ' this editor holds', 'bad');
    return null;
  }
  var s = makeSprite(freeKey(key, 'sheet'), w, h, [blank(w, h)], 'terrain');
  s.sheet = { cw: cw, ch: cw, gap: 0, ox: 0, oy: 0 };
  freshHistory(s);
  defaultDest(s);
  S.sprites.push(s);
  selectSprite(S.sprites.length - 1);
  scheduleSave();
  say('New tilesheet ' + s.key + ', ' + cols + ' \u00d7 ' + rows + ' cells of ' + cw + ' px: ' + w + ' by ' + h +
    (s.dest ? '. Save puts it in ' + s.dest.label : ''), 'good');
  return s;
}
// a key nobody else is using, the way duplicating a sprite finds one
function freeKey(want, fallback) {
  var taken = {}; S.sprites.forEach(function (x) { taken[x.key] = 1; });
  var base = cleanName(want) || fallback, key = base, n = 2;
  while (taken[key]) key = cleanName(base + '-' + n++);
  return key;
}
function newSheetModalOpen() { return $('newSheetModal').className === 'show'; }
function openNewSheetModal() {
  closeAddMenu();
  $('nsCell').value = 16;
  $('nsCols').value = 8;
  $('nsRows').value = 8;
  $('nsName').value = 'sheet';
  drawNewSheetNote();
  $('newSheetModal').className = 'show';
  $('nsCell').focus(); $('nsCell').select();
}
function closeNewSheetModal() { $('newSheetModal').className = ''; }
function newSheetFields() {
  var n = function (id, lo, hi) { var v = Math.round(parseFloat($(id).value) || 0); return Math.max(lo, Math.min(hi, v)); };
  return { cw: n('nsCell', 1, 1024), cols: n('nsCols', 1, 512), rows: n('nsRows', 1, 512) };
}
function drawNewSheetNote() {
  var v = newSheetFields(), w = v.cw * v.cols, h = v.cw * v.rows;
  $('nsNote').textContent = w > MAX_SIDE || h > MAX_SIDE
    ? 'That would be ' + w + ' by ' + h + ', past the ' + MAX_SIDE + ' this editor holds.'
    : w + ' by ' + h + ', ' + (v.cols * v.rows) + (v.cols * v.rows === 1 ? ' cell' : ' cells') + ' of ' + v.cw + ' px.';
}

// ---------- and the other way ----------
// tiles already drawn as sprites, laid into one picture: a row a sprite, a column a
// frame, so the variants of a terrain read across and the types read down. target is
// a sheet to add below what is already in it, or null for a sheet of their own.
function addToSheet(sprites, target) {
  sprites = (sprites || []).filter(function (x) { return x && x.frames && !sheetOf(x); });
  if (!sprites.length) { say('Pick at least one sprite to add', 'bad'); return; }
  var w = sprites[0].w, h = sprites[0].h;
  var odd = null;
  sprites.forEach(function (x) { if (!odd && (x.w !== w || x.h !== h)) odd = x; });
  if (odd) {
    say('Every tile in a sheet is one size. ' + odd.key + ' is ' + odd.w + ' by ' + odd.h + ', not ' + w + ' by ' + h + '.', 'bad');
    return;
  }
  var g = target ? sheetOf(target) : null;
  if (target && (!g || g.cw !== w || g.ch !== h)) {
    say(target.key + ' is not ruled in ' + w + ' by ' + h + ' cells, so these do not fit it', 'bad');
    return;
  }
  if (!g) g = { cw: w, ch: h, gap: 0, ox: 0, oy: 0 };
  var cols = 0;
  sprites.forEach(function (x) { cols = Math.max(cols, x.frames.length); });
  var row0 = target ? sheetNextRow(target) : 0;
  var wantC = Math.max(cols, target ? sheetCols(target) : 0);
  var nw = g.ox + wantC * (g.cw + g.gap) - g.gap;
  var nh = g.oy + (row0 + sprites.length) * (g.ch + g.gap) - g.gap;
  if (target) { nw = Math.max(nw, target.w); nh = Math.max(nh, target.h); }
  if (nw > MAX_SIDE || nh > MAX_SIDE) {
    say('That sheet would be ' + nw + ' by ' + nh + ', past the ' + MAX_SIDE + ' this editor holds', 'bad');
    return;
  }
  var t = target, grew = false;
  if (!t) {
    t = makeSprite(freeKey('sheet', 'sheet'), nw, nh, [blank(nw, nh)], sprites[0].family || 'terrain');
    t.sheet = { cw: g.cw, ch: g.ch, gap: 0, ox: 0, oy: 0 };
    if (sprites[0].tilePitch) t.cellPitch = tilePitch(sprites[0]);   // the tiles' own pitch comes with them
  } else {
    var at = S.sprites.indexOf(t);
    if (at < 0) { say('That sheet is not open any more', 'bad'); return; }
    if (S.si !== at) selectSprite(at);
    // a paste still floating over this sheet is set down first, as its own step: left
    // floating, its saved picture from before would be stamped back over the new tiles
    // on the next nudge
    if (lift && lift.s === t) dropSelection();
    // the canvas grows down and to the right, so nothing already in it moves cell. It is
    // padded here rather than through resizeCanvas so the growing and the tiles landing
    // are one undo step, not two
    if (nw !== t.w || nh !== t.h) {
      dropSelection(true);
      t.frames = t.frames.map(function (fr) { return sameFile(padFrame(fr, t.w, t.h, nw, nh, 0, 0), fr); });
      t.w = nw; t.h = nh;
      grew = true;
    }
  }
  var f = t.frames[t.cur];
  sprites.forEach(function (x, k) {
    x.frames.forEach(function (fr, cx) {
      var r = cellRect(t, cx, row0 + k);
      if (!r || r.w <= 0 || r.h <= 0) return;
      for (var y = 0; y < r.h; y++) {
        f.set(fr.subarray(y * x.w * 4, (y * x.w + r.w) * 4), ((r.y + y) * t.w + r.x) * 4);
      }
    });
  });
  t.bytes = [];
  touched(t);
  if (!target) {
    t.hist = [snapshot(t)]; t.hi = 0;   // a fresh sheet has nothing behind it to undo to
    defaultDest(t);
    S.sprites.push(t);
    selectSprite(S.sprites.length - 1);
    scheduleSave();
  } else {
    commit();
    if (grew) fitZoom();
  }
  checkAlpha(); redraw();
  // counted from 0, the way the cells, the preview and the split names count them
  var rowTxt = sprites.length === 1 ? 'row ' + row0
    : 'rows ' + row0 + '\u2013' + (row0 + sprites.length - 1);
  say('Added ' + sprites.length + (sprites.length === 1 ? ' sprite' : ' sprites') + ' to ' + t.key +
    ' as ' + rowTxt + ', ' + w + ' by ' + h + ' a cell' +
    (target ? '' : '. Split it again when you are done') + '.', 'good');
}
// the row the next sprite lands on: below everything already drawn in the sheet
function sheetNextRow(s) {
  var rows = sheetRows(s), cols = sheetCols(s), f = s.frames[s.cur], cx, cy;
  for (cy = rows - 1; cy >= 0; cy--) {
    for (cx = 0; cx < cols; cx++) if (!cellEmpty(s, f, cx, cy)) return cy + 1;
  }
  return 0;
}

// ---------- the add dialog ----------
// the sprites to lay in, and the sheet to lay them in. A sheet holds one size of tile,
// so ticking the first sprite settles the size and the rest of the list follows from it.
var asCands = [], asPick = {};
function addSheetModalOpen() { return $('addSheetModal').className === 'show'; }
function openAddToSheetModal(from) {
  var list = S.sprites.filter(function (x) { return !sheetOf(x); });
  if (!list.length) { say('There is no plain sprite open to add to a sheet', 'bad'); return; }
  var s = (from && from.frames) ? from : spr();
  if (!s || sheetOf(s)) s = list[0];
  asCands = list;
  asPick = {};
  asPick[list.indexOf(s)] = true;   // only the one you asked from, to start
  drawAddSheetList();
  drawAddSheetInto(true);
  drawAddSheetNote();
  $('addSheetModal').className = 'show';
  $('bAddSheetGo').focus();
}
function closeAddToSheetModal() { $('addSheetModal').className = ''; asCands = []; asPick = {}; }   // nor are the sprites it listed
function asChosen() { return asCands.filter(function (x, i) { return !!asPick[i]; }); }
// the size the sheet is being built at: the first sprite ticked. Nothing ticked, no size,
// and every sprite in the list is fair game again.
function asSize() {
  for (var i = 0; i < asCands.length; i++) if (asPick[i]) return { w: asCands[i].w, h: asCands[i].h };
  return null;
}
function drawAddSheetList() {
  var box = $('asList'), size = asSize(), fk = focusMark(box);
  box.innerHTML = '';
  asCands.forEach(function (x, i) {
    var fits = !size || (x.w === size.w && x.h === size.h);
    var row = document.createElement('label');
    row.className = 'asrow' + (fits ? '' : ' off');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!asPick[i];
    cb.disabled = !fits;
    cb.onchange = function () {
      if (this.checked) asPick[i] = true; else delete asPick[i];
      drawAddSheetList(); drawAddSheetInto(false); drawAddSheetNote();
    };
    var t = document.createElement('div');
    t.className = 't';
    t.innerHTML = '<b></b><span></span>';
    t.querySelector('b').textContent = x.key;
    t.querySelector('span').textContent = x.w + '\u00d7' + x.h + ' \u00b7 ' +
      x.frames.length + (x.frames.length === 1 ? ' frame' : ' frames') + (fits ? '' : ' \u00b7 different size');
    row.appendChild(cb);
    row.appendChild(thumb(x.frames[0], x.w, x.h, 20));
    row.appendChild(t);
    box.appendChild(row);
  });
  focusBack(box, fk);
}
// the sheets these tiles would fit: the cell has to be their size exactly
function drawAddSheetInto(reset) {
  var sel = $('asInto'), size = asSize(), want = reset ? null : sel.value, keep = null;
  sel.innerHTML = '';
  var none = document.createElement('option');
  none.value = ''; none.textContent = 'New sheet';
  sel.appendChild(none);
  S.sprites.forEach(function (x, i) {
    var g = sheetOf(x);
    if (!g || (size && (g.cw !== size.w || g.ch !== size.h))) return;
    var o = document.createElement('option');
    o.value = String(i);
    o.textContent = x.key + ' (' + sheetCols(x) + ' \u00d7 ' + sheetRows(x) + ' cells of ' + g.cw + ' px)';
    sel.appendChild(o);
    if (want === o.value) keep = o.value;
    if (want === null && keep === null && x === lastSheet) keep = o.value;
  });
  sel.value = keep === null ? '' : keep;
}
function asTarget() {
  var v = $('asInto').value;
  return v === '' ? null : (S.sprites[parseInt(v, 10)] || null);
}
function drawAddSheetNote() {
  var picked = asChosen(), t = asTarget();
  if (!picked.length) {
    $('asNote').textContent = 'Tick the sprites to lay in. The first one ticked settles the cell size.';
    return;
  }
  var w = picked[0].w, h = picked[0].h, cols = 0;
  picked.forEach(function (x) { cols = Math.max(cols, x.frames.length); });
  var txt = picked.length + (picked.length === 1 ? ' sprite \u2192 1 row' : ' sprites \u2192 ' + picked.length + ' rows') +
    ', one column a frame; the widest has ' + cols + (cols === 1 ? ' frame' : ' frames') + '.';
  if (!t) {
    txt += ' A new sheet, ' + (cols * w) + ' by ' + (picked.length * h) + ', ' + w + ' by ' + h + ' a cell.';
  } else {
    var g = sheetOf(t), row0 = sheetNextRow(t);
    var wantC = Math.max(cols, sheetCols(t));
    var nw = Math.max(t.w, g.ox + wantC * (g.cw + g.gap) - g.gap);
    var nh = Math.max(t.h, g.oy + (row0 + picked.length) * (g.ch + g.gap) - g.gap);
    txt += ' They go into ' + t.key + ' as ' +
      (picked.length === 1 ? 'row ' + row0 : 'rows ' + row0 + '\u2013' + (row0 + picked.length - 1)) +
      (nw !== t.w || nh !== t.h ? ', growing it to ' + nw + ' by ' + nh + '.' : '.');
  }
  $('asNote').textContent = txt;
}

// where the rules go down one axis: a line at each cell's near edge, and at its far
// edge too. With no gutter the far edge of one cell is the near edge of the next, so
// each boundary is listed once; with a gutter the pair brackets it.
function sheetLines(start, cell, gap, n) {
  var out = [], i;
  for (i = 0; i < n; i++) {
    out.push(start + i * (cell + gap));
    if (gap || i === n - 1) out.push(start + i * (cell + gap) + cell);
  }
  return out;
}
// the theme's selection colour, read once: the canvas cannot take a CSS variable
var selRGB = null;
function selColour() {
  if (selRGB === null) {
    selRGB = String(getComputedStyle(document.documentElement).getPropertyValue('--sel') || '').trim() || '#3c4d68';
  }
  return selRGB;
}

