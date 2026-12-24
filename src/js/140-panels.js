// ---------- side panels ----------
var spriteDrag = null;   // the sprite being dragged down the list, by index
function unmarkItems() {
  Array.prototype.forEach.call($('stripList').children, function (n) {
    n.className = String(n.className).replace(/ mark[TB]/g, '');
  });
}
function moveSprite(from, to) {
  if (from === to || from + 1 === to) { drawStrip(); return; }
  var s = S.sprites.splice(from, 1)[0];
  if (to > from) to--;
  S.sprites.splice(to, 0, s);
  // the sprite you were working on stays the one you are working on
  S.si = S.si === from ? to : (S.si > from && S.si <= to ? S.si - 1 : (S.si >= to && S.si < from ? S.si + 1 : S.si));
  changed();
  say('Moved ' + s.key + ' to spot ' + (to + 1) + ' in the list', 'good');
}
function drawStrip() {
  drawSaved();
  var list = $('stripList'), fk = focusMark(list);
  list.innerHTML = '';
  S.sprites.forEach(function (s, i) {
    var d = document.createElement('div');
    d.className = 'item' + (i === S.si ? ' on' : '');
    asButton(d, s.key);
    if (i === S.si) d.setAttribute('aria-current', 'true');
    var c = keptThumb('strip', s, s.frames[0], '', function () { return thumb(s.frames[0], s.w, s.h, 20); });
    var t = document.createElement('div');
    t.className = 't';
    t.innerHTML = '<b></b><span></span>';
    t.querySelector('b').textContent = s.key;
    t.querySelector('span').textContent = s.w + '\u00d7' + s.h + ' \u00b7 ' + s.frames.length + (s.frames.length === 1 ? ' frame' : ' frames');
    d.appendChild(c); d.appendChild(t);
    if (!isHeavy(s) && (i === S.si ? (CURCHK || checkSprite(s)) : checkCached(s)).bad.length) {
      var flag = document.createElement('i');
      flag.className = 'flag';
      flag.title = 'The packer will refuse this one';
      d.appendChild(flag);
    }
    var st = saveState(s);
    if (st !== 'same') {
      var sv = document.createElement('i');
      sv.className = 'sv ' + st;
      sv.title = SAVE_WORDS[st];
      sv.setAttribute('role', 'img'); sv.setAttribute('aria-label', SAVE_WORDS[st]);
      d.appendChild(sv);
    }
    var x = document.createElement('span');
    x.className = 'x' + (closeArmed === s ? ' armed' : '');
    x.textContent = '\u00d7';
    x.title = closeArmed === s ? 'Press again to close ' + s.key + ' and lose it' : 'Close this sprite';
    asButton(x, (closeArmed === s ? 'Really close ' : 'Close ') + s.key);
    x.onclick = function (e) { e.stopPropagation(); closeSprite(i); };
    d.appendChild(x);
    d.onclick = function () { selectSprite(i); };
    d.oncontextmenu = function (e) {
      // the list can change under an open menu (kept work arriving, a close), so each
      // item finds its sprite when it is chosen rather than trusting the row number
      var on = function (fn) { return function () { var at = S.sprites.indexOf(s); if (at >= 0) fn(at); }; };
      var items = [{ label: 'Duplicate sprite', act: on(duplicateSprite) }];
      // splitting is for the ones ruled as sheets, adding for the ones that are not:
      // a sheet does not go into another sheet
      if (sheetOf(s)) items.push({ label: 'Split sheet into sprites\u2026', act: on(function (at) { selectSprite(at); openSplitModal(); }) });
      else items.push({ label: 'Add to a sheet\u2026', act: on(function (at) { selectSprite(at); openAddToSheetModal(s); }) });
      items.push('-');
      items.push({ label: closeArmed === s ? 'Close and lose it' : 'Close sprite\u2026', act: on(closeSprite), danger: true });
      openCtx(e, items);
    };
    // sprites rearrange by dragging; the green edge says which side it will land on
    d.draggable = true;
    d.title = 'Drag to reorder the sprites';
    d.ondragstart = function (e) {
      spriteDrag = i;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', 'sprite:' + i); } catch (err) { /* some engines refuse */ }
    };
    d.ondragend = function () { spriteDrag = null; unmarkItems(); };
    d.ondragover = function (e) {
      if (spriteDrag === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      unmarkItems();
      var r = d.getBoundingClientRect();
      d.className += (e.clientY < r.top + r.height / 2) ? ' markT' : ' markB';
    };
    d.ondragleave = function () { if (spriteDrag !== null) unmarkItems(); };
    d.ondrop = function (e) {
      if (spriteDrag === null) return;
      e.preventDefault(); e.stopPropagation();
      var r = d.getBoundingClientRect();
      moveSprite(spriteDrag, i + (e.clientY < r.top + r.height / 2 ? 0 : 1));
      spriteDrag = null;
    };
    list.appendChild(d);
  });
  // the reference picker offers the open sprites by name
  var dl = $('openSprites');
  if (dl) { dl.innerHTML = ''; S.sprites.forEach(function (s) { var o = document.createElement('option'); o.value = s.key; dl.appendChild(o); }); }
  focusBack(list, fk);
}
// closing asks twice, the way Close always has: the first press arms the row's cross.
// The sprite is armed, not the row number, so a reorder in between cannot pass the
// arming on to whichever sprite slid into that row.
var closeArmed = null, closeArmTimer = null;
function closeSprite(i) {
  if (!S.sprites[i]) return;
  if (closeArmed !== S.sprites[i]) {
    closeArmed = S.sprites[i];
    if (closeArmTimer) clearTimeout(closeArmTimer);
    closeArmTimer = setTimeout(function () { closeArmed = null; drawStrip(); }, 4000);
    drawStrip();
    say('Press \u00d7 again to close ' + S.sprites[i].key + ' and lose it', 'bad');
    return;
  }
  if (closeArmTimer) clearTimeout(closeArmTimer);
  closeArmed = null;
  var gone = S.sprites[i].key;
  freshenTiles();   // the ground keeps what it looked like last
  S.sprites.splice(i, 1);
  selectSprite(Math.min(S.si >= i ? S.si - (S.si === i ? 0 : 1) : S.si, S.sprites.length - 1));
  changed();
  say('Closed ' + gone + '. It is not kept any more.', 'good');
}
function drawFrames() {
  var s = spr(), wrap = $('frames'), fk = focusMark(wrap), fka = focusMark($('frameActs'));
  wrap.innerHTML = '';
  wrap.className = frameFocus ? 'kb' : '';
  if (!s) { $('frameActs').innerHTML = ''; return; }
  var unmark = function () {
    Array.prototype.forEach.call(wrap.children, function (n) {
      n.className = String(n.className).replace(/ mark[LR]/g, '');
    });
  };
  s.frames.forEach(function (f, i) {
    var d = document.createElement('div');
    d.className = 'fr' + (i === s.cur ? ' on' : '');
    var c = keptThumb('frame', s, f, groundColour(S.ground), function () {
      var c1 = document.createElement('canvas');
      c1.width = 36; c1.height = 36;
      var cc = c1.getContext('2d');
      cc.imageSmoothingEnabled = false;
      cc.fillStyle = groundColour(S.ground); cc.fillRect(0, 0, 36, 36);
      cc.drawImage(blit(f, s.w, s.h), 0, 0, 36, 36);
      return c1;
    });
    var lab = document.createElement('div');
    lab.textContent = i;
    d.appendChild(c); d.appendChild(lab);
    asButton(d, 'Frame ' + i);
    if (i === s.cur) d.setAttribute('aria-current', 'true');
    d.onclick = function () { dropSelection(); s.cur = i; frameFocus = true; redraw(); };
    d.oncontextmenu = function (e) {
      if (s.cur !== i) { dropSelection(); s.cur = i; frameFocus = true; redraw(); }
      openCtx(e, [
        { label: 'Duplicate frame', act: function () { duplicateFrame(i); } },
        { label: 'Copy frame', act: copyFrame },
        { label: 'Paste after this frame', act: pasteFrame, disabled: !FRAME_CLIP },
        '-',
        { label: 'Duplicate sprite', act: function () { duplicateSprite(S.si); } },
        '-',
        { label: 'Delete frame', act: deleteFrame, danger: true, disabled: s.frames.length < 2 }
      ]);
    };
    // frames rearrange by dragging; the blue edge says which side it will land on
    d.draggable = true;
    d.title = 'Drag to another spot to reorder the frames';
    d.ondragstart = function (e) {
      frameDrag = i;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(i)); } catch (err) { /* some engines refuse */ }
    };
    d.ondragend = function () { frameDrag = null; unmark(); };
    d.ondragover = function (e) {
      if (frameDrag === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      unmark();
      var r = d.getBoundingClientRect();
      d.className += (e.clientX < r.left + r.width / 2) ? ' markL' : ' markR';
    };
    d.ondragleave = function () { if (frameDrag !== null) unmark(); };
    d.ondrop = function (e) {
      if (frameDrag === null) return;
      e.preventDefault(); e.stopPropagation();
      var r = d.getBoundingClientRect();
      var to = i + (e.clientX < r.left + r.width / 2 ? 0 : 1);
      moveFrame(frameDrag, to);
      frameDrag = null;
    };
    wrap.appendChild(d);
  });
  // the frame buttons: an icon each, drawn inline, with the word under it
  var ICON = {
    add: '<path d="M5 12h14M12 5v14"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 13h6M9 17h4"/>',
    del: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
    file: '<path d="M16 5h6M19 2v6M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5M21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/><circle cx="9" cy="9" r="2"/>'
  };
  // the buttons live beside the strip, not in it, so a long strip scrolls and they stay
  var acts = $('frameActs');
  acts.innerHTML = '';
  var gap = document.createElement('div'); gap.className = 'fgap'; acts.appendChild(gap);
  var mk = function (kind, label, fn, title) {
    var b = document.createElement('button');
    b.className = 'fbtn ' + kind;
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[kind] + '</svg><span></span>';
    b.lastChild.textContent = label;
    b.setAttribute('aria-label', label);   // the word goes when the row is tight; the name stays
    b.onclick = fn; b.title = title;
    acts.appendChild(b);
  };
  mk('add', 'Add', function () { dropSelection(); s.frames.push(blank(s.w, s.h)); s.cur = s.frames.length - 1; commit(); }, 'Add a blank frame after the last');
  mk('copy', 'Copy', copyFrame, 'Copy this frame, to paste here or into another sprite. Cmd+C with a frame clicked does this too.');
  mk('paste', 'Paste', pasteFrame, 'Put the copied frame after this one. Cmd+V with a frame clicked does this too.');
  var pasteBtn = acts.querySelector('.fbtn.paste');
  if (pasteBtn) pasteBtn.disabled = !FRAME_CLIP;
  mk('del', 'Delete', deleteFrame, 'Delete this frame. Backspace with a frame clicked does this too.');
  mk('file', 'From file', function () { $('fileFrame').click(); }, 'Load a PNG as another frame of this sprite');
  fitStagebar();
  focusBack(wrap, fk); focusBack(acts, fka);
}
// the frames row is laid out for a wide window. Measured with the words on, and when
// they do not fit the row goes tight: icons only, and a scroll for anything still over
function fitStagebar() {
  var sb = $('stagebar');
  if (sb.style.display === 'none') return;
  sb.classList.remove('tight');
  if (sb.scrollWidth > sb.clientWidth + 1) sb.classList.add('tight');
}

