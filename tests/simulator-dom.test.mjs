import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// Executes simulator/simulator.js (the DOM glue) under a small
// DOM/canvas mock, so event wiring, rendering and status updates
// run in CI instead of only being string-matched. Real browser
// layout/painting remains a manual check.
const client = createRequire(import.meta.url)("../scriptable/FaceboardWidget.js");
let init;
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };

function harness({ search = "", scriptBehaviors = ["ok"], fetchImpl,
                   imageComplete = false } = {}) {
  const elements = {};
  const ctxCalls = [];
  const ctx = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "measureText") return (text) => ({ width: text.length * 10 });
      return (...args) => ctxCalls.push([prop, ...args]);
    },
    set: () => true,
  });
  const makeElement = (id) => ({
    id, value: "", textContent: "", className: "", width: 0, height: 0,
    listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    dispatch(type, event = {}) {
      return this.listeners[type]({ target: this, ...event });
    },
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 675, height: 1200 }),
  });
  for (const id of ["status", "themeOverride", "appearance", "layout",
      "resolved", "preview", "jsonEditor", "loadUrl", "feedUrl",
      "applyJson", "clickResult"]) elements[id] = makeElement(id);
  elements.appearance.value = "widget";
  elements.layout.value = "portrait";
  const behaviors = [...scriptBehaviors];
  const historyCalls = [];
  globalThis.document = {
    getElementById: (id) => elements[id],
    createElement: () => ({}),
    head: { appendChild(script) {
      const behavior = behaviors.shift() || "ok";
      if (behavior === "error") script.onerror();
      else {
        globalThis.window.module = behavior === "ok"
          ? { exports: client } : { exports: {} };
        script.onload();
      }
    } },
  };
  globalThis.window = {};
  globalThis.location = { search };
  globalThis.history = { replaceState: (...args) => historyCalls.push(args) };
  globalThis.fetch = fetchImpl || (async () => { throw new Error("no fetch"); });
  const images = [];
  globalThis.Image = class {
    constructor() {
      this.complete = imageComplete;
      this.naturalWidth = imageComplete ? 10 : 0;
      images.push(this);
    }
  };
  return { elements, ctxCalls, historyCalls, images,
    load: () => init() };
}

const allObjectsFeed = { version: 1, theme: "muted", slots: [
  { type: "board", url: "https://example.com/board", board: {
    schema: 2, demo: true, orientation: "landscape", objects: [
      { id: "r", type: "rect", x: 0, y: 0, w: 100, h: 50, color: "#112233", alpha: 0.5 },
      { id: "r2", type: "rect", x: 0, y: 60, w: 100, h: 50 },
      { id: "e", type: "ellipse", x: 0, y: 120, w: 80, h: 40, color: "#445566" },
      { id: "p", type: "polygon", x: 0, y: 180, w: 80, h: 40,
        points: [[0, 0], [1, 0], [0.5, 1]] },
      { id: "l", type: "line", x: 0, y: 240, w: 80, h: 40 },
      { id: "t1", type: "text", x: 0, y: 300, w: 50, h: 40, align: "center",
        text: "a very long centered label" },
      { id: "t2", type: "text", x: 0, y: 360, w: 200, h: 40, text: "left" },
      { id: "t3", type: "text", x: 0, y: 420, w: 200, h: 40 },
      { id: "i", type: "image", x: 0, y: 480, w: 40, h: 40,
        src: "data:image/png;base64,AAAA" },
    ] } },
  { type: "text", text: "hello" },
] };

