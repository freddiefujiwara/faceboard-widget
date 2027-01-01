// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: magic;
// FaceboardWidgetLoader — place this file once in the Scriptable folder
// in iCloud Drive and point the home-screen widget at it.
//
// On each run it downloads the latest FaceboardWidget.js from the main
// branch of the public GitHub repository below, saves it as a cache
// file, and executes that downloaded code. Merging a pull request is
// therefore the deploy step. If the download fails, the cached copy
// from the last successful run is executed instead; if there is no
// cache yet, an error widget is shown. A timestamp query is
// appended so a CDN cache cannot serve a stale copy.

const SOURCE_URL =
  "https://raw.githubusercontent.com/freddiefujiwara/faceboard-widget/main/scriptable/FaceboardWidget.js";
const CACHE_NAME = "FaceboardWidgetCached";
const REFRESH_MINUTES = 15;

async function fetchLatest() {
  const req = new Request(`${SOURCE_URL}?t=${Date.now()}`);
  req.timeoutInterval = 5;
  const code = await req.loadString();
  if (!code || !code.includes("FaceboardWidget")) {
    throw new Error("unexpected response");
  }
  return code;
}

function addLine(widget, text, font, color, spacerAfter) {
  const line = widget.addText(text);
  line.font = font;
  line.textColor = color;
  if (spacerAfter) widget.addSpacer(spacerAfter);
  return line;
}

function errorWidget(message) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#1c1c1e");
  w.setPadding(14, 16, 14, 16);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  addLine(w, "FaceboardWidget", Font.mediumSystemFont(13), Color.white(), 4);
  const body = addLine(w, message, Font.systemFont(12), new Color("#aeaeb2"), 0);
  body.lineLimit = 3;
  return w;
}

const fm = FileManager.iCloud();
const cachePath = fm.joinPath(fm.documentsDirectory(), CACHE_NAME + ".js");

async function useCacheIfPresent() {
  if (!fm.fileExists(cachePath)) return false;
  if (!fm.isFileDownloaded(cachePath)) await fm.downloadFileFromiCloud(cachePath);
  return true;
}

async function prepareClient() {
  // Web taps should not wait for GitHub when a client is already cached.
  const cachedFirst = !config.runsInWidget &&
    typeof args.queryParameters.web === "string";
  try {
    if (cachedFirst && await useCacheIfPresent()) return true;
    const code = await fetchLatest();
    fm.writeString(cachePath, code);
    return true;
  } catch (e) {
    return useCacheIfPresent();
  }
}

let ready = await prepareClient();
if (ready) {
  // Executes the downloaded (or cached) FaceboardWidget code.
  try { await importModule(CACHE_NAME).main(); }
  catch (_) { ready = false; }
}
if (!ready) {
  const w = errorWidget("最新版を取得できませんでした。通信状態を確認してください。");
  if (config.runsInWidget) {
    Script.setWidget(w);
  } else {
    await w.presentMedium();
  }
  Script.complete();
}
