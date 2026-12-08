// ============================================================================
// LAYOUT SNAPSHOT - What a saved recipe remembers about how its graph looked
// ============================================================================
// A snapshot is plain JSON: where every node sat, which ones were pinned, how the view was
// zoomed/panned, which node was highlighted and which ones were selected.
//
//   { version: 1,
//     nodes: { "<node id>": [x, y] | [x, y, 1] },   // trailing 1 = pinned on purpose
//     view: { k, x, y },                             // d3 zoom transform
//     highlight: "<node id>",                        // optional
//     selected: ["<node id>", ...],                // optional
//     expanded: ["<material id>", ...] }            // optional: tag materials shown (tags expanded)
//
// Coordinates are stored relative to the CENTER of the graph area, not to its top-left corner:
// the force layout is centered on the container, so the same recipe reopened in a window of
// another size still comes out framed the same way (instead of shifted by the size difference).
//
// Pure functions, no DOM: see GraphRenderer.captureLayout() / render() for the plumbing.

export const LAYOUT_VERSION = 1;

const round = (value) => Math.round(value * 10) / 10;
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

// nodes: simulation nodes {id, x, y, pinned}; transform: {k, x, y}; size: {width, height}.
export function captureLayout({ nodes, transform, size, highlightId = null, selectedIds = [], expandedIds = [] }) {
  const cx = size.width / 2;
  const cy = size.height / 2;
  const k = transform.k;

  const saved = {};
  nodes.forEach((node) => {
    if (!isNumber(node.x) || !isNumber(node.y)) return;
    const entry = [round(node.x - cx), round(node.y - cy)];
    if (node.pinned) entry.push(1);
    saved[node.id] = entry;
  });

  const layout = {
    version: LAYOUT_VERSION,
    nodes: saved,
    // screen = k * point + t, with points measured from the center: t' = t + (k - 1) * c.
    view: { k: round(k * 1000) / 1000, x: round(transform.x + (k - 1) * cx), y: round(transform.y + (k - 1) * cy) },
  };
  if (highlightId && saved[highlightId]) layout.highlight = highlightId;
  const selected = [...selectedIds].filter((id) => saved[id]);
  if (selected.length > 0) layout.selected = selected;
  // Not filtered on saved nodes: it is what decides which nodes exist.
  const expanded = [...expandedIds];
  if (expanded.length > 0) layout.expanded = expanded;
  return layout;
}

// Validates untrusted input (a file, localStorage, a link) and returns a clean snapshot, or null
// when there is nothing usable. Bad entries are dropped one by one rather than failing the lot.
export function sanitizeLayout(raw) {
  if (!raw || typeof raw !== "object" || raw.version !== LAYOUT_VERSION) return null;
  if (!raw.nodes || typeof raw.nodes !== "object" || Array.isArray(raw.nodes)) return null;

  const nodes = {};
  Object.entries(raw.nodes).forEach(([id, entry]) => {
    if (!Array.isArray(entry) || !isNumber(entry[0]) || !isNumber(entry[1])) return;
    nodes[id] = entry[2] ? [entry[0], entry[1], 1] : [entry[0], entry[1]];
  });
  if (Object.keys(nodes).length === 0) return null;

  const layout = { version: LAYOUT_VERSION, nodes };
  const view = raw.view;
  if (view && isNumber(view.k) && view.k > 0 && isNumber(view.x) && isNumber(view.y)) {
    layout.view = { k: view.k, x: view.x, y: view.y };
  }
  if (typeof raw.highlight === "string" && nodes[raw.highlight]) layout.highlight = raw.highlight;
  if (Array.isArray(raw.selected)) {
    const selected = raw.selected.filter((id) => typeof id === "string" && nodes[id]);
    if (selected.length > 0) layout.selected = selected;
  }
  if (Array.isArray(raw.expanded)) {
    const expanded = raw.expanded.filter((id) => typeof id === "string");
    if (expanded.length > 0) layout.expanded = expanded;
  }
  return layout;
}

// Absolute positions and zoom transform for a graph area of `size`, from a sanitized snapshot.
// -> {positions: Map<id, {x, y, pinned}>, transform: {k, x, y} | null}
export function resolveLayout(layout, size) {
  const cx = size.width / 2;
  const cy = size.height / 2;
  const positions = new Map(
    Object.entries(layout.nodes).map(([id, [x, y, pinned]]) => [id, { x: x + cx, y: y + cy, pinned: !!pinned }]),
  );
  const { view } = layout;
  const transform = view ? { k: view.k, x: view.x - (view.k - 1) * cx, y: view.y - (view.k - 1) * cy } : null;
  return { positions, transform };
}
