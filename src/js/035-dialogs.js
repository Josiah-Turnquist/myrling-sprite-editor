// ---------- dialogs ----------
// Every dialog is a .modal in the page and is named here once with what shuts it: its own
// close function, because some have a preview to take back first. Escape, a click outside
// the box and Tab going round inside it then work the same for all of them.
// (<dialog> would do much of this, but the oldest macOS the app runs on does not have it.)
const DIALOGS = {};
function dialog(id, shut) {
  DIALOGS[id] = shut;
  $(id).addEventListener('click', e => { if (e.target === $(id)) shut(); });
}
function dialogOpen(id) { return $(id).classList.contains('show'); }
function showDialog(id) { $(id).classList.add('show'); }
function hideDialog(id) { $(id).classList.remove('show'); }
// the id of the one that is up, or undefined
function openDialog() { return Object.keys(DIALOGS).find(dialogOpen); }

// Tab stays inside an open dialog, round and round, rather than wandering off into the
// panels behind the veil where nothing it lands on can be seen or pressed
window.addEventListener('keydown', e => {
  const id = openDialog();
  if (e.key !== 'Tab' || e.defaultPrevented || !id) return;
  const box = $(id).querySelector('.box');
  const all = Array.from(box.querySelectorAll(FOCUSABLE)).filter(n => !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null);
  if (!all.length) return;
  const at = document.activeElement, first = all[0], last = all[all.length - 1];
  if (!box.contains(at)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
});
