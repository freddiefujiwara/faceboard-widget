// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: key;
// Enter the complete HTTPS feed URL once. It is stored only in Keychain.
const KEYCHAIN_KEY = "FACEBOARD_WIDGET_FEED_URL";
const CACHE_FILE = "faceboard-widget-last.json";
const HTTPS_URL =
  /^https:\/\/(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(?::[0-9]+)?(?:[/?][^\s#\\]*)?$/i;

function normalizeFeedUrl(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return HTTPS_URL.test(url) ? url : null;
}

const CANCELLED = Symbol("cancelled");

async function promptFeedUrl(alreadySet) {
  const alert = new Alert();
  alert.title = "配信URL";
  alert.message = alreadySet
    ? "設定済みです。変更する場合は新しいURLを貼り付けてください。"
    : "HTTPSの配信URLを貼り付けてください。";
  alert.addSecureTextField("https://");
  alert.addAction("保存");
  alert.addCancelAction("キャンセル");
  const choice = await alert.presentAlert();
  return choice === -1 ? CANCELLED : alert.textFieldValue(0);
}

function saveFeedUrl(url) {
  try {
    // Do not mix data cached from a previous source with the new source.
    const fm = FileManager.local();
    const path = fm.joinPath(fm.cacheDirectory(), CACHE_FILE);
    if (fm.fileExists(path)) fm.remove(path);
    Keychain.set(KEYCHAIN_KEY, url);
    return true;
  } catch (e) {
    return false;
  }
}

async function showResult(title, message) {
  const done = new Alert();
  done.title = title;
  done.message = message;
  done.addAction("OK");
  await done.presentAlert();
}

async function main() {
  const entered = await promptFeedUrl(Keychain.contains(KEYCHAIN_KEY));
  if (entered === CANCELLED) return;
  const url = normalizeFeedUrl(entered);
  if (!url) {
    await showResult("保存しませんでした", "有効なHTTPSのURLを入力してください。");
  } else if (saveFeedUrl(url)) {
    await showResult("保存しました", "次回のウィジェット更新から反映されます。");
  } else {
    await showResult("保存しませんでした",
      "設定を保存できませんでした。もう一度お試しください。");
  }
}

await main();
Script.complete();
