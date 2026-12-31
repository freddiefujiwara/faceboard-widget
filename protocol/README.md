# Feed v1

GET an HTTPS URL. The response is JSON.

## Slots

- version: 1
- direction: optional, "vertical" (default) or "horizontal"
- theme: optional, "system" (default) or "muted" (dark, low stimulation;
  supplied boards are dimmed and their text softened)
- widgetUrl: optional HTTPS link for taps outside the slots
- slots: 1-8 components in order. Each has an optional weight
  (share of the main axis, default 1) and is one of:
  - board: {type:"board", board:<Board JSON schema 1 or 2>, url?}
  - icon-grid: {type:"icon-grid", launchers:[...], columns?}
  - text-grid: {type:"text-grid", launchers:[...], columns?}
  - text: {type:"text", text:"...", url?}
- board/text slot url: optional tap target for the whole slot, with
  the same forms as a launcher url (HTTPS URL, native app URL scheme,
  or shortcuts://run-shortcut?name=...). The kind is inferred from
  the URL. Without it, tapping the slot falls through to the
  widget's default action. Grid slots take no slot-level url; each
  cell keeps its own launcher url.
- launchers: 1-64 entries in row order; columns is 1-8, default 4
  - name: short label
  - icon: HTTPS image URL, required in icon-grid, ignored in text-grid
  - type: app, web, shortcut
  - url: native app URL scheme, HTTPS URL or shortcuts://run-shortcut?name=...

Example: a full portrait board with text-only launchers (no icons):

```json
{"version":1,"theme":"muted","slots":[
  {"type":"board","board":{},"url":"https://example.com/board","weight":430},
  {"type":"text-grid","launchers":[],"columns":4,"weight":770}]}
```

Two boards side by side: direction:"horizontal" with two board slots.
Grid only, text only, and board plus icon grid are the same mechanism
with different slot lists.

See [sample.json](sample.json). Only open a target after a tap.
