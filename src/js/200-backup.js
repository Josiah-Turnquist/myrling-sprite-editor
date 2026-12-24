// =====================================================================================
// Keeping work. Everything open is written into this browser after every change, and
// comes back next time the page opens. Undo history is NOT kept: a stale undo stack is
// worse than none. The panel bottom left always says what is being held and when it was
// written, and clears it in one press.
//
// It goes into the browser's database, a record a sprite, so a stroke writes the one
// sprite it changed and one that cannot be kept does not cost you the others. It used to
// be a single text in localStorage, which holds about 5 MB in all.
//
// Two tabs share it. Each one writes the sprites it changed and takes out the ones it closed,
// and leaves the rest as they are. A sprite drawn on in both is kept twice, once as each tab
// has it, because only you can say which is the one you want.
// =====================================================================================
var STORE_KEY = 'eldermyr-sprite-editor-v1';   // that text. Read once, to bring its sprites across
var LAST_KEY = 'myrling-last-v1';              // the last few strokes, one note a tab; see lastWrite
var DB_NAME = 'myrling';
var WRITER = Math.random().toString(36).slice(2);   // this page, as opposed to another tab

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

// ---------- the database ----------
var dbOpen = null;
function openDB() {
  if (dbOpen) return dbOpen;
  const opening = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('sprites', { keyPath: 'id' });
      r.result.createObjectStore('about');   // one entry, 'now': the order, and what picture each one is
    };
    r.onsuccess = () => {
      // the browser may close it under us; the next save opens it again
      r.result.onclose = () => { dbOpen = null; };
      r.result.onversionchange = () => { r.result.close(); dbOpen = null; };
      res(r.result);
    };
    r.onerror = () => rej(r.error);
  });
  dbOpen = opening;
  opening.catch(() => { if (dbOpen === opening) dbOpen = null; });
  return opening;
}
function asked(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

// ---------- one sprite as it is kept ----------
function keptId(s) { return s._id || (s._id = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)); }
// everything but the pictures
function keptWords(s) {
  return {
    id: keptId(s), key: s.key, family: s.family, w: s.w, h: s.h, bytes: s.bytes || [],
    tilePitch: s.tilePitch || 0, sheet: sheetOf(s) || null,
    cellPitch: s.cellPitch || 0, cur: s.cur || 0,
    tid: s.tid || '', opened: !!s.opened,
    // false rather than null: a copy kept before this was tracked has null or nothing
    disk: saveState(s) === 'no' ? false : { at: s.disk.at, place: s.disk.place },
    links: linksOf(s), seen: s.seen || null, destWrote: s.destWrote || null, places: s.places || null,
    files: s.fileKey ? s.frames.map(f => f.file || '') : null, fileKey: s.fileKey || '', keep: !!s.keepNames,
    sheetCur: s.sheetCur ? { cx: s.sheetCur.cx, cy: s.sheetCur.cy } : null,
    board: s.board && s.board.cols ? { cols: s.board.cols, rows: s.board.rows, cells: (s.board.cells || []).map(c => c ? { cx: c.cx, cy: c.cy } : null) } : null
  };
}
// Encoding a PNG is the slow part, so each frame's last encoding is held against a hash of
// its pixels and reused while they are the same. Keyed on the pixels, not on any counter,
// so nothing that forgets to say it changed a frame can make a stale copy get kept.
function frameHash(s, f) {
  if (f.byteOffset & 3) return null;
  var u = new Uint32Array(f.buffer, f.byteOffset, f.length >> 2), a = 2166136261, b = 5381, v;
  for (var i = 0; i < u.length; i++) { v = u[i]; a = Math.imul(a ^ v, 16777619); b = (Math.imul(b, 33) + v) | 0; }
  return s.w + 'x' + s.h + ':' + a + ':' + b;
}
function keptURI(s, i, k) {
  var c = s._kept || (s._kept = []);
  if (k && c[i] && c[i].k === k) return c[i].u;
  c[i] = { k: k, u: frameDataURI(s, i) };
  return c[i].u;
}
// a sprite as it stands: `sig` is the same until something about it that is kept changes,
// and record() makes what goes in the database, encoding only the frames that are new
function keptNow(s) {
  const words = keptWords(s), keys = s.frames.map(f => frameHash(s, f));
  return {
    s, id: words.id,
    // which picture it is, whatever frame or cell you happen to be on
    pix: [s.key, s.family, s.w + 'x' + s.h].concat(keys).join(' '),
    split() { words.id = this.id = (s._id = '', keptId(s)); },   // from here on a sprite of its own
    sig: keys.every(Boolean) ? JSON.stringify([words, keys]) : null,
    record() {
      const frames = keys.map((k, i) => keptURI(s, i, k));
      s._kept.length = frames.length;   // a deleted frame's copy goes with it
      return Object.assign(words, { frames });
    }
  };
}
function isKept(n) { return n.sig !== null && n.sig === n.s._keptSig; }

