const BLANK8 = Array(8).fill('........');
const see = (t, s = spr()) => t.rows(s.frames[s.cur], s.w);
const ink = (t, c) => { S.color = t.INK[c].slice(0, 3); };

test('pencil draws, and one stroke is one undo', async (t) => {
  t.add('a', [BLANK8]); ink(t, 'r');
  await t.stroke([[1, 1], [3, 1]]);
  t.is(see(t)[1], '.rrr....');
  EDITOR.undo(); t.is(see(t), BLANK8);
  EDITOR.redo(); t.is(see(t)[1], '.rrr....');
});
test('eraser and right drag both rub out', async (t) => {
  t.add('a', [Array(8).fill('rrrrrrrr')]);
  setTool('eraser'); await t.stroke([[0, 0], [2, 0]]);
  setTool('pencil'); await t.stroke([[0, 1], [2, 1]], { button: 2 });
  t.is(see(t).slice(0, 2), ['...rrrrr', '...rrrrr']);
});
test('fill stops at another colour', async (t) => {
  t.add('a', [['...k....', '...k....', '...k....', '...k....', '...k....', '...k....', '...k....', '...k....']]); ink(t, 'g');
  setTool('fill'); await t.stroke([[0, 0]]);
  t.is(see(t)[5], 'gggk....');
});
test('mirror draws on the other side, in one undo, and an odd width keeps its middle', async (t) => {
  t.add('a', [Array(7).fill('.......')]); ink(t, 'b');
  setMirror('x'); await t.stroke([[0, 0], [3, 0]]);
  t.is(see(t)[0], 'bbbbbbb');
  setMirror('xy'); await t.stroke([[1, 1]]);
  t.is([see(t)[1], see(t)[5]], ['.b...b.', '.b...b.']);
  EDITOR.undo(); EDITOR.undo(); t.is(see(t), Array(7).fill('.......'));
});
test('mirror stays inside a sheet cell', async (t) => {
  const s = t.add('a', [BLANK8]); setSheet(s, 4, 4, 0, 0, 0); ink(t, 'r');
  setMirror('x'); await t.stroke([[0, 0]]);
  t.is(see(t)[0], 'r..r....');
});
test('drawing on one frame leaves the others and the history alone', async (t) => {
  const s = t.add('a', [BLANK8, BLANK8]); ink(t, 'r');
  const first = s.hist[0].frames[0];
  await t.stroke([[4, 4]]);
  t.is(t.rows(s.frames[1], 8), BLANK8); t.is(t.rows(first, 8), BLANK8);
});
