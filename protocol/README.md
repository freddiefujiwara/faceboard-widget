# Feed v1

GET an HTTPS URL. The response is JSON.

- version: 1
- board: Board JSON (schema 1 or 2, static rendering in v1)
- boardUrl: optional HTTPS link for the board
- widgetUrl: optional HTTPS link for taps outside the board and launchers
- launchers: exactly 16 entries in row order (4 by 4)
  - name: short label
  - icon: HTTPS PNG or other supported image URL
  - type: app, web, shortcut
  - url: native app URL scheme, HTTPS URL or shortcuts://run-shortcut?name=...

See [sample.json](sample.json). Only open a target after a tap.

The system appearance changes only the widget background and launcher text. The board is always rendered as delivered, with its original colors.
