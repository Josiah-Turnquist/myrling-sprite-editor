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
function exportAll(force) {
  var s = spr(); if (!s) return;
  s.key = cleanName($('key').value) || 'sprite';
  s.family = cleanName($('family').value) || 'creatures';
  $('key').value = s.key; $('key').title = s.key; $('family').value = s.family;
  changed(s);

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
  var idx = s.frames.map(function (_, i) { return i; });
  var soft = hardOn() ? countSoft(s) : 0;
  var chain = Promise.resolve();
  // a download is a save only where Save has nowhere of its own to write
  var counts = !(FS_OK && (s.dest || canSaveOver(s))), sig = fileSig(s);
  idx.forEach(function (i) { chain = chain.then(function () { return saveFrame(s, i, names[i]); }); });
  chain.then(function () {
    if (counts) wroteDisk(s, sig, 'your Downloads folder');
    say('Downloaded ' + (idx.length > 1 ? idx.length + ' files' : names[idx[0]]) + '. Move ' + (idx.length > 1 ? 'them' : 'it') + ' into art-live/' + s.family + '/, then run npm run pack-art.' +
      (soft ? ' ' + soft + ' part see-through pixels were made solid.' : ''), 'good');
    changed(s);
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
function framePNG(s, i) {
  return new Promise(function (res, rej) {
    frameCanvas(s, i).toBlob(function (b) { if (b) res(b); else rej(new Error('could not encode the PNG')); }, 'image/png');
  });
}
async function writeFrame(s, i, h) {
  const png = await framePNG(s, i), w = await h.createWritable();
  try { await w.write(png); } catch (e) { letGo(w); throw e; }
  await w.close();
  return png;
}

// returns true when the checks refused it, so the button can arm a Save anyway press
function saveOver(force) {
  var s = spr(); if (!s) return false;
  s.key = cleanName($('key').value) || 'sprite';
  s.family = cleanName($('family').value) || 'creatures';
  $('key').value = s.key; $('key').title = s.key; $('family').value = s.family;
  changed(s);

  var r = fullCheck(s);
  if (r.bad.length && !force) {
    var plain = r.bad[0].replace(/<[^>]+>/g, '');
    say('The packer would refuse this. ' + plain, 'bad');
    redraw();
    return true;
  }
  // the name changed under the button between redraws: fall back to plain export
  if (!hasPlace(s)) { exportAll(force); return false; }
  saveNow(s);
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
// ---------- is the file still the one we know ----------
// s.seen is what each of its files held when Myrling last read or wrote it, by name, as a
// hash of the pixels. A save looks again just before it writes. Another program, git, or
// another sprite here may have put something else in the file, and then the choice is yours.
function pixelsHash(d) { return frameHash({ w: d.w, h: d.h }, d.px); }
function sawFile(s, name, hash) { s.seen = Object.assign({}, s.seen, { [name]: hash }); }
// the files a save of this sprite writes: { i, name, handle(make) }, handle being null for a
// frame that has no file of its own
function spotsOf(s) {
  const folder = s.dest && s.dest.handle;
  return (folder ? exportNames(s) : placeNames(s)).map((name, i) => {
    if (folder) return { i, name, handle: make => folder.getFileHandle(name, make ? { create: true } : undefined) };
    const h = handleFor(s, name);
    return { i, name, handle: h && (async () => h) };
  });
}
// What a file holds at this moment, { w, h, px, hash }. null: there is no such file, or it is
// empty. 'locked': the browser will not say. 'odd': something that is not a picture.
async function fileNow(spot) {
  let file;
  try {
    let h = await spot.handle(false);
    // the Mac app up to 1.2 answers for a picked file with what was in it when it was picked;
    // the same file asked for again by its id is read again
    if (h && h.id && window.myrlingRelink) h = (await window.myrlingRelink([h.id]))[h.id];
    if (!h) return null;
    file = await h.getFile();
  } catch (e) { return /^(NotAllowed|Security)Error$/.test(e && e.name) ? 'locked' : null; }
  if (!file.size) return null;
  try { const d = await readPixels(file); return { w: d.w, h: d.h, px: d.px, hash: pixelsHash(d) }; }
  catch (e) { return 'odd'; }
}
function wouldWrite(s, i) {
  return pixelsHash({ w: s.w, h: s.h, px: frameCanvas(s, i).getContext('2d').getImageData(0, 0, s.w, s.h).data });
}
// the files that hold something else than they did, and than this would put in them
async function clashes(s, spots) {
  const found = [];
  for (const p of spots) {
    const now = await fileNow(p), known = s.seen && s.seen[p.name];
    if (!now || now === 'locked' || (known && now.hash === known) || now.hash === wouldWrite(s, p.i)) continue;
    found.push({ i: p.i, name: p.name, known: !!known, now: now === 'odd' ? null : now });
  }
  return found;
}

// ---------- writing one sprite ----------
// Writes a sprite where it goes and says how that went, as { ok, msg, tone }, or { clash }
// with nothing written when a file is not the one Myrling knows. over: write anyway. The
// checks are the caller's to make first.
let writing = 0;   // a look at the files during a save would take the save for somebody else
async function writeSprite(s, over) {
  writing++;
  try { return await writeOut(s, over); } finally { writing--; }
}
async function writeOut(s, over) {
  const folder = s.dest && s.dest.handle, label = folder ? s.dest.label : '';
  const spots = spotsOf(s), fresh = spots.filter(p => !p.handle), blocked = [], failed = [], wrote = [];
  let here = spots.filter(p => p.handle);
  const bad = msg => ({ ok: false, tone: 'bad', msg });

  // leave to write: once for a folder, once for each file
  if (folder) {
    let ok;
    try { ok = await askWrite(folder); }
    catch (e) { return bad('The browser would not ask for leave to write in ' + label + '. Nothing was touched. Press Save again.'); }
    if (!ok) return bad('The browser was not allowed to write in ' + label + '. Nothing was touched.');
  } else {
    for (const p of here) {
      let ok = false;
      try { ok = await askWrite(await p.handle()); } catch (e) { /* the same as a no */ }
      if (!ok) blocked.push(p.name);
    }
    here = here.filter(p => blocked.indexOf(p.name) < 0);
  }
  if (!over) {
    const clash = await clashes(s, here);
    if (clash.length) return { ok: false, clash, tone: 'bad', msg: 'Nothing was written: ' + someOf(clash.map(c => c.name)) + ' changed outside Myrling.' };
  }

  const soft = hardOn() ? countSoft(s) : 0, sig = fileSig(s);
  for (const p of here) {
    try {
      const png = await writeFrame(s, p.i, await p.handle(true));
      wrote.push(p.name);
      sawFile(s, p.name, pixelsHash(await readPixels(png)));
    } catch (e) {
      failed.push(p.name);
      if (folder) break;   // the folder itself has gone, so the rest would only fail the same way
    }
  }
  // a frame added since opening has no file yet, so it goes to downloads
  for (const p of fresh) { try { await saveFrame(s, p.i, p.name); } catch (e) { failed.push(p.name); } }

  if (wrote.length) s.bytes = [];   // what is on disk now is exactly what this editor writes
  if (!blocked.length && !failed.length) wroteDisk(s, sig, label || (here.length && (await here[0].handle()).dir) || '');
  else if (wrote.length || folder) s.disk = null;   // some of the files may be new and some old
  if (folder && failed.length) return bad('Could not write into ' + label + '. The folder may have moved. Export still works.');

  const names = spots.map(p => p.name), many = l => l.length > 1, bits = [];
  // a rename or a deleted frame leaves the last save's files behind
  const left = (folder ? s.destWrote || [] : (s.handles || []).filter(Boolean).map(h => h.name)).filter(n => names.indexOf(n) < 0);
  if (folder) s.destWrote = names.slice();
  if (wrote.length) bits.push(savedWords(s, wrote.length).replace(/\.$/, ''));
  if (soft && wrote.length) bits.push(soft + ' part see-through pixels were made solid');
  if (fresh.length) bits.push(fresh.map(p => p.name).join(', ') + (many(fresh) ? ' are new frames' : ' is a new frame') + ' with no file yet, downloaded instead');
  if (blocked.length) bits.push('The browser held back ' + blocked.join(', ') + '. It asks once per file: press Save over again');
  if (failed.length) bits.push('Could not write ' + failed.join(', ') + '. The file may have moved. Export still works');
  if (wrote.length && left.length) bits.push(left.join(', ') + (many(left) ? ' are' : ' is') + ' still in the folder but not in this sprite any more. Delete ' + (many(left) ? 'them' : 'it') + ' yourself if ' + (many(left) ? 'they' : 'it') + ' should go');
  const ok = !!wrote.length && !blocked.length && !failed.length;
  return { ok, tone: ok ? 'good' : 'bad', msg: bits.length ? bits.join('. ') + '.' : '' };
}
function saveNow(s, over) {
  return writeSprite(s, over).then(function (res) {
    if (res.clash) openClash(s, res.clash); else say(res.msg, res.tone);
    changed(s);
  });
}

// ---------- the file is not the one we know: both, side by side ----------
let CLASH = null;   // { s, files } while the dialog is up
function openClash(s, files) {
  CLASH = { s, files };
  const names = files.map(c => c.name), one = files.length === 1, known = files.every(c => c.known);
  $('clHead').textContent = one ? names[0] + (known ? ' has changed' : ' is already there') : files.length + (known ? ' files have changed' : ' files are already there');
  $('clSays').textContent = known ? 'Something other than Myrling saved ' + (one ? 'it' : 'them') + ' since you last opened or saved ' + s.key + '.'
    : 'Myrling has not opened or saved ' + (one ? 'this file' : 'these files') + ' as ' + s.key + ' before.';
  const box = $('clList');
  box.innerHTML = '';
  files.forEach(c => {
    const row = document.createElement('div');
    row.className = 'clrow';
    [['In the file', c.now && c.now.px, c.now], ['Yours', s.frames[c.i], s]].forEach(([word, px, size]) => {
      const side = document.createElement('figure'), cap = document.createElement('figcaption');
      cap.textContent = word + (size ? ' · ' + size.w + ' × ' + size.h : '');
      if (px) side.appendChild(thumb(px, size.w, size.h, 128)); else side.appendChild(document.createElement('div')).textContent = 'Not a picture Myrling can open';
      side.appendChild(cap); row.appendChild(side);
    });
    if (!one) { const n = document.createElement('div'); n.className = 'hint'; n.textContent = c.name; box.appendChild(n); }
    box.appendChild(row);
  });
  const can = canTake(s, files);
  $('bClTheirs').disabled = !can;
  $('bClTheirs').title = can ? '' : 'The file is another size now. Open it as a sprite of its own instead.';
  showDialog('clashModal');
  $('bClashClose').focus();
}
// the file's pictures can take the place of the sprite's own when they fit in it, or when
// they are every frame it has and agree on a new size
function canTake(s, files) {
  if (!files.every(c => c.now)) return false;
  if (files.every(c => c.now.w === s.w && c.now.h === s.h)) return true;
  return !sheetOf(s) && files.length === s.frames.length && files.every(c => c.now.w === files[0].now.w && c.now.h === files[0].now.h);
}
function closeClash() { hideDialog('clashModal'); CLASH = null; $('clList').innerHTML = ''; }
function cancelClash() { closeClash(); say('Nothing was saved. The file is as it was.'); }
$('bClashClose').onclick = cancelClash;
$('bClMine').onclick = function () { const c = CLASH; closeClash(); if (c) saveNow(c.s, true); };
$('bClTheirs').onclick = function () {
  const c = CLASH;
  closeClash();
  if (!c || S.sprites.indexOf(c.s) < 0 || !canTake(c.s, c.files)) return;
  const s = c.s;
  if (lift && lift.s === s) dropSelection();
  s.w = c.files[0].now.w; s.h = c.files[0].now.h;
  c.files.forEach(f => {
    s.frames[f.i] = sameFile(f.now.px, s.frames[f.i]);
    sawFile(s, f.name, f.now.hash);
  });
  s.outside = false;
  commit(s);
  if (s === spr()) { fitZoom(); redraw(); }
  checkFiles([s]);   // every frame may be as its file has it now, which is saved
  say('Took ' + someOf(c.files.map(f => f.name)) + ' from the file. Undo brings yours back.', 'good');
};
dialog('clashModal', cancelClash);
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
    if (!FS_OK || !hasPlace(x)) nowhere.push(x.key);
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
      return writeSprite(x).then(function (res) { (res.ok ? saved : res.clash ? outside : failed).push(x.key); },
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
    changed();
  });
}
function leftWords(nowhere, refused, outside, twin) {
  var bits = [];
  if (outside.length) bits.push(someOf(outside) + ', because ' + (outside.length === 1 ? 'its file has' : 'their files have') + ' changed outside Myrling. Save ' + (outside.length === 1 ? 'it' : 'each') + ' on its own to compare');
  if (nowhere.length) bits.push(someOf(nowhere) + (nowhere.length === 1 ? ' has' : ' have') + ' no folder yet. Press Save on one to pick it');
  if (refused.length) bits.push('The packer would refuse ' + someOf(refused) + '. The checks panel says why');
  if (twin.length) bits.push(someOf(twin) + (twin.length === 1 ? ' shares' : ' share') + ' a name with another open sprite, so saving would write the same files. Rename one');
  return bits.length ? 'Not saved: ' + bits.join('. ') + '.' : '';
}

