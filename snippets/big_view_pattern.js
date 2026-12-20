/*
 big_view_pattern.js  --  PATTERN (not wired): a second, larger copy of the same v8ui view in its own window

 WHAT   How duckScope shows the same view twice: the device strip holds the normal view, a subpatcher `p BigView` holds
        a second v8ui running THE SAME entry file in its own window. Both copies get every message through one
        send / receive pair named ---view, so state (levels, modes, colours) is identical without any JS-side sync.
 WHY    One entry file, two instances: no code is duplicated, and every parameter message reaches both views.
 Verified in duckScope; not yet loaded in the template. This file is documentation only: it is never loaded by Max.

 PATCH WIRING
   1. Every message the view understands (buffers, theme, parameter echoes ...) goes into [send ---view].
   2. The device view is [v8ui main_view.js] fed by [receive ---view]. The same [receive ---view] feeds the v8ui inside
      [p BigView]: a second [v8ui main_view.js] with the scripting name `bigView` (varname), also via [receive ---view].
      (--- makes the name per device instance, so two devices on two tracks never share views.)
   3. Open button (a plain live.text, NOT a Live parameter) -> [t b b]: the window is opened with [pcontrol] ->
      `open` to the p BigView; `; ---bigopen` can keep the window on top.
   4. Window-fill resize is done by the patch inside p BigView, not by the JS (v8ui has no patcher.wind): a qmetro (250 ms)
      -> thispatcher `window getsize` -> `script sendbox bigView presentation_rect <x> <y> <w> <h>`.
   5. Device on / off: live.thisdevice -> `active <0|1>` -> [send ---view] (both copies veil the frame).

 JS SIDE (main_view.js): detect the big copy by its varname and prefix its Console lines, so a line can be traced to the
 window that posted it:
*/

"use strict";

var me = this;                  // the jsthis object (box / patcher access from callbacks)
var isBig = false;              // true only in the second v8ui inside "p BigView" (varname bigView)
try { isBig = !!(me.box && me.box.varname === "bigView"); } catch (eBig) { isBig = false; }
var tag = isBig ? "stereoSplit[big]" : "stereoSplit";   // prefix of every Console line of this instance
var deviceActive = 1;           // 0 while the device is switched off (power button): paint() veils the frame

// active(v): device on / off (live.thisdevice via ---view). 0 = the whole frame is drawn dimmed. Repaints at once,
// because the qmetro may be idle while the transport is stopped.
function active(v) {
    deviceActive = v ? 1 : 0;
    mgraphics.redraw();
}

// paint(): draw the view, then veil it while the device is off (same background colour as the canvas).
function paintWithVeil() {
    // ... normal paint here ...
    if (!deviceActive) {
        mgraphics.set_source_rgba(0.078, 0.078, 0.078, 0.6);
        mgraphics.rectangle(0, 0, mgraphics.size[0], mgraphics.size[1]);
        mgraphics.fill();
    }
}

// Scale in the big copy: draw with a scale factor so text and bars grow with the window, e.g.
// clamp(min(w / 420, h / 169), 1, 3) of the first device built with this template.
