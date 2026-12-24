// ---------- shrinking AI pixel art ----------
// AI "pixel art" is a big picture of a small one: blocks of roughly the same colour, a grid that
// drifts, soft edges, a hundred shades where there should be eight, and often a white backdrop.
// This finds the drawing under it and redraws it at sprite size, in four steps: take the
// backdrop off, find the grid and read one colour per block, merge the near-duplicate shades,
// and, when the drawing is still bigger than the sprite, shrink it by vote rather than by
// blending, keeping the outline one pixel thick and small dark details like eyes.
// Every step works on { w, h, px } with px RGBA, the same shape readPixels gives.
function dsAt(img, x, y) { return (y * img.w + x) * 4; }
function dsDiff(a, i, b, j) {   // how different two pixels look, 0 to about 765
  var aa = a[i + 3] >= 128, ba = b[j + 3] >= 128;
  if (aa !== ba) return 400;
  if (!aa) return 0;
  var dr = a[i] - b[j], dg = a[i + 1] - b[j + 1], db = a[i + 2] - b[j + 2];
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 1.73;
}
function dsCol(r, g, b) { return { r: r, g: g, b: b }; }
function dsCd(p, q) { var dr = p.r - q.r, dg = p.g - q.g, db = p.b - q.b; return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 1.73; }
function dsLum(c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }

// 1. the backdrop. A picture with real transparency keeps it, made hard. One without is
// looked at round its edge: a solid frame a few pixels thick is cut off, and a single colour
// that fills nearly all the edge is flooded away from the edge inwards. A tile, whose edge
// is its own mix of colours, keeps everything.
function dsBackdrop(img) {
  var w = img.w, h = img.h, px = new Uint8ClampedArray(img.px), i, x, y, n = w * h, clear = 0;
  for (i = 0; i < n; i++) if (px[i * 4 + 3] < 128) clear++;
  var out = { w: w, h: h, px: px, how: '' };
  if (clear > n * 0.02) {
    for (i = 0; i < n; i++) px[i * 4 + 3] = px[i * 4 + 3] >= 128 ? 255 : 0;
    out.how = 'clear';
    return out;
  }
  // a frame: whole edge rows and columns of one colour, no more than 4% of the side each
  var like = function (a, b) { return dsDiff(px, a, px, b) < 40; };
  var solidRow = function (y) { for (var x = 1; x < w; x++) if (!like(dsAt(out, 0, y), dsAt(out, x, y))) return false; return true; };
  var solidCol = function (x) { for (var y = 1; y < h; y++) if (!like(dsAt(out, x, 0), dsAt(out, x, y))) return false; return true; };
  var t = 0, b = h - 1, l = 0, r = w - 1, most = Math.max(1, Math.round(Math.min(w, h) * 0.04));
  while (t < most && solidRow(t)) t++;
  while (h - 1 - b < most && solidRow(b)) b--;
  while (l < most && solidCol(l)) l++;
  while (w - 1 - r < most && solidCol(r)) r--;
  // a frame only counts as one when it is a different colour from what it surrounds; a sky
  // that runs to the edge is a backdrop, dealt with below
  if (t || l || w - 1 - r || h - 1 - b) {
    var edge = dsAt(out, 0, 0), inside = dsAt(out, Math.floor((l + r) / 2), t), cut;
    cut = !like(edge, dsAt(out, l, Math.floor((t + b) / 2))) || !like(edge, inside);
    if (cut && r > l && b > t) {
      var c = { w: r - l + 1, h: b - t + 1, px: null };
      c.px = new Uint8ClampedArray(c.w * c.h * 4);
      for (y = 0; y < c.h; y++) c.px.set(px.subarray(dsAt(out, l, t + y), dsAt(out, r, t + y) + 4), y * c.w * 4);
      out = { w: c.w, h: c.h, px: c.px, how: 'frame' };
      w = c.w; h = c.h; px = c.px;
    }
  }
  // one colour round nearly all the edge is a backdrop
  var ring = [];
  for (x = 0; x < w; x++) { ring.push(dsAt(out, x, 0)); ring.push(dsAt(out, x, h - 1)); }
  for (y = 1; y < h - 1; y++) { ring.push(dsAt(out, 0, y)); ring.push(dsAt(out, w - 1, y)); }
  var bins = {}, top = null;
  ring.forEach(function (p) {
    var k = (px[p] >> 4) + ',' + (px[p + 1] >> 4) + ',' + (px[p + 2] >> 4);
    bins[k] = (bins[k] || 0) + 1;
    if (!top || bins[k] > bins[top]) top = k;
  });
  var near = 0, ref = null;
  ring.forEach(function (p) {
    var k = (px[p] >> 4) + ',' + (px[p + 1] >> 4) + ',' + (px[p + 2] >> 4);
    if (k === top && ref === null) ref = p;
  });
  ring.forEach(function (p) { if (dsDiff(px, p, px, ref) < 48) near++; });
  if (near < ring.length * 0.8) { out.how = out.how || 'none'; return out; }
  var seen = new Uint8Array(w * h), stack = [], bg = [px[ref], px[ref + 1], px[ref + 2], 255], gone = 0;
  ring.forEach(function (p) { if (dsDiff(px, p, bg, 0) < 48) { seen[p / 4] = 1; stack.push(p / 4); } });
  while (stack.length) {
    var k = stack.pop(), kx = k % w, ky = (k - kx) / w;
    px[k * 4 + 3] = 0; gone++;
    var nb = [kx > 0 ? k - 1 : -1, kx < w - 1 ? k + 1 : -1, ky > 0 ? k - w : -1, ky < h - 1 ? k + w : -1];
    for (var j = 0; j < 4; j++) {
      var m = nb[j];
      if (m >= 0 && !seen[m] && dsDiff(px, m * 4, bg, 0) < 48) { seen[m] = 1; stack.push(m); }
    }
  }
  for (i = 0; i < w * h; i++) px[i * 4 + 3] = px[i * 4 + 3] >= 128 ? 255 : 0;
  out.how = gone > w * h * 0.1 ? 'backdrop' : (out.how || 'none');
  return out;
}

