// FaceboardWidget: Scriptable client for the version 1 feed.
//
// The screen is a list of slots. Each slot is one component:
//   {type:"board", board:<Board JSON>, palette?, url?, weight?}
//   {type:"icon-grid", launchers:[...], columns?, gridLines?, weight?}
//   {type:"text-grid", launchers:[...], columns?, gridLines?, weight?}
//   {type:"text", text:"...", url?, weight?}
// Slots stack vertically by default, or horizontally with
// direction:"horizontal". weight shares the main axis (default 1).
// theme is "system" (default, follows the iOS appearance), "light"
// or "dark" (fixed), or "muted" (dark, low stimulation).
// Slots are the only feed form; legacy top-level board/launchers
// fields are not read.
//
// A board slot carries ONE board plus an optional palette: a color
// mapping table {light:{"#from":"#to",...}, dark:{...}}. The client
// resolves the appearance (light/dark/muted) and recolors the
// board's objects through the matching table; colors missing from
// the table, and boards without a palette, keep their own colors.
// So one drawing serves both appearances instead of shipping a
// light board and a dark board.
//
// gridLines is optional and defaults to true (separator lines
// between cells, as before); a feed sets gridLines:false to draw
// the grid without lines. Nothing else about the cells changes.
//
// This file must stay a single self-contained Scriptable script:
// the Loader downloads and executes exactly this file, and the
// simulator loads it as-is. Sections:
//   1. Feed validation (strict; one bad item rejects the feed)
//   2. Board drawing
//   3. Layout, cache and network
//   4. Tap targets
//   5. Theme / palette resolution
//   6. Slot composition into one canvas
//   7. Widget construction and entry point

const KEY = "FACEBOARD_WIDGET_FEED_URL";
const CACHE = "faceboard-widget-last.json";
const SETUP_URL = "scriptable:///run/FaceboardWidgetSetup";
const LOADER_URL = "scriptable:///run/FaceboardWidgetLoader";

// ------------------------------------------------------------------
// 1. Feed validation
// ------------------------------------------------------------------

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const BOARD_OBJECT_TYPES = ["rect", "ellipse", "polygon", "line", "text", "image"];
// Per-type key lists also enforce placement: palette only on
// board, gridLines only on grids, url only on board/text.
const SLOT_KEYS = {
  "board": ["type", "board", "palette", "url", "weight"],
  "icon-grid": ["type", "launchers", "columns", "gridLines", "weight"],
  "text-grid": ["type", "launchers", "columns", "gridLines", "weight"],
  "text": ["type", "text", "url", "weight"],
};
const LEGACY_FEED_KEYS = ["board", "boardUrl", "launchers", "mode", "columns", "palette"];
// No arbitrary script execution, local files, or system
// payment/call schemes may be launched from a feed.
const BLOCKED_APP_SCHEMES = ["http","https","javascript","file","data","scriptable",
  "shortcuts","tel","sms","facetime","itms-services","prefs","app-prefs"];