test("simulator DOM: sample renders, controls and click work", async () => {
  const h = harness({ imageComplete: true });
  // First import runs the browser entry point against this harness.
  ({ init } = await import("../simulator/simulator.js"));
  await flush();
  const el = h.elements;
  assert.match(el.jsonEditor.value, /"version": 1/);
  assert.equal(el.preview.width, 675);
  assert.match(el.resolved.textContent, /theme: system/);
  assert.ok(h.ctxCalls.some(([name]) => name === "fillRect"));
  assert.ok(h.ctxCalls.some(([name]) => name === "drawImage"));

  // Empty URL is rejected in place.
  el.feedUrl.value = "  ";
  el.loadUrl.dispatch("click");
  assert.match(el.status.textContent, /URLを入力/);
  assert.equal(el.status.className, "error");

  // URL load success updates editor, history and preview.
  globalThis.fetch = async () => ({ ok: true, json: async () => allObjectsFeed });
  el.feedUrl.value = "https://example.com/feed.json";
  el.loadUrl.dispatch("click"); await flush();
  assert.match(el.jsonEditor.value, /muted/);
  assert.equal(h.historyCalls.length, 1);
  assert.match(el.resolved.textContent, /dimあり/);
  for (const name of ["ellipse", "closePath", "stroke", "fillText"]) {
    assert.ok(h.ctxCalls.some(([n]) => n === name), name);
  }

  // URL load failure shows the core error message.
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  el.loadUrl.dispatch("click"); await flush();
  assert.match(el.status.textContent, /CORS/);

  // JSON editor: parse error, invalid feed, then a valid feed.
  el.jsonEditor.value = "{nope";
  el.applyJson.dispatch("click");
  assert.match(el.status.textContent, /JSONとして読めません/);
  el.jsonEditor.value = JSON.stringify({ version: 2, slots: [] });
  el.applyJson.dispatch("click");
  assert.match(el.status.textContent, /検証で弾かれる/);
  assert.equal(el.resolved.textContent, "");
  el.jsonEditor.value = JSON.stringify({ version: 1,
    slots: [{ type: "text", text: "x".repeat(201) }] });
  el.applyJson.dispatch("click");
  assert.equal(el.status.textContent, "検証で弾かれる配信です。");
  el.jsonEditor.value = JSON.stringify(allObjectsFeed);
  el.applyJson.dispatch("click");
  assert.equal(el.status.textContent, "");

  // Theme override, appearance and layout changes re-render.
  el.themeOverride.value = "light";
  el.themeOverride.dispatch("change");
  assert.match(el.resolved.textContent, /theme: light/);
  el.themeOverride.value = "";
  el.appearance.value = "app-light";
  el.appearance.dispatch("change");
  el.layout.value = "landscape";
  el.layout.dispatch("change");
  assert.equal(el.preview.width, 1200);
  el.layout.value = "large";
  el.layout.dispatch("change");
  assert.equal(el.preview.height, 1000);
  el.layout.value = "portrait";
  el.layout.dispatch("change");

  // Preview click: board slot hit, then text slot without a URL.
  el.preview.dispatch("click", { clientX: 10, clientY: 10 });
  assert.match(el.clickResult.textContent, /タップ先: board slot/);
  el.preview.dispatch("click", { clientX: 10, clientY: 1190 });
  assert.match(el.clickResult.textContent, /タップ先はありません/);
});

test("simulator DOM: ?feed= loads on open; bad feed value falls back", async () => {
  const feed = { version: 1, slots: [{ type: "text", text: "from url" }] };
  const h = harness({
    search: "?feed=" + encodeURIComponent("https://example.com/f.json"),
    fetchImpl: async () => ({ ok: true, json: async () => feed }),
  });
  await h.load(); await flush();
  assert.equal(h.elements.feedUrl.value, "https://example.com/f.json");
  assert.match(h.elements.jsonEditor.value, /from url/);

  const bad = harness({ search: "?feed=javascript%3Aalert(1)" });
  await bad.load(); await flush();
  assert.match(bad.elements.status.textContent, /URLとして読めません/);
  assert.match(bad.elements.jsonEditor.value, /"version": 1/);
});

test("simulator DOM: client script fallback paths", async () => {
  const retry = harness({ scriptBehaviors: ["error", "ok"] });
  await retry.load(); await flush();
  assert.match(retry.elements.jsonEditor.value, /"version": 1/);

  const emptyFirst = harness({ scriptBehaviors: ["empty", "ok"] });
  await emptyFirst.load(); await flush();
  assert.match(emptyFirst.elements.jsonEditor.value, /"version": 1/);

  const dead = harness({ scriptBehaviors: ["error", "empty"] });
  await dead.load(); await flush();
  assert.match(dead.elements.status.textContent, /読み込めませんでした/);
  assert.equal(dead.elements.status.className, "error");
});

test("simulator DOM: interactions before the first feed arrives", async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const h = harness({
    search: "?feed=" + encodeURIComponent("https://example.com/f.json"),
    fetchImpl: () => pending,
  });
  const loading = h.load();
  await flush();
  // No feed yet: render and preview click are no-ops, not errors.
  h.elements.themeOverride.dispatch("change");
  h.elements.preview.dispatch("click", { clientX: 1, clientY: 1 });
  assert.equal(h.elements.clickResult.textContent, "");
  release({ ok: true, json: async () => (
    { version: 1, slots: [{ type: "text", text: "late" }] }) });
  await loading; await flush();
  assert.match(h.elements.jsonEditor.value, /late/);
});

test("simulator DOM: icon load triggers a re-render", async () => {
  const h = harness({ imageComplete: false });
  await h.load(); await flush();
  const before = h.ctxCalls.length;
  assert.ok(h.images.length > 0);
  for (const image of h.images) image.onload();
  assert.ok(h.ctxCalls.length > before);
});
