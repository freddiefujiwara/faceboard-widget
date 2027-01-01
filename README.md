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

Tests use Scriptable API mocks and a DOM/canvas mock for the
simulator, and enforce 100% line/branch/function coverage over the
JavaScript they load (the three Scriptable files and both simulator
modules). Workflow YAML, the HTML page itself, and real browser /
iPhone drawing and launching are outside that coverage and still
need a device check. To test a real data source, set FEED_URL in
your shell and run `npm run test:live` (opt-in; it never runs in
CI). See the [feed specification](protocol/README.md).

## Simulator (GitHub Pages)

Open the page with a feed URL. The page uses the faceboard product
page's own logo and wordmark files, palette, type scale, spacing,
radii and shadows. On a PC the title, usage line, URL input and
details sit on the left and the preview on the right; on a phone
they stack vertically. Theme, appearance, shape and the editable
feed JSON are always shown, each with a one-line explanation; tapping the
preview shows that spot's tap target. Validation, palette resolution and slot composition run the
client code itself
(`scriptable/FaceboardWidget.js`), so the preview matches the
widget. A feed URL served without a CORS header cannot be fetched
from the page; paste its JSON into the feed JSON editor instead.

```text
https://freddiefujiwara.github.io/faceboard-widget/?feed=<feed JSON URL>
```

Publishing: `.github/workflows/pages.yml` assembles `simulator/`
plus `scriptable/FaceboardWidget.js` and pushes it to the
`gh-pages` branch on every push to `main`. GitHub Pages must be set
to deploy from the `gh-pages` branch (root) in the repository
settings.
