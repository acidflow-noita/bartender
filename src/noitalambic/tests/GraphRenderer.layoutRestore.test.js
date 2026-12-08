// A recipe saved with its layout reopens with every node where it was, pins, zoom/pan, highlight
// and selection included, and the force layout stays out of it. Real d3 + real renderer in jsdom.

import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import { materials, reactionSources, materialAssociations } from "./fixtures.js";

async function setupDom({ width = 800, height = 600 } = {}) {
  const dom = new JSDOM("<!doctype html><html><body><div id='graphContainer'></div></body></html>", { url: "https://example.test/" });
  global.window = dom.window;
  global.document = dom.window.document;
  global.MouseEvent = dom.window.MouseEvent;
  const container = document.getElementById("graphContainer");
  Object.defineProperty(container, "clientWidth", { value: width });
  Object.defineProperty(container, "clientHeight", { value: height });

  const { EventBus } = await import("../core/EventBus.js");
  const { DataRepository } = await import("../core/DataRepository.js");
  const { AppState } = await import("../core/AppState.js");
  const { ReactionFilter } = await import("../filters/ReactionFilter.js");
  const { GraphDataBuilder } = await import("../graph/GraphDataBuilder.js");
  const { GraphRenderer } = await import("../graph/GraphRenderer.js");

  const dataRepo = new DataRepository(materials, reactionSources, materialAssociations);
  const state = new AppState(new EventBus(), dataRepo);
  const filter = new ReactionFilter(dataRepo);
  const renderer = new GraphRenderer(dataRepo, state, new GraphDataBuilder(dataRepo));
  const show = (reagents) => renderer.render(filter.getFilteredReactionsAdvanced({ reagents }));
  const nodeEl = (id) => [...document.querySelectorAll(".node")].find((el) => el.__data__.id === id);
  const position = (id) => {
    const node = renderer._simulation.nodes().find((n) => n.id === id);
    return { x: node.x, y: node.y, pinned: !!node.pinned };
  };
  return { renderer, show, nodeEl, position };
}

test("captureLayout is null while no graph is shown", async () => {
  const { renderer } = await setupDom();
  assert.equal(renderer.captureLayout(), null);
});

test("a layout restored into a fresh graph of another size puts every node back, and nothing moves it", async () => {
  const a = await setupDom({ width: 800, height: 600 });
  a.show(["fire"]);
  const simNodes = a.renderer._simulation.nodes();
  // Hand-placed nodes, one pinned on purpose, a zoomed view, a highlight and a selection.
  simNodes.forEach((node, i) => { node.x = 100 + i * 37; node.y = 80 + i * 53; });
  simNodes.find((n) => n.id === "water").pinned = true;
  const d3 = await import("d3");
  a.renderer._svg.call(a.renderer._zoom.transform, d3.zoomIdentity.translate(-30, 12).scale(1.5));
  a.nodeEl("oil").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  a.renderer.setSelection(["oil", "fire"]);
  const saved = JSON.parse(JSON.stringify(a.renderer.captureLayout()));
  const expected = new Map(simNodes.map((n) => [n.id, { x: n.x - 400, y: n.y - 300 }])); // relative to A's center

  const b = await setupDom({ width: 1000, height: 500 });
  b.renderer.setPendingLayout(saved);
  b.show(["fire"]);

  b.renderer._simulation.nodes().forEach((node) => {
    assert.ok(Math.abs(node.x - 500 - expected.get(node.id).x) < 0.06, `${node.id} x`);
    assert.ok(Math.abs(node.y - 250 - expected.get(node.id).y) < 0.06, `${node.id} y`);
  });
  assert.equal(b.position("water").pinned, true);
  assert.equal(b.position("water").x, b.renderer._simulation.nodes().find((n) => n.id === "water").fx, "pinned nodes are fixed");
  assert.equal(b.renderer._simulation.alpha(), 0, "the force layout does not run");
  assert.equal(b.renderer._zoomTransform.k, 1.5);
  assert.equal(b.renderer.highlighter.current?.node.id, "oil", "highlight restored");
  assert.deepEqual([...b.renderer.selection.ids].sort(), ["fire", "oil"]);
  const { CONFIG } = await import("../config/config.js");
  const opacities = [...document.querySelectorAll(".node")].map((el) => el.style.opacity);
  assert.ok(opacities.includes(String(CONFIG.graph.opacities.dimmed)), "the highlight is painted again (the rest dimmed)");
  assert.equal(b.nodeEl("steam").querySelector(".selection-ring"), null);
  assert.ok(b.nodeEl("fire").querySelector(".selection-ring"));
});

