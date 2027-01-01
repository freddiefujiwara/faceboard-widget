# Faceboard Widget

A home screen widget with a configurable data source.

## Setup (iPhone)

### 1. Install Scriptable

Install [Scriptable](https://scriptable.app/) on your iPhone.

### 2. Add two scripts

Open each link below. Copy all the code into a new Scriptable script.
Use these exact names.

| Script name | Code |
| --- | --- |
| FaceboardWidgetLoader | [Copy code](https://raw.githubusercontent.com/freddiefujiwara/faceboard-widget/main/scriptable/FaceboardWidgetLoader.js) |
| FaceboardWidgetSetup | [Copy code](https://raw.githubusercontent.com/freddiefujiwara/faceboard-widget/main/scriptable/FaceboardWidgetSetup.js) |

You do not need to install FaceboardWidget.js.

### 3. Set your data source

1. Run **FaceboardWidgetSetup**.
2. Paste your HTTPS data source URL.
3. Tap **保存** (Save).

Use a URL that returns JSON in the supported format. The full URL is saved in Keychain. You can run Setup again to change it.

### 4. Add the widget

1. Touch and hold your iPhone home screen.
2. Add an extra large portrait Scriptable widget (or a large widget).
3. Edit the widget and choose **FaceboardWidgetLoader**.

Done. The loader downloads the latest widget code from GitHub.

## How it works

```text
iPhone → Loader → Client → Data source
                  GitHub    Your HTTPS URL
```

The client reads data from your server. It uses cached data when the server is offline. The loader updates the client automatically.

The screen is a list of slots. Each slot is one component, and the
client renders them in order:

- `board`: a Board JSON (landscape or portrait), optional `url`
  tap target for the whole board (HTTPS, app scheme, or shortcut),
  and an optional `palette` color mapping table
  (`{light:{"#from":"#to"},dark:{...}}`) so one drawing recolors
  for light and dark appearances
- `icon-grid`: launchers with icons and labels
- `text-grid`: launchers as text only
- `text`: a single line of text, optional link

Slots stack vertically, or horizontally with `direction:"horizontal"`.
Each slot's `weight` shares the main axis. `theme:"system"` (the
default) follows the iOS appearance, `"light"`/`"dark"` fix it, and
`"muted"` is a dark, low-stimulation palette. Launcher count is generic (1-64) and `columns`
(1-8, default 4) sets grid width. Patterns such as one full board,
two boards, board plus icon grid, grid only, and text only are all
slot combinations. Rendering slices the composed canvas per tap
target, so every board, text, and grid cell keeps its own link.

Slots are the only feed form. See the
[feed specification](protocol/README.md).

## Development

```sh
npm test
```

Tests use Scriptable API mocks. To test a real data source, set FEED_URL in your shell and run `npm run test:live`. Actual iPhone drawing and launching still need a device test. See the [feed specification](protocol/README.md).

## Simulator (GitHub Pages)

The simulator previews a feed JSON in the browser without waiting
for the widget to refresh: slot layout, theme
(system/light/dark/muted), palette recoloring and tap targets.
Validation, palette resolution and slot composition run the client
code itself (`scriptable/FaceboardWidget.js`), so the preview
matches the widget.

Open the published page and pass the feed URL:

```text
https://freddiefujiwara.github.io/faceboard-widget/?feed=<feed JSON URL>
```

The URL can also be typed into the page; loading it updates the
`?feed=` parameter so the link can be shared. Pasting JSON into the
page is a fallback for feeds the browser cannot read: a feed URL
served without an `Access-Control-Allow-Origin` CORS header (for
example a Google Apps Script web app) cannot be fetched from the
simulator page, and the page says so instead of failing silently.
Dummy samples (full board, board plus icon grid, two graph boards,
text grid) and a time-of-day pattern check (22:00-4:00 night,
7:00-8:00 morning graphs, otherwise normal) are built in.

Publishing: `.github/workflows/pages.yml` assembles `simulator/`
plus `scriptable/FaceboardWidget.js` and pushes it to the
`gh-pages` branch on every push to `main`. GitHub Pages must be set
to deploy from the `gh-pages` branch (root) in the repository
settings.
