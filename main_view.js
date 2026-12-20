/*
 main_view.js  --  stereoSplit v8ui entry file: messages, state, mouse handlers, paint order

 WHAT   The stage-arc view: the position point and the two width whiskers on an arc, with the Band Mix particles of the
        analysis (input or output path) drawn between the grid and the handles. Mouse gestures change Position / Width.
 WHY    The code is split by concern. THIS file keeps only what must be a v8ui global: the message handlers called from
        the patch, the Max mouse handlers, the state they set and the paint() order. Everything else lives in modules
        (loaded with require, see loadModule):
          js/core/prims.js            drawing primitives          js/field/arc_geom.js     layout, position <-> pixel
          js/field/arc_draw.js        rim, grid, whiskers, point  js/field/hit_test.js     what is under the mouse
          js/field/particle_draw.js   particle squares            js/field/particles.js    particle pool
          js/field/feed.js            buffers -> pool + mono      js/input/mouse.js        gestures -> p, w
          js/model/pan_model.js       p, w -> channel pans        js/model/mono_detect.js  mono hysteresis
          js/model/grain_reader.js    grain ring decoder          js/color/band_mix.js     particle colour
 MODULE LOADING: loadModule(sub, name) tries require("./<sub>/<name>") (verified in Live), then require("<name>") as a
        fallback. If both fail: Console line "stereoSplit: could not load module <name>" and the view shows a hint.
 PARAMETERS: Position and Width are Live parameters (live.numbox in the patch). The view never owns them: a gesture sends
        `position <-50..50>` / `width <-100..100>` out of outlet 1, the patch sets the numboxes, and the numboxes send
        `setPosition` / `setWidth` back, so automation and undo move the view. Values arriving while the mouse holds a
        handle are ignored (no feedback loop); setting state from a message never sends anything out.

 Messages (from the patch):
   buffers <meta> <grains>   bind the meta and grain buffer~ (sent at loadbang)
   bang                      advance one frame: read the buffers, redraw (driven by a qmetro, ~30 fps)
   theme                     request the theme colours (outlet 0 -> live.colors, replies come back as `<token> r g b a`)
   setPosition <v>           Position parameter value, -50..50       setWidth <v>   Width parameter value, -100..100 %
   viewpath <0|1>            particles of 0 = input, 1 = output (the View parameter)
 v8ui handlers: onresize, onclick, ondrag, ondblclick, onidle, onidleout, onwheel.
 Outlet 0: colour token names for live.colors.   Outlet 1: `position <v>` / `width <v>` to the parameters.
*/

"use strict";

autowatch = 1;                  // re-load this file automatically when it is saved
inlets = 1;
outlets = 2;                    // outlet 0: colour token names for live.colors, outlet 1: Position / Width values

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
var mPan = loadModule("js/model", "pan_model.js");
var mMono = loadModule("js/model", "mono_detect.js");
var mReader = loadModule("js/model", "grain_reader.js");
var mBand = loadModule("js/color", "band_mix.js");
var mGeom = loadModule("js/field", "arc_geom.js");
var mHit = loadModule("js/field", "hit_test.js");
var mParticles = loadModule("js/field", "particles.js");
var mFeed = loadModule("js/field", "feed.js");
var mArcDraw = loadModule("js/field", "arc_draw.js");
var mPartDraw = loadModule("js/field", "particle_draw.js");
var mMouse = loadModule("js/input", "mouse.js");
var modulesOk = !!(mPrims && mPan && mMono && mReader && mBand && mGeom && mHit && mParticles && mFeed && mArcDraw && mPartDraw && mMouse);
if (DEBUG && loadedVia.length > 0) post(tag + ": modules loaded via " + loadedVia.join(", ") + "\n");

// per-view objects made by the modules (null if a module is missing -> paint shows a hint)
var pool = null, mono = null, feed = null, mouse = null, arcView = null, particleView = null;
if (modulesOk) {
    pool = mParticles.createPool({ bandMix: mBand.bandMix, rng: mFeed.seededRng(1) });
    mono = mMono.createMonoDetect();
    feed = mFeed.create({ reader: mReader, pool: pool, mono: mono });
    mouse = mMouse.create(mHit.hit);
    arcView = mArcDraw.create(mPrims, mPan.pan);
    particleView = mPartDraw.create(mBand.quantize);
}

// ---------------------------------------------------------------- state
// Theme tokens asked from live.colors and their fallbacks (used until the replies arrive)
var TOKENS = ["live_control_bg", "live_control_fg", "live_value_arc", "live_control_selection"];
var colors = {
    live_control_bg: [0.2, 0.2, 0.2, 1],
    live_control_fg: [0.8, 0.8, 0.8, 1],
    live_value_arc: [1, 0.6, 0.24, 1],
    live_control_selection: [0.35, 0.7, 1, 1]
};

var bufMeta = null;         // Buffer object of the meta buffer, null = not bound
var bufGrains = null;       // Buffer object of the grain ring, null = not bound
var state = { p: 0, w: 1 }; // position and width in the parameter domain -1..1 (defaults = the parameter defaults)
var path = 1;               // which analysis path the particles show: 0 input, 1 output
var hover = null;           // handle under the mouse while no button is down
var lastFrame = 0;          // Date.now() of the previous frame
var layoutBox = null;       // cached arc layout and the size it was made for