// ---------- writing ----------
var saveTimer = null;
var restoring = false;   // while kept work is coming back, writing now would drop it
var saving = null, saveAgain = false;
function scheduleSave() {
  if (!S.store.on || S.store.stuck) return;
  if (saveTimer) clearTimeout(saveTimer);
  // a very big picture takes a moment to encode, so it waits for a longer pause in the drawing
  var s = spr();
  saveTimer = setTimeout(saveStore, s && s.w * s.h > 1 << 20 ? 2000 : 500);
}
// one save at a time; asked for during one, another follows it. The promise is for when
// what is open now has been written, or has been found not to fit
function saveStore() {
  if (!S.store.on) return Promise.resolve();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  // a kept copy this version cannot read stays as it is until Forget all or Keep mine
  // instead says otherwise; writing over it at the next stroke was losing it unasked
  if (S.store.stuck) { drawKept(); return Promise.resolve(); }
  if (restoring) { saveTimer = setTimeout(saveStore, 500); return Promise.resolve(); }
  if (saving) { saveAgain = true; return saving; }
  saving = keepAll().then(() => {
    saving = null;
    if (saveAgain) { saveAgain = false; return saveStore(); }
  });
  return saving;
}
const KNOWN = new Map();   // id -> the picture the database had when this tab last read or wrote it
let wiping = false;        // Forget all: other tabs' sprites go too
async function keepAll() {
  freshenTiles();
  const at = Date.now(), all = S.sprites.map(keptNow), todo = all.filter(n => !isKept(n));
  const failed = [], twice = [];
  let why = null;
  try { twice.push(...await put(at, todo, all, true)); }
  catch (e) {
    // the whole write is undone when any of it fails. The connection may have gone stale,
    // or one picture may be too much, so each goes again on its own and only what really
    // will not go in is left out
    why = e;
    for (const n of todo) { try { twice.push(...await put(at, [n], all)); } catch (e2) { why = e2; failed.push(n.s.key); } }
    if (!todo.length) { try { await put(at, [], all); why = null; } catch (e2) { why = e2; } }
  }
  if (todo.length && !failed.length) why = null;
  if (!why || failed.length < todo.length) {
    S.store.at = at;
    S.store.bytes = S.sprites.reduce((a, s) => a + (s._kept || []).reduce((b, c) => b + (c ? c.u.length : 0), 0), 0);
  }
  // the note of the last strokes has done its work, unless there have been more since
  if (!why && !saveAgain && !saveTimer) dropNote();
  const room = why && why.name === 'QuotaExceededError';
  S.store.why = !why ? '' : (failed.length ? someOf(failed) + (failed.length === 1 ? ' is' : ' are') + ' not backed up: ' : 'The backup could not be written: ') +
    (room ? 'there is no room left in this browser.' : 'the browser would not keep it (' + (why.name || why) + ').') + ' Save or export ' + (failed.length === 1 ? 'it' : 'them') + ' to files.';
  if (why) say(S.store.why, 'bad');
  else if (twice.length) say(someOf(twice) + (twice.length === 1 ? ' was' : ' were') + ' changed in another tab too. Both versions are backed up.', 'bad');
  drawKept();
}
// Writes `some` of `all` that is open here, in one go or not at all, and says which of them
// another tab had changed as well. missing: put back what is open here and another tab took out
async function put(at, some, all, missing) {
  const db = await openDB();
  let twice, wrote, pix;
  await new Promise((res, rej) => {
    const tx = db.transaction(['sprites', 'about'], 'readwrite'), sprites = tx.objectStore('sprites'), about = tx.objectStore('about');
    let broke = null;
    tx.oncomplete = res;
    tx.onabort = () => rej(broke || tx.error || new Error('stopped'));
    const guard = fn => ev => { try { fn(ev.target.result); } catch (e) { broke = e; tx.abort(); } };
    about.get('now').onsuccess = guard(was => sprites.getAllKeys().onsuccess = guard(keys => {
      const fine = !wiping && was && was.v === 1 && Array.isArray(was.order), theirs = (fine && was.pix) || {}, there = new Set(keys);
      twice = []; wrote = []; pix = {};
      all.forEach(n => {
        const base = KNOWN.get(n.id), now = theirs[n.id];
        if (some.indexOf(n) < 0 && !(missing && !there.has(n.id))) { if (there.has(n.id)) pix[n.id] = now || n.pix; return; }
        if (there.has(n.id) && now && base && now !== base && now !== n.pix) {
          // another tab has drawn on it since. If this one has not, theirs is the newer
          if (n.pix === base) { pix[n.id] = now; wrote.push(n); return; }
          twice.push(n.s.key);
          KNOWN.delete(n.id);   // that one is theirs now, and closing this must not take it out
          n.split();
        }
        sprites.put(n.record());
        wrote.push(n);
        pix[n.id] = n.pix;
      });
      const mine = all.map(n => n.id), order = mine.filter(id => pix[id]);
      // what is not open here: closed here, so it goes unless another tab changed it since, or
      // never was open here, so it stays
      if (fine) was.order.forEach(id => {
        if (mine.indexOf(id) >= 0 || !there.has(id)) return;
        if (KNOWN.has(id) && !(theirs[id] && KNOWN.get(id) && theirs[id] !== KNOWN.get(id))) return;
        order.push(id); pix[id] = theirs[id] || '';
      });
      keys.forEach(id => { if (order.indexOf(id) < 0) sprites.delete(id); });
      const on = spr();
      about.put({ v: 1, at, order, si: Math.max(0, on ? order.indexOf(on._id) : 0), pix }, 'now');
    }));
  });
  wiping = false;
  wrote.forEach(n => { n.s._keptSig = n.sig; });
  // one not written keeps what this tab knew of it, or a change another tab made meanwhile
  // would pass for one this tab has seen
  const was = new Map(KNOWN);
  KNOWN.clear();
  all.forEach(n => { if (pix[n.id]) KNOWN.set(n.id, wrote.indexOf(n) >= 0 ? n.pix : was.get(n.id) || pix[n.id]); });
  return twice;
}
// The last chance to write, for the page that is closed mid-stroke. The database answers
// later, and a page on its way out may not be there to hear, so the sprites it has not
// confirmed also go down as a note in localStorage, which is done before this returns.
function lastWrite() {
  if (!(saveTimer || saving) || !S.store.on || S.store.stuck || restoring) return;
  try {
    const all = S.sprites.map(keptNow), ids = all.map(n => n.id);
    // each with the picture it was drawn over, to tell whether another tab got there first
    const some = all.filter(n => !isKept(n)).map(n => ({ rec: n.record(), pix: n.pix, base: KNOWN.get(n.id) || '' }));
    window.localStorage.setItem(LAST_KEY + '-' + WRITER, JSON.stringify({ v: 2, at: Date.now(), order: ids, si: Math.max(0, S.si), some,
      gone: [...KNOWN.keys()].filter(id => ids.indexOf(id) < 0) }));
  } catch (e) { dropNote(); }   // too big for a note: the save below still has its chance
  saveStore();
}
let notesRead = [];   // notes other pages left, which this one has taken in and not yet written
function dropNote() {
  try { [LAST_KEY + '-' + WRITER].concat(notesRead).forEach(k => window.localStorage.removeItem(k)); } catch (e) { /* nothing to do */ }
  notesRead = [];
}
function notesLeft() {
  try { return Object.keys(window.localStorage).filter(k => k.indexOf(LAST_KEY) === 0); } catch (e) { return []; }
}

