// last chance to write, for the tab that gets closed mid-stroke. WebKit sends no
// beforeunload when the Mac app loads the page again itself (Reload Now after an update),
// only pagehide, so both are heard; the second finds nothing waiting
window.addEventListener('beforeunload', lastWrite);
window.addEventListener('pagehide', lastWrite);

try { S.store.on = !!window.indexedDB; } catch (e) { S.store.on = false; }
if (!S.store.on) S.store.why = 'This browser has nowhere to keep it.';
redraw();
loadStore();

// the settings modal. The Mac menu bar's Settings item still calls showKeys, so the
// old door opens the new room.
function settingsOpen() { return $('settings').className === 'show'; }
function openSettings() { keyWait = null; drawKeys(); drawColours(); $('settings').className = 'show'; $('bSettingsClose').focus(); }
function closeSettings() { keyWait = null; drawKeys(); $('settings').className = ''; }
function showKeys() { openSettings(); }

// a small door for checking the tool from the outside
window.EDITOR = {
  S: S, spr: spr, redraw: redraw, frameCanvas: frameCanvas, colourList: colourList,
  countSoft: countSoft, openFiles: openFiles, makeSprite: makeSprite, selectSprite: selectSprite,
  saveState: saveState, openAi: openAi, deslopRead: deslopRead, deslopMake: deslopMake,
  undo: undo, redo: redo, commit: commit, blank: blank, checkSprite: checkSprite,
  cleanName: cleanName, saveStore: saveStore, loadStore: loadStore, flipFrame: flipFrame,
  nudge: nudge, exportNames: exportNames, STORE_KEY: STORE_KEY,
  saveOver: saveOver, canSaveOver: canSaveOver, saveAll: saveAll, handleFor: handleFor,
  copySel: copySel, pasteClip: pasteClip, snapEnd: snapEnd, setTool: setTool, setMirror: setMirror,
  showKeys: showKeys, drawPathBar: drawPathBar, moveFrame: moveFrame,
  moveSprite: moveSprite, deleteFrame: deleteFrame, duplicateFrame: duplicateFrame, duplicateSprite: duplicateSprite,
  pl: { generate: plGenerate, open: plOpen, hist: function () { return plHist; }, openGen: openGen },
  refs: function () { return REF_LIST; }, addRefSprite: addRefSprite, drawRefs: drawRefs,
  fitView: function () { fitZoom(); redraw(); },
  setBg: setBg, bgChoice: bgChoice, spray: spray, setPreviewMode: setPreviewMode, tilePitch: tilePitch, tileSeam: tileSeam,
  sheetOf: sheetOf, sheetCols: sheetCols, sheetRows: sheetRows, cellRect: cellRect, cellAt: cellAt, cellPixels: cellPixels, cellEmpty: cellEmpty,
  sheet: { set: setSheet, clear: clearSheet, split: splitSheet, add: addToSheet, addDialog: openAddToSheetModal,
           newSheet: newSheet, newDialog: openNewSheetModal, select: selectCell,
           copyCell: copyCell, pasteCell: pasteCell, clearCell: clearCell, dialog: openSheetModal,
           guess: guessCell, step: stepCell, cur: curCell, dupRight: dupCellRight },
  sheetPreview: { setCell: setSheetCell, board: function () { return spr().board; }, paintBoard: paintBoard, clearBoard: clearBoard,
                  fillBoard: fillBoard, roughJoin: roughJoin, curCell: curCell, cellPitch: cellPitch, boardIndexAt: boardIndexAt, cycleBoardSize: cycleBoardSize },
  image: { size: openSizeModal, resizeCanvas: resizeCanvas, byEdges: resizeByEdges, scale: scaleSprite, scaleImage: scaleImageOnly,
           crop: cropToSelection, trim: trimSprite, colours: openColModal, flipH: flipFrame, flipV: flipVertical, rotate: rotateSprite,
           sheet: openSheetModal, split: function () { openSplitModal(); }, add: function () { openAddToSheetModal(); } },
  showTab: showTab, RULE_DEFS: RULE_DEFS, rulesChanged: rulesChanged, closeSprite: closeSprite
};
// the Mac app's title bar and menus reach in here while a dialog may be up. The colours
// dialog has the sprite showing its change, so anything that edits puts that back first
['undo', 'redo'].forEach(function (k) {
  var f = window.EDITOR[k];
  window.EDITOR[k] = function () { closeColModal(); return f.apply(this, arguments); };
});
Object.keys(window.EDITOR.image).forEach(function (k) {
  var f = window.EDITOR.image[k];
  if (k !== 'colours') window.EDITOR.image[k] = function () { closeColModal(); return f.apply(this, arguments); };
});
