// ---------- the two side columns, draggable ----------
// widths are kept in the browser next to the key choices, apart from the sprites,
// so Forget all spares them too
var UI_KEY = 'eldermyr-sprite-editor-ui-v1';
var UI = (function () {
  // anything but a plain object is as good as unset: a number or a list here would
  // throw on the first choice written into it, or quietly never be kept
  try {
    var u = JSON.parse(window.localStorage.getItem(UI_KEY) || '{}');
    return u && typeof u === 'object' && !Array.isArray(u) ? u : {};
  } catch (e) { return {}; }
})();
function saveUI() {
  try { window.localStorage.setItem(UI_KEY, JSON.stringify(UI)); } catch (e) { /* nowhere to keep it */ }
}
// the panels resize at their inner edges; widths are kept with the other UI choices
function applyPanels() {
  var l = Math.max(140, Math.min(340, +UI.leftW || 172));   // + so a kept word reads as unset, not NaNpx
  var r = Math.max(260, Math.min(560, +UI.sideW || 320));
  $('app').style.setProperty('--leftW', l + 'px');
  $('app').style.setProperty('--sideW', r + 'px');
  toolsFollow();
  fitStagebar();   // the frames row is what the two widths leave over
}
function wireGrip(id, which) {
  var h = $(id);
  h.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
    h.className = 'grip held';
    var x0 = e.clientX;
    var w0 = (which === 'leftW' ? $('leftcol') : $('side')).getBoundingClientRect().width;
    var mv = function (ev) {
      var d = ev.clientX - x0;
      UI[which] = Math.round(which === 'leftW' ? w0 + d : w0 - d);
      applyPanels();
      if (spr()) paintCanvas();
      drawPreview();
    };
    var up = function () {
      h.removeEventListener('pointermove', mv);
      h.removeEventListener('pointerup', up);
      h.removeEventListener('pointercancel', up);
      h.className = 'grip';
      saveUI();
      if (spr()) paintCanvas();
      drawPreview();
    };
    h.addEventListener('pointermove', mv);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
  h.addEventListener('dblclick', function () {
    delete UI[which];
    applyPanels(); saveUI();
    if (spr()) paintCanvas();
    drawPreview();
  });
}
wireGrip('gripL', 'leftW');
wireGrip('gripR', 'sideW');
applyPanels();