function httpsUrl(value, fragments = false) {
  if (typeof value !== "string" || /[\s\\]/.test(value)) return false;
  const base = fragments ? value.split("#")[0] : value;
  return /^https:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]+)?(?:[/?][^\s#\\]*)?$/i.test(base);
}

function validTarget(type, url) {
  if (type === "web") return httpsUrl(url, true);
  if (typeof url !== "string" || url.length > 2048 || /[\s\\]/.test(url)) return false;
  if (type === "shortcut") return /^shortcuts:\/\/run-shortcut\?name=[^&#?]+$/i.test(url);
  if (type !== "app") return false;
  // Allow only the root Settings launcher, never a settings deep link.
  if (/^(?:app-)?prefs:root$/i.test(url)) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url);
  return !!scheme && !BLOCKED_APP_SCHEMES.includes(scheme[1].toLowerCase());
}

function validBoardObject(board, object, ids) {
  if (!object || typeof object.id !== "string" ||
      !/^[A-Za-z0-9_-]{1,40}$/.test(object.id) || ids.has(object.id)) return false;
  ids.add(object.id);
  if (!BOARD_OBJECT_TYPES.includes(object.type)) return false;
  if (board.schema === 1 && ["ellipse", "polygon"].includes(object.type)) return false;
  if (![object.x, object.y, object.w, object.h].every(
        n => typeof n === "number" && Number.isFinite(n) && n >= -1800 && n <= 1800) ||
      object.x < 0 || object.y < 0 ||
      (object.type === "line" && board.schema === 2
        ? object.w === 0 && object.h === 0
        : object.w <= 0 || object.h <= 0)) return false;
  if (object.color !== undefined &&
      (typeof object.color !== "string" || !HEX_COLOR.test(object.color))) return false;
  if (object.type === "text" && object.text !== undefined &&
      (typeof object.text !== "string" || object.text.length > 200)) return false;
  if (object.type === "image" &&
      (typeof object.src !== "string" || object.src.length > 120000 ||
       !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(object.src))) return false;
  if (object.type === "polygon" &&
      (!Array.isArray(object.points) || object.points.length < 3 ||
       object.points.length > 128 ||
       !object.points.every(p => Array.isArray(p) && p.length === 2 &&
         p.every(n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1)))) {
    return false;
  }
  return true;
}

function validBoard(board) {
  if (!board || ![1, 2].includes(board.schema) || board.demo !== true ||
      ![undefined, "landscape", "portrait"].includes(board.orientation) ||
      !Array.isArray(board.objects) || board.objects.length > 50) return false;
  const ids = new Set();
  return board.objects.every(object => validBoardObject(board, object, ids));
}

function feedTheme(feed) { return feed.theme || "system"; }
function feedDirection(feed) { return feed.direction || "vertical"; }
function feedSlots(feed) { return feed.slots; }

// Unknown fields reject the feed: a generator-side typo such as
// "gridLine" or "weigth" must not pass validation and then be
// silently ignored. New protocol fields need a client update.
function onlyKeys(object, allowed) {
  return Object.keys(object).every(k => allowed.includes(k));
}

function validLauncher(launcher, iconRequired) {
  return !!launcher && onlyKeys(launcher, ["name", "icon", "type", "url"]) &&
    typeof launcher.name === "string" &&
    launcher.name.length > 0 && launcher.name.length <= 40 &&
    (iconRequired
      ? httpsUrl(launcher.icon)
      : (launcher.icon === undefined || httpsUrl(launcher.icon))) &&
    validTarget(launcher.type, launcher.url);
}

function validLaunchers(list, iconRequired) {
  return Array.isArray(list) && list.length >= 1 && list.length <= 64 &&
    list.every(launcher => validLauncher(launcher, iconRequired));
}

function validColumns(columns) {
  return columns === undefined ||
    (Number.isInteger(columns) && columns >= 1 && columns <= 8);
}

// A board/text slot link takes the same targets as a launcher cell:
// an HTTPS URL, a shortcuts:// run-shortcut URL, or a native app
// scheme. The kind is inferred from the URL itself, so feeds only
// set "url" on the slot. Grid slots keep per-cell links and take
// no slot-level url.
function validSlotUrl(url) {
  return httpsUrl(url, true) || validTarget("shortcut", url) ||
    validTarget("app", url);
}

// A palette is {light?:{...}, dark?:{...}} mapping authored board
// colors to replacement colors. Keys and values are #RRGGBB; at
// most 64 entries per side. Anything else rejects the feed, so a
// malformed table never silently recolors (or blanks) the board.
function validColorMap(map) {
  return !!map && typeof map === "object" && !Array.isArray(map) &&
    Object.keys(map).length <= 64 &&
    Object.entries(map).every(([from, to]) =>
      HEX_COLOR.test(from) && typeof to === "string" && HEX_COLOR.test(to));
}

function validPalette(palette) {
  return palette === undefined || (!!palette &&
    typeof palette === "object" && !Array.isArray(palette) &&
    Object.keys(palette).every(side => ["light", "dark"].includes(side)) &&
    (palette.light === undefined || validColorMap(palette.light)) &&
    (palette.dark === undefined || validColorMap(palette.dark)));
}

function validGridSlot(slot, iconRequired) {
  return validColumns(slot.columns) &&
    (slot.gridLines === undefined || typeof slot.gridLines === "boolean") &&
    validLaunchers(slot.launchers, iconRequired);
}

function validSlot(slot) {
  if (!slot || (slot.weight !== undefined &&
        !(typeof slot.weight === "number" && Number.isFinite(slot.weight) &&
          slot.weight > 0 && slot.weight <= 10000)) ||
      (slot.url !== undefined && !validSlotUrl(slot.url))) return false;
  const allowedKeys = SLOT_KEYS[slot.type];
  if (!allowedKeys || !onlyKeys(slot, allowedKeys)) return false;
  if (slot.type === "board") return validBoard(slot.board) && validPalette(slot.palette);
  if (slot.type === "icon-grid") return validGridSlot(slot, true);
  if (slot.type === "text-grid") return validGridSlot(slot, false);
  return typeof slot.text === "string" && slot.text.length <= 200;
}

function validFeed(feed) {
  if (!feed || !onlyKeys(feed, ["version","theme","direction","widgetUrl","slots"]) ||
      feed.version !== 1 ||
      ![undefined, "system", "light", "dark", "muted"].includes(feed.theme) ||
      ![undefined, "vertical", "horizontal"].includes(feed.direction) ||
      (feed.widgetUrl !== undefined && !httpsUrl(feed.widgetUrl, true)) ||
      LEGACY_FEED_KEYS.some(k => feed[k] !== undefined)) return false;
  return Array.isArray(feed.slots) &&
    feed.slots.length >= 1 && feed.slots.length <= 8 &&
    feed.slots.every(validSlot);
}

// Web targets the Loader may open from a Safari callback: only
// URLs that appear in the last displayed (cached) feed.
function feedWebTargets(feed) {
  const targets = [];
  for (const slot of feedSlots(feed)) {
    if (slot.url && httpsUrl(slot.url, true)) targets.push(slot.url);
    if (slot.launchers) {
      for (const launcher of slot.launchers) {
        if (launcher.type === "web") targets.push(launcher.url);
      }
    }
  }
  return targets;
}

// ------------------------------------------------------------------
// 2. Board drawing
// ------------------------------------------------------------------

function boardSize(board) {
  return board.orientation === "portrait"
    ? { width: 675, height: 1200 }
    : { width: 1200, height: 675 };
}

function fitBoard(board, width, height) {
  const size = boardSize(board);
  const scale = Math.min(width / size.width, height / size.height);
  return new Size(size.width * scale, size.height * scale);
}

function drawPath(ctx, points, stroke) {
  const path = new Path();
  path.addLines(points);
  if (stroke) {
    ctx.addPath(path);
    ctx.setStrokeColor(stroke);
    ctx.setLineWidth(2);
    ctx.strokePath();
  } else {
    path.closeSubpath();
    ctx.addPath(path);
    ctx.fillPath();
  }
}

function drawBoardObject(ctx, object, view, boardHeight) {
  const color = new Color(object.color || "#214267",
    object.alpha === undefined ? 1 : object.alpha);
  const rect = () => new Rect(object.x - view.x, object.y - view.y, object.w, object.h);
  const point = (dx, dy) => new Point(object.x - view.x + dx, object.y - view.y + dy);
  ctx.setFillColor(color);
  switch (object.type) {
    case "rect":
      ctx.fillRect(rect());
      break;
    case "ellipse":
      ctx.fillEllipse(rect());
      break;
    case "polygon":
      drawPath(ctx, object.points.map(p => point(p[0] * object.w, p[1] * object.h)), null);
      break;
    case "line":
      drawPath(ctx, [point(0, 0), point(object.w, object.h)], color);
      break;
    case "text":
      ctx.setTextColor(color);
      ctx.setFont(Font.systemFont(object.h));
      if (object.align === "center") ctx.setTextAlignedCenter();
      else ctx.setTextAlignedLeft();
      ctx.drawTextInRect(object.text || "",
        new Rect(object.x - view.x, object.y - view.y, object.w,
          Math.max(object.h, boardHeight - object.y)));
      break;
    case "image":
      try {
        const data = Data.fromBase64String(object.src.split(",")[1]);
        ctx.drawImageInRect(Image.fromData(data), rect());
      } catch (_) { /* invalid image does not blank the board */ }
      break;
  }
}

// Draw one region of a composed board. extras are icon images
// placed over the canvas by composeSlots.
function drawBoard(board, region, extras) {
  const size = board.canvas
    ? { width: board.canvas.w, height: board.canvas.h }
    : boardSize(board);
  const view = region || { x: 0, y: 0, w: size.width, h: size.height };
  const ctx = new DrawContext();
  ctx.size = new Size(view.w, view.h);
  ctx.opaque = false;
  ctx.respectScreenScale = false;
  for (const object of board.objects) {
    drawBoardObject(ctx, object, view, size.height);
  }
  for (const extra of extras || []) {
    ctx.drawImageInRect(extra.image,
      new Rect(extra.x - view.x, extra.y - view.y, extra.w, extra.h));
  }
  return ctx.getImage();
}

// ------------------------------------------------------------------
// 3. Layout, cache and network
// ------------------------------------------------------------------

function layoutFor(family, screenWidth) {
  // Extra-tall iPhone widget: fill the available area without adding a fifth row.
  // Scale the larger layout down on smaller screens, retaining four columns.
  if (family === "extraLargePortrait") {
    const width = Math.min(360, Math.max(180, screenWidth - 80));
    const scale = width / 360;
    return { width, height: 600 * scale, portrait: true, canvas: { w: 675, h: 1200 } };
  }
  // Keep the compact widget layout unchanged.
  const width = Math.min(344, Math.max(180, screenWidth - 96));
  if (family === "large") return { width, height: 344, canvas: { w: 1000, h: 1000 } };
  if (family === "extraLarge") return { width, height: 344, canvas: { w: 1200, h: 675 } };
  return null;
}

function cachePath(fm) { return fm.joinPath(fm.cacheDirectory(), CACHE); }

function readFeedUrl() {
  try {
    if (!Keychain.contains(KEY)) return null;
    const url = Keychain.get(KEY);
    return httpsUrl(url) ? url : null;
  } catch (_) { return null; }
}

function readCache() {
  try {
    const fm = FileManager.local();
    const path = cachePath(fm);
    if (!fm.fileExists(path)) return null;
    const cached = JSON.parse(fm.readString(path));
    return validFeed(cached) ? cached : null;
  } catch (_) { return null; }
}

function writeCache(feed) {
  try {
    const fm = FileManager.local();
    fm.writeString(cachePath(fm), JSON.stringify(feed));
  } catch (_) { /* cache is best effort */ }
}

async function loadFeed(url) {
  try {
    const req = new Request(url);
    req.timeoutInterval = 8;
    req.headers = { "Cache-Control": "no-cache" };
    const feed = await req.loadJSON();
    if (validFeed(feed)) { writeCache(feed); return feed; }
  } catch (_) { /* use last good feed */ }
  return readCache();
}

function iconKey(url) {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) {
    h = Math.imul(h ^ url.charCodeAt(i), 16777619);
  }
  return "faceboard-icon-" + (h >>> 0).toString(16) + "-" + url.length + ".png";
}

