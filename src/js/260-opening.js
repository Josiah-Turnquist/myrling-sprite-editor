// ---------- dropped things: files, and folders walked to the bottom ----------
// every file gets `path`, the folder it was in counted from what was dropped
function wanted(name) { return name.charAt(0) !== '.' && /\.(png|zip)$/i.test(name); }
function walkHandle(dir, path, out) {
  var it = dir.values();
  function next() {
    return it.next().then(function (r) {
      if (r.done || out.length >= MOST_PICTURES) return out;
      var h = r.value;
      if (h.kind === 'directory') return (h.name.charAt(0) === '.' ? Promise.resolve() : walkHandle(h, path + '/' + h.name, out)).then(next);
      if (!wanted(h.name)) return next();
      return h.getFile().then(function (f) { f.handle = h; f.path = path; out.push(f); }, function () { /* gone since */ }).then(next);
    });
  }
  return next();
}
function walkEntry(dir, out) {
  var rd = dir.createReader(), path = dir.fullPath.replace(/^\//, '');
  function one(e) {
    if (e.name.charAt(0) === '.' || out.length >= MOST_PICTURES) return Promise.resolve();
    if (e.isDirectory) return walkEntry(e, out);
    if (!wanted(e.name)) return Promise.resolve();
    return new Promise(function (res, rej) { e.file(res, rej); }).then(function (f) {
      f.path = path; out.push(f);
      // the Mac app can hand over a writable handle for a file inside a dropped folder
      if (!window.myrlingClaimIn) return;
      return window.myrlingClaimIn(path + '/' + f.name).then(function (h) { if (h) f.handle = h; });
    }).catch(function () { /* one unreadable file does not lose the rest */ });
  }
  // a reader hands its folder over in batches, and an empty batch is the end
  function next() {
    return new Promise(function (res, rej) { rd.readEntries(res, rej); }).then(function (es) {
      if (!es.length) return out;
      return es.reduce(function (p, e) { return p.then(function () { return one(e); }); }, Promise.resolve()).then(next);
    });
  }
  return next();
}
// one dropped item to a list of files. Called while the drop event is alive
function takeItem(it) {
  if (it.kind !== 'file') return Promise.resolve([]);
  var entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null, dir = !!(entry && entry.isDirectory);
  var mac = document.documentElement.classList.contains('mac');
  var f = dir ? null : it.getAsFile();
  // the Mac app's stand-in for this hands out files, not folders to walk
  var hp = it.getAsFileSystemHandle && !(dir && mac)
    ? it.getAsFileSystemHandle().catch(function () { return null; }) : Promise.resolve(null);
  return hp.then(function (h) {
    if (h && h.kind === 'directory') return walkHandle(h, h.name, []);
    if (dir) return walkEntry(entry, []);
    if (f && h) f.handle = h;
    return f ? [f] : [];
  }).catch(function () { return []; });
}

// The packer reads the family off the folder a file sits in, art-live/<family>/. The Mac
// app says which folder that is, so there the folder decides, and a terrain sheet opened
// while a creature was on screen is not checked as a creature. A dropped folder or a zip
// can say so too; a loose file in a browser cannot, and the box in the top bar is the guess.
function familyOf(d) {
  var from = (d.handle && typeof d.handle.dir === 'string' && d.handle.dir) || d.dir || '';
  var m = /(?:^|\/)art(?:-live)?\/([^\/]+)\/?$/.exec(from);
  return m && cleanName(m[1]) === m[1] ? m[1] : '';
}
// zips opened up, then every picture read. One unreadable file must never lose the rest.
function readAll(files) {
  var skipped = 0;
  return Promise.all(Array.prototype.map.call(files, function (f) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) {
      return unzip(f).catch(function (err) {
        return [{ failed: f.name + ' ' + (/^is /.test(err.message) ? err.message : 'could not be opened') }];
      });
    }
    if (/\.png$/i.test(f.name) || /image/.test(f.type)) return [f];
    skipped++;
    return [];
  })).then(function (lists) {
    var list = [].concat.apply([], lists), over = Math.max(0, list.length - MOST_PICTURES);
    return Promise.all(list.slice(0, MOST_PICTURES).map(function (f) {
      if (f.failed) return f;
      return readPixels(f).then(function (d) {
        d.file = f.name; d.name = baseName(f.name); d.size = f.size; d.handle = f.handle || null; d.dir = f.path || '';
        return d;
      }).catch(function (err) {
        var m = err && String(err.message || '').match(/^too-big:(.+)$/);
        return { failed: f.name + (m ? ' (' + m[1] + '; this editor opens up to ' + MAX_SIDE + ')' : '') };
      });
    })).then(function (all) {
      var bad = all.filter(function (d) { return d.failed; }).map(function (d) { return d.failed; });
      if (over) bad.push(over + ' more: ' + MOST_PICTURES + ' pictures is the most at once');
      return { good: all.filter(function (d) { return !d.failed; }), bad: bad, skipped: skipped };
    });
  });
}
function someOf(list) { return list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : ''); }

