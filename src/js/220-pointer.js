// ---------- pointer ----------
// a Mac's secondary click is Control with the one button as often as it is a right button
var MAC = /Mac/.test(navigator.platform || '') || /Macintosh/.test(navigator.userAgent || '');
function secondary(e) { return e.button === 2 || (e.button === 0 && e.ctrlKey && MAC); }
var drag = null;
var strokeSeen = null;   // marks pixels already blended in the stroke under way
var sprayTimer = null;   // keeps a held spray puffing while the pointer stands still
var clipCell = null;     // the rect a stroke is penned into, set at pointerdown, null when off
function unpen() { clipCell = null; }
var dragPid = null;   // the pointer that started the stroke; another cannot steer or end it
function pxAt(e) {
  var r = $('canvasSizer').getBoundingClientRect();
  return {
    x: Math.floor((e.clientX - r.left) / S.zoom),
    y: Math.floor((e.clientY - r.top) / S.zoom)
  };
}
var stage = $('canvasWrap');
stage.addEventListener('pointerdown', function (e) {
  var s = spr(); if (!s) return;
  if (e.button === 1) {
    e.preventDefault();
    pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
    stage.style.cursor = 'grabbing';
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* the moves still land while over the stage */ }
    return;
  }
  // the left button draws and the right rubs out; the side buttons have no job here,
  // and used to paint as if they were the left
  if (e.button !== 0 && e.button !== 2) return;
  // a second press while one is held (another finger, a pen beside the mouse) settles
  // the first stroke rather than orphaning it, and its spray timer with it
  if (drag) endDrag();
  dragPid = e.pointerId;
  leaveFrames();
  var p = pxAt(e);
  // the press marks the cell it lands in, whatever the tool, and with In cell on it
  // pens the whole stroke there. A press in a gutter pens nothing.
  clipCell = null;
  var pc = sheetOf(s) ? cellAt(s, p.x, p.y) : null;
  if (pc) {
    if (!s.sheetCur || s.sheetCur.cx !== pc.cx || s.sheetCur.cy !== pc.cy) { setCur(s, pc.cx, pc.cy); redraw(); }
    if (clipCellOn()) clipCell = cellRect(s, pc.cx, pc.cy);
  }
  // on a sheet the right button belongs to the cell menu, so it must not also rub out
  if (secondary(e) && sheetOf(s)) return;
  // a pointer already gone by the time this runs cannot be captured, and throwing here
  // would leave the press drawing nothing at all
  try { stage.setPointerCapture(e.pointerId); } catch (err) { /* the moves still land while over the stage */ }
  if (S.tool === 'pick') { clipCell = null; eyedrop(p.x, p.y); return; }
  if (S.tool === 'fill') { mirrorFill(p.x, p.y, secondary(e)); clipCell = null; commit(null, true); return; }
  if (S.tool === 'select') {
    if (S.sel && ptInSel(p.x, p.y)) {
      if (!lift) beginLift();
      drag = { s: s, f: frm(), mode: 'move', gx: p.x - S.sel.x, gy: p.y - S.sel.y };
    } else {
      dropSelection();
      drag = { s: s, f: frm(), mode: 'box', x0: Math.max(0, Math.min(s.w - 1, p.x)), y0: Math.max(0, Math.min(s.h - 1, p.y)) };
      S.sel = { x: drag.x0, y: drag.y0, w: 1, h: 1 };
      if (e.altKey && sheetOf(s)) {   // Alt from the first pixel: whole cells at once
        var g0 = cellSpan(s, drag.x0, drag.y0, drag.x0, drag.y0);
        if (g0) S.sel = g0;
      }
    }
    redraw();
    return;
  }
  if (S.tool === 'spray') {
    // no strokeSeen: a spray is meant to land on the same pixel twice and build up
    strokeSeen = null;
    drag = { s: s, f: frm(), mode: 'spray', erase: secondary(e), x: p.x, y: p.y };
    spray(p.x, p.y, drag.erase);
    requestCanvas();
    sprayTimer = setInterval(function () {
      if (!drag || drag.mode !== 'spray') return;
      if (strayDrag()) { endDrag(); return; }
      spray(drag.x, drag.y, drag.erase);
      requestCanvas();
    }, 70);
    return;
  }
  if (S.tool === 'square') {
    drag = {
      s: s, f: frm(), mode: 'square', erase: secondary(e), base: frm().slice(),
      x0: Math.max(0, Math.min(s.w - 1, p.x)), y0: Math.max(0, Math.min(s.h - 1, p.y))
    };
    strokeSeen = new Uint8Array(s.w * s.h);
    paint(drag.x0, drag.y0, drag.erase);
    requestCanvas();
    return;
  }
  if (S.tool === 'line') {
    // anchor the line and keep a clean copy of the frame to redraw it against
    drag = {
      s: s, f: frm(), mode: 'line', erase: secondary(e), base: frm().slice(),
      x0: Math.max(0, Math.min(s.w - 1, p.x)), y0: Math.max(0, Math.min(s.h - 1, p.y))
    };
    strokeSeen = new Uint8Array(s.w * s.h);
    paint(drag.x0, drag.y0, drag.erase);
    requestCanvas();
    return;
  }
  strokeSeen = new Uint8Array(s.w * s.h);
  drag = { s: s, f: frm(), mode: 'draw', erase: S.tool === 'eraser' || secondary(e), lx: p.x, ly: p.y };
  paint(p.x, p.y, drag.erase);
  requestCanvas();
});
// the line tool only makes the lines pixel art wants: flat, upright, or a true diagonal.
// The cursor's angle is rounded to the nearest of the three.
function snapEnd(x0, y0, x, y) {
  var dx = x - x0, dy = y - y0, ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax >= 2 * ay) return { x: x, y: y0 };
  if (ay >= 2 * ax) return { x: x0, y: y };
  var n = Math.round((ax + ay) / 2);   // one step across for every step down
  return { x: x0 + (dx < 0 ? -n : n), y: y0 + (dy < 0 ? -n : n) };
}
stage.addEventListener('pointermove', function (e) {
  var s = spr(); if (!s) return;
  if (pan) {
    stage.scrollLeft = pan.sl - (e.clientX - pan.x);
    stage.scrollTop = pan.st - (e.clientY - pan.y);
    return;
  }
  if (drag && e.pointerId !== dragPid) return;
  var p = pxAt(e);
  // the readout names the cell as well as the pixel, because on a sheet the cell is
  // what you are thinking in
  var onIt = p.x >= 0 && p.y >= 0 && p.x < s.w && p.y < s.h;
  var hc = onIt && sheetOf(s) ? cellAt(s, p.x, p.y) : null;
  $('posLabel').textContent = onIt ? (p.x + ', ' + p.y + (hc ? '  cell ' + hc.cx + ',' + hc.cy : '')) : '\u2014';
  if (!drag) return;
  if (strayDrag()) { endDrag(); return; }
  if (drag.mode === 'draw') {
    line(drag.lx, drag.ly, p.x, p.y, drag.erase);
    drag.lx = p.x; drag.ly = p.y;
  } else if (drag.mode === 'line') {
    var q = snapEnd(drag.x0, drag.y0,
      Math.max(0, Math.min(s.w - 1, p.x)), Math.max(0, Math.min(s.h - 1, p.y)));
    s.frames[s.cur].set(drag.base);
    if (strokeSeen) strokeSeen.fill(0); else strokeSeen = new Uint8Array(s.w * s.h);
    line(drag.x0, drag.y0, q.x, q.y, drag.erase);
  } else if (drag.mode === 'spray') {
    drag.x = p.x; drag.y = p.y;
    spray(p.x, p.y, drag.erase);
  } else if (drag.mode === 'square') {
    var e1 = squareEnd(drag.x0, drag.y0,
      Math.max(0, Math.min(s.w - 1, p.x)), Math.max(0, Math.min(s.h - 1, p.y)), e.shiftKey);
    s.frames[s.cur].set(drag.base);
    if (strokeSeen) strokeSeen.fill(0); else strokeSeen = new Uint8Array(s.w * s.h);
    rect(drag.x0, drag.y0, e1.x, e1.y, drag.erase, shapeFilled() !== !!e.altKey);
  } else if (drag.mode === 'box') {
    var x1 = Math.max(0, Math.min(s.w - 1, p.x)), y1 = Math.max(0, Math.min(s.h - 1, p.y));
    S.sel = {
      x: Math.min(drag.x0, x1), y: Math.min(drag.y0, y1),
      w: Math.abs(x1 - drag.x0) + 1, h: Math.abs(y1 - drag.y0) + 1
    };
    // Alt, read as you drag the way the square tool reads it, snaps the box out to
    // whole cells, so a marquee on a sheet never takes half a tile
    if (e.altKey && sheetOf(s)) {
      var gs = cellSpan(s, drag.x0, drag.y0, x1, y1);
      if (gs) { S.sel = gs; setCur(s, nearCell(s, x1, y1).cx, nearCell(s, x1, y1).cy); }
    }
  } else if (drag.mode === 'move') {
    if (lift && S.sel) stampLift(p.x - drag.gx, p.y - drag.gy);
  }
  requestCanvas();
});
// a stroke belongs to the sprite and the frame it began on. When either is swapped out
// under a held button (a file landing, a generation arriving), the stroke ends there
// rather than laying its saved frame over some other picture.
function strayDrag() {
  var s = spr();
  return !!drag && (drag.s !== s || !s || drag.f !== s.frames[s.cur]);
}
function endDrag(e) {
  // a pointer lifting that is not the one drawing leaves the stroke alone; called with
  // no event (a key, a sprite switch, undo) it always ends
  if (drag && e && e.pointerId != null && e.pointerId !== dragPid) return;
  if (!drag) { clipCell = null; return; }
  if (sprayTimer) { clearInterval(sprayTimer); sprayTimer = null; }
  strokeSeen = null;
  clipCell = null;
  var was = drag.mode, on = drag.s; drag = null;
  if (was === 'draw' || was === 'move' || was === 'line' || was === 'square' || was === 'spray') commit(on, true); else redraw();
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
// capture can go without a pointerup (the stage hidden under the press, the window
// losing the pointer); a stroke left open there kept its spray timer puffing
stage.addEventListener('lostpointercapture', endDrag);
// a double click with the Select tool takes exactly the cell under it, which is the
// move you want a hundred times a sheet
stage.addEventListener('dblclick', function (e) {
  var s = spr(); if (!s || S.tool !== 'select' || !sheetOf(s)) return;
  var p = pxAt(e), c = cellAt(s, p.x, p.y);
  if (!c) return;
  e.preventDefault();
  selectCell(c.cx, c.cy);
  say('Cell ' + c.cx + ',' + c.cy + ' selected. Cmd+C copies it.');
});
// a right click on a sheet works on the cell under it. Off a sheet, the browser's own
// menu stays off the canvas exactly as it always has.
stage.addEventListener('contextmenu', function (e) {
  var s = spr();
  if (!s || !sheetOf(s)) { e.preventDefault(); return; }
  var p = pxAt(e), c = cellAt(s, p.x, p.y);
  if (!c) { e.preventDefault(); return; }
  var cx = c.cx, cy = c.cy;
  setCur(s, cx, cy); redraw();
  openCtx(e, [
    { label: 'Select cell', act: function () { selectCell(cx, cy); } },
    { label: 'Copy cell', act: function () { copyCell(cx, cy); } },
    { label: 'Paste into cell', act: function () { pasteCell(cx, cy); }, disabled: !CLIP },
    { label: 'Clear cell', act: function () { clearCell(cx, cy); } },
    '-',
    { label: 'Duplicate cell to the right', act: function () { dupCellRight(cx, cy); }, disabled: cx + 1 >= sheetCols(s) },
    '-',
    { label: 'Split sheet into sprites\u2026', act: openSplitModal }
  ]);
});
stage.addEventListener('pointerleave', function () { $('posLabel').textContent = '\u2014'; });
// zoom around a point: whatever sprite pixel sits under the anchor stays under it.
// No anchor given means the middle of the view, for the buttons and the keys.
function zoomAt(nz, cx, cy) {
  var s = spr(); if (!s) return;
  nz = Math.max(1, Math.min(MAX_ZOOM, nz));
  if (nz === S.zoom) return;
  var wrap = $('canvasWrap'), sizer = $('canvasSizer'), wr = wrap.getBoundingClientRect();
  if (cx == null) { cx = wr.left + wrap.clientWidth / 2; cy = wr.top + wrap.clientHeight / 2; }
  var r = sizer.getBoundingClientRect();
  var px = (cx - r.left) / S.zoom, py = (cy - r.top) / S.zoom;
  S.zoom = nz;
  sizer.style.width = (s.w * nz) + 'px';
  sizer.style.height = (s.h * nz) + 'px';
  var r2 = sizer.getBoundingClientRect();
  wrap.scrollLeft += (r2.left + px * nz) - cx;
  wrap.scrollTop += (r2.top + py * nz) - cy;
  // only the canvas and its zoom label change with the zoom. A whole redraw ran the
  // checks, the preview and every thumbnail on each notch of the wheel
  dropPaint();
  paintCanvas();
}

// a mouse wheel sends one notch of about 100 per click, a trackpad sends a stream of
// tiny ones. Stepping on every event made a light two-finger drag jump ten levels, so
// gather the distance up and only step once a notch's worth has built.
// Plain scroll zooms at the cursor, on purpose. Shift and scroll moves the picture
// instead, both ways at once from a trackpad; a pinch arrives as a scroll with Ctrl held
// and always zooms, Shift or not.
var wheelSmooth = false, wheelAcc = 0, wheelAt = 0;
// Safari and the Mac app hand a trackpad pinch over as gesture events rather than the
// Control-wheel Chrome sends, so without these a pinch did nothing there. The zoom follows
// the fingers from where the pinch began, on the same steps the wheel takes, about the
// point between them
var pinchFrom = 0;
// the wheel's own steps, one up and one down from a zoom
function zoomUp(z) { return Math.min(MAX_ZOOM, z + (z < 8 ? 1 : 4)); }
function zoomDown(z) { return Math.max(1, z - (z <= 8 ? 1 : 4)); }
stage.addEventListener('gesturestart', function (e) {
  if (!spr()) return;
  e.preventDefault();
  pinchFrom = S.zoom;
});
stage.addEventListener('gesturechange', function (e) {
  if (!spr() || !pinchFrom) return;
  e.preventDefault();
  // only as far as the fingers have gone past a whole step from where the pinch began, so
  // the first touch of a pinch does not jump a Fit zoom of 38 to 40
  var want = pinchFrom * (e.scale || 1), nz = pinchFrom;
  if (want > pinchFrom) { while (zoomUp(nz) !== nz && zoomUp(nz) <= want) nz = zoomUp(nz); }
  else { while (zoomDown(nz) !== nz && zoomDown(nz) >= want) nz = zoomDown(nz); }
  if (nz !== S.zoom) zoomAt(nz, e.clientX, e.clientY);
});
stage.addEventListener('gestureend', function (e) {
  if (pinchFrom) e.preventDefault();
  pinchFrom = 0;
});
stage.addEventListener('wheel', function (e) {
  if (!spr()) return;
  e.preventDefault();
  // a browser that sends a pinch both ways must not zoom it twice
  if (pinchFrom && e.ctrlKey) return;
  var unit = e.deltaMode === 1 ? 33 : (e.deltaMode === 2 ? 100 : 1);   // lines and pages to pixels
  if (e.shiftKey && !e.ctrlKey) {
    stage.scrollLeft += e.deltaX * unit;
    stage.scrollTop += e.deltaY * unit;
    return;
  }
  var d = e.deltaY * unit;
  // On a Mac a wheel notch comes as exactly 40 px with a wheelDeltaY of 120, in the Mac
  // app and in Chrome alike, so it took three notches to make a step, and notches turned
  // slowly, each one a new gesture, made none at all. Each one is a whole step. A
  // trackpad's stream of fractions never looks like that.
  // WebKit reports a trackpad's stream the same way (wheelDeltaY three times deltaY), so a
  // trackpad event of exactly 40 looked like a notch. A gesture that has sent anything but
  // whole multiples of 40 is a trackpad's, and stays one until it ends
  var fresh = e.timeStamp - wheelAt > 250;
  if (fresh) wheelSmooth = false;
  if (e.deltaY % 40 !== 0) wheelSmooth = true;
  var clicks = e.wheelDeltaY / 120;
  if (!e.ctrlKey && !wheelSmooth && e.deltaMode === 0 && clicks && clicks === Math.round(clicks) &&
      Math.abs(e.deltaY) === Math.abs(clicks) * 40) d = -clicks * 90;
  if (fresh || d * wheelAcc < 0) wheelAcc = 0;      // new gesture or turned around
  wheelAt = e.timeStamp;
  wheelAcc += d;
  var NOTCH = 90, nz = S.zoom;
  while (wheelAcc <= -NOTCH) { wheelAcc += NOTCH; nz = Math.min(MAX_ZOOM, nz + (nz < 8 ? 1 : 4)); }
  while (wheelAcc >= NOTCH) { wheelAcc -= NOTCH; nz = Math.max(1, nz - (nz <= 8 ? 1 : 4)); }
  if (nz !== S.zoom) zoomAt(nz, e.clientX, e.clientY);
}, { passive: false });
stage.addEventListener('scroll', function () { if (spr()) requestCanvas(); }, { passive: true });
// the middle button drags the picture about, the way it does in most drawing programs.
// Its mousedown is refused too, or Windows and Linux start their own autoscroll
var pan = null;
function endPan() {
  if (!pan) return;
  pan = null;
  stage.style.cursor = toolCursor();
}
stage.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
stage.addEventListener('pointerup', endPan);
stage.addEventListener('pointercancel', endPan);
stage.addEventListener('lostpointercapture', endPan);

