// DOM glue for the feed simulator. Pure helpers are in
// simulator-core.js (unit-tested); validation, palette resolution
// and slot composition come from the client itself
// (scriptable/FaceboardWidget.js, copied next to this file when
// published to GitHub Pages), so the preview matches the widget.
import {
  feedUrlFromSearch, searchWithFeed, patternForMinutes,
  minutesFromTimeText, parseFeedText, loadFeedFromUrl,
  feedDiagnostics, tapTargets, hitTarget, sampleFeeds,
} from "./simulator-core.js";

const $ = (id) => document.getElementById(id);
const LAYOUTS = {
  portrait: { canvas: { w: 675, h: 1200 } },
  large: { canvas: { w: 1000, h: 1000 } },
  landscape: { canvas: { w: 1200, h: 675 } },
};
const PATTERN_LABELS = {
  night: "22:00–4:00 おやすみ（全面board）",
  morning: "7:00–8:00 グラフ2枚",
  normal: "それ以外 board＋16アイコン",
};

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

function drawObject(ctx, object) {
  ctx.save();
  ctx.globalAlpha = object.alpha === undefined ? 1 : object.alpha;
  const color = object.color || "#214267";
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
      ctx.beginPath();
      object.points.forEach((point, index) => {
        const x = object.x + point[0] * object.w;
        const y = object.y + point[1] * object.h;
        if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      break;
    case "line":
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(object.x, object.y);
      ctx.lineTo(object.x + object.w, object.y + object.h);
      ctx.stroke();
      break;
    case "text": {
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
      break;
    }
    case "image": {
      const image = cachedImage(object.src);
      if (image.complete && image.naturalWidth > 0) {
        ctx.drawImage(image, object.x, object.y, object.w, object.h);
      }
      break;
    }
  }
  ctx.restore();
}

function effectiveFeed() {
  const override = $("themeOverride").value;
  if (!override) return currentFeed;
  return { ...currentFeed, theme: override };
}

function render() {
  if (!client || !currentFeed) return;
  const feed = effectiveFeed();
  const diagnostics = feedDiagnostics(feed);
  const valid = client.validFeed(feed);
  $("jsonView").textContent = JSON.stringify(currentFeed, null, 2);
  if (!valid) {
    setStatus("クライアントの検証（validFeed）で弾かれる配信です。" +
      (diagnostics.length ? "\n" + diagnostics.join("\n") : ""), true);
    $("resolved").textContent = "";
    $("targets").replaceChildren();
    lastRegions = [];
    return;
  }
  setStatus(diagnostics.length ? diagnostics.join("\n") : "検証OK（validFeed）。", false);

  const appearance = $("appearance").value;
  // Inside a widget the appearance cannot be read and the client
  // bakes the dark palette; app preview reads the real appearance.
  const darkAppearance = appearance !== "app-light";
  const layout = LAYOUTS[$("layout").value];
  const iconUrls = [];
  for (const slot of feed.slots) {
    if (slot.type === "icon-grid") {
      for (const launcher of slot.launchers) iconUrls.push(launcher.icon);
    }
  }
  // Truthy placeholders keep composeSlots from drawing the ●
  // fallback; the real icons are drawn over the extras rects.
  const icons = iconUrls.map(() => ({}));
  const composed = client.composeSlots(feed, layout, icons, darkAppearance);
  lastRegions = composed.regions;
  lastCanvas = layout.canvas;

  const palette = composed.palette;
  $("resolved").textContent =
    "theme: " + (feed.theme || "system") +
    " / 解決した配色: " + palette.name +
    "（背景 " + palette.bg + "、文字 " + palette.fg +
    "、区切り " + palette.separator + (palette.dim ? "、dimあり" : "") + "）";

  const canvas = $("preview");
  canvas.width = layout.canvas.w;
  canvas.height = layout.canvas.h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const object of composed.board.objects) drawObject(ctx, object);
  composed.extras.forEach((extra, index) => {
    const image = cachedImage(iconUrls[index]);
    if (image.complete && image.naturalWidth > 0) {
      ctx.drawImage(image, extra.x, extra.y, extra.w, extra.h);
    }
  });

  const list = $("targets");
  list.replaceChildren();
  for (const target of tapTargets(feed, client)) {
    const item = document.createElement("li");
    item.textContent = target.label + ": " + target.feedUrl +
      (target.effectiveUrl !== target.feedUrl
        ? " → 実際は " + target.effectiveUrl : "");
    list.appendChild(item);
  }
}

function showFeed(feed) {
  currentFeed = feed;
  render();
}

async function loadFromUrl(url) {
  setStatus("読み込み中: " + url, false);
  try {
    const feed = await loadFeedFromUrl(url, (u, options) => fetch(u, options));
    showFeed(feed);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function updatePatternLabel() {
  const minutes = minutesFromTimeText($("simTime").value);
  const pattern = minutes === null ? null : patternForMinutes(minutes);
  $("patternLabel").textContent = pattern ? PATTERN_LABELS[pattern] : "";
  return pattern;
}

async function init() {
  try {
    client = await loadClientScript();
  } catch (error) {
    setStatus(error.message, true);
    return;
  }
  const samples = sampleFeeds();
  document.querySelectorAll("[data-sample]").forEach((button) => {
    button.addEventListener("click", () => showFeed(samples[button.dataset.sample]));
  });
  $("loadUrl").addEventListener("click", () => {
    const url = $("feedUrl").value.trim();
    if (!url) {
      setStatus("配信JSONのURLを入力してください。", true);
      return;
    }
    history.replaceState(null, "", searchWithFeed(location.search, url));
    loadFromUrl(url);
  });
  $("loadPaste").addEventListener("click", () => {
    const parsed = parseFeedText($("paste").value);
    if (parsed.error) setStatus(parsed.error, true);
    else showFeed(parsed.feed);
  });
  for (const id of ["themeOverride", "appearance", "layout"]) {
    $(id).addEventListener("change", render);
  }
  $("simTime").addEventListener("input", updatePatternLabel);
  $("loadPatternSample").addEventListener("click", () => {
    const pattern = updatePatternLabel();
    if (pattern) showFeed(samples[pattern]);
  });
  $("preview").addEventListener("click", (event) => {
    if (!currentFeed || !lastCanvas) return;
    const rect = event.target.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * lastCanvas.w;
    const y = (event.clientY - rect.top) / rect.height * lastCanvas.h;
    const hit = hitTarget(effectiveFeed(), lastRegions, x, y, client);
    $("clickResult").textContent = hit
      ? "タップ先: " + hit.label + " → " + hit.effectiveUrl + "（実際には開きません）"
      : "この場所にタップ先はありません。";
  });
  updatePatternLabel();

  const feedUrl = feedUrlFromSearch(location.search);
  if (feedUrl) {
    $("feedUrl").value = feedUrl;
    await loadFromUrl(feedUrl);
  } else if (new URLSearchParams(location.search).has("feed")) {
    setStatus("?feed= の値がURLとして読めませんでした。", true);
    showFeed(samples.normal);
  } else {
    showFeed(samples.normal);
  }
}

init();
