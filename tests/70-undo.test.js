test('undo on a big sheet goes back a whole session of strokes', async (t) => {
  for (const n of [1024, 2048]) {
    const s = makeSprite('p' + n, n, n, [t.noise(n, n, 40, 5)]); freshHistory(s); S.sprites.push(s); selectSprite(S.sprites.length - 1);
    const was = frameHash(s, s.frames[0]);
    for (let i = 0; i < 60; i++) { s.frames[0].set([1, 2, 3, 255], ((i * 31 % n) * n + i * 17 % n) * 4); t.ok(commit(s), 'a step'); }
    const now = frameHash(s, s.frames[0]);
    t.is(s.hi, 60, n + ' steps'); t.ok(histHeld(s) < 2 * 1024 * 1024, histHeld(s) + ' bytes');
    for (let i = 0; i < 60; i++) undo(); t.is(frameHash(s, s.frames[0]), was, 'all undone');
    for (let i = 0; i < 60; i++) redo(); t.is(frameHash(s, s.frames[0]), now, 'all redone');
  }
});
test('a packed frame unpacks to exactly what went in, whatever its size', async (t) => {
  for (const [w, h] of [[1, 1], [16, 16], [64, 64], [65, 63], [200, 129], [7, 300]]) {
    const f = t.noise(w, h, 9, w), p = pack(f, w, h, null);
    t.ok(samePixels(unpack(p), f) && samePacked(f, w, h, p), w + 'x' + h);
    t.ok(pack(f.slice(), w, h, p) === p, 'unchanged is the same object');
    const g = f.slice(); g[g.length - 1] ^= 1; const q = pack(g, w, h, p);
    t.ok(q !== p && !samePacked(g, w, h, p) && samePixels(unpack(q), g) && samePixels(unpack(p), f), 'one byte');
    t.is(q.tiles.filter((x, i) => x !== p.tiles[i]).length, 1, 'one square new');
    t.ok(!samePacked(f, h, w, p) || w === h, 'another shape of the same length');
  }
  t.is(pack(blank(300, 300), 300, 300, null).own, 0, 'a clear picture costs nothing');
});
test('undo keeps to its budget when every pixel changes', async (t) => {
  const s = makeSprite('big', 1024, 1024, [t.noise(1024, 1024, 40, 5)]); freshHistory(s); S.sprites.push(s); selectSprite(0);
  for (let i = 0; i < 40; i++) { const f = new Uint32Array(s.frames[0].buffer); for (let k = 0; k < f.length; k++) f[k] ^= 1 + i; commit(s); }
  t.ok(histHeld(s) <= HIST_BYTES && s.hi >= 20, s.hi + ' steps, ' + histHeld(s)); undo(); undo(); t.is(s.hi, s.hist.length - 3);
});
test('a stroke, a frame moved, a resize and a turn all undo to where they were', async (t) => {
  const s = t.add('a', [['rr..', 'rr..', '..gg', '..gg'], ['bbbb', 'b..b', 'b..b', 'bbbb']]), look = () => [s.w, s.h, s.frames.map((f) => t.rows(f, s.w))];
  const seen = [look()], acts = [() => t.stroke([[3, 0]]), () => moveFrame(0, 2), () => resizeCanvas(70, 5, 0, 0), () => EDITOR.image.rotate(), () => deleteFrame()];
  for (const a of acts) { await a(); seen.push(look()); }
  for (let i = acts.length - 1; i >= 0; i--) { undo(); t.is(look(), seen[i], 'undo to ' + i); }
  for (let i = 1; i < seen.length; i++) { redo(); t.is(look(), seen[i], 'redo to ' + i); }
});
