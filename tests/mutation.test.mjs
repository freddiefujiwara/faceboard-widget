import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Mutation probes: each entry breaks one constant/comparison in the
// client source and asserts the probe result flips. This pins that
// the suite would actually catch these regressions, not merely
// execute the lines. Scope: the mutations listed below only.
const source = readFileSync(
  new URL("../scriptable/FaceboardWidget.js", import.meta.url), "utf8");

function load(code) {
  const module = { exports: {} };
  new Function("module", "exports", code)(module, module.exports);
  return module.exports;
}
const original = load(source);
const board = { schema: 2, demo: true, objects: [
  { id: "bg", type: "rect", x: 0, y: 0, w: 10, h: 10 }] };
const launcher = (i) => ({ name: "L" + i, type: "web",
  url: "https://example.com/" + i, icon: "https://example.com/i.png" });
const gridFeed = (n, columns) => ({ version: 1, slots: [
  { type: "icon-grid", columns, launchers: Array.from({ length: n }, (_, i) => launcher(i)) }] });
const paletteFeed = (n) => ({ version: 1, slots: [{ type: "board", board,
  palette: { light: Object.fromEntries(Array.from({ length: n }, (_, i) =>
    ["#" + i.toString(16).padStart(6, "0"), "#FFFFFF"])) } }] });

const mutations = [
  ["palette cap 64", "Object.keys(map).length <= 64",
    "Object.keys(map).length <= 63", (W) => W.validFeed(paletteFeed(64))],
  ["slots cap 8", "feed.slots.length <= 8", "feed.slots.length <= 7",
    (W) => W.validFeed({ version: 1,
      slots: Array.from({ length: 8 }, () => ({ type: "text", text: "x" })) })],
  ["launchers cap 64", "list.length <= 64", "list.length <= 63",
    (W) => W.validFeed(gridFeed(64, 4))],
  ["columns cap 8", "columns <= 8", "columns <= 7",
    (W) => W.validFeed(gridFeed(8, 8))],
  ["Settings normalization", 'return "App-prefs:";', 'return "app-prefs:";',
    (W) => W.tapUrl({ type: "app", url: "prefs:root" })],
  ["theme system resolution", 'PALETTES[dark ? "dark" : "light"]',
    'PALETTES[dark ? "light" : "dark"]',
    (W) => W.paletteFor({ theme: "system" }, true).name],
  ["gridLines boolean check", 'typeof slot.gridLines === "boolean"',
    'typeof slot.gridLines !== "boolean"',
    (W) => W.validFeed({ version: 1, slots: [
      { type: "icon-grid", gridLines: false,
        launchers: [launcher(0)] }] })],
  ["fragment links via Loader", 'launcher.url.includes("#")',
    'launcher.url.includes("?")',
    (W) => W.tapUrl({ type: "web", url: "https://example.com/#magic" })],
  ["unknown-field rejection", '"version","theme","direction","widgetUrl","slots"',
    '"version","theme","direction","slots"',
    (W) => W.validFeed({ version: 1, widgetUrl: "https://example.com/",
      slots: [{ type: "text", text: "x" }] })],
  ["dangerous scheme rejection", '"javascript","file","data"',
    '"file","data"',
    (W) => W.validTarget("app", "javascript://x")],
];

test("client mutations are detected by probes", () => {
  for (const [name, from, to, probe] of mutations) {
    assert.ok(source.includes(from), name + ": mutation target exists");
    const mutant = load(source.replace(from, to));
    assert.notDeepEqual(probe(mutant), probe(original),
      name + ": probe must flip under mutation");
  }
});
