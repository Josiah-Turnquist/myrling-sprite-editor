test('the page starts empty and without errors', async (t) => {
  t.is(S.sprites.length, 0);
  t.ok($('empty').style.display !== 'none', 'the empty state shows');
  t.is(S.store.on, true, 'keeping work is on: ' + S.store.why);
});
test('timers and frames run at full speed here', async (t) => {
  const a = performance.now(); for (let i = 0; i < 20; i++) await t.sleep(5);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const ms = performance.now() - a; t.ok(ms < 700, 'twenty short waits took ' + Math.round(ms) + ' ms, so timing tests prove nothing');
});
