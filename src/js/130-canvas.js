// ---------- drawing the big canvas ----------
var blitF = null;     // last frame drawn into `off`; one slot, so a redraw can reuse it
var canvasRaf = 0;    // coalesces paint-only redraws while a stroke is in flight
var viewW = 0, viewH = 0, viewDpr = 0;
var chkTile = null, panelTimer = null;
var CURCHK = null;    // what the checks say about the sprite on screen, as of the last redraw
function blit(f, w, h) {
  if (blitF === f && off.width === w && off.height === h) return off;
  blitF = f;
  if (off.width !== w) off.width = w;
  if (off.height !== h) off.height = h;
  // wrap the frame's own bytes rather than copying them into a fresh ImageData: on a
  // 1000 by 2000 picture that was 8 MB of garbage a repaint, twice with onion on
  var id;
  try { id = new ImageData(f, w, h); } catch (e) { id = octx.createImageData(w, h); id.data.set(f); }
  octx.putImageData(id, 0, 0);
  return off;
}
function thumb(f, w, h, size) {
  var c = document.createElement('canvas');
  c.width = size; c.height = size;
  var cc = c.getContext('2d');
  cc.imageSmoothingEnabled = false;
  // fitted, not stretched: a tall sprite should look tall in the list
  var k = size / Math.max(w, h), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
  cc.drawImage(blit(f, w, h), Math.floor((size - tw) / 2), Math.floor((size - th) / 2), tw, th);
  return c;
}
// The sprite list and the frames row redrew every thumbnail on every redraw, which on
// big pictures was most of a redraw. A thumbnail is kept against the frame it was drawn
// from, keyed on that frame object, the sprite's size, the undo step's copy of that frame
// (see snapshot) and anything else the picture depends on. Why that cannot go stale: a
// frame's pixels change in place without commit() only while a stroke is held or pixels
// float over it, and those belong to one sprite, drag.s or lift.s. While either is open
// every thumbnail of that sprite is drawn fresh, and the frame on the canvas always is;
// once they close, commit has given every frame that changed a new copy in the new step,
// and a frame whose copy is shared with the step before did not change. Every other
// write either makes new frame objects (undo, resize, flip, a nudge of the whole picture)
// or ends in commit. Keyed on _rev, as it was, a stroke on one of eight frames drew all
// eight again: 14 ms of lifting the pen on a 1000 by 2000 picture.
// The page gets a copy, since one canvas cannot sit in two rows.
var THUMBS = new WeakMap();
function keptThumb(kind, s, f, key, draw) {
  var live = (s === spr() && f === s.frames[s.cur]) || (drag && drag.s === s) || (lift && lift.s === s);
  var box = THUMBS.get(f);
  if (live) { if (box) delete box[kind]; return draw(); }
  var step = s.hist && s.hist[s.hi], held = step ? step.frames[s.frames.indexOf(f)] : null;
  var k = key + '|' + s.w + 'x' + s.h;
  if (!box) { box = {}; THUMBS.set(f, box); }
  // a frame the step does not hold (not committed yet) is never kept, only drawn
  if (!held || !box[kind] || box[kind].k !== k || box[kind].held !== held) box[kind] = { k: k, held: held, c: draw() };
  var src = box[kind].c, c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
// what sits behind the sprite on the canvas. The checkerboard is the honest default
// because it makes a clear pixel unmistakable, but a flat colour is easier to judge a
// silhouette against, so the choice is yours and is kept. It is a view, not the art:
// clear pixels stay clear in everything that leaves here.
var BG_CHOICES = [
  { id: 'checker', tip: 'Checkerboard, so a clear pixel is unmistakable' },
  { id: '#131519', tip: 'The editor dark' },
  { id: '#000000', tip: 'Black' },
  { id: '#ffffff', tip: 'White' },
  { id: '#7d8794', tip: 'Mid grey, the fairest test of a silhouette' },
  { id: '#ff00ff', tip: 'Magenta, the old transparency colour' }
];
function bgChoice() { return UI.bg || 'checker'; }
function backdropFill() { return bgChoice() === 'checker' ? checkerPattern() : bgChoice(); }
function setBg(id) {
  UI.bg = id; saveUI();
  drawBgSwatches();
  if (spr()) paintCanvas();
}
function drawBgSwatches() {
  var box = $('canvasBgs'); if (!box) return;
  var cur = bgChoice(), fk = focusMark(box);
  box.innerHTML = '';
  BG_CHOICES.forEach(function (c) {
    var b = document.createElement('b');
    b.className = (c.id === 'checker' ? 'checker' : '') + (c.id === cur ? ' on' : '');
    if (c.id !== 'checker') b.style.background = c.id;
    b.title = c.tip;
    asButton(b, 'Canvas: ' + c.tip);
    b.setAttribute('aria-pressed', c.id === cur ? 'true' : 'false');
    b.onclick = function () { setBg(c.id); };
    box.appendChild(b);
  });
  focusBack(box, fk);
  var known = BG_CHOICES.some(function (c) { return c.id === cur; });
  $('bgCustom').value = cur === 'checker' ? '#131519' : cur;
  $('bgCustom').className = known ? '' : 'on';
  $('bgHint').textContent = '';
  $('bgHint').style.display = 'none';
}
// ---------- the canvas's own colours, set in Settings ----------
// the lines: a colour and how strongly it shows over the picture, in percent
var LINES = {
  grid: { name: 'Grid lines', c: '#ffffff', a: 7 },
  grid8: { name: 'Every 8th line', c: '#ffffff', a: 16 },
  sheet: { name: 'Tilesheet lines', c: '#7d9dd0', a: 55 },
  guides: { name: 'Centre lines', c: '#78a0dc', a: 60 }
};
var CHECKS = ['#12141a', '#171a20'];
function isHex(c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c); }
// a kept choice that is not a colour or a number reads as unset
function lineOf(id) {
  var k = (UI.lines && UI.lines[id]) || {}, d = LINES[id];
  return { c: isHex(k.c) ? k.c : d.c, a: k.a >= 0 && k.a <= 100 ? +k.a : d.a };
}
function lineInk(id) { var l = lineOf(id), c = hex2rgb(l.c); return 'rgba(' + c.join(',') + ',' + l.a / 100 + ')'; }
function checkColours() { return CHECKS.map(function (d, i) { return UI.checks && isHex(UI.checks[i]) ? UI.checks[i] : d; }); }
function canvasLook() {
  var k = checkColours();
  chkTile = null;
  document.documentElement.style.setProperty('--chk1', k[0]);
  document.documentElement.style.setProperty('--chk2', k[1]);
  $('canvasHost').parentNode.style.background = isHex(UI.around) ? UI.around : '';
  if (spr()) paintCanvas();
}
function drawColours() {
  var box = $('lookRows'), k = checkColours();
  box.innerHTML = '';
  function row(name) {
    var n = document.createElement('span'), r = document.createElement('span');
    n.textContent = name; r.className = 'lookset';
    box.appendChild(n); box.appendChild(r);
    return r;
  }
  function well(r, what, value, then) {
    var i = document.createElement('input');
    i.type = 'color'; i.value = value; i.title = what; i.setAttribute('aria-label', what);
    i.oninput = function () { then(this.value); saveUI(); canvasLook(); };
    r.appendChild(i);
  }
  var bg = row('Background'), chk = bgChoice() === 'checker';
  well(bg, 'Canvas background', chk ? '#131519' : bgChoice(), function (v) { setBg(v); b.className = ''; });
  var b = document.createElement('button');
  b.textContent = 'Checkerboard'; b.className = chk ? 'on' : '';
  b.onclick = function () { setBg('checker'); drawColours(); };
  bg.appendChild(b);
  var two = row('Checkerboard');
  k.forEach(function (c, i) {
    well(two, i ? 'Checkerboard, second colour' : 'Checkerboard, first colour', c, function (v) { var n = checkColours(); n[i] = v; UI.checks = n; });
  });
  well(row('Around the canvas'), 'Around the canvas', isHex(UI.around) ? UI.around : '#101216', function (v) { UI.around = v; });
  Object.keys(LINES).forEach(function (id) {
    var r = row(LINES[id].name), l = lineOf(id);
    function keep(part, v) { UI.lines = UI.lines && typeof UI.lines === 'object' ? UI.lines : {}; var n = lineOf(id); n[part] = v; UI.lines[id] = n; }
    well(r, LINES[id].name + ' colour', l.c, function (v) { keep('c', v); });
    var s = document.createElement('input'), pc = document.createElement('span');
    s.type = 'range'; s.min = 0; s.max = 100; s.value = l.a;
    s.title = 'How strongly they show'; s.setAttribute('aria-label', LINES[id].name + ' strength');
    pc.className = 'mono'; pc.textContent = l.a + '%';
    s.oninput = function () { keep('a', +this.value); pc.textContent = this.value + '%'; saveUI(); canvasLook(); };
    r.appendChild(s); r.appendChild(pc);
  });
}
function checkerPattern() {
  if (!chkTile) {
    chkTile = document.createElement('canvas');
    chkTile.width = 16; chkTile.height = 16;
    var x = chkTile.getContext('2d');
    var two = checkColours();
    x.fillStyle = two[0]; x.fillRect(0, 0, 16, 16);
    x.fillStyle = two[1]; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8);
  }
  return ctx.createPattern(chkTile, 'repeat');
}
function pinCanvas() {
  var host = $('canvasHost'), wrap = $('canvasWrap');
  var vw = host.clientWidth, vh = host.clientHeight;
  if (vw < 1 || vh < 1) return null;
  var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  if (vw * dpr > MAX_BACK || vh * dpr > MAX_BACK) dpr *= MAX_BACK / Math.max(vw * dpr, vh * dpr);
  cv.style.width = vw + 'px';
  cv.style.height = vh + 'px';
  if (vw !== viewW || vh !== viewH || dpr !== viewDpr) {
    viewW = vw; viewH = vh; viewDpr = dpr;
    cv.width = Math.max(1, Math.round(vw * dpr));
    cv.height = Math.max(1, Math.round(vh * dpr));
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { wrap: wrap, host: host, vw: vw, vh: vh, dpr: dpr };
}
function paintCanvas() {
  var s = spr(); if (!s) return;
  blitF = null;
  var z = S.zoom;
  var W = s.w * z, H = s.h * z;
  var sizer = $('canvasSizer');
  sizer.style.width = W + 'px';
  sizer.style.height = H + 'px';

  var view = pinCanvas();
  if (!view) return;
  // the sizer is centred by margin and scrolled by fractions, so its offset is often
  // half a pixel; drawn there with smoothing off, the picture snaps to device pixels
  // and the snap can flip between repaints, which looked like the pixels moving when
  // the grid or the guides were toggled. Land it on a whole device pixel instead.
  var ox = sizer.getBoundingClientRect().left - view.host.getBoundingClientRect().left;
  var oy = sizer.getBoundingClientRect().top - view.host.getBoundingClientRect().top;
  ox = Math.round(ox * view.dpr) / view.dpr;
  oy = Math.round(oy * view.dpr) / view.dpr;
  var vw = view.vw, vh = view.vh;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, vw, vh);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.fillStyle = backdropFill();
  ctx.fillRect(0, 0, W, H);

  // onion skin: the frame before this one, faint
  if (S.onion && s.frames.length > 1) {
    var prev = (s.cur - 1 + s.frames.length) % s.frames.length;
    ctx.globalAlpha = 0.22;
    ctx.drawImage(blit(s.frames[prev], s.w, s.h), 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(blit(s.frames[s.cur], s.w, s.h), 0, 0, W, H);

  // gridlines only for the sprite pixels in the window, so 48× on a 1000 px
  // picture is a few dozen strokes, not two thousand
  if (S.grid && z >= 4) {
    var x0 = Math.max(0, Math.floor(-ox / z));
    var x1 = Math.min(s.w, Math.ceil((vw - ox) / z));
    var y0 = Math.max(0, Math.floor(-oy / z));
    var y1 = Math.min(s.h, Math.ceil((vh - oy) / z));
    ctx.lineWidth = 1;
    ctx.strokeStyle = lineInk('grid');
    ctx.beginPath();
    for (var x = x0; x <= x1; x++) {
      if (x % 8 === 0) continue;
      ctx.moveTo(x * z + .5, y0 * z); ctx.lineTo(x * z + .5, y1 * z);
    }
    for (var y = y0; y <= y1; y++) {
      if (y % 8 === 0) continue;
      ctx.moveTo(x0 * z, y * z + .5); ctx.lineTo(x1 * z, y * z + .5);
    }
    ctx.stroke();
    ctx.strokeStyle = lineInk('grid8');
    ctx.beginPath();
    for (var x8 = Math.ceil(x0 / 8) * 8; x8 <= x1; x8 += 8) {
      ctx.moveTo(x8 * z + .5, y0 * z); ctx.lineTo(x8 * z + .5, y1 * z);
    }
    for (var y8 = Math.ceil(y0 / 8) * 8; y8 <= y1; y8 += 8) {
      ctx.moveTo(x0 * z, y8 * z + .5); ctx.lineTo(x1 * z, y8 * z + .5);
    }
    ctx.stroke();
  }

  // the sheet's own rule. Not tied to the Grid switch and not tied to a zoom: on a
  // sheet the cell edges are the thing you are working to, so they are always drawn,
  // and a little stronger than the pixel grid. Same +.5 the grid uses, so that turning
  // the grid on and off never shifts one against the other.
  var sg = sheetOf(s);
  if (sg) {
    var scols = sheetCols(s), srows = sheetRows(s), gx, gy, gr;
    if (scols && srows) {
      // the gutters, the margins and whatever is left over at the far edges belong to
      // no tile, so they sit back. One even-odd fill: the whole picture with the cells
      // punched out of it, which never double-darkens where two strips cross.
      var lastX = sg.ox + (scols - 1) * (sg.cw + sg.gap) + sg.cw;
      var lastY = sg.oy + (srows - 1) * (sg.ch + sg.gap) + sg.ch;
      if (sg.gap || sg.ox || sg.oy || lastX < s.w || lastY < s.h) {
        ctx.fillStyle = 'rgba(10,12,16,.38)';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        for (gy = 0; gy < srows; gy++) for (gx = 0; gx < scols; gx++) {
          gr = cellRect(s, gx, gy);
          ctx.rect(gr.x * z, gr.y * z, gr.w * z, gr.h * z);
        }
        ctx.fill('evenodd');
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = lineInk('sheet');
      ctx.beginPath();
      sheetLines(sg.ox, sg.cw, sg.gap, scols).forEach(function (p) {
        if (p > s.w) return;
        ctx.moveTo(p * z + .5, 0); ctx.lineTo(p * z + .5, Math.min(lastY, s.h) * z);
      });
      sheetLines(sg.oy, sg.ch, sg.gap, srows).forEach(function (p) {
        if (p > s.h) return;
        ctx.moveTo(0, p * z + .5); ctx.lineTo(Math.min(lastX, s.w) * z, p * z + .5);
      });
      ctx.stroke();
      // the cell last worked in wears a ring, so the hotkeys and the menus have
      // somewhere visible to point at
      var ring = curCell(s);
      if (ring) {
        gr = cellRect(s, ring.cx, ring.cy);
        ctx.lineWidth = 2;
        ctx.strokeStyle = selColour();
        ctx.strokeRect(gr.x * z + 1, gr.y * z + 1, gr.w * z - 2, gr.h * z - 2);
      }
    }
  }

  // guides: a centre line each way, so a sprite can be balanced about its middle. They
  // fall on the pixel edge nearest the middle, never through a pixel
  if (S.guides) {
    ctx.strokeStyle = lineInk('guides');
    ctx.lineWidth = 1;
    var cxp = Math.round(s.w / 2) * z, cyp = Math.round(s.h / 2) * z;
    ctx.beginPath();
    ctx.moveTo(cxp + .5, 0); ctx.lineTo(cxp + .5, H);
    ctx.moveTo(0, cyp + .5); ctx.lineTo(W, cyp + .5);
    ctx.stroke();
  }

  // the mirror's lines, across the middle of the picture or of every tile
  if (S.mirror) {
    ctx.lineWidth = 1;
    ctx.beginPath();
    var boxes = clipCell ? [clipCell] : [];
    if (!clipCell && sheetOf(s)) { for (var mcy = 0; mcy < sheetRows(s); mcy++) for (var mcx = 0; mcx < sheetCols(s); mcx++) boxes.push(cellRect(s, mcx, mcy)); }
    if (!boxes.length) boxes.push({ x: 0, y: 0, w: s.w, h: s.h });
    boxes.forEach(function (mb) {
      var ax = Math.round((mb.x + mb.w / 2) * z) + .5, ay = Math.round((mb.y + mb.h / 2) * z) + .5;
      if (S.mirror.indexOf('x') >= 0) { ctx.moveTo(ax, mb.y * z); ctx.lineTo(ax, (mb.y + mb.h) * z); }
      if (S.mirror.indexOf('y') >= 0) { ctx.moveTo(mb.x * z, ay); ctx.lineTo((mb.x + mb.w) * z, ay); }
    });
    // dark under, green dashes over, so it shows on any colour
    ctx.strokeStyle = 'rgba(13,15,19,.9)'; ctx.stroke();
    ctx.strokeStyle = '#a6e36b'; ctx.setLineDash([5, 3]); ctx.stroke();
    ctx.setLineDash([]);
  }

  // selection box
  if (S.sel) {
    var b = S.sel;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#0d0f13';
    ctx.strokeRect(b.x * z + .5, b.y * z + .5, b.w * z - 1, b.h * z - 1);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#e6ecf5';
    ctx.strokeRect(b.x * z + .5, b.y * z + .5, b.w * z - 1, b.h * z - 1);
    ctx.setLineDash([]);
  }
  ctx.restore();

  $('zoomLabel').textContent = z + 'x';
  $('dimNote').textContent = '\u00b7 ' + s.w + '\u00d7' + s.h;
}
function requestCanvas() {
  if (canvasRaf) return;
  canvasRaf = requestAnimationFrame(function () {
    canvasRaf = 0;
    paintCanvas();
    // the preview follows the stroke, so a tile being drawn changes on the ground as you
    // draw it; a big picture waits for the stroke to end
    if ((drag || sprayTimer) && !isHeavy(spr())) drawPreview();
  });
}
// a paint still waiting its turn is not wanted: everything is about to be painted
function dropPaint() { if (canvasRaf) { cancelAnimationFrame(canvasRaf); canvasRaf = 0; } }
function redraw() {
  dropPaint();
  var s = spr();
  var heavy = isHeavy(s);
  if (!heavy || deepCheck) CURCHK = s ? checkSprite(s) : null;
  else CURCHK = { bad: [], warn: [], ok: [] };
  if (!CURCHK || !CURCHK.bad.length) $('bForce').style.display = 'none';
  drawLook(s, CURCHK);
  // shown wherever saving in place is possible at all, and greyed with the reason when
  // this particular sprite cannot do it, so the button teaches rather than hides
  if (FS_OK) {
    var toDest = !!(s && s.dest);
    var can = toDest || canSaveOver(s) || asksWhere(s);
    $('bSave').style.display = '';
    $('bSave').disabled = !can;
    if (!saveArmed) $('bSave').textContent = saveWord(s);
    $('bSave').title = toDest
      ? 'Write every frame into ' + s.dest.label + '. Click the path beside the name to pick another folder.'
      : asksWhere(s) ? 'This sprite has no folder yet. Pick one and it is saved there.'
      : (can
        ? 'Write every frame back over the files it was opened from. No moving files about after.'
        : (s && s.handles && s.handles.length
          ? 'The name no longer matches the files this sprite was opened from. Set it back, use Export, or click the path beside the name to pick a folder.'
          : 'Nothing here came from a file opened this session. Open PNGs, drop files on the window, or click the path beside the name to pick a folder.'));
  } else {
    $('bSave').style.display = 'none';   // Firefox and Safari cannot write files in place
  }
  $('empty').style.display = s ? 'none' : 'flex';
  $('canvasHost').style.display = s ? 'block' : 'none';
  $('stagebar').style.display = s ? 'flex' : 'none';
  $('frames').style.display = s ? 'flex' : 'none';
  drawSheetRow();
  if (!s) {
    // the frames row is only hidden with nothing open, and its tiles and buttons were
    // closures over the last sprite closed: it stayed in memory, history and all. The
    // canvas behind blit() held a copy of that sprite's pixels as well.
    drawFrames();
    blitF = null; off.width = 0; off.height = 0;
    drawStrip(); drawPreview(); drawChecks(); drawPalette(); drawPathBar(); drawKept(); return;
  }

  paintCanvas();
  $('bUndo').disabled = s.hi <= 0 && !lift;   // a floating paste can be taken back too
  $('bRedo').disabled = s.hi >= s.hist.length - 1;
  drawStrip(); drawFrames(); drawPathBar(); drawKept();
  if (heavy && !deepCheck) {
    drawPreview();
    $('checks').innerHTML = '<div class="hint">Large picture — live checks are loading…</div>';
    $('palette').innerHTML = '';
    $('palHint').textContent = 'Large picture: the palette is on its way.';
    $('palHint').style.display = '';
    scheduleHeavyPanels();
    return;
  }
  drawPreview(); drawChecks(); drawPalette();
}
function scheduleHeavyPanels() {
  if (panelTimer) return;
  panelTimer = setTimeout(function () {
    panelTimer = null;
    if (!isHeavy(spr())) return;
    inDepth(redraw);
  }, 0);
}