async function loadIcon(url) {
  let fm, path;
  try {
    fm = FileManager.local();
    path = fm.joinPath(fm.cacheDirectory(), iconKey(url));
    if (fm.fileExists(path)) {
      const image = fm.readImage(path);
      if (image) return image;
    }
  } catch (_) { /* retry network */ }
  try {
    const req = new Request(url);
    req.timeoutInterval = 5;
    const image = await req.loadImage();
    try { fm.writeImage(path, image); } catch (_) { /* display anyway */ }
    return image;
  } catch (_) { return null; }
}

// ------------------------------------------------------------------
// 4. Tap targets
// ------------------------------------------------------------------

function webTap(url) { return LOADER_URL + "?web=" + encodeURIComponent(url); }

function tapUrl(launcher) {
  // Only fragment-bearing web targets (magic links) go through the Loader,
  // which opens the cached URL in Safari; plain web targets open directly.
  if (launcher.type === "web" && launcher.url.includes("#")) return webTap(launcher.url);
  // Scriptable opens Settings via "App-prefs:" (capital A); the feed's
  // "prefs:root" form often fails and the tap falls through to the widget URL.
  if (/^(?:app-)?prefs:root$/i.test(launcher.url)) return "App-prefs:";
  return launcher.url;
}

function slotTapUrl(url) {
  // HTTPS slot links open through the Loader so fragment-bearing
  // (magic) links reach Safari intact; app and shortcut links open
  // directly, as grid cells do.
  if (httpsUrl(url, true)) return webTap(url);
  return tapUrl({ url });
}

