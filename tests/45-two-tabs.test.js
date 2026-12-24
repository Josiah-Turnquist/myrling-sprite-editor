const A = ['rr..', 'rr..', '..gg', '..gg'], B = ['bbbb', 'b..b', 'b..b', 'bbbb'];
const inDB = async () => (await asked((await openDB()).transaction('sprites').objectStore('sprites').getAll()));
const order = async () => { const db = await openDB(), a = await asked(db.transaction('about').objectStore('about').get('now')), all = await inDB(); return a.order.map((id) => all.find((r) => r.id === id).key); };
// The same page twice over one store. A tab is its open sprites and what it knows of the
// database; everything else about it does not matter here.
const leave = () => { const t = { sprites: S.sprites, si: S.si, known: [...KNOWN] }; S.sprites = []; S.si = -1; KNOWN.clear(); return t; };
const enter = (tab) => { S.sprites = tab.sprites; S.si = tab.si; KNOWN.clear(); tab.known.forEach(([k, v]) => KNOWN.set(k, v)); redraw(); };
async function secondTab() { const one = leave(); await loadStore(); const two = leave(); enter(one); return { one, two }; }
const go = (from, to) => { Object.assign(from, leave()); enter(to); };
const stroke = async (t, x) => { S.tool = 'pencil'; S.color = t.INK.k.slice(0, 3); await t.stroke([[x, 0]]); await saveStore(); };

test('a sprite opened in one tab survives a save in the other', async (t) => {
  t.add('mine', [A]); await saveStore(); const { one, two } = await secondTab();
  go(one, two); t.add('theirs', [B]); await saveStore();
  go(two, one); await stroke(t, 3); t.is(await order(), ['mine', 'theirs']);
});
test('closing a sprite takes out that one and no other', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore(); const { one, two } = await secondTab();
  go(one, two); t.add('c', [B]); await saveStore();
  go(two, one); S.sprites.splice(1, 1); selectSprite(0); await saveStore(); t.is(await order(), ['a', 'c']);
});
test('closing a sprite here leaves the one another tab has drawn on since', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore(); const { one, two } = await secondTab();
  go(one, two); selectSprite(1); await stroke(t, 1);
  go(two, one); S.sprites.splice(1, 1); selectSprite(0); await saveStore(); t.is(await order(), ['a', 'b']);
});
test('a sprite drawn on in both tabs is kept both ways', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore(); const { one, two } = await secondTab();
  go(one, two); selectSprite(0); await stroke(t, 2);
  go(two, one); selectSprite(1); await stroke(t, 1);   // a save here in between must not make tab two's change look known
  selectSprite(0); await stroke(t, 3); t.ok(/^a was changed in another tab too/.test(t.said()), t.said());
  t.is(await order(), ['a', 'b', 'a']); await stroke(t, 1); t.is((await inDB()).length, 3, 'and only once');
}, async (t) => {
  await t.until(() => S.sprites.length === 3, 'all three'); t.is(S.sprites.map((s) => t.rows(s.frames[0], 4)[0]), ['rk.k', 'bkbb', 'rrk.']);
});
test('looking about in a tab does not count as a change', async (t) => {
  t.add('a', [A, B]); await saveStore(); const { one, two } = await secondTab();
  go(one, two); await stroke(t, 2);
  go(two, one); spr().cur = 1; await saveStore(); t.is(await order(), ['a']); t.is((await bringBack((await inDB())[0])).frames[0][11], 255, 'the other tab\'s stroke is there');
});
test('Forget all forgets every tab\'s', async (t) => {
  t.add('a', [A]); await saveStore(); const { one, two } = await secondTab(); go(one, two); t.add('b', [B]); await saveStore();
  go(two, one); forgetAll(); forgetAll(); await t.until(async () => !(await inDB()).length, 'empty');
});
test('the last strokes of two tabs closed together both come back', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore(); const { one, two } = await secondTab();
  const was = saveStore; window.saveStore = () => {};   // neither tab gets as far as the database
  const last = async (n, x) => { selectSprite(n); S.color = t.INK.k.slice(0, 3); await t.stroke([[x, 0]]); lastWrite(); };
  go(one, two); WRITER = 'two'; await last(1, 1);
  go(two, one); WRITER = 'one'; await last(0, 3);
}, async (t) => {
  await t.until(() => S.sprites.length === 2, 'both'); t.is(S.sprites.map((s) => t.rows(s.frames[0], 4)[0]), ['rr.k', 'bkbb']);
  await t.until(() => !Object.keys(localStorage).some((k) => k.indexOf(LAST_KEY) === 0), 'the notes are cleared');
});
test('a note that had got through after all does not come back twice', async (t) => {
  t.add('a', [A]); await saveStore(); await t.stroke([[3, 0]]); lastWrite(); const notes = Object.assign({}, localStorage); await saveStore();
  Object.keys(notes).forEach((k) => localStorage.setItem(k, notes[k]));
}, async (t) => { await t.until(() => !restoring && S.sprites.length); await t.sleep(600); t.is((await inDB()).length, 1); });
