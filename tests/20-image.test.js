const ART = ['.kk.', 'krrk', 'kggk', '.kk.'];
const now = (t) => t.rows(spr().frames[spr().cur], spr().w);

test('scaling up and back down returns the same picture', async (t) => {
  for (const by of [2, 3, 4]) {
    const s = t.add('a' + by, [ART]);
    scaleSprite(4 * by, 4 * by); t.is([s.w, s.h], [4 * by, 4 * by]);
    scaleSprite(4, 4); t.is(now(t), ART, by + ' times');
  }
});
test('shrinking invents no colours and undo is exact', async (t) => {
  const s = makeSprite('n', 32, 32, [t.noise(32, 32, 9, 5)], 'creatures'); freshHistory(s); S.sprites.push(s); selectSprite(0);
  const had = new Set(colourList(s, 'all').map((c) => c.hex || c.key || JSON.stringify(c))), was = s.frames[0].slice();
  scaleSprite(20, 20);
  const seen = new Set(); const f = s.frames[0], orig = new Set();
  for (let i = 0; i < was.length; i += 4) orig.add(was.slice(i, i + 4).join());
  for (let i = 0; i < f.length; i += 4) if (f[i + 3]) seen.add(f.slice(i, i + 4).join());
  t.ok([...seen].every((c) => orig.has(c)), 'every colour was there before');
  EDITOR.undo(); t.is([s.w, s.h], [32, 32]); t.ok(samePixels(s.frames[0], was));
});
test('edges, size, trim, crop, flip and rotate', async (t) => {
  const s = t.add('a', [ART, ART]);
  resizeByEdges(1, 0, 2, 0); t.is([s.w, s.h], [6, 5]); t.is(now(t)[1], '...kk.');
  trimSprite(); t.is(now(t), ART); t.is([s.w, s.h, s.frames.length], [4, 4, 2]);
  flipVertical(); t.is(now(t), ['.kk.', 'kggk', 'krrk', '.kk.']);
  t.add('b', [['r.', 'g.']]); rotateSprite(); t.is(now(t), ['gr', '..']);
  flipFrame(); t.is(now(t), ['rg', '..']);
  S.sel = { x: 0, y: 0, w: 1, h: 1 }; cropToSelection(); t.is(now(t), ['r']);
});
test('swap a colour: preview, cancel, apply, one undo', async (t) => {
  const s = t.add('a', [ART, ART]);
  openColModal();
  t.is(now(t), ART, 'opening changes nothing');
  CO.from = t.INK.r.slice(0, 3); $('coTo').value = rgb2hex(t.INK.b.slice(0, 3)); drawColModal();
  t.is(now(t)[1], 'kbbk', 'preview'); closeColModal(); t.is(now(t), ART, 'cancel');
  openColModal(); CO.from = t.INK.r.slice(0, 3); $('coTo').value = rgb2hex(t.INK.b.slice(0, 3)); drawColModal(); applyColours();
  t.is(t.rows(s.frames[1], 4)[1], 'kbbk', 'every frame');
  EDITOR.undo(); t.is(now(t), ART); t.is(t.rows(s.frames[1], 4), ART);
});
test('undo from the menu bar closes the colours dialog first', async (t) => {
  t.add('a', [ART]); openColModal(); CO.from = t.INK.r.slice(0, 3); $('coTo').value = '#0000ff'; drawColModal();
  EDITOR.undo(); t.is(now(t), ART); t.ok(!dialogOpen('colModal'), 'shut');
});
test('a sheet splits into its cells and halves with its grid', async (t) => {
  const s = t.add('sheet', [['rrgg', 'rrgg', 'bbkk', 'bbkk']]); setSheet(s, 2, 2, 0, 0, 0);
  splitSheet(s, 'cells');
  const rest = S.sprites.filter((x) => x !== s); t.ok(rest.length >= 2, 'split into sprites, got ' + rest.length);
  t.ok(rest.every((x) => x.w === 2 && x.h === 2));
});
test('copy and paste a box between sprites', async (t) => {
  t.add('a', [ART]); S.sel = { x: 1, y: 1, w: 2, h: 2 }; copySel();
  t.add('b', [['....', '....', '....', '....']]); pasteClip(); dropSelection();
  t.is(now(t).join('').replace(/\./g, '').split('').sort().join(''), 'ggrr');
});
