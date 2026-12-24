// =====================================================================================
// The checks. `bad` is what pack-art.mjs REFUSES, `warn` is what it warns about, `ok` is
// the rest. The wording of a refusal names the same thing the packer would name.
// =====================================================================================
// Every check is a rule with a name, and a rule can be switched off or retired in the
// Checks tab; a rule you write yourself is listed as a reminder until it is wired to a
// check. The three marked `gated` are also under the master switch, because they are
// the ones that change how paint lands and what leaves in a file.
var RULE_DEFS = [
  { id: 'name', name: 'A name and folder that can be filenames' },
  { id: 'square', name: 'Square frames, or the size the game wants', gated: true },
  { id: 'hard', name: 'Every pixel solid or clear', gated: true },
  { id: 'colours', name: 'No more colours than the game allows', gated: true },
  { id: 'outline', name: 'No drawn black outline where the game draws one' },
  { id: 'empty', name: 'No empty frames' },
  { id: 'same', name: 'All frames the same size' },
  { id: 'feet', name: 'Something on the bottom row (feet)' },
  { id: 'clear', name: 'Some clear background' },
  { id: 'frames', name: 'At least two frames' },
  { id: 'palette', name: 'Later frames stick to frame 0\u2019s colours' },
  { id: 'bytes', name: 'Opened files under 64 KB' },
  { id: 'panes', name: 'A town building has a window pane to light' },
  { id: 'rim', name: 'A clipped piece keeps off its own edge' },
  { id: 'tile', name: 'Tile edges meet where they lap', off: true },
  { id: 'edges', name: 'Sheet edges line up' }
];
// The limits themselves are in PACKER (145-packer-rules.js), copied from the game's own
// packer by `make rules`, which also holds these checks against every sprite the game has.
function inList(list, v) { return list.indexOf(v) >= 0; }
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; }
function colourLimit(family) { return Math.max(PACKER.colours, own(PACKER.coloursIn, family) || 0); }
// Where frames are variants the packer does not ask for two or hold later frames to frame
// 0's colours, and a boss's wind-up pose is a still
function framesAreSteps(s) {
  return !inList(PACKER.variants, s.family) && !new RegExp('._pose_(' + PACKER.poses.join('|') + ')$').test(cleanName(s.key));
}
// a family with footprints is a closed list, each name exactly its size; <name>_snow is
// the same piece under snow
function footprintOf(s) {
  var t = own(PACKER.footprints, s.family), key = cleanName(s.key), snow = PACKER.snow;
  if (!t) return null;
  var f = own(t, key) || (key.slice(-snow.length) === snow ? own(t, key.slice(0, -snow.length)) : null);
  return f ? { tw: f[0], th: f[1], w: f[0] * PACKER.tile, h: f[1] * PACKER.tile } : null;
}
// one file holding sixteen ground tiles, which the packer slices itself
function isGroundSheet(s) {
  var key = cleanName(s.key), end = PACKER.terrain.sheet;
  return s.family === PACKER.terrain.family && key.length > end.length && key.slice(-end.length) === end;
}
// the ground and its blend masks come in one size only; 0 where any square will do
function sideWanted(s) {
  if (s.family === PACKER.blend.family) return PACKER.blend.side;
  if (s.family !== PACKER.terrain.family) return 0;
  return isGroundSheet(s) ? PACKER.terrain.sheetSide
    : inList(PACKER.terrain.peaks, cleanName(s.key)) ? PACKER.terrain.peakSide : PACKER.terrain.side;
}
// where the art sits in its tile's square there are no feet to hover
function sitsInTile(s) {
  return inList(PACKER.tileAnchored, s.family) ||
    (s.family === PACKER.terrain.family && inList(PACKER.terrain.clear, cleanName(s.key).replace(/_snow_tilesheet$/, '_tilesheet')));
}
// the town is blitted under a clip the size of its picture, and on decor only the pieces
// wider than one tile are; ink on the picture's edge loses its grown rim there
function clippedRim(s) {
  if (!inList(PACKER.clippedRim, s.family)) return false;
  var f = footprintOf(s);
  return s.family !== 'decor' || (!!f && f.tw * f.th > 1);
}
// the silhouette's edge and how much of it is near-black, the packer's boundaryInk: an
// opaque pixel with a clear or off-picture neighbour is on the edge, and it is ink when no
// channel is above PACKER.inkMax. Past PACKER.inkShare of it, an outline is drawn in.
function boundaryInk(s, f) {
  var w = s.w, h = s.h, edge = 0, ink = 0, first = null, x, y;
  var solid = function (px, py) { return px >= 0 && py >= 0 && px < w && py < h && f[(py * w + px) * 4 + 3] >= 128; };
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var i = (y * w + x) * 4;
    if (f[i + 3] < 128) continue;
    if (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) continue;
    edge++;
    if (f[i] <= PACKER.inkMax && f[i + 1] <= PACKER.inkMax && f[i + 2] <= PACKER.inkMax) { ink++; if (!first) first = { x: x, y: y }; }
  }
  return { edge: edge, ink: ink, first: first };
}
// how many colours each tile of a ground tilesheet uses, in reading order
function busiestTiles(s) {
  var n = PACKER.terrain.side, across = Math.ceil(s.w / n), seen = [], f = s.frames[0], u = new Uint32Array(f.buffer, f.byteOffset, f.length >> 2);
  for (var i = 0; i < u.length; i++) {
    if (f[i * 4 + 3] < 255) continue;
    var k = Math.floor(Math.floor(i / s.w) / n) * across + Math.floor((i % s.w) / n);
    (seen[k] || (seen[k] = new Set())).add(u[i]);
  }
  return Array.from(seen, function (x) { return x ? x.size : 0; });
}
function ruleOn(id) { return !(UI.ruleOff && UI.ruleOff[id]) && !(UI.ruleGone && UI.ruleGone[id]); }
function customRules() { return Array.isArray(UI.customRules) ? UI.customRules : []; }
function rulesChanged() {
  saveUI();
  S.sprites.forEach(touched);
  var s = spr(); if (s) s.softDismissed = false;
  checkAlpha(); redraw();
}
// which cells have paint spilling into the gutter or margin beside them. Bands are worked
// out once per column and row, so this is one pass over the image rather than a lookup a
// pixel; a cell is named by whichever band the stray pixel is nearest to.
function strayCells(s, f) {
  var g = sheetOf(s); if (!g) return [];
  var cols = sheetCols(s), rows = sheetRows(s), pitchX = g.cw + g.gap, pitchY = g.ch + g.gap;
  var colOf = [], rowOf = [], nearX = [], nearY = [], x, y;
  for (x = 0; x < s.w; x++) {
    var u = x - g.ox, c = u >= 0 ? Math.floor(u / pitchX) : -1;
    nearX[x] = Math.max(0, Math.min(cols - 1, c));
    colOf[x] = (u >= 0 && c < cols && u - c * pitchX < g.cw) ? c : -1;
  }
  for (y = 0; y < s.h; y++) {
    var v = y - g.oy, r = v >= 0 ? Math.floor(v / pitchY) : -1;
    nearY[y] = Math.max(0, Math.min(rows - 1, r));
    rowOf[y] = (v >= 0 && r < rows && v - r * pitchY < g.ch) ? r : -1;
  }
  var seen = {}, out = [];
  for (y = 0; y < s.h; y++) {
    if (rowOf[y] >= 0) {
      // inside a band of rows: only the gutter columns can hold stray ink
      for (x = 0; x < s.w; x++) {
        if (colOf[x] >= 0 || !f[(y * s.w + x) * 4 + 3]) continue;
        var k = nearX[x] + ',' + nearY[y];
        if (!(k in seen)) { seen[k] = 1; out.push(k); }
      }
    } else {
      for (x = 0; x < s.w; x++) {
        if (!f[(y * s.w + x) * 4 + 3]) continue;
        var k2 = nearX[x] + ',' + nearY[y];
        if (!(k2 in seen)) { seen[k2] = 1; out.push(k2); }
      }
    }
  }
  return out;
}
// the check before a file is written reads every pixel whatever the size. The live panel
// skips the colour count on a large picture to stay quick while you draw, but a refusal
// the packer would make cannot be skipped on the way out, or a 40-colour picture over
// 128 px square would be saved without a word
var deepCheck = false;
function inDepth(fn) {
  var was = deepCheck;
  deepCheck = true;
  try { return fn(); } finally { deepCheck = was; }
}
function fullCheck(s) { return inDepth(function () { return checkSprite(s); }); }
function checkSprite(s) {
  var bad = [], warn = [], ok = [], note = [];
  // every frame's counts, each proved against its step once (see frameStats) and read by
  // every rule below; proving it again for each rule was most of what the kept counts saved
  var fst = s.frames.map(function (_, i) { return frameStats(s, i); });
  var all = colourList(s, 'all', fst).length;
  var here = colourList(s, 'cur', fst).length;

  if (ruleOn('name')) {
    if (!cleanName(s.key)) bad.push('The name is empty. A file has to be called <b>name-0.png</b>.');
    if (!cleanName(s.family)) bad.push('The folder name is empty. It is the folder under <b>art-live</b>, usually <b>creatures</b>.');
  }

  if (rulesOn()) {
    // a sheet is many sprites in one picture, so it is the cells that have to be square
    var sq = sheetOf(s), fp = footprintOf(s), pieces = own(PACKER.footprints, s.family), side = sideWanted(s);
    if (ruleOn('square') && sq && !isGroundSheet(s)) {
      if (sq.cw !== sq.ch) bad.push('<b>Cells are not square</b>, ' + sq.cw + ' by ' + sq.ch + '. Each one becomes a sprite, and a sprite is a square grid.');
      else ok.push('Square cells, ' + sq.cw + ' by ' + sq.ch + ', ' + sheetCols(s) + ' by ' + sheetRows(s) + ' of them.');
    } else if (ruleOn('square') && pieces) {
      // the buildings and the furniture: a closed list, each exactly its footprint
      if (!fp) bad.push('<b>' + cleanName(s.key) + ' is not a ' + s.family + ' piece the game can draw.</b> The packer only takes ' + Object.keys(pieces).join(', ') + '.');
      else if (s.w !== fp.w || s.h !== fp.h) bad.push('<b>' + s.w + ' by ' + s.h + '</b>, but a ' + cleanName(s.key) + ' stands on ' + fp.tw + ' by ' + fp.th + (fp.tw * fp.th === 1 ? ' tile' : ' tiles') + ', so it is exactly ' + fp.w + ' by ' + fp.h + '.');
      else ok.push(s.w + ' by ' + s.h + ', the size of its ' + fp.tw + ' by ' + fp.th + ' footprint.');
    } else if (ruleOn('square')) {
      if (side && (s.w !== side || s.h !== side)) bad.push('<b>' + s.w + ' by ' + s.h + '</b>, but ' + (isGroundSheet(s) ? 'a ground tilesheet' : 'a ' + s.family + ' picture') + ' is exactly ' + side + ' by ' + side + '.');
      else if (s.w !== s.h) bad.push('<b>Not square</b>, ' + s.w + ' by ' + s.h + '. A sprite is a square grid.');
      else ok.push('Square, ' + s.w + ' by ' + s.h + '.');
    }
    if (ruleOn('hard')) {
      var soft = fst.reduce(function (n, st) { return n + st.soft; }, 0);   // countSoft, from the counts in hand
      if (soft) bad.push('<b>' + soft + ' part see-through pixels.</b> Every pixel has to be fully solid or fully clear.');
      else ok.push('Every pixel is fully solid or fully clear.');
    }
    if (ruleOn('colours')) {
      // the packer counts each file on its own, and a ground tilesheet tile by tile
      var ceil = colourLimit(s.family), most = all, where = '';
      if (isGroundSheet(s)) {
        most = 0;
        busiestTiles(s).forEach(function (n, i) { if (n > most) { most = n; where = ' in tile ' + i; } });
      } else if (s.frames.length > 1 && all) {
        most = 0;
        // each frame's own colours are already counted in fst; counting them again here on
        // throwaway sprites was the double pass the kept counts exist to save
        fst.forEach(function (st, i) { var n = st.keys.length; if (n > most) { most = n; where = ' in frame ' + i; } });
      }
      if (most > ceil) bad.push('<b>' + most + ' colours</b>' + where + ', and the packer stops at ' + ceil + (ceil > PACKER.colours ? ' for ' + s.family : '') + '. That many means the picture was resized or blurred rather than drawn.');
      else ok.push(here + ' colours in this frame, ' + all + ' across all frames. ' + s.family + ' may use up to ' + ceil + ' a ' + (isGroundSheet(s) ? 'tile.' : 'frame.'));
    }
  } else {
    ok.push('The game rules are off. ' + here + ' colours in this frame, and soft pixels are kept as painted.');
  }

  if (ruleOn('empty')) {
    var empties = [];
    fst.forEach(function (st, i) { if (!st.ink) empties.push(i); });
    if (empties.length) bad.push('Frame ' + empties.join(' and ') + ' ' + (empties.length > 1 ? 'are' : 'is') + ' <b>empty</b>. There is no sprite in that file.');
  }

  // these families have their 1 px black edge grown by the game, so one drawn in as well
  // is drawn twice and thickens with the zoom
  if (ruleOn('outline') && inList(PACKER.ownOutline, s.family) && !sheetOf(s)) {
    var inked = [];
    s.frames.forEach(function (f, i) {
      var b = boundaryInk(s, f);
      if (b.edge && b.ink / b.edge > PACKER.inkShare) inked.push({ i: i, pc: Math.round(b.ink / b.edge * 100), at: b.first });
    });
    if (inked.length) bad.push('<b>A black outline is drawn in</b>: ' + inked[0].pc + '% of the edge of frame ' + inked[0].i + ' is near-black, first at ' + inked[0].at.x + ', ' + inked[0].at.y + '. The game draws the ' + s.family + ' outline itself, so delete the drawn one.');
    else ok.push('No outline drawn in; the game draws its own.');
  }

  if (ruleOn('same')) {
    var odd = s.frames.filter(function (f) { return f.length !== s.w * s.h * 4; });
    if (odd.length) bad.push('The frames are <b>not all the same size</b>. The creature would grow every other step.');
    else if (s.frames.length >= 2) ok.push(s.frames.length + ' frames, all the same size.');
  }

  // the packer measures EVERY file, so a hovering frame 1 has to show up while you are
  // looking at frame 0
  if (ruleOn('feet') && !sheetOf(s) && !sitsInTile(s)) {
    var hover = [];
    s.frames.forEach(function (f, i) { if (fst[i].ink && !bottomRowPainted(s, f)) hover.push(i); });
    if (hover.length) warn.push('<b>Nothing on the bottom row</b> of frame ' + hover.join(' and ') + '. The game plants that row at the feet, so this creature hovers. Move it down and keep the empty rows at the top.');
    else ok.push('The bottom row is painted, so the feet sit on the ground.');
  }

  if (ruleOn('tile') && s.w > 1) {
    // on a sheet the tile is the cell you are working in, not the whole picture
    var tg = sheetOf(s), tc = tg ? curCell(s) : null;
    var lap = (tg ? tg.cw : s.w) - pitchOf(s);
    var what = tc ? 'Cell ' + tc.cx + ',' + tc.cy : 'The tile';
    if (tg && !tc) note.push('This sheet has no cells, so there is nothing to check.');
    else if (lap > 0) {
      var seam = tg ? tileSeam(cellPixels(s, s.frames[s.cur], tc.cx, tc.cy), tg.cw, tg.ch, lap)
                    : tileSeam(s.frames[s.cur], s.w, s.h, lap);
      if (seam) warn.push('<b>' + what + ' does not meet itself.</b> With a ' + lap + ' pixel lap, ' + seam + ' differ, so those painted pixels are covered by the next tile. Look at it in Preview with Offset on.');
      else ok.push(what + ' meets itself where it laps.');
    } else note.push(what + ' repeats every ' + pitchOf(s) + ' px, edge to edge, so there is no lap to check.');
  }

  // A sheet's row is one terrain type and its cells are that type's variants, so any cell
  // in the row has to be able to sit beside any other. An edge that matches nothing in the
  // row is a tile the map can never place next to its own kind.
  if (ruleOn('edges') && sheetOf(s)) {
    var eg = sheetOf(s), ef = s.frames[s.cur], ec = curCell(s);
    if (!ec) note.push('This sheet has no cells to check.');
    else {
      var ecols = sheetCols(s), row = [], ecx;
      for (ecx = 0; ecx < ecols; ecx++) if (!cellEmpty(s, ef, ecx, ec.cy)) row.push(ecx);
      if (!row.length) note.push('Row ' + ec.cy + ' is empty, so there are no edges to check.');
      else {
        var epx = {}, elap = eg.cw - cellPitch(s);
        row.forEach(function (cx) { epx[cx] = cellPixels(s, ef, cx, ec.cy); });
        var lonelyR = [], lonelyD = [];
        row.forEach(function (cx) {
          var okR = false, okD = false;
          row.forEach(function (dx) {
            // a cell that tiles cleanly against itself is in the list too, so it passes
            if (!roughJoin(epx[cx], epx[dx], eg.cw, eg.ch, elap, false)) okR = true;
            if (!roughJoin(epx[cx], epx[dx], eg.cw, eg.ch, elap, true)) okD = true;
          });
          if (!okR) lonelyR.push(cx);
          if (!okD) lonelyD.push(cx);
        });
        var namey = function (cx) { return 'Cell ' + cx + ',' + ec.cy; };
        lonelyR.forEach(function (cx) { warn.push(namey(cx) + '’s right edge lines up with nothing in its row.'); });
        lonelyD.forEach(function (cx) { warn.push(namey(cx) + '’s bottom edge lines up with nothing in its row.'); });
        if (!lonelyR.length && !lonelyD.length) ok.push('Every painted cell in row ' + ec.cy + ' lines up with something in its row.');
      }
      // ink outside the cells is lost the moment a sheet is split into one file a tile.
      // That is the whole sheet's business, not the current row's, and the strip left over
      // at the right or the bottom of a picture that is not a whole number of cells counts
      var ecr = cellRect(s, ecols - 1, sheetRows(s) - 1);
      if (eg.gap > 0 || eg.ox > 0 || eg.oy > 0 || ecr.x + ecr.w < s.w || ecr.y + ecr.h < s.h) {
        var stray = strayCells(s, ef);
        if (stray.length) {
          warn.push('There is ink outside the cells, around ' +
            stray.slice(0, 3).map(function (c) { return 'cell ' + c; }).join(' and ') +
            (stray.length > 3 ? ' and ' + (stray.length - 3) + ' more' : '') +
            '. Splitting the sheet would drop it.');
        } else ok.push('Nothing is painted outside the cells.');
      }
    }
  }

  if (ruleOn('clear')) {
    var baked = [];
    fst.forEach(function (st, i) { if (!st.clear) baked.push(i); });
    if (baked.length) warn.push('No clear pixels in frame ' + baked.join(' and ') + '. The background looks painted in, and it has to be see-through.');
  }

  // a sheet's variants are its columns, not its frames, and in a variant family the
  // frames are variants too: the packer asks for two only where they are a walk
  if (ruleOn('frames') && s.frames.length < 2 && !sheetOf(s) && framesAreSteps(s)) warn.push('Only one frame. The game wants two, a standing one and a stepping one.');

  if (ruleOn('palette') && s.frames.length > 1 && framesAreSteps(s)) {
    // each frame's colours come from its count rather than being counted again here,
    // which was half of what a big picture's checks cost
    var base = new Set(fst[0].keys), extra = 0;
    for (var k = 1; k < s.frames.length; k++) {
      fst[k].keys.forEach(function (c) { if (!base.has(c)) extra++; });
    }
    if (extra) warn.push(extra + ' colour' + (extra > 1 ? 's' : '') + ' turn up in a later frame that frame 0 does not have. All the frames of one creature share one palette.');
  }

  // only meaningful for a file that arrived from another tool; an edit clears the sizes
  if (ruleOn('bytes')) {
    var big = (s.bytes || []).filter(function (b) { return b > PACKER.bytes; });
    if (big.length) warn.push(big.length + ' of the files you opened ' + (big.length > 1 ? 'are' : 'is') + ' over 64 KB, which at this size means an embedded colour profile or editor notes rather than art. Exporting from here strips that.');
  }

  // the town lights its windows at night by swapping one colour for gold
  if (ruleOn('panes') && inList(PACKER.litPanes, s.family) && !inList(PACKER.unlit, cleanName(s.key)) && !sheetOf(s)) {
    var dark = [], pane = hex2rgb(PACKER.paneInk);
    s.frames.forEach(function (f, i) {
      if (!fst[i].ink) return;   // an empty frame is the empty rule's to report
      for (var j = 0; j < f.length; j += 4) if (f[j + 3] >= 128 && f[j] === pane[0] && f[j + 1] === pane[1] && f[j + 2] === pane[2]) return;
      dark.push(i);
    });
    if (dark.length) warn.push('Not one pixel of <b>' + PACKER.paneInk + '</b> in frame ' + dark.join(' and ') + ', so this building never lights up at night. The game lights windows drawn in exactly that colour.');
  }
  // drawn under a clip the size of the picture, so ink on its edge loses the grown rim
  if (ruleOn('rim') && clippedRim(s) && !sheetOf(s)) {
    var sides = [];
    s.frames.forEach(function (f) {
      var on = function (x, y) { return f[(y * s.w + x) * 4 + 3] >= 128; }, x, y;
      for (x = 0; x < s.w; x++) { if (on(x, 0) && sides.indexOf('top') < 0) sides.push('top'); if (on(x, s.h - 1) && sides.indexOf('bottom') < 0) sides.push('bottom'); }
      for (y = 0; y < s.h; y++) { if (on(0, y) && sides.indexOf('left') < 0) sides.push('left'); if (on(s.w - 1, y) && sides.indexOf('right') < 0) sides.push('right'); }
    });
    if (sides.length) warn.push('The drawing touches its own <b>' + sides.join(', ') + '</b> edge. It is drawn under a clip the size of the picture, so the outline the game grows there is cut off. Leave a pixel of margin.');
  }

  // the panel reads these lines as markup for their <b>, and a rule's name is whatever was
  // typed or kept, so it goes in escaped: a rule named <img onerror=...> is only words
  customRules().forEach(function (r) { if (r.on) note.push(escHtml(r.name) + ' \u2014 not checked yet; wire it to your packer.'); });

  return { bad: bad, warn: warn, ok: ok, note: note };
}

