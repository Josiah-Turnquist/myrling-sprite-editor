$('settings').onclick = function (e) { if (e.target === this) closeSettings(); };
$('bKeysReset').onclick = function () {
  KEYS = {};
  for (var a in KEY_DEFAULTS) KEYS[a] = KEY_DEFAULTS[a];
  keyWait = null;
  saveKeys(); drawKeys(); buildTools(); drawMirrorRow();
  say('The keys are back to the usual ones', 'good');
};
$('bSnap').onclick = snapAlpha;
$('bDismiss').onclick = function () { var s = spr(); if (s) s.softDismissed = true; checkAlpha(); };
$('bUndo').onclick = undo;
$('bRedo').onclick = redo;
$('bFlip').onclick = flipFrame;
$('bForget').onclick = forgetAll;
// the other way out of an unreadable kept copy: what is open now takes its place
$('bKeepMine').onclick = function () {
  if (!S.store.stuck) return;
  S.store.stuck = false; S.store.why = '';
  saveStore().then(function () {
    if (!S.store.why) say('What is open is kept now, in place of the copy that could not be read', 'good');
  });
};
$('zIn').onclick = function () { zoomAt(S.zoom + (S.zoom < 8 ? 1 : 4)); };
$('zOut').onclick = function () { zoomAt(S.zoom - (S.zoom <= 8 ? 1 : 4)); };
$('zoomLabel').onclick = function () { fitZoom(); redraw(); };
$('bGrid').onclick = function () { S.grid = !S.grid; this.className = S.grid ? 'on' : ''; redraw(); };
$('bGuides').onclick = function () { S.guides = !S.guides; this.className = S.guides ? 'on' : ''; redraw(); };
$('bOnion').onclick = function () { S.onion = !S.onion; this.className = S.onion ? 'on' : ''; redraw(); };
$('bPlay').onclick = function () { setPlaying(!S.playing); };
$('fps').oninput = function () {
  S.fps = parseInt(this.value, 10);
  $('fpsLabel').textContent = S.fps + (S.fps === 1 ? ' frame a second' : ' frames a second');
  $('fpsChip').textContent = S.fps + ' / s';
  UI.fps = S.fps; saveUI();
  if (S.playing) setPlaying(true);
};
if (+UI.fps >= 1 && +UI.fps <= 20) { $('fps').value = Math.round(+UI.fps); $('fps').oninput.call($('fps')); }
$('fpsChip').onclick = function (e) { e.stopPropagation(); $('speedPop').className = $('speedPop').className === 'panel show' ? 'panel' : 'panel show'; };
$('speedPop').onclick = function (e) { e.stopPropagation(); };
$('pick').oninput = function () { setColor(hex2rgb(this.value)); };
$('hex').oninput = function () { var c = hex2rgb(this.value); if (c) setColor(c); };
$('hex').onchange = function () {
  var c = hex2rgb(this.value);
  if (c) setColor(c); else { say('That is not a colour like #8bc250', 'bad'); this.value = rgb2hex(S.color); }
};

// the frame strip scrolls sideways with the wheel, now that its scrollbar is hidden
$('frames').addEventListener('wheel', function (e) {
  var el = this;
  if (el.scrollWidth <= el.clientWidth) return;
  e.preventDefault();
  el.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
}, { passive: false });