// ---------- which pictures are frames of one thing ----------
// Three ways to read a pile of pictures, each a list of groups { key, items, seq, keep }:
//   folder   every folder is one animation, its pictures in name order
//   names    the numbers at the ends of the names say (walk-0, walk_01, walk (2), frame003)
//   each     nothing goes together
// `seq` is a numbered run, whose files keep their spots when frames are reordered; in the
// others each file belongs to its frame. `keep` sends frames out under their own names.
var PACK_NAME = /^[a-z0-9][a-z0-9_-]*-\d+\.png$/i;
var PLAIN_STEM = /^(frames?|images?|img|sprites?|pics?|pictures?|layers?|tiles?|untitled|)$/i;
function inOrder(a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); }
function wordKey(v) { return cleanName(String(v).trim().replace(/\s+/g, '_')); }
// the words every name starts with: archer_elven for archer_elven-up-0 and archer_elven-side-1
function sharedWords(items) {
  var first = items[0].name.split(/([-_ .]+)/), n = first.length;
  items.forEach(function (d) {
    var w = d.name.split(/([-_ .]+)/), i = 0;
    while (i < n && w[i] === first[i]) i++;
    n = i;
  });
  var s = first.slice(0, n).join('').replace(/[-_ .]+$/, '');
  return /[a-z]/i.test(s) ? s : '';
}
function importPlans(good) {
  var dirs = new Map();
  good.forEach(function (d) { if (!dirs.has(d.dir)) dirs.set(d.dir, []); dirs.get(d.dir).push(d); });
  // a folder goes by whatever of its path tells it from the others
  var root = null;
  dirs.forEach(function (_, dir) {
    var w = dir.split('/'), i = 0;
    if (!root) { root = w; return; }
    while (i < root.length && w[i] === root[i]) i++;
    root = root.slice(0, i);
  });
  function dirKey(dir) {
    var w = dir.split('/');
    return wordKey(w.slice(root.length).join('-')) || wordKey(w[w.length - 1]);
  }
  var plans = { folder: [], names: [], each: [] }, folderish = true, sorted = true;
  dirs.forEach(function (items, dir) {
    items.sort(inOrder);
    var runs = new Map(), byName = [];
    function run(id, stem, d, idx) {
      if (!runs.has(id)) runs.set(id, { stem: stem, items: [], strict: id.charAt(0) === 's' });
      runs.get(id).items.push({ d: d, idx: idx });
    }
    items.forEach(function (d) {
      // name-0 is the packer's own way and always means a frame. Any other number at the
      // end only does in company: a lone sword2.png is a sword2
      var m = /^(.*[^-])-(\d+)$/.exec(d.name);
      if (m) { run('s' + (cleanName(m[1]) || 'sprite'), m[1], d, parseInt(m[2], 10)); return; }
      m = /^(.*?)[-_ .]*\(?(\d+)\)?$/.exec(d.name);
      if (m) run('l' + m[1].toLowerCase() + '|' + d.w + 'x' + d.h, m[1], d, parseInt(m[2], 10));
      else run('n' + d.name, d.name, d, 0);
    });
    runs.forEach(function (r) {
      if (!r.strict && r.items.length < 2) r.stem = r.items[0].d.name;
      r.items.sort(function (a, b) { return a.idx - b.idx || inOrder(a.d, b.d); });
      var key = PLAIN_STEM.test(r.stem) && dir ? dirKey(dir) : wordKey(r.stem);
      var w = r.items[0].d.w, h = r.items[0].d.h, g = { key: key || 'sprite', dir: dir, items: [], seq: true, strict: r.strict, plain: PLAIN_STEM.test(r.stem) };
      byName.push(g);
      g.gaps = r.strict && r.items.some(function (e, i) { return e.idx !== i; });
      r.items.forEach(function (e) {
        if (e.d.w === w && e.d.h === h) g.items.push(e.d);
        else byName.push({ key: g.key + '-' + e.idx, dir: dir, items: [e.d], seq: true, odd: true });
      });
    });
    plans.names = plans.names.concat(byName);
    items.forEach(function (d) {
      plans.each.push({ key: wordKey(d.name) || 'sprite', dir: dir, items: [d], keep: PACK_NAME.test(d.file) });
    });
    // one animation, or one to a size: frames of one sprite are all as big as each other
    if (byName.length === 1) { plans.folder.push(byName[0]); return; }
    var sizes = new Map(), shared = sharedWords(items), base = (dir && dirKey(dir)) || wordKey(shared) || 'animation';
    items.forEach(function (d) { var z = d.w + 'x' + d.h; if (!sizes.has(z)) sizes.set(z, []); sizes.get(z).push(d); });
    var most = 0;
    sizes.forEach(function (l) { most = Math.max(most, l.length); });
    sizes.forEach(function (l, z) {
      var main = l.length === most && most > 0;
      if (main) most = -1;
      plans.folder.push({ key: main ? base : base + '-' + z, dir: dir, items: l, keep: l.every(function (d) { return PACK_NAME.test(d.file); }) });
    });
    // is this folder one thing? Its names say so when they all begin alike. In a set of
    // folders, names that say nothing else (no numbers) and one size will do
    if (!shared && !(dirs.size > 1 && sizes.size === 1 && items.length <= 64 && !byName.some(function (g) { return g.strict; }))) folderish = false;
  });
  // two groups of one name would save over each other, so the folder tells them apart
  ['folder', 'names', 'each'].forEach(function (k) {
    var seen = {}, count = {};
    plans[k].forEach(function (g) { count[g.key] = (count[g.key] || 0) + 1; });
    plans[k].forEach(function (g) {
      var fk = g.dir ? dirKey(g.dir) : '', key = count[g.key] > 1 && fk && fk !== g.key ? fk + '-' + g.key : g.key, n = 2, base = key;
      while (seen[key]) key = base + '-' + n++;
      if (key !== g.key) { g = plans[k][plans[k].indexOf(g)] = Object.assign({}, g, { key: key }); if (k !== 'folder') g.keep = false; }
      seen[key] = 1;
    });
  });
  plans.guess = folderish ? 'folder' : 'names';
  plans.loose = dirs.size === 1 && dirs.has('');
  return plans;
}
function samePlan(a, b) {
  return a.length === b.length && a.every(function (g, i) {
    return b.some(function (h) { return h.items.length === g.items.length && h.items.every(function (d) { return g.items.indexOf(d) >= 0; }); });
  });
}

