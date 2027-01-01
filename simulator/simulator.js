// DOM glue for the feed simulator. Pure helpers are in
// simulator-core.js (unit-tested); validation, palette resolution
// and slot composition come from the client itself
// (scriptable/FaceboardWidget.js, copied next to this file when
// published to GitHub Pages), so the preview matches the widget.
//
// Sections: client loading, canvas drawing, rendering, controls.
import {
  feedUrlFromSearch, searchWithFeed, parseFeedText, loadFeedFromUrl,
  feedDiagnostics, hitTarget, sampleFeeds,
} from "./simulator-core.js";

const $ = (id) => document.getElementById(id);
const LAYOUTS = {
  portrait: { canvas: { w: 675, h: 1200 } },
  large: { canvas: { w: 1000, h: 1000 } },
  landscape: { canvas: { w: 1200, h: 675 } },
};
const DEFAULT_OBJECT_COLOR = "#214267";

let client = null;
let currentFeed = null;
let lastRegions = [];
let lastCanvas = null;
const imageCache = new Map();

function setStatus(text, isError) {
  const el = $("status");
  el.textContent = text;
  el.className = isError ? "error" : "";
}

// ------------------------------------------------------------------
// Client loading
// ------------------------------------------------------------------

function loadClientScript() {
  // Published layout: FaceboardWidget.js sits next to this page.
  // Local checkout layout: ../scriptable/FaceboardWidget.js.
  const candidates = ["./FaceboardWidget.js", "../scriptable/FaceboardWidget.js"];
  return new Promise((resolve, reject) => {
    const tryNext = (index) => {
      if (index >= candidates.length) {
        reject(new Error("クライアント FaceboardWidget.js を読み込めませんでした。"));
        return;
      }
      const script = document.createElement("script");
      script.src = candidates[index];
      script.onload = () => {
        if (window.module && window.module.exports &&
            typeof window.module.exports.validFeed === "function") {
          resolve(window.module.exports);
        } else {
          tryNext(index + 1);
        }
      };
      script.onerror = () => tryNext(index + 1);
      document.head.appendChild(script);
    };
    tryNext(0);
  });
}

function cachedImage(src) {
  if (!imageCache.has(src)) {
    const image = new Image();
    image.onload = () => render();
    imageCache.set(src, image);
    image.src = src;
  }
  return imageCache.get(src);
}

function imageReady(image) {
  return image.complete && image.naturalWidth > 0;
}

// ------------------------------------------------------------------
// Canvas drawing
// ------------------------------------------------------------------

function tracePath(ctx, points) {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point[0], point[1]);
    else ctx.lineTo(point[0], point[1]);
  });
}

function drawTextObject(ctx, object) {
  const text = object.text || "";
  let fontSize = object.h;
  ctx.font = fontSize + "px system-ui, sans-serif";
  const width = ctx.measureText(text).width;
  if (width > object.w && width > 0) {
    fontSize = fontSize * object.w / width;
    ctx.font = fontSize + "px system-ui, sans-serif";
  }
  ctx.textBaseline = "top";
  if (object.align === "center") {
    ctx.textAlign = "center";
    ctx.fillText(text, object.x + object.w / 2, object.y);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(text, object.x, object.y);
  }
}

