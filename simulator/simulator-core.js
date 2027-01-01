// Pure helpers for the feed simulator. DOM code lives in
// simulator.js; everything here is unit-tested in
// tests/simulator.test.mjs. Validation, palette resolution and
// canvas composition are NOT reimplemented here: the simulator
// loads scriptable/FaceboardWidget.js and calls its validFeed,
// paletteFor, mappedColor, composeSlots, tapUrl and slotTapUrl,
// so the preview cannot drift from the client.

export function feedUrlFromSearch(search) {
  const value = new URLSearchParams(search).get("feed");
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch (_) {
    return null;
  }
}

export function searchWithFeed(search, feedUrl) {
  const params = new URLSearchParams(search);
  if (feedUrl) params.set("feed", feedUrl);
  else params.delete("feed");
  const text = params.toString();
  return text ? "?" + text : "";
}

export function parseFeedText(text) {
  try {
    return { feed: JSON.parse(text), error: null };
  } catch (error) {
    return { feed: null, error: "JSONとして読めません: " + error.message };
  }
}

// Load a feed JSON from a URL. fetchFn is injected for tests.
// A TypeError from fetch in a browser almost always means the
// response had no CORS header (or the network failed); the error
// text says so, because that is the common failure for feed URLs
// served without Access-Control-Allow-Origin.
export async function loadFeedFromUrl(url, fetchFn) {
  let response;
  try {
    response = await fetchFn(url, { cache: "no-store" });
  } catch (_) {
    throw new Error("読み込めませんでした（CORSの可能性）。詳細からJSONを貼り付けてください。");
  }
  if (!response.ok) {
    throw new Error("URLから読み込めませんでした（HTTP " + response.status + "）。");
  }
  try {
    return await response.json();
  } catch (_) {
    throw new Error("URLの応答がJSONではありませんでした。");
  }
}

// Human-readable reasons a feed may be rejected. The authority is
// the client's validFeed; this only explains the common cases.
export function feedDiagnostics(feed) {
  const notes = [];
  if (!feed || typeof feed !== "object") return ["JSONオブジェクトではありません。"];
  if (feed.version !== 1) notes.push("version は 1 が必要です。");
  if (![undefined, "system", "light", "dark", "muted"].includes(feed.theme)) {
    notes.push("theme は system / light / dark / muted のいずれかです。");
  }
  if (![undefined, "vertical", "horizontal"].includes(feed.direction)) {
    notes.push("direction は vertical / horizontal のいずれかです。");
  }
  for (const key of ["board", "boardUrl", "launchers", "mode", "columns", "palette"]) {
    if (feed[key] !== undefined) {
      notes.push("旧形式のトップレベル項目 " + key + " があると配信全体が弾かれます。");
    }
  }
  for (const key of Object.keys(feed)) {
    if (!["version", "theme", "direction", "widgetUrl", "slots",
          "board", "boardUrl", "launchers", "mode", "columns", "palette"].includes(key)) {
      notes.push("未知のトップレベル項目 " + key + " があると配信全体が弾かれます。");
    }
  }
  if (!Array.isArray(feed.slots) || feed.slots.length < 1 || feed.slots.length > 8) {
    notes.push("slots は1〜8件の配列が必要です。");
  } else {
    feed.slots.forEach((slot, index) => {
      if (!slot || !["board", "icon-grid", "text-grid", "text"].includes(slot.type)) {
        notes.push("slots[" + index + "] の type が不正です。");
      }
      if (slot && slot.palette !== undefined && slot.type !== "board") {
        notes.push("slots[" + index + "] の palette は board slot にだけ書けます。");
      }
      if (slot && slot.gridLines !== undefined &&
          !["icon-grid", "text-grid"].includes(slot.type)) {
        notes.push("slots[" + index + "] の gridLines は格子slotにだけ書けます。");
      }
      if (slot && slot.url !== undefined &&
          !["board", "text"].includes(slot.type)) {
        notes.push("slots[" + index + "] の url は board / text slot にだけ書けます。");
      }
      const slotKeys = {
        "board": ["type", "board", "palette", "url", "weight"],
        "icon-grid": ["type", "launchers", "columns", "gridLines", "weight"],
        "text-grid": ["type", "launchers", "columns", "gridLines", "weight"],
        "text": ["type", "text", "url", "weight"],
      }[slot && slot.type];
      if (slotKeys) {
        for (const key of Object.keys(slot)) {
          if (!slotKeys.includes(key)) {
            notes.push("slots[" + index + "] の未知の項目 " + key +
              " があると配信全体が弾かれます。");
          }
        }
        for (const launcher of slot.launchers || []) {
          for (const key of Object.keys(launcher || {})) {
            if (!["name", "icon", "type", "url"].includes(key)) {
              notes.push("slots[" + index + "] の launcher の未知の項目 " + key +
                " があると配信全体が弾かれます。");
            }
          }
        }
      }
    });
  }
  return notes;
}