// 2. the grid. How much the picture changes between each column and the next (and each row
// and the next) is a row of numbers with a peak at every block edge. The spacing that lines
// up with the peaks best is the block size; then each edge is found near where that spacing
// says it should be, since AI grids drift by a pixel or two.
function dsProfile(img, across) {
  var w = img.w, h = img.h, n = across ? w : h, m = across ? h : w, P = new Float64Array(n), i, j;
  for (i = 0; i < n - 1; i++) {
    var s = 0;
    for (j = 0; j < m; j++) {
      var a = across ? dsAt(img, i, j) : dsAt(img, j, i), b = across ? dsAt(img, i + 1, j) : dsAt(img, j, i + 1);
      var d = dsDiff(img.px, a, img.px, b);
      if (d > 10) s += Math.min(d, 200);
    }
    P[i] = s;   // the change between i and i + 1: an edge sits at i + 1
  }
  // soften, so a blurred edge spread over three columns still makes one peak
  var Q = new Float64Array(n);
  for (i = 0; i < n; i++) Q[i] = (P[Math.max(0, i - 1)] + 2 * P[i] + P[Math.min(n - 1, i + 1)]) / 4;
  return Q;
}
function dsComb(P, s) {
  // the share of all the change that falls within a pixel or two of the teeth, less the share
  // that teeth that wide would catch by chance
  var n = P.length, total = 0, i, best = { score: -1, phase: 0 }, half = Math.max(1, Math.round(s * 0.08));
  for (i = 0; i < n; i++) total += P[i];
  if (!total) return best;
  var step = Math.max(0.5, s / 24);
  for (var p = 0; p < s; p += step) {
    var got = 0;
    for (var x = p; x < n; x += s) {
      var c = Math.round(x);
      for (i = Math.max(0, c - half); i <= Math.min(n - 1, c + half); i++) got += P[i];
    }
    var score = got / total - (2 * half + 1) / s;
    if (score > best.score) best = { score: score, phase: p };
  }
  return best;
}
function dsSpacing(P) {
  var n = P.length, best = null;
  for (var s = 2; s <= n / 3; s += Math.max(0.05, s * 0.004)) {
    var c = dsComb(P, s);
    c.s = s;
    if (!best || c.score > best.score) best = c;
  }
  return best && best.score > 0.3 ? best : null;
}
function dsEdges(P, g) {   // the block edges along one side, drift allowed
  var n = P.length, s = g.s, at = [], x, i;
  var peak = function (x) {
    var lo = Math.max(1, Math.round(x - s * 0.3)), hi = Math.min(n - 1, Math.round(x + s * 0.3)), bi = Math.round(x), bv = -1;
    for (i = lo; i <= hi; i++) if (P[i - 1] > bv) { bv = P[i - 1]; bi = i; }
    return bv > 0 ? bi : Math.round(x);
  };
  // anchor on the strongest tooth, then walk both ways from it
  var anchor = Math.round(g.phase) + 1, av = -1;
  for (x = g.phase + 1; x < n; x += s) { var r = Math.round(x); if (r < n && P[r - 1] > av) { av = P[r - 1]; anchor = r; } }
  anchor = peak(anchor);
  for (x = anchor; x > s * 0.5; x = peak(x - s)) at.unshift(x);
  for (x = peak(anchor + s); x < n - s * 0.5; x = peak(x + s)) { if (x <= at[at.length - 1]) x = at[at.length - 1] + Math.round(s); at.push(x); }
  if (!at.length) at = [Math.round(n / 2)];
  // the part blocks at either end count when they are at least half a block
  if (at[0] >= s * 0.5) at.unshift(Math.max(0, at[0] - Math.round(s)));
  if (n - at[at.length - 1] >= s * 0.5) at.push(Math.min(n, at[at.length - 1] + Math.round(s)));
  at[0] = Math.max(0, at[0]); at[at.length - 1] = Math.min(n, at[at.length - 1]);
  return at;
}
function dsGrid(img) {
  var gx = dsSpacing(dsProfile(img, true)), gy = dsSpacing(dsProfile(img, false));
  if (!gx && !gy) return null;
  // blocks are square: a side with no clear grid of its own borrows the other's
  if (!gx) gx = dsComb(dsProfile(img, true), gy.s), gx.s = gy.s;
  if (!gy) gy = dsComb(dsProfile(img, false), gx.s), gy.s = gx.s;
  if (Math.abs(gx.s - gy.s) > Math.max(gx.s, gy.s) * 0.2) {   // disagree: trust the stronger
    if (gx.score >= gy.score) { gy = dsComb(dsProfile(img, false), gx.s); gy.s = gx.s; }
    else { gx = dsComb(dsProfile(img, true), gy.s); gx.s = gy.s; }
  }
  if ((gx.s + gy.s) / 2 < 2.5) return null;
  return { xs: dsEdges(dsProfile(img, true), gx), ys: dsEdges(dsProfile(img, false), gy), s: (gx.s + gy.s) / 2 };
}
// one colour per block: from its middle, away from the blur at its edges, the most common
// colour (to within a shade), averaged over the pixels that have it
function dsSample(img, grid) {
  var cw = grid.xs.length - 1, ch = grid.ys.length - 1, out = { w: cw, h: ch, px: new Uint8ClampedArray(cw * ch * 4) };
  for (var by = 0; by < ch; by++) for (var bx = 0; bx < cw; bx++) {
    var x0 = grid.xs[bx], x1 = grid.xs[bx + 1], y0 = grid.ys[by], y1 = grid.ys[by + 1];
    var mx = Math.floor((x1 - x0) * 0.25), my = Math.floor((y1 - y0) * 0.25);
    if (x1 - x0 - 2 * mx < 1) mx = 0;
    if (y1 - y0 - 2 * my < 1) my = 0;
    var bins = {}, solid = 0, all = 0, top = null;
    for (var y = y0 + my; y < y1 - my; y++) for (var x = x0 + mx; x < x1 - mx; x++) {
      var i = dsAt(img, x, y);
      all++;
      if (img.px[i + 3] < 128) continue;
      solid++;
      var k = (img.px[i] >> 3) * 1024 + (img.px[i + 1] >> 3) * 32 + (img.px[i + 2] >> 3);
      var b = bins[k] || (bins[k] = { n: 0, r: 0, g: 0, b: 0 });
      b.n++; b.r += img.px[i]; b.g += img.px[i + 1]; b.b += img.px[i + 2];
      if (!top || b.n > top.n) top = b;
    }
    var o = (by * cw + bx) * 4;
    if (top && solid * 2 >= all) {
      out.px[o] = Math.round(top.r / top.n); out.px[o + 1] = Math.round(top.g / top.n); out.px[o + 2] = Math.round(top.b / top.n); out.px[o + 3] = 255;
    }
  }
  return out;
}

