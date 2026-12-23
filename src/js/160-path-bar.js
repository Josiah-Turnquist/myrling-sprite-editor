// ---------- the path bar: where the file goes and what to run next ----------
var PB_REAL = null;   // the folder the current sprite's files really live in, when known
// What each frame is written as. Normally name-0.png, name-1.png, which is what the packer
// reads. A sprite still under the name it opened with can have files of its own:
//   keepNames   its frames came from files already named for the packer but not alike
//               (hero-up-0.png, hero-side-walk-2.png), so they go out as they came in
//   inPlace     Save over, which writes into the very files that were opened, whatever
//               they are called: each frame's own file, or for a numbered run (s.places)
//               the file in that spot, so frames put in a new order land in that order
// Renaming the sprite lets go of all of it.
function frameNames(s, key, inPlace) {
  var k = cleanName(key) || 'sprite', own = !!s.fileKey && k === s.fileKey, used = {};
  var names = s.frames.map(function (f, i) {
    var n = own && ((f.file && (s.keepNames || inPlace)) ? f.file : (inPlace && s.places && s.places[i])) || '';
    if (n) used[n.toLowerCase()] = 1;
    return n;
  });
  // a frame added since takes the next free number, never a file another frame writes
  return names.map(function (n, i) {
    if (n) return n;
    while (used[k + '-' + i + '.png']) i++;
    used[k + '-' + i + '.png'] = 1;
    return k + '-' + i + '.png';
  });
}
function exportNames(s) { return frameNames(s, s.key, false); }
function placeNames(s) { return frameNames(s, s.key, true); }
function drawPathBar() {
  var s = spr();
  // read the boxes, not the sprite, so the line follows what is being typed right now
  var fam = cleanName($('family').value) || (s && s.family) || 'creatures';
  var key = cleanName($('key').value) || (s && s.key) || '';
  var names = s && key ? frameNames(s, key, !s.dest && canSaveOver(s)) : [];
  // a chosen folder wins; then the files' real folder when known (the Mac app knows,
  // a browser hands out handles with no place attached); then the art-live guess
  var here = null;
  if (s && s.dest) here = s.dest.label;
  if (s && !here) for (var hi = 0; hi < names.length && !here; hi++) {
    var hh = handleFor(s, names[hi]);
    if (hh && hh.dir) here = hh.dir;
  }
  PB_REAL = here;
  var folder = here ? here.replace(/\/$/, '') + '/' : 'art-live/' + fam + '/';
  // a guess at the folder is no use where Save can ask for the real one
  $('pbPath').textContent = !here && asksWhere(s) ? '\u2192 no folder yet, Save will ask'
    : '\u2192 ' + folder + (names.length ? names.join(', ') : '');
  var tip = here
    ? 'Saving writes here. Click to pick a different folder.'
    : (UI.placeLabel
      ? 'Last time this was ' + UI.placeLabel + ', but this sprite is not linked to a folder now. Click to open it again.'
      : 'Where saving will write. Click to pick a folder.');
  var w = '';
  if (s) {
    var typed = String($('key').value || '');
    if (typed && cleanName(typed) !== typed.trim()) w += 'Saved as ' + (cleanName(typed) || 'sprite') + ', the packer only takes lowercase letters, digits, - and _. ';
    var famTyped = String($('family').value || '');
    if (famTyped && cleanName(famTyped) !== famTyped.trim()) w += 'Folder saved as ' + (cleanName(famTyped) || 'creatures') + ', same rule. ';
  }
  $('pbPath').title = w + tip;
}
function copyText(t, what) {
  var done = function () { say('Copied ' + what, 'good'); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(done, function () { fallbackCopy(t, done); });
  } else fallbackCopy(t, done);
}
function fallbackCopy(t, done) {
  var a = document.createElement('textarea');
  a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
  document.body.appendChild(a); a.select();
  try { document.execCommand('copy'); done(); }
  catch (e) { say('This browser would not copy it. Select the text instead.', 'bad'); }
  a.remove();
}

