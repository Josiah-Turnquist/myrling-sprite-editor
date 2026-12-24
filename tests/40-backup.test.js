const A = ['rr..', 'rr..', '..gg', '..gg'], B = ['bbbb', 'b..b', 'b..b', 'bbbb'];
const kept = (t) => t.until(() => S.store.at && !saveTimer && !saving, 'the backup');
const inDB = async () => (await asked((await openDB()).transaction('sprites').objectStore('sprites').getAll()));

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
const OLD = (t) => JSON.stringify({ v: 1, at: 1000, si: 1, sprites: [['one', A], ['two', B]].map(([key, rows]) => {
  const s = makeSprite(key, 4, 4, [t.px(rows)]);
  return { key, family: 'creatures', w: 4, h: 4, bytes: [], cur: 0, disk: { at: 7, place: 'art' }, links: null, frames: [frameDataURI(s, 0)] };
}) });
test('sprites kept the old way come across, and the old copy goes only after a good visit', async (t) => {
  localStorage.setItem(STORE_KEY, OLD(t));
}, async (t) => {
  await t.until(() => S.sprites.length === 2, 'the old sprites');
  t.is([S.si, S.sprites.map((s) => s.key), t.rows(S.sprites[1].frames[0], 4)], [1, ['one', 'two'], B]);
  t.is(S.sprites.map(saveState), S.sprites.map(() => saveState(S.sprites[0]))); t.ok(saveState(S.sprites[0]) !== 'no', 'still marked saved');
  await t.until(async () => (await inDB()).length === 2, 'both in the database');
  t.ok(localStorage.getItem(STORE_KEY), 'the old copy is still there');
}, async (t) => {
  await t.until(() => S.sprites.length === 2, 'the sprites again'); await t.until(() => !restoring);
  t.is(localStorage.getItem(STORE_KEY), null, 'the old copy');
}, async (t) => { await t.until(() => S.sprites.length === 2, 'the sprites from the database alone'); });
test('an old copy that cannot be read is left alone until told', async (t) => {
  localStorage.setItem(STORE_KEY, '{"v":9,"sprites":[]}');
}, async (t) => {
  await t.until(() => S.store.stuck, 'it says so');
  t.add('a', [A]); await saveStore(); t.is((await inDB()).length, 0, 'nothing is written meanwhile');
  $('bKeepMine').onclick(); await t.until(async () => (await inDB()).length === 1, 'Keep mine');
}, async (t) => { await t.until(() => S.sprites.length === 1, 'mine'); t.is(S.store.stuck, false); });
test('only the sprite that changed is written', async (t) => {
  const a = t.add('a', [A]), b = t.add('b', [B]); await saveStore();
  let puts = 0; const was = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'sprites') puts++; return was.call(this, v, k); };
  await t.stroke([[0, 3]]); await saveStore(); t.is(puts, 1);
  await saveStore(); t.is(puts, 1, 'nothing new, nothing written');
  IDBObjectStore.prototype.put = was;
});
test('one sprite that will not go in does not cost the others', async (t) => {
  t.add('good', [A]); t.add('toobig', [B]); const was = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, k) { if (v.key === 'toobig') throw new DOMException('full', 'QuotaExceededError'); return was.call(this, v, k); };
  await saveStore(); t.is((await inDB()).map((r) => r.key), ['good']);
  t.ok(/^toobig is not backed up: there is no room/.test(S.store.why), S.store.why); t.is($('keptNote').textContent, 'Backup incomplete');
  IDBObjectStore.prototype.put = was; await saveStore(); t.is([S.store.why, (await inDB()).length], ['', 2]);
});
test('a write that fails once is tried again', async (t) => {
  t.add('a', [A]); const was = IDBObjectStore.prototype.put; let n = 0;
  IDBObjectStore.prototype.put = function (v, k) { if (!n++) throw new Error('lost the connection'); return was.call(this, v, k); };
  await saveStore(); IDBObjectStore.prototype.put = was; t.is([S.store.why, (await inDB()).length], ['', 1]);
});
test('the last strokes survive a database that never got them', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore();
  S.color = t.INK.k.slice(0, 3); await t.stroke([[0, 0]]); duplicateSprite(0);
  window.saveStore = () => {};   // the page is gone before the database hears
  lastWrite();
}, async (t) => {
  await t.until(() => S.sprites.length === 3, 'three sprites');
  t.is(S.sprites.map((s) => s.key), ['a', 'a-copy', 'b']); t.is(t.rows(S.sprites[2].frames[0], 4)[0], 'kbbb');
  await t.until(() => !Object.keys(localStorage).some((k) => k.indexOf(LAST_KEY) === 0), 'the note is cleared'); t.is((await inDB()).length, 3);
});
test('what another tab closed is written again by this one', async (t) => {
  t.add('a', [A]); t.add('b', [B]); await saveStore();
  const db = await openDB(), tx = db.transaction(['sprites', 'about'], 'readwrite');
  tx.objectStore('sprites').clear(); tx.objectStore('about').put({ v: 1, at: Date.now(), by: 'other', order: [], si: 0 }, 'now');
  await new Promise((r) => { tx.oncomplete = r; });
  await t.stroke([[0, 0]]); await saveStore(); t.is((await inDB()).length, 2);
});
test('a picture far too big for the old backup is kept', async (t) => {
  const s = makeSprite('huge', 3000, 2000, [t.noise(3000, 2000, 5000, 3)]); freshHistory(s); S.sprites.push(s); selectSprite(0);
  await saveStore(); t.is(S.store.why, ''); return frameHash(s, s.frames[0]);
}, async (t, hash) => { await t.until(() => S.sprites.length === 1, 'the picture', 9000); t.is(frameHash(spr(), spr().frames[0]), hash); });
test('Forget all while sprites are still coming back stops them', async (t) => {
  for (let i = 0; i < 12; i++) t.add('s' + i, [A]); await saveStore();
}, async (t) => {
  if (!restoring) await t.until(() => S.sprites.length); forgetArmed = true; forgetAll(); await t.sleep(400); t.is(S.sprites.length, 0); t.is((await inDB()).length, 0);
});
test('#forget starts empty', async (t) => { t.add('a', [A]); await saveStore(); location.hash = '#forget'; }, async (t) => {
  await t.sleep(300); t.is([S.sprites.length, (await inDB()).length], [0, 0]);
});