// 3. shades. Colours closer than `near` are one colour, the commoner one winning; then the
// closest pair keeps merging until there are no more than `most`.
function dsShades(img, near, most) {
  var n = img.w * img.h, count = {}, list = [], i;
  for (i = 0; i < n; i++) {
    if (img.px[i * 4 + 3] < 128) continue;
    var k = img.px[i * 4] + ',' + img.px[i * 4 + 1] + ',' + img.px[i * 4 + 2];
    if (!count[k]) { count[k] = { c: dsCol(img.px[i * 4], img.px[i * 4 + 1], img.px[i * 4 + 2]), n: 0 }; list.push(count[k]); }
    count[k].n++;
  }
  list.sort(function (a, b) { return b.n - a.n; });
  var pal = [];
  list.forEach(function (e) {
    var to = null;
    pal.forEach(function (p) { if (!to && dsCd(p.c, e.c) < near) to = p; });
    if (to) { to.n += e.n; e.to = to; } else { e.to = { c: e.c, n: e.n }; pal.push(e.to); }
  });
  while (pal.length > most) {
    var bi = 0, bj = 1, bd = Infinity, a, b;
    for (a = 0; a < pal.length; a++) for (b = a + 1; b < pal.length; b++) {
      var d = dsCd(pal[a].c, pal[b].c) * Math.sqrt(Math.min(pal[a].n, pal[b].n));
      if (d < bd) { bd = d; bi = a; bj = b; }
    }
    var keep = pal[bi].n >= pal[bj].n ? pal[bi] : pal[bj], lose = keep === pal[bi] ? pal[bj] : pal[bi];
    keep.n += lose.n; lose.into = keep;
    pal.splice(pal.indexOf(lose), 1);
  }
  var root = function (p) { while (p.into) p = p.into; return p; };
  var out = { w: img.w, h: img.h, px: new Uint8ClampedArray(img.px) };
  for (i = 0; i < n; i++) {
    if (out.px[i * 4 + 3] < 128) { out.px[i * 4 + 3] = 0; continue; }
    var p = root(count[out.px[i * 4] + ',' + out.px[i * 4 + 1] + ',' + out.px[i * 4 + 2]].to);
    out.px[i * 4] = p.c.r; out.px[i * 4 + 1] = p.c.g; out.px[i * 4 + 2] = p.c.b; out.px[i * 4 + 3] = 255;
  }
  out.colours = pal.length;
  return out;
}