function drawObject(ctx, object) {
  ctx.save();
  ctx.globalAlpha = object.alpha === undefined ? 1 : object.alpha;
  const color = object.color || DEFAULT_OBJECT_COLOR;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  switch (object.type) {
    case "rect":
      ctx.fillRect(object.x, object.y, object.w, object.h);
      break;
    case "ellipse":
      ctx.beginPath();
      ctx.ellipse(object.x + object.w / 2, object.y + object.h / 2,
        Math.abs(object.w / 2), Math.abs(object.h / 2), 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "polygon":
      tracePath(ctx, object.points.map(
        point => [object.x + point[0] * object.w, object.y + point[1] * object.h]));
      ctx.closePath();
      ctx.fill();
      break;
    case "line":
      ctx.lineWidth = 3;
      tracePath(ctx, [[object.x, object.y], [object.x + object.w, object.y + object.h]]);
      ctx.stroke();
      break;
    case "text":
      drawTextObject(ctx, object);
      break;
    case "image": {
      const image = cachedImage(object.src);
      if (imageReady(image)) {
        ctx.drawImage(image, object.x, object.y, object.w, object.h);
      }
      break;
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------
// Rendering
// ------------------------------------------------------------------

function effectiveFeed() {
  const override = $("themeOverride").value;
  if (!override) return currentFeed;
  return { ...currentFeed, theme: override };
}

function iconUrlsOf(feed) {
  const urls = [];
  for (const slot of feed.slots) {
    if (slot.type === "icon-grid") {
      for (const launcher of slot.launchers) urls.push(launcher.icon);
    }
  }
  return urls;
}

function resolvedText(feed, palette) {
  return "theme: " + (feed.theme || "system") +
    " / 解決した配色: " + palette.name +
    "（背景 " + palette.bg + "、文字 " + palette.fg +
    "、区切り " + palette.separator + (palette.dim ? "、dimあり" : "") + "）";
}

function paintPreview(layout, composed, iconUrls) {
  const canvas = $("preview");
  canvas.width = layout.canvas.w;
  canvas.height = layout.canvas.h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const object of composed.board.objects) drawObject(ctx, object);
  composed.extras.forEach((extra, index) => {
    const image = cachedImage(iconUrls[index]);
    if (imageReady(image)) {
      ctx.drawImage(image, extra.x, extra.y, extra.w, extra.h);
    }
  });
}

function render() {
  if (!currentFeed) return;
  const feed = effectiveFeed();
  const diagnostics = feedDiagnostics(feed);
  if (!client.validFeed(feed)) {
    setStatus("検証で弾かれる配信です。" +
      (diagnostics.length ? "\n" + diagnostics.join("\n") : ""), true);
    $("resolved").textContent = "";
    lastRegions = [];
    return;
  }
  setStatus(diagnostics.join("\n"), false);

  const appearance = $("appearance").value;
  // Inside a widget the appearance cannot be read and the client
  // bakes the dark palette; app preview reads the real appearance.
  const darkAppearance = appearance !== "app-light";
  const layout = LAYOUTS[$("layout").value];
  const iconUrls = iconUrlsOf(feed);
  // Truthy placeholders keep composeSlots from drawing the ●
  // fallback; the real icons are drawn over the extras rects.
  const icons = iconUrls.map(() => ({}));
  const composed = client.composeSlots(feed, layout, icons, darkAppearance);
  lastRegions = composed.regions;
  lastCanvas = layout.canvas;
  $("resolved").textContent = resolvedText(feed, composed.palette);
  paintPreview(layout, composed, iconUrls);
}

function showFeed(feed) {
  currentFeed = feed;
  $("jsonEditor").value = JSON.stringify(feed, null, 2);
  render();
}

async function loadFromUrl(url) {
  setStatus("読み込み中…", false);
  try {
    const feed = await loadFeedFromUrl(url, (u, options) => fetch(u, options));
    showFeed(feed);
  } catch (error) {
    setStatus(error.message, true);
  }
}

// ------------------------------------------------------------------
// Controls
// ------------------------------------------------------------------

function onLoadUrl() {
  const url = $("feedUrl").value.trim();
  if (!url) {
    setStatus("配信JSONのURLを入力してください。", true);
    return;
  }
  history.replaceState(null, "", searchWithFeed(location.search, url));
  loadFromUrl(url);
}

function onApplyJson() {
  const parsed = parseFeedText($("jsonEditor").value);
  if (parsed.error) setStatus(parsed.error, true);
  else showFeed(parsed.feed);
}

function onPreviewClick(event) {
  if (!lastCanvas) return;
  const rect = event.target.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * lastCanvas.w;
  const y = (event.clientY - rect.top) / rect.height * lastCanvas.h;
  const hit = hitTarget(effectiveFeed(), lastRegions, x, y, client);
  $("clickResult").textContent = hit
    ? "タップ先: " + hit.label + " → " + hit.effectiveUrl
    : "この場所にタップ先はありません。";
}

function bindControls() {
  $("loadUrl").addEventListener("click", onLoadUrl);
  $("applyJson").addEventListener("click", onApplyJson);
  for (const id of ["themeOverride", "appearance", "layout"]) {
    $(id).addEventListener("change", render);
  }
  $("preview").addEventListener("click", onPreviewClick);
}

async function showInitialFeed(samples) {
  const feedUrl = feedUrlFromSearch(location.search);
  if (feedUrl) {
    $("feedUrl").value = feedUrl;
    await loadFromUrl(feedUrl);
  } else if (new URLSearchParams(location.search).has("feed")) {
    showFeed(samples.normal);
    setStatus("URLとして読めませんでした。", true);
  } else {
    showFeed(samples.normal);
  }
}

export async function init() {
  client = null;
  currentFeed = null;
  lastRegions = [];
  lastCanvas = null;
  imageCache.clear();
  try {
    client = await loadClientScript();
  } catch (error) {
    setStatus(error.message, true);
    return;
  }
  bindControls();
  await showInitialFeed(sampleFeeds());
}

// Browser entry point. Tests set up a DOM mock, import this
// module (which runs init once), then call init() per case.
init();
