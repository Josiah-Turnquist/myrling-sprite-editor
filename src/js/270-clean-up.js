// ---------- Clean up AI art ----------
// The dialog for deslopRead and deslopMake: each picture is read once, and its versions are
// made again whenever the size or the colour limit changes. AI = { items, bad, full }, where each
// item is { name, read, made, pick }.
var AI = null, aiTimer = null;
function aiOpen() { return $('aiModal').className === 'show'; }
function closeAi() { $('aiModal').className = ''; AI = null; $('aiList').innerHTML = ''; }
function cancelAi() { closeAi(); say('Nothing was opened'); }
function aiNum(id, lo, hi, d) { var v = parseInt($(id).value, 10); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); }
function aiSize() { return aiNum('aiSize', 4, 256, 16); }
var AI_MOST = 24;   // pictures at once: each is read whole, and a big one is a lot of memory
function openAi(files) {
  closeAddMenu();
  var list = Array.prototype.filter.call(files, function (f) { return /\.(png|jpe?g|webp|gif)$/i.test(f.name) || /^image\//.test(f.type); });
  if (!list.length) { say('No pictures there. PNG, JPEG, WebP and GIF can be cleaned up.', 'bad'); return; }
  var over = Math.max(0, list.length - AI_MOST);
  list = list.slice(0, AI_MOST);
  say('Reading…');
  // one at a time, so only one big picture is in memory at once; only its reading is kept
  var got = [];
  list.reduce(function (p, f) {
    return p.then(function () {
      return readPixels(f).then(function (d) { got.push({ name: baseName(f.name), read: deslopRead(d), pick: 0 }); },
        function (err) { got.push({ name: f.name, bad: /^too-big/.test(err && err.message) ? f.name + ' is more than ' + MAX_SIDE + ' pixels across' : f.name + ' could not be read' }); });
    });
  }, Promise.resolve()).then(function () {
    var good = got.filter(function (g) { return !g.bad; }), bad = got.filter(function (g) { return g.bad; }).map(function (g) { return g.bad; });
    if (over) bad.push(over + ' more were left out: ' + AI_MOST + ' at a time');
    if (!good.length) { say(bad.join('. '), 'bad'); return; }
    showAi(good, bad, null);
  });
}
// `full` opens the same pictures as they are, for when the clean up was offered, not asked for
function showAi(items, bad, full) {
  AI = { items: items, bad: bad, full: full };
  $('aiHow').style.display = items.length > 1 ? '' : 'none';
  $('aiWhy').style.display = $('bAiFull').style.display = full ? '' : 'none';
  $('aiWhy').textContent = (items.length > 1 ? 'These look like small pixel art drawn big.' : 'This looks like small pixel art drawn big.') +
    ' Open the small version, or open ' + (items.length > 1 ? 'them' : 'it') + ' at full size.';
  drawAi();
  $('aiModal').className = 'show';
  $('bAiGo').focus();
  say(bad.length ? bad.join('. ') : '', bad.length ? 'bad' : '');
}
function drawAi() {
  if (!AI) return;
  var size = aiSize(), most = aiNum('aiMost', 2, 64, 16), box = $('aiList');
  box.innerHTML = '';
  AI.items.forEach(function (it) {
    it.made = deslopMake(it.read, size, most);
    if (!it.made || it.pick >= it.made.picks.length) it.pick = 0;
    var row = document.createElement('div'), b = document.createElement('b'), note = document.createElement('div');
    row.className = 'airow';
    b.textContent = it.name; b.title = it.name;
    note.className = 'hint';
    var r = it.read, m = it.made, words = [];
    if (!m) words.push('Nothing is left once the backdrop is off.');
    else {
      words.push(r.block
        ? 'A ' + r.w + ' × ' + r.h + ' picture drawn in blocks of about ' + Math.round(r.block) + ' pixels, so the drawing is ' + m.drawing.w + ' × ' + m.drawing.h + '.'
        : 'Not enlarged: the drawing is ' + m.drawing.w + ' × ' + m.drawing.h + '.');
      if (r.backdrop === 'backdrop') words.push('Its plain backdrop is taken off.');
      if (r.backdrop === 'frame') words.push('The border round it is cut off.');
      words.push(m.colours + ' colours' + (m.colours < r.colours ? ', from ' + r.colours : '') + '.');
      words.push(m.shrunk ? 'Shrunk to ' + m.w + ' × ' + m.h + ' in ' + m.picks.length + (m.picks.length === 1 ? ' way.' : ' ways. The first is closest to the drawing.')
        : 'It fits ' + size + ' × ' + size + ' as it is.');
    }
    note.textContent = words.join(' ');
    row.appendChild(b); row.appendChild(note);
    if (m) {
      var picks = document.createElement('div');
      picks.className = 'aipicks';
      m.picks.forEach(function (px, i) {
        var btn = document.createElement('button'), c = document.createElement('canvas');
        c.width = size; c.height = size;
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), size, size), 0, 0);
        btn.className = i === it.pick ? 'on' : '';
        btn.title = i === 0 && m.picks.length > 1 ? 'Closest to the drawing' : 'Use this one';
        btn.appendChild(c);
        if (m.picks.length > 1) { var t = document.createElement('span'); t.textContent = i === 0 ? 'Closest' : 'Or this'; btn.appendChild(t); }
        btn.onclick = function () {
          it.pick = i;
          Array.prototype.forEach.call(picks.children, function (x, j) { x.className = j === i ? 'on' : ''; });
        };
        picks.appendChild(btn);
      });
      row.appendChild(picks);
    }
    box.appendChild(row);
  });
  drawAiGo();
}
function aiFrames() { var r = document.querySelector('input[name="aiHow"]:checked'); return AI && AI.items.length > 1 && r && r.value === 'frames'; }
function drawAiGo() {
  var n = AI ? AI.items.filter(function (it) { return it.made; }).length : 0;
  $('bAiGo').disabled = !n;
  $('bAiGo').textContent = aiFrames() ? 'Open 1 sprite with ' + n + ' frames' : 'Open ' + n + (n === 1 ? ' sprite' : ' sprites');
}
$('bAiOpen').onclick = function () { closeAddMenu(); $('aiFile').click(); };
$('aiFile').onchange = function (e) {
  var list = Array.prototype.slice.call(e.target.files);
  e.target.value = '';
  if (list.length) openAi(list);
};
$('aiSize').oninput = $('aiMost').oninput = function () {
  clearTimeout(aiTimer);
  aiTimer = setTimeout(drawAi, 200);
};
Array.prototype.forEach.call(document.querySelectorAll('input[name="aiHow"]'), function (r) { r.onchange = drawAiGo; });
$('bAiGo').onclick = function () {
  if (!AI) return;
  var size = aiSize(), items = AI.items.filter(function (it) { return it.made; }), at = S.sprites.length, typed = cleanName($('family').value);
  if (!items.length) return;
  var px = function (it) { return new Uint8ClampedArray(it.made.picks[it.pick]); };
  var add = function (s) { defaultDest(s); S.sprites.push(s); };
  if (aiFrames()) add(makeSprite(freeKey(items[0].name, 'sprite'), size, size, items.map(px), typed));
  else items.forEach(function (it) { add(makeSprite(freeKey(it.name, 'sprite'), size, size, [px(it)], typed)); });
  closeAi();
  var made = S.sprites.length - at;
  selectSprite(S.sprites.length - 1);
  scheduleSave();
  say('Opened ' + made + (made === 1 ? ' sprite' : ' sprites') + ', ' + size + ' × ' + size +
    (spr().frames.length > 1 ? ' with ' + spr().frames.length + ' frames' : '') +
    (spr().dest ? '. Save puts it in ' + spr().dest.label : ''), 'good');
};
$('bAiFull').onclick = function () { var f = AI && AI.full; closeAi(); if (f) f(); };
$('bAiClose').onclick = cancelAi;
$('aiModal').onclick = function (e) { if (e.target === this) cancelAi(); };
// Opening the files of a sprite that is already here but has lost its link to them gives
// the link back rather than opening a second one. One that was never from files is only
// taken for theirs when it is the same picture; one that was keeps the edits it has, and
// any frames added to it.
function takeLinks(s, among) {
  if (!s.handles.length || s.handles.length !== s.frames.length) return null;
  var fits = among.filter(function (x) { return !x.handles.length && !x.dest && x.key === s.key && x.w === s.w && x.h === s.h && x.frames.length >= s.frames.length; });
  var same = function (x) { return x.frames.length === s.frames.length && x.frames.every(function (f, i) { return samePixels(f, s.frames[i]); }); };
  var old = fits.filter(same)[0], kept = !old;
  if (!old) old = fits.filter(function (x) { return x.opened; })[0];
  if (!old) return null;
  old.handles = s.handles; old.opened = true;
  old.fileKey = s.fileKey; old.keepNames = s.keepNames; old.places = s.places;
  old.frames.forEach(function (f, i) { f.file = s.frames[i] ? s.frames[i].file : ''; });
  old.hist.forEach(function (h) { h.files = h.frames.map(function (f, i) { return s.frames[i] && s.frames[i].file || ''; }); });
  if (kept) old.disk = null; else markDisk(old, 0, s.handles[0].dir);
  return { s: old, kept: kept };
}
function openGroups(groups, got) {
  var linked = [], here = S.sprites.slice(), already = {}, odd = 0, renumbered = [], ruled = [], again = [], wrote = {}, clash = false, at = S.sprites.length;
  S.sprites.forEach(function (x) { already[x.key] = 1; });
  var typed = cleanName($('family').value);
  groups.forEach(function (g) {
    var first = g.items[0], key = cleanName(g.key) || 'sprite';
    if (g.gaps) renumbered.push(key);
    if (g.odd) odd++;
    // files that are just what this sprite would write need no remembering
    var plain = g.seq && g.items.every(function (d, i) { return d.file === key + '-' + i + '.png'; });
    if (!g.seq) g.items.forEach(function (d) {
      d.px.file = d.file;
      if (!g.keep) return;
      if (wrote[d.file]) clash = true;
      wrote[d.file] = 1;
    });
    var s = makeSprite(key, first.w, first.h, g.items.map(function (d) { return d.px; }), familyOf(first) || typed);
    if (!plain) { s.fileKey = key; s.keepNames = !!g.keep; if (g.seq) s.places = g.items.map(function (d) { return d.file; }); }
    s.opened = true;   // from files, so its tiles can be found by their names another day
    s.bytes = g.items.map(function (d) { return d.size || 0; });   // the size of each file as it arrived
    s.handles = g.items.map(function (d) { return d.handle; }).filter(Boolean);  // the files themselves, for Save over
    if (s.handles.length) rememberPlace(s.handles[0], null, s.handles[0].dir || '');
    var back = takeLinks(s, here);
    if (back) { linked.push(back); return; }
    if (already[key]) again.push(key);
    var rd = autoRule(s);   // a terrain PNG, or one that reads as a grid, arrives ruled
    if (rd) ruled.push(rd);
    markDisk(s, 0, s.handles.length ? s.handles[0].dir : '');
    S.sprites.push(s);
  });
  var made = S.sprites.length - at;
  selectSprite(made ? S.sprites.length - 1 : S.sprites.indexOf(linked[linked.length - 1].s));
  var msg = made ? 'Opened ' + made + (made === 1 ? ' sprite' : ' sprites') : '';
  if (linked.length) {
    var edits = linked.filter(function (x) { return x.kept; }).map(function (x) { return x.s.key; });
    msg += (made ? '. ' : '') + 'Linked ' + linked.length + (linked.length === 1 ? ' sprite that was' : ' sprites that were') + ' already here to ' + (linked.length === 1 ? 'its files' : 'their files');
    if (edits.length) msg += '. Kept your version of ' + someOf(edits) + ', which is different from the file. Save writes yours over it';
  }
  if (made === 1 && spr().frames.length > 1) msg += ' with ' + spr().frames.length + ' frames';
  if (odd) msg += ', ' + odd + ' put aside because the sizes did not match';
  if (renumbered.length) msg += '. Frames of ' + someOf(renumbered) + ' were renumbered from 0, which is what the packer needs';
  if (ruled.length === 1) {
    msg += '. Ruled as a sheet of ' + ruled[0].cols + ' × ' + ruled[0].rows + ' cells of ' + ruled[0].n +
      ' px. Change it under Tilesheet grid.';
  } else if (ruled.length) {
    msg += '. ' + ruled.length + ' of them were ruled as sheets; change that under Tilesheet grid.';
  }
  // two sprites of one name save into the same files, so the second must not be a surprise
  if (again.length) msg += '. ' + someOf(again) + (again.length > 1 ? ' were' : ' was') + ' already open, so there are two now and saving either writes the same files';
  if (clash) msg += '. Some of them hold files of the same names, so save those into different folders';
  if (got.bad.length) msg += '. Could not read ' + someOf(got.bad);
  if (got.skipped) msg += '. ' + got.skipped + ' file(s) were not PNGs';
  if (got.enlarged) msg += '. ' + got.enlarged + (got.enlarged === 1 ? ' looks' : ' look') + ' like small pixel art drawn big: Clean up AI art in the + menu shrinks ' + (got.enlarged === 1 ? 'it' : 'them');
  say(msg, got.bad.length || again.length ? 'bad' : 'good');
  checkAlpha();
  scheduleSave();
}
// more frames for a sprite that is open, from the From file button or a drop on its row
function addFiles(s, files) {
  readAll(files).then(function (got) { got.good.sort(function (a, b) { return a.dir.localeCompare(b.dir) || inOrder(a, b); }); addPictures(s, got); });
}
function addPictures(s, got) {
  // the files take a moment; the sprite they were asked for may be closed by now, or not
  // the one on screen, and they go to it either way or nowhere
  if (S.sprites.indexOf(s) < 0) { say('That sprite was closed before the file came in', 'bad'); return; }
  var wrong = [], was = s.frames.length;
  // a paste or a move still floating over the sprite is set down first, as its own step
  if (drag && drag.s === s) endDrag();
  if (lift && lift.s === s) dropSelection();
  got.good.forEach(function (d) {
    if (d.w !== s.w || d.h !== s.h) { wrong.push(d.w + 'x' + d.h); return; }
    s.frames.push(d.px);
  });
  var n = s.frames.length - was;
  if (n) {
    if (s === spr()) dropSelection();   // the box was drawn on the frame being left
    s.cur = s.frames.length - 1;
  }
  commit(s); checkAlpha(); redraw();
  var msg = 'Added ' + n + (n === 1 ? ' frame' : ' frames') + ' to ' + s.key;
  if (wrong.length) msg += '. ' + wrong.length + (wrong.length === 1 ? ' was' : ' were') + ' a different size (' + someOf(wrong) + ') and skipped';
  if (got.bad.length) msg += '. Could not read ' + someOf(got.bad);
  say(msg, (wrong.length || got.bad.length || !n) ? 'bad' : 'good');
}
function checkAlpha() {
  var s = spr();
  var bar = $('alphabar');
  if (!s) { bar.className = ''; return; }
  if (isHeavy(s) && !deepCheck) { bar.className = ''; return; }
  var n = hardOn() ? countSoft(s) : 0;
  if (!n || s.softDismissed) { bar.className = ''; return; }
  $('alphaText').textContent = 'This sprite has ' + n + ' pixels that are only part see-through. ' +
    'The game needs every pixel fully solid or fully clear, so it will refuse this as it is.';
  bar.className = 'show';
}
function snapAlpha() {
  var s = spr(); if (!s) return;
  var n = 0;
  s.frames.forEach(function (f) {
    for (var i = 3; i < f.length; i += 4) {
      if (f[i] === 0 || f[i] === 255) continue;
      n++;
      if (f[i] >= 128) { f[i] = 255; }
      else { f[i - 3] = 0; f[i - 2] = 0; f[i - 1] = 0; f[i] = 0; }
    }
  });
  commit(); checkAlpha(); redraw();
  say('Snapped ' + n + ' pixels to solid or clear', 'good');
}

