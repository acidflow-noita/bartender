// ============================================================================
// EXPORT SHORTCUTS - Keyboard shortcuts for a quick capture of the graph
// ============================================================================
// P         downloads the graph as a PNG
// Shift+P   copies the graph as a PNG to the clipboard
//
// Plain letters, no Ctrl/Alt/Meta: those belong to the browser (Ctrl+P prints, Ctrl+S saves...).
// The keys are ignored while typing in a field, and matched on the physical key (event.code),
// so they work whatever the keyboard layout.

export const EXPORT_SHORTCUT_LABELS = { download: "P", copy: "Shift+P" };

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTyping(target) {
  if (!target || target.nodeType !== 1) return false;
  return TYPING_TAGS.has(target.tagName) || target.isContentEditable || !!target.closest?.("[contenteditable='true']");
}

// Listens on `target` for the shortcuts above and runs them on `ui` (a UIController).
// Returns a function that removes the listener.
export function bindExportShortcuts(ui, target = document) {
  const onKeyDown = (event) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code !== "KeyP" || isTyping(event.target)) return;
    event.preventDefault();
    if (event.shiftKey) ui.copyGraph("png");
    else ui.exportGraph("png");
  };
  target.addEventListener("keydown", onKeyDown);
  return () => target.removeEventListener("keydown", onKeyDown);
}
