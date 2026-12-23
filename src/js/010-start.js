'use strict';
// =====================================================================================
// Myrling, a sprite editor born in Realms of Eldermyr. One file, no server,
// no libraries, no requests out.
// What you draw is what ships: the game loads real PNGs, so this is a plain image editor
// with the game's own rules built into the checks panel.
//
// The rules come from two files in the game repo:
//   scripts/pack-art.mjs  the packer, which is the thing that actually refuses art; its
//                         limits are copied in by `make rules`
//   ART-BRIEF.md          the constraints an artist is asked to work to
// Anything the packer REFUSES is red here. Anything it WARNS about is amber here.
// =====================================================================================

var $ = function (id) { return document.getElementById(id); };