// ---------- opening ----------
// `how` settles the question without asking: folder, names or each
function openFiles(files, how) {
  closeAddMenu();
  if (files.length > 40 || Array.prototype.some.call(files, function (f) { return /\.zip$/i.test(f.name); })) say('Reading…');
  readAll(files).then(function (got) {
    if (!got.good.length) { say(got.bad.length ? 'Could not read ' + someOf(got.bad) : 'No PNG files in that drop', 'bad'); return; }
    // pixel art drawn big is offered the clean up, when that is all there is. Among other
    // pictures it opens like the rest, and the status line says where the clean up is
    var big = how ? [] : enlargedOf(got.good);
    if (big.length && big.length === got.good.length) {
      showAi(big, got.bad.length ? ['Could not read ' + someOf(got.bad)] : [], function () { openRead(got, how); });
      return;
    }
    got.enlarged = big.length;
    openRead(got, how);
  }).catch(function (err) { say('Could not open those: ' + (err && err.message || 'something went wrong'), 'bad'); });
}
function enlargedOf(good) {
  var big = good.filter(function (d) { return Math.max(d.w, d.h) >= 128; });
  if (big.length > AI_MOST) return [];   // reading them all would hold the page up
  return big.map(function (d) { return { name: d.name, read: deslopRead(d), pick: 0 }; }).filter(function (it) { return looksEnlarged(it.read); });
}
function openRead(got, how) {
  var plans = importPlans(got.good), opts = [];
  ['folder', 'names', 'each'].forEach(function (k) {
    if (!opts.some(function (o) { return samePlan(plans[o], plans[k]); })) opts.push(k);
  });
  // numbered runs with company, in the packer's way or as plain frame_000s, have nothing
  // to ask, so long as no folder says different
  var clear = (plans.loose || samePlan(plans.folder, plans.names)) &&
    plans.names.every(function (g) { return g.items.length > 1 && (g.strict || g.plain); });
  if (how) openGroups(plans[how], got);
  else if (opts.length === 1 || clear) openGroups(plans.names, got);
  else askImport(plans, opts, got);
}
var IMPORT = null;   // what is waiting on the dialog
function importOpen() { return $('importModal').className === 'show'; }
function closeImport() { $('importModal').className = ''; IMPORT = null; $('imList').innerHTML = ''; }
function cancelImport() { closeImport(); say('Nothing was opened'); }
function askImport(plans, opts, got) {
  var n = got.good.length, s = spr(), box = $('imList');
  // plain pictures read the same by name and one by one: the plainer words win, but a lone
  // rat-0.png is still the rat
  if (samePlan(plans.names, plans.each)) {
    plans.each = plans.names;
    if (opts.indexOf('names') >= 0) opts[opts.indexOf('names')] = 'each';
  }
  var pick = opts.indexOf(plans.guess) >= 0 ? plans.guess : (opts.indexOf('names') >= 0 ? 'names' : 'each');
  if (s && got.good.some(function (d) { return d.w === s.w && d.h === s.h; })) opts = opts.concat('add');
  IMPORT = { plans: plans, got: got, s: s, pick: pick };
  $('imHead').textContent = 'How should these ' + n + ' images open?';
  box.innerHTML = '';
  // each choice by what you get from it, in numbers, rather than by how it is worked out
  var count = function (g) {
    var each = g[0].items.length, same = g.every(function (x) { return x.items.length === each; });
    return g.length + (g.length === 1 ? ' sprite' : ' sprites') +
      (same ? ' with ' + each + (each === 1 ? ' frame' : ' frames') + (g.length > 1 ? ' each' : '') : '');
  };
  var run = plans.names.reduce(function (a, g) { return g.items.length > a.items.length ? g : a; }, plans.names[0]);
  var fit = s ? got.good.filter(function (d) { return d.w === s.w && d.h === s.h; }).length : 0;
  IMPORT.fit = fit;
  var WORDS = {
    folder: [plans.loose ? 'One sprite' : 'One sprite per folder', count(plans.folder)],
    names: ['Group numbered files', count(plans.names) + (run.items.length > 1 ? '. Example: ' + run.items[0].name + ' to ' + run.items[run.items.length - 1].name + ' become one sprite' : '')],
    each: ['Separate sprites', count(plans.each)],
    add: ['Add to ' + (s ? s.key : ''), fit + ' more ' + (fit === 1 ? 'frame' : 'frames') + (fit < n ? '. Skips ' + (n - fit) + ' that ' + (n - fit === 1 ? 'is' : 'are') + ' a different size' : '')]
  };
  opts.forEach(function (k) {
    var l = document.createElement('label'), r = document.createElement('input'), t = document.createElement('span'), b = document.createElement('b');
    l.className = 'master';
    r.type = 'radio'; r.name = 'imHow'; r.value = k; r.checked = k === pick;
    r.onchange = function () { IMPORT.pick = k; drawImportGo(); };
    b.textContent = WORDS[k][0];
    var sub = document.createElement('span');
    sub.className = 'hint'; sub.style.display = 'block'; sub.textContent = WORDS[k][1];
    t.appendChild(b); t.appendChild(sub);
    l.appendChild(r); l.appendChild(t); box.appendChild(l);
  });
  drawImportGo();
  $('importModal').className = 'show';
  $('bImportGo').focus();
}
function drawImportGo() {
  var add = IMPORT.pick === 'add', n = add ? IMPORT.fit : IMPORT.plans[IMPORT.pick].length;
  $('bImportGo').textContent = (add ? 'Add ' : 'Open ') + n + (add ? ' frame' : ' sprite') + (n === 1 ? '' : 's');
}
$('bImportGo').onclick = function () {
  var im = IMPORT;
  if (!im) return;
  closeImport();
  if (im.pick === 'add') addPictures(im.s, im.got); else openGroups(im.plans[im.pick], im.got);
};
$('bImportClose').onclick = cancelImport;
$('importModal').onclick = function (e) { if (e.target === this) cancelImport(); };
$('importModal').onkeydown = function (e) { if (e.key === 'Enter' && e.target.type === 'radio') { e.preventDefault(); $('bImportGo').click(); } };
