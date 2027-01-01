// Pure helpers for the feed simulator. DOM code lives in
// simulator.js; everything here is unit-tested in
// tests/simulator.test.mjs. Validation, palette resolution and
// canvas composition are NOT reimplemented here: the simulator
// loads scriptable/FaceboardWidget.js and calls its validFeed,
// paletteFor, mappedColor, composeSlots, tapUrl and slotTapUrl,
// so the preview cannot drift from the client.
//
// Sections: ?feed= URL handling, feed loading, rejection
// diagnostics, tap targets, dummy sample feeds.

// ------------------------------------------------------------------
// ?feed= URL handling and feed loading
// ------------------------------------------------------------------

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

// ------------------------------------------------------------------
// Rejection diagnostics
// ------------------------------------------------------------------

const THEMES = [undefined, "system", "light", "dark", "muted"];
const DIRECTIONS = [undefined, "vertical", "horizontal"];
const LEGACY_FEED_KEYS = ["board", "boardUrl", "launchers", "mode", "columns", "palette"];
const FEED_KEYS = ["version", "theme", "direction", "widgetUrl", "slots"];
const SLOT_TYPES = ["board", "icon-grid", "text-grid", "text"];
const SLOT_KEYS = {
  "board": ["type", "board", "palette", "url", "weight"],
  "icon-grid": ["type", "launchers", "columns", "gridLines", "weight"],
  "text-grid": ["type", "launchers", "columns", "gridLines", "weight"],
  "text": ["type", "text", "url", "weight"],
};
const LAUNCHER_KEYS = ["name", "icon", "type", "url"];

// Placement rules the client enforces through its key lists,
// spelled out so the simulator can name the actual mistake.
const PLACEMENT_RULES = [
  ["palette", ["board"], "palette は board slot にだけ書けます。"],
  ["gridLines", ["icon-grid", "text-grid"], "gridLines は格子slotにだけ書けます。"],
  ["url", ["board", "text"], "url は board / text slot にだけ書けます。"],
];

function unknownKeyNotes(object, allowed, describe) {
  const notes = [];
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) notes.push(describe(key));
  }
  return notes;
}

function slotDiagnostics(slot, index) {
  const notes = [];
  const at = "slots[" + index + "] ";
  if (!slot || !SLOT_TYPES.includes(slot.type)) {
    notes.push(at + "の type が不正です。");
  }
  for (const [key, types, message] of PLACEMENT_RULES) {
    if (slot && slot[key] !== undefined && !types.includes(slot.type)) {
      notes.push(at + "の " + message);
    }
  }
  const slotKeys = SLOT_KEYS[slot && slot.type];
  if (slotKeys) {
    notes.push(...unknownKeyNotes(slot, slotKeys,
      key => at + "の未知の項目 " + key + " があると配信全体が弾かれます。"));
    for (const launcher of slot.launchers || []) {
      notes.push(...unknownKeyNotes(launcher || {}, LAUNCHER_KEYS,
        key => at + "の launcher の未知の項目 " + key +
          " があると配信全体が弾かれます。"));
    }
  }
  return notes;
}

// Human-readable reasons a feed may be rejected. The authority is
// the client's validFeed; this only explains the common cases.
export function feedDiagnostics(feed) {
  if (!feed || typeof feed !== "object") return ["JSONオブジェクトではありません。"];
  const notes = [];
  if (feed.version !== 1) notes.push("version は 1 が必要です。");
  if (!THEMES.includes(feed.theme)) {
    notes.push("theme は system / light / dark / muted のいずれかです。");
  }
  if (!DIRECTIONS.includes(feed.direction)) {
    notes.push("direction は vertical / horizontal のいずれかです。");
  }
  for (const key of LEGACY_FEED_KEYS) {
    if (feed[key] !== undefined) {
      notes.push("旧形式のトップレベル項目 " + key + " があると配信全体が弾かれます。");
    }
  }
  notes.push(...unknownKeyNotes(feed, [...FEED_KEYS, ...LEGACY_FEED_KEYS],
    key => "未知のトップレベル項目 " + key + " があると配信全体が弾かれます。"));
  if (!Array.isArray(feed.slots) || feed.slots.length < 1 || feed.slots.length > 8) {
    notes.push("slots は1〜8件の配列が必要です。");
  } else {
    feed.slots.forEach((slot, index) => notes.push(...slotDiagnostics(slot, index)));
  }
  return notes;
}

