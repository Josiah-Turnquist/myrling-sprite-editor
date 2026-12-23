// ---------- PixelLab: generated sprites, with every generation kept ----------
// One dialog: describe a creature, get a handful of candidates, click one to open it
// as a sprite where the checks panel judges it like anything drawn by hand. Every
// image that ever comes back is kept in the history below, and the whole history can
// be written into a real folder as PNG files.
var PL_URL = 'https://api.pixellab.ai/v1';
var PL_KEY_KEY = 'myrling-pixellab-key';
var PL_HIST_KEY = 'myrling-pixellab-history-v1';
var plHist = (function () {
  // only records with a picture are worth anything; one without must not break the dialog
  try {
    var kept = JSON.parse(window.localStorage.getItem(PL_HIST_KEY) || '[]');
    return (Array.isArray(kept) ? kept : []).filter(function (r) { return r && isImageData(r.png); })
      .map(function (r) { r.prompt = String(r.prompt || ''); return r; });
  } catch (e) { return []; }
})();
var plHistWhy = '';
// Only the newest images are kept for next time: at most PL_KEEP_N and about PL_KEEP_CHARS
// of text between them, and fewer when the browser has not the room. The older ones last
// until the tab closes, and Save history writes every one of them to a folder.
var PL_KEEP_N = 60, PL_KEEP_CHARS = 1500000;
var plKeepN = PL_KEEP_N;              // at most this many; plSaveHist keeps fewer when the room is not there
var plHistKept = plHist.length;       // how many of the newest are in the browser now
function plSaveHist() {
  var keep = [], chars = 0;
  for (var i = 0; i < plHist.length && keep.length < plKeepN; i++) {
    chars += plHist[i].png.length + plHist[i].prompt.length + 80;
    if (chars > PL_KEEP_CHARS && keep.length) break;
    keep.push(plHist[i]);
  }
  // out of room: the oldest go first, a quarter at a time, until what is left fits
  for (;;) {
    try {
      if (keep.length) window.localStorage.setItem(PL_HIST_KEY, JSON.stringify(keep));
      else window.localStorage.removeItem(PL_HIST_KEY);
      break;
    } catch (e) {
      if (!keep.length) break;
      keep.length -= Math.max(1, Math.ceil(keep.length / 4));
    }
  }
  plHistKept = keep.length;
  plHistWhy = plHistKept < plHist.length
    ? plHist.length + ' made \u00b7 the newest ' + plHistKept + ' are kept for next time'
    : '';
  drawPlHist();
}
// the Mac app carries the call natively (no cross-origin wall in WebKit); a browser
// asks PixelLab directly. An empty key means the one in the Keychain, which only the app
// can read: once it is in there the page never sees it again.
function plCall(path, body, key) {
  var wk = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.eldermyr;
  if (wk) {
    return wk.postMessage({ op: 'pixellab', path: path, key: key, body: JSON.stringify(body) })
      .then(function (r) { return JSON.parse(r.json); });
  }
  return fetch(PL_URL + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
    body: JSON.stringify(body)
  }).then(function (res) {
    return res.text().then(function (tx) {
      var j = null; try { j = JSON.parse(tx); } catch (e) { /* not json */ }
      if (!res.ok) {
        var why = j && (typeof j.detail === 'string' ? j.detail : (j.detail && j.detail[0] && j.detail[0].msg)) || ('PixelLab said ' + res.status);
        throw new Error(why);
      }
      return j;
    });
  });
}
function plThumb(rec) {
  var img = new Image();
  img.className = 'plThumb';
  img.src = rec.png;
  img.title = rec.prompt + ' — ' + rec.w + 'x' + rec.h + ', ' + when(rec.at) + '. Click to open as a sprite.';
  img.onclick = function () { plOpen(rec); };
  asButton(img, 'Open as a sprite: ' + rec.prompt);
  return img;
}
function plOpen(rec) {
  var im = new Image();
  im.onload = function () {
    var d = toPixels(im);
    var slug = freeKey(rec.prompt.split(/\s+/).slice(0, 2).join(''), 'generated');
    var sp = makeSprite(slug, d.w, d.h, [d.px], cleanName($('family').value));
    defaultDest(sp);
    S.sprites.push(sp);
    selectSprite(S.sprites.length - 1);
    closeGen();
    checkAlpha(); scheduleSave();
    say('Opened as a sprite. The checks say what the packer would think of it.', 'good');
  };
  im.onerror = function () { say('Could not read that image back', 'bad'); };
  im.src = rec.png;
}
function drawPlHist() {
  var box = $('plHist');
  box.innerHTML = '';
  plHist.forEach(function (rec) { box.appendChild(plThumb(rec)); });
  $('plHistNote').textContent = plHistWhy ||
    (plHist.length ? plHist.length + ' kept \u00b7 click one to open it' : '');
}
function plGenerate() {
  var key = $('plKey').value.trim();
  if (!key && !plInKeychain) { say('Paste your PixelLab API key first.', 'bad'); return; }
  if (key && $('plRemember').checked) plKeepKey(key);
  var prompt = $('plPrompt').value.trim();
  if (!prompt) { say('Say what to draw first', 'bad'); return; }
  var n = parseInt($('plCount').value, 10) || 1;
  var size = parseInt($('plSize').value, 10) || 32;
  $('plOut').innerHTML = '';
  $('bGenGo').disabled = true; $('bGenGo').textContent = 'Generating\u2026';
  var spent = 0, failed = [];
  var jobs = [];
  for (var i = 0; i < n; i++) {
    jobs.push(plCall('/generate-image-pixflux', {
      description: prompt,
      image_size: { width: size, height: size },
      no_background: !!$('plClear').checked
    }, key).then(function (r) {
      var uri = r && r.image && r.image.base64 ? String(r.image.base64) : null;
      if (!uri) throw new Error('no image came back');
      if (uri.indexOf('data:') !== 0) uri = 'data:image/png;base64,' + uri;
      if (!isImageData(uri)) throw new Error('what came back was not an image');
      if (r.usage && +r.usage.usd) spent += +r.usage.usd;   // a string here would glue, not add
      var rec = { at: Date.now(), prompt: prompt, w: size, h: size, png: uri };
      plHist.unshift(rec);
      $('plOut').appendChild(plThumb(rec));
      return rec;
    }).catch(function (e) { failed.push(String(e && e.message || e)); return null; }));   // a junk answer lands here too
  }
  Promise.all(jobs).then(function (made) {
    $('bGenGo').disabled = false; $('bGenGo').textContent = 'Generate';
    plSaveHist();
    var ok = made.filter(Boolean).length;
    var msg = ok ? 'Made ' + ok + (ok > 1 ? ' images' : ' image') + (spent ? ' for about $' + spent.toFixed(2) : '') + '. Click one to open it as a sprite.' : '';
    if (failed.length) msg += (msg ? ' ' : '') + failed.length + ' failed: ' + failed[0];
    say(msg, failed.length ? 'bad' : 'good');
  }).catch(function (e) {
    // whatever went wrong, the button must not stay stuck on Generating
    $('bGenGo').disabled = false; $('bGenGo').textContent = 'Generate';
    plSaveHist();
    say('Something in that answer could not be read: ' + (e && e.message || e), 'bad');
  });
}
function plSaveAll() {
  if (!plHist.length) { say('Nothing generated yet', 'bad'); return; }
  if (!window.showDirectoryPicker) { say('This browser cannot pick a folder. Chrome, Edge or the Mac app can.', 'bad'); return; }
  callPicker(window.showDirectoryPicker, {}).then(function (dh) {
    return askWrite(dh).then(function (ok) {
      if (!ok) { say('The browser was not allowed to write there. Nothing was saved.', 'bad'); return; }
      rememberPlace(dh, dh, dh.dir || dh.name);
      var chain = Promise.resolve(), wrote = 0, used = {};
      plHist.forEach(function (rec) {
        chain = chain.then(function () {
          var name = 'pixellab-' + (Math.floor(+rec.at) || 0) + '-' +(cleanName(rec.prompt.split(/\s+/).slice(0, 3).join('-')) || 'image');
          // two of one batch can land in the same millisecond; neither may write over the other
          var n = 2, base = name;
          while (used[name]) name = base + '-' + n++;
          used[name] = 1; name += '.png';
          var bin = atob(rec.png.split(',')[1]);
          var arr = new Uint8Array(bin.length);
          for (var j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
          return dh.getFileHandle(name, { create: true }).then(function (h) {
            return h.createWritable().then(function (w) {
              return w.write(new Blob([arr], { type: 'image/png' })).then(function () { return w.close(); }, function (err) { letGo(w); throw err; });
            });
          }).then(function () { wrote++; });
        });
      });
      return chain.then(function () {
        say('Saved all ' + wrote + ' generation' + (wrote === 1 ? '' : 's') + ' into ' + (dh.dir || dh.name), 'good');
      }, function () {
        say('Stopped after ' + wrote + '. The folder may have moved.', 'bad');
      });
    });
  }).catch(function (e) { if (!e || e.name !== 'AbortError') say('The folder picker did not open. Nothing was saved.', 'bad'); });
}
function genOpen() { return $('gen').className === 'show'; }
function openGen() {
  if (!window.myrlingKey) $('plKey').value = plStoredKey() || $('plKey').value;
  drawKeyRow();
  drawPlHist();
  $('gen').className = 'show';
  $('plPrompt').focus();
}
function closeGen() { $('gen').className = ''; }
$('bGen').onclick = openGen;
$('bGenClose').onclick = closeGen;
$('gen').onclick = function (e) { if (e.target === this) closeGen(); };
$('bGenGo').onclick = plGenerate;
// ---------- the key ----------
// In the Mac app it goes in the Keychain (window.myrlingKey, from mac/bridge.js). A
// browser has nowhere safe: what a page stores is plain text, and every other page on the
// same address can read it. So there it lasts until the tab closes unless you ask.
var plInKeychain = false;
function plStoredKey() { try { return window.localStorage.getItem(PL_KEY_KEY) || ''; } catch (e) { return ''; } }
function plDropStored() { try { window.localStorage.removeItem(PL_KEY_KEY); } catch (e) { /* nothing was kept */ } }
async function plKeepKey(key) {
  if (!window.myrlingKey) {
    try { window.localStorage.setItem(PL_KEY_KEY, key); } catch (e) { /* then it lasts the tab */ }
    return;
  }
  try {
    await window.myrlingKey.set(key);
    plInKeychain = true; plDropStored();
    if ($('plKey').value.trim() === key) $('plKey').value = '';
  } catch (e) { say('The Keychain would not take the key, so it lasts until you quit. ' + (e && e.message || e), 'bad'); }
  drawKeyRow();
}
async function plForgetKey() {
  const had = plInKeychain || plStoredKey();
  plDropStored();
  if (window.myrlingKey) {
    try { await window.myrlingKey.forget(); plInKeychain = false; }
    catch (e) { say('The key could not be taken out of the Keychain. ' + (e && e.message || e), 'bad'); return; }
  }
  drawKeyRow();
  if (had) say('The PixelLab key is no longer remembered', 'good');
}
function drawKeyRow() {
  const safe = !!window.myrlingKey;
  $('plRemember').checked = typeof UI.keepKey === 'boolean' ? UI.keepKey : safe || !!plStoredKey();
  $('plRememberL').title = safe ? 'Keep the key in your Mac\u2019s Keychain'
    : 'Keep the key in this browser as plain text. Other pages on this address could read it. Off, it lasts until you close the tab';
  $('plKey').placeholder = plInKeychain ? 'Key in your Keychain. Paste another to replace it' : 'PixelLab API key';
}
$('plKey').onchange = function () {
  const key = this.value.trim();
  if (key && $('plRemember').checked) plKeepKey(key);
  else if (!key && !window.myrlingKey && plStoredKey()) plForgetKey();
};
$('plRemember').onchange = function () {
  UI.keepKey = this.checked; saveUI();
  const key = $('plKey').value.trim();
  if (!this.checked) plForgetKey();
  else if (key) plKeepKey(key);
};
// a key an earlier version left in plain text moves into the Keychain as the app starts
async function plMoveKey() {
  if (!window.myrlingKey) return;
  try { plInKeychain = await window.myrlingKey.has(); } catch (e) { return; }
  const old = plStoredKey();
  if (old) await plKeepKey(old);
  drawKeyRow();
}
plMoveKey();
$('bPlSaveAll').onclick = plSaveAll;