function dsCrop(img) {
  var x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (var y = 0; y < img.h; y++) for (var x = 0; x < img.w; x++) if (img.px[dsAt(img, x, y) + 3] >= 128) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return { w: 0, h: 0, px: new Uint8ClampedArray(0) };
  var out = { w: x1 - x0 + 1, h: y1 - y0 + 1 };
  out.px = new Uint8ClampedArray(out.w * out.h * 4);
  for (y = 0; y < out.h; y++) out.px.set(img.px.subarray(dsAt(img, x0, y0 + y), dsAt(img, x1, y0 + y) + 4), y * out.w * 4);
  return out;
}

// 4. shrinking by vote: each new pixel takes the colour that covers most of its share of the
// old picture. An outline (a dark colour making up most of the silhouette's edge) is left out
// of the vote and drawn again, one pixel thick, round the new silhouette. Small dark spots
// that stand out from what is round them (eyes, noses) are put back if the vote lost them.
function dsKey(px, i) { return px[i] + ',' + px[i + 1] + ',' + px[i + 2]; }
function dsShrink(img, tw, th) {
  var w = img.w, h = img.h, px = img.px, rx = w / tw, ry = h / th, x, y, i;
  var solid = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && px[dsAt(img, x, y) + 3] >= 128; };
  // the outline: the colour of most edge pixels, if it is among the darker ones
  var edge = new Uint8Array(w * h), edgeCount = {}, edges = 0, lums = [];
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    if (!solid(x, y)) continue;
    var k = dsKey(px, dsAt(img, x, y));
    lums.push(dsLum(dsCol(px[dsAt(img, x, y)], px[dsAt(img, x, y) + 1], px[dsAt(img, x, y) + 2])));
    if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1)) {
      edge[y * w + x] = 1; edges++;
      edgeCount[k] = (edgeCount[k] || 0) + 1;
    }
  }
  lums.sort(function (a, b) { return a - b; });
  var rim = null, rimN = 0;
  Object.keys(edgeCount).forEach(function (k) { if (edgeCount[k] > rimN) { rimN = edgeCount[k]; rim = k; } });
  if (rim) {
    var rc = rim.split(',').map(Number);
    if (rimN < edges * 0.5 || dsLum(dsCol(rc[0], rc[1], rc[2])) > lums[Math.floor(lums.length * 0.3)]) rim = null;
  }
  var out = { w: tw, h: th, px: new Uint8ClampedArray(tw * th * 4), rim: rim };
  var made = new Uint8Array(tw * th), rimHere = new Float64Array(tw * th), edgePick = [];
  for (y = 0; y < th; y++) for (x = 0; x < tw; x++) {
    var sx0 = x * rx, sx1 = (x + 1) * rx, sy0 = y * ry, sy1 = (y + 1) * ry, cover = 0, votes = {}, back = {};
    for (var yy = Math.floor(sy0); yy < Math.ceil(sy1); yy++) for (var xx = Math.floor(sx0); xx < Math.ceil(sx1); xx++) {
      var a = (Math.min(xx + 1, sx1) - Math.max(xx, sx0)) * (Math.min(yy + 1, sy1) - Math.max(yy, sy0));
      if (a <= 0 || !solid(xx, yy)) continue;
      cover += a;
      var kk = dsKey(px, dsAt(img, xx, yy));
      if (rim && edge[yy * w + xx] && kk === rim) back[kk] = (back[kk] || 0) + a;
      else votes[kk] = (votes[kk] || 0) + a;
    }
    if (cover < rx * ry * 0.5) continue;
    var pick = null, most = 0;
    Object.keys(votes).forEach(function (k) { if (votes[k] > most) { most = votes[k]; pick = k; } });
    if (!pick) pick = rim;
    var c = pick.split(',').map(Number), o = (y * tw + x) * 4;
    out.px[o] = c[0]; out.px[o + 1] = c[1]; out.px[o + 2] = c[2]; out.px[o + 3] = 255;
    // what the edge of the old picture had here, outline included, for if this ends up on the edge
    var all = {}, av = 0, ak = null;
    Object.keys(votes).forEach(function (k) { all[k] = votes[k]; });
    Object.keys(back).forEach(function (k) { all[k] = (all[k] || 0) + back[k]; });
    Object.keys(all).forEach(function (k) { if (all[k] > av) { av = all[k]; ak = k; } });
    rimHere[y * tw + x] = back[rim] ? back[rim] / (av || 1) : 0;
    edgePick[y * tw + x] = ak;
    made[y * tw + x] = 1;
  }
  var osolid = function (x, y) { return x >= 0 && y >= 0 && x < tw && y < th && out.px[(y * tw + x) * 4 + 3] >= 128; };
  // the silhouette first: lone specks go, pinholes fill
  for (y = 0; y < th; y++) for (x = 0; x < tw; x++) {
    var o2 = (y * tw + x) * 4, around = (osolid(x - 1, y) ? 1 : 0) + (osolid(x + 1, y) ? 1 : 0) + (osolid(x, y - 1) ? 1 : 0) + (osolid(x, y + 1) ? 1 : 0);
    if (osolid(x, y) && !around && !osolid(x - 1, y - 1) && !osolid(x + 1, y - 1) && !osolid(x - 1, y + 1) && !osolid(x + 1, y + 1)) out.px[o2 + 3] = 0;
    else if (!osolid(x, y) && around === 4) {
      var from = (y * tw + x - 1) * 4;
      out.px[o2] = out.px[from]; out.px[o2 + 1] = out.px[from + 1]; out.px[o2 + 2] = out.px[from + 2]; out.px[o2 + 3] = 255;
    }
  }
  // details: small patches of one colour, much darker or lighter than what is round them
  var marks = dsDetails(img, edge, rim), kept = new Uint8Array(tw * th);
  marks.forEach(function (m) {
    var tx = Math.min(tw - 1, Math.floor(m.x / rx)), ty = Math.min(th - 1, Math.floor(m.y / ry));
    if (!osolid(tx, ty)) return;
    for (var j = -1; j <= 1; j++) for (var l = -1; l <= 1; l++) {
      if (osolid(tx + l, ty + j) && dsKey(out.px, ((ty + j) * tw + tx + l) * 4) === m.k) { kept[(ty + j) * tw + tx + l] = 1; return; }
    }
    var c = m.k.split(','), o = (ty * tw + tx) * 4;
    out.px[o] = +c[0]; out.px[o + 1] = +c[1]; out.px[o + 2] = +c[2];
    kept[ty * tw + tx] = 1;
  });
  // the outline again round the new silhouette, wherever the old edge there had outline
  // (or the old picture had none to vote with), so a muzzle or a paw that was bare stays bare
  if (rim) {
    var rcol = rim.split(',').map(Number), on = [];
    for (y = 0; y < th; y++) for (x = 0; x < tw; x++) {
      if (!osolid(x, y) || kept[y * tw + x]) continue;
      if (osolid(x - 1, y) && osolid(x + 1, y) && osolid(x, y - 1) && osolid(x, y + 1)) continue;
      on.push([(y * tw + x) * 4, rimHere[y * tw + x] >= 0.25 || !edgePick[y * tw + x] ? rim : edgePick[y * tw + x]]);
    }
    on.forEach(function (e) { var c = e[1].split(',').map(Number); out.px[e[0]] = c[0]; out.px[e[0] + 1] = c[1]; out.px[e[0] + 2] = c[2]; });
  }
  dsTidy(out, kept, rim);
  return out;
}

