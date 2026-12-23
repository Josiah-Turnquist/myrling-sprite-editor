// ---------- copy and paste ----------
// one clipboard for the whole page, so a box can travel between sprites
var CLIP = null;
function copySel(cut) {
  var s = spr(), f = frm(), b = S.sel;
  if (!s || !b) { say('Nothing selected. Drag a box with the Select tool first.', 'bad'); return; }
  var buf = new Uint8ClampedArray(b.w * b.h * 4);
  // pixels on the move are copied as they float, whole even where the box hangs off the
  // edge; a box at rest is read from the picture, and never past its edge
  if (lift && lift.w === b.w && lift.h === b.h) buf.set(lift.buf);
  else for (var y = 0; y < b.h; y++) for (var x = 0; x < b.w; x++) {
    if (!inside(s, b.x + x, b.y + y)) continue;
    var si = ((b.y + y) * s.w + (b.x + x)) * 4, di = (y * b.w + x) * 4;
    buf[di] = f[si]; buf[di + 1] = f[si + 1]; buf[di + 2] = f[si + 2]; buf[di + 3] = f[si + 3];
  }
  CLIP = { w: b.w, h: b.h, buf: buf };
  if (cut) clearSelection();
  say((cut ? 'Cut ' : 'Copied ') + b.w + ' by ' + b.h + '. Cmd+V puts it down, here or in another sprite.', 'good');
}
function pasteClip() {
  var s = spr();
  if (!CLIP) { say('Nothing copied yet. Drag a box with the Select tool and press Cmd+C.', 'bad'); return; }
  if (!s) { say('Nothing open to paste into', 'bad'); return; }
  dropSelection();   // anything still floating is set down first
  var w = Math.min(CLIP.w, s.w), h = Math.min(CLIP.h, s.h);
  var buf = CLIP.buf.slice();
  if (w !== CLIP.w || h !== CLIP.h) {
    buf = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var si = (y * CLIP.w + x) * 4, di = (y * w + x) * 4;
      buf[di] = CLIP.buf[si]; buf[di + 1] = CLIP.buf[si + 1]; buf[di + 2] = CLIP.buf[si + 2]; buf[di + 3] = CLIP.buf[si + 3];
    }
  }
  // the paste lands centred as a floating box, exactly like pixels mid-move: drag it
  // into place, and it sets down when the box is dropped
  setTool('select');
  var px = Math.floor((s.w - w) / 2), py = Math.floor((s.h - h) / 2);
  S.sel = { x: px, y: py, w: w, h: h };
  lift = { buf: buf, w: w, h: h, base: frm().slice(), s: s };
  stampLift(px, py);
  $('selHint').style.display = 'flex';
  redraw();
  say('Pasted ' + w + ' by ' + h + (w !== CLIP.w || h !== CLIP.h ? ', trimmed to fit this sprite' : '') +
    '. Drag it into place; Esc sets it down.', 'good');
}

