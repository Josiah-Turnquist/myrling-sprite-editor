const png = async (s, i = 0) => new Promise((r) => rawCanvas(s, i).toBlob(r));
const file = async (t, name, rows) => new File([await png(makeSprite('x', rows[0].length, rows.length, [t.px(rows)]))], name, { type: 'image/png' });
const R = Array(16).fill('rrrrrrrrrrrrrrrr'), G = Array(16).fill('gggggggggggggggg');

test('numbered files open as frames of one sprite, in order', async (t) => {
  openFiles([await file(t, 'rat-1.png', G), await file(t, 'rat-0.png', R), await file(t, 'cow-0.png', G)], 'names');
  await t.until(() => S.sprites.length === 2, 'two sprites');
  const rat = S.sprites.find((s) => s.key === 'rat');
  t.is(rat.frames.length, 2); t.is(t.rows(rat.frames[0], 16)[0], R[0]); t.is(t.rows(rat.frames[1], 16)[0], G[0]);
  t.is(S.sprites.map(saveState), ['same', 'same'], 'opened is not unsaved');
});
test('zips are read, stored and deflated', async (t) => {
  // two entries, one stored and one deflated by the system's own compressor
  const raw = new Uint8Array(await (await png(makeSprite('x', 16, 16, [t.px(R)]))).arrayBuffer());
  const table = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = -1; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const small = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const parts = [], dir = []; let at = 0;
  for (const [name, method, data] of [['a-0.png', 0, raw], ['b-0.png', 8, small]]) {
    const n = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, method, true); h.setUint32(14, crc(raw), true); h.setUint32(18, data.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(6, 20, true); c.setUint16(10, method, true); c.setUint32(16, crc(raw), true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    parts.push(h.buffer, n, data); dir.push(c.buffer, n); at += 30 + n.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, 2, true); e.setUint16(10, 2, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  openFiles([new File([...parts, ...dir, e.buffer], 'art.zip')], 'names');
  await t.until(() => S.sprites.length === 2, 'both pictures out of the zip: ' + t.said());
  t.is(S.sprites.map((s) => t.rows(s.frames[0], 16)[3]), [R[0], R[0]]);
});
test('Save writes every frame, says so once, and marks it saved', async (t) => {
  FS_OK = true;
  const s = t.add('rat', [R, G]), dir = t.folder('creatures');
  s.dest = { handle: dir, label: 'creatures' };
  t.is(saveState(s), 'no');
  saveOver(true); await t.until(() => saveState(s) !== 'no', 'saved: ' + t.said());
  t.is(Object.keys(dir.files).sort(), ['rat-0.png', 'rat-1.png']);
  t.is(t.rows((await t.decode(dir.files['rat-1.png'])).px, 16)[0], G[0]);
  t.ok(/^Saved rat \(2 files\)\. Run npm run pack-art/.test(t.said()), t.said());
});
test('Save all saves what it can and names what it left', async (t) => {
  FS_OK = true; const dir = t.folder('creatures');
  const rows = [...Array(15).fill('.rrrrrrrrrrrrrr.'), 'rrrrrrrrrrrrrrrr'];
  const a = t.add('good', [rows, rows]), b = t.add('homeless', [rows, rows]), c = t.add('soft', [R.map((r) => r.replace(/r/g, 's'))]);
  a.dest = c.dest = { handle: dir, label: 'creatures' };
  saveAll(); await t.until(() => /^Saved 1/.test(t.said()), 'the message: ' + t.said());
  t.is(Object.keys(dir.files).sort(), ['good-0.png', 'good-1.png']);
  t.ok(/homeless has no folder/.test(t.said()) && /refuse soft/.test(t.said()), t.said());
  t.is([a, b, c].map(saveState), ['yes', 'no', 'no']);
});