// shrinking by taking lines out: for a drawing less than twice the size wanted, whole columns and
// rows are removed one at a time, each time the one whose pixels its neighbours already show
// best, so nothing is blended: an eye stays one pixel, an outline stays one pixel thick, and a
// gap between legs stays open. Lines next to ones already taken cost more, to spread the cuts.
function dsCarve(img, tw, th, shift, keep) {
  shift = shift || [0, 0];
  var cols = [], rows = [], x, y, i;
  for (x = 0; x < img.w; x++) cols.push(x);
  for (y = 0; y < img.h; y++) rows.push(y);
  var gone = { c: new Uint8Array(img.w), r: new Uint8Array(img.h) };
  var px = img.px;
  var d = function (x1, y1, x2, y2) { return dsDiff(px, dsAt(img, x1, y1), px, dsAt(img, x2, y2)); };
  var near = function (list, k, used) {   // how many of the lines either side were taken already
    var o = list[k], n = 0;
    if (o > 0 && used[o - 1]) n++;
    if (o < used.length - 1 && used[o + 1]) n++;
    return n;
  };
  var cost = function (axis, k) {
    var a = axis === 'c' ? cols : rows, b = axis === 'c' ? rows : cols, sum = 0;
    for (var j = 0; j < b.length; j++) {
      var me = [axis === 'c' ? a[k] : b[j], axis === 'c' ? b[j] : a[k]], best = Infinity;
      [k - 1, k + 1].forEach(function (m) {
        if (m < 0 || m >= a.length) return;
        var them = [axis === 'c' ? a[m] : b[j], axis === 'c' ? b[j] : a[m]];
        best = Math.min(best, d(me[0], me[1], them[0], them[1]));
      });
      sum += (best === Infinity ? 400 : best) * (keep && keep[me[1] * img.w + me[0]] ? 8 : 1);
    }
    return sum + 1;
  };
  var cut = function (axis) {
    var a = axis === 'c' ? cols : rows, bk = 0, bv = Infinity;
    for (var k = 0; k < a.length; k++) { var v = cost(axis, k); if (v < bv) { bv = v; bk = k; } }
    gone[axis][a[bk]] = 1;
    a.splice(bk, 1);
  };
  // the cuts are spread evenly, one in each stretch of lines; within its stretch each takes
  // the line that loses least
  var spread = function (axis, want) {
    var a = axis === 'c' ? cols : rows, n = a.length, m = n - want, picks = [], k, j;
    var off = (axis === 'c' ? shift[0] : shift[1]) * n / m;
    for (k = 0; k < m; k++) {
      var lo = Math.max(0, Math.floor(k * n / m - off)), hi = Math.min(n, Math.floor((k + 1) * n / m - off)), bj = lo, bv = Infinity;
      if (k === m - 1) hi = n;
      if (hi <= lo) hi = Math.min(n, lo + 1);
      for (j = lo; j < hi; j++) { var v = cost(axis, j); if (v < bv) { bv = v; bj = j; } }
      picks.push(a[bj]);
    }
    picks.forEach(function (o) { if (a.indexOf(o) >= 0) { gone[axis][o] = 1; a.splice(a.indexOf(o), 1); } });
    while (a.length > want) { var bk = 0, bv2 = Infinity; for (var q = 0; q < a.length; q++) { var v2 = cost(axis, q); if (v2 < bv2) { bv2 = v2; bk = q; } } a.splice(bk, 1); }
  };
  if (cols.length > tw) spread('c', tw);
  if (rows.length > th) spread('r', th);
  var out = { w: tw, h: th, px: new Uint8ClampedArray(tw * th * 4) };
  for (y = 0; y < th; y++) for (x = 0; x < tw; x++) out.px.set(px.subarray(dsAt(img, cols[x], rows[y]), dsAt(img, cols[x], rows[y]) + 4), (y * tw + x) * 4);
  return out;
}
// strays: a pixel no neighbour shares, close in colour to the neighbours' commonest, joins
// them. Details that were put back on purpose (kept) and the outline are left alone.
function dsTidy(out, kept, rim) {
  var tw = out.w, th = out.h, x, y;
  var osolid = function (x, y) { return x >= 0 && y >= 0 && x < tw && y < th && out.px[(y * tw + x) * 4 + 3] >= 128; };
  var copy = new Uint8ClampedArray(out.px);
  for (y = 0; y < th; y++) for (x = 0; x < tw; x++) {
    if (!osolid(x, y) || (kept && kept[y * tw + x])) continue;
    var me = dsKey(copy, (y * tw + x) * 4), tally = {}, same = false, top = null;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && osolid(x + dx, y + dy)) {
        var nk = dsKey(copy, ((y + dy) * tw + x + dx) * 4);
        if (nk === me) same = true;
        tally[nk] = (tally[nk] || 0) + 1;
        if (!top || tally[nk] > tally[top]) top = nk;
      }
    }
    if (same || !top || top === rim) continue;
    var mc = me.split(',').map(Number), tc = top.split(',').map(Number);
    if (dsCd(dsCol(mc[0], mc[1], mc[2]), dsCol(tc[0], tc[1], tc[2])) < 70) {
      var o3 = (y * tw + x) * 4;
      out.px[o3] = tc[0]; out.px[o3 + 1] = tc[1]; out.px[o3 + 2] = tc[2];
    }
  }
  return out;
}

