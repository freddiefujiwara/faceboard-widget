import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import {
  feedUrlFromSearch, searchWithFeed, patternForMinutes,
  minutesFromTimeText, parseFeedText, loadFeedFromUrl,
  feedDiagnostics, tapTargets, hitTarget, sampleFeeds,
} from "../simulator/simulator-core.js";

const require = createRequire(import.meta.url);
// The client is a Scriptable script; requiring it here is how the
// existing widget tests load it. The simulator uses the same
// functions in the browser, so these tests pin the shared logic.
const client = require("../scriptable/FaceboardWidget.js");

test("feedUrlFromSearch reads ?feed= and rejects non-URLs", () => {
  assert.equal(feedUrlFromSearch(""), null);
  assert.equal(feedUrlFromSearch("?other=1"), null);
  assert.equal(
    feedUrlFromSearch("?feed=" + encodeURIComponent("https://example.com/feed.json")),
    "https://example.com/feed.json");
  assert.equal(
    feedUrlFromSearch("?feed=" + encodeURIComponent("http://localhost:8000/feed.json")),
    "http://localhost:8000/feed.json");
  assert.equal(feedUrlFromSearch("?feed=not-a-url"), null);
  assert.equal(
    feedUrlFromSearch("?feed=" + encodeURIComponent("javascript:alert(1)")), null);
});

test("searchWithFeed sets and clears the feed parameter", () => {
  assert.equal(searchWithFeed("", "https://example.com/f.json"),
    "?feed=https%3A%2F%2Fexample.com%2Ff.json");
  assert.equal(searchWithFeed("?feed=old&x=1", "https://example.com/f.json"),
    "?feed=https%3A%2F%2Fexample.com%2Ff.json&x=1");
  assert.equal(searchWithFeed("?feed=old", ""), "");
  assert.equal(searchWithFeed("?feed=old&x=1", null), "?x=1");
});

test("patternForMinutes matches the generator time bands", () => {
  const at = (h, m) => patternForMinutes(h * 60 + m);
  assert.equal(at(21, 59), "normal");
  assert.equal(at(22, 0), "night");
  assert.equal(at(23, 59), "night");
  assert.equal(at(0, 0), "night");
  assert.equal(at(3, 59), "night");
  assert.equal(at(4, 0), "normal");
  assert.equal(at(6, 59), "normal");
  assert.equal(at(7, 0), "morning");
  assert.equal(at(7, 59), "morning");
  assert.equal(at(8, 0), "normal");
});

test("minutesFromTimeText parses HH:MM only", () => {
  assert.equal(minutesFromTimeText("7:05"), 425);
  assert.equal(minutesFromTimeText("23:59"), 1439);
  assert.equal(minutesFromTimeText("24:00"), null);
  assert.equal(minutesFromTimeText("12:60"), null);
  assert.equal(minutesFromTimeText("noon"), null);
  assert.equal(minutesFromTimeText(""), null);
  assert.equal(minutesFromTimeText(undefined), null);
});

test("parseFeedText reports JSON errors", () => {
  assert.deepEqual(parseFeedText('{"version":1}'), { feed: { version: 1 }, error: null });
  const bad = parseFeedText("{nope");
  assert.equal(bad.feed, null);
  assert.match(bad.error, /JSON/);
});

test("loadFeedFromUrl returns JSON and explains failures", async () => {
  const ok = await loadFeedFromUrl("https://example.com/f.json", async (url, options) => {
    assert.equal(url, "https://example.com/f.json");
    assert.deepEqual(options, { cache: "no-store" });
    return { ok: true, json: async () => ({ version: 1 }) };
  });
  assert.deepEqual(ok, { version: 1 });

  await assert.rejects(
    loadFeedFromUrl("https://example.com/f.json", async () => {
      throw new TypeError("Failed to fetch");
    }),
    /CORS/);
  await assert.rejects(
    loadFeedFromUrl("https://example.com/f.json", async () => ({ ok: false, status: 404 })),
    /HTTP 404/);
  await assert.rejects(
    loadFeedFromUrl("https://example.com/f.json", async () => ({
      ok: true,
      json: async () => { throw new Error("bad json"); },
    })),
    /JSONではありません/);
});

