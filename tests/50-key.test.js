const fakeKeychain = (start) => { const k = { value: start || null, calls: [] };
  window.myrlingKey = { has: async () => !!k.value, set: async (v) => { k.calls.push(v); k.value = v; }, forget: async () => { k.value = null; } }; return k; };
const type = (v) => { $('plKey').value = v; $('plKey').onchange(); };
const inStorage = () => JSON.stringify({ ...localStorage });

test('in a browser the key is not stored unless you ask', async (t) => {
  openGen(); t.is($('plRemember').checked, false);
  type('made-up-key'); t.ok(!inStorage().includes('made-up-key'), 'not stored');
  let used; window.plCall = async (p, b, key) => { used = key; throw new Error('no'); };
  $('plPrompt').value = 'a rat'; plGenerate(); t.is(used, 'made-up-key'); t.ok(!inStorage().includes('made-up-key'));
  $('plRemember').checked = true; $('plRemember').onchange(); t.is(plStoredKey(), 'made-up-key');
}, async (t) => {
  openGen(); t.is([$('plRemember').checked, $('plKey').value], [true, 'made-up-key'], 'remembered');
  $('plRemember').checked = false; $('plRemember').onchange(); t.ok(!inStorage().includes('made-up-key'), 'and forgotten');
});
test('a key that was already remembered stays so', async () => { localStorage.setItem(PL_KEY_KEY, 'old-key'); }, async (t) => {
  openGen(); t.is([$('plRemember').checked, $('plKey').value], [true, 'old-key']);
});
test('in the Mac app the key goes to the Keychain and leaves the page', async (t) => {
  const k = fakeKeychain(); openGen(); t.is($('plRemember').checked, true);
  type('made-up-key'); await t.until(() => plInKeychain, 'the Keychain');
  t.is([k.value, $('plKey').value], ['made-up-key', '']); t.ok(!inStorage().includes('made-up-key'));
  let used = 'never'; window.plCall = async (p, b, key) => { used = key; throw new Error('no'); };
  $('plPrompt').value = 'a rat'; plGenerate(); t.is(used, '', 'the app is told to use its own');
  $('plRemember').checked = false; $('plRemember').onchange(); await t.until(() => !plInKeychain); t.is(k.value, null);
});
test('a Keychain that refuses leaves the key where it was typed', async (t) => {
  fakeKeychain(); window.myrlingKey.set = async () => { throw new Error('locked'); }; openGen(); type('made-up-key');
  await t.until(() => /Keychain would not/.test(t.said()), 'it says so'); t.is($('plKey').value, 'made-up-key');
});
test('a key left in plain text moves into the Keychain', async (t) => {
  localStorage.setItem(PL_KEY_KEY, 'old-key'); const k = fakeKeychain(); await plMoveKey();
  t.is([k.value, plInKeychain], ['old-key', true]); t.ok(!inStorage().includes('old-key'), 'gone from the page');
});
test('and stays put when the Keychain will not have it', async (t) => {
  localStorage.setItem(PL_KEY_KEY, 'old-key'); fakeKeychain(); window.myrlingKey.set = async () => { throw new Error('locked'); };
  await plMoveKey(); t.is(plStoredKey(), 'old-key');
});