// a right click on a frame or a sprite opens a short menu of what can be done to it
function openCtx(e, items) {
  e.preventDefault(); e.stopPropagation();
  var m = $('ctxMenu');
  m.innerHTML = '';
  items.forEach(function (it) {
    if (it === '-') { var d = document.createElement('div'); d.className = 'sep'; m.appendChild(d); return; }
    var b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.className = 'danger';
    if (it.disabled) b.disabled = true;
    b.onclick = function (ev) { ev.stopPropagation(); closeCtx(); it.act(); };
    m.appendChild(b);
  });
  m.className = 'panel show';
  // keep it on screen
  var w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(e.clientX, window.innerWidth - w - 6) + 'px';
  m.style.top = Math.min(e.clientY, window.innerHeight - h - 6) + 'px';
  // opened from the keyboard (the menu key on a focused row), the keys go into the menu
  var go = m.querySelector('button:not(:disabled)');
  if (go) go.focus();
}
// emptied as it closes: its items close over the sprite they were for, closed or not
function closeCtx() { $('ctxMenu').className = 'panel'; $('ctxMenu').innerHTML = ''; }
function duplicateFrame(i) {
  var s = spr(); if (!s || !s.frames[i]) return;   // a menu can outlive the frame it was opened on
  dropSelection();
  s.frames.splice(i + 1, 0, s.frames[i].slice());
  s.cur = i + 1;
  commit();
  say('Frame ' + i + ' duplicated as frame ' + (i + 1), 'good');
}
function duplicateSprite(i) {
  var src = S.sprites[i]; if (!src) return;
  var taken = {}; S.sprites.forEach(function (x) { taken[x.key] = 1; });
  var key = cleanName(src.key + '-copy') || 'sprite-copy', n = 2;
  while (taken[key]) key = cleanName(src.key + '-copy' + n++);
  var c = makeSprite(key, src.w, src.h, src.frames.map(function (f) { return f.slice(); }), src.family);
  c.dest = src.dest || null;   // a copy saves beside its original, under its own name
  c.tilePitch = src.tilePitch;
  if (sheetOf(src)) c.sheet = { cw: src.sheet.cw, ch: src.sheet.ch, gap: src.sheet.gap, ox: src.sheet.ox, oy: src.sheet.oy };
  // the rest of what is kept with a sprite comes along too, so the copy is the same thing
  if (src.cellPitch) c.cellPitch = src.cellPitch;
  if (src.board && src.board.cols) c.board = { cols: src.board.cols, rows: src.board.rows, cells: (src.board.cells || []).map(function (x) { return x ? { cx: x.cx, cy: x.cy } : null; }) };
  freshHistory(c);
  S.sprites.splice(i + 1, 0, c);
  selectSprite(i + 1);
  changed();
  say('Duplicated ' + src.key + ' as ' + key + '. Rename it before saving.', 'good');
}
// a row let go of outside its list: nothing moves. Says whether there was one
function dropRow() {
  if (frameDrag === null && spriteDrag === null) return false;
  frameDrag = spriteDrag = null;
  drawFrames(); drawStrip();
  return true;
}
function leaveFrames() { if (frameFocus) { frameFocus = false; $('frames').className = ''; } }
var frameDrag = null;   // the frame being dragged along the row, by index
var FRAME_CLIP = null;  // one copied frame, for pasting here or into another sprite; `after`
                        // is the box CLIP of the moment, so Cmd+V can tell which came last