// ------------------------------------------------------------------
// 5. Theme / palette resolution
// ------------------------------------------------------------------

// Palettes: "light" is white with near-black text, "dark" is the
// former dark chrome palette, and "muted" is darker still and
// low-stimulation (supplied boards are dimmed and their text
// softened). "system" resolves to light or dark by appearance.
const PALETTES = {
  light: { name: "light", bg: "#FFFFFF", fg: "#1A1A1A", separator: "#D9D9D9", dim: false },
  dark: { name: "dark", bg: "#172833", fg: "#D6E5EC", separator: "#354953", dim: false },
  muted: { name: "muted", bg: "#121A20", fg: "#A8BCC6", separator: "#24313A", dim: true },
};

// Device.isUsingDarkAppearance() is documented as unsupported in
// widgets. On a real device it does not throw there: it returns
// false even when the device is set to dark appearance, which
// baked the light scheme into the slices while the native chrome
// stayed dark -- the exact opposite of the device setting. So
// inside a widget the value is never trusted; detection falls
// back to dark, which keeps the pre-theme "system" look for the
// baked canvas slices. In the app (preview) it answers truly.
// Native chrome must use the same resolved palette as the baked
// slices (see chromeColor): a Color.dynamic background follows the
// live appearance on its own, so after an appearance change (or
// when detection falls back to dark in a widget) the native bands
// around the slices show the opposite scheme and the screen looks
// mixed -- dark board, white grid, white band on top.
function detectDarkAppearance() {
  try {
    if (typeof config !== "undefined" && config.runsInWidget) return true;
    return typeof Device !== "undefined" &&
      typeof Device.isUsingDarkAppearance === "function"
      ? !!Device.isUsingDarkAppearance() : true;
  } catch (_) { return true; }
}