// buffers(metaName, grainsName): bind the meta and the grain buffer~ (message from the patch, sent at loadbang).
function buffers(metaName, grainsName) {
    try {
        bufMeta = new Buffer(metaName);
        bufGrains = grainsName ? new Buffer(grainsName) : null;
        if (DEBUG) post(tag + ": bound buffers " + metaName + " (frames=" + bufMeta.framecount() + ") " + grainsName + "\n");
    } catch (e) {
        post(tag + ": buffers() failed: " + e + "\n");
        bufMeta = null;
        bufGrains = null;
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

// clamp1(v): v limited to -1..1.
function clamp1(v) {
    return v < -1 ? -1 : (v > 1 ? 1 : v);
}

// held(): true while the mouse holds a handle.
function held() {
    return !!mouse && mouse.held() !== null;
}

// setPosition(v): the Position parameter changed (-50..50). Ignored while a handle is held; sends nothing out.
function setPosition(v) {
    if (held() || isNaN(Number(v))) return;
    state.p = clamp1(Number(v) / 50);
    mgraphics.redraw();
}

// setWidth(v): the Width parameter changed (-100..100 %). Ignored while a handle is held; sends nothing out.
function setWidth(v) {
    if (held() || isNaN(Number(v))) return;
    state.w = clamp1(Number(v) / 100);
    mgraphics.redraw();
}

// viewpath(i): show the input (0) or output (1) particles; the old ones are dropped.
function viewpath(i) {
    path = Number(i) > 0 ? 1 : 0;
    if (pool) pool.clear();
    mgraphics.redraw();
}

// bang(): one frame from the qmetro: read the analysis, then repaint.
function bang() {
    var now = Date.now();
    var dt = lastFrame > 0 ? Math.min(100, Math.max(0, now - lastFrame)) : 0;
    lastFrame = now;
    if (feed) feed.update(bufMeta, bufGrains, path, dt);
    mgraphics.redraw();
}

// onresize(w, h): repaint when the device is resized.
function onresize(w, h) {
    layoutBox = null;
    mgraphics.redraw();
}
onresize.local = 1;

// ---------------------------------------------------------------- mouse
// arcLayout(): the arc layout for the current size (cached until the size changes).
function arcLayout() {
    var w = mgraphics.size[0], h = mgraphics.size[1];
    if (!layoutBox || layoutBox.w !== w || layoutBox.h !== h) layoutBox = { w: w, h: h, L: mGeom.layout(w, h) };
    return layoutBox.L;
}

// mouseState(): what the mouse machine and the hit test need to know.
function mouseState() {
    return { p: state.p, w: state.w, monoHidden: mono.isMono() };
}

// apply(res): take new { p, w } from the mouse machine; changed values go out to the parameters.
function apply(res) {
    if (!res) return;
    if (res.p !== state.p) { state.p = res.p; outlet(1, "position", res.p * 50); }
    if (res.w !== state.w) { state.w = res.w; outlet(1, "width", res.w * 100); }
    mgraphics.redraw();
}

// onclick(x, y, button, cmd, shift, caps, opt): press; grabs the point or a whisker.
function onclick(x, y, button, cmd, shift, caps, opt) {
    if (!modulesOk) return;
    apply(mouse.down(x, y, { alt: !!opt }, arcLayout(), mouseState()));
    hover = null;
    mgraphics.redraw();
}
onclick.local = 1;

// ondrag(x, y, button, cmd, shift, caps, opt): move with the button held; button 0 = release.
function ondrag(x, y, button, cmd, shift, caps, opt) {
    if (!modulesOk) return;
    if (!button) mouse.up();
    else apply(mouse.drag(x, y, { alt: !!opt }));
    mgraphics.redraw();
}
ondrag.local = 1;

// ondblclick(x, y, ...): reset what is under the mouse (point: centre, whisker: full width, field: both).
function ondblclick(x, y) {
    if (!modulesOk) return;
    apply(mouse.dblclick(x, y, arcLayout(), mouseState()));
    mouse.up();
}
ondblclick.local = 1;

// onidle(x, y, ...): mouse over the view without a button: highlight the handle under it.
function onidle(x, y) {
    if (!modulesOk) return;
    var h = mHit.hit(arcLayout(), mouseState(), x, y);
    h = (h === "field" || h === "none") ? null : h;
    if (h !== hover) { hover = h; mgraphics.redraw(); }
}
onidle.local = 1;

// onidleout(): the mouse left the view.
function onidleout() {
    hover = null;
    mgraphics.redraw();
}
onidleout.local = 1;

// onwheel(...): wheel over the view; widens / narrows only while the point is held (the machine decides).
function onwheel() {
    if (!modulesOk) return;
    if (DEBUG) post(tag + ": onwheel " + Array.prototype.join.call(arguments, " ") + "\n");
    apply(mouse.wheel(mMouse.wheelDelta(arguments)));
}
onwheel.local = 1;

// ---------------------------------------------------------------- painting
// palette(): the theme colours under the names the drawing modules use.
function palette() {
    return { bg: colors.live_control_bg, fg: colors.live_control_fg, accent: colors.live_value_arc, swap: colors.live_control_selection };
}

// paint(): grid, particles, handles. A module that failed to load -> hint only.
function paint() {
    if (!modulesOk) { paintBroken(); return; }
    var g = mgraphics, L = arcLayout(), pal = palette();
    var scene = { p: state.p, w: state.w, mono: mono.isMono(), path: path, hot: mouse.held() || hover };
    arcView.drawBase(g, L, pal);
    particleView.draw(g, L, pool);
    arcView.drawHandles(g, L, scene, pal);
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
