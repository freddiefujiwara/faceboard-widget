# Feed v1

GET an HTTPS URL. The response is JSON.

- version: 1
- board: Board JSON (schema 1 or 2, static rendering in v1)
- darkBoard: optional Board JSON for dark appearance (same validation as board)
- fallbackAppearance: optional light or dark, used if appearance detection is unavailable (default light)
- boardUrl: optional HTTPS link for the board
- launchers: exactly 16 entries in row order (4 by 4)
  - name: short label
  - icon: HTTPS PNG or other supported image URL
  - type: app, web, shortcut
  - url: native app URL scheme, HTTPS URL or shortcuts://run-shortcut?name=...

See [sample.json](sample.json). Only open a target after a tap.

The widget background and text use native dynamic colors. The optional darkBoard is selected when the script renders. Home-screen image theme changes depend on the next refresh and best-effort local appearance detection. Set the Scriptable widget parameter to light or dark to override it.