// ------------------------------------------------------------------
// Tap targets
// ------------------------------------------------------------------

// Every tap target the widget would install, in slot order.
// helpers are the client's tapUrl / slotTapUrl so the effective
// URL (Loader wrapping, App-prefs: normalization) matches.
export function tapTargets(feed, helpers) {
  const targets = [];
  feed.slots.forEach((slot, slotIndex) => {
    const at = "slot " + (slotIndex + 1) + "（" + slot.type + "）";
    if (slot.url) {
      targets.push({
        label: at + "全体",
        feedUrl: slot.url,
        effectiveUrl: helpers.slotTapUrl(slot.url),
      });
    }
    if (slot.launchers) {
      for (const launcher of slot.launchers) {
        targets.push({
          label: at + " " + launcher.name,
          feedUrl: launcher.url,
          effectiveUrl: helpers.tapUrl(launcher),
        });
      }
    }
  });
  if (feed.widgetUrl) {
    const hasSlotTargets = feed.slots.some((slot) => slot.url || slot.launchers);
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

function gridHit(slot, region, x, y, helpers) {
  const cols = slot.columns || 4;
  const rows = Math.ceil(slot.launchers.length / cols);
  const col = Math.floor((x - region.x) / (region.w / cols));
  const row = Math.floor((y - region.y) / (region.h / rows));
  const launcher = slot.launchers[row * cols + col];
  return launcher
    ? { label: launcher.name, feedUrl: launcher.url, effectiveUrl: helpers.tapUrl(launcher) }
    : null;
}

// Which tap target a canvas point hits. regions come from the
// client's composeSlots; grid cells subdivide their region.
export function hitTarget(feed, regions, x, y, helpers) {
  for (const region of regions) {
    if (x < region.x || x >= region.x + region.w ||
        y < region.y || y >= region.y + region.h) continue;
    const slot = region.slot;
    if (slot.launchers) return gridHit(slot, region, x, y, helpers);
    return slot.url
      ? { label: slot.type + " slot", feedUrl: slot.url, effectiveUrl: helpers.slotTapUrl(slot.url) }
      : null;
  }
  return null;
}

// ------------------------------------------------------------------
// Dummy sample feeds (no personal code, URLs or numbers)
// ------------------------------------------------------------------

function dummyBoard(objects, orientation) {
  return { schema: 2, demo: true, orientation, objects };
}

const DUMMY_ICON =
  "https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png";
const DUMMY_NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot",
  "Golf", "Hotel", "India", "Juliett", "Kilo", "Lima", "Mike", "November",
  "Oscar", "Papa"];

function dummyLaunchers(names, withIcons) {
  return names.map((name) => {
    const launcher = { name, type: "web", url: "https://example.com/" + name.toLowerCase() };
    if (withIcons) launcher.icon = DUMMY_ICON;
    return launcher;
  });
}

function rect(id, x, y, w, h, color) {
  return { id, type: "rect", x, y, w, h, color };
}

function ellipse(id, x, y, w, h, color) {
  return { id, type: "ellipse", x, y, w, h, color };
}

function boardText(id, x, y, w, h, color, text, align) {
  const object = { id, type: "text", x, y, w, h, color };
  if (align) object.align = align;
  object.text = text;
  return object;
}

// Identity light table plus a dark recoloring, for the face board.
const FACE_PALETTE = {
  light: { "#FFFFFF": "#FFFFFF", "#EDEDEA": "#EDEDEA", "#2B2B2B": "#2B2B2B", "#E2D6D6": "#E2D6D6", "#555555": "#555555", "#1A1A1A": "#1A1A1A" },
  dark: { "#FFFFFF": "#202124", "#EDEDEA": "#2E3134", "#2B2B2B": "#E8E8E6", "#E2D6D6": "#7D6468", "#555555": "#B8BCBE", "#1A1A1A": "#F5F5F3" },
};

// Dark-authored boards with a light recoloring table.
const DARK_BOARD_PALETTE = {
  light: { "#172833": "#FFFFFF", "#D6E5EC": "#1A1A1A", "#8FB4C7": "#466276", "#354953": "#D9D9D9" },
  dark: { "#172833": "#172833", "#D6E5EC": "#D6E5EC", "#8FB4C7": "#8FB4C7", "#354953": "#354953" },
};

function faceBoard() {
  return dummyBoard([
    rect("bg", 0, 0, 675, 1200, "#FFFFFF"),
    ellipse("ring", 87, 300, 500, 500, "#EDEDEA"),
    ellipse("face", 137, 350, 400, 400, "#FFFFFF"),
    rect("eye-l", 237, 540, 60, 8, "#2B2B2B"),
    rect("eye-r", 377, 540, 60, 8, "#2B2B2B"),
    ellipse("cheek-l", 207, 600, 50, 20, "#E2D6D6"),
    ellipse("cheek-r", 417, 600, 50, 20, "#E2D6D6"),
    ellipse("mouth", 317, 640, 40, 16, "#2B2B2B"),
    boardText("zzz", 500, 300, 120, 44, "#555555", "Zzz"),
    boardText("message", 87, 860, 500, 48, "#1A1A1A", "おやすみなさい", "center"),
  ], "portrait");
}

function headerBoard() {
  return dummyBoard([
    rect("bg", 0, 0, 1200, 675, "#172833"),
    boardText("title", 60, 60, 800, 64, "#D6E5EC", "Sample board"),
    boardText("sub", 60, 160, 800, 40, "#8FB4C7", "Dummy data for layout checks"),
    rect("bar", 60, 300, 720, 36, "#8FB4C7"),
    rect("bar2", 60, 380, 480, 36, "#354953"),
  ], "landscape");
}

function activityBoard() {
  const bars = [3, 5, 2, 6, 4, 7, 5, 3, 6, 8, 4, 5];
  const objects = [
    rect("bg", 0, 0, 1200, 675, "#172833"),
    boardText("title", 60, 40, 800, 48, "#D6E5EC", "Dummy activity"),
    ...bars.map((value, index) =>
      rect("bar" + index, 80 + index * 88, 560 - value * 48, 56, value * 48, "#8FB4C7")),
  ];
  return dummyBoard(objects, "landscape");
}

function trendBoard() {
  const points = [4, 5, 4, 6, 5, 7, 6, 5, 6, 7, 6, 7];
  const objects = [
    rect("bg", 0, 0, 1200, 675, "#172833"),
    boardText("title", 60, 40, 800, 48, "#D6E5EC", "Dummy trend"),
  ];
  points.forEach((value, index) => {
    if (index === 0) return;
    objects.push({
      id: "line" + index, type: "line",
      x: 80 + (index - 1) * 92, y: 560 - points[index - 1] * 52,
      w: 92, h: (points[index - 1] - value) * 52,
      color: "#8FB4C7",
    });
  });
  return dummyBoard(objects, "landscape");
}

function boardSlot(board, palette, weight) {
  return { type: "board", board, palette, weight };
}

export function sampleFeeds() {
  const header = headerBoard();
  return {
    night: {
      version: 1, theme: "system",
      slots: [boardSlot(faceBoard(), FACE_PALETTE, 1200)],
    },
    normal: {
      version: 1, theme: "system",
      slots: [
        { type: "board", board: header, palette: DARK_BOARD_PALETTE, url: "https://example.com/board", weight: 430 },
        { type: "icon-grid", launchers: dummyLaunchers(DUMMY_NAMES, true), columns: 4, gridLines: false, weight: 770 },
      ],
      widgetUrl: "https://example.com/",
    },
    morning: {
      version: 1, theme: "system",
      slots: [
        { type: "board", board: activityBoard(), palette: DARK_BOARD_PALETTE, url: "prefs:root", weight: 600 },
        { type: "board", board: trendBoard(), palette: DARK_BOARD_PALETTE, url: "prefs:root", weight: 600 },
      ],
    },
    textGrid: {
      version: 1, theme: "muted",
      slots: [
        boardSlot(header, DARK_BOARD_PALETTE, 430),
        { type: "text-grid", launchers: dummyLaunchers(DUMMY_NAMES, false), columns: 4, weight: 770 },
      ],
    },
  };
}
