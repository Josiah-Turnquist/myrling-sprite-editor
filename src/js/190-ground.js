// ---------- painting the ground ----------
var groundEditing = false, groundBrush = null, groundDrag = 0, groundSig = '', mapUndo = [];
function setBrush(t) { groundBrush = t; }
function saveMap() {
  // a tile nothing uses any more is not worth its room
  var used = [], to = {};
  var keep = function (n) { if (to[n] === undefined) { to[n] = used.length; used.push(MAP.tiles[n]); } return to[n]; };
  Object.keys(MAP.at).forEach(function (p) { MAP.at[p] = keep(MAP.at[p]); });
  if (MAP.fill >= 0) MAP.fill = keep(MAP.fill);
  MAP.tiles = used;
  try { window.localStorage.setItem(MAP_KEY, JSON.stringify({ tiles: packTiles(MAP.tiles), at: MAP.at, fill: MAP.fill, mine: packTiles(MAP.mine) })); }
  catch (e) { say('The browser has no room to keep the ground for next time', 'bad'); }
}
function mapStep() {
  mapUndo.push(JSON.stringify({ tiles: packTiles(MAP.tiles), at: MAP.at, fill: MAP.fill }));
  if (mapUndo.length > 50) mapUndo.shift();
}
function mapTileNo(t) {
  for (var i = 0; i < MAP.tiles.length; i++) if (sameTile(MAP.tiles[i], t)) return i;
  return MAP.tiles.push({ u: t.u, src: t.src }) - 1;
}
function tileURI(px, w, h) { return rawCanvas({ w: w, h: h, frames: [px] }, 0).toDataURL('image/png'); }
// a picture from a file as tiles: a sheet of 16s is cut up, and 32 square is one big tile
function cutTiles(d) {
  if (d.w % 16 || d.h % 16 || (d.w <= 32 && d.w === d.h)) return [{ u: tileURI(d.px, d.w, d.h), src: { file: d.file } }];
  return sheetTiles({ w: d.w, h: d.h, sheet: { cw: 16, ch: 16, gap: 0, ox: 0, oy: 0 } }, d.px, { file: d.file });
}
function sheetTiles(s, f, from) {
  var g = s.sheet, out = [];
  for (var y = 0; y < sheetRows(s); y++) for (var x = 0; x < sheetCols(s); x++) {
    if (out.length < 256 && !cellEmpty(s, f, x, y)) out.push({ u: tileURI(cellPixels(s, f, x, y), g.cw, g.ch), src: Object.assign({}, from, { cx: x, cy: y, cw: g.cw, ch: g.ch }) });
  }
  return out;
}
// a sprite as tiles: its cells, or its frames. A sprite from one file says which, so its
// tiles find it again when that file is next opened
function spriteTiles(s) {
  var id = tileId(s), files = s.opened ? frameNames(s, s.key, true) : [];
  var from = function (i) { return files[i] ? { id: id, file: files[i], f: i } : { id: id, f: i }; };
  if (sheetOf(s)) return sheetTiles(s, s.frames[s.cur], from(s.cur));
  return s.frames.map(function (x, i) { return { u: tileURI(x, s.w, s.h), src: from(i) }; });
}
// the palette: what is open and drawn as terrain, your added tiles, then the game's own
function drawGroundTiles() {
  if (!groundEditing) return;
  var open = S.sprites.filter(function (s) { return (sheetOf(s) || s.family === 'terrain') && !isHeavy(s); });
  var sig = open.map(function (s) { return s.key + ':' + (s._rev || 0) + ':' + JSON.stringify(sheetOf(s) || 0); }).join('|') + '#' + MAP.mine.length + '#' + (groundBrush ? groundBrush.u.length + JSON.stringify(groundBrush.src) : '');
  if (sig === groundSig) return;
  groundSig = sig;
  var box = $('groundTiles'), top = box.scrollTop, fk = focusMark(box);
  box.innerHTML = '';
  function group(name, tiles) {
    if (!tiles.length) return;
    var l = document.createElement('div'), r = document.createElement('div');
    l.className = 'lab'; l.textContent = name; r.className = 'tl';
    tiles.forEach(function (t, i) {
      var im = new Image(), now = liveTile(t);
      im.src = now ? now.toDataURL('image/png') : t.u; im.className = sameTile(t, groundBrush) ? 'on' : ''; im.title = name + ' ' + i; im.draggable = false;
      asButton(im, name + ' ' + i);
      im.onclick = function () { setBrush(t); drawGroundTiles(); };
      r.appendChild(im);
    });
    box.appendChild(l); box.appendChild(r);
  }
  open.forEach(function (s) {
    var own = spriteTiles(s);
    // a tile painted before tiles knew their source finds it by looking the same
    MAP.tiles.concat(MAP.mine).forEach(function (m) {
      if (!m.src) own.some(function (t) { if (t.u === m.u) m.src = t.src; return !!m.src; });
    });
    group(s.key, own);
  });
  group('Added', MAP.mine);
  GROUNDS.forEach(function (g) { group(g.name, groundArt(g).tiles); });
  box.scrollTop = top;
  focusBack(box, fk);
}
function editGround(on) {
  groundEditing = on;
  if (on) { groundSig = ''; if (!groundBrush) groundBrush = groundArt(GROUNDS[1]).tiles[0]; if (previewMode() !== 'cast') setPreviewMode('cast'); }
  $('groundEdit').style.display = on ? '' : 'none';
  $('bPaintGround').textContent = on ? 'Done' : 'Edit';
  $('bPaintGround').className = on ? 'on' : '';
  drawPreview();
}
function groundPointer(e) {
  var b = pv.getBoundingClientRect(), size = TILE_IN_PIXELS * S.scale;
  var x = Math.floor((e.clientX - b.left) / size), y = Math.floor((e.clientY - b.top) / size), p = x + ',' + y;
  if (x < 0 || y < 0 || e.clientX >= b.right || e.clientY >= b.bottom) return;
  if (groundDrag === 2) delete MAP.at[p]; else MAP.at[p] = mapTileNo(groundBrush);
  drawPreview();
}
pv.addEventListener('pointerdown', function (e) {
  if (!groundEditing || previewMode() !== 'cast' || e.button === 1) return;
  e.preventDefault();
  mapStep();
  groundDrag = secondary(e) || e.altKey ? 2 : 1;
  try { pv.setPointerCapture(e.pointerId); } catch (err) { /* no capture, the move still lands */ }
  groundPointer(e);
});
pv.addEventListener('pointermove', function (e) { if (groundDrag) groundPointer(e); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
  pv.addEventListener(n, function () { if (groundDrag) { groundDrag = 0; saveMap(); } });
});
pv.addEventListener('contextmenu', function (e) { if (groundEditing) e.preventDefault(); });
pv.addEventListener('click', function (e) {
  if (previewMode() !== 'cast' || groundEditing) return;
  var b = pv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  var hit = CAST_GEO.filter(function (c) { return x >= c.x && x < c.x + c.w && y >= c.y && y <= c.y + c.h; })[0];
  if (hit) refMenu(e, hit.ref); else groundMenu(e, S.ground);
});
var playTimer = null;
function setPlaying(on) {
  var s = spr();
  S.playing = on && !!s && s.frames.length > 1;
  ['bPlay', 'bPlay2'].forEach(function (id) {
    $(id).textContent = S.playing ? '\u25a0 Stop' : '\u25b6 Play';
    $(id).className = S.playing ? 'on' : '';
  });
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
  if (S.playing) {
    S.playFrame = 0;
    playTimer = setInterval(function () {
      // deleting or undoing down to one frame leaves nothing to run; stop rather than
      // redraw the same frame at speed behind a button that still says Stop
      var cur = spr();
      if (!cur || cur.frames.length < 2) { setPlaying(false); return; }
      S.playFrame++;
      // only the creature strip moves with the frames: tiles and the board show variants,
      // and redrawing a whole field of them a dozen times a second changes nothing
      if (previewMode() === 'cast') drawPreview();
    }, 1000 / S.fps);
  }
  drawPreview();
}

