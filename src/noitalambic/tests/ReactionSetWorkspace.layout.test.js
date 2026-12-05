import test from "node:test";
import assert from "node:assert/strict";

import { EventBus } from "../core/EventBus.js";
import { ReactionSetWorkspace } from "../core/ReactionSetWorkspace.js";
import { InMemoryStorage } from "../core/ReactionSetManager.js";

const LAYOUT = { version: 1, nodes: { water: [10, 20], reaction_0: [-5, 4, 1] }, view: { k: 1, x: 0, y: 0 }, highlight: "water" };

function build() {
  const workspace = new ReactionSetWorkspace(new EventBus(), new InMemoryStorage());
  workspace.createSet(workspace.tree.rootId, { name: "A", reagents: ["water"] });
  workspace.layoutProvider = () => LAYOUT;
  return workspace;
}

test("a saved recipe carries the layout, and loading it hands the layout back once", () => {
  const workspace = build();
  workspace.saveNamedConfig("tuto");
  const saved = workspace._readSavedIndex().tuto.data;
  assert.deepEqual(saved.layout, LAYOUT);

  const other = new ReactionSetWorkspace(new EventBus(), workspace.storage);
  assert.equal(other.loadNamedConfig("tuto"), true);
  assert.deepEqual(other.takePendingLayout(), LAYOUT);
  assert.equal(other.takePendingLayout(), null, "taken once");
});

test("share links stay short: no layout in the URL parameter or in a plain serialize()", () => {
  const workspace = build();
  assert.equal("layout" in workspace.serialize(), false);
  const decoded = JSON.parse(workspace._base64Decode(workspace.encodeToURLParam()));
  assert.equal("layout" in decoded, false);
  assert.equal("layout" in workspace.serialize({ includeLayout: true }), true);
});

test("recipes without a layout (older ones) still load, with nothing pending", () => {
  const workspace = build();
  const data = workspace.serialize();
  workspace.pendingLayout = LAYOUT; // left over from an earlier load
  assert.equal(workspace.loadFromObject(data), true);
  assert.equal(workspace.takePendingLayout(), null);
});

test("a corrupted layout never prevents the sets from loading", () => {
  const workspace = build();
  const data = { ...workspace.serialize(), layout: { version: 1, nodes: "oops" } };
  assert.equal(workspace.loadFromObject(data), true);
  assert.equal(workspace.takePendingLayout(), null);
  assert.equal(workspace.manager.sets.length, 1);
});

test("no layout provider (classic mode) or an empty graph: nothing is stored", () => {
  const workspace = build();
  workspace.layoutProvider = null;
  assert.equal("layout" in workspace.serialize({ includeLayout: true }), false);
  workspace.layoutProvider = () => null;
  assert.equal("layout" in workspace.serialize({ includeLayout: true }), false);
});

test("reset drops a pending layout", () => {
  const workspace = build();
  workspace.loadFromObject(workspace.serialize({ includeLayout: true }));
  workspace.reset(true);
  assert.equal(workspace.takePendingLayout(), null);
});