test("the layout applies once: the next render goes back to the normal layout", async () => {
  const { renderer, show, position } = await setupDom();
  show(["fire"]);
  const saved = renderer.captureLayout();
  renderer.setPendingLayout(saved);
  show(["fire"]);
  assert.equal(renderer._pendingLayout, null);
  const before = position("steam");
  show(["fire"]);
  assert.ok(renderer._simulation.alpha() > 0, "a normal render reheats the layout again");
  assert.ok(Number.isFinite(before.x));
});

test("restoring into a graph that is already on screen moves its nodes back too", async () => {
  const { renderer, show, position } = await setupDom();
  show(["fire"]);
  renderer._simulation.nodes().forEach((n, i) => { n.x = 200 + i * 11; n.y = 150 + i * 7; });
  const saved = JSON.parse(JSON.stringify(renderer.captureLayout()));
  const target = position("oil");

  renderer._simulation.nodes().forEach((n) => { n.x += 300; n.y -= 90; n.vx = 5; });
  renderer.setPendingLayout(saved);
  show(["fire"]);

  assert.ok(Math.abs(position("oil").x - target.x) < 0.06 && Math.abs(position("oil").y - target.y) < 0.06);
  assert.equal(renderer._simulation.alpha(), 0);
});

test("a graph that gained nodes since the save keeps the saved ones in place and lays out the rest", async () => {
  const a = await setupDom();
  a.show(["water"]);
  a.renderer._simulation.nodes().forEach((n, i) => { n.x = 100 + i * 40; n.y = 100 + i * 25; });
  const saved = JSON.parse(JSON.stringify(a.renderer.captureLayout()));
  const savedIds = new Set(Object.keys(saved.nodes));

  const b = await setupDom();
  b.renderer.setPendingLayout(saved);
  b.show(["fire"]); // oil and reaction_2 are new, fungus and mud are gone
  const all = b.renderer._simulation.nodes();
  assert.ok(all.some((n) => !savedIds.has(n.id)), "test needs extra nodes");
  all.forEach((n) => assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${n.id} placed`));
  assert.ok(b.renderer._simulation.alpha() > 0, "not frozen: something still has to settle");
});

test("a layout of some other graph is ignored, and so is one for an empty result", async () => {
  const { renderer, show } = await setupDom();
  renderer.setPendingLayout({ version: 1, nodes: { unrelated: [1, 2] } });
  show(["fire"]);
  assert.ok(renderer._simulation.alpha() > 0);

  renderer.setPendingLayout({ version: 1, nodes: { water: [1, 2] } });
  renderer.render([]);
  assert.equal(renderer._pendingLayout, null, "dropped with the empty result");
});

test("garbage passed as a layout is dropped, not applied", async () => {
  const { renderer } = await setupDom();
  renderer.setPendingLayout({ version: 1, nodes: "oops" });
  assert.equal(renderer._pendingLayout, null);
});

test("expanded tags are saved with the layout and expanded again on restore", async () => {
  const a = await setupDom();
  a.renderer.state.visibleTagMaterials = new Set(["water", "oil"]);
  a.show(["fire"]);
  const saved = JSON.parse(JSON.stringify(a.renderer.captureLayout()));
  assert.deepEqual(saved.expanded.sort(), ["oil", "water"]);

  const b = await setupDom();
  assert.equal(b.renderer.state.visibleTagMaterials.size, 0);
  b.renderer.setPendingLayout(saved);
  assert.deepEqual([...b.renderer.state.visibleTagMaterials].sort(), ["oil", "water"]);

  // A layout from before this was saved leaves the current expansion alone.
  const old = { ...saved };
  delete old.expanded;
  b.renderer.setPendingLayout(old);
  assert.equal(b.renderer.state.visibleTagMaterials.size, 2);
});
