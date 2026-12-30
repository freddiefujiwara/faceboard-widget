// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: key;
// Enter the complete HTTPS feed URL once. It is stored only in Keychain.
const KEYCHAIN_KEY = "FACEBOARD_WIDGET_FEED_URL";
const CACHE_FILE = "faceboard-widget-last.json";

function normalizeFeedUrl(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return /^https:\/\/(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(?::[0-9]+)?(?:[/?][^\s#\\]*)?$/i.test(url) ? url : null;
}

async function main() {
  const alreadySet = Keychain.contains(KEYCHAIN_KEY);
  const alert = new Alert();
  alert.title = "配信URL";
  alert.message = alreadySet
    ? "設定済みです。変更する場合は新しいURLを貼り付けてください。"
    : "HTTPSの配信URLを貼り付けてください。";
  alert.addSecureTextField("https://");
  alert.addAction("保存");
  alert.addCancelAction("キャンセル");
  const choice = await alert.presentAlert();
  if (choice === -1) return;

  const url = normalizeFeedUrl(alert.textFieldValue(0));
  const done = new Alert();
  if (!url) {
    done.title = "保存しませんでした";
    done.message = "有効なHTTPSのURLを入力してください。";
  } else {
    try {
      // Do not mix data cached from a previous source with the new source.
      const fm = FileManager.local();
      const path = fm.joinPath(fm.cacheDirectory(), CACHE_FILE);
      if (fm.fileExists(path)) fm.remove(path);
      Keychain.set(KEYCHAIN_KEY, url);
      done.title = "保存しました";
      done.message = "次回のウィジェット更新から反映されます。";
    } catch (e) {
      done.title = "保存しませんでした";
      done.message = "設定を保存できませんでした。もう一度お試しください。";
    }
  }
  done.addAction("OK");
  await done.presentAlert();
}

await main();
Script.complete();