// drag and drop, anywhere on the window
var dragDepth = 0;
window.addEventListener('dragenter', function (e) {
  e.preventDefault();
  if (frameDrag !== null || spriteDrag !== null) return;   // a panel item on the move is not files arriving
  // nor is a bit of text dragged out of a box: only a drag carrying files asks for the drop
  var types = e.dataTransfer && e.dataTransfer.types;
  if (types && Array.prototype.indexOf.call(types, 'Files') < 0) return;
  dragDepth++; $('drop').className = 'show';
});
window.addEventListener('dragover', function (e) { e.preventDefault(); });
window.addEventListener('dragleave', function () { if (--dragDepth <= 0) { dragDepth = 0; $('drop').className = ''; } });
window.addEventListener('drop', function (e) {
  e.preventDefault(); dragDepth = 0; $('drop').className = '';
  if (frameDrag !== null) { frameDrag = null; drawFrames(); return; }   // let go outside the row: nothing moves
  if (spriteDrag !== null) { spriteDrag = null; drawStrip(); return; }
  var dt = e.dataTransfer;
  if (!dt) return;
  // let go over the frames row, with a sprite open, they are more frames for it. The veil
  // covers the window, so it is where the pointer is that says, not what it is over
  var into = spr(), r = $('stagebar').getBoundingClientRect();
  if (into && !(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) into = null;
  var go = function (files) { if (into) addFiles(into, files); else openFiles(files); };
  // everything is asked for while the event is still alive, before anything awaits: the
  // items are gone after it
  if (dt.items && dt.items.length && (dt.items[0].getAsFileSystemHandle || dt.items[0].webkitGetAsEntry)) {
    Promise.all(Array.prototype.map.call(dt.items, takeItem)).then(function (lists) {
      var files = [].concat.apply([], lists);
      if (files.length) go(files);
      else say('No PNG files in that drop', 'bad');
    });
    return;
  }
  if (dt.files && dt.files.length) go(dt.files);
});

// keys
// Cmd+S saves from anywhere, a text box included. With the name box focused it used to
// fall through to the browser's own Save Page. The box is let go of first, so a name
// typed and not yet entered is the name the files are written under.
function saveKey() {
  if ($('bSave').style.display !== 'none' && !$('bSave').disabled) $('bSave').click(); else exportAll(false, false);
}
window.addEventListener('keydown', function (e) {
  var el = e.target, t = el.tagName;
  if ((e.metaKey || e.ctrlKey) && !e.altKey && String(e.key).toLowerCase() === 's') {
    e.preventDefault();
    if (keyWait) { keyWait = null; drawKeys(); }
    if (drag) endDrag();
    if ((t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') && el.blur) el.blur();   // fires its change first
    // and should the change not have fired (a value put in by autofill or a script), the
    // name and the folder are taken from their boxes all the same
    var s = spr();
    if (s && $('key').value !== s.key) $('key').onchange();
    if (s && $('family').value !== s.family) $('family').onchange();
    if (e.shiftKey && FS_OK) saveAll(); else saveKey();
    return;
  }
  // Cmd with =, - or 0 zooms the canvas from anywhere, a text box included, and is taken
  // here: let past, the browser zoomed the whole page as well, and the Mac app's View
  // menu, which carries the same shortcuts, zoomed a second step
  if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[-+=_0]$/.test(e.key) && spr()) {
    e.preventDefault();
    if (keyWait) { keyWait = null; drawKeys(); }
    if (e.key === '0') $('zoomLabel').click();
    else if (e.key === '-' || e.key === '_') $('zOut').click();
    else $('zIn').click();
    return;
  }
  if (t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable) return;
  // a text box keeps every key. A slider, a tick box or a colour well only wants its
  // own arrows, space and Enter: blocking everything there left Cmd+Z and the tool keys
  // dead until the canvas was clicked
  if (t === 'INPUT') {
    if (!/^(range|checkbox|radio|color|button)$/.test(el.type)) return;
    if (/^(Arrow|Page|Home$|End$|Enter$| $)/.test(e.key)) return;
  }
  var meta = e.metaKey || e.ctrlKey;
  var bare = /^(Shift|Alt|Meta|Control|CapsLock|Fn|OS|Dead|Process|Unidentified)$/.test(e.key);
  // a keycap in Settings is waiting: this press is the new binding, nothing else. Shift
  // or Alt on their own are a hand on its way to a key, not the key
  if (keyWait) {
    if (bare) return;
    if (!meta) { e.preventDefault(); assignKey(e.key); return; }
    keyWait = null; drawKeys();
  }
  // the keyboard's own presses: Enter or Space on a focused button, or on a row acting as
  // one, presses it, and the arrows walk a row of choices. Only for focus the keyboard put
  // there: a click leaves the focus on a button too, and after a click Space is still
  // Play and the arrows still nudge, as they always were
  var kbFocus = el !== document.body && byKeyboard(el);
  if (kbFocus && !meta && (t === 'BUTTON' || el.getAttribute('role') === 'button')) {
    if (e.key === 'Enter' || e.key === ' ') {
      if (t !== 'BUTTON') { e.preventDefault(); if (!e.repeat) el.click(); }
      return;
    }
    var row = el.parentNode;
    if (row && (/(^| )seg( |$)/.test(row.className) || row.id === 'tabs') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      var sib = el;
      do { sib = e.key === 'ArrowLeft' ? sib.previousElementSibling : sib.nextElementSibling; } while (sib && sib.offsetParent === null);
      if (sib) { sib.focus(); sib.click(); }
      return;
    }
  }
  // a key that does something mid-stroke (undo, Esc, a tool, an arrow) lands after the
  // stroke is set down. Acting under it restored the stroke's saved frame over an undo,
  // and Esc or a tool key in the middle of moving a box threw on the next move. Zoom and
  // play only change the view, so a stroke carries on through them
  if (drag && !bare && (meta || !/^[-+=_0 ]$/.test(e.key))) endDrag();
  if (settingsOpen()) {
    if (e.key === 'Escape' || (meta && e.key === ',')) { e.preventDefault(); closeSettings(); }
    return;
  }
  if (genOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeGen(); }
    return;
  }
  if (sizeOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeSizeModal(); }
    return;
  }
  if (colOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeColModal(); }
    if (e.key === 'Enter' && !$('bColGo').disabled && e.target.tagName !== 'BUTTON') { e.preventDefault(); applyColours(); }
    return;
  }
  if (sheetModalOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeSheetModal(); }
    return;
  }
  if (importOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); cancelImport(); }
    return;
  }
  if (aiOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); cancelAi(); }
    return;
  }
  if (splitModalOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeSplitModal(); }
    return;
  }
  if (newSheetModalOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeNewSheetModal(); }
    if (e.key === 'Enter') { e.preventDefault(); makeNewSheet(); }
    return;
  }
  if (addSheetModalOpen()) {
    if (e.key === 'Escape') { e.preventDefault(); closeAddToSheetModal(); }
    return;
  }
  // a right-click menu is about the frame, the cell or the sprite it was opened on, and
  // a key can take that away under it (Backspace a frame, undo a ruling): its Duplicate
  // frame then threw on a frame that was gone. A key that acts shuts it first, as a
  // menu does, and Esc only shuts it. The keys that work the menu are its own: up and down
  // walk it (below), and Enter, Space and Tab act on the item that has the focus, which
  // shutting the menu first would take away before it could be pressed
  var menuKey = e.key === 'ArrowUp' || e.key === 'ArrowDown' ||
    ($('ctxMenu').contains(document.activeElement) && /^(Enter| |Tab)$/.test(e.key));
  if (!bare && !menuKey && $('ctxMenu').className === 'panel show') { closeCtx(); if (e.key === 'Escape') return; }
  // [ and ] walk the sheet a cell at a time; with Shift they select as they go
  // with Shift held most layouts send { and } rather than [ and ]
  var cellStep = e.key === '[' || e.key === '{' ? -1 : e.key === ']' || e.key === '}' ? 1 : 0;
  if (cellStep && !meta && sheetOf(spr())) {
    e.preventDefault();
    stepCell(cellStep, e.shiftKey);
    return;
  }
  // up and down walk an open menu rather than nudging the picture behind it
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && $('ctxMenu').className === 'panel show') {
    e.preventDefault();
    var mb = Array.prototype.slice.call($('ctxMenu').querySelectorAll('button:not(:disabled)'));
    var mi = mb.indexOf(document.activeElement);
    if (mb.length) mb[(mi + (e.key === 'ArrowDown' ? 1 : mb.length - 1 + (mi < 0 ? 1 : 0))) % mb.length].focus();
    return;
  }
  if (e.key === 'Escape' && $('imgMenu').className === 'show') { $('imgMenu').className = ''; return; }
  if (e.key === 'Escape' && ($('addMenu').className === 'show' || $('keptPop').className === 'panel show' || $('speedPop').className === 'panel show')) {
    $('addMenu').className = ''; $('keptPop').className = 'panel'; $('speedPop').className = 'panel'; return;
  }
  if (meta && e.key === ',') { e.preventDefault(); openSettings(); return; }
  if (meta && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (meta && e.key.toLowerCase() === 'c') { e.preventDefault(); if (frameFocus || !S.sel) copyFrame(); else copySel(false); return; }
  if (meta && e.key.toLowerCase() === 'x') { e.preventDefault(); if (frameFocus || !S.sel) cutFrame(); else copySel(true); return; }
  if (meta && e.key.toLowerCase() === 'v') {
    e.preventDefault();
    // with no box and no frame clicked, whichever was copied last is what comes back:
    // a frame copied after a box used to lose to the older box
    if (frameFocus || (!S.sel && FRAME_CLIP && (!CLIP || FRAME_CLIP.after === CLIP))) pasteFrame(); else pasteClip();
    return;
  }
  if (meta && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (!meta && !e.altKey && !e.shiftKey) {
    var k = e.key.toLowerCase();
    for (var i = 0; i < KEY_ACTIONS.length; i++) {
      // a held key repeats; for onion and grid that flickered them on and off
      if (KEYS[KEY_ACTIONS[i][0]] === k) { e.preventDefault(); if (!e.repeat) KEY_ACTIONS[i][2](); return; }
    }
  }
  switch (e.key) {
    case 'z': case 'Z': if (e.shiftKey) { redo(); } break;
    case '+': case '=': $('zIn').click(); break;
    case '0': $('zoomLabel').click(); break;
    case '-': case '_': $('zOut').click(); break;
    case 'Escape': dropSelection(); redraw(); break;
    case 'Delete': case 'Backspace':
      // a clicked frame tile takes the key; otherwise a box clears its pixels
      if (frameFocus) { e.preventDefault(); deleteFrame(); }
      else if (S.sel) { e.preventDefault(); clearSelection(); }
      break;
    case 'ArrowLeft': e.preventDefault(); nudge(-1, 0); break;
    case 'ArrowRight': e.preventDefault(); nudge(1, 0); break;
    case 'ArrowUp': e.preventDefault(); nudge(0, -1); break;
    case 'ArrowDown': e.preventDefault(); nudge(0, 1); break;
    case ' ': e.preventDefault(); if (!e.repeat) setPlaying(!S.playing); break;
  }
});
// Escape shuts the open dialog from inside one of its boxes too. The handler above lets
// every press in a text box through untouched, which left the PixelLab prompt (focused
// the moment the dialog opens) with no way out but the mouse.
window.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || keyWait) return;
  var t = e.target.tagName;
  if (t !== 'INPUT' && t !== 'TEXTAREA') return;
  var shut = [[genOpen, closeGen], [settingsOpen, closeSettings], [sizeOpen, closeSizeModal], [colOpen, closeColModal],
    [sheetModalOpen, closeSheetModal], [splitModalOpen, closeSplitModal],
    [newSheetModalOpen, closeNewSheetModal], [addSheetModalOpen, closeAddToSheetModal],
    [importOpen, cancelImport], [aiOpen, cancelAi]];
  for (var i = 0; i < shut.length; i++) {
    if (shut[i][0]()) { e.preventDefault(); e.target.blur(); shut[i][1](); return; }
  }
  if ($('addMenu').className === 'show' && $('addMenu').contains(e.target)) { e.target.blur(); closeAddMenu(); }
});
// Tab stays inside an open dialog, round and round, rather than wandering off into the
// panels behind the veil where nothing it lands on can be seen or pressed
var MODAL_IDS = ['settings', 'gen', 'sizeModal', 'colModal', 'sheetModal', 'splitModal', 'newSheetModal', 'addSheetModal', 'importModal', 'aiModal'];
window.addEventListener('keydown', function (e) {
  if (e.key !== 'Tab' || e.defaultPrevented) return;
  var box = null;
  MODAL_IDS.forEach(function (id) { if (!box && $(id).className === 'show') box = $(id).querySelector('.box'); });
  if (!box) return;
  var all = Array.prototype.filter.call(box.querySelectorAll(FOCUSABLE), function (n) {
    return !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null;
  });
  if (!all.length) return;
  var a = document.activeElement, first = all[0], last = all[all.length - 1];
  if (!box.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
});
window.addEventListener('keyup', function (e) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    settleNudge();
    commit();
  }
});
window.addEventListener('resize', function () { if (spr()) { paintCanvas(); fitStagebar(); } drawPreview(); });
