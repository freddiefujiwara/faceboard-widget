import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import { feedDiagnostics, sampleFeeds } from "../simulator/simulator-core.js";

const client = createRequire(import.meta.url)("../scriptable/FaceboardWidget.js");
const board = { schema: 2, demo: true, orientation: "landscape",
  objects: [{ id: "bg", type: "rect", x: 0, y: 0, w: 1200, h: 675, color: "#FFFFFF" }] };
const launcher = { name: "Alpha", type: "web", url: "https://example.com/a",
  icon: "https://example.com/a.png" };
const valid = () => ({ version: 1, theme: "system", direction: "vertical",
  widgetUrl: "https://example.com/", slots: [
    { type: "board", board, url: "https://example.com/b", weight: 1,
      palette: { light: {}, dark: {} } },
    { type: "icon-grid", launchers: [{ ...launcher }], columns: 4,
      gridLines: false, weight: 1 },
    { type: "text-grid", launchers: [{ name: "B", type: "app", url: "chatgpt://" }],
      columns: 2, gridLines: true },
    { type: "text", text: "hi", url: "prefs:root" },
  ] });

test("known feed shapes still validate, including samples and protocol sample", () => {
  assert.equal(client.validFeed(valid()), true);
  for (const feed of Object.values(sampleFeeds())) {
    assert.equal(client.validFeed(feed), true);
  }
  const sample = JSON.parse(readFileSync(
    new URL("../protocol/sample.json", import.meta.url), "utf8"));
  assert.equal(client.validFeed(sample), true);
});

test("unknown fields reject the whole feed at every level", () => {
  const cases = [];
  const top = valid(); top.weigth = 1; cases.push(top);
  const legacyFree = valid(); legacyFree.extra = {}; cases.push(legacyFree);
  const slot = valid(); slot.slots[0].gridLine = false; cases.push(slot);
  const grid = valid(); grid.slots[1].column = 4; cases.push(grid);
  const text = valid(); text.slots[3].launchers = []; cases.push(text);
  const cell = valid(); cell.slots[1].launchers[0].colour = "red"; cases.push(cell);
  for (const feed of cases) assert.equal(client.validFeed(feed), false);
});

test("simulator diagnostics name unknown fields", () => {
  const feed = valid();
  feed.bogus = 1;
  feed.slots[1].gridLine = false;
  feed.slots[1].launchers[0].bogus = 1;
  feed.slots.push(null);
  feed.slots.push({ type: "mystery", bogus: 1 });
  feed.slots[2].launchers.push(null);
  const notes = feedDiagnostics(feed).join("\n");
  assert.match(notes, /未知のトップレベル項目 bogus/);
  assert.match(notes, /slots\[1\] の未知の項目 gridLine/);
  assert.match(notes, /launcher の未知の項目 bogus/);
  assert.deepEqual(feedDiagnostics(valid()), []);
});
