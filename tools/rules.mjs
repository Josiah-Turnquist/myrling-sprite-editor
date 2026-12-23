#!/usr/bin/env node
// Copies the game's art limits out of its packer, so the Checks tab refuses what the
// packer refuses. This is what `make rules` runs, and `make site` runs it first.
//
// The packer is the one that decides, and its limits change with the game. They used to
// be typed in here by hand, and fell months behind: the checks refused a hundred and
// thirty of the game's own sprites. So nothing is typed any more. This loads
// scripts/pack-art.mjs, writes its tables to src/js/145-packer-rules.js, and leaves a set
// of the game's sprites with the packer's own verdicts in dist/build/game for
// `make rules` to hold the checks against.
//
// The game is looked for beside this repository, or at $ELDERMYR. It is only read, and
// read from what git last fetched rather than the files on disk, because the checkout can
// be weeks behind. Without the game, the limits already here are kept.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = path.resolve(import.meta.dirname, '..');
const OUT = path.join(HERE, 'src', 'js', '145-packer-rules.js');
const VERDICTS = path.join(HERE, 'dist', 'build', 'game');
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const die = (why) => { console.error('rules: ' + why); process.exit(1); };

// a worktree sits deeper than the checkout it came from, so go by the shared .git
function beside() {
  try { return path.join(path.dirname(path.dirname(path.resolve(HERE, git(HERE, 'rev-parse', '--git-common-dir')))), 'eldermyr'); }
  catch { return path.join(path.dirname(HERE), 'eldermyr'); }
}
const game = process.env.ELDERMYR || beside();
fs.rmSync(VERDICTS, { recursive: true, force: true });
if (!fs.existsSync(path.join(game, 'scripts', 'pack-art.mjs'))) {
  if (process.env.ELDERMYR) die('no packer at ' + game);
  console.log('rules: the game is not on this machine, so its limits stay as they were last copied');
  process.exit(0);
}
let ref = 'HEAD';
try { ref = git(game, 'rev-parse', '--abbrev-ref', '@{upstream}'); } catch { /* a branch that follows nothing */ }

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'myrling-rules-'));
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
const tar = execFileSync('git', ['-C', game, 'archive', ref, 'scripts', 'art-live', 'package.json'], { maxBuffer: 1 << 30 });
execFileSync('tar', ['-x', '-C', temp], { input: tar });

const P = await import(pathToFileURL(path.join(temp, 'scripts', 'pack-art.mjs')));
const { encodePNG } = await import(pathToFileURL(path.join(temp, 'scripts', 'bake-shot-art.mjs')));
// a limit that moved or was renamed has to be noticed, not quietly dropped
const need = (name) => (P[name] === undefined ? die('the packer no longer exports ' + name + '; tools/rules.mjs has to be taught what replaced it') : P[name]);
const list = (name) => [...need(name)];

const rules = {
  colours: need('DEFAULTS').maxColors,
  bytes: need('DEFAULTS').maxBytes,
  coloursIn: need('FAMILY_MAX_COLORS'),
  tile: need('FOOTPRINT_TILE_PX'),
  footprints: need('FAMILY_FOOTPRINT'),
  snow: need('SNOW_SUFFIX'),
  ownOutline: list('FAMILY_NO_BAKED_OUTLINE'),
  inkMax: need('OUTLINE_INK_MAX'),
  inkShare: need('OUTLINE_BOUNDARY_LIMIT'),
  variants: list('FAMILY_VARIANT_FRAMES'),
  poses: need('POSE_KEY_CLASSES'),
  tileAnchored: list('FAMILY_TILE_ANCHORED'),
  clippedRim: list('FAMILY_CLIPPED_RIM'),
  litPanes: list('FAMILY_LIT_PANES'),
  unlit: list('TOWN_UNLIT_KEYS'),
  paneInk: need('SHEET_PANE_INK'),
  terrain: {
    family: need('TERRAIN_FAMILY'), side: need('TERRAIN_GROUND_N'),
    peaks: list('TERRAIN_PEAK_KEYS'), peakSide: need('TERRAIN_PEAK_N'),
    sheet: need('TERRAIN_SHEET_SUFFIX'), sheetSide: need('TERRAIN_SHEET_N'),
    clear: [...need('TERRAIN_DECK_SHEETS'), ...need('TERRAIN_STANDING_SHEETS')],
  },
  blend: { family: need('BLEND_FAMILY'), side: need('BLEND_N') },
};
const lines = Object.entries(rules).map(([k, v]) => {
  if (k !== 'footprints') return '  ' + k + ': ' + JSON.stringify(v);
  return '  footprints: {\n' + Object.entries(v).map(([f, t]) => '    ' + f + ': ' + JSON.stringify(t)).join(',\n') + '\n  }';
});
const text = `// Written by tools/rules.mjs from the game's packer. Do not edit: \`make rules\` replaces it.
var PACKER = {
${lines.join(',\n')}
};
`;
const changed = !fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text;
if (changed) fs.writeFileSync(OUT, text);
console.log('rules: ' + (changed ? 'took new limits from' : 'already match') + ' the packer (' + ref + ', ' + git(game, 'log', '-1', '--format=%cs', ref) + ')');