// The open sprite is measured live on every redraw, because that is what makes the panel
// useful while you draw. The others in the list only need their red dot, so they are
// measured once and kept until they change.
function checkCached(s) {
  if (s._chk && s._chkRev === s._rev) return s._chk;
  s._chk = checkSprite(s); s._chkRev = s._rev;
  return s._chk;
}
function touched(s) { if (s) { s._rev = (s._rev || 0) + 1; s._chk = null; } }

function drawChecks() {
  var box = $('checks'), s = spr();
  box.innerHTML = '';
  if (!s) { box.innerHTML = '<div class="hint">Open or start a sprite to see its checks.</div>'; drawRulesEdit(); return; }
  var r = CURCHK || checkSprite(s);
  var add = function (level, html) {
    var d = document.createElement('div');
    d.className = 'chk' + (level === 'ok' ? '' : ' ' + level);
    d.innerHTML = '<i></i><span>' + html + '</span>';
    box.appendChild(d);
  };
  r.bad.forEach(function (t) { add('bad', '<b>Refused.</b> ' + t); });
  r.warn.forEach(function (t) { add('warn', t); });
  (r.note || []).forEach(function (t) { add('none', t); });
  // what passes folds to one line, so the problems are what you see
  if (r.ok.length) {
    var open = !!UI.passOpen, d = document.createElement('div');
    d.className = 'chk pass'; d.setAttribute('role', 'button'); d.tabIndex = 0;
    d.setAttribute('aria-expanded', open ? 'true' : 'false');
    d.innerHTML = '<i></i><span></span>';
    d.lastChild.textContent = r.ok.length + (r.ok.length === 1 ? ' check passes' : ' checks pass') + (open ? ' \u25b4' : ' \u25be');
    d.onclick = function () { UI.passOpen = !open; saveUI(); drawChecks(); };
    d.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.onclick(); } };
    box.appendChild(d);
    if (open) r.ok.forEach(function (t) { add('ok', t); });
  }
  if (!box.children.length) box.innerHTML = '<div class="hint">Every rule is off. Nothing to say.</div>';
  drawRulesEdit();
  toolsFollow();
}
// the amber pill in the top bar and the badge on the Checks tab
function drawLook(s, r) {
  var pill = $('lookPill'), badge = $('warnBadge');
  if (!s || !r) { pill.style.display = 'none'; badge.style.display = 'none'; return; }
  var nb = r.bad.length, nw = r.warn.length;
  if (nb) { pill.textContent = nb + ' refused'; pill.className = 'pill bad'; pill.style.display = ''; }
  else if (nw) { pill.textContent = nw + (nw === 1 ? ' warning' : ' warnings'); pill.className = 'pill'; pill.style.display = ''; }
  else { pill.style.display = 'none'; }
  if (nb || nw) { badge.textContent = nb + nw; badge.className = nb ? 'bad' : ''; badge.style.display = ''; }
  else badge.style.display = 'none';
}
var rulesEditing = false;
$('bEditRules').onclick = function () { rulesEditing = !rulesEditing; drawRulesEdit(); };
function drawRulesEdit() {
  $('rulesEdit').style.display = rulesEditing ? '' : 'none';
  $('checks').style.display = rulesEditing ? 'none' : '';
  $('bEditRules').textContent = rulesEditing ? 'Done' : 'Edit rules';
  $('bEditRules').className = 'lnk' + (rulesEditing ? ' on' : '');
  if (!rulesEditing) return;
  var box = $('rulesList'), fk = focusMark(box);
  box.innerHTML = '';
  var row = function (name, on, toggle, remove, builtin) {
    var d = document.createElement('div');
    d.className = 'lrow';
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = on; cb.onchange = toggle;
    var nm = document.createElement('span'); nm.className = 'nm' + (on ? '' : ' off'); nm.textContent = name;
    var x = document.createElement('span'); x.className = 'x'; x.textContent = '\u00d7';
    x.title = builtin ? 'Retire this rule. Back to Eldermyr\u2019s rules brings it back.' : 'Remove this rule';
    asButton(x, (builtin ? 'Retire ' : 'Remove ') + name);
    cb.setAttribute('aria-label', name);
    x.onclick = remove;
    d.appendChild(cb); d.appendChild(nm); d.appendChild(x);
    box.appendChild(d);
  };
  RULE_DEFS.forEach(function (rd) {
    if (UI.ruleGone && UI.ruleGone[rd.id]) return;
    row(rd.name, !(UI.ruleOff && UI.ruleOff[rd.id]),
      function () { UI.ruleOff = UI.ruleOff || {}; if (this.checked) delete UI.ruleOff[rd.id]; else UI.ruleOff[rd.id] = true; rulesChanged(); },
      function () { UI.ruleGone = UI.ruleGone || {}; UI.ruleGone[rd.id] = true; rulesChanged(); say('Retired: ' + rd.name, 'good'); }, true);
  });
  customRules().forEach(function (cr, i) {
    row(cr.name, cr.on,
      function () { cr.on = this.checked; rulesChanged(); },
      function () { UI.customRules.splice(i, 1); rulesChanged(); }, false);
  });
  focusBack(box, fk);
}