var frameFocus = false; // a frame tile was clicked last, so copy and paste keys mean frames
function copyFrame() {
  var s = spr(); if (!s) return;
  FRAME_CLIP = { w: s.w, h: s.h, px: s.frames[s.cur].slice(), from: s.key, n: s.cur, after: CLIP };
  drawFrames();
  say('Copied frame ' + s.cur + '. Paste puts it after the current frame, here or in another sprite of the same size.', 'good');
}
function pasteFrame() {
  var s = spr(); if (!s) return;
  if (!FRAME_CLIP) { say('Nothing copied yet. Copy a frame first.', 'bad'); return; }
  if (FRAME_CLIP.w !== s.w || FRAME_CLIP.h !== s.h) {
    say('That frame is ' + FRAME_CLIP.w + ' by ' + FRAME_CLIP.h + ' and this sprite is ' + s.w + ' by ' + s.h + '. Sizes have to match.', 'bad');
    return;
  }
  // a cut frame put back into its own sprite is the same frame moved, so its file comes too
  var put = FRAME_CLIP.px.slice();
  if (FRAME_CLIP.of === s && !s.frames.some(function (f) { return f.file === FRAME_CLIP.file; })) sameFile(put, FRAME_CLIP);
  dropSelection(); s.frames.splice(s.cur + 1, 0, put); s.cur++; commit();
  say('Pasted after frame ' + (s.cur - 1) + (FRAME_CLIP.from !== s.key ? ', from ' + FRAME_CLIP.from : ''), 'good');
}
function deleteFrame() {
  var s = spr(); if (!s) return;
  if (s.frames.length < 2) { say('A sprite needs at least one frame', 'bad'); return; }
  var was = s.cur;
  dropSelection(); s.frames.splice(s.cur, 1); s.cur = Math.min(s.cur, s.frames.length - 1); commit();
  say('Deleted frame ' + was + '. Undo brings it back.', 'good');
}
function cutFrame() {
  var s = spr(); if (!s) return;
  if (s.frames.length < 2) { say('A sprite needs at least one frame. Copied it instead.', 'bad'); copyFrame(); return; }
  FRAME_CLIP = { w: s.w, h: s.h, px: s.frames[s.cur].slice(), from: s.key, n: s.cur, after: CLIP, file: s.frames[s.cur].file, of: s };
  var was = s.cur;
  dropSelection(); s.frames.splice(s.cur, 1); s.cur = Math.min(s.cur, s.frames.length - 1); commit();
  say('Cut frame ' + was + '. Paste puts it back after the current frame, here or in another sprite.', 'good');
}
function moveFrame(from, to) {
  var s = spr(); if (!s) return;
  if (from === to || from + 1 === to) { drawFrames(); return; }   // dropped where it already sits
  dropSelection();
  var f = s.frames.splice(from, 1)[0];
  if (to > from) to--;
  s.frames.splice(to, 0, f);
  s.cur = to;
  commit();
  say('Frame moved to spot ' + to + '. The numbers follow the new order.', 'good');
}

