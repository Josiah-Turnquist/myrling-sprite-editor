// ---------- is it saved ----------
// s.disk is what its files hold: { sig, at, place }, where sig is the name and the pixels
// as they were when the files were opened or last written, at is when Myrling wrote them
// (0 if it only opened them) and place is the folder. Comparing with that, rather than
// raising a flag at every change, means an undo back to the saved picture is saved again.
var STEP_HASH = new WeakMap();   // a step's frames never change, so each is hashed once
function fileSig(s) {
  var h = s.hist[s.hi], size = { w: s.w, h: s.h };
  // a step that is still loose (a paste floating, a nudge held down) only happens to the
  // sprite on screen; every other one is exactly its last step
  var live = s === spr() && (!isHeavy(s) || !!lift);
  return s.key + ' ' + s.w + 'x' + s.h + ' ' + s.frames.map(function (f, i) {
    var kept = h && h.frames[i];
    if (!kept || kept.w !== s.w || kept.h !== s.h || (live && !samePacked(f, s.w, s.h, kept))) return frameHash(size, f.byteOffset & 3 ? f.slice() : f);
    if (!STEP_HASH.has(kept)) STEP_HASH.set(kept, frameHash(size, f.byteOffset & 3 ? f.slice() : f));
    return STEP_HASH.get(kept);
  }).join(' ');
}
function markDisk(s, at, place) { s.disk = { sig: fileSig(s), at: at || 0, place: place || '' }; s.outside = false; }
// 'no': its files do not have this. 'yes': saved since it was opened. 'same': just as opened
function saveState(s) {
  if (!s.disk || s.disk.sig !== fileSig(s)) return 'no';
  return s.disk.at ? 'yes' : 'same';
}
// after a write: only if nothing was drawn while it ran, since then nobody can say which
// of the two the files hold
function wroteDisk(s, sig, place) {
  if (fileSig(s) === sig) markDisk(s, Date.now(), place); else s.disk = null;
}
var SAVE_WORDS = { no: 'Not saved', yes: 'Saved', same: 'No changes' };
function drawSaved() {
  var s = spr(), pill = $('savePill'), n = 0;
  S.sprites.forEach(function (x) { if (saveState(x) === 'no') n++; });
  $('unsavedN').textContent = n + ' not saved';
  $('unsavedN').style.display = n ? '' : 'none';
  $('bSaveAll').style.display = n > 1 && FS_OK ? '' : 'none';
  $('unsavedN').title = 'Go to the next sprite that is not saved';
  pill.style.display = s ? '' : 'none';
  if (!s) return;
  var st = saveState(s);
  if (st === 'no' && s.outside) {
    pill.textContent = 'File changed'; pill.className = 'pill bad';
    pill.title = 'Something other than Myrling changed the file since. Saving here writes over that.';
    return;
  }
  pill.textContent = SAVE_WORDS[st];
  pill.className = 'pill' + (st === 'yes' ? ' ok' : (st === 'same' ? ' same' : ''));
  pill.title = st === 'no' ? 'What you see is not in a file yet. Myrling keeps a copy here, but the game reads the files.'
    : (st === 'yes' ? 'Saved ' + when(s.disk.at) + (s.disk.place ? ' to ' + s.disk.place : '') : 'Just as it was when you opened it');
}
function nextUnsaved() {
  for (var k = 1; k <= S.sprites.length; k++) {
    var i = (Math.max(0, S.si) + k) % S.sprites.length;
    if (saveState(S.sprites[i]) === 'no') { if (i !== S.si) selectSprite(i); return; }
  }
}
// 200 steps back, and strokes cost so little (see pack) that even a big sheet gets them all.
// What changes every pixel, a flip or a tint, still costs a whole copy, so a sprite's steps
// are also held to 96 MB. Two copies is the floor so the last change can still be undone.
// HIST_ALL is the same kind of limit over every sprite open at once. Each sprite keeping
// its own share let ten big pictures hold gigabytes of undo between them, and nothing said
// stop. Past HIST_ALL the oldest step anywhere goes first, whichever sprite it is in, so
// the sprites you have left alone lose their far past before the one you are drawing
// on loses any of its. No sprite is ever taken below the step before the one on screen:
// the last stroke can always be undone, even if that leaves the total over.
var HIST_STEPS = 200, HIST_BYTES = 96 * 1024 * 1024, HIST_ALL = 200 * 1024 * 1024;
// The bytes a sprite's undo holds beyond the oldest step, which is there whatever happens. A
// step shares squares only with the one made just before it, and steps only leave from the
// two ends, so dropping the oldest frees what the next had to make for itself.
function histHeld(s) {
  var n = 0;
  for (var i = 1; i < s.hist.length; i++) n += s.hist[i].own;
  return n;
}
function trimAllHistory() {
  var held = S.sprites.map(histHeld), total = 0, i;
  for (i = 0; i < held.length; i++) total += held[i];
  while (total > HIST_ALL) {
    var at = -1;
    for (i = 0; i < S.sprites.length; i++) {
      var x = S.sprites[i];
      if (x.hi >= 2 && (at < 0 || x.hist[0].t < S.sprites[at].hist[0].t)) at = i;
    }
    if (at < 0) return;   // everyone is down to the step before their last
    var s = S.sprites[at];
    s.hist.shift(); s.hi--;
    var now = histHeld(s);
    total -= held[at] - now; held[at] = now;
  }
}
// The one way a changed picture is finished. It makes the step to undo to, and has the page
// checked, backed up and redrawn, so whoever changes pixels calls this and nothing else.
// The sprite can be named, for a stroke that has to land on the sprite it began on. byHand
// is for pixels you placed yourself, stroke by stroke. Says whether a step was made.
function commit(s, byHand) {
  s = s || spr(); if (!s) return false;
  // the new step shares every frame the head already holds as it is, so a frame the head
  // does not share is exactly a frame that changed: nothing shared differently, no grid
  // or size change, is the same as sameAsHead, found without comparing everything twice
  var head = s.hist[s.hi], snap = snapshot(s, head);
  if (head && head.w === snap.w && head.h === snap.h && sameGrid(head.sheet, snap.sheet) &&
      head.frames.length === snap.frames.length &&
      snap.frames.every(function (f, i) { return f === head.frames[i]; })) {
    // nothing to keep, but a scale by 1 or a flip that gives the same picture back has
    // still moved the cell numbers on (carryGrid). The step on screen takes the new
    // numbering, or noteWhere, which only writes into a step of the same numbering,
    // forgot every cell and board square chosen from here to the next change
    head.gen = s.gridGen || 0;
    if (!byHand) checkAlpha();
    redraw();
    return false;
  }
  // the step being left keeps the cell you were on, as an undo or a turn leaves it: an
  // undo back into it from another numbering brings that cell back, not the one it began with
  noteWhere(s);
  s.hist.length = s.hi + 1;
  s.hist.push(snap);
  while (s.hist.length > HIST_STEPS || (s.hist.length > 2 && histHeld(s) > HIST_BYTES)) s.hist.shift();
  s.hi = s.hist.length - 1;
  trimAllHistory();
  s.bytes = [];
  settle(s, byHand);
  return true;
}
// Everything else about a sprite, or about which are open: a name, a folder, a grid read off
// a file, the order of the list. Said here once, it is backed up, checked again and drawn.
function changed(s) { settle(s, true); }
// shown but not kept: what a dialog would do, before it is told to
function tryOn(s, frames) { s.frames = frames; touched(s); redraw(); }
function settle(s, byHand) {
  touched(s);
  scheduleSave();
  // the bar about part see-through pixels waits for something other than your own strokes to
  // put them there, but goes as soon as the last one has
  if (!byHand || $('alphabar').className === 'show') checkAlpha();
  redraw();
}
// puts a step back, and says whether that step was a ruling of the grid (a new grid on
// the same picture), which the status line names so an undo of it is never a surprise
function restore(snap) {
  var s = spr();
  var regrid = !sameGrid(sheetOf(s), snap.sheet) && snap.w === s.w && snap.h === s.h;
  s.w = snap.w; s.h = snap.h; s.cur = Math.min(snap.cur, snap.frames.length - 1);
  s.frames = snap.frames.map(function (f, i) { return sameFile(unpack(f), { file: (snap.files || [])[i] }); });
  s.sheet = copyGrid(snap.sheet);
  // across a turn, a flip, a trim or a re-rule the cell numbers mean other tiles, so the
  // cell and the board come back as they were beside that step. Within one ruling they
  // are left where you put them
  if ((snap.gen || 0) !== (s.gridGen || 0)) {
    s.sheetCur = snap.sheetCur ? { cx: snap.sheetCur.cx, cy: snap.sheetCur.cy } : null;
    // no board beside that step means none yet: one laid since is in the other numbering,
    // and kept it put every square on another tile
    s.board = snap.board ? { cols: snap.board.cols, rows: snap.board.rows, cells: copyCells(snap.board.cells) } : null;
    s.gridGen = snap.gen || 0;
    unpen();
  }
  s.bytes = [];
  changed(s);
  return regrid;
}
function undo() {
  if (drag) endDrag();   // the toolbar and the Mac menu call in here without a key
  var s = spr(); if (!s || !s.hist[s.hi]) return;
  // a change not in the history yet (a paste still floating, pixels nudged before the
  // key came up) is the step to take back; stepping past it lost two steps at once
  var loose = !sameAsHead(s);
  // a paste that changed nothing (clear pixels, or the same ones) with nothing behind it:
  // the button says it can be taken back, so it is
  // ...and so is one with steps behind it: the undo takes back the float and stops there,
  // rather than going on to take the step before it as well
  if (!loose && lift) { dropSelection(true); redraw(); return; }
  if (!loose && s.hi <= 0) return;
  dropSelection(true);
  noteWhere(s);
  if (!loose) s.hi--;
  var regrid = restore(s.hist[s.hi]);
  say(regrid ? 'Undone. The grid is back to how it was ruled before.' : 'Undone');
}
function redo() {
  if (drag) endDrag();
  var s = spr(); if (!s || s.hi >= s.hist.length - 1) return;
  dropSelection(true);
  noteWhere(s);
  s.hi++;
  var regrid = restore(s.hist[s.hi]);
  say(regrid ? 'Redone. The grid is ruled the new way again.' : 'Redone');
}

