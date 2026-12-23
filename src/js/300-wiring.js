// ---------- wiring ----------
// the fields whose label is a word laid beside them rather than tied to them, named for
// a screen reader; a mouse user reads the word, a listener hears this
var FIELD_NAMES = {
  pick: 'Colour', hex: 'Colour as hex', sprayR: 'Spray size', sprayD: 'Spray flow',
  tilePitch: 'Repeat every, in pixels', fps: 'Play speed, frames a second',
  szT: 'Add to the top', szB: 'Add to the bottom', szL: 'Add to the left', szR: 'Add to the right',
  szW: 'Width', szH: 'Height', szF: 'Scale factor', szWhat: 'What to scale',
  shCW: 'Cell width', shCH: 'Cell height', shOX: 'Margin x', shOY: 'Margin y', shGap: 'Gap',
  shCols: 'Columns to grow to', shRows: 'Rows to grow to',
  nsCell: 'Cell size in pixels', nsCols: 'Columns', nsRows: 'Rows', nsName: 'Name',
  asInto: 'Into which sheet', plKey: 'PixelLab API key', plPrompt: 'What to draw',
  plSize: 'Size', plCount: 'How many', refDraft: 'An open sprite to add as a reference', ruleDraft: 'New rule'
};
Object.keys(FIELD_NAMES).forEach(function (id) { if ($(id)) $(id).setAttribute('aria-label', FIELD_NAMES[id]); });
buildTools();
drawKeys();
setTool('pencil');
setColor(S.color);
function drawGrounds() {
  var box = $('bgs'), fk = focusMark(box);
  box.innerHTML = '';
  GROUNDS.forEach(function (g) {
    var b = document.createElement('b');
    b.style.background = 'center/cover url("' + groundArt(g).tiles[0].u + '")';
    b.style.imageRendering = 'pixelated';
    b.className = g.id === S.ground.id ? 'on' : '';
    b.title = g.name + '. Right click to use your own tiles';
    asButton(b, 'Ground: ' + g.name);
    // a filled ground would hide the one just chosen; tiles painted by hand stay
    b.onclick = function () { S.ground = g; if (MAP.fill >= 0) { mapStep(); MAP.fill = -1; saveMap(); } drawGrounds(); drawPreview(); drawFrames(); };
    b.oncontextmenu = function (e) { S.ground = g; drawGrounds(); drawPreview(); drawFrames(); groundMenu(e, g); };
    box.appendChild(b);
  });
  focusBack(box, fk);
}
drawGrounds();
SCALES.forEach(function (n) {
  var b = document.createElement('button');
  b.textContent = n + '\u00d7';
  b.className = n === S.scale ? 'on' : '';
  b.title = n + ' screen pixel' + (n === 1 ? '' : 's') + ' to one drawn pixel';
  b.onclick = function () {
    S.scale = n;
    UI.scale = n; saveUI();
    Array.prototype.forEach.call($('scales').children, function (c) { c.className = ''; });
    b.className = 'on';
    drawPreview();
  };
  $('scales').appendChild(b);
});
if (SCALES.indexOf(+UI.scale) >= 0) { S.scale = +UI.scale; Array.prototype.forEach.call($('scales').children, function (c, i) { c.className = SCALES[i] === S.scale ? 'on' : ''; }); }

