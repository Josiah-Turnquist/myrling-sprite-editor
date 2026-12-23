// ---------- export ----------
function frameCanvas(s, i) {
  var c = document.createElement('canvas');
  c.width = s.w; c.height = s.h;
  var cc = c.getContext('2d');
  var id = cc.createImageData(s.w, s.h);
  var src = s.frames[i];
  // with the rules on, nothing leaves here part see-through; with them off, the file
  // keeps exactly what was painted
  for (var j = 0; j < src.length; j += 4) {
    if (!hardOn()) {
      id.data[j] = src[j]; id.data[j + 1] = src[j + 1]; id.data[j + 2] = src[j + 2]; id.data[j + 3] = src[j + 3];
      continue;
    }
    var a = src[j + 3] >= 128 ? 255 : 0;
    id.data[j] = a ? src[j] : 0;
    id.data[j + 1] = a ? src[j + 1] : 0;
    id.data[j + 2] = a ? src[j + 2] : 0;
    id.data[j + 3] = a;
  }
  cc.putImageData(id, 0, 0);
  return c;
}
function saveFrame(s, i, name) {
  return new Promise(function (res, rej) {
    frameCanvas(s, i).toBlob(function (b) {
      if (!b) { rej(new Error(name)); return; }   // the browser could not make the PNG
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); res(); }, 400);
    }, 'image/png');
  });
}
function exportAll(oneOnly, force) {
  var s = spr(); if (!s) return;
  s.key = cleanName($('key').value) || 'sprite';
  s.family = cleanName($('family').value) || 'creatures';
  $('key').value = s.key; $('key').title = s.key; $('family').value = s.family;
  touched(s); scheduleSave();

  var r = fullCheck(s);
  if (r.bad.length && !force) {
    var plain = r.bad[0].replace(/<[^>]+>/g, '');
    say('The packer would refuse this. ' + plain, 'bad');
    // stays put until the refusal is gone, so there is time to read the checks panel
    redraw();
    $('bForce').style.display = '';
    return;
  }
  $('bForce').style.display = 'none';

  var names = exportNames(s);
  var idx = oneOnly ? [s.cur] : s.frames.map(function (_, i) { return i; });
  var soft = hardOn() ? countSoft(s) : 0;
  var chain = Promise.resolve();
  // a download is a save only where Save has nowhere of its own to write
  var counts = idx.length === s.frames.length && !(FS_OK && (s.dest || canSaveOver(s))), sig = fileSig(s);
  idx.forEach(function (i) { chain = chain.then(function () { return saveFrame(s, i, names[i]); }); });
  chain.then(function () {
    if (counts) wroteDisk(s, sig, 'your Downloads folder');
    say('Downloaded ' + (idx.length > 1 ? idx.length + ' files' : names[idx[0]]) + '. Move ' + (idx.length > 1 ? 'them' : 'it') + ' into art-live/' + s.family + '/, then run npm run pack-art.' +
      (soft ? ' ' + soft + ' part see-through pixels were made solid.' : ''), 'good');
    scheduleSave();
    redraw();
  }, function (err) {
    say('Could not make ' + (err && err.message || 'the PNG') + '. The browser would not encode it.', 'bad');
  });
}

// ---------- save over: write the frames back into the files they came from ----------
// Chrome and Edge hand this page a writable handle for a file picked through the Open
// dialog or dropped on the window. While the sprite still has files whose names match
// what export would write, Save over writes straight into them: no downloads folder, no
// moving files about after. Firefox and Safari never hand out handles, so there the
// button never appears and Export stays the way.
// true where the page can write files in place at all: Chrome and Edge have the picker,
// the Mac app fills it in through mac/bridge.js, and drops can carry handles too
var FS_OK = !!window.showOpenFilePicker ||
  !!(window.DataTransferItem && DataTransferItem.prototype.getAsFileSystemHandle);