function paletteFor(feed, darkAppearance) {
  const theme = feedTheme(feed);
  if (theme !== "system") return PALETTES[theme];
  const dark = darkAppearance === undefined ? detectDarkAppearance() : darkAppearance;
  return PALETTES[dark ? "dark" : "light"];
}

// Recolor one authored board color through the slot palette for
// the resolved appearance. "muted" is a dark palette, so it uses
// the dark table (then dimmed as before). Colors missing from the
// table, colorless objects, and boards without a palette keep
// their authored color, so a partial table is safe.
function mappedColor(slot, palette, color) {
  if (!slot.palette || color === undefined) return color;
  const table = slot.palette[palette.name === "light" ? "light" : "dark"];
  if (!table) return color;
  const hit = Object.entries(table)
    .find(([from]) => from.toLowerCase() === color.toLowerCase());
  return hit ? hit[1] : color;
}

// Background for native stacks: always the resolved palette's
// background, fixed. Canvas slices are images whose colors are
// baked by composeSlots from that same palette, so a dynamic
// native color would drift to the other scheme whenever the live
// appearance differs from the baked one and mix the screen.
function chromeColor(palette) {
  return new Color(palette.bg);
}

// ------------------------------------------------------------------
// 6. Slot composition into one canvas
// ------------------------------------------------------------------