// how far a shrunk picture, blown back up, is from the drawing: each pixel's colour difference,
// rare colours (eyes, a muzzle) counting for more, and a colour lost altogether for a lot
function dsScore(src, out, keep) {
  var w = src.w, h = src.h, count = {}, n = 0, x, y, k;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var i = dsAt(src, x, y);
    k = src.px[i + 3] < 128 ? '-' : dsKey(src.px, i);
    count[k] = (count[k] || 0) + 1; n++;
  }
  var weight = {};
  Object.keys(count).forEach(function (k) { weight[k] = Math.min(4, Math.max(1, Math.sqrt(0.06 * n / count[k]))); });
  var sum = 0, have = {};
  for (y = 0; y < out.h; y++) for (x = 0; x < out.w; x++) {
    var o = (y * out.w + x) * 4;
    have[out.px[o + 3] < 128 ? '-' : dsKey(out.px, o)] = 1;
  }
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var si = dsAt(src, x, y), oi = (Math.min(out.h - 1, Math.floor(y * out.h / h)) * out.w + Math.min(out.w - 1, Math.floor(x * out.w / w))) * 4;
    k = src.px[si + 3] < 128 ? '-' : dsKey(src.px, si);
    sum += dsDiff(src.px, si, out.px, oi) * weight[k] * (keep && keep[y * w + x] ? 4 : 1);
  }
  Object.keys(count).forEach(function (k) { if (!have[k] && count[k] >= 2) sum += 400 * count[k] * weight[k]; });
  return sum;
}
// every way of shrinking worth trying, best first by dsScore, without repeats
function dsCandidates(img, tw, th) {
  var tries = [], s = [0, 0.34, 0.67], keep = dsDetailMask(img);
  if (tw * 2 > img.w && th * 2 > img.h) {
    s.forEach(function (a) { s.forEach(function (b) { tries.push(dsTidy(dsCarve(img, tw, th, [a, b], keep), null, null)); }); });
  }
  tries.push(dsShrink(img, tw, th));
  tries.forEach(function (t) { t.score = dsScore(img, t, keep); });
  tries.sort(function (p, q) { return p.score - q.score; });
  var out = [];
  tries.forEach(function (t) {
    var same = out.some(function (o) { for (var i = 0; i < o.px.length; i++) if (o.px[i] !== t.px[i]) return false; return true; });
    if (!same) out.push(t);
  });
  return out;
}
function dsDetailMask(img) {   // the pixels of the small details dsDetails finds, as a mask
  var w = img.w, h = img.h, edge = new Uint8Array(w * h), mask = new Uint8Array(w * h), x, y;
  var solid = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && img.px[dsAt(img, x, y) + 3] >= 128; };
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (solid(x, y) && (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1))) edge[y * w + x] = 1;
  dsDetails(img, edge, null, mask);
  return mask;
}
function dsDetails(img, edge, rim, mask) {
  var w = img.w, h = img.h, px = img.px, seen = new Uint8Array(w * h), out = [], x, y;
  var big = Math.max(1, Math.round(w * h * 0.004)) + 2;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var i = y * w + x;
    if (seen[i] || px[i * 4 + 3] < 128) continue;
    var k = dsKey(px, i * 4), part = [i], q = [i], round = {}, touchesRim = false;
    seen[i] = 1;
    while (q.length) {
      var j = q.pop(), jx = j % w, jy = (j - jx) / w;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = jx + d[0], ny = jy + d[1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        var m = ny * w + nx;
        if (px[m * 4 + 3] < 128) { touchesRim = true; return; }
        var mk = dsKey(px, m * 4);
        if (mk === k) { if (!seen[m]) { seen[m] = 1; part.push(m); q.push(m); } }
        else { round[mk] = (round[mk] || 0) + 1; if (edge[m] && mk === rim) touchesRim = true; }
      });
    }
    if (part.length > big || touchesRim) continue;
    var c = k.split(',').map(Number), me = dsCol(c[0], c[1], c[2]), total = 0, far = 0;
    Object.keys(round).forEach(function (rk) {
      var rc = rk.split(',').map(Number);
      total += round[rk];
      far += round[rk] * dsCd(me, dsCol(rc[0], rc[1], rc[2]));
    });
    if (!total || far / total < 90) continue;
    var sx = 0, sy = 0;
    part.forEach(function (p) { sx += p % w; sy += (p - p % w) / w; });
    out.push({ k: k, x: sx / part.length + 0.5, y: sy / part.length + 0.5 });
    if (mask) part.forEach(function (p) { mask[p] = 1; });
  }
  return out;
}

