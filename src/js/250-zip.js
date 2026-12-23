// ---------- zips ----------
// Just enough of the format to take pictures out of one: the list at the end of the file,
// entries stored as they are or deflated. No library and no DecompressionStream, which
// the WebKit of the oldest macOS the app runs on does not have.
var ZIP_FILE = 512 * 1024 * 1024, ZIP_ONE = 64 * 1024 * 1024, MOST_PICTURES = 2000;
function inflate(src, size) {
  var out = new Uint8Array(size), at = 0, p = 0, hold = 0, have = 0;
  function bits(n) {
    while (have < n) { if (p >= src.length) throw new Error('cut short'); hold |= src[p++] << have; have += 8; }
    var v = hold & ((1 << n) - 1);
    hold >>>= n; have -= n;
    return v;
  }
  // a code book from the lengths of its codes: how many of each length, and the symbols in order
  function book(lens) {
    var count = new Uint16Array(16), from = new Uint16Array(16), sym = new Uint16Array(lens.length), i;
    for (i = 0; i < lens.length; i++) count[lens[i]]++;
    count[0] = 0;
    for (i = 1; i < 15; i++) from[i + 1] = from[i] + count[i];
    for (i = 0; i < lens.length; i++) if (lens[i]) sym[from[lens[i]]++] = i;
    return { count: count, sym: sym };
  }
  function read(b) {
    var code = 0, first = 0, index = 0;
    for (var len = 1; len < 16; len++) {
      code |= bits(1);
      var c = b.count[len];
      if (code - c < first) return b.sym[index + code - first];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('bad code');
  }
  var LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  var last, i, n;
  do {
    last = bits(1);
    var type = bits(2), lit, dist;
    if (type === 3) throw new Error('bad block');
    if (type === 0) {
      hold = 0; have = 0;
      n = src[p] | (src[p + 1] << 8); p += 4;
      if (p + n > src.length || at + n > size) throw new Error('cut short');
      out.set(src.subarray(p, p + n), at); at += n; p += n;
      continue;
    }
    if (type === 1) {
      var fl = new Uint8Array(288), fd = new Uint8Array(30);
      for (i = 0; i < 288; i++) fl[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
      for (i = 0; i < 30; i++) fd[i] = 5;
      lit = book(fl); dist = book(fd);
    } else {
      var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Uint8Array(19), lens = new Uint8Array(nl + nd);
      for (i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
      var cb = book(cl);
      for (i = 0; i < nl + nd;) {
        var s = read(cb), again = 0;
        if (s < 16) { lens[i++] = s; continue; }
        if (s === 16) { if (!i) throw new Error('bad code'); again = lens[i - 1]; n = 3 + bits(2); }
        else n = s === 17 ? 3 + bits(3) : 11 + bits(7);
        if (i + n > nl + nd) throw new Error('bad code');
        while (n--) lens[i++] = again;
      }
      lit = book(lens.subarray(0, nl)); dist = book(lens.subarray(nl));
    }
    for (;;) {
      var c = read(lit);
      if (c === 256) break;
      if (c < 256) { if (at >= size) throw new Error('too long'); out[at++] = c; continue; }
      c -= 257;
      if (c > 28) throw new Error('bad code');
      n = LB[c] + bits(LX[c]);
      var d = read(dist);
      if (d > 29) throw new Error('bad code');
      d = DB[d] + bits(DX[d]);
      if (d > at || at + n > size) throw new Error('too long');
      while (n--) { out[at] = out[at - d]; at++; }
    }
  } while (!last);
  if (at !== size) throw new Error('cut short');
  return out;
}
function unzip(file) {
  if (file.size > ZIP_FILE) return Promise.reject(new Error('is too big a zip'));
  return new Response(file).arrayBuffer().then(function (ab) {
    var b = new Uint8Array(ab), v = new DataView(ab), e = b.length - 22, out = [], total = 0;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('is not a zip this can read');
    var left = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true);
    if (left === 0xffff || p === 0xffffffff) throw new Error('is too big a zip');
    var root = baseName(file.name), text = new TextDecoder('utf-8');
    for (; left > 0; left--) {
      if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('is a damaged zip');
      var flags = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true);
      var packed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
      var nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
      var name = text.decode(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      // the pictures only, and not the shadow copies a Mac zip carries in __MACOSX
      if (!/\.png$/i.test(name) || /(^|\/)(\.|__MACOSX\/)/.test(name)) continue;
      var cut = name.lastIndexOf('/'), base = name.slice(cut + 1), px = null;
      try {
        total += size;
        if (flags & 1) throw new Error('locked with a password');
        if (size > ZIP_ONE || total > ZIP_FILE || out.length >= MOST_PICTURES) throw new Error('past what this opens at once');
        var at = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        if (at + packed > b.length) throw new Error('cut short');
        var raw = b.subarray(at, at + packed);
        if (how === 0) px = raw; else if (how === 8) px = inflate(raw, size); else throw new Error('packed a way this cannot read');
      } catch (err) { out.push({ failed: base + ' (' + err.message + ')' }); continue; }
      var f = new File([px], base, { type: 'image/png' });
      f.path = root + (cut > 0 ? '/' + name.slice(0, cut) : '');
      out.push(f);
    }
    return out;
  });
}

