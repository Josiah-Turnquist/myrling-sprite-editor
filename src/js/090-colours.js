// ---------- changing colours: swap one, tint them all, or shift them all ----------
// Each works colour by colour, never pixel by pixel, so the sprite keeps exactly as many
// colours as it had (two can land on one, a new one is never mixed in) and alpha is never
// touched. While the dialog is open the sprite on screen shows the change; Cancel puts
// back the very frames it had, and Apply makes one undo step for each sprite it changed.
var CO = null;   // { s, frames: the frames as they were, from: the colour to swap }
function rgb2hsl(c) {
  var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  var l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 1) + 1) % 1; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  if (!s) { var v = Math.round(l * 255); return [v, v, v]; }
  var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  var f = function (t) {
    t = ((t % 1) + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
}
// what the dialog asks for, as a function from one colour to its new one (null: no change)
function colourRule() {
  var m = document.querySelector('input[name=coMode]:checked').value;
  if (m === 'swap') {
    var from = CO.from, to = hex2rgb($('coTo').value);
    if (!from || !to || rgb2hex(from) === rgb2hex(to)) return null;
    return function (c) { return c[0] === from[0] && c[1] === from[1] && c[2] === from[2] ? to : null; };
  }
  if (m === 'tint') {
    var tc = rgb2hsl(hex2rgb($('coTintC').value)), k = +$('coTintK').value / 100;
    if (!k) return null;
    return function (c) {
      var n = hsl2rgb(tc[0], tc[1], rgb2hsl(c)[2]);
      return [0, 1, 2].map(function (i) { return Math.round(c[i] + (n[i] - c[i]) * k); });
    };
  }
  var dh = +$('coH').value / 360, ds = +$('coS').value / 100, dl = +$('coL').value / 100;
  if (!dh && !ds && !dl) return null;
  return function (c) {
    var x = rgb2hsl(c);
    return hsl2rgb(x[0] + dh, x[1] + (ds > 0 ? (1 - x[1]) * ds : x[1] * ds), x[2] + (dl > 0 ? (1 - x[2]) * dl : x[2] * dl));
  };
}
// one frame through the rule; the same frame back when no pixel changed. box limits it
function recolourFrame(f, w, rule, memo, box) {
  var out = null;
  for (var i = 0; i < f.length; i += 4) {
    if (!f[i + 3]) continue;
    if (box) {
      var p = i >> 2, x = p % w, y = (p - x) / w;
      if (x < box.x || y < box.y || x >= box.x + box.w || y >= box.y + box.h) continue;
    }
    var key = (f[i] << 16) | (f[i + 1] << 8) | f[i + 2], n = memo.get(key);
    if (n === undefined) { n = rule([f[i], f[i + 1], f[i + 2]]); memo.set(key, n); }
    if (!n || (n[0] === f[i] && n[1] === f[i + 1] && n[2] === f[i + 2])) continue;
    if (!out) out = f.slice();
    out[i] = n[0]; out[i + 1] = n[1]; out[i + 2] = n[2];
  }
  return out ? sameFile(out, f) : f;
}
function coScope() { return $('coScope').value; }
function coBox() { return CO && CO.s === spr() && S.sel && coScope() !== 'family' && $('coSel').checked ? S.sel : null; }
// the sprites, and in each the frames, that the change reaches: { s, frames } with the
// frames as they were before the dialog
function coTargets() {
  var sc = coScope();
  if (sc === 'family') return S.sprites.filter(function (x) { return x.family === CO.s.family; })
    .map(function (x) { return { s: x, frames: x === CO.s ? CO.frames : x.frames, all: true }; });
  return [{ s: CO.s, frames: CO.frames, all: sc === 'all' }];
}
function coRun(targets, rule) {
  var memo = new Map(), box = coBox();
  return targets.map(function (tg) {
    var cur = tg.s === CO.s ? CO.s.cur : -1;
    var frames = tg.frames.map(function (f, i) {
      return rule && (tg.all || i === cur) ? recolourFrame(f, tg.s.w, rule, memo, box) : f;
    });
    return { s: tg.s, frames: frames, changed: frames.filter(function (f, i) { return f !== tg.frames[i]; }).length };
  });
}
function drawColModal() {
  var s = CO.s, m = document.querySelector('input[name=coMode]:checked').value;
  $('coSwap').style.display = m === 'swap' ? '' : 'none';
  $('coTint').style.display = m === 'tint' ? '' : 'none';
  $('coShift').style.display = m === 'shift' ? '' : 'none';
  $('coTintKN').textContent = $('coTintK').value + '%';
  $('coHN').textContent = $('coH').value + '°';
  $('coSN').textContent = $('coS').value;
  $('coLN').textContent = $('coL').value;
  $('coSelRow').style.display = S.sel && coScope() !== 'family' ? 'flex' : 'none';
  Array.prototype.forEach.call($('coFrom').children, function (b) {
    var on = CO.from && b.getAttribute('data-c') === rgb2hex(CO.from);
    b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  // the sprite on screen shows it; the others in the folder only when Apply is pressed
  var rule = colourRule(), res = coRun(coTargets(), rule);
  var mine = res.filter(function (x) { return x.s === s; })[0];
  s.frames = mine.frames; touched(s); redraw();
  var frames = 0, sprites = 0;
  res.forEach(function (x) { frames += x.changed; if (x.changed) sprites++; });
  $('coSays').textContent = !rule ? (m === 'swap' ? 'Pick a colour and what it becomes.' : 'Nothing to change yet.')
    : !frames ? (m === 'swap' ? 'That colour is not in what this changes.' : 'Nothing would change.')
    : coScope() === 'family' ? 'Changes ' + frames + (frames === 1 ? ' frame' : ' frames') + ' in ' + sprites + ' of ' + res.length + ' open ' + s.family + ' sprites.'
    : 'Changes ' + frames + (frames === 1 ? ' frame' : ' frames') + ' of ' + s.key + '.';
  $('bColGo').disabled = !frames;
}
function openColModal() {
  var s = spr(); if (!s) { say('Nothing open', 'bad'); return; }
  // pixels on the move are set down first, so they change with the rest; the box stays
  if (lift) { var on = lift.s; lift = null; commit(on); }
  CO = { s: s, frames: s.frames.slice(), from: null };
  var cols = colourList(s, 'all').slice(0, 96), box = $('coFrom');
  box.innerHTML = '';
  cols.forEach(function (c) {
    var b = document.createElement('b'), h = rgb2hex(c);
    b.style.background = h; b.title = h; b.setAttribute('data-c', h);
    asButton(b, 'Change ' + h);
    b.onclick = function () { CO.from = c.slice(); drawColModal(); };
    box.appendChild(b);
  });
  var cur = rgb2hex(S.color);
  CO.from = (cols.filter(function (c) { return rgb2hex(c) === cur; })[0] || cols[0] || S.color).slice();
  $('coTo').value = rgb2hex(CO.from); $('coToHex').value = rgb2hex(CO.from);   // nothing changes until you pick
  var sc = $('coScope'), was = sc.value || 'all', n = S.sprites.filter(function (x) { return x.family === s.family; }).length;
  sc.innerHTML = '';
  [['frame', 'this frame'], ['all', 'every frame of ' + s.key]].concat(n > 1 ? [['family', 'every open ' + s.family + ' sprite (' + n + ')']] : [])
    .forEach(function (o) { var e = document.createElement('option'); e.value = o[0]; e.textContent = o[1]; sc.appendChild(e); });
  sc.value = s.frames.length > 1 || was !== 'frame' ? (was === 'family' && n < 2 ? 'all' : was) : 'frame';
  if (!sc.value) sc.value = 'all';
  $('coSel').checked = !!S.sel;
  $('colModal').className = 'show';
  drawColModal();
  $('bColGo').focus();
}
function colOpen() { return $('colModal').className === 'show'; }
function closeColModal() {
  if (!colOpen()) return;
  $('colModal').className = '';
  if (CO && S.sprites.indexOf(CO.s) >= 0) { CO.s.frames = CO.frames; touched(CO.s); }
  CO = null; redraw();
}
function applyColours() {
  if (!CO) return;
  var rule = colourRule(); if (!rule) return;
  var res = coRun(coTargets(), rule), s = CO.s, frames = 0, names = [];
  CO.s.frames = CO.frames;   // each sprite takes its change through commit, from where it was
  $('colModal').className = ''; CO = null;
  res.forEach(function (x) {
    if (!x.changed) return;
    x.s.frames = x.frames; x.s.cur = Math.min(x.s.cur, x.frames.length - 1);
    commit(x.s);
    frames += x.changed; names.push(x.s.key);
  });
  checkAlpha(); redraw(); scheduleSave();
  say(!frames ? 'Nothing changed.' : names.length > 1
    ? 'Changed ' + frames + ' frames in ' + names.length + ' sprites: ' + someOf(names) + '. Each one undoes on its own.'
    : 'Changed ' + frames + (frames === 1 ? ' frame' : ' frames') + ' of ' + names[0] + '.', 'good');
}

