import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

async function setup() {
  const dom = new JSDOM(`<!doctype html><body><input id="field"><div contenteditable="true" id="edit"></div><div id="plain"></div></body>`, { url: "https://example.test/" });
  const { bindExportShortcuts } = await import("../ui/ExportShortcuts.js");
  const calls = [];
  const ui = { exportGraph: (format) => calls.push(["export", format]), copyGraph: (format) => calls.push(["copy", format]) };
  const unbind = bindExportShortcuts(ui, dom.window.document);
  const press = (target, init = {}) => {
    const event = new dom.window.KeyboardEvent("keydown", { code: "KeyP", key: "p", bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  return { dom, calls, unbind, press, el: (id) => dom.window.document.getElementById(id) };
}

test("P downloads a PNG, Shift+P copies it", async () => {
  const { calls, press, el } = await setup();
  const event = press(el("plain"));
  press(el("plain"), { shiftKey: true, key: "P" });
  assert.deepEqual(calls, [["export", "png"], ["copy", "png"]]);
  assert.equal(event.defaultPrevented, true);
});

test("it works whatever the layout: the physical key is what counts", async () => {
  const { calls, press, el } = await setup();
  press(el("plain"), { key: "ρ" });
  assert.deepEqual(calls, [["export", "png"]]);
});

test("ignored while typing, with Ctrl/Alt/Meta (browser shortcuts), on key repeat, or for other keys", async () => {
  const { calls, press, el } = await setup();
  press(el("field"));
  press(el("edit"));
  press(el("plain"), { ctrlKey: true });
  press(el("plain"), { altKey: true });
  press(el("plain"), { metaKey: true });
  press(el("plain"), { repeat: true });
  press(el("plain"), { code: "KeyO", key: "o" });
  assert.deepEqual(calls, []);
});

test("unbinding removes the listener", async () => {
  const { calls, press, el, unbind } = await setup();
  unbind();
  press(el("plain"));
  assert.deepEqual(calls, []);
});
