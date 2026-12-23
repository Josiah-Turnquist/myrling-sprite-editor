// =====================================================================================
// Keeping work. Everything open is written into this browser after every change, and
// comes back next time the page opens. Undo history is NOT kept: a stale undo stack is
// worse than none. The panel bottom left always says what is being held and when it was
// written, and clears it in one press.
// =====================================================================================
var STORE_KEY = 'eldermyr-sprite-editor-v1';   // pre-rename key, kept so no one's work is orphaned
function storageOK() {
  try {
    var probe = STORE_KEY + '-probe';
    window.localStorage.setItem(probe, '1');
    var back = window.localStorage.getItem(probe) === '1';
    window.localStorage.removeItem(probe);
    if (!back) { S.store.why = 'This browser accepted it and then gave nothing back.'; return false; }
    return true;
  } catch (e) {
    S.store.why = 'This browser will not let the page keep anything (' + (e && e.name || 'blocked') + ').';
    return false;
  }
}
// The stored copy keeps the picture EXACTLY as it is on screen, part see-through pixels
// and all. Storing the snapped copy would quietly fix a soft-edged file behind your back
// the next time the page opened, and the whole point of the bar at the top is that you
// decide when that happens.
function rawCanvas(s, i) {
  var c = document.createElement('canvas');
  c.width = s.w; c.height = s.h;
  var cc = c.getContext('2d');
  var id = cc.createImageData(s.w, s.h);
  id.data.set(s.frames[i]);
  cc.putImageData(id, 0, 0);
  return c;
}
function frameDataURI(s, i) { return rawCanvas(s, i).toDataURL('image/png'); }
var saveTimer = null;
function scheduleSave() {
  if (!S.store.on || S.store.stuck) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveStore, 500);
}
var KEEP_PX = 1 << 20;   // about a 1024 by 1024 frame; past this the browser store cannot hold it
// Every change writes the whole store, but a stroke only changes one frame. Encoding a
// PNG is the slow part, so each frame's last encoding is held against a hash of its
// pixels and reused while they are the same. Keyed on the pixels, not on any counter,
// so nothing that forgets to say it changed a frame can make a stale copy get kept.
function frameHash(s, f) {
  if (f.byteOffset & 3) return null;
  var u = new Uint32Array(f.buffer, f.byteOffset, f.length >> 2), a = 2166136261, b = 5381, v;
  for (var i = 0; i < u.length; i++) { v = u[i]; a = Math.imul(a ^ v, 16777619); b = (Math.imul(b, 33) + v) | 0; }
  return s.w + 'x' + s.h + ':' + a + ':' + b;
}
function keptURI(s, i) {
  var c = s._kept || (s._kept = []), k = frameHash(s, s.frames[i]);
  if (k && c[i] && c[i].k === k) return c[i].u;
  c[i] = { k: k, u: frameDataURI(s, i) };
  return c[i].u;
}
var restoring = false;   // while kept work is coming back, writing now would drop it
function saveStore() {
  if (!S.store.on) return;
  // a kept copy this version cannot read stays as it is until Forget all or Keep mine
  // instead says otherwise; writing over it at the next stroke was losing it unasked
  if (S.store.stuck) { saveTimer = null; drawKept(); return; }
  if (restoring) { saveTimer = setTimeout(saveStore, 500); return; }
  freshenTiles();
  saveTimer = null;
  var kept = [], skipped = [];
  S.sprites.forEach(function (s) { (s.w * s.h > KEEP_PX ? skipped : kept).push(s); });
  var payload = {
    v: 1, at: Date.now(), si: Math.max(0, kept.indexOf(spr())),
    sprites: kept.map(function (s) {
      var frames = s.frames.map(function (_, i) { return keptURI(s, i); });
      s._kept.length = frames.length;   // a deleted frame's copy goes with it
      return {
        key: s.key, family: s.family, w: s.w, h: s.h, bytes: s.bytes || [],
        tilePitch: s.tilePitch || 0, sheet: sheetOf(s) || null,
        cellPitch: s.cellPitch || 0, cur: s.cur || 0,
        tid: s.tid || '', opened: !!s.opened,
        // false rather than null: a copy kept before this was tracked has null or nothing
        disk: saveState(s) === 'no' ? false : { at: s.disk.at, place: s.disk.place },
        links: linksOf(s), destWrote: s.destWrote || null, places: s.places || null,
        files: s.fileKey ? s.frames.map(function (f) { return f.file || ''; }) : null, fileKey: s.fileKey || '', keep: !!s.keepNames,
        sheetCur: s.sheetCur ? { cx: s.sheetCur.cx, cy: s.sheetCur.cy } : null,
        board: s.board && s.board.cols ? { cols: s.board.cols, rows: s.board.rows, cells: (s.board.cells || []).map(function (c) { return c ? { cx: c.cx, cy: c.cy } : null; }) } : null,
        frames: frames
      };
    })
  };
  var text = JSON.stringify(payload);
  try {
    // the sprites come first. When the browser is full, see whether they fit with the
    // PixelLab history out of the way altogether: if not (one sprite is simply too big),
    // the history goes back untouched rather than being thrown away for nothing. If they
    // do, the history takes back whatever room is left, oldest images out first.
    try { window.localStorage.setItem(STORE_KEY, text); }
    catch (full) {
      var hist = null;
      try { hist = window.localStorage.getItem(PL_HIST_KEY); } catch (e) { /* none to move */ }
      if (!hist) throw full;
      try { window.localStorage.removeItem(PL_HIST_KEY); window.localStorage.setItem(STORE_KEY, text); }
      catch (still) {
        try { window.localStorage.setItem(PL_HIST_KEY, hist); } catch (e) { /* it fitted a moment ago */ }
        throw still;
      }
      plSaveHist();
    }
    S.store.at = payload.at; S.store.bytes = text.length;
    S.store.why = skipped.length
      ? skipped.map(function (s) { return s.key; }).join(', ') + ' ' + (skipped.length > 1 ? 'are' : 'is') +
        ' too big to keep in this browser. Save or export ' + (skipped.length > 1 ? 'them' : 'it') + ' to files; the rest is kept.'
      : '';
  } catch (e) {
    S.store.why = 'There is no room left in this browser to keep it. Export what matters.';
    say('Could not keep this in the browser, there is no room. Export it.', 'bad');
  }
  drawKept();
}
function loadStore() {
  if (location.hash === '#forget') {
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* nothing to do */ }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* keep the hash if the browser refuses */ }
    S.store.at = 0; S.store.bytes = 0; S.store.why = '';
    drawKept();
    say('Started empty. Whatever was kept has been forgotten.', 'good');
    return;
  }
  if (!S.store.on) { drawKept(); return; }
  var text = null;
  try { text = window.localStorage.getItem(STORE_KEY); } catch (e) { text = null; }
  if (!text) { drawKept(); return; }
  var data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  if (!data || data.v !== 1 || !Array.isArray(data.sprites)) {
    // do not throw away something that cannot be read: say so, keep nothing over it,
    // and let it be cleared by hand
    S.store.stuck = true;
    S.store.why = 'What is kept here was written by a different version and cannot be read, so nothing you open or draw is being kept meanwhile. Export what matters. Forget all clears the old copy (and closes what is open); Keep mine instead writes what is open now over it.';
    drawKept();
    return;
  }
  S.store.at = data.at || 0;
  S.store.bytes = text.length;
  say('Bringing back saved work…', 'good');
  var made = [], idx = 0, wantSi = typeof data.si === 'number' && data.si >= 0 ? data.si : 0, madeSi = 0;
  function step() {
    if (idx >= data.sprites.length) {
      restoring = false;
      if (!made.length) { drawKept(); return; }
      // anything opened while this came back stays the one you are on
      var was = spr();
      S.sprites = made.concat(S.sprites);
      selectSprite(was ? S.sprites.indexOf(was) : Math.min(madeSi, made.length - 1));
      var lost = data.sprites.length - made.length;
      say('Brought back ' + made.length + (made.length === 1 ? ' sprite' : ' sprites') + ' saved ' + when(S.store.at) + '.' +
        (lost ? ' ' + lost + ' more could not be read back and ' + (lost > 1 ? 'are' : 'is') + ' gone.' : ''), lost ? 'bad' : 'good');
      drawKept();
      relink(made);
      return;
    }
    // one record that cannot be read is skipped; it must never stop the rest coming back
    var rec = data.sprites[idx++] || {};
    Promise.all((Array.isArray(rec.frames) ? rec.frames : []).map(function (u) {
      return new Promise(function (res) {
        if (!isImageData(u)) { res(null); return; }   // a kept frame is a picture, never an address
        var im = new Image();
        im.onload = function () { try { res(toPixels(im)); } catch (e) { res(null); } };
        im.onerror = function () { res(null); };
        im.src = u;
      });
    })).then(function (all) {
      // the pictures say how big the sprite is; a frame of another size cannot join it
      var first = all.filter(Boolean)[0], w = first ? first.w : 0, h = first ? first.h : 0;
      var frames = [], uris = [], kf = rec.fileKey && Array.isArray(rec.files) ? rec.files : null;
      all.forEach(function (d, j) {
        if (!d || d.w !== w || d.h !== h) return;
        if (kf && typeof kf[j] === 'string' && (rec.keep === false ? aFileName(kf[j]) : PACK_NAME.test(kf[j]))) d.px.file = kf[j];
        frames.push(d.px); uris.push(rec.frames[j]);
      });
      if (frames.length) {
        var s = makeSprite(cleanName(rec.key) || 'sprite', w, h, frames, cleanName(rec.family) || 'creatures');
        // each frame's pixels were read out of this very picture, so the picture already is
        // a faithful kept copy of them: held against their hash as keptURI would hold it,
        // the first save after opening encodes only what has changed since, where it used
        // to encode every frame of every sprite in one long go (157 ms for forty sprites)
        s._kept = frames.map(function (f, j) { var k = frameHash(s, f); return k ? { k: k, u: uris[j] } : null; });
        s.bytes = Array.isArray(rec.bytes) ? rec.bytes : [];
        if (typeof rec.tid === 'string' && /^t[a-z0-9]+$/.test(rec.tid)) s.tid = rec.tid;
        if (rec.opened) s.opened = true;
        if (kf) {
          s.keepNames = rec.keep !== false; s.fileKey = cleanName(rec.fileKey);
          if (Array.isArray(rec.places) && rec.places.every(aFileName)) s.places = rec.places.slice();
        }
        if (Array.isArray(rec.destWrote) && rec.destWrote.every(aFileName)) s.destWrote = rec.destWrote.slice();
        s.links = cleanLinks(rec.links);
        if (rec.tilePitch) s.tilePitch = rec.tilePitch;
        if (rec.sheet && rec.sheet.cw > 0) s.sheet = { cw: rec.sheet.cw, ch: rec.sheet.ch, gap: rec.sheet.gap || 0, ox: rec.sheet.ox || 0, oy: rec.sheet.oy || 0 };
        if (rec.cellPitch) s.cellPitch = rec.cellPitch;
        // the frame and the cell you were on come back too, clamped in case they no longer fit
        if (rec.cur > 0) s.cur = Math.min(frames.length - 1, Math.floor(rec.cur));
        if (sheetOf(s) && rec.sheetCur && rec.sheetCur.cx >= 0 && rec.sheetCur.cy >= 0) setCur(s, rec.sheetCur.cx, rec.sheetCur.cy);
        if (rec.board && rec.board.cols > 0 && rec.board.rows > 0) {
          s.board = { cols: rec.board.cols, rows: rec.board.rows, cells: (Array.isArray(rec.board.cells) ? rec.board.cells : []).map(function (c) { return c && c.cx >= 0 ? { cx: c.cx, cy: c.cy } : null; }) };
        }
        freshHistory(s);
        if (rec.disk && frames.length === rec.frames.length) markDisk(s, rec.disk.at > 0 ? +rec.disk.at : 0, typeof rec.disk.place === 'string' ? rec.disk.place : '');
        // kept before saving was tracked: the sizes of its files are let go of at the first
        // change, so a sprite that still has them is just as it was opened
        else if (!rec.disk && rec.disk !== false && s.bytes.length === frames.length && s.bytes.every(function (b) { return b > 0; })) markDisk(s, 0, '');
        if (idx - 1 === wantSi) madeSi = made.length;   // the one you were on, wherever it lands
        made.push(s);
      }
    }).catch(function () { /* that one is skipped, the rest still come back */ }).then(function () {
      setTimeout(step, 0);
    });
  }
  restoring = true;
  setTimeout(step, 0);
}
// ---------- file links that outlast the page ----------
// The Mac app remembers each file and folder it handed out by a random id. The ids are kept
// with the sprites, and after a reload or a restart the app is asked for the same files
// back (window.myrlingRelink, from mac/bridge.js). A browser gives its handles no id, so
// there the files have to be opened again, as before.
function aFileName(n) { return typeof n === 'string' && n.length < 256 && /^[^.\/\\][^\/\\]*\.png$/i.test(n); }
function isLink(v) { return typeof v === 'string' && /^[fd][0-9A-F-]{36}$/i.test(v); }
function cleanLinks(k) {
  if (!k || typeof k !== 'object') return null;
  var out = { files: (Array.isArray(k.files) ? k.files : []).filter(isLink), dest: isLink(k.dest) ? k.dest : '' };
  return out.files.length || out.dest ? out : null;
}
function linksOf(s) {
  var files = (s.handles || []).map(function (h) { return h && h.id; }).filter(isLink), dest = s.dest && s.dest.handle && s.dest.handle.id;
  var was = s.links || {};   // what could not be found this time (a disk not plugged in) is asked for again next time
  var out = { files: files.length ? files : (was.files || []), dest: isLink(dest) ? dest : (s.dest ? '' : was.dest || '') };
  return out.files.length || out.dest ? out : null;
}
function relink(list) {
  if (!window.myrlingRelink) return;
  var ids = isLink(UI.placeDir) ? [UI.placeDir] : [];
  list.forEach(function (s) { if (s.links) ids = ids.concat(s.links.files, s.links.dest || []); });
  if (!ids.length) return;
  window.myrlingRelink(ids).then(function (got) {
    var place = got[UI.placeDir];
    if (place && !PLACE.dir) { PLACE.dir = place; PLACE.label = place.dir || place.name; }
    list.forEach(function (s) {
      if (!s.links) return;
      if (!s.handles.length) s.handles = s.links.files.map(function (id) { return got[id]; }).filter(Boolean);
      var d = got[s.links.dest];
      if (d && !s.dest) s.dest = { handle: d, label: d.dir || d.name };
    });
    redraw();
    return checkFiles(list);
  }).catch(function () { /* an app that cannot say: the files can still be opened again */ });
}
// is what each sprite's files hold what is on screen? Asked once, as the links come back:
// the files can have been changed by something else since, and saving would write over it
function checkFiles(list) {
  var outside = [], changed = false;
  return list.reduce(function (p, s) {
    return p.then(function () {
      if (S.sprites.indexOf(s) < 0 || isHeavy(s) || !(s.dest || s.handles.length)) return;
      var sig = fileSig(s), disk = s.disk, names = s.dest ? exportNames(s) : placeNames(s);
      return Promise.all(names.map(function (n, i) {
        return (s.dest ? s.dest.handle.getFileHandle(n) : Promise.resolve(handleFor(s, n))).then(function (h) {
          return h && h.getFile ? h.getFile().then(readPixels) : null;
        }).then(function (d) {
          if (!d) return 'none';
          if (d.w !== s.w || d.h !== s.h) return 'other';
          if (samePixels(d.px, s.frames[i])) return 'same';
          var out = frameCanvas(s, i).getContext('2d').getImageData(0, 0, s.w, s.h).data;
          return samePixels(d.px, new Uint8ClampedArray(out)) ? 'same' : 'other';
        }, function () { return 'none'; });
      })).then(function (r) {
        if (s.disk !== disk || fileSig(s) !== sig) return;   // drawn on or saved meanwhile
        var was = saveState(s), same = r.every(function (x) { return x === 'same'; });
        if (same && was === 'no') { markDisk(s, 0, s.dest ? s.dest.label : s.handles[0].dir); changed = true; }
        if (!same && was !== 'no') {
          s.disk = null; changed = true;
          if (r.indexOf('other') >= 0) { s.outside = true; outside.push(s.key); }
        }
      });
    });
  }, Promise.resolve()).then(function () {
    if (changed) { scheduleSave(); redraw(); }
    if (outside.length) say('Changed outside Myrling since you saved: ' + someOf(outside) + '. Saving here writes over that.', 'bad');
  });
}
function when(ms) {
  if (!ms) return 'earlier';
  var d = new Date(ms), now = new Date();
  var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  var sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return 'at ' + hm + ' today';
  var days = Math.round((now - d) / 86400000);
  if (days <= 1) return 'at ' + hm + ' yesterday';
  return 'on ' + d.toDateString().slice(4, 10) + ' at ' + hm;
}
var forgetArmed = false, forgetTimer = null;
function drawKept() {
  var t = $('keptText'), b = $('bForget'), n = $('keptNote');
  if (!S.store.on) {
    n.textContent = 'No backup';
    n.style.color = 'var(--warn)';
    // the reason carries words the browser chose, so it goes in as text like the others
    t.innerHTML = '<span style="color:var(--warn)">No backup is being kept.</span><br><span></span>';
    t.lastChild.textContent = (S.store.why || '') + ' Export before you close the tab.';
    b.style.display = 'none';
    return;
  }
  b.style.display = '';
  n.style.color = '';
  $('keepMineRow').style.display = S.store.stuck ? '' : 'none';
  if (S.store.stuck) {
    n.textContent = 'No backup';
    n.style.color = 'var(--warn)';
    t.innerHTML = '<span style="color:var(--warn)"></span>';
    t.firstChild.textContent = S.store.why;
  } else if (S.store.why) {
    n.textContent = 'Backup incomplete';
    t.innerHTML = '<span style="color:var(--warn)"></span>';
    t.firstChild.textContent = S.store.why;   // it names sprites, so it goes in as text
  } else if (!S.sprites.length) {
    n.textContent = 'Backup';
    t.textContent = 'Nothing to back up yet. What you open comes back next time.';
  } else {
    var frames = S.sprites.reduce(function (a, s) { return a + s.frames.length; }, 0);
    n.textContent = 'Backup' + (S.store.at ? ' ' + when(S.store.at).replace(/^at /, '') : '');
    t.textContent = 'A copy of what is open, so it comes back next time: ' + S.sprites.length + (S.sprites.length === 1 ? ' sprite' : ' sprites') + ', ' + frames +
      (frames === 1 ? ' frame' : ' frames') + ', ' + Math.max(1, Math.round(S.store.bytes / 1024)) + ' KB, ' +
      (S.store.at ? when(S.store.at) + '.' : 'being made.') + ' Undo history is not kept. Your files change only when you save.';
  }
  b.textContent = forgetArmed ? 'Really forget them?' : 'Forget all';
  b.className = forgetArmed ? 'danger' : '';
}
function forgetAll() {
  if (!forgetArmed) {
    forgetArmed = true; drawKept();
    forgetTimer = setTimeout(function () { forgetArmed = false; drawKept(); }, 4000);
    return;
  }
  if (forgetTimer) clearTimeout(forgetTimer);
  forgetArmed = false;
  try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* nothing to do */ }
  S.sprites = []; S.si = -1; S.store.at = 0; S.store.bytes = 0; S.store.why = ''; S.store.stuck = false;
  lift = null;   // whatever was floating went with its sprite
  setPlaying(false);
  selectSprite(-1);
  say('Forgotten. Nothing is open and nothing is kept.', 'good');
}

