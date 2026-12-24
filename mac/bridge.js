// Injected by the Mac app before the page loads. WebKit has no File System Access API,
// so this fills in the one corner of it the editor uses: showOpenFilePicker and the
// handles it returns. The page cannot tell the difference, and the same index.html
// keeps working unchanged in a plain browser, where this file is never loaded.
(function () {
  var port = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.eldermyr;
  if (!port || window.showOpenFilePicker) return;
  // the page can dress for the Mac: the title bar toolbar and the menu bar carry the
  // image operations here, so the page's own copies of them stay out of the way
  document.documentElement.classList.add('mac');

  function bytesFromB64(b64) {
    var bin = atob(b64), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function b64FromBuffers(bufs) {
    var total = 0, i, j;
    for (i = 0; i < bufs.length; i++) total += bufs[i].byteLength;
    var all = new Uint8Array(total), at = 0;
    for (i = 0; i < bufs.length; i++) { all.set(new Uint8Array(bufs[i]), at); at += bufs[i].byteLength; }
    var s = '';
    for (j = 0; j < all.length; j += 0x8000) s += String.fromCharCode.apply(null, all.subarray(j, j + 0x8000));
    return btoa(s);
  }
  function readBack(op) {
    return port.postMessage(op).then(function (r) { return bytesFromB64(r.bytes); });
  }
  function makeHandle(rec) {
    return {
      kind: 'file',
      id: rec.id,   // kept with the sprite, to ask for this same file after a reload
      name: rec.name,
      dir: rec.dir || '',   // where the file really lives, so the page can say so
      path: rec.path || '',   // and the folder it was picked as part of, if one was
      getFile: function () {
        // what came with the pick answers once; after that the file may have changed
        var first = rec.bytes;
        rec.bytes = null;
        return (first ? Promise.resolve(bytesFromB64(first)) : readBack({ op: 'read', id: rec.id })).then(function (b) {
          return new File([b], rec.name, { type: 'image/png' });
        });
      },
      queryPermission: function () { return Promise.resolve('granted'); },
      requestPermission: function () { return Promise.resolve('granted'); },
      createWritable: function () {
        var parts = [];
        return Promise.resolve({
          write: function (blob) { return blob.arrayBuffer().then(function (ab) { parts.push(ab); }); },
          close: function () {
            return port.postMessage({ op: 'write', id: rec.id, bytes: b64FromBuffers(parts) })
              .then(function () { });
          }
        });
      }
    };
  }
  function makeFolder(r) {
    return {
      kind: 'directory',
      id: r.id,
      name: r.name,
      dir: r.path,
      queryPermission: function () { return Promise.resolve('granted'); },
      requestPermission: function () { return Promise.resolve('granted'); },
      getFileHandle: function (fname) {
        return Promise.resolve({
          kind: 'file',
          name: fname,
          dir: r.path,
          getFile: function () {
            return readBack({ op: 'read', dir: r.id, name: fname }).then(function (b) { return new File([b], fname, { type: 'image/png' }); });
          },
          createWritable: function () {
            var parts = [];
            return Promise.resolve({
              write: function (blob) { return blob.arrayBuffer().then(function (ab) { parts.push(ab); }); },
              close: function () {
                return port.postMessage({ op: 'writeto', dir: r.id, name: fname, bytes: b64FromBuffers(parts) })
                  .then(function () { });
              }
            });
          }
        });
      }
    };
  }
  // dropped files: the app noted where they came from as they crossed the window edge;
  // the page asks here, by name, and gets a handle it can write back through. The File
  // itself already travelled with the drop, so the handle needs no bytes of its own.
  if (window.DataTransferItem && !DataTransferItem.prototype.getAsFileSystemHandle) {
    DataTransferItem.prototype.getAsFileSystemHandle = function () {
      var f = this.getAsFile ? this.getAsFile() : null;
      if (!f || !f.name) return Promise.resolve(null);
      // size and time as well as the name, so the app can tell two same-named files apart
      return port.postMessage({ op: 'claim', name: f.name, size: f.size, modified: f.lastModified }).then(function (r) {
        return r && r.id ? makeHandle({ id: r.id, name: f.name, dir: r.dir }) : null;
      }, function () { return null; });
    };
  }
  // a file inside a dropped folder, asked for by its way down from that folder
  window.myrlingClaimIn = function (path) {
    return port.postMessage({ op: 'claimin', path: path }).then(function (r) {
      return r && r.id ? makeHandle({ id: r.id, name: path.split('/').pop(), dir: r.dir }) : null;
    }, function () { return null; });
  };
  // the files and folders behind ids the page kept, as handles again: { id: handle }
  window.myrlingRelink = function (ids) {
    return port.postMessage({ op: 'relink', ids: ids }).then(function (r) {
      var out = {}, got = (r && r.links) || {};
      Object.keys(got).forEach(function (id) {
        var l = got[id];
        out[id] = l.folder ? makeFolder({ id: id, name: l.name, path: l.dir }) : makeHandle({ id: id, name: l.name, dir: l.dir });
      });
      return out;
    });
  };
  // the PixelLab key, in the Keychain. It goes in and can be taken out or used, but there is
  // no way to ask for it back: an empty key on a pixellab call means the one kept here
  window.myrlingKey = {
    has: function () { return port.postMessage({ op: 'keyhas' }).then(function (r) { return !!(r && r.there); }); },
    set: function (key) { return port.postMessage({ op: 'keyset', key: key }); },
    forget: function () { return port.postMessage({ op: 'keyforget' }); }
  };
  // the folder picker: a chosen directory comes back as a handle whose getFileHandle
  // hands out writable file handles inside it, which is all the page asks of it
  window.showDirectoryPicker = window.showDirectoryPicker || function () {
    return port.postMessage({ op: 'pickdir' }).then(function (r) {
      if (!r || r.cancelled || !r.id) {
        var e = new Error('The picker was closed');
        e.name = 'AbortError';
        throw e;
      }
      return makeFolder(r);
    });
  };
  window.showOpenFilePicker = function () {
    return port.postMessage({ op: 'pick' }).then(function (r) {
      if (r && r.empty && window.say) window.say('There are no PNGs in there', 'bad');
      if (!r || r.cancelled || !r.files || !r.files.length) {
        var e = new Error('The picker was closed');
        e.name = 'AbortError';
        throw e;
      }
      return r.files.map(makeHandle);
    });
  };
})();