test("feedDiagnostics explains common rejections", () => {
  assert.deepEqual(feedDiagnostics(null), ["JSONオブジェクトではありません。"]);
  assert.deepEqual(feedDiagnostics("text"), ["JSONオブジェクトではありません。"]);
  assert.deepEqual(feedDiagnostics(sampleFeeds().normal), []);
  const notes = feedDiagnostics({
    version: 2, theme: "neon", direction: "diagonal",
    board: {}, launchers: [], mode: "grid", columns: 4, palette: {},
    boardUrl: "https://example.com/",
    slots: "nope",
  });
  assert.equal(notes.length, 10);
  const slotNotes = feedDiagnostics({
    version: 1,
    slots: [
      { type: "mystery" },
      { type: "text", text: "hi", palette: {}, gridLines: false },
      { type: "icon-grid", launchers: [], url: "https://example.com/" },
      null,
    ],
  });
  assert.equal(slotNotes.length, 5);
  assert.deepEqual(feedDiagnostics({ version: 1, slots: [] }),
    ["slots は1〜8件の配列が必要です。"]);
});

test("sample feeds are valid under the client validator", () => {
  const samples = sampleFeeds();
  for (const [name, feed] of Object.entries(samples)) {
    assert.equal(client.validFeed(feed), true, name);
  }
  // Samples only use dummy URLs, never a personal domain.
  const urls = JSON.stringify(samples).match(/https:\/\/[^" ]+/g) || [];
  for (const url of urls) {
    assert.ok(
      url.startsWith("https://example.com/") ||
        url.startsWith("https://github.githubassets.com/"),
      url,
    );
  }
});

test("samples compose under every theme and appearance", () => {
  const layout = { canvas: { w: 675, h: 1200 } };
  for (const feed of Object.values(sampleFeeds())) {
    for (const theme of ["system", "light", "dark", "muted"]) {
      for (const dark of [true, false]) {
        const icons = [];
        for (const slot of feed.slots) {
          if (slot.type === "icon-grid") {
            for (const launcher of slot.launchers) icons.push({});
          }
        }
        const composed = client.composeSlots({ ...feed, theme }, layout, icons, dark);
        assert.ok(composed.board.objects.length > 1);
        assert.equal(composed.regions.length, feed.slots.length);
      }
    }
  }
  // Widget appearance fallback: system + dark gives the dark palette.
  const night = sampleFeeds().night;
  assert.equal(client.paletteFor(night, true).name, "dark");
  assert.equal(client.paletteFor(night, false).name, "light");
  assert.equal(client.paletteFor({ ...night, theme: "muted" }, false).name, "muted");
});

test("tapTargets lists slot, cell and widget targets with effective URLs", () => {
  const samples = sampleFeeds();
  const morning = tapTargets(samples.morning, client);
  assert.deepEqual(morning.map((t) => t.effectiveUrl), ["App-prefs:", "App-prefs:"]);

  const normal = tapTargets(samples.normal, client);
  assert.equal(normal.length, 1 + 16 + 1);
  assert.equal(normal[0].feedUrl, "https://example.com/board");
  // HTTPS slot links go through the Loader in the client.
  assert.match(normal[0].effectiveUrl, /FaceboardWidgetLoader/);
  assert.match(normal.at(-1).label, /設定されません/);

  const noTargets = tapTargets(
    { version: 1, slots: [{ type: "text", text: "hi" }], widgetUrl: "https://example.com/" },
    client);
  assert.deepEqual(noTargets, [{
    label: "widgetUrl（全体タップ先）",
    feedUrl: "https://example.com/",
    effectiveUrl: "https://example.com/",
  }]);
  assert.deepEqual(
    tapTargets({ version: 1, slots: [{ type: "text", text: "hi" }] }, client), []);
});

test("hitTarget resolves cells, slots and empty space", () => {
  const layout = { canvas: { w: 675, h: 1200 } };
  const normal = sampleFeeds().normal;
  const icons = normal.slots[1].launchers.map(() => ({}));
  const { regions } = client.composeSlots(normal, layout, icons, true);
  // Board slot occupies the top 430/1200 of the height.
  const boardHit = hitTarget(normal, regions, 10, 10, client);
  assert.equal(boardHit.feedUrl, "https://example.com/board");
  // First grid cell starts below the board region.
  const cellHit = hitTarget(normal, regions, 10, 500, client);
  assert.equal(cellHit.label, "Alpha");
  assert.equal(hitTarget(normal, regions, 700, 10, client), null);
  assert.equal(hitTarget(normal, regions, -1, 10, client), null);
  assert.equal(hitTarget(normal, regions, 10, -1, client), null);
  assert.equal(hitTarget(normal, regions, 10, 1200, client), null);

  const textFeed = {
    version: 1,
    slots: [{ type: "text-grid", columns: 2, launchers: [
      { name: "One", type: "web", url: "https://example.com/one" },
    ] }],
  };
  const textRegions = client.composeSlots(textFeed, layout, [], true).regions;
  assert.equal(hitTarget(textFeed, textRegions, 10, 10, client).label, "One");
  // Empty cell in the last row has no target.
  assert.equal(hitTarget(textFeed, textRegions, 600, 600, client), null);

  const defaultCols = {
    version: 1,
    slots: [{ type: "text-grid", launchers: [
      { name: "One", type: "web", url: "https://example.com/one" },
      { name: "Two", type: "web", url: "https://example.com/two" },
    ] }],
  };
  const defaultRegions = client.composeSlots(defaultCols, layout, [], true).regions;
  assert.equal(hitTarget(defaultCols, defaultRegions, 200, 10, client).label, "Two");

  const plainText = { version: 1, slots: [{ type: "text", text: "hi" }] };
  const plainRegions = client.composeSlots(plainText, layout, [], true).regions;
  assert.equal(hitTarget(plainText, plainRegions, 10, 10, client), null);
});

test("simulator page explains itself briefly and always shows the details", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../simulator/index.html", import.meta.url), "utf8");
  const at = (needle) => {
    const index = html.indexOf(needle);
    assert.notEqual(index, -1, needle);
    return index;
  };
  // Title and one-line usage, then URL input, preview, and the
  // details shown as-is (no folding).
  assert.ok(at("<h1>faceboard-widget シミュレータ</h1>") < at('id="feedUrl"'));
  assert.ok(html.includes(
    "配信JSONを読み込むと、ウィジェットの見た目をそのまま確認できます。"));
  assert.ok(at('id="feedUrl"') < at('id="preview"'));
  assert.ok(at('id="preview"') < at('class="details"'));
  assert.doesNotMatch(html, /<details|<summary/);
  // Every auxiliary control lives in the always-visible details.
  for (const id of ["themeOverride", "appearance", "layout",
    "jsonEditor", "applyJson", "resolved"]) {
    assert.ok(at(`id="${id}"`) > at('class="details"'), id);
  }
  // Each item carries a short explanation.
  for (const help of [
    "読み込むと下のプレビューに反映されます。",
    "タップすると、その場所のタップ先を1行表示します（開きません）。",
    "配信のthemeを上書きして配色を確認します。",
    "ウィジェット内はdark固定です。",
    "ウィジェットの形状を切り替えます。",
    "解決配色は、実際に使われる背景・文字・区切りの色です。",
    "現在の配信JSONです。貼り替え・編集して「反映」でプレビューを更新できます。",
  ]) {
    assert.ok(html.includes(help), help);
  }
  // One editable JSON field replaces the paste box and the read-only
  // current-JSON view; the time-band/sample UI and the tap-target
  // list are gone (tapping the preview still shows one target).
  assert.equal(html.match(/<textarea/g).length, 1);
  for (const gone of ["simTime", "loadPatternSample", "patternLabel",
    "data-sample", 'id="paste"', "loadPaste", 'id="targets"', "jsonView",
    "JSON貼り付け", "時間帯", "その時間帯のサンプル"]) {
    assert.ok(!html.includes(gone), gone);
  }
  // One short note line; no long CORS/token explanation on the page.
  assert.equal(html.match(/class="note"/g).length, 2);
  assert.doesNotMatch(html, /Access-Control-Allow-Origin|アドレスバー/);
  // Styling follows the faceboard product page: grayish-blue tokens,
  // Japanese sans stack, pill buttons and the soft card shadow.
  for (const token of ["--ink: #123449", "--deep: #314D60", "--muted: #526D7D",
    "--soft: #6C899B", "--line: #E4EBEF", "--surface: #F5F7F8"]) {
    assert.ok(html.includes(token), token);
  }
  assert.match(html, /"Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP"/);
  assert.match(html, /button \{[^}]*border-radius: 999px;[^}]*background: var\(--deep\)/s);
  assert.match(html, /canvas \{[^}]*border-radius: 16px;[^}]*box-shadow: 0 24px 48px rgba\(18, 52, 73, 0\.10\)/s);
  assert.match(html, /rel="icon" href="data:image\/svg\+xml,/);
  // All ids the DOM glue looks up still exist exactly once.
  for (const id of ["feedUrl", "loadUrl", "themeOverride", "appearance", "layout",
    "preview", "clickResult", "status", "resolved", "jsonEditor", "applyJson"]) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
  }
});