// Every tap target the widget would install, in slot order.
// helpers are the client's tapUrl / slotTapUrl so the effective
// URL (Loader wrapping, App-prefs: normalization) matches.
export function tapTargets(feed, helpers) {
  const targets = [];
  feed.slots.forEach((slot, slotIndex) => {
    if (slot.url) {
      targets.push({
        label: "slot " + (slotIndex + 1) + "（" + slot.type + "）全体",
        feedUrl: slot.url,
        effectiveUrl: helpers.slotTapUrl(slot.url),
      });
    }
    if (slot.launchers) {
      for (const launcher of slot.launchers) {
        targets.push({
          label: "slot " + (slotIndex + 1) + "（" + slot.type + "） " + launcher.name,
          feedUrl: launcher.url,
          effectiveUrl: helpers.tapUrl(launcher),
        });
      }
    }
  });
  const hasSlotTargets = feed.slots.some((slot) => slot.url || slot.launchers);
  if (feed.widgetUrl) {
    targets.push({
      label: hasSlotTargets
        ? "widgetUrl（全体タップ先。slot側のタップ先があるため実際は設定されません）"
        : "widgetUrl（全体タップ先）",
      feedUrl: feed.widgetUrl,
      effectiveUrl: feed.widgetUrl,
    });
  }
  return targets;
}

// Which tap target a canvas point hits. regions come from the
// client's composeSlots; grid cells subdivide their region.
export function hitTarget(feed, regions, x, y, helpers) {
  for (const region of regions) {
    if (x < region.x || x >= region.x + region.w ||
        y < region.y || y >= region.y + region.h) continue;
    const slot = region.slot;
    if (slot.launchers) {
      const cols = slot.columns || 4;
      const rows = Math.ceil(slot.launchers.length / cols);
      const col = Math.floor((x - region.x) / (region.w / cols));
      const row = Math.floor((y - region.y) / (region.h / rows));
      const launcher = slot.launchers[row * cols + col];
      return launcher
        ? { label: launcher.name, feedUrl: launcher.url, effectiveUrl: helpers.tapUrl(launcher) }
        : null;
    }
    return slot.url
      ? { label: slot.type + " slot", feedUrl: slot.url, effectiveUrl: helpers.slotTapUrl(slot.url) }
      : null;
  }
  return null;
}

function dummyBoard(objects, orientation) {
  return { schema: 2, demo: true, orientation, objects };
}

function dummyLaunchers(names, withIcons) {
  return names.map((name) => {
    const launcher = { name, type: "web", url: "https://example.com/" + name.toLowerCase() };
    if (withIcons) {
      launcher.icon = "https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png";
    }
    return launcher;
  });
}

const DUMMY_NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot",
  "Golf", "Hotel", "India", "Juliett", "Kilo", "Lima", "Mike", "November",
  "Oscar", "Papa"];

