// Written by tools/rules.mjs from the game's packer. Do not edit: `make rules` replaces it.
var PACKER = {
  colours: 32,
  bytes: 65536,
  coloursIn: {"creatures":64,"hero":64,"bosses":640,"npcs":48,"keep":64,"landmark":64,"arena":1024,"warband":48,"town":64,"decor":48,"ingredients":48,"clumps":56,"goods":48,"home":48,"homedecor":48,"flora":56,"terrain":240,"wang":56},
  tile: 16,
  footprints: {
    arena: {"quarryblock_3x3":[3,3],"quarryblock_3x2":[3,2],"quarryblock_2x3":[2,3],"quarryblock_2x2":[2,2],"quarryblock_2x1":[2,1],"quarryblock_1x1":[1,1],"quarryface":[1,1],"quarrypillar":[2,3],"quarrycrack":[2,2],"lode":[4,4],"wallface_hollow":[1,2],"fleshwall":[4,3],"fleshwall_cut":[4,3],"fleshwall_rip":[4,3],"fleshwall_shred":[4,3],"fleshwall_scraps":[4,3],"fleshwallv":[2,6],"fleshwallv_cut":[2,6],"fleshwallv_rip":[2,6],"fleshwallv_shred":[2,6],"fleshwallv_scraps":[2,6]},
    keep: {"keep_a":[3,3],"keep_b":[3,3],"keep_c":[3,3],"keep_d":[3,3],"keep_a_snow":[3,3],"keep_b_snow":[3,3],"keep_c_snow":[3,3],"keep_d_snow":[3,3]},
    landmark: {"shrine":[2,2],"shrine_desert":[2,2],"lorestone":[2,2],"lorestone_snow":[2,2],"lorestone_desert":[2,2],"cave_mouth":[2,2],"tomb1":[1.1875,1.25],"tomb2":[1.1875,1.5],"tomb3":[1.25,1.875],"tomb4":[2.0625,2.5],"tomb5":[2.375,3.375],"chapel_ruin":[3,3],"grave1":[1,1],"grave2":[1,1],"grave3":[1,1],"grave4":[1,1],"chapel_ruin2":[3,3],"grave5":[1,1],"grave6":[1,1],"grave7":[1,1],"grave8":[1,1]},
    town: {"cottage":[2,1],"shop":[2,2],"smithy":[2,2],"lodge":[2,2],"hall":[3,2],"inn":[3,2],"guard":[1,2],"home":[1,1],"house":[1,1],"house_snow":[1,1],"house_ember":[1,1],"house_eastgate":[1,1],"house_eastgate_snow":[1,1],"house_northwatch":[1,1],"house_northwatch_snow":[1,1],"house_frostspire":[1,1],"house_southreach":[1,1],"house_southreach_snow":[1,1],"ruinsmithy":[2,2],"ruininn":[3,2],"ruinhall":[3,2]},
    decor: {"bed":[1,1],"well":[1,1],"lamp":[1,1],"bench":[1,1],"stall":[1,1],"anvil":[1,1],"dummy":[1,1],"cart":[1,1],"crates":[1,1],"barrel":[1,1],"garden":[2,1],"haypen":[2,2],"rubble":[1,1],"fire":[1,1],"planter":[1,1],"pumpkins":[1,1],"harvest":[1,1],"xmastree":[1,1],"gifts":[1,1],"snowman":[1,1],"bigtree":[2,3]},
    home: {"pillar":[1,1],"chest":[1,1],"rack":[1,1],"bunk":[1,1],"hearth":[1,1],"table":[1,1],"anvil":[1,1],"forge":[1,1],"rug":[1,1],"shelf":[1,1],"bookshelf":[1,1],"armour":[1,1],"crate":[1,1],"plant":[1,1],"barrel":[1,1],"bench":[1,1],"mat":[1,1],"anvil-icon":[1,1]},
    warcamp: {"tent_crimson":[2,2],"tent_crimson_burned":[2,2],"tent_charcoal":[2,2],"tent_charcoal_burned":[2,2],"tent_command":[3,2],"tent_command_burned":[3,2],"leanto":[2,2],"leanto_burned":[2,2],"palisade":[4,2],"palisade_burned":[4,2],"barricade":[2,2],"barricade_burned":[2,2],"supplies":[2,2],"supplies_burned":[2,2],"banner":[1,2],"banner_burned":[2,2],"skullpole":[1,2],"skullpole_burned":[1,2],"firering":[1,1],"brazier":[2,2],"rack":[1,1],"rack_burned":[1,1],"flame":[1,1]},
    outpost: {"hall_timber":[3,2],"hall_timber_ruin":[3,2],"store_timber":[2,2],"store_timber_ruin":[2,2],"tower_timber":[2,3],"tower_timber_ruin":[2,3],"gate_timber":[5,2],"gate_timber_ruin":[5,2],"palisade_3q":[4,4],"palisade_3q_broken":[4,4],"fence_rail_3q":[4,4],"fence_rail_gate":[1,1],"hall_stone":[3,2],"hall_stone_ruin":[3,2],"store_stone":[2,2],"store_stone_ruin":[2,2],"tower_stone_ruin":[1,2],"wall_stone_3q":[4,4],"wall_stone_3q_broken":[4,4],"forge":[2,2],"forge_ruin":[2,2],"hearth":[2,2],"hearth_ruin":[2,2],"banner_gold":[1,3],"banner_red":[1,3],"banner_bare":[1,3],"scorch":[2,2],"rooftiles":[2,2],"rubble_stone_small":[1,1],"rubble_brick_small":[1,1],"rubble_stone":[2,2],"rubble_brick":[2,2],"embers_small":[1,1],"cart_wrecked":[2,2],"barrel_broken":[2,1],"crate_broken":[2,1]}
  },
  snow: "_snow",
  ownOutline: ["ingredients","clumps","goods","flora","npcs","town","decor","home","homedecor","warband","warcamp","outpost","keep","landmark","skills","statusfx","passives"],
  inkMax: 40,
  inkShare: 0.25,
  variants: ["terrain","flora","npcs","town","decor","home","homedecor","blend","warband","warcamp","outpost","keep","landmark","arena","skills","statusfx","passives"],
  poses: ["slam","charge","cast","summon","pull","rite","gaze","toll","spear","door","shears","saber","reap","smash"],
  tileAnchored: ["flora","town","decor","home","homedecor","blend","skills","statusfx","passives"],
  clippedRim: ["town","decor"],
  litPanes: ["town"],
  unlit: ["ruinsmithy","ruininn","ruinhall"],
  paneInk: "#2d0d32",
  terrain: {"family":"terrain","side":16,"peaks":["mountain","snow_mountain","ash_mountain"],"peakSide":16,"sheet":"_tilesheet","sheetSide":64,"clear":["bridge_tilesheet","snow_bridge_tilesheet","ash_bridge_tilesheet","bridge_s2_tilesheet","bridge_s3_tilesheet","town_wall_3q_tilesheet","town_wall_3q_torch_tilesheet"]},
  blend: {"family":"blend","side":16}
};
