# Feed v1

GET an HTTPS URL. The response is JSON.

## Slots

- version: 1
- direction: optional, "vertical" (default) or "horizontal"
- theme: optional, "system" (default), "light", "dark", or "muted"
  - "system": follows the iOS appearance where it can be read
    (in-app preview). Board/grid canvas slices are images with
    baked colors, and Scriptable cannot read the appearance inside
    a widget: Device.isUsingDarkAppearance is unsupported there
    and returns false even on a dark-appearance device, so the
    client ignores it in a widget and bakes the dark palette at
    widget refresh. Native widget
    chrome (widget, slot and cell backgrounds) is fixed to that
    same resolved palette -- never a dynamic color -- so the
    native bands around the slices cannot drift to the other
    scheme and mix the screen. Use "light"/"dark" when the whole
    widget must be fixed to one scheme.
  - "light": fixed white background, near-black text.
  - "dark": fixed dark chrome palette.
  - "muted": dark, low stimulation; supplied boards are dimmed and
    their text softened.
  Board objects keep their own colors under every theme except
  "muted", which dims full-board backgrounds and softens board text,
  unless the board slot carries a palette mapping (below).
- widgetUrl: optional fallback tap target for taps outside the
  slots, with the same forms as a board/text slot url (HTTPS URL,
  native app URL scheme including the root Settings launcher
  "prefs:root", or shortcuts://run-shortcut?name=...). It is only
  applied when no slot has its own target, so it never swallows
  cell or slot taps.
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
  - icon-grid: {type:"icon-grid", launchers:[...], columns?, gridLines?}
  - text-grid: {type:"text-grid", launchers:[...], columns?, gridLines?}
    gridLines is optional and defaults to true: separator lines
    between cells. Set "gridLines":false in the feed to draw the
    grid without lines; icons, labels, positions, colors and tap
    targets are unchanged. A non-boolean value, or gridLines on a
    non-grid slot, rejects the feed.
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

See [sample.json](sample.json). Only open a target after a tap.
