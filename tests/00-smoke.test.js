test('the page starts empty and without errors', async (t) => {
  t.is(S.sprites.length, 0);
  t.ok($('empty').style.display !== 'none', 'the empty state shows');
  t.is(S.store.on, true, 'keeping work is on: ' + S.store.why);
});
test('indexedDB works for a page opened from a file', async (t) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('probe', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('a', 'readwrite'); tx.objectStore('a').put({ hi: 1 }, 'k');
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onabort = () => rej(tx.error); });
}, async (t) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('probe', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const v = await new Promise((res) => { const q = db.transaction('a').objectStore('a').get('k'); q.onsuccess = () => res(q.result); });
  t.is(v, { hi: 1 });
});
test('timers and frames run at full speed here', async (t) => {
  const a = performance.now(); for (let i = 0; i < 20; i++) await t.sleep(5);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const ms = performance.now() - a; t.ok(ms < 700, 'twenty short waits took ' + Math.round(ms) + ' ms, so timing tests prove nothing');
});
