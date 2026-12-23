// ---------- loading files ----------
function baseName(n) { return n.replace(/\.[^.]+$/, ''); }
function decode(file) {
  if (window.createImageBitmap) {
    return createImageBitmap(file).catch(function () { return viaImg(file); });
  }
  return viaImg(file);
}
function viaImg(file) {
  return new Promise(function (res, rej) {
    var u = URL.createObjectURL(file), im = new Image();
    im.onload = function () { URL.revokeObjectURL(u); res(im); };
    im.onerror = function () { URL.revokeObjectURL(u); rej(new Error(file.name)); };
    im.src = u;
  });
}
// A PNG says how big it is in its first 24 bytes, so one past MAX_SIDE is refused
// before anything decodes it: decoding a 20 000 px picture only to refuse it is the
// very thing that eats the RAM. Anything that is not a PNG inside goes to the decoder.
function readPixels(file) {
  var head = file.slice && window.Blob && Blob.prototype.arrayBuffer
    ? file.slice(0, 24).arrayBuffer() : Promise.resolve(null);
  return head.then(function (ab) {
    var b = ab && ab.byteLength >= 24 ? new DataView(ab) : null;
    if (b && b.getUint32(0) === 0x89504e47 && b.getUint32(12) === 0x49484452) {
      var hw = b.getUint32(16), hh = b.getUint32(20);
      if (hw > MAX_SIDE || hh > MAX_SIDE) throw new Error('too-big:' + hw + 'x' + hh);
    }
    return decode(file);
  }).then(function (img) {
    try {
      if (img.width > MAX_SIDE || img.height > MAX_SIDE) throw new Error('too-big:' + img.width + 'x' + img.height);
      return toPixels(img);
    } finally {
      if (img.close) img.close();   // a decoded bitmap holds its pixels until closed
    }
  });
}
function toPixels(img) {
  var w = img.width, h = img.height;
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  var cc = c.getContext('2d', { willReadFrequently: true });
  cc.imageSmoothingEnabled = false;
  cc.drawImage(img, 0, 0);
  try {
    return { w: w, h: h, px: new Uint8ClampedArray(cc.getImageData(0, 0, w, h).data) };
  } catch (err) {
    throw new Error('This browser will not let the page read that image. Open the file with the Open PNGs button.');
  }
}