// the tools panel folds to its title, and its title is a handle: drag it anywhere and
// it leaves the column to float on its own; double click the title to dock it again.
// Where it sits and whether it is folded are kept with the other UI choices.
function toolsDock() {
  // floating needs a place to float at; a kept choice without one goes back in the column
  var pos = UI.toolsPos && typeof UI.toolsPos === 'object' && isFinite(parseFloat(UI.toolsPos.x)) && isFinite(parseFloat(UI.toolsPos.y));
  var d = UI.toolsDock || (pos ? 'free' : 'left');
  return d === 'right' || (d === 'free' && pos) ? d : 'left';
}
function toolsApply() {
  var p = $('toolsPanel'), dock = toolsDock();
  p.className = 'panel' + (UI.toolsFold ? ' folded' : '') + (dock !== 'left' ? ' floating' : '') + (dock === 'right' ? ' dockedRight' : '');
  $('foldPath').setAttribute('d', UI.toolsFold ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6');
  $('bToolsFold').title = UI.toolsFold ? 'Open the panel' : 'Fold the panel to its title';
  $('bToolsDock').style.display = dock === 'left' ? 'none' : '';
  $('leftcol').className = dock === 'left' ? '' : 'solo';
  if (dock === 'left') {
    if (p.parentNode !== $('leftcol')) $('leftcol').appendChild(p);
    p.style.left = ''; p.style.top = '';
    return;
  }
  if (p.parentNode !== $('app')) $('app').appendChild(p);
  if (dock === 'right') toolsFollow();
  else toolsPlace(UI.toolsPos.x, UI.toolsPos.y);
}
// the two slots a dragged panel can snap into, in app coordinates
function toolsSlots() {
  var ar = $('app').getBoundingClientRect(), p = $('toolsPanel');
  var sp = $('spritesPanel').getBoundingClientRect(), sd = $('side').getBoundingClientRect();
  return [
    { id: 'left', x: sp.left - ar.left, y: sp.bottom - ar.top + 10, w: sp.width, h: p.offsetHeight },
    { id: 'right', x: sd.left - ar.left, y: sd.bottom - ar.top + 10, w: sd.width, h: p.offsetHeight }
  ];
}
// docked on the right, the panel sits under the inspector and follows it as it grows
function toolsFollow() {
  if (toolsDock() !== 'right') return;
  var p = $('toolsPanel'), slot = toolsSlots()[1];
  p.style.left = slot.x + 'px'; p.style.top = slot.y + 'px';
  // under a tall inspector the panel scrolls rather than running off the window
  p.style.maxHeight = Math.max(80, $('app').clientHeight - slot.y - 14) + 'px';
}
// only a drag moves the kept spot; a smaller window squeezes the panel on screen for
// now, and a bigger one later puts it back where you left it
function toolsPlace(x, y, dragged) {
  var p = $('toolsPanel'), app = $('app');
  var maxX = app.clientWidth - p.offsetWidth - 6, maxY = app.clientHeight - 30;
  x = Math.max(6, Math.min(maxX, +x || 0)); y = Math.max(6, Math.min(maxY, +y || 0));
  p.style.left = x + 'px'; p.style.top = y + 'px';
  // set low, it scrolls rather than hanging its colour and palette off the window
  p.style.maxHeight = Math.max(80, app.clientHeight - y - 14) + 'px';
  if (dragged) UI.toolsPos = { x: x, y: y };
}
function toolsSetDock(dock) {
  UI.toolsDock = dock;
  if (dock !== 'free') delete UI.toolsPos;
  saveUI(); toolsApply();
}
$('bToolsFold').onclick = function (e) { e.stopPropagation(); UI.toolsFold = !UI.toolsFold; saveUI(); toolsApply(); };
$('bToolsDock').onclick = function (e) { e.stopPropagation(); toolsSetDock('left'); say('Tools are back in the column', 'good'); };
$('toolsHead').addEventListener('dblclick', function (e) {
  if (e.target.closest('button')) return;
  toolsSetDock('left');
});
$('toolsHead').addEventListener('pointerdown', function (e) {
  if (e.target.closest('button') || e.button !== 0) return;   // the icons are buttons, and their svg is not a handle
  e.preventDefault();
  var head = this, p = $('toolsPanel'), app = $('app'), hint = $('snapHint');
  var r = p.getBoundingClientRect(), ar = app.getBoundingClientRect();
  var offX = e.clientX - r.left, offY = e.clientY - r.top, moved = false, snap = null;
  try { head.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
  var mv = function (ev) {
    if (!moved && Math.abs(ev.clientX - e.clientX) < 3 && Math.abs(ev.clientY - e.clientY) < 3) return;
    if (!moved) {
      // lift it out of wherever it sits, at the spot it already occupies, so nothing jumps
      moved = true;
      UI.toolsDock = 'free';
      UI.toolsPos = { x: r.left - ar.left, y: r.top - ar.top };
      toolsApply();
    }
    var x = ev.clientX - ar.left - offX, y = ev.clientY - ar.top - offY;
    toolsPlace(x, y, true);
    // near a slot, show the ghost of where it will land
    snap = null;
    toolsSlots().forEach(function (sl) {
      if (Math.abs(x - sl.x) < 60 && Math.abs(y - sl.y) < 60) snap = sl;
    });
    if (snap) {
      hint.style.left = snap.x + 'px'; hint.style.top = snap.y + 'px';
      hint.style.width = snap.w + 'px'; hint.style.height = snap.h + 'px';
      hint.className = 'show';
    } else hint.className = '';
  };
  var up = function () {
    head.removeEventListener('pointermove', mv);
    head.removeEventListener('pointerup', up);
    head.removeEventListener('pointercancel', up);
    hint.className = '';
    if (!moved) return;
    if (snap) { toolsSetDock(snap.id); say(snap.id === 'right' ? 'Tools sit under the inspector now' : 'Tools are back in the column', 'good'); }
    else saveUI();
  };
  head.addEventListener('pointermove', mv);
  head.addEventListener('pointerup', up);
  head.addEventListener('pointercancel', up);
});
window.addEventListener('resize', function () { var d = toolsDock(); if (d === 'free') toolsPlace(UI.toolsPos.x, UI.toolsPos.y); else if (d === 'right') toolsFollow(); });
toolsApply();

// the game-rules toggle lives in the same kept corner of the browser
function rulesOn() { return UI.rules !== false; }
// soft pixels are only a problem while the master switch AND the solid-pixel rule are on
function hardOn() { return rulesOn() && ruleOn('hard'); }
$('rulesBox').checked = rulesOn();
$('rulesBox').onchange = function () {
  UI.rules = this.checked;
  saveUI();
  S.sprites.forEach(touched);   // every cached verdict is stale now
  var s = spr(); if (s) s.softDismissed = false;
  checkAlpha(); redraw();
  say(this.checked ? "Back under the game's rules" : 'Rules off. Soft pixels and any colour count are yours to keep.', 'good');
};
$('alpha').oninput = function () {
  S.alpha = parseInt(this.value, 10);
  $('alphaPct').textContent = S.alpha + '%';
};

