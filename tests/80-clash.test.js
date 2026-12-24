const A = ['rr', 'rr'], B = ['gg', 'gg'], C = ['bb', 'bb'];
// a sprite saved into a folder, and a way for somebody else to write there
async function saved(t, frames) {
  FS_OK = true; UI.rules = false;
  const s = t.add('rat', frames), dir = t.folder('creatures'); s.dest = { handle: dir, label: 'creatures' };
  t.ok((await writeSprite(s)).ok, 'the first save');
  const put = async (name, rows) => { const x = makeSprite('x', rows[0].length, rows.length, [t.px(rows)]); dir.files[name] = await framePNG(x, 0); };
  const holds = async (name) => { const d = await t.decode(dir.files[name]); return t.rows(d.px, d.w); };
  return { s, dir, put, holds };
}
const draw = async (t) => { S.tool = 'pencil'; S.color = t.INK.k.slice(0, 3); await t.stroke([[0, 0]]); };
const MINE = ['kr', 'rr'];

test('Save does not write over a file something else changed', async (t) => {
  const { dir, put, holds } = await saved(t, [A]); await put('rat-0.png', B); await draw(t);
  saveOver(); await t.until(() => dialogOpen('clashModal'), 'both are shown');
  t.is($('clHead').textContent, 'rat-0.png has changed'); t.is($('clList').querySelectorAll('canvas').length, 2); t.is(await holds('rat-0.png'), B);
  t.key('Escape'); t.ok(!dialogOpen('clashModal')); t.is(await holds('rat-0.png'), B, 'still theirs'); t.is(saveState(spr()), 'no');
  saveOver(); await t.until(() => dialogOpen('clashModal')); $('bClMine').click();
  await t.until(() => saveState(spr()) === 'yes', 'saved: ' + t.said()); t.is(await holds('rat-0.png'), MINE);
  await draw(t); S.color = t.INK.g.slice(0, 3); await t.stroke([[1, 1]]); saveOver(); await t.until(() => saveState(spr()) === 'yes', 'no question the next time: ' + t.said());
});
test('taking the file\'s picture is one undo away from yours', async (t) => {
  const { s, put, holds } = await saved(t, [A, C]); await put('rat-1.png', B); await draw(t);
  saveOver(); await t.until(() => dialogOpen('clashModal')); t.is($('clHead').textContent, 'rat-1.png has changed'); $('bClTheirs').click();
  t.is([t.rows(s.frames[0], 2), t.rows(s.frames[1], 2)], [MINE, B], 'only the changed one is taken');
  saveOver(); await t.until(() => saveState(s) === 'yes', t.said()); t.is(await holds('rat-1.png'), B);
  undo(); t.is(t.rows(s.frames[1], 2), C); t.is(saveState(s), 'no');
});
test('a file of another size can be taken by a sprite with one frame', async (t) => {
  const { s, put } = await saved(t, [A]); await put('rat-0.png', ['ggg', 'ggg', 'ggg']); await draw(t);
  saveOver(); await t.until(() => dialogOpen('clashModal')); t.is($('bClTheirs').disabled, false); $('bClTheirs').click();
  t.is([s.w, s.h, t.rows(s.frames[0], 3)[0]], [3, 3, 'ggg']); await t.until(() => saveState(s) !== 'no', 'as its file has it'); undo(); t.is([s.w, t.rows(s.frames[0], 2)], [2, MINE]);
});
test('a new sprite does not land on a file it has never seen', async (t) => {
  const { dir, put, holds } = await saved(t, [A]); await put('cat-0.png', B);
  const s = t.add('cat', [C]); s.dest = { handle: dir, label: 'creatures' };
  saveOver(); await t.until(() => dialogOpen('clashModal')); t.is($('clHead').textContent, 'cat-0.png is already there'); cancelClash(); t.is(await holds('cat-0.png'), B);
});
test('the same picture in the file is no clash, however it got there', async (t) => {
  const { s, put } = await saved(t, [A]); await draw(t); await put('rat-0.png', MINE);
  t.ok((await writeSprite(s)).ok, 'nothing to ask'); 
});
test('Save all leaves a changed file alone and saves the rest', async (t) => {
  const { dir, put, holds } = await saved(t, [A]); const s2 = t.add('cat', [C]); s2.dest = { handle: dir, label: 'creatures' };
  selectSprite(0); await draw(t); await put('rat-0.png', B);
  UI.rules = undefined; const was = window.fullCheck; window.fullCheck = () => ({ bad: [], warn: [], ok: [] });
  saveAll(); await t.until(() => !savingAll, 'the end'); window.fullCheck = was;
  t.is(await holds('rat-0.png'), B); t.is(await holds('cat-0.png'), C); t.ok(/Saved 1 sprite: cat.*Not saved: rat, because its file has changed/.test(t.said()), t.said());
});
test('coming back to the window notices, and what a file held outlasts the page', async (t) => {
  const { s, put } = await saved(t, [A]); await put('rat-0.png', B);
  window.dispatchEvent(new Event('focus')); await t.until(() => s.outside, 'noticed'); t.is($('savePill').textContent, 'File changed'); t.ok(/^Changed outside Myrling: rat/.test(t.said()), t.said());
  await put('rat-0.png', A); window.dispatchEvent(new Event('focus')); await t.until(() => !s.outside, 'put back'); t.is(saveState(s) !== 'no', true);
  await saveStore(); return s.seen;
}, async (t, seen) => { await t.until(() => spr(), 'the sprite'); t.is(spr().seen, seen); });
test('a file picked in the Mac app 1.2 is read again, not remembered', async (t) => {
  // that app's handles answer getFile with the bytes of the pick for ever after
  const { s, dir, put, holds } = await saved(t, [A]), old = dir.files['rat-0.png'], real = await dir.getFileHandle('rat-0.png');
  s.dest = null; s.handles = [Object.assign({}, real, { id: 'f' + '0'.repeat(36), getFile: async () => new File([old], 'rat-0.png') })];
  window.myrlingRelink = async (ids) => ({ [ids[0]]: real });
  await put('rat-0.png', B); await draw(t); t.ok((await writeSprite(s)).clash, 'seen'); t.is(await holds('rat-0.png'), B);
});
test('saving over opened files says what it could not do', async (t) => {
  const { s, dir } = await saved(t, [A, C]); s.dest = null;
  const h0 = await dir.getFileHandle('rat-0.png'), h1 = await dir.getFileHandle('rat-1.png');
  s.handles = [h0, Object.assign({}, h1, { queryPermission: async () => 'denied', requestPermission: async () => 'denied' })];
  await draw(t); let r = await writeSprite(s); t.is(r.ok, false); t.ok(/The browser held back rat-1\.png/.test(r.msg), r.msg); t.is(saveState(s), 'no');
  s.handles = [h0, Object.assign({}, h1, { createWritable: async () => { throw new Error('gone'); } })];
  r = await writeSprite(s); t.ok(/Could not write rat-1\.png/.test(r.msg), r.msg); t.is(saveState(s), 'no');
  s.handles = [h0, h1]; r = await writeSprite(s); t.is([r.ok, saveState(s)], [true, 'yes']);
});