function handleFor(s, name) {
  var hs = s.handles || [];
  for (var i = 0; i < hs.length; i++) if (hs[i] && hs[i].name === name) return hs[i];
  return null;
}
function canSaveOver(s) {
  if (!s || !s.handles || !s.handles.length) return false;
  return placeNames(s).some(function (n) { return !!handleFor(s, n); });
}
function askWrite(h) {
  var opt = { mode: 'readwrite' };
  if (!h.queryPermission) return Promise.resolve(true);
  return h.queryPermission(opt).then(function (p) {
    if (p === 'granted') return true;
    return h.requestPermission(opt).then(function (q) { return q === 'granted'; });
  });
}
// a writable left open keeps a swap file beside the real one, so a failed write lets go
function letGo(w) {
  try { if (w && w.abort) Promise.resolve(w.abort()).catch(function () { /* already gone */ }); } catch (e) { /* already gone */ }
}
function writeFrame(s, i, h) {
  return new Promise(function (res, rej) {
    frameCanvas(s, i).toBlob(function (b) {
      if (!b) { rej(new Error('could not encode the PNG')); return; }
      h.createWritable().then(function (w) {
        return w.write(b).then(function () { return w.close(); }, function (err) { letGo(w); throw err; });
      }).then(res, rej);
    }, 'image/png');
  });
}
// returns true when the checks refused it, so the button can arm a Save anyway press
function saveOver(force) {
  var s = spr(); if (!s) return false;
  s.key = cleanName($('key').value) || 'sprite';
  s.family = cleanName($('family').value) || 'creatures';
  $('key').value = s.key; $('key').title = s.key; $('family').value = s.family;
  touched(s); scheduleSave();

  var r = fullCheck(s);
  if (r.bad.length && !force) {
    var plain = r.bad[0].replace(/<[^>]+>/g, '');
    say('The packer would refuse this. ' + plain, 'bad');
    redraw();
    return true;
  }
  // the name changed under the button between redraws: fall back to plain export
  if (!hasPlace(s)) { exportAll(false, force); return false; }
  writeSprite(s).then(function (res) { say(res.msg, res.tone); scheduleSave(); redraw(); });
  return false;
}
// somewhere Save can write without asking: a chosen folder, or files of these names
function hasPlace(s) { return !!(s.dest && s.dest.handle) || canSaveOver(s); }
// what a save says: the sprite, not every file and folder, which the pill's tip has. How to
// get the art into the game is said once a session, and a sheet is reminded it ships split
var packSaid = false;
function savedWords(s, n) {
  var w = 'Saved ' + s.key + (n > 1 ? ' (' + n + ' files).' : '.');
  if (sheetOf(s)) w += ' It is a tilesheet: split it into sprites for the game to read it.';
  else if (!packSaid) { packSaid = true; w += ' Run npm run pack-art to see it in the game.'; }
  return w;
}
// writes one sprite where it goes and says how that went, as { ok, msg, tone }; the
// checks are the caller's to make first
function writeSprite(s) {
  var names = exportNames(s);

  // a chosen folder takes every frame, whatever the files were called before
  if (s.dest && s.dest.handle) {
    var dsoft = hardOn() ? countSoft(s) : 0;
    return askWrite(s.dest.handle).then(function (ok) {
      if (!ok) return { ok: false, tone: 'bad', msg: 'The browser was not allowed to write in ' + s.dest.label + '. Nothing was touched.' };
      var dchain = Promise.resolve(), dsig = fileSig(s), dplace = s.dest.label;
      names.forEach(function (n, i) {
        dchain = dchain.then(function () {
          return s.dest.handle.getFileHandle(n, { create: true }).then(function (h) { return writeFrame(s, i, h); });
        });
      });
      return dchain.then(function () {
        s.bytes = [];
        wroteDisk(s, dsig, dplace);
        // a rename or a deleted frame leaves last save's files behind; say so, as Save over does
        var left = (s.destWrote || []).filter(function (n) { return names.indexOf(n) < 0; });
        s.destWrote = names.slice();
        return { ok: true, tone: 'good', msg: savedWords(s, names.length) +
          (dsoft ? ' ' + dsoft + ' part see-through pixels were made solid.' : '') +
          (left.length ? ' ' + left.join(', ') + ' from the last save ' + (left.length > 1 ? 'are' : 'is') + ' still in the folder.' : '') };
      }, function () {
        s.disk = null;   // some of the files may be new and some old
        return { ok: false, tone: 'bad', msg: 'Could not write into ' + s.dest.label + '. The folder may have moved. Export still works.' };
      });
    }, function () {
      return { ok: false, tone: 'bad', msg: 'The browser would not ask for leave to write in ' + s.dest.label + '. Nothing was touched. Press Save again.' };
    });
  }

  names = placeNames(s);
  var inPlace = [], fresh = [];
  names.forEach(function (n, i) {
    var h = handleFor(s, n);
    if (h) inPlace.push({ i: i, name: n, h: h });
    else fresh.push({ i: i, name: n });
  });

  var soft = hardOn() ? countSoft(s) : 0;
  var wrote = [], blocked = [], failed = [], sig = fileSig(s);
  var chain = Promise.resolve();
  inPlace.forEach(function (p) {
    chain = chain.then(function () {
      return askWrite(p.h).then(function (ok) {
        if (!ok) { blocked.push(p.name); return; }
        return writeFrame(s, p.i, p.h).then(
          function () { wrote.push(p.name); },
          function () { failed.push(p.name); });
      }, function () { blocked.push(p.name); });
    });
  });
  // a frame added since opening has no file yet, so it goes to downloads as before
  fresh.forEach(function (p) {
    chain = chain.then(function () { return saveFrame(s, p.i, p.name).catch(function () { failed.push(p.name); }); });
  });
  return chain.then(function () {
    if (blocked.length || failed.length) { if (wrote.length) s.disk = null; }
    else wroteDisk(s, sig, inPlace[0].h.dir || '');
    if (wrote.length) s.bytes = [];   // what is on disk now is exactly what this editor writes
    var list = function (a) { return a.join(', '); };
    var bits = [];
    var realDir = inPlace.length && inPlace[0].h.dir ? inPlace[0].h.dir : null;
    if (wrote.length) bits.push(savedWords(s, wrote.length).replace(/\.$/, ''));
    if (fresh.length) bits.push(list(fresh.map(function (p) { return p.name; })) + (fresh.length > 1 ? ' are new frames' : ' is a new frame') + ' with no file yet, downloaded instead');
    if (blocked.length) bits.push('The browser held back ' + list(blocked) + '. It asks once per file: press Save over again');
    if (failed.length) bits.push('Could not write ' + list(failed) + '. The file may have moved. Export still works');
    var stale = (s.handles || []).filter(function (h) { return h && names.indexOf(h.name) < 0; }).map(function (h) { return h.name; });
    if (wrote.length && stale.length) bits.push(list(stale) + ' on disk ' + (stale.length > 1 ? 'are' : 'is') + ' not a frame of this sprite any more. Delete ' + (stale.length > 1 ? 'them yourself if they' : 'it yourself if it') + ' should go');
    var ok = !!wrote.length && !blocked.length && !failed.length;
    if (ok && soft) bits.push(soft + ' part see-through pixels were made solid');
    return { ok: ok, tone: ok ? 'good' : 'bad', msg: bits.join('. ') + (bits.length ? '.' : '') };
  });
}
// ---------- Save all: every sprite that is not saved, each where its own Save would go ----------
// It only writes what Save would write without a question. A sprite with nowhere to go, one
// the packer would refuse, and one whose file something else has changed since are left
// for you, named, because each of those is a choice only you can make.
var savingAll = false;
function unsavedList() { return S.sprites.filter(function (x) { return saveState(x) === 'no'; }); }
function saveAll() {
  if (savingAll) return;
  var s = spr();
  // what is typed in the name boxes counts, as it does for Cmd+S
  if (s && $('key').value !== s.key) $('key').onchange();
  if (s && $('family').value !== s.family) $('family').onchange();
  var todo = unsavedList();
  if (!todo.length) { say('Everything is saved.', 'good'); return; }
  var go = [], nowhere = [], refused = [], outside = [], twin = [];
  var where = function (x) { return (x.dest && x.dest.label) || ((x.handles || [])[0] && x.handles[0].dir) || ''; };
  todo.forEach(function (x) {
    if (x.outside) outside.push(x.key);
    else if (!FS_OK || !hasPlace(x)) nowhere.push(x.key);
    else if (fullCheck(x).bad.length) refused.push(x.key);
    // two open sprites of one name write the same files, and the second would win unseen
    else if (S.sprites.some(function (y) { return y !== x && y.key === x.key && where(y) === where(x); })) twin.push(x.key);
    else go.push(x);
  });
  if (!go.length) { say('Nothing could be saved without asking you. ' + leftWords(nowhere, refused, outside, twin), 'bad'); redraw(); return; }
  savingAll = true;
  say('Saving ' + go.length + (go.length === 1 ? ' sprite' : ' sprites') + '…');
  var saved = [], failed = [], chain = Promise.resolve();
  go.forEach(function (x) {
    chain = chain.then(function () {
      return writeSprite(x).then(function (res) { (res.ok ? saved : failed).push(x.key); },
        function () { failed.push(x.key); });
    });
  });
  chain.then(function () {
    savingAll = false;
    var msg = saved.length ? 'Saved ' + saved.length + (saved.length === 1 ? ' sprite: ' : ' sprites: ') + someOf(saved) + '.' : '';
    if (saved.length && !packSaid) { packSaid = true; msg += ' Run npm run pack-art to see them in the game.'; }
    if (failed.length) msg += (msg ? ' ' : '') + 'Could not write ' + someOf(failed) + '. Open ' + (failed.length === 1 ? 'it' : 'each') + ' and press Save to see why.';
    var left = leftWords(nowhere, refused, outside, twin);
    say(msg + (left ? ' ' + left : ''), failed.length || left ? 'bad' : 'good');
    scheduleSave(); redraw();
  });
}
function leftWords(nowhere, refused, outside, twin) {
  var bits = [];
  if (outside.length) bits.push(someOf(outside) + ' changed outside Myrling since you saved, so ' + (outside.length === 1 ? 'it was' : 'they were') + ' left alone. Save ' + (outside.length === 1 ? 'it' : 'each') + ' on its own to write over that');
  if (nowhere.length) bits.push(someOf(nowhere) + (nowhere.length === 1 ? ' has' : ' have') + ' no folder yet. Press Save on one to pick it');
  if (refused.length) bits.push('The packer would refuse ' + someOf(refused) + '. The checks panel says why');
  if (twin.length) bits.push(someOf(twin) + (twin.length === 1 ? ' shares' : ' share') + ' a name with another open sprite, so saving would write the same files. Rename one');
  return bits.length ? 'Not saved: ' + bits.join('. ') + '.' : '';
}