// the list handed back is the cache itself, shared by the checks and the palette until
// the sprite changes: read it, count it, copy it, never change it. `stats`, when given, is
// every frame's frameStats read a moment ago by the caller, with nothing drawn since
function colourList(s, which, stats) {
  if (isHeavy(s) && !deepCheck) return [];
  var rev = s._rev || 0;
  if (!s._colCache || s._colRev !== rev) { s._colCache = {}; s._colRev = rev; }
  var key = which + ':' + (which === 'all' ? '' : s.cur);
  if (s._colCache[key]) return s._colCache[key];
  // added up frame by frame in frame order, each frame's colours in the order they first
  // turn up: the same order one pass over all the frames met them in, so the sort (which
  // keeps ties in that order) hands back exactly the list it always did
  var m = new Map();
  var ids = which === 'all' ? s.frames.map(function (_, i) { return i; }) : [s.cur];
  ids.forEach(function (fi) {
    var st = stats ? stats[fi] : frameStats(s, fi);
    for (var j = 0; j < st.keys.length; j++) m.set(st.keys[j], (m.get(st.keys[j]) || 0) + st.counts[j]);
  });
  var out = Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; })
    .map(function (e) { return [(e[0] >> 16) & 255, (e[0] >> 8) & 255, e[0] & 255]; });
  s._colCache[key] = out;
  return out;
}
function drawPalette() {
  var p = $('palette'), s = spr(), fk = focusMark(p);
  p.innerHTML = '';
  // a copy: the current colour goes on the front of this one, and putting it on the
  // cached list counted every colour you ever picked as one the sprite uses
  var cols = s ? colourList(s, 'all').slice() : [];
  var cur = rgb2hex(S.color);
  var seen = {};
  cols.forEach(function (c) { seen[rgb2hex(c)] = 1; });
  if (!seen[cur]) cols.unshift(S.color.slice());
  var shown = cols.slice(0, PAL_MAX);
  shown.forEach(function (c) {
    var h = rgb2hex(c);
    var d = document.createElement('div');
    d.className = 'sw' + (h === cur ? ' on' : '');
    d.style.background = h;
    d.title = h;
    d.innerHTML = '<i></i>';
    asButton(d, 'Draw with ' + h);
    if (h === cur) d.setAttribute('aria-pressed', 'true');
    d.onclick = function () { setColor(c); };
    p.appendChild(d);
  });
  focusBack(p, fk);
  $('palHint').textContent = s && cols.length > PAL_MAX ? 'The ' + PAL_MAX + ' most used of ' + cols.length + '.' : '';
  $('palHint').style.display = $('palHint').textContent ? '' : 'none';
}