// the picker is what hands back writable handles, which is what makes Save over work.
// A browser without it, or one that refuses it here, gets the plain input as before.
var pickerBroken = false;
// Where the work is. Opening or saving anywhere sets this, and from then on the
// pickers start there and a brand new sprite saves there instead of downloading.
// In a browser the handles cannot survive a reload, so only the label is kept; after one the
// path bar says the folder has to be opened again rather than pretending it is set. The
// Mac app can be asked for the folder back (see relink).
var PLACE = { startIn: null, dir: null, label: '' };
function rememberPlace(startIn, dirHandle, label) {
  if (startIn) PLACE.startIn = startIn;
  if (dirHandle) { PLACE.dir = dirHandle; UI.placeDir = isLink(dirHandle.id) ? dirHandle.id : ''; saveUI(); }
  if (label) { PLACE.label = label; UI.placeLabel = label; saveUI(); }
}
// the picker options: a stable id lets Chrome reopen where it was last time, even in a
// new session, and startIn puts it in this session's folder
function pickerOpts(extra) {
  var o = { id: 'myrling-art' };
  for (var k in extra) o[k] = extra[k];
  if (PLACE.startIn) o.startIn = PLACE.startIn;
  return o;
}
function callPicker(fn, extra) {
  try { return fn(pickerOpts(extra)); }
  catch (e) { return fn(extra || {}); }   // an engine that dislikes the options
}
// a new sprite belongs where the last one came from, if that is still open to us
function defaultDest(s) {
  if (s && !s.dest && PLACE.dir) s.dest = { handle: PLACE.dir, label: PLACE.label || PLACE.dir.name };
}
$('bOpen').onclick = function () {
  closeAddMenu();
  if (pickerBroken || !window.showOpenFilePicker) { $('file').click(); return; }
  callPicker(window.showOpenFilePicker, {
    multiple: true,
    types: [{ description: 'PNG images and zips', accept: { 'image/png': ['.png'], 'application/zip': ['.zip'] } }]
  }).then(function (hs) {
    return Promise.all(hs.map(function (h) {
      return h.getFile().then(function (f) { f.handle = h; f.path = h.path || ''; return f; });
    })).then(function (files) { if (files.length) openFiles(files); });
  }).catch(function (err) {
    if (err && err.name === 'AbortError') return;   // the picker was closed, nothing to open
    pickerBroken = true;
    $('file').click();
  });
};
// a folder: Chrome and Edge hand one over writable, the others as a plain list of files.
// The Mac app takes folders in Open itself
$('bOpenDir').onclick = function () {
  closeAddMenu();
  if (!window.showDirectoryPicker) { $('dirFile').click(); return; }
  callPicker(window.showDirectoryPicker, {}).then(function (h) {
    return walkHandle(h, h.name, []).then(openFiles);
  }).catch(function (err) { if (!err || err.name !== 'AbortError') $('dirFile').click(); });
};
$('dirFile').onchange = function (e) {
  var list = Array.prototype.slice.call(e.target.files);
  list.forEach(function (f) { f.path = (f.webkitRelativePath || '').replace(/\/?[^\/]*$/, ''); });
  e.target.value = '';
  if (list.length) openFiles(list);
};
$('file').onchange = function (e) { openFiles(e.target.files); e.target.value = ''; };
$('fileFrame').onchange = function (e) {
  var s = spr(), files = Array.prototype.slice.call(e.target.files);
  e.target.value = '';
  if (s && files.length) addFiles(s, files);
};
$('bNew').onclick = function () {
  closeAddMenu();
  var n = Math.max(4, Math.min(1024, parseInt($('newSize').value, 10) || 16));
  // the next free spriteN: after a close, the count alone can land on a name in use
  var taken = {}; S.sprites.forEach(function (x) { taken[x.key] = 1; });
  var nn = S.sprites.length + 1;
  while (taken['sprite' + nn]) nn++;
  var name = 'sprite' + nn;
  var made = makeSprite(name, n, n, [blank(n, n)], cleanName($('family').value));
  defaultDest(made);
  S.sprites.push(made);
  selectSprite(S.sprites.length - 1);
  scheduleSave();
  say('New blank sprite, ' + n + ' by ' + n + (made.dest ? '. Save puts it in ' + made.dest.label : ''));
};
// the old Close button, kept as a shell: it asks twice through the list's own cross
$('bClose').onclick = function () { if (S.si >= 0) closeSprite(S.si); };
$('bExport').onclick = function () { exportAll(false, false); };
$('bExport1').onclick = function () { exportAll(true, false); };
$('bForce').onclick = function () { exportAll(false, true); };
// a refused save arms the button the way Close arms itself: a second press goes anyway
var saveArmed = false, saveArmTimer = null;
function disarmSave() {
  saveArmed = false;
  if (saveArmTimer) { clearTimeout(saveArmTimer); saveArmTimer = null; }
  var b = $('bSave'), s = spr();
  b.textContent = saveWord(s); b.className = '';
}
// nowhere to write yet, and a folder can be picked: Save asks for one and goes on
function asksWhere(s) { return !!(s && window.showDirectoryPicker && !s.dest && !canSaveOver(s)); }
function saveWord(s) { return s && s.dest ? 'Save' : (asksWhere(s) ? 'Save\u2026' : 'Save over'); }
$('bSave').onclick = function () {
  var forced = saveArmed, s = spr();
  disarmSave();
  var go = function () {
    if (!saveOver(forced)) return;
    saveArmed = true;
    $('bSave').textContent = 'Save anyway?'; $('bSave').className = 'danger';
    saveArmTimer = setTimeout(disarmSave, 4000);
  };
  if (!asksWhere(s)) { go(); return; }
  // the panel does not hold the window, so another sprite may be on screen by the answer
  pickPlace(s).then(function (ok) { if (ok && spr() === s) go(); });
};
$('key').oninput = function () { drawPathBar(); };
$('key').onchange = function () {
  var s = spr(); if (!s) { drawPathBar(); return; }
  var was = s.key;
  s.key = cleanName($('key').value) || 'sprite';
  $('key').value = s.key; $('key').title = s.key;
  touched(s); scheduleSave(); redraw();
  // two sprites of one name write the same files, and the second save quietly wins
  var twin = S.sprites.some(function (x) { return x !== s && x.key === s.key; });
  if (twin && s.key !== was) say('Another open sprite is called ' + s.key + ' too. Saving either writes the same files, so rename one of them.', 'bad');
};
$('family').oninput = function () { drawPathBar(); };
$('family').onchange = function () {
  var f = cleanName($('family').value) || 'creatures';
  $('family').value = f;
  var s = spr(); if (s) { s.family = f; touched(s); scheduleSave(); }
  redraw();
};
// picks the folder a sprite saves into, and says whether one was picked
function pickPlace(s) {
  return callPicker(window.showDirectoryPicker, {}).then(function (dh) {
    return askWrite(dh).then(function (ok) {
      if (!ok) { say('The browser was not allowed to write in that folder. Nothing changed.', 'bad'); return false; }
      var label = dh.dir || dh.name, fam = familyOf({ dir: dh.dir || '' });
      // the others from this same folder that have lost their links: they came from files,
      // and art-live/npcs is where every npcs sprite lives
      var kin = fam ? S.sprites.filter(function (x) { return x !== s && x.opened && x.family === fam && !x.dest && !(x.handles || []).length; }) : [];
      kin.concat(s).forEach(function (x) {
        // one just as it was opened, from a place nobody wrote down, is taken to be from here
        var home = x.disk && (x.disk.place === label || (!x.disk.place && x.opened && x.family === fam));
        if (home) x.disk.place = label; else x.disk = null;
        x.dest = { handle: dh, label: label };
        x.destWrote = null;   // nothing of this sprite is in the new folder yet
      });
      rememberPlace(dh, dh, label);
      scheduleSave(); redraw();
      // where the folder can be read, look rather than suppose
      if (dh.id || !document.documentElement.classList.contains('mac')) checkFiles(kin);
      say('Saving goes to ' + label + ' now, and new sprites go there too.' +
        (kin.length ? ' So do ' + kin.length + ' more ' + fam + (kin.length === 1 ? ' sprite' : ' sprites') + ' that had lost ' + (kin.length === 1 ? 'its' : 'their') + ' folder: ' + someOf(kin.map(function (x) { return x.key; })) + '.' : ''), 'good');
      return true;
    });
  }).catch(function (err) {
    if (!err || err.name !== 'AbortError') say('The folder picker did not open. Nothing changed.', 'bad');
    return false;
  });
}
$('pbPath').onclick = function () {
  var s = spr(); if (!s) { say('Nothing open', 'bad'); return; }
  if (!window.showDirectoryPicker) { say('This browser cannot pick a folder. Chrome, Edge or the Mac app can.', 'bad'); return; }
  pickPlace(s);
};
// the rest of the redesign's wiring: the add menu, the tabs, references, rules, corners
$('unsavedN').onclick = nextUnsaved;
$('bSaveAll').onclick = saveAll;
$('bAdd').onclick = function (e) { e.stopPropagation(); $('addMenu').className = $('addMenu').className === 'show' ? '' : 'show'; };
$('addMenu').onclick = function (e) { e.stopPropagation(); };
function closeAddMenu() { $('addMenu').className = ''; }
// WebKit opens the menu for a Control-click on the press and still sends a click on the
// release, which shut the menu the moment it opened (and selected the row under it). On a
// Mac that click is the secondary click's, so it goes no further
window.addEventListener('click', function (e) {
  if (MAC && e.ctrlKey && e.button === 0) { e.stopPropagation(); e.preventDefault(); }
}, true);
document.addEventListener('click', function () { closeCtx(); $('addMenu').className = ''; $('keptPop').className = 'panel'; $('speedPop').className = 'panel'; $('imgMenu').className = ''; });
$('keptNote').onclick = function (e) { e.stopPropagation(); $('keptPop').className = $('keptPop').className === 'panel show' ? 'panel' : 'panel show'; };
$('keptPop').onclick = function (e) { e.stopPropagation(); };
function showTab(which) {
  if (which !== 'Checks') which = 'Game';   // Colour lives in the tools panel now
  UI.tab = which; saveUI();
  ['Game', 'Checks'].forEach(function (n) {
    $('tab' + n).className = n === which ? 'on' : '';
    $('pane' + n).className = 'pane' + (n === which ? ' on' : '');
  });
  if (which === 'Game') { drawPreviewMode(); drawPreview(); }
  toolsFollow();
}
$('tabGame').onclick = function () { showTab('Game'); };
$('pvModes').onclick = function (e) {
  var b = e.target.closest('button'); if (!b) return;
  UI.pvModeSet = true;   // your choice from here on, not the folder's
  setPreviewMode(b.getAttribute('data-mode'));
};
$('tilePitch').oninput = function () {
  var s = spr(); if (!s) return;
  var v = parseInt(this.value, 10);
  if (!(v >= 1)) return;
  // on a sheet the number is the cell's pitch, and the whole picture's is left alone
  var g = sheetOf(s);
  if (g) s.cellPitch = Math.min(g.cw, v); else s.tilePitch = Math.min(s.w, v);
  scheduleSave();
  redraw();   // the lap is what the tile and edge checks measure, so they follow it too
};
$('bRowVariants').onclick = function () {
  UI.rowVariants = UI.rowVariants === false; saveUI();
  drawPreviewMode(); drawPreview();
};
function toggleSeams() {
  UI.showSeams = UI.showSeams === false; saveUI();
  drawPreviewMode(); drawPreview();
}
$('bSeams').onclick = toggleSeams;
$('bBoardSeams').onclick = toggleSeams;
$('cellMap').onclick = function (e) {
  var s = spr(); if (!sheetOf(s)) return;
  // measured off the picture as it is laid out, inside its border, so a map the panel has
  // squeezed still hands back the cell that was clicked
  var r = this.getBoundingClientRect();
  var c = cellAt(s, Math.floor((e.clientX - r.left - this.clientLeft) * s.w / Math.max(1, this.clientWidth)),
    Math.floor((e.clientY - r.top - this.clientTop) * s.h / Math.max(1, this.clientHeight)));
  if (c) setSheetCell(c.cx, c.cy);
};
$('bBoardClear').onclick = clearBoard;
$('bBoardFill').onclick = fillBoard;
$('boardSize').onclick = cycleBoardSize;
// laying cells on the board: drag to paint with the current cell, right button or Alt to
// lift, Shift to pick up whatever is under the cursor and work on that instead
var boardDrag = 0, boardLast = -1;
function boardPointer(e, down) {
  if (previewMode() !== 'board') return;
  var s = spr(); if (!sheetOf(s)) return;
  var r = pv.getBoundingClientRect();
  var i = boardIndexAt(e.clientX - r.left, e.clientY - r.top);
  if (i < 0) return;
  e.preventDefault();
  if (down && e.shiftKey) {
    var b = boardOf(s), had = b.cells[i];
    if (had) setSheetCell(had.cx, had.cy);
    return;
  }
  var lift = secondary(e) || (e.buttons & 2) || e.altKey;
  if (down) { boardDrag = lift ? 2 : 1; boardLast = -1; try { pv.setPointerCapture(e.pointerId); } catch (err) { /* no capture, the move still lands */ } }
  var what = boardDrag === 2 || lift ? null : curCell(s), cols = BOARD_GEO.cols;
  // a quick drag skips squares between one move and the next, so walk the squares between
  // the last one and this one, the way a pencil stroke joins its points
  if (boardLast >= 0 && boardLast !== i) {
    var x0 = boardLast % cols, y0 = (boardLast - x0) / cols, x1 = i % cols, y1 = (i - x1) / cols;
    var n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (var k = 1; k < n; k++) paintBoard(Math.round(y0 + (y1 - y0) * k / n) * cols + Math.round(x0 + (x1 - x0) * k / n), what);
  }
  boardLast = i;
  paintBoard(i, what);
}
pv.addEventListener('pointerdown', function (e) { boardPointer(e, true); });
pv.addEventListener('pointermove', function (e) { if (boardDrag) boardPointer(e, false); });
pv.addEventListener('pointerup', function (e) {
  boardDrag = 0;
  try { pv.releasePointerCapture(e.pointerId); } catch (err) { /* it was never captured */ }
});
pv.addEventListener('pointercancel', function () { boardDrag = 0; });
pv.addEventListener('contextmenu', function (e) { if (previewMode() === 'board') e.preventDefault(); });
$('sprayR').oninput = function () { UI.sprayR = parseInt(this.value, 10); saveUI(); $('sprayRN').textContent = sprayRadius(); };
$('sprayD').oninput = function () { UI.sprayD = parseInt(this.value, 10); saveUI(); $('sprayDN').textContent = sprayFlow(); };
$('bShapeFill').onclick = function () { UI.shapeFill = true; saveUI(); drawShapeRow(); };
$('bShapeOutline').onclick = function () { UI.shapeFill = false; saveUI(); drawShapeRow(); };
drawShapeRow();
drawMirrorRow();
$('bTileOffset').onclick = function () {
  UI.tileOffset = !UI.tileOffset; saveUI();
  drawPreviewMode(); drawPreview();
};
// a rule marked off is written into the kept choices once, so the box in the editor and
// the rule that actually runs are the same thing; ticking it on then works as it looks
if (!UI.ruleSeed) {
  UI.ruleOff = UI.ruleOff || {};
  RULE_DEFS.forEach(function (r) { if (r.off && !(r.id in UI.ruleOff)) UI.ruleOff[r.id] = true; });
  UI.ruleSeed = 1;
  saveUI();
}
drawPreviewMode();
$('tabChecks').onclick = function () { showTab('Checks'); };
$('lookPill').onclick = function () {
  showTab('Checks');
  var first = document.querySelector('#checks .chk.bad') || document.querySelector('#checks .chk.warn');
  if (first) {
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    first.style.transition = 'none'; first.style.background = 'rgba(201,162,74,.16)';
    setTimeout(function () { first.style.transition = 'background 1s'; first.style.background = ''; }, 800);
  }
};
$('bPlay2').onclick = function () { setPlaying(!S.playing); };
$('bEditRefs').onclick = function () { refsEditing = !refsEditing; drawRefs(); };
$('bAddRef').onclick = function () { addRefSprite($('refDraft').value); $('refDraft').value = ''; };
$('refDraft').onkeydown = function (e) { if (e.key === 'Enter') { addRefSprite(this.value); this.value = ''; } };
$('bRefPng').onclick = function () { pickArt(function (all) { all.forEach(function (d) { addRefPng(d.label, d.uri); }); }); };
$('bGround').onclick = function (e) { groundMenu(e, S.ground); };
$('rimOn').onchange = function () { keepRim('on', this.checked); };
$('rimOthers').onchange = function () { keepRim('refs', this.checked); };
$('rimInk').oninput = function () { keepRim('c', this.value); };
$('rimPx').oninput = function () { keepRim('px', +this.value); };
drawRim();
$('bPaintGround').onclick = function () { editGround(!groundEditing); };
$('bGroundFill').onclick = function () { mapStep(); MAP.at = {}; MAP.fill = mapTileNo(groundBrush); saveMap(); drawPreview(); };
$('bGroundClear').onclick = function () { mapStep(); MAP.at = {}; MAP.fill = -1; saveMap(); drawPreview(); };
$('bGroundUndo').onclick = function () {
  if (!mapUndo.length) { say('Nothing painted to undo'); return; }
  var was = JSON.parse(mapUndo.pop());
  MAP.tiles = readTiles(was.tiles); MAP.at = was.at; MAP.fill = was.fill; saveMap(); drawPreview();
};
$('bGroundAdd').onclick = function () {
  pickArt(function (all) {
    var add = [].concat.apply([], all.map(cutTiles)).filter(function (t) { return !MAP.mine.some(function (m) { return sameTile(m, t); }); });
    MAP.mine = add.concat(MAP.mine).slice(0, 256);
    if (add.length) groundBrush = add[0];
    saveMap(); drawGroundTiles(); $('groundTiles').scrollTop = 0;
    say(add.length ? 'Added ' + add.length + (add.length === 1 ? ' tile' : ' tiles') : 'Those tiles are in the palette already', 'good');
  });
};
$('refFile').onchange = function (e) {
  var files = Array.prototype.slice.call(e.target.files), then = artFor;
  e.target.value = ''; artFor = null;
  if (!files.length || !then) return;
  readAll(files).then(function (got) {
    got.good.sort(inOrder).forEach(function (d) {
      d.label = d.name.replace(/-\d+$/, '');
      d.uri = rawCanvas({ w: d.w, h: d.h, frames: [d.px] }, 0).toDataURL('image/png');
    });
    if (got.good.length) then(got.good);
    if (got.bad.length) say('Could not read ' + someOf(got.bad), 'bad');
  });
};
$('bEditRules').onclick = function () { rulesEditing = !rulesEditing; drawRulesEdit(); };
$('bAddRule').onclick = function () {
  var n = $('ruleDraft').value.trim(); if (!n) return;
  UI.customRules = customRules(); UI.customRules.push({ id: 'c' + Date.now(), name: n, on: true });
  $('ruleDraft').value = '';
  rulesChanged();
};
$('ruleDraft').onkeydown = function (e) { if (e.key === 'Enter') $('bAddRule').click(); };
$('bRulesReset').onclick = function () {
  delete UI.ruleGone; delete UI.customRules;
  // as they came, which is not all of them on: a rule marked off starts off again
  UI.ruleOff = {};
  RULE_DEFS.forEach(function (r) { if (r.off) UI.ruleOff[r.id] = true; });
  rulesChanged();
  say('Back to Eldermyr\u2019s rules, as they came', 'good');
};
if (UI.tab === 'Colour' || UI.tab === 'Checks') showTab(UI.tab);
$('bgCustom').oninput = function () { setBg(this.value); };
$('bLookReset').onclick = function () {
  delete UI.lines; delete UI.checks; delete UI.around;
  setBg('checker'); canvasLook(); drawColours();
};
canvasLook();
drawBgSwatches();
$('bSettings').onclick = openSettings;
$('bSettingsClose').onclick = closeSettings;
var IMAGE_ACTS = {
  size: openSizeModal, crop: cropToSelection, trim: trimSprite,
  flipH: flipFrame, flipV: flipVertical, rotate: rotateSprite, colours: openColModal
};
$('bImage').onclick = function (e) { e.stopPropagation(); $('imgMenu').className = $('imgMenu').className === 'show' ? '' : 'show'; };
$('imgMenu').onclick = function (e) {
  e.stopPropagation();
  var b = e.target.closest('button'); if (!b) return;
  $('imgMenu').className = '';
  if (!spr()) { say('Nothing open', 'bad'); return; }
  IMAGE_ACTS[b.getAttribute('data-act')]();
};
$('bSizeClose').onclick = closeSizeModal;
$('bColClose').onclick = closeColModal;
$('bColGo').onclick = applyColours;
$('colModal').onclick = function (e) { if (e.target === this) closeColModal(); };
['coTo', 'coTintC', 'coTintK', 'coH', 'coS', 'coL', 'coScope', 'coSel'].forEach(function (id) {
  $(id).addEventListener('input', function () { if (id === 'coTo') $('coToHex').value = this.value; if (CO) drawColModal(); });
  $(id).addEventListener('change', function () { if (CO) drawColModal(); });
});
$('coToHex').oninput = function () { var c = hex2rgb(this.value); if (c) { $('coTo').value = rgb2hex(c); if (CO) drawColModal(); } };
Array.prototype.forEach.call(document.querySelectorAll('input[name=coMode]'), function (r) { r.onchange = function () { if (CO) drawColModal(); }; });
$('bSizeGo').onclick = applySize;
$('sizeModal').onclick = function (e) { if (e.target === this) closeSizeModal(); };
// the tilesheet dialog: every field redraws the line that says what it adds up to
$('bSheet').onclick = openSheetModal;
$('bClipCell').onclick = toggleClipCell;
$('bSheetClose').onclick = closeSheetModal;
$('bSheetGo').onclick = applySheet;
$('bSheetGrow').onclick = growSheet;
$('bSheetClear').onclick = function () { closeSheetModal(); clearSheet(spr()); };
$('sheetModal').onclick = function (e) { if (e.target === this) closeSheetModal(); };
['shCW', 'shCH', 'shGap', 'shOX', 'shOY', 'shCols', 'shRows'].forEach(function (id) {
  $(id).oninput = drawSheetReadout;
});
$('bNewSheet').onclick = openNewSheetModal;
$('bNewSheetClose').onclick = closeNewSheetModal;
$('newSheetModal').onclick = function (e) { if (e.target === this) closeNewSheetModal(); };
['nsCell', 'nsCols', 'nsRows'].forEach(function (id) { $(id).oninput = drawNewSheetNote; });
function makeNewSheet() {
  var v = newSheetFields();
  closeNewSheetModal();
  newSheet(v.cw, v.cols, v.rows, $('nsName').value);
}
$('bNewSheetGo').onclick = makeNewSheet;
$('bAddSheetClose').onclick = closeAddToSheetModal;
$('addSheetModal').onclick = function (e) { if (e.target === this) closeAddToSheetModal(); };
$('asInto').onchange = drawAddSheetNote;
$('bAddSheetGo').onclick = function () {
  var picked = asChosen(), t = asTarget();
  if (!picked.length) { say('Tick at least one sprite first', 'bad'); return; }
  closeAddToSheetModal();
  addToSheet(picked, t);
};
$('bSplitClose').onclick = closeSplitModal;
$('splitModal').onclick = function (e) { if (e.target === this) closeSplitModal(); };
$('bSplitGo').onclick = function () {
  var how = 'rows';
  Array.prototype.forEach.call(document.getElementsByName('spHow'), function (r) { if (r.checked) how = r.value; });
  closeSplitModal();
  splitSheet(spr(), how);
};
$('szW').oninput = function () { if ($('szSquare').checked) $('szH').value = this.value; };
$('szH').oninput = function () { if ($('szSquare').checked) $('szW').value = this.value; };
$('szSquare').onchange = function () { if (this.checked) $('szH').value = $('szW').value; };
['szT', 'szB', 'szL', 'szR', 'szW', 'szH', 'szF'].forEach(function (id) {
  $(id).onkeydown = function (e) { if (e.key === 'Enter') applySize(); if (e.key === 'Escape') closeSizeModal(); };
  var prev = $(id).oninput;
  $(id).oninput = function () { if (prev) prev.call(this); szPreview(); };
});
$('szWhat').onchange = szPreview;
Array.prototype.forEach.call(document.querySelectorAll('input[name=szMode]'), function (r) { r.onchange = szPreview; });
