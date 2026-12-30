# Faceboard Widget

FaceboardWidget is a home-screen widget for the
[Scriptable](https://scriptable.app/) app on iPhone. The medium
widget follows the owner's reference image (2026-12-20): a dark
blue-grey background with rounded cards and thin borders. At the
top left, a date pill (for example "SUN 20") sits beside the
weather (icon, min/max temperature, rain chance as a bare
percentage in accent colour), tapping through to the Yahoo!
Weather app. Below it, a "予定" heading (no count)
precedes upcoming events (starting at or after now, through the
next 30 days via `events.upcoming`, nearest first, up to eight as
before, with tomorrow prefixed 明日 and later days carrying their
date, and no heading or line at all when there are none; until
calendar-gas serves `upcoming`, today + tomorrow are used),
tapping through to Google Calendar.
The right column stacks, top to bottom: per-SNS unread pills
(`reader.snsUnreadBySns`: 𝕏 / ◎ Instagram / @ Threads icon +
count, dark red tint when positive, plain card at zero or
unknown; these are the unread counts in /reader's five 個人
notification feeds, split by service, each pill opening its own
app — X via `twitter://timeline`, Instagram via `instagram://`,
Threads via `barcelona://mainfeed`, none of them officially
documented — and falling back to the single `reader.snsUnread`
total badge in one wide pill opening /reader until reader-gas
serves the split); one card with the asset delta
(`asset.deltaPercent`, labelled 資産) and follower delta
(`social.followersDelta`, labelled フォロワー数) side by side
across a thin divider,
each half tapping through to /asset and /social; one card with
sleep (`health.sleepMinutes`, shown as hours:minutes like the
Health app) and the previous day's step count
(`health.stepsPreviousDay`, for example "14,541歩") side by side,
labelled 睡眠 / 歩数 with the date at the card's top right
(`health.sleepAsOf` / `health.stepsAsOf`, shown once when they
match and labelled ("睡眠12/19 · 歩数12/18") when they differ,
so neither is compared against the wrong day), tapping through
to the Health app; and Gemini / Dot / Claude duet icons, each in
its own pill (Gemini opens via googlegemini://; it did not open
anything earlier only because the Gemini app was uninstalled,
found 2026-12-17, and the app has been reinstalled — device
verification pending). The medium widget is wider than the
reference image, so the card numbers are a little smaller than
the image to keep eight event lines and every card inside the
height budget.

The widget makes one GET to the configured HTTPS data source URL.
It reads the JSON response and renders the sections it returns.
A missing or null section shows "—". The current display still
uses the original data format; the Board JSON and launcher feed
will be added separately.

## How it works

- `FaceboardWidget.js` is the widget itself. This repository is its
  master copy.
- `FaceboardWidgetLoader.js` is a small loader that runs on the iPhone.
  On each run it downloads the latest `FaceboardWidget.js` from the main
  branch of this repository, saves it as a cache file, and executes
  that downloaded code. Merging a pull request is therefore the
  deploy step: the widget on the home screen picks up the new
  version on its next refresh.
- If the download fails (for example, offline), the loader runs the
  cached copy from the last successful run instead. If there is no
  cache yet, it shows an error widget.
- The loader adds a timestamp to get the latest code. Data requests
  use the exact configured URL and send a no-cache request header.
- The loader itself lives on the iPhone, so merging a change to
  `FaceboardWidgetLoader.js` does not update the device copy. Replace
  `FaceboardWidgetLoader.js` in the Scriptable folder in iCloud Drive
  with the new version from this repository once, by hand.
- `FaceboardWidgetSetup.js` lets you save or change the HTTPS
  data source URL. It stores the full URL in the Scriptable
  Keychain under `FACEBOARD_WIDGET_FEED_URL`. The URL is never
  shown back or written to the cache.
- The widget uses the last good JSON from
  `faceboard-widget-last.json` in the Scriptable cache folder
  if the configured data source is offline. Changing the URL
  clears the old data cache.

## Setup

1. Install Scriptable on your iPhone.
2. Copy `FaceboardWidgetLoader.js` and `FaceboardWidgetSetup.js`
   to Scriptable.
3. Run FaceboardWidgetSetup. Paste your full HTTPS data source
   URL and tap 保存.
4. Add a Scriptable widget and select FaceboardWidgetLoader.
5. To change the URL later, run FaceboardWidgetSetup again.

The old StatusBoard scripts and token setting are no longer used.
If you used an older version, select the new loader and set your
data source URL once.

## Tests

All three source files (`FaceboardWidget.js`, `FaceboardWidgetLoader.js`,
`FaceboardWidgetSetup.js`) are tested with Node's built-in test runner.
The pure logic is tested directly; drawing, the
Keychain/Request/FileManager shell, the loader and the setup script
run against Scriptable API mocks, so line coverage is measured over
every source file. No dependencies are needed:

```sh
npm test
# or directly:
node --experimental-test-coverage --test tests/faceboard-widget.test.mjs
```

`npm test` (via `tests/run.mjs`) prints the coverage table (line /
branch / function percentages and uncovered lines) after the test
results, and in GitHub Actions also surfaces it as a run annotation
and job summary. The runner also gates on coverage: every source
file must be in the table with 100% line and function coverage and
at least 99% branch coverage, or the test run fails.

The suite also checks the layout geometry budget: the `LAYOUT`
constants in `FaceboardWidget.js` (padding, column widths, gaps, event
line count) must keep minimum padding and fit an assumed medium
widget size, so squeezing the layout too far fails in CI. This is
not a visual check — real glyph widths, Scriptable line heights,
the widget corner radius and per-device widget sizes can only be
confirmed on the device.

## Notes

- No secret information (tokens, magic links, device IDs) is kept in
  this repository. Data source URLs are stored only in Keychain.
- The widget was previously kept in the
  [shortcuts](https://github.com/freddiefujiwara/shortcuts) repository
  as SuperWidget and moved here in December 2026.
