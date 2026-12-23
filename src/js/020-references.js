// ---------- the game's own ground colours, copied out of the terrain painter ----------
var GROUNDS = [
  { id: 'grass', name: 'Grass', tiles: ['#487a38', '#4d8140', '#447434'], dark: '#3f6e30', light: '#5f9448' },
  { id: 'dirt', name: 'Dirt path', tiles: ['#a89060', '#a89060', '#a89060'], dark: '#9a8354', light: '#b39c6c' },
  { id: 'stone', name: 'Stone', tiles: ['#63636c', '#5b5b64', '#63636c'], dark: '#4c4c55', light: '#6d6d76' },
  { id: 'sand', name: 'Sand', tiles: ['#d8c890', '#d2c188', '#dfd09c'], dark: '#c6b47c', light: '#efe3bc' },
  { id: 'snow', name: 'Snow', tiles: ['#dbe6f1', '#dbe6f1', '#dbe6f1'], dark: '#c8d6e6', light: '#ffffff' },
  { id: 'ash', name: 'Burnt ground', tiles: ['#3a2420', '#3a2420', '#3a2420'], dark: '#1e1410', light: '#52312a' },
  { id: 'floor', name: 'Dungeon floor', tiles: ['#2a2832', '#322f3c', '#2a2832'], dark: '#1a1820', light: '#3a3542' }
];

