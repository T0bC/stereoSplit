/*
 main_view.js  --  stereoSplit v8ui entry file: messages, state, paint orchestration

 WHAT   A placeholder view: a themed background with the device name. It is the clean base the real view is built on.
        gen~ (gen/main.genexpr) writes into the meta buffer; this file binds that buffer but does not draw from it yet.
 WHY    The code is split by concern. THIS file keeps only what must be a v8ui global: the message handlers called from the
        patch, the state they set, and the paint() order. The drawing lives in modules (loaded with require, see loadModule):
          js/core/prims.js         fillRect / label / hline / vline / fmtDb
          js/core/placeholder.js   background + device name
        Further modules are loaded with the same loadModule pattern and added to modulesOk.
 MODULE LOADING: loadModule(sub, name) tries require("./<sub>/<name>") (verified in Live), then require("<name>") as a
        fallback. If both fail: Console line "stereoSplit: could not load module <name>" and the view shows a red hint. On
        success one line (only while DEBUG): "stereoSplit: modules loaded via <pattern>".
 COLOURS: from Live theme tokens (live_control_bg background, live_control_fg text). The `theme` message asks live.colors
        for the tokens (outlet 0); the replies `<token> r g b a` arrive in anything().

 Messages (from the patch):
   buffers <metaName>   bind the meta buffer~ (sent at loadbang)
   bang                 redraw (driven by a qmetro, ~30 fps)
   theme                request the theme colours (outlet 0 -> live.colors, replies come back as `<token> r g b a`)
 v8ui handler (no message needed): onresize.
 Outlet 0: colour token names for live.colors.
*/

"use strict";

autowatch = 1;                  // re-load this file automatically when it is saved
inlets = 1;
outlets = 1;                    // outlet 0: colour token names for live.colors

mgraphics.init();
mgraphics.relative_coords = 0;   // pixel coordinates, (0,0) top-left
mgraphics.autofill = 0;

var DEBUG = (typeof DEBUG_ON !== "undefined") ? DEBUG_ON : false;  // informational Console output (tests set DEBUG_ON); errors always print
var tag = "stereoSplit";        // prefix of every Console line

// ---------------------------------------------------------------- module loading
var loadedVia = [];         // loader patterns that worked (for the one info line)

// loadModule(sub, name): require() a module from the subfolder sub (e.g. "js/core"). Tries two path patterns in
// order; returns the module, or null (after one Console line) if all of them fail.
// "./sub/name" is verified in Live. "sub/name" (no ./) does not resolve and v8ui posts its own "could not find
// file" line for every failed require, which try/catch cannot hide.
function loadModule(sub, name) {
    var patterns = [
        ["./sub/name", function () { return require("./" + sub + "/" + name); }],
        ["bare name", function () { return require(name); }]
    ];
    var firstErr = null;
    for (var i = 0; i < patterns.length; i++) {
        try {
            var m = patterns[i][1]();
            if (m) {
                if (loadedVia.indexOf(patterns[i][0]) < 0) loadedVia.push(patterns[i][0]);
                return m;
            }
        } catch (e) {
            if (firstErr === null) firstErr = e;
        }
    }
    post(tag + ": could not load module " + name + " (" + firstErr + ")\n");
    return null;
}

var mPrims = loadModule("js/core", "prims.js");
var mPlaceholder = loadModule("js/core", "placeholder.js");
var modulesOk = !!(mPrims && mPlaceholder);
if (DEBUG && loadedVia.length > 0) post(tag + ": modules loaded via " + loadedVia.join(", ") + "\n");

// per-view object made by the modules (null if a module is missing -> paint shows a hint)
var placeholder = modulesOk ? mPlaceholder.create(mPrims) : null;

// ---------------------------------------------------------------- state
// Theme tokens asked from live.colors and their fallbacks (used until the replies arrive)
var TOKENS = ["live_control_bg", "live_control_fg"];
var colors = {
    live_control_bg: [0.2, 0.2, 0.2, 1],
    live_control_fg: [0.8, 0.8, 0.8, 1]
};

var bufMeta = null;         // Buffer object of the meta buffer, null = not bound

// buffers(metaName): bind the meta buffer~ (message from the patch, sent at loadbang).
function buffers(metaName) {
    try {
        bufMeta = new Buffer(metaName);
        if (DEBUG) post(tag + ": bound buffer " + metaName + " (frames=" + bufMeta.framecount() + ", channels=" + bufMeta.channelcount() + ")\n");
    } catch (e) {
        post(tag + ": buffers() failed: " + e + "\n");
        bufMeta = null;
    }
    mgraphics.redraw();
}

// theme(): ask live.colors for the theme tokens (the replies arrive in anything()).
function theme() {
    for (var i = 0; i < TOKENS.length; i++) outlet(0, TOKENS[i]);
}

// anything(): `<token> r g b a` from live.colors.
function anything() {
    if (arguments.length < 4 || TOKENS.indexOf(messagename) < 0) return;
    colors[messagename] = [Number(arguments[0]), Number(arguments[1]), Number(arguments[2]), Number(arguments[3])];
    mgraphics.redraw();
}

// bang(): called by the qmetro; just schedule a repaint.
function bang() {
    mgraphics.redraw();
}

// onresize(w, h): repaint when the device is resized.
function onresize(w, h) {
    mgraphics.redraw();
}
onresize.local = 1;

// ---------------------------------------------------------------- painting
// paint(): the placeholder view. A module that failed to load -> hint only.
function paint() {
    if (!modulesOk) { paintBroken(); return; }
    placeholder.draw(mgraphics, mgraphics.size[0], mgraphics.size[1], colors.live_control_bg, colors.live_control_fg);
}

// paintBroken(): a module could not be loaded -> themed background + a hint (details are in the Console).
function paintBroken() {
    var bg = colors.live_control_bg, fg = colors.live_control_fg;
    mgraphics.set_source_rgba(bg[0], bg[1], bg[2], bg[3]);
    mgraphics.rectangle(0, 0, mgraphics.size[0], mgraphics.size[1]);
    mgraphics.fill();
    mgraphics.select_font_face("Ableton Sans Medium Regular");
    mgraphics.set_font_size(10);
    mgraphics.set_source_rgba(fg[0], fg[1], fg[2], fg[3]);
    mgraphics.move_to(8, 16);
    mgraphics.show_text(tag + ": module load failed - see Max Console");
}