// Dummy samples only: no personal code, URLs or numbers.
export function sampleFeeds() {
  const face = dummyBoard([
    { id: "bg", type: "rect", x: 0, y: 0, w: 675, h: 1200, color: "#FFFFFF" },
    { id: "ring", type: "ellipse", x: 87, y: 300, w: 500, h: 500, color: "#EDEDEA" },
    { id: "face", type: "ellipse", x: 137, y: 350, w: 400, h: 400, color: "#FFFFFF" },
    { id: "eye-l", type: "rect", x: 237, y: 540, w: 60, h: 8, color: "#2B2B2B" },
    { id: "eye-r", type: "rect", x: 377, y: 540, w: 60, h: 8, color: "#2B2B2B" },
    { id: "cheek-l", type: "ellipse", x: 207, y: 600, w: 50, h: 20, color: "#E2D6D6" },
    { id: "cheek-r", type: "ellipse", x: 417, y: 600, w: 50, h: 20, color: "#E2D6D6" },
    { id: "mouth", type: "ellipse", x: 317, y: 640, w: 40, h: 16, color: "#2B2B2B" },
    { id: "zzz", type: "text", x: 500, y: 300, w: 120, h: 44, color: "#555555", text: "Zzz" },
    { id: "message", type: "text", x: 87, y: 860, w: 500, h: 48, color: "#1A1A1A", align: "center", text: "おやすみなさい" },
  ], "portrait");
  const facePalette = {
    light: { "#FFFFFF": "#FFFFFF", "#EDEDEA": "#EDEDEA", "#2B2B2B": "#2B2B2B", "#E2D6D6": "#E2D6D6", "#555555": "#555555", "#1A1A1A": "#1A1A1A" },
    dark: { "#FFFFFF": "#202124", "#EDEDEA": "#2E3134", "#2B2B2B": "#E8E8E6", "#E2D6D6": "#7D6468", "#555555": "#B8BCBE", "#1A1A1A": "#F5F5F3" },
  };
  const header = dummyBoard([
    { id: "bg", type: "rect", x: 0, y: 0, w: 1200, h: 675, color: "#172833" },
    { id: "title", type: "text", x: 60, y: 60, w: 800, h: 64, color: "#D6E5EC", text: "Sample board" },
    { id: "sub", type: "text", x: 60, y: 160, w: 800, h: 40, color: "#8FB4C7", text: "Dummy data for layout checks" },
    { id: "bar", type: "rect", x: 60, y: 300, w: 720, h: 36, color: "#8FB4C7" },
    { id: "bar2", type: "rect", x: 60, y: 380, w: 480, h: 36, color: "#354953" },
  ], "landscape");
  const headerPalette = {
    light: { "#172833": "#FFFFFF", "#D6E5EC": "#1A1A1A", "#8FB4C7": "#466276", "#354953": "#D9D9D9" },
    dark: { "#172833": "#172833", "#D6E5EC": "#D6E5EC", "#8FB4C7": "#8FB4C7", "#354953": "#354953" },
  };
  const bars = [3, 5, 2, 6, 4, 7, 5, 3, 6, 8, 4, 5];
  const graphObjects = [
    { id: "bg", type: "rect", x: 0, y: 0, w: 1200, h: 675, color: "#172833" },
    { id: "title", type: "text", x: 60, y: 40, w: 800, h: 48, color: "#D6E5EC", text: "Dummy activity" },
  ];
  bars.forEach((value, index) => {
    graphObjects.push({
      id: "bar" + index, type: "rect",
      x: 80 + index * 88, y: 560 - value * 48, w: 56, h: value * 48,
      color: "#8FB4C7",
    });
  });
  const lineObjects = [
    { id: "bg", type: "rect", x: 0, y: 0, w: 1200, h: 675, color: "#172833" },
    { id: "title", type: "text", x: 60, y: 40, w: 800, h: 48, color: "#D6E5EC", text: "Dummy trend" },
  ];
  const points = [4, 5, 4, 6, 5, 7, 6, 5, 6, 7, 6, 7];
  points.forEach((value, index) => {
    if (index === 0) return;
    lineObjects.push({
      id: "line" + index, type: "line",
      x: 80 + (index - 1) * 92, y: 560 - points[index - 1] * 52,
      w: 92, h: (points[index - 1] - value) * 52,
      color: "#8FB4C7",
    });
  });
  return {
    night: {
      version: 1, theme: "system",
      slots: [{ type: "board", board: face, palette: facePalette, weight: 1200 }],
    },
    normal: {
      version: 1, theme: "system",
      slots: [
        { type: "board", board: header, palette: headerPalette, url: "https://example.com/board", weight: 430 },
        { type: "icon-grid", launchers: dummyLaunchers(DUMMY_NAMES, true), columns: 4, gridLines: false, weight: 770 },
      ],
      widgetUrl: "https://example.com/",
    },
    morning: {
      version: 1, theme: "system",
      slots: [
        { type: "board", board: dummyBoard(graphObjects, "landscape"), palette: headerPalette, url: "prefs:root", weight: 600 },
        { type: "board", board: dummyBoard(lineObjects, "landscape"), palette: headerPalette, url: "prefs:root", weight: 600 },
      ],
    },
    textGrid: {
      version: 1, theme: "muted",
      slots: [
        { type: "board", board: header, palette: headerPalette, weight: 430 },
        { type: "text-grid", launchers: dummyLaunchers(DUMMY_NAMES, false), columns: 4, weight: 770 },
      ],
    },
  };
}
