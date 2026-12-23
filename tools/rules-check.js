// Put after the game's sprites and the packer's verdicts by tools/rules.mjs
test('the checks refuse exactly what the packer refuses', async (t) => {
  UI.ruleOff = {}; UI.ruleGone = {}; UI.rules = true;
  const wrong = [];
  let refused = 0;
  for (const g of GAME) {
    const frames = [];
    for (const b of g.frames) {
      const raw = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
      frames.push(await readPixels(new File([raw], 'x.png', { type: 'image/png' })));
    }
    const s = makeSprite(g.key, frames[0].w, frames[0].h, frames.map((f) => f.px), g.family);
    const bad = checkSprite(s).bad;
    if (g.refused) refused++;
    if (!!bad.length !== !!g.refused) wrong.push(g.family + '/' + g.key + (g.kind ? ' (' + g.kind + ')' : '') + ': ' +
      (g.refused ? 'the packer refuses it, ' + g.refused : 'the packer takes it, the checks say ' + bad[0].replace(/<[^>]+>/g, '')));
  }
  t.ok(refused > 20, 'only ' + refused + ' refusals to compare');
  t.ok(!wrong.length, wrong.length + ' of ' + GAME.length + ' disagree:\n' + wrong.slice(0, 25).join('\n'));
});