function bottomRowPainted(s, f) {
  for (var x = 0; x < s.w; x++) if (f[((s.h - 1) * s.w + x) * 4 + 3] >= 128) return true;
  return false;
}
function countSoft(s) {
  var n = 0;
  for (var i = 0; i < s.frames.length; i++) n += frameStats(s, i).soft;
  return n;
}
// What the checks and the palette count, one frame at a time: its colours with how often
// each is used (in the order they first turn up), its part see-through pixels, whether it
// has any ink and any clear. On a big picture the checks read every frame whole several
// times over, which was 150 ms after every stroke on eight 1000 by 2000 frames, though a
// stroke changes one frame. So each frame's count is kept against the history step's copy
// of that frame, and used again while the frame is still byte for byte that copy.
// Why that cannot go stale: nothing writes into a step's copies (see snapshot), so the copy
// still holds exactly the pixels that were counted; the count is handed back only after
// samePixels has found the frame on the canvas identical to it. A frame that differs from
// the step, a stroke still held, a paste floating, is counted afresh and not kept.
// Holding one count a frame, against the step on screen, keeps this to one frame's worth.
function countFrame(f) {
  var m = new Map(), soft = 0, ink = false, clear = false, last = -1, run = 0;
  for (var i = 0; i < f.length; i += 4) {
    var a = f[i + 3];
    if (a === 0) clear = true; else if (a !== 255) soft++;
    if (a < 128) continue;
    ink = true;
    var k = (f[i] << 16) | (f[i + 1] << 8) | f[i + 2];
    // pixel art runs one colour along a row, so the map is only visited when it changes;
    // a colour goes in the map the first time it is seen, which keeps the order
    if (k === last) { run++; continue; }
    if (run) m.set(last, m.get(last) + run);
    if (!m.has(k)) m.set(k, 0);
    last = k; run = 1;
  }
  if (run) m.set(last, m.get(last) + run);
  var keys = new Int32Array(m.size), counts = new Uint32Array(m.size), j = 0;
  m.forEach(function (v, key) { keys[j] = key; counts[j] = v; j++; });
  return { keys: keys, counts: counts, soft: soft, ink: ink, clear: clear };
}
function frameStats(s, i) {
  var f = s.frames[i], step = s.hist && s.hist[s.hi], held = step && step.frames[i];
  var c = s._fst || (s._fst = []);
  if (c.length > s.frames.length) c.length = s.frames.length;
  var same = !!held && samePacked(f, s.w, s.h, held);
  if (same && c[i] && c[i].held === held) return c[i].st;
  var st = countFrame(f);
  c[i] = same ? { held: held, st: st } : null;
  return st;
}