// ---------- the answer key ----------
// Every sprite the game has, and a broken copy of some of them, each with what the packer
// says. The broken ones matter: checks that never refuse anything would agree with all
// the good art too.
const src = path.join(temp, 'art-live'), broken = path.join(temp, 'broken');
const sprites = new Map();
for (const family of fs.readdirSync(src).sort()) {
  const dir = path.join(src, family);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const file of fs.readdirSync(dir)) {
    const m = P.parseName(file);
    if (!/\.png$/i.test(file) || m.bad) continue;
    const id = family + '/' + m.key;
    if (!sprites.has(id)) sprites.set(id, { family, key: m.key, frames: [] });
    sprites.get(id).frames[m.frame] = path.join(dir, file);
  }
}
const spoil = {
  soft: (d) => { const i = d.rgba.findIndex((v, k) => k % 4 === 3 && v === 255); d.rgba[i] = 90; return d; },
  tall: (d) => ({ width: d.width, height: d.height + 1, rgba: Buffer.concat([d.rgba, Buffer.alloc(d.width * 4)]) }),
  colours: (d) => { for (let i = 0; i < d.rgba.length; i += 4) { d.rgba[i] = (i >> 2) & 255; d.rgba[i + 1] = (i >> 10) & 255; d.rgba[i + 2] = 77; d.rgba[i + 3] = 255; } return d; },
  outline: (d) => { const w = d.width, h = d.height, was = Buffer.from(d.rgba), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && was[(y * w + x) * 4 + 3];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y) && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) d.rgba.set([8, 8, 8], (y * w + x) * 4);
    return d; },
  empty: (d) => { d.rgba.fill(0); return d; },
};
const kinds = Object.keys(spoil), cases = [];
let n = 0;
for (const s of sprites.values()) {
  cases.push({ family: s.family, key: s.key, frames: s.frames, from: src });
  if (n++ % 7) continue;
  const kind = kinds[(n / 7 | 0) % kinds.length], dir = path.join(broken, s.family);
  const img = P.decodePNG(fs.readFileSync(s.frames[0]));
  const bad = spoil[kind]({ width: img.width, height: img.height, rgba: Buffer.from(img.rgba) });
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, s.key + '-0.png');
  fs.writeFileSync(file, encodePNG(bad.rgba, bad.width, bad.height));
  cases.push({ family: s.family, key: s.key, frames: [file], from: broken, kind });
}
// a finished-looking picture under a name the game never asks for
for (const family of Object.keys(rules.footprints)) {
  const like = [...sprites.values()].find((s) => s.family === family);
  if (!like) continue;
  const file = path.join(broken, family, 'nosuchpiece-0.png');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(like.frames[0], file);
  cases.push({ family, key: 'nosuchpiece', frames: [file], from: broken, kind: 'name' });
}
const said = new Map();
for (const from of [src, broken]) {
  const r = P.packArt({ src: from });
  for (const e of r.errors) {
    const m = /([^/\s]+)\/([^/\s]+)-\d+\.png/.exec(e) || /art\/([^/\s]+)\/([^/\s:]+):/.exec(e);
    if (m) said.set(from + m[1] + '/' + m[2], e.replace(/^.*?: /, '').slice(0, 160));
  }
}
fs.mkdirSync(VERDICTS, { recursive: true });
fs.writeFileSync(path.join(VERDICTS, 'game.test.js'), `const GAME = ${JSON.stringify(cases.map((c) => ({
  family: c.family, key: c.key, kind: c.kind || '', refused: said.get(c.from + c.family + '/' + c.key) || '',
  frames: c.frames.map((f) => fs.readFileSync(f).toString('base64')) })))};
` + fs.readFileSync(path.join(HERE, 'tools', 'rules-check.js'), 'utf8'));
