# Feed v1

GET an HTTPS URL. The response is JSON.

## Slots (current form)

- version: 1
- direction: optional, "vertical" (default) or "horizontal"
- theme: optional, "system" (default), "light", "dark", or "muted"
  - "system": follows the iOS appearance. Native widget chrome uses
    a dynamic color, so it switches with the appearance at once.
    Board/grid canvas slices are images with baked colors, and
    Scriptable cannot read the appearance inside a widget
    (Device.isUsingDarkAppearance is unsupported there), so slice
    colors resolve where the appearance is readable (in-app
    preview) and otherwise fall back to the dark palette at widget
    refresh. Use "light"/"dark" when the whole widget must be fixed.
  - "light": fixed white background, near-black text.
  - "dark": fixed dark chrome palette.
  - "muted": dark, low stimulation; supplied boards are dimmed and
    their text softened.
  Board objects keep their own colors under every theme except
  "muted", which dims full-board backgrounds and softens board text,
  unless the board slot carries a palette mapping (below).
- widgetUrl: optional HTTPS link for taps outside the slots
- slots: 1-8 components in order. Each has an optional weight
  (share of the main axis, default 1) and is one of:
  - board: {type:"board", board:<Board JSON schema 1 or 2>, palette?, url?}
    One board serves both appearances: palette is a color mapping
    table {light:{"#from":"#to",...}, dark:{...}} (keys and values
    are #RRGGBB, at most 64 entries per side). The client resolves
    the appearance and recolors the board's objects through the
    matching table: "light" (or "system" in light appearance) uses
    palette.light, "dark"/"muted" (or "system" in dark appearance)
    uses palette.dark, with "muted" then dimming as above. Colors
    missing from the table, colorless objects, a missing side, and
    boards without a palette keep their authored colors, so a
    partial table is safe and a single board keeps working under
    every theme. A malformed palette rejects the feed. Note the
    widget limitation under "system" above: inside a widget the
    appearance cannot be read, so at widget refresh the dark table
    is applied; the light table appears in in-app preview, or
    everywhere under theme:"light".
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

Example: one full board that follows the appearance, shipped as a
single drawing plus a color mapping table:

```json
{"version":1,"theme":"system","slots":[
  {"type":"board",
   "board":{"schema":2,"demo":true,"orientation":"portrait","objects":[
     {"id":"bg","type":"rect","x":0,"y":0,"w":675,"h":1200,"color":"#111111"},
     {"id":"label","type":"text","text":"Hello","x":10,"y":10,"w":300,"h":40,"color":"#EEEEEE"}]},
   "palette":{
     "light":{"#111111":"#FFFFFF","#EEEEEE":"#1A1A1A"},
     "dark":{"#111111":"#172833","#EEEEEE":"#D6E5EC"}}}]}
```

## Legacy form

- board: Board JSON (schema 1 or 2, static rendering in v1).
- palette: optional color mapping table for the board, as in slots.
- boardUrl: optional HTTPS link for the board
- mode: optional, "grid" (default, board plus icon launchers) or
  "board" (full portrait Board JSON, text-only launchers, muted theme).
  The client never infers the mode from content.
- columns: optional grid width, 1-8, default 4
- launchers: as above

Legacy feeds map to [board, icon-grid] or [board, text-grid] slots.
See [sample.json](sample.json). Only open a target after a tap.
