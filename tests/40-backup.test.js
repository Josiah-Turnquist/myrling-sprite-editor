const A = ['rr..', 'rr..', '..gg', '..gg'], B = ['bbbb', 'b..b', 'b..b', 'bbbb'];
const kept = (t) => t.until(() => S.store.at && !saveTimer, 'the backup');

test('what is open comes back: pixels, frames, names, grid, place, saved mark', async (t) => {
  const s = t.add('sheet', [A, B], 'terrain'); setSheet(s, 2, 2, 0, 0, 0); s.cur = 1;
  const u = t.add('soft', [['s...', '....', '....', '....']]);
  markDisk(s, 5, 'somewhere'); selectSprite(0); scheduleSave(); await kept(t); await t.sleep(700);
}, async (t) => {
  await t.until(() => S.sprites.length === 2, 'the sprites');
  const [s, u] = S.sprites;
  t.is([s.key, s.family, s.w, s.frames.length, s.cur, sheetOf(s).cw, S.si], ['sheet', 'terrain', 4, 2, 1, 2, 0]);
  t.is(t.rows(s.frames[0], 4), A); t.is(t.rows(s.frames[1], 4), B);
  t.is([saveState(s) !== 'no', saveState(u)], [true, 'no']); t.is(u.frames[0][3], 128, 'soft pixels are kept soft');
});
test('a stroke made just before the page goes is kept', async (t) => {
  t.add('a', [A]); scheduleSave(); await kept(t); await t.sleep(700);
  S.color = t.INK.k.slice(0, 3); await t.stroke([[3, 0]]);
  window.dispatchEvent(new Event('beforeunload')); window.dispatchEvent(new Event('pagehide'));
}, async (t) => {
  await t.until(() => S.sprites.length === 1, 'the sprite'); t.is(t.rows(spr().frames[0], 4)[0], 'rr.k');
});
test('a closed sprite stays closed', async (t) => {
  t.add('a', [A]); t.add('b', [B]); scheduleSave(); await kept(t); await t.sleep(700);
  S.sprites.splice(0, 1); selectSprite(0); scheduleSave(); await t.sleep(1000);
}, async (t) => { await t.until(() => S.sprites.length, 'the sprite'); await t.sleep(200); t.is(S.sprites.map((s) => s.key), ['b']); });
test('Forget all forgets', async (t) => {
  t.add('a', [A]); scheduleSave(); await kept(t); forgetAll(); forgetAll(); t.is(S.sprites.length, 0); await t.sleep(700);
}, async (t) => { await t.sleep(400); t.is(S.sprites.length, 0); });
