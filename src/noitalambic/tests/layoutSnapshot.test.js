import test from "node:test";
import assert from "node:assert/strict";

import { captureLayout, sanitizeLayout, resolveLayout, LAYOUT_VERSION } from "../graph/layoutSnapshot.js";

const nodes = [
  { id: "water", x: 500, y: 320.04, pinned: true },
  { id: "steam", x: 300, y: 100 },
  { id: "lost", x: NaN, y: 3 }, // never positioned: skipped
];

test("captureLayout stores positions relative to the center, rounded, with pins marked", () => {
  const layout = captureLayout({ nodes, transform: { k: 1, x: 0, y: 0 }, size: { width: 800, height: 600 } });
  assert.equal(layout.version, LAYOUT_VERSION);
  assert.deepEqual(layout.nodes, { water: [100, 20, 1], steam: [-100, -200] });
  assert.equal(layout.highlight, undefined);
  assert.equal(layout.selected, undefined);
});

test("highlight and selection are kept only for nodes that were saved", () => {
  const layout = captureLayout({
    nodes, transform: { k: 1, x: 0, y: 0 }, size: { width: 800, height: 600 },
    highlightId: "steam", selectedIds: new Set(["water", "gone"]),
  });
  assert.equal(layout.highlight, "steam");
  assert.deepEqual(layout.selected, ["water"]);
  assert.equal(captureLayout({ nodes, transform: { k: 1, x: 0, y: 0 }, size: { width: 800, height: 600 }, highlightId: "gone" }).highlight, undefined);
});

test("a saved layout comes back framed the same way in a graph area of another size", () => {
  const transform = { k: 2, x: -150, y: 40 };
  const layout = captureLayout({ nodes, transform, size: { width: 800, height: 600 } });

  const same = resolveLayout(layout, { width: 800, height: 600 });
  assert.deepEqual(same.positions.get("water"), { x: 500, y: 320, pinned: true });
  assert.deepEqual(same.transform, transform);

  // Wider/shorter area: the point under the center of the screen stays under the center.
  const other = resolveLayout(layout, { width: 1000, height: 500 });
  const screenOf = (size, positions, t, id) => {
    const p = positions.get(id);
    return [t.k * p.x + t.x - size.width / 2, t.k * p.y + t.y - size.height / 2];
  };
  const a = screenOf({ width: 800, height: 600 }, same.positions, same.transform, "steam");
  const b = screenOf({ width: 1000, height: 500 }, other.positions, other.transform, "steam");
  assert.deepEqual(b.map(Math.round), a.map(Math.round));
});

test("sanitizeLayout accepts what captureLayout produced, through JSON", () => {
  const layout = captureLayout({ nodes, transform: { k: 1.5, x: 3, y: 4 }, size: { width: 800, height: 600 }, highlightId: "water", selectedIds: ["steam"] });
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(layout))), layout);
});

test("sanitizeLayout rejects what is not a usable snapshot", () => {
  for (const bad of [null, undefined, 3, "x", [], {}, { version: 99, nodes: { a: [1, 2] } }, { version: 1 }, { version: 1, nodes: [] }, { version: 1, nodes: {} }, { version: 1, nodes: { a: "no" } }]) {
    assert.equal(sanitizeLayout(bad), null, JSON.stringify(bad));
  }
});

test("sanitizeLayout drops bad parts one by one and keeps the rest", () => {
  const clean = sanitizeLayout({
    version: 1,
    nodes: { ok: [1, 2], pinned: [3, 4, 1], bad: [1], nan: [NaN, 2], text: ["1", 2] },
    view: { k: -1, x: 0, y: 0 },
    highlight: "nan",
    selected: ["ok", "nan", 5, "pinned"],
  });
  assert.deepEqual(clean, { version: 1, nodes: { ok: [1, 2], pinned: [3, 4, 1] }, selected: ["ok", "pinned"] });
});

test("expanded tags (visible tag materials) are saved, and survive sanitizing", () => {
  const base = { nodes, transform: { k: 1, x: 0, y: 0 }, size: { width: 800, height: 600 } };
  assert.equal(captureLayout(base).expanded, undefined);
  const layout = captureLayout({ ...base, expandedIds: new Set(["water", "oil"]) });
  assert.deepEqual(layout.expanded, ["water", "oil"]);
  assert.deepEqual(sanitizeLayout(JSON.parse(JSON.stringify(layout))).expanded, ["water", "oil"]);
  assert.deepEqual(sanitizeLayout({ ...layout, expanded: ["a", 3, null] }).expanded, ["a"]);
});