function selectSprite(i) {
  // terrain opens tiled, a creature opens beside its fellows, unless you have said otherwise
  if (!UI.pvModeSet) {
    var next = S.sprites[i];
    if (next) UI.pvMode = next.family === 'terrain' ? 'tile' : 'cast';
  }
  // a paste or a move still floating is set down in the sprite being left, as a step of
  // its own; dropping it quietly left it in the pixels but out of the history
  dropSelection();
  S.si = (i >= 0 && i < S.sprites.length) ? i : (S.sprites.length ? Math.max(0, Math.min(i, S.sprites.length - 1)) : -1);
  var s = spr();
  if (s) { $('key').value = s.key; $('key').title = s.key; $('family').value = s.family; s.softDismissed = false; }
  else $('key').value = '';   // no sprite, no name: the path bar should not name a ghost
  if (s && sheetOf(s)) lastSheet = s;
  else if (S.sprites.indexOf(lastSheet) < 0) lastSheet = null;   // a closed sheet is not held on to
  setPlaying(false);
  checkAlpha();
  // show the stage first so Fit can measure it, and pick zoom BEFORE the first
  // paint — a 1000 px sprite at the default 16× zoom is what locked the page.
  if (s) {
    $('empty').style.display = 'none';
    $('canvasHost').style.display = 'block';
    $('stagebar').style.display = 'flex';
    $('frames').style.display = 'flex';
    $('framesHd').style.display = 'block';
    $('canvasWrap').scrollLeft = 0;
    $('canvasWrap').scrollTop = 0;
    fitZoom();
  }
  redraw();
}
function fitZoom() {
  var s = spr(); if (!s) return;
  var cs = window.getComputedStyle($('canvasWrap'));
  var box = $('canvasWrap').clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 24;
  var boxw = $('canvasWrap').clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 24;
  var z = (box >= 8 && boxw >= 8) ? Math.floor(Math.min(box / s.h, boxw / s.w)) : 0;
  S.zoom = Math.max(1, Math.min(MAX_ZOOM, z || (Math.max(s.w, s.h) <= 64 ? 16 : 1)));
  $('canvasWrap').scrollLeft = 0;
  $('canvasWrap').scrollTop = 0;
}