function dsCount(img) {
  var seen = {}, n = 0;
  for (var i = 0; i < img.w * img.h; i++) {
    if (img.px[i * 4 + 3] < 128) continue;
    var k = dsKey(img.px, i * 4);
    if (!seen[k]) { seen[k] = 1; n++; }
  }
  return n;
}
// how much of the picture is the plain colour of the block it falls in, looking at the middle
// of each: near 1 for small art drawn big, well under it for art with detail of its own that
// merely repeats at some spacing
function dsFlat(a, g, d) {
  var ok = 0, all = 0;
  for (var j = 0; j + 1 < g.ys.length; j++) for (var i = 0; i + 1 < g.xs.length; i++) {
    var p = dsAt(d, i, j);
    if (d.px[p + 3] < 128) continue;
    var mx = (g.xs[i + 1] - g.xs[i]) * 0.2, my = (g.ys[j + 1] - g.ys[j]) * 0.2;
    for (var y = Math.max(0, Math.ceil(g.ys[j] + my)); y < Math.min(a.h, g.ys[j + 1] - my); y++) {
      for (var x = Math.max(0, Math.ceil(g.xs[i] + mx)); x < Math.min(a.w, g.xs[i + 1] - mx); x++) { all++; if (dsDiff(a.px, dsAt(a, x, y), d.px, p) < 40) ok++; }
    }
  }
  return all ? ok / all : 0;
}
// small pixel art blown up into a big picture, sure enough to offer to shrink it unasked
function looksEnlarged(read) {
  return Math.max(read.w, read.h) >= 128 && read.block >= 3 && read.flat >= 0.9 && Math.min(read.drawing.w, read.drawing.h) >= 8;
}
// the slow half, done once a picture: the backdrop off and the drawing read out of its blocks
function deslopRead(img) {
  var a = dsBackdrop(img), g = dsGrid(a), d = g ? dsSample(a, g) : a;
  return { w: img.w, h: img.h, backdrop: a.how, block: g ? g.s : 0, flat: g ? dsFlat(a, g, d) : 0, drawing: d, colours: dsCount(d) };
}
// the quick half, again whenever the size or the colour limit changes: the shades merged, the
// drawing cut to what it covers, and the ways of fitting it into a `size` square, best first,
// each seated in the middle and standing on the bottom edge. Clean art (no blocks, no more
// colours than allowed) keeps every colour it has.
function deslopMake(read, size, most) {
  var d = read.drawing, noisy = read.block > 0 || read.colours > most;
  var shaded = dsShades(d, noisy ? 24 : 0, most);
  var cut = dsCrop(shaded);
  if (!cut.w) return null;
  var r = Math.min(1, size / Math.max(cut.w, cut.h)), tw = Math.max(1, Math.round(cut.w * r)), th = Math.max(1, Math.round(cut.h * r));
  var list = r < 1 ? dsCandidates(cut, tw, th) : [cut];
  return {
    drawing: { w: cut.w, h: cut.h }, colours: shaded.colours, shrunk: r < 1, w: tw, h: th,
    picks: list.slice(0, 4).map(function (t) {
      var out = new Uint8ClampedArray(size * size * 4), ox = Math.floor((size - t.w) / 2), oy = size - t.h;
      for (var y = 0; y < t.h; y++) out.set(t.px.subarray(y * t.w * 4, (y + 1) * t.w * 4), ((oy + y) * size + ox) * 4);
      return out;
    })
  };
}