// ---------- reading it back ----------
function parsed(key) { try { return JSON.parse(window.localStorage.getItem(key)); } catch (e) { return null; } }
function hasOld() { try { return !!window.localStorage.getItem(STORE_KEY); } catch (e) { return false; } }
// { at, si, sprites, moved } with the records in order, or null for nothing, or 'stuck'.
// moved says it is not all in the database yet
async function readKept() {
  const db = await openDB(), tx = db.transaction(['sprites', 'about']);
  const [about, records] = await Promise.all([asked(tx.objectStore('about').get('now')), asked(tx.objectStore('sprites').getAll())]);
  const old = parsed(STORE_KEY), oldFine = !!old && old.v === 1 && Array.isArray(old.sprites);
  if (about && !(about.v === 1 && Array.isArray(about.order))) return 'stuck';
  if (!about && hasOld() && !oldFine) return 'stuck';
  if (about) about.order.forEach(id => KNOWN.set(id, (about.pix || {})[id] || ''));
  // an older copy of this page, in another tab, may still be writing the old way
  if (oldFine && (!about || old.at > about.at)) return { at: old.at, si: old.si, sprites: old.sprites, moved: true };
  const byId = new Map(records.map(r => [r.id, r])), pix = (about && about.pix) || {};
  let order = about ? about.order.slice() : [], si = about ? about.si : 0, at = about ? about.at : 0, moved = false;
  notesRead = notesLeft();
  notesRead.map(parsed).filter(Boolean).sort((a, b) => a.at - b.at).forEach(note => {
    if (!Array.isArray(note.order)) return;
    let some = note.some;
    // a note from before tabs were told apart is of everything that was open
    if (note.v === 1) { if (!Array.isArray(note.sprites) || (about && note.at <= about.at)) return; some = note.sprites.map(rec => ({ rec })); order = []; }
    if (!Array.isArray(some)) return;
    const ids = note.order.slice();
    some.forEach(n => {
      if (!n || !n.rec || !n.rec.id) return;
      const id = n.rec.id, now = byId.has(id) && pix[id];
      if (now && n.pix && now === n.pix) return;   // it got there after all
      if (now && n.base && now !== n.base) {
        n.rec.id = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        ids.splice(ids.indexOf(id) + 1, 0, n.rec.id);
      }
      byId.set(n.rec.id, n.rec);
      moved = true;
    });
    (note.gone || []).forEach(id => { order = order.filter(x => x !== id); moved = true; });
    if (ids.join() !== order.join()) moved = true;
    order = ids.filter(id => byId.has(id)).concat(order.filter(id => ids.indexOf(id) < 0));
    si = note.si; at = Math.max(at, note.at);
  });
  if (!about && !order.length) return null;
  return { at, si, sprites: order.map(id => byId.get(id)), moved };
}
var loads = 0;   // Forget all while it is still coming back stops it
async function loadStore() {
  if (location.hash === '#forget') {
    // the script at the top of the page has already thrown it away
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* keep the hash if the browser refuses */ }
    drawKept();
    say('Started empty. Whatever was kept has been forgotten.', 'good');
    return;
  }
  drawKept();
  if (!S.store.on) return;
  const load = ++loads;
  restoring = true;   // and nothing is written until what is there has been read
  const slow = setTimeout(() => {
    S.store.why = 'The browser has not answered about its backup, so nothing is being kept yet. Export what matters.';
    drawKept();
  }, 8000);
  let data;
  try { data = await readKept(); }
  catch (e) {
    S.store.on = false;
    S.store.why = 'This browser will not let the page keep anything (' + (e && e.name || 'blocked') + ').';
  }
  clearTimeout(slow);
  if (load !== loads) return;
  if (S.store.on) S.store.why = '';
  if (!data || data === 'stuck') {
    restoring = false;
    if (data === 'stuck') {
      // do not throw away something that cannot be read: say so, keep nothing over it,
      // and let it be cleared by hand
      S.store.stuck = true;
      S.store.why = 'What is kept here was written by a different version and cannot be read, so nothing you open or draw is being kept meanwhile. Export what matters. Forget all clears the old copy (and closes what is open); Keep mine instead writes what is open now over it.';
    }
    drawKept();
    return;
  }
  S.store.at = data.at || 0;
  if (data.sprites.length) say('Bringing back saved work…', 'good');
  const made = [];
  let on = 0;
  for (let i = 0; i < data.sprites.length; i++) {
    // one record that cannot be read is skipped; it must never stop the rest coming back
    let s = null;
    try { s = await bringBack(data.sprites[i] || {}); } catch (e) { /* that one is lost */ }
    if (load !== loads) return;
    if (!s) continue;
    if (i === data.si) on = made.length;   // the one you were on, wherever it lands
    if (!data.moved) s._keptSig = keptNow(s).sig;
    made.push(s);
    await new Promise(r => setTimeout(r, 0));   // the page stays usable meanwhile
  }
  restoring = false;
  if (load !== loads) return;
  if (made.length) {
    // anything opened while this came back stays the one you are on
    const was = spr(), lost = data.sprites.length - made.length;
    S.sprites = made.concat(S.sprites);
    selectSprite(was ? S.sprites.indexOf(was) : on);
    S.store.bytes = made.reduce((a, s) => a + s._kept.reduce((b, c) => b + (c ? c.u.length : 0), 0), 0);
    say('Brought back ' + made.length + (made.length === 1 ? ' sprite' : ' sprites') + ' saved ' + when(S.store.at) + '.' +
      (lost ? ' ' + lost + ' more could not be read back and ' + (lost > 1 ? 'are' : 'is') + ' gone.' : ''), lost ? 'bad' : 'good');
  }
  drawKept();
  if (data.moved) scheduleSave();
  // the old text goes only once the database has shown, by a whole visit, that it keeps things
  else if (made.length === data.sprites.length) { try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* it can stay */ } dropNote(); }
  relink(made);
}
function picture(u) {
  if (!isImageData(u)) return Promise.resolve(null);   // a kept frame is a picture, never an address
  return new Promise(res => {
    const im = new Image();
    im.onload = () => { try { res(toPixels(im)); } catch (e) { res(null); } };
    im.onerror = () => res(null);
    im.src = u;
  });
}
// a sprite out of its record, or null when there is no picture in it
async function bringBack(rec) {
  const all = await Promise.all((Array.isArray(rec.frames) ? rec.frames : []).map(picture));
  // the pictures say how big the sprite is; a frame of another size cannot join it
  const first = all.filter(Boolean)[0];
  if (!first) return null;
  const w = first.w, h = first.h, frames = [], uris = [], kf = rec.fileKey && Array.isArray(rec.files) ? rec.files : null;
  all.forEach((d, j) => {
    if (!d || d.w !== w || d.h !== h) return;
    if (kf && typeof kf[j] === 'string' && (rec.keep === false ? aFileName(kf[j]) : PACK_NAME.test(kf[j]))) d.px.file = kf[j];
    frames.push(d.px); uris.push(rec.frames[j]);
  });
  const s = makeSprite(cleanName(rec.key) || 'sprite', w, h, frames, cleanName(rec.family) || 'creatures');
  if (typeof rec.id === 'string' && /^k[a-z0-9]+$/.test(rec.id)) s._id = rec.id;
  // each frame's pixels were read out of this very picture, so the picture already is a
  // faithful kept copy of them: held as keptURI would hold it, so the first save after
  // opening encodes only what has changed since
  s._kept = frames.map((f, j) => { const k = frameHash(s, f); return k ? { k, u: uris[j] } : null; });
  s.bytes = Array.isArray(rec.bytes) ? rec.bytes : [];
  if (typeof rec.tid === 'string' && /^t[a-z0-9]+$/.test(rec.tid)) s.tid = rec.tid;
  if (rec.opened) s.opened = true;
  if (kf) {
    s.keepNames = rec.keep !== false; s.fileKey = cleanName(rec.fileKey);
    if (Array.isArray(rec.places) && rec.places.every(aFileName)) s.places = rec.places.slice();
  }
  if (Array.isArray(rec.destWrote) && rec.destWrote.every(aFileName)) s.destWrote = rec.destWrote.slice();
  s.links = cleanLinks(rec.links);
  if (rec.seen && typeof rec.seen === 'object') Object.keys(rec.seen).forEach(n => { if (aFileName(n) && /^\d+x\d+:-?\d+:-?\d+$/.test(rec.seen[n])) sawFile(s, n, rec.seen[n]); });
  if (rec.tilePitch) s.tilePitch = rec.tilePitch;
  if (rec.sheet && rec.sheet.cw > 0) s.sheet = { cw: rec.sheet.cw, ch: rec.sheet.ch, gap: rec.sheet.gap || 0, ox: rec.sheet.ox || 0, oy: rec.sheet.oy || 0 };
  if (rec.cellPitch) s.cellPitch = rec.cellPitch;
  // the frame and the cell you were on come back too, clamped in case they no longer fit
  if (rec.cur > 0) s.cur = Math.min(frames.length - 1, Math.floor(rec.cur));
  if (sheetOf(s) && rec.sheetCur && rec.sheetCur.cx >= 0 && rec.sheetCur.cy >= 0) setCur(s, rec.sheetCur.cx, rec.sheetCur.cy);
  if (rec.board && rec.board.cols > 0 && rec.board.rows > 0) {
    s.board = { cols: rec.board.cols, rows: rec.board.rows, cells: (Array.isArray(rec.board.cells) ? rec.board.cells : []).map(c => c && c.cx >= 0 ? { cx: c.cx, cy: c.cy } : null) };
  }
  freshHistory(s);
  if (rec.disk && frames.length === rec.frames.length) markDisk(s, rec.disk.at > 0 ? +rec.disk.at : 0, typeof rec.disk.place === 'string' ? rec.disk.place : '');
  // kept before saving was tracked: the sizes of its files are let go of at the first
  // change, so a sprite that still has them is just as it was opened
  else if (!rec.disk && rec.disk !== false && s.bytes.length === frames.length && s.bytes.every(b => b > 0)) markDisk(s, 0, '');
  return s;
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
// Is what each sprite's files hold what is on screen, and is it what Myrling last saw there?
// Asked as the links come back, and of the sprite on screen whenever the window is
// returned to, since that is when another program has had its turn.
async function checkFiles(list) {
  const outside = [];
  for (const s of list) {
    if (S.sprites.indexOf(s) < 0 || s.w * s.h > 1 << 20) continue;   // a save looks at the big ones too
    const spots = spotsOf(s).filter(p => p.handle);
    if (!spots.length || writing) continue;
    const sig = fileSig(s), disk = s.disk, seen = s.seen, now = [];
    for (const p of spots) now.push(await fileNow(p));
    // drawn on or saved meanwhile, or nobody can say
    if (writing || s.disk !== disk || s.seen !== seen || fileSig(s) !== sig || now.indexOf('locked') >= 0) continue;
    const match = spots.map((p, j) => !!now[j] && (now[j].hash === pixelsHash({ w: s.w, h: s.h, px: s.frames[p.i] }) || now[j].hash === wouldWrite(s, p.i)));
    const news = spots.some((p, j) => !match[j] && now[j] && seen && seen[p.name] && now[j].hash !== seen[p.name]);
    const was = saveState(s), all = match.every(Boolean) && spots.length === s.frames.length, wasOut = s.outside;
    spots.forEach((p, j) => { if (match[j] && !(seen && seen[p.name] === now[j].hash)) sawFile(s, p.name, now[j].hash); });
    if (all && was === 'no') markDisk(s, 0, s.dest ? s.dest.label : s.handles[0].dir);
    if (!all && was !== 'no') s.disk = null;
    s.outside = news || (!all && was !== 'no' && now.some((d, j) => d && !match[j]));
    if (s.outside && !wasOut) outside.push(s.key);
    if (s.disk !== disk || s.seen !== seen || s.outside !== wasOut) changed(s);
  }
  if (outside.length) say('Changed outside Myrling: ' + someOf(outside) + '. Save compares the two before it writes.', 'bad');
}
window.addEventListener('focus', function () { if (spr() && !restoring) checkFiles([spr()]); });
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
  dropNote();
  loads++; restoring = false;
  S.sprites = []; S.si = -1; S.store.at = 0; S.store.bytes = 0; S.store.why = ''; S.store.stuck = false;
  dropSelection(true);   // whatever was floating went with its sprite
  setPlaying(false);
  selectSprite(-1);
  wiping = true;
  saveStore();   // nothing is open, so that is what is kept
  say('Forgotten. Nothing is open and nothing is kept.', 'good');
}