// ---------- three of the game's own creatures, to stand next to yours ----------
var REFS = [
  { id: 'rat', label: 'rat', png: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAA7ElEQVR4AexQKw7CUBDcViAJwaIKpsGToAgCVcEZEDg+ooojoCr4KAyaBFuFJiQ4VA0pBoPgAJjS2WZfKDThEWybzv5nsm9N+vPLBYh+vsHadaOB40Ry+0wBp9OM3iHEYxAwV0RSAkLiidjUrAoJNqc9jW4XCh/3uJP8EFECICdlUiTJ4SHklooIqWHbjKXvG0qAOxpmMZtSq9+lnucZGDexBgJdDMcTqtbbTAaHN4CIVSgjZ5zDK/tXIzV/d1Bk9FkAAYAmgBiE+WprCFDLgolDCLIGvtVSG2BYniOboAYgxzPRRy74EJCGrn8CAAD//5woi7IAAAAGSURBVAMAlU1YGVK3G/cAAAAASUVORK5CYII=' },
  { id: 'hero', label: 'hero', png: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAABM0lEQVR4AYySP0vDUBTFT4O46+jmIPgHKgFxCA5+hA4OjkVQ4lLQ0amTo4KDBKdCETo4dHaQYMVBhYBQ3UScnGwnJ6HmXLiPx3tN05Af79z7zj1cSAIUPNv1dHRy+SNQF9jgBXS6DyMS12ZQXXgTqNkjbpAXoIZeeg8b7bunF6BDrrGo7wVcJU1Mwg32Ag7iJpR25w5Ea56lAa6hrPY2yLIXKBfnZyBa83QDA34am8bRMcJwYywctr3UskHS/QOJ6zv0GPrDCMQ0ckEPt1IkINqs5lfTv7OLDXz/LgsS8Pj0aqZ7rX3gsy2sDQ9BtA7n3o1PhQRowfM6HSAbrAjUxK7psQl2a1uVOP/vSdK6wep6ZN+XatmAIcqkCYbPL+3hq39rbBJgKkdwgNjtj+fTitbU/wAAAP//CguoqwAAAAZJREFUAwA0WbsRx8dGJgAAAABJRU5ErkJggg==' },
  { id: 'ogre', label: 'ogre', png: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAEJklEQVR4nMVXS29TRxT+fDN+5wrjOAmP2gmERx2QCElRRUhRRVsWBZVWdNUdasUCVt3xByp1Uak7di2tQKxCUaoqi1aVEHLZIIcgKAkJSlKnJPEzTuzrR/y46Bznum4Izr2JEZ80msed8Tkz5/vOjIE3DFPvbucbdUAyMnnkuQJZWNW1hcZf+wnIwqpSbW9p/994bOE5nGbB7VQxbzLqgNBr3NF1HB9/fgkTd37CDsxXvwVScUSVHDw7dgPxsGrUCbGRYdrxma++4z4Zv3xMpi/VOen5MEYXgIF9Lfg9HkZDOCALq/rN+X61dZsNp70ODA9e5fFnsQxu3Z/g8v1QgOvJJQUDRw/g/LED2AzEWsNUXznXh7sPZqBki7g3PY9obBLDg4CanAI8LWzs51/DCDyYwEfdXtwbn4I9n90aCWVhVc/17GGDGj7r24fbwWeYiaW53/r2e9hrT6M8N8V9addehGcn+TsRcTMklGo7mvHIUg4+px03AuP8480WMzo9zbhw6gi+uHKdDVOhdrt3PxPQZDJVJbqpEKTI+yWoSqHIuxmLpdDZbEW2UELvThfeanPhx19u44z7BM52WTD2TwIjjx7xaeQWM/Bvd8Bus/BvBecWdatB1HZokWy2qt1uJ1zNNiTTOdjNTfztoNeFaGIZj29+jccA4stpKINX4SyVcNzrxsARH0YjefS0WQ05IdYbHFvMoHd1N0QyMh54GGIjBGq7tznRKi/gYLcffwZneFwzviUZpop5k6pWwnj2REVa1+6Osdw05ItldoYcI1B4fvtrgttPZ5PcJwnr4YNYb5CcoCNUmpr4qKNLOfT7WiBJEkYWssjmVtgQOUA1IVoqVceSSgG+iJ3XbekukFd3wNwQ/3Hj5NFO/HG/IkUCEZbSMZHXYRFM3v2+NjyNpzA+G6srT6med7Rw7WI6elLAB32dfNRU/B65mgcyK0WeNxmK4NPejsZexwTtmAlU/xuphGAtNP401IFoqcRGNdYTiA9UaqHlg9owNeQ9oALwez0IhZN87Fr8KVmlVwocBmK/BsqoFL96HBAwgEyhyMaJcBpq20RSOnpSyw93/t7QOMFQCFqdNjZI9wLVVBxmwX26L0ghXR0dfJPGlvO6flPSe/wXTx2Gr93FBqu3o9OGd3Ztx4WTfk7HCbWyWaopmelJxZIuNwG4ZSs+6fGirSbGxAOSoyZPSlrDgYesfb0QeieWy2Wu6ZqmhwrpPTi3yAqoldzQ6LShd4HQO5GkF1Ky7AAZ14w8SUDF6j2gsd4IJCOTv3z/0Etj5MiThMI3KKkEr8uBbG6F2U26Xw+UB0gNRiE2mqC9FTVkQvGXYqw9ZPr37OT+0Oj05l5Er4K/w801XUL18OG73bCYzUxEvRB6Jn07FKy26+2MjBtFQ/8d174f9C56AU4lBT+rEbw2AAAAAElFTkSuQmCC' }
];
// the references that stand next to yours in the game size view. The game's own three
// are the defaults; add your own from an open sprite or a PNG, drop any of them, and
// the choice is kept in this browser.
var REFS_KEY = 'myrling-refs-v1';
var REF_LIST = (function () {
  try {
    var kept = JSON.parse(window.localStorage.getItem(REFS_KEY) || 'null');
    // an entry with no picture cannot be drawn, and one bad entry must not stop the page
    if (Array.isArray(kept)) return kept.filter(function (r) { return r && r.id && isImageData(r.png); }).map(function (r) {
      // one of the game's own, kept beside your additions, takes its newest drawing
      var now = r.builtin && REFS.filter(function (b) { return b.id === r.id; })[0];
      if (now) r.png = 'data:image/png;base64,' + now.png;
      return r;
    });
  } catch (e) { /* unreadable is the same as unset */ }
  return REFS.map(function (r) { return { id: r.id, label: r.label, png: 'data:image/png;base64,' + r.png, builtin: true }; });
})();
var refImg = {};
function loadRefImages() {
  REF_LIST.forEach(function (r) {
    if (refImg[r.id]) return;
    var i = new Image();
    i.onload = function () { drawPreview(); };
    i.src = r.png;
    refImg[r.id] = i;
  });
}
loadRefImages();
function saveRefs() {
  try { window.localStorage.setItem(REFS_KEY, JSON.stringify(REF_LIST)); return true; } catch (e) { return false; }
}

// The game's own ground, from art-live/terrain: grass, path, cobble, sand, snow, volcanic
// and dungeon_floor_hollow. `base` is how much of it is the first tile (art-meta.json); 0
// is an even mix. The painted colours in GROUNDS only show until these have loaded.
var GROUND_TILES = {
  grass: { base: 0.95, colour: '#57904a', pngs: [
    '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'] },
  dirt: { base: 0, colour: '#ac8a5d', pngs: [
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAnUlEQVR42mNY0xX7f/OEpP8gGoSXtkTA2cjiyHLI4gzICog1CFmeAVkhMRrQ5eAuOLSqCacmbBhmEAOMM6cm9D8+12CTA4kx4DMdXfGuaemYLsBnAyFvYMQCuu3oLkG3DMRnwOc/fDYTTAfosYMrUTHgi3NQzBByGQM+J2MzHG9SJpQKsallwJVEiU0fDPjiHlfAoQQiMbaD5HF5AwBlApLjYss7egAAAABJRU5ErkJggg==',
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAnklEQVR42mNY0xX7f/OEpP8gGoSXtkTA2cjiyHLI4gzICog1CFmeAVkhMRrQ5RjQFWLThA3DDGJA5uBzDTY5kBgDPtPRFe+alo7pAnw2EPIG1jCAGXhoVROGS9AtA/EZcNkypyYUr80E0wEMg1yCL1Ex4ItzbK5Ady0DvsDCZjjepEwoFWJTy4AriRKbPhjwxT2ugEMJRGJsB8nj8gYATpyS9Unk0PAAAAAASUVORK5CYII=',
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAApElEQVR42mNY0xX7f/OEpP8gGoSXtkTA2cjiyHLI4gzICog1CFmeAVkhMRrQ5eAuOLSqCacmbBhmEAOMM6cm9D8+12CTA4kx4DMdXfGuaemYLsBnA0wchOfVBWOVZ8BnO7LhMIweoAz4/IcrAHG6AJvfYbGDK1Ex4ItzUMwQchkDPidjMxxvUiaUCrGpZcCVRIlNHwy44h5fwKEEIjG2g+RxeQMAS+2SZQkoTZUAAAAASUVORK5CYII=',
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAo0lEQVR42mNY0xX7f/OEpP8gGoSXtkTA2cjiyHLI4gzICog1CFmeAVkhMRrQ5eAuOLSqCacmbBhmEAOMM6cm9D8+12CTA4kx4DMdXfGuaemYLsBnAyFvYMQCuu3oLkG3DMRnwOc/fDYTTAfosYMrUTHgi3NQzBByGQM+J2MzHD3NMGCzAd0wdD7MZeBAxJVEiU0fDPjiHlfAoQQiMbaD5HFFKwBg0pLQIIzm1AAAAABJRU5ErkJggg=='] },
  stone: { base: 0, colour: '#968f6d', pngs: [
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAfUlEQVR4nGNcv6z+//fvPxiwgRt3XzMY6sgyPH3+Gqv8q7c/GJhwaYYBXJphgImBQsA09A1g+foNfyB++/4HvwGPn3/Gq+DLNwIGyErywjkgw0DxTihdvHn7AXcYfCeQLpA1YzWAVMA09A1gef/xO4oAoXSBrp4FPZ5JTRcAgYxCmyAlXsgAAAAASUVORK5CYII=',
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAnklEQVR4nGNcv6z+/9PnrxmwgVdvfzAY6sgyfP/+A6v8jbuvGZhwaYYBXJphgImBQsCEzPn2/Q9lBnBxslBmADmAhZCzv37DH4gsX77hN+Dx888YYu9EHzMIvZaFGKChLIoSr6B4f/P2A07DIOlClIGBD0cYvMGhGVe6YGKgEDARUvD+43fKDBDk56TMAEKABT2eCTkZXT0LejyTmi4AeTpKxnxf+n4AAAAASUVORK5CYII='] },
  sand: { base: 0.95, colour: '#e6c88c', pngs: [
    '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'] },
  snow: { base: 0.95, colour: '#ddeefc', pngs: [
    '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'] },
  ash: { base: 0.95, colour: '#423d47', pngs: [
    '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'] },
  floor: { base: 0, colour: '#684332', pngs: [
    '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'] }
};
// A ground tile is { u, src }: its picture, and where that came from, so that while the
// sprite is open the ground shows it as it is now, and the picture is brought up to date
// as it changes. src is { id, f } for a frame of an open sprite or { file } for a PNG by
// name (the game's own tiles too: open grass-2.png and the grass follows), with
// { cx, cy, cw, ch } for a cell of either.
var TILE_FILES = { grass: 'grass', dirt: 'path', stone: 'cobble', sand: 'sand', snow: 'snow', ash: 'volcanic', floor: 'dungeon_floor_hollow' };
var GAME_SRC = {};   // the game's own pictures, back to the file each is
Object.keys(GROUND_TILES).forEach(function (k) {
  GROUND_TILES[k].tiles = GROUND_TILES[k].pngs.map(function (b, i) {
    var t = { u: 'data:image/png;base64,' + b, src: { file: TILE_FILES[k] + '-' + i + '.png' } };
    GAME_SRC[t.u] = t.src;
    return t;
  });
});
// a kept tile, checked: anything off is dropped, and one kept before tiles had a source
// gets it back if it is the game's
function readTile(k) {
  if (typeof k === 'string') k = { u: k };
  if (!k || !isImageData(k.u)) return null;
  var s = k.src, src = null;
  if (s && (typeof s.id === 'string' || typeof s.file === 'string')) {
    src = {};
    ['id', 'file'].forEach(function (n) { if (typeof s[n] === 'string') src[n] = s[n]; });
    ['f', 'cx', 'cy', 'cw', 'ch'].forEach(function (n) { if (s[n] >= 0 && s[n] < 4096) src[n] = Math.floor(s[n]); });
  }
  return { u: k.u, src: src || GAME_SRC[k.u] || null };
}
function readTiles(l) { return (Array.isArray(l) ? l : []).map(readTile).filter(Boolean); }
function packTiles(l) { return l.map(function (t) { return { u: t.u, src: t.src }; }); }
function sameTile(a, b) { return !!a && !!b && (a.src && b.src ? JSON.stringify(a.src) === JSON.stringify(b.src) : a.u === b.u); }
// the open sprites tiles can come from, looked up once a drawing of the preview
var LIVE = null;
function findLive() {
  LIVE = { id: {}, file: {} };
  S.sprites.forEach(function (s) {
    if (s.tid) LIVE.id[s.tid] = s;
    if (sheetOf(s) || s.family === 'terrain') frameNames(s, s.key, true).forEach(function (n, i) { if (!LIVE.file[n]) LIVE.file[n] = { s: s, i: i }; });
  });
}
// the tile as its sprite has it this moment, on a canvas, or null when that is not open
function liveTile(t) {
  if (!t || !t.src || !LIVE) return null;
  if (t.seen === LIVE) return t.now;
  t.seen = LIVE; t.now = null;
  var c = t.src, s = LIVE.id[c.id], i = c.f || 0;
  if (!s && LIVE.file[c.file]) { s = LIVE.file[c.file].s; i = LIVE.file[c.file].i; }
  var f = s && s.frames[i];
  if (!f) return null;
  var w = s.w, h = s.h, px = f;
  if (c.cw) {
    // by the sprite's own grid when it is ruled alike, or counted off from the corner
    var g = sheetOf(s), on = g && g.cw === c.cw && g.ch === c.ch ? s : { w: s.w, h: s.h, sheet: { cw: c.cw, ch: c.ch, gap: 0, ox: 0, oy: 0 } };
    if (c.cx >= sheetCols(on) || c.cy >= sheetRows(on)) return null;
    px = cellPixels(on, f, c.cx, c.cy); w = c.cw; h = c.ch;
  }
  var k = t.canvas || (t.canvas = document.createElement('canvas'));
  k.width = w; k.height = h;
  k.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  return (t.now = k);
}
// what to draw for a tile: live, or its kept picture, or null until that has loaded
function tilePic(t) { return t ? liveTile(t) || mapImage(t.u) : null; }
// one map square of a tile. A picture bigger than a square carries on into the next ones
// rather than being squeezed, so its pixels stay the size of everyone else's
function drawSquare(im, tx, ty, size) {
  var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, T = TILE_IN_PIXELS, px = size / T;
  var sx = (tx % Math.max(1, Math.floor(w / T))) * T, sy = (ty % Math.max(1, Math.floor(h / T))) * T;
  var sw = Math.min(T, w - sx), sh = Math.min(T, h - sy);
  pctx.drawImage(im, sx, sy, sw, sh, tx * size, ty * size, sw * px, sh * px);
}
// Your own tiles for any of the grounds, by its id: { tiles, colour }, the tiles being
// variants scattered as the game scatters them, and the colour their average, for whatever
// needs the ground as one colour. The same checks as the references: pictures only.
var GROUND_KEY = 'myrling-ground-v1';
var GROUND_ART = (function () {
  var out = {};
  try {
    var kept = JSON.parse(window.localStorage.getItem(GROUND_KEY) || '{}') || {};
    GROUNDS.forEach(function (g) {
      var a = kept[g.id], tiles = a ? readTiles(a.tiles || a.pngs).slice(0, 16) : [];
      if (tiles.length) out[g.id] = { tiles: tiles, colour: /^#[0-9a-f]{6}$/i.test(a.colour) ? a.colour : g.tiles[0] };
    });
  } catch (e) { /* unreadable is the same as unset */ }
  return out;
})();
function groundArt(g) { return GROUND_ART[g.id] || GROUND_TILES[g.id]; }
function groundColour(g) { return groundArt(g).colour; }
// Tiles painted onto the preview's ground by hand, over whichever ground is chosen. The
// pictures themselves are kept, so it outlives the sprites they were picked from: `tiles`
// are the ones in use, `at` says which lies at "x,y", `fill` covers the rest (-1 for none),
// and `mine` are tiles added to the palette from files.
var MAP_KEY = 'myrling-ground-map-v1';
var MAP = (function () {
  var m = { tiles: [], at: {}, fill: -1, mine: [] };
  try {
    var k = JSON.parse(window.localStorage.getItem(MAP_KEY) || '{}') || {};
    // all or none: a tile dropped from the middle would shift what every number means
    var tiles = readTiles(k.tiles);
    if (Array.isArray(k.tiles) && tiles.length === k.tiles.length) {
      m.tiles = tiles;
      Object.keys(k.at || {}).forEach(function (p) { if (/^\d+,\d+$/.test(p) && tiles[k.at[p]]) m.at[p] = k.at[p]; });
      if (tiles[k.fill]) m.fill = k.fill;
    }
    m.mine = readTiles(k.mine).slice(0, 256);
  } catch (e) { /* unreadable is the same as unset */ }
  return m;
})();
var mapImg = {};
function mapImage(u) {
  if (!mapImg[u]) { var i = mapImg[u] = new Image(); i.onload = function () { drawPreview(); }; i.src = u; }
  return mapImg[u].complete && mapImg[u].naturalWidth ? mapImg[u] : null;
}
// which tile lies at a spot. The hash is stirred first, as the game's is: raw, the odd
// tiles among many of one kind fell in lines
function groundPick(tx, ty, n, base) {
  if (!base || n < 2) return variantAt(tx, ty, n);
  var h = (Math.imul(tx + 1, 73856093) ^ Math.imul(ty + 1, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h = (h ^ (h >>> 16)) >>> 0;
  var at = (h % 10000) / 10000;
  return at < base ? 0 : 1 + Math.min(n - 2, Math.floor((at - base) / (1 - base) * (n - 1)));
}
// the pictures to lay; null until every one is in
function groundImages(g) {
  var a = groundArt(g);
  var pics = a.tiles.map(tilePic);
  return pics.every(Boolean) ? pics : null;
}

