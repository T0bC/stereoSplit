/*
 main_view.js  --  stereoSplit v8ui entry file: messages, state, paint orchestration

 WHAT   The starting point for a spectrum-style view. It draws, on a dark canvas, a logarithmic frequency (20 Hz .. 20 kHz) x
        level (-60 .. 0 dB) grid, four peak-meter bars from the meta buffer (main L / R, sidechain L / R) and a mouse readout
        (crosshair + tooltip with Hz / dB at the mouse). gen~ (gen/main.genexpr) writes the peaks; this file only reads them.
 WHY    The code is split by concern. THIS file keeps only what must be a v8ui global: the message handlers called from the
        patch, the state they set, and the paint() order. The logic lives in modules (loaded with require, see loadModule):
          js/core/prims.js   label / hline / vline / fmtDb
          js/core/axes.js    pure axis maps and tick lists (log frequency, linear dB)
          js/core/grid.js    frequency + dB grid
          js/core/hover.js   crosshair + clamped tooltip
        More optional modules ship unused: js/color/ramps.js (colour ramps), js/shape/shape_model.js (editable curve model). Load
        them with the same loadModule pattern when a view needs them and add them to modulesOk.
 MODULE LOADING: loadModule(sub, name) tries require("./<sub>/<name>") (verified in Live), then require("<name>") as a
        fallback. If both fail: Console line "stereoSplit: could not load module <name>" and the view shows a red hint. On
        success one line (only while DEBUG): "stereoSplit: modules loaded via <pattern>".
 COLOURS: the canvas and the grid are fixed dark on purpose (a scope-like surface). The meter bars use Live theme tokens
        (live_value_arc main, live_control_selection sidechain, live_record for a peak at or above 0 dB). The `theme` message asks live.colors for the tokens (outlet 0), the replies `<token> r g b a`
        arrive in anything().

 Messages (from the patch):
   buffers <metaName>   bind the meta buffer~ (sent at loadbang)
   bang                 redraw (driven by a qmetro, ~30 fps)
   theme                request the theme colours (outlet 0 -> live.colors, replies come back as `<token> r g b a`)
 v8ui handlers (no message needed): onidle / onidleout / ondrag (mouse readout), onresize.
 Outlet 0: colour token names for live.colors.
 Meta buffer (gen~ writes, linear values): frame 0 main peak L, 1 main peak R, 2 sidechain peak L, 3 sidechain peak R,
        4 sample rate; frames 5..15 reserved.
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
var mAxes = loadModule("js/core", "axes.js");
var mGrid = loadModule("js/core", "grid.js");
var mHover = loadModule("js/core", "hover.js");
var modulesOk = !!(mPrims && mAxes && mGrid && mHover);
if (DEBUG && loadedVia.length > 0) post(tag + ": modules loaded via " + loadedVia.join(", ") + "\n");

// per-view objects made by the modules (null if a module is missing -> paint shows a hint)
var gridDraw = modulesOk ? mGrid.create(mPrims, mAxes) : null;
var hoverDraw = modulesOk ? mHover.create(mPrims) : null;

// ---------------------------------------------------------------- state
var VIEW = { fMin: 20, fMax: 20000, dbMin: -60, dbMax: 0 };   // visible frequency (Hz) and level (dB) range
var BG = [0.078, 0.078, 0.078, 1];                              // #141414 canvas
var BAR_W = 5, BAR_GAP = 2, GROUP_GAP = 6, EDGE = 4;            // meter bar geometry (pixels)

// Theme tokens asked from live.colors and their fallbacks (used until the replies arrive)
var TOKENS = ["live_value_arc", "live_control_selection", "live_record"];
var colors = {
    live_value_arc: [0.4, 0.8, 1, 1],
    live_control_selection: [1, 0.64, 0.2, 1],
    live_record: [1, 0.333, 0.349, 1]
};

var bufMeta = null;         // Buffer object of the meta buffer, null = not bound
var hover = null;           // {x, y} while the mouse is over the view, else null

// toArray(v): convert whatever peek() returns (number or array) into an array.
function toArray(v) {
    if (v === undefined || v === null) return [];
    return (typeof v === "number") ? [v] : v;
}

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

// onidle(x, y): mouse moves over the view without a button -> hover readout.
function onidle(x, y) {
    hover = { x: x, y: y };
    mgraphics.redraw();
}

// onidleout(): mouse left the view -> hide the readout.
function onidleout() {
    hover = null;
    mgraphics.redraw();
}

// ondrag(x, y): mouse moves with a button held -> the readout follows (and hides on mouse-up outside).
function ondrag(x, y, but) {
    hover = { x: x, y: y };
    mgraphics.redraw();
}

// onresize(w, h): repaint when the device is resized.
function onresize(w, h) {
    mgraphics.redraw();
}
onresize.local = 1;

// ---------------------------------------------------------------- painting
// peakDb(v): linear peak -> dB, floored at the bottom of the view (silence / unbound = dbMin).
function peakDb(v) {
    if (!(v > 1e-6)) return VIEW.dbMin;
    return Math.max(VIEW.dbMin, 20 * Math.log(v) / Math.LN10);
}

// useColor(token): set the source colour to a theme token.
function useColor(token) {
    var c = colors[token];
    mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]);
}

// drawMeters(w, h, meta): four bars at the right edge: main L, main R, a gap, sidechain L, sidechain R.
// Each bar rises from the bottom to the peak level on the shared dB axis; a peak at or above dbMax gets a
// 2 px cap in the record colour.
function drawMeters(w, h, meta) {
    var groupW = 2 * BAR_W + BAR_GAP;
    var x0 = w - EDGE - 2 * groupW - GROUP_GAP;
    for (var i = 0; i < 4; i++) {
        var x = x0 + (i < 2 ? 0 : groupW + GROUP_GAP) + (i % 2) * (BAR_W + BAR_GAP);
        var v = meta.length > i ? meta[i] : 0;
        var y = mAxes.dbToY(peakDb(v), h, VIEW.dbMin, VIEW.dbMax);
        if (h - y >= 0.5) {
            useColor(i < 2 ? "live_value_arc" : "live_control_selection");
            mgraphics.rectangle(x, y, BAR_W, h - y);
            mgraphics.fill();
        }
        if (v >= 1) {
            useColor("live_record");
            mgraphics.rectangle(x, 0, BAR_W, 2);
            mgraphics.fill();
        }
    }
}

// paint(): background, grid, meters, hover readout. A module that failed to load -> hint only.
function paint() {
    if (!modulesOk) { paintBroken(); return; }
    var w = mgraphics.size[0], h = mgraphics.size[1];
    mgraphics.set_source_rgba(BG[0], BG[1], BG[2], BG[3]);
    mgraphics.rectangle(0, 0, w, h);
    mgraphics.fill();
    gridDraw.drawGrid(mgraphics, w, h, VIEW);
    var meta = bufMeta ? toArray(bufMeta.peek(1, 0, 5)) : [];
    drawMeters(w, h, meta);
    if (hover) {
        var hx = Math.max(0, Math.min(w - 1, hover.x)), hy = Math.max(0, Math.min(h, hover.y));
        hoverDraw.drawHover(mgraphics, w, h, hover, [
            "Freq  " + mAxes.fmtHz(mAxes.xToFreq(hx, w, VIEW.fMin, VIEW.fMax)),
            "Level " + mPrims.fmtDb(mAxes.yToDb(hy, h, VIEW.dbMin, VIEW.dbMax))
        ]);
    }
}

// paintBroken(): a module could not be loaded -> background + a hint (details are in the Console).
function paintBroken() {
    var w = mgraphics.size[0], h = mgraphics.size[1];
    mgraphics.set_source_rgba(BG[0], BG[1], BG[2], BG[3]);
    mgraphics.rectangle(0, 0, w, h);
    mgraphics.fill();
    mgraphics.select_font_face("Ableton Sans Medium Regular");
    mgraphics.set_font_size(10);
    mgraphics.set_source_rgba(1, 0.4, 0.4, 1);
    mgraphics.move_to(8, 16);
    mgraphics.show_text(tag + ": module load failed - see Max Console");
}