// Estimated glyph advance in em. Uppercase and wide letters are much
// wider than the old flat 0.55 estimate; underestimating them made
// short all-caps labels render at the maximum size and then wrap
// mid-word inside their too-narrow draw rect.
function textUnits(text) {
  let units = 0;
  for (const ch of text) {
    units += ch.codePointAt(0) > 0x2e7f ? 1
      : /[MW]/.test(ch) ? 0.9
      : /[A-Z]/.test(ch) ? 0.72
      : /[mw]/.test(ch) ? 0.85
      : /[ilj.,:;|']/.test(ch) ? 0.32
      : /[0-9]/.test(ch) ? 0.56
      : 0.55;
  }
  return units;
}

function centeredText(id, text, region, maxFont, color) {
  const font = Math.min(maxFont, (region.w - 24) / textUnits(text), region.h * 0.8);
  // Span the whole region and center-align inside it. A narrower
  // centered rect still left-aligns the glyphs within the rect, so
  // labels sat left of the icon; the full width also keeps slack
  // over the estimate so wider glyph runs stay on one line.
  return {
    id, type: "text", text, align: "center",
    x: region.x + 4, y: region.y + (region.h - font) / 2,
    w: region.w - 8, h: font, color,
  };
}

// One font size for every label in a grid: sized by the longest label
// so short labels do not balloon, wrap, or look uneven next to long ones.
function gridFont(launchers, cellW, maxFont) {
  return Math.min(maxFont,
    ...launchers.map(l => (cellW - 24) / textUnits(l.name)));
}

function slotRegion(canvas, horizontal, offset, share) {
  return horizontal
    ? { x: offset, y: 0, w: canvas.w * share, h: canvas.h }
    : { x: 0, y: offset, w: canvas.w, h: canvas.h * share };
}

function composeBoardSlot(slot, region, prefix, palette, objects) {
  const supplied = slot.board;
  const size = boardSize(supplied);
  const scale = Math.min(region.w / size.width, region.h / size.height);
  const ox = region.x + (region.w - size.width * scale) / 2;
  const oy = region.y + (region.h - size.height * scale) / 2;
  for (const object of supplied.objects) {
    const copy = {
      ...object, id: prefix + object.id,
      x: ox + object.x * scale, y: oy + object.y * scale,
      w: object.w * scale, h: object.h * scale,
    };
    if (object.color !== undefined) copy.color = mappedColor(slot, palette, object.color);
    if (palette.dim && object.type === "rect" &&
        object.w >= size.width * 0.9 && object.h >= size.height * 0.9) {
      copy.color = palette.bg;
    }
    if (palette.dim && object.type === "text") copy.color = palette.fg;
    objects.push(copy);
  }
  if (palette.dim) {
    objects.push({ id: prefix + "dim", type: "rect", ...region, color: "#0D1419", alpha: 0.28 });
  }
}

function gridShape(slot, region) {
  const cols = slot.columns || 4;
  const rows = Math.ceil(slot.launchers.length / cols);
  return { cols, rows, cellW: region.w / cols, rowH: region.h / rows };
}

function composeGridSeparators(slot, region, prefix, palette, objects, shape) {
  if (slot.gridLines === false) return;
  for (let i = 1; i < shape.cols; i++) {
    objects.push({
      id: prefix + "vsep" + i, type: "rect",
      x: region.x + i * shape.cellW - 1, y: region.y,
      w: 2, h: region.h, color: palette.separator,
    });
  }
  for (let i = 1; i < shape.rows; i++) {
    objects.push({
      id: prefix + "hsep" + i, type: "rect",
      x: region.x, y: region.y + i * shape.rowH - 1,
      w: region.w, h: 2, color: palette.separator,
    });
  }
}

// icons is consumed through state.iconIndex, aligning with
// icon-grid launchers flattened in slot order.
function composeGridCell(slot, launcher, index, cell, prefix, palette, objects, extras, icons, state) {
  const labelFont = state.labelFont;
  if (slot.type === "text-grid") {
    objects.push(centeredText(prefix + "launcher" + index, launcher.name, cell, labelFont, palette.fg));
    return;
  }
  const iconSize = Math.min(cell.w, cell.h) * 0.55;
  const image = icons[state.iconIndex++];
  if (image) {
    extras.push({
      image,
      x: cell.x + (cell.w - iconSize) / 2, y: cell.y + cell.h * 0.12,
      w: iconSize, h: iconSize,
    });
  } else {
    objects.push(centeredText(prefix + "fallback" + index, "●",
      { x: cell.x, y: cell.y, w: cell.w, h: cell.h * 0.7 }, iconSize, palette.fg));
  }
  objects.push(centeredText(prefix + "launcher" + index, launcher.name,
    { x: cell.x, y: cell.y + cell.h * 0.68, w: cell.w, h: cell.h * 0.3 },
    labelFont, palette.fg));
}

function composeGridSlot(slot, region, prefix, palette, objects, extras, icons, state) {
  const shape = gridShape(slot, region);
  composeGridSeparators(slot, region, prefix, palette, objects, shape);
  state.labelFont = gridFont(slot.launchers, shape.cellW,
    slot.type === "text-grid" ? 34 : 24);
  slot.launchers.forEach((launcher, index) => {
    const col = index % shape.cols;
    const row = Math.floor(index / shape.cols);
    const cell = {
      x: region.x + col * shape.cellW, y: region.y + row * shape.rowH,
      w: shape.cellW, h: shape.rowH,
    };
    composeGridCell(slot, launcher, index, cell, prefix, palette, objects, extras, icons, state);
  });
}

// Compose all slots into one canvas Board JSON sized for the widget.
// Rendering slices the canvas per tap target (each board/text slot and
// each grid cell), because a single image has a single tap target;
// each slice becomes a stack background image with its own link, so
// cell margins keep working and no image element sits in the tap path.
function composeSlots(feed, layout, icons, darkAppearance) {
  const palette = paletteFor(feed, darkAppearance);
  const canvas = layout.canvas;
  const horizontal = feedDirection(feed) === "horizontal";
  const slots = feedSlots(feed);
  const totalWeight = slots.reduce((sum, slot) => sum + (slot.weight || 1), 0);
  const objects = [{
    id: "background", type: "rect",
    x: 0, y: 0, w: canvas.w, h: canvas.h, color: palette.bg,
  }];
  const extras = [];
  const regions = [];
  const state = { iconIndex: 0, labelFont: 0 };
  let offset = 0;
  slots.forEach((slot, slotIndex) => {
    const share = (slot.weight || 1) / totalWeight;
    const region = slotRegion(canvas, horizontal, offset, share);
    offset += horizontal ? region.w : region.h;
    regions.push({ slot, ...region });
    const prefix = "slot" + slotIndex + "-";
    if (slot.type === "board") {
      composeBoardSlot(slot, region, prefix, palette, objects);
    } else if (slot.type === "text") {
      objects.push(centeredText(prefix + "text", slot.text, region, 40, palette.fg));
    } else {
      composeGridSlot(slot, region, prefix, palette, objects, extras, icons, state);
    }
  });
  const board = {
    schema: 2, demo: true,
    orientation: canvas.h >= canvas.w ? "portrait" : "landscape",
    objects,
  };
  // drawBoard derives size from orientation; carry the real canvas size.
  board.canvas = canvas;
  return { board, regions, extras, palette };
}

// ------------------------------------------------------------------
// 7. Widget construction and entry point
// ------------------------------------------------------------------

function makeWidget() {
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(
    new Color(PALETTES.light.bg), new Color(PALETTES.dark.bg));
  w.setPadding(0, 0, 0, 0);
  w.spacing = 0;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  return w;
}

function notice(message) {
  const w = makeWidget();
  w.url = SETUP_URL;
  w.addSpacer();
  const text = w.addText(message);
  text.font = Font.mediumSystemFont(14);
  text.textColor = Color.dynamic(
    new Color(PALETTES.light.fg), new Color(PALETTES.dark.fg));
  text.centerAlignText();
  w.addSpacer();
  return w;
}

function newStack(parent, horizontal) {
  const stack = parent.addStack();
  if (horizontal) stack.layoutHorizontally();
  else stack.layoutVertically();
  stack.spacing = 0;
  return stack;
}

// Inner link stack filling its parent slice, as in the pre-slot
// layout whose taps worked: a background-image slice with only a
// spacer child lets the tap fall through to the default widget
// action (or the whole-widget target) instead of opening the URL.
function addLinkStack(parent, size, target, image) {
  const link = newStack(parent, false);
  link.size = size;
  link.url = target;
  link.backgroundImage = image;
  link.addSpacer();
  return link;
}

function buildBoardSlotStack(slotStack, slot, region, board, extras, scale) {
  slotStack.backgroundImage = drawBoard(board, region, extras);
  if (slot.url) {
    const target = slotTapUrl(slot.url);
    slotStack.url = target;
    addLinkStack(slotStack,
      new Size(region.w * scale, region.h * scale),
      target, slotStack.backgroundImage);
  } else {
    slotStack.addSpacer();
  }
}

function buildGridSlotStacks(slotStack, slot, region, board, extras, scale, chrome) {
  const shape = gridShape(slot, region);
  for (let row = 0; row < shape.rows; row++) {
    const rowStack = newStack(slotStack, true);
    for (let col = 0; col < shape.cols; col++) {
      const index = row * shape.cols + col;
      const cell = newStack(rowStack, false);
      const cellSize = new Size(shape.cellW * scale, shape.rowH * scale);
      cell.size = cellSize;
      cell.backgroundColor = chrome;
      if (index < slot.launchers.length) {
        const target = tapUrl(slot.launchers[index]);
        cell.url = target;
        cell.backgroundImage = drawBoard(board, {
          x: region.x + col * shape.cellW,
          y: region.y + row * shape.rowH,
          w: shape.cellW, h: shape.rowH,
        }, extras);
        addLinkStack(cell, cellSize, target, cell.backgroundImage);
      } else {
        cell.addSpacer();
      }
    }
  }
}

function iconUrlsOf(slots) {
  const urls = [];
  for (const slot of slots) {
    if (slot.type === "icon-grid") {
      for (const launcher of slot.launchers) urls.push(launcher.icon);
    }
  }
  return urls;
}

async function buildWidget(feed, layout, darkAppearance) {
  if (!layout) return notice("大きいウィジェットを選択してください");
  const slots = feedSlots(feed);
  const icons = await Promise.all(iconUrlsOf(slots).map(loadIcon));
  const { board, regions, extras, palette } =
    composeSlots(feed, layout, icons, darkAppearance);
  const w = makeWidget();
  const chrome = chromeColor(palette);
  w.backgroundColor = chrome;
  // Cell links win over the whole-widget target: ListWidget.url
  // overrides the widget configuration and, in the extra-large
  // portrait family, swallows cell taps (every cell opened the
  // whole-widget URL). Only set it when no slot has its own target.
  const hasSlotTargets = slots.some(slot => slot.url || slot.launchers);
  if (feed.widgetUrl && !hasSlotTargets) w.url = feed.widgetUrl;
  const scale = Math.min(layout.width / layout.canvas.w, layout.height / layout.canvas.h);
  const wrapper = newStack(w, true);
  wrapper.addSpacer();
  const outer = newStack(wrapper, feedDirection(feed) === "horizontal");
  for (const region of regions) {
    const slot = region.slot;
    const slotStack = newStack(outer, false);
    slotStack.size = new Size(region.w * scale, region.h * scale);
    slotStack.backgroundColor = chrome;
    if (slot.type === "board" || slot.type === "text") {
      buildBoardSlotStack(slotStack, slot, region, board, extras, scale);
    } else {
      buildGridSlotStacks(slotStack, slot, region, board, extras, scale, chrome);
    }
  }
  wrapper.addSpacer();
  return w;
}

async function main() {
  if (!config.runsInWidget && args.queryParameters.web !== undefined) {
    const url = args.queryParameters.web;
    // Open only a known web target from the last displayed feed.
    const cached = readCache();
    if (httpsUrl(url, true) && cached && feedWebTargets(cached).includes(url)) {
      Safari.open(url);
    }
    Script.complete();
    return;
  }
  const url = readFeedUrl();
  const feed = url ? await loadFeed(url) : null;
  const width = Device.screenSize().width;
  const family = config.runsInWidget ? config.widgetFamily : "extraLargePortrait";
  const widget = feed
    ? await buildWidget(feed, layoutFor(family, width))
    : notice(url ? "配信データを取得できません" : "配信URLを設定");
  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    try {
      await widget.presentExtraLargePortrait();
    } catch (_) {
      const fallback = feed
        ? await buildWidget(feed, layoutFor("large", width))
        : widget;
      await fallback.presentLarge();
    }
  }
  Script.complete();
}

module.exports = {
  httpsUrl, validTarget, validBoard, validFeed,
  feedTheme, feedDirection, feedSlots, feedWebTargets,
  boardSize, fitBoard, drawBoard, layoutFor,
  readFeedUrl, readCache, writeCache, loadFeed,
  iconKey, loadIcon, webTap, tapUrl, slotTapUrl,
  detectDarkAppearance, paletteFor, mappedColor, chromeColor,
  composeSlots, buildWidget, main,
};
