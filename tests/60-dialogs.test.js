const ART4 = ['.kk.', 'krrk', 'kggk', '.kk.'];
const OPENERS = {
  settings: () => openSettings(), gen: () => openGen(), sizeModal: () => openSizeModal(), colModal: () => openColModal(),
  sheetModal: () => openSheetModal(), splitModal: () => { setSheet(spr(), 2, 2, 0, 0, 0); openSplitModal(); },
  newSheetModal: () => openNewSheetModal(),
  addSheetModal: () => { const s = spr(); t2.add('other', [ART4]); selectSprite(0); setSheet(s, 2, 2, 0, 0, 0); openAddToSheetModal(); },
};
let t2;
const up = (id) => getComputedStyle($(id)).display !== 'none';
test('every dialog shuts on Escape, from its buttons and from its boxes, and on a click outside', async (t) => {
  t2 = t; t.add('a', [ART4]);
  for (const id of Object.keys(OPENERS)) {
    OPENERS[id](); t.ok(up(id), id + ' opens');
    $(id).querySelector('.mhd button').focus(); t.key('Escape'); t.ok(!up(id), id + ' shuts from a button');
    OPENERS[id](); const box = [...$(id).querySelectorAll('input,textarea')].find((n) => n.offsetParent && !n.disabled);
    if (box) { box.focus(); t.key('Escape'); t.ok(!up(id), id + ' shuts from a box'); OPENERS[id](); }
    $(id).querySelector('.pad').click(); t.ok(up(id), id + ' stays for a click inside');
    $(id).click(); t.ok(!up(id), id + ' shuts for a click outside');
  }
});
test('Tab stays in the dialog, and tool keys do nothing behind it', async (t) => {
  t2 = t; t.add('a', [ART4]);
  for (const id of ['settings', 'sizeModal', 'colModal', 'newSheetModal']) {
    OPENERS[id](); const all = [...$(id).querySelectorAll(FOCUSABLE)].filter((n) => !n.disabled && n.tabIndex >= 0 && n.offsetParent);
    all[all.length - 1].focus(); t.key('Tab'); t.is(document.activeElement === all[0], true, id);
    $(id).querySelector('.mhd button').focus(); t.key('e'); t.is(S.tool, 'pencil', id); t.key('Escape');
  }
});
test('opening pictures big enough to clean up offers it, and Escape backs out', async (t) => {
  const s = makeSprite('x', 160, 160, [scaleFrame(t.noise(16, 16, 6, 4), 16, 16, 160, 160)]);
  const f = new File([await new Promise((r) => rawCanvas(s, 0).toBlob(r))], 'big.png', { type: 'image/png' });
  openFiles([f]); await t.until(() => up('aiModal'), 'the clean up dialog'); await t.sleep(300);
  document.activeElement.blur(); t.key('Escape'); t.ok(!up('aiModal'), 'shut');
});
