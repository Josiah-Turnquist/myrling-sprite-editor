// What the tests stand on. Loaded into the page after it has started, before every step.
// A test is test('what must hold', async (t) => { ... }); give it several functions and
// the page is loaded again between them, each handed what the one before returned.
const T = (() => {
  const tests = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = (v) => { try { return JSON.stringify(v); } catch (e) { return String(v); } };
  const t = {
    sleep,
    ok(v, what) { if (!v) throw new Error(what || 'expected something, got ' + show(v)); },
    is(a, b, what) { if (show(a) !== show(b)) throw new Error((what ? what + ': ' : '') + 'expected ' + show(b) + ', got ' + show(a)); },
    async until(fn, what, ms = 5000) {
      const end = Date.now() + ms;
      for (;;) {
        const v = await fn();
        if (v) return v;
        if (Date.now() > end) throw new Error('waited ' + ms + ' ms for ' + (what || fn));
        await sleep(20);
      }
    },
    // a picture from rows of letters: . is clear, every other letter a colour of its own
    INK: { k: [20, 20, 30, 255], r: [200, 40, 40, 255], g: [60, 160, 70, 255], b: [50, 80, 200, 255], w: [240, 240, 240, 255], s: [200, 40, 40, 128] },
    px(rows) {
      const w = rows[0].length, out = new Uint8ClampedArray(w * rows.length * 4);
      rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') out.set(t.INK[c], (y * w + x) * 4); }));
      return out;
    },
    rows(f, w) {
      const name = (i) => {
        if (!f[i + 3]) return '.';
        const hit = Object.keys(t.INK).find((k) => t.INK[k].every((v, j) => v === f[i + j]));
        return hit || '?';
      };
      const out = [];
      for (let y = 0; y < f.length / 4 / w; y++) { let r = ''; for (let x = 0; x < w; x++) r += name((y * w + x) * 4); out.push(r); }
      return out;
    },
    // opens a sprite the way the page does itself, with an undo history of its own
    add(key, frames, family) {
      const s = makeSprite(key, frames[0][0].length, frames[0].length, frames.map(t.px), family || 'creatures');
      freshHistory(s);
      S.sprites.push(s);
      selectSprite(S.sprites.length - 1);
      return s;
    },
    noise(w, h, colours, seed) {
      const f = new Uint8ClampedArray(w * h * 4);
      let r = seed || 1;
      for (let i = 0; i < w * h; i++) {
        r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
        const k = (r >> 12) % colours;
        f.set([(k * 37) & 255, (k * 11) & 255, k >> 3, 255], i * 4);
      }
      return f;
    },
    // draws with the pointer, in sprite pixels, through the real event path
    async stroke(points, opts = {}) {
      const at = ([x, y]) => {
        const r = $('canvasSizer').getBoundingClientRect();
        return { clientX: r.left + (x + 0.5) * S.zoom, clientY: r.top + (y + 0.5) * S.zoom };
      };
      const send = (type, p, buttons) => $('canvasWrap').dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse',
        button: type === 'pointermove' ? -1 : (opts.button || 0), buttons, ...at(p), ...opts.keys }));
      const held = opts.button === 2 ? 2 : 1;
      send('pointerdown', points[0], held);
      for (const p of points.slice(1)) send('pointermove', p, held);
      send('pointerup', points[points.length - 1], 0);
      await sleep(30);
    },
    key(key, mods = {}) {
      (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods }));
    },
    said() { return $('status').textContent; },
    // a folder on disk, as the pickers hand one over
    folder(name) {
      const files = {};
      return {
        kind: 'directory', name, dir: name, files,
        queryPermission: async () => 'granted', requestPermission: async () => 'granted',
        async getFileHandle(fname) {
          return {
            kind: 'file', name: fname, dir: name,
            queryPermission: async () => 'granted', requestPermission: async () => 'granted',
            async getFile() { if (!files[fname]) throw new Error('no such file'); return new File([files[fname]], fname, { type: 'image/png' }); },
            async createWritable() { let b = null; return { write: async (x) => { b = x; }, close: async () => { files[fname] = b; } }; },
          };
        },
      };
    },
    async decode(blob) {
      const d = await readPixels(new File([blob], 'x.png', { type: 'image/png' }));
      return d;
    },
  };
  return {
    t,
    test(name, ...steps) { tests.push({ name, steps }); },
    list: () => tests.map((x) => ({ name: x.name, steps: x.steps.length })),
    async run(i, step, carry) {
      const out = await tests[i].steps[step](t, JSON.parse(carry));
      if (window.__errors.length) throw new Error('the page threw: ' + window.__errors.join('; '));
      return JSON.stringify(out === undefined ? null : out);
    },
  };
})();
const test = T.test;
