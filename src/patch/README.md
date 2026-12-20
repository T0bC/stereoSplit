# src/patch — the device patch, split by concern

`stereoSplit.amxd` is a Max patch (JSON) with a small binary header. This folder is that patch, split into
files you can read, diff and grep. `python3 tools/amxd.py pack` merges it back into the device;
`python3 tools/amxd.py unpack` splits the device into it again (only needed after saving in the Max editor).

## Max basics in 30 seconds

- A patch is a list of **boxes** (objects like `metro 50`, UI controls, comments) and **patchlines**
  (wires from an outlet of one box to an inlet of another).
- Every box has an **id** like `obj-91`. Max assigns it when the box is created. It has **no meaning**:
  it is just how patchlines name their ends. `obj-22:0 -> obj-23:0` = outlet 0 of `obj-22` into inlet 0 of
  `obj-23`.
- Boxes that are scripted or are UI controls also have a **varname** (`mainView`, `infoIcon`).
  That is the readable name; use it where you can.
- To find out what an id is, don't search the files by hand:

```sh
python3 tools/patch.py show obj-91       # section + full box JSON (also: show mainView)
python3 tools/patch.py wires obj-91      # what goes in and out, with the box at the other end
python3 tools/patch.py find "prepend"    # boxes containing a text
python3 tools/patch.py section           # all sections with box / line counts
python3 tools/patch.py section buffers   # the boxes and lines of one section
python3 tools/patch.py next-id           # free id for a new box
```

## Files

| File | What it is | Edit it? |
|---|---|---|
| `sections/NN_<name>.json` | the boxes and patchlines of one concern, **one per line** (a box = one grep hit). A patchline sits in the section of its **source** box. Each section starts with a Max comment box that says what it does. | **yes** — this is where patch changes happen |
| `sections.json` | manifest: which box id belongs to which section. Section order = file number `NN`. | yes, when you add / move / delete a box |
| `order.json` | **generated** by `unpack`: the box order (= z-order, which box is drawn on top) and the patchline order of the device, so `pack` rebuilds it byte for byte. | **no** — new boxes / lines need no entry, deleted ones are ignored |
| `patcher.json` | patcher-level settings (window size, latency, fonts, ...). `"@sections"` / `"@parameters.json"` mark where boxes, lines and the parameter table are put back. | rarely |
| `parameters.json` | Live parameter table (box id -> parameter names) and `parameterbanks` (Push / control surface pages). | when you add a Live parameter |

The `"_about"` key at the top of `sections.json` and `order.json` is a note for readers; the tools ignore it.

## Sections

| Section | Concern |
|---|---|
| `audio_io` | `plugin~ 1 2` (main L / R) -> gen~ inlets 1 / 2; `plugout~` plays gen~ outlets 1 / 2 (3 boxes) |
| `dsp_gen` | the `gen~` box (2 in, 2 out); its code lives in `gen/main.genexpr` (the codebox only holds `// @include gen/main.genexpr`); split pan (`gen/lib/split_pan.genexpr`), output peak L / R, slow stats and one grain per 256 samples of the input and the output pair (`stereo_stats`, `bands`, `grains`) into `---meta` / `---grains` (layouts: PLAN §3.2) |
| `buffers` | `buffer~ ---meta` (16 x 1), `buffer~ ---grains` (5120 x 1) and the load-time setup: `loadbang` -> one `t b b b b b` fixes the order (1 `grainBuf ---grains` and 2 `metaBuf ---meta` to gen~, 3 `buffers ---meta ---grains` to the view, 4 `theme` to the view, 5 start the redraw `qmetro`) |
| `main_view` | `v8ui main_view.js` (the scope = the whole UI, presentation [4, 4, 392, 161]; draws legend / chips / info icon + update dot / tooltip / readout itself and writes the hovered element's help into its own `annotation` / `annotation_name`; inlet also gets `update <0\|1>`; outlet 0 = colour tokens, outlet 1 = `position` / `width` / `autogain` / `about` to `controls`), its `qmetro 33` redraw timer, `live.colors` (theme tokens; its bang outlet re-sends `theme`) |
| `live_ready` | `live.thisdevice` (Live API ready) -> the `check` message of the update check |
| `about` | `v8ui info_icon.js` (varname `infoIcon`, hidden: not in the presentation, draws nothing, because the full-size scope would cover it; gets the icon click as the int 1 from `controls`' `route`, and `update <0\|1>`) -> `route open` -> `; max launchbrowser $1`; `js update_check.js` with its `check` message and `qmetro 2000` -> `poll`; its `update <0\|1>` goes to `infoIcon` and to `mainView` (red dot on the icon the scope draws) |
| `controls` | Position and Width `live.numbox` (Live parameters) -> `panPos $1` / `panWidth $1` -> gen~ and `setPosition $1` / `setWidth $1` -> view; `route position width autogain about` (from the view outlet 1) -> back into the numboxes / the Auto Gain toggle / `infoIcon` (icon click). The numboxes have no presentation rect (hidden parameters; the scope is the control surface) |

## Parameters

| Longname | Box | Range / unit style | Default | gen~ Param |
|---|---|---|---|---|
| Position | `live.numbox` `Position` | -50..50, unit style Pan (displays 50L..C..50R) | 0 (C) | `panPos` (/ 50 -> -1..1) |
| Width | `live.numbox` `Width` | -100..100, unit style % (negative = L / R swap) | 100 | `panWidth` (/ 100 -> -1..1) |

Position / Width are float, Bipolar modulation. Push bank 1 ("Position") holds Position, Width. Every box with a longname must be in
`parameters.json` (and in a bank).

## Adding to the template

1. New box: put its `{"box": ...}` line into the right section file, its id into `sections.json`
   (`python3 tools/patch.py next-id`). Copy boxes from `templates/*.json` or from a Max-saved device, never write Max JSON by hand.
2. New Live parameter: add it to `parameters.json` (and to a bank).
3. New concern: add a `NN_<name>.json` file and a `sections.json` entry; the order of the keys is the file number.
4. `python3 tools/amxd.py pack`, then `check`, `lint`, `python3 tools/run_tests.py`.
