/*
 main_view.js  --  stereoSplit v8ui entry file: messages, state, mouse handlers, paint order

 WHAT   The stereo scope, the whole device UI: the Band Mix particles of the OUTPUT analysis on the stage arc, the position
        point and the two width whiskers on a frame outside the rim, small overlays (band legend, MONO / L/R SWAP chips,
        Auto Gain button, info icon, value readout while a handle is hovered or held, a tooltip after the mouse rests on
        an element). Mouse gestures change Position / Width; hovering writes the element's help into Live's Info View.
 WHY    The code is split by concern. THIS file keeps only what must be a v8ui global: the message handlers called from
        the patch, the Max mouse handlers, the state they set and the paint() order. Everything else lives in modules
        (loaded with require, see loadModule):
          js/core/prims.js            drawing primitives          js/field/arc_geom.js     layout, position <-> pixel
          js/field/arc_draw.js        grid, track, cone           js/field/hit_test.js     what is under the mouse
          js/field/handle_draw.js     arc, whiskers, tags, point  js/field/overlay_draw.js legend, chips, readout
          js/field/particle_draw.js   particle dots                js/field/particles.js    particle pool
          js/field/feed.js            buffers -> pool + mono      js/input/mouse.js        gestures -> p, w
          js/input/gestures.js        events -> state + outlet    js/input/info_view.js    help -> Info View
          js/input/hover_help.js      hover -> help + tooltip  js/field/frame_loop.js   timer poll, hidden view
          js/field/tooltip_draw.js    tooltip plate               js/model/tooltip_model.js tooltip timing
          js/model/pan_model.js       p, w -> channel pans        js/model/mono_detect.js  mono hysteresis
          js/model/grain_reader.js    grain ring decoder          js/model/readout.js      "2L · 25 %" text
          js/model/help_text.js       hover help strings          js/color/band_mix.js     particle colour
 MODULE LOADING: loadModule(sub, name) tries require("./<sub>/<name>") (verified in Live), then require("<name>") as a
        fallback. If both fail: Console line "stereoSplit: could not load module <name>" and the view shows a hint.
 PARAMETERS: Position and Width are Live parameters (live.numbox in the patch). The view never owns them: a gesture sends
        `position <-50..50>` / `width <-100..100>` out of outlet 1, the patch sets the numboxes, and the numboxes send
        `setPosition` / `setWidth` back, so automation and undo move the view. Values arriving while the mouse holds a
        handle are ignored (no feedback loop); setting state from a message never sends anything out.
 HIDDEN VIEW: the qmetro keeps sending bang while the device view is not shown, but Max never calls paint() then. After a
        few unpainted redraw requests bang stops reading the buffers; it resumes after the next paint() (frame_loop.js).

 Messages (from the patch):
   buffers <meta> <grains>   bind the meta and grain buffer~ (sent at loadbang)
   bang                      one frame while visible: read the buffers, redraw if needed (qmetro, ~30 fps)
   theme                     request the theme colours (outlet 0 -> live.colors, replies come back as `<token> r g b a`)
   setPosition <v>           Position parameter value, -50..50       setWidth <v>   Width parameter value, -100..100 %
   setAutoGain <0|1>         Auto Gain parameter value (stored in state, repaints)
   update <0|1>              a newer release exists: the info icon gets a red dot
 The Auto Gain button on the scope (under the L/R SWAP chip) shows the gain applied now (meta frame 12); a press sends
 `autogain <0|1>` (inverted state) out of outlet 1 and the parameter echoes the new value back through setAutoGain.
 A click on the info icon sends `about 1` out of outlet 1 (info_icon.js opens the page).
 v8ui handlers: onresize, onclick, ondrag, ondblclick, onidle, onidleout, onwheel.
 Outlets: 0 colour token names for live.colors · 1 `position <v>` / `width <v>` / `autogain <0|1>` / `about 1`.
*/

"use strict";

autowatch = 1;                  // re-load this file automatically when it is saved
inlets = 1;
outlets = 2;                    // outlet 0: colour tokens for live.colors, 1: Position / Width values

mgraphics.init();
mgraphics.relative_coords = 0;   // pixel coordinates, (0,0) top-left
mgraphics.autofill = 0;

var DEBUG = (typeof DEBUG_ON !== "undefined") ? DEBUG_ON : false;  // informational Console output (tests set DEBUG_ON); errors always print
var tag = "stereoSplit";        // prefix of every Console line

// ---------------------------------------------------------------- module loading
var loadedVia = [];         // loader patterns that worked (for the one info line)
// loadModule(sub, name): require() a module from the subfolder sub (e.g. "js/core"): "./sub/name" (verified in Live), then
// the bare name; returns the module, or null after one Console line. (v8ui posts its own line for every failed require.)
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
var mLoop = loadModule("js/field", "frame_loop.js");
var mArcDraw = loadModule("js/field", "arc_draw.js");
var mPartDraw = loadModule("js/field", "particle_draw.js");
var mHandleDraw = loadModule("js/field", "handle_draw.js");
var mOverlay = loadModule("js/field", "overlay_draw.js");
var mReadout = loadModule("js/model", "readout.js");
var mMouse = loadModule("js/input", "mouse.js");
var mGest = loadModule("js/input", "gestures.js");
var mHelp = loadModule("js/model", "help_text.js");
var mTipModel = loadModule("js/model", "tooltip_model.js");
var mTipDraw = loadModule("js/field", "tooltip_draw.js");
var mInfoView = loadModule("js/input", "info_view.js");
var mHover = loadModule("js/input", "hover_help.js");
var modulesOk = !!(mPrims && mPan && mMono && mReader && mBand && mGeom && mHit && mParticles && mFeed && mLoop && mArcDraw && mPartDraw && mHandleDraw && mOverlay && mReadout && mMouse && mGest && mHelp && mTipModel && mTipDraw && mInfoView && mHover);
if (DEBUG && loadedVia.length > 0) post(tag + ": modules loaded via " + loadedVia.join(", ") + "\n");

var BURST = 1;              // particles per analysis grain (1 = every dot is one real measurement)
var OUT_PATH = 1;           // the scope always shows the output grains (path 1 of the grain ring)

// per-view objects made by the modules (null if a module is missing -> paint shows a hint)
var pool = null, mono = null, feed = null, gest = null, arcView = null, particleView = null, handleView = null, overlayView = null;
var tipView = null, hoverHelp = null, frameLoop = null;
var viewBox = (this && this.box) ? this.box : null;   // this v8ui's own box (Info View attributes); null in tests / browser
if (modulesOk) {
    pool = mParticles.createPool({ capacity: 2048, lifeMs: 900, jitter: 0.015, perGrain: BURST, highWeight: 16, bandMix: mBand.bandMix, rng: mFeed.seededRng(1) });
    mono = mMono.createMonoDetect();
    feed = mFeed.create({ reader: mReader, pool: pool, mono: mono });
    arcView = mArcDraw.create(mPrims, mPan.pan);
    handleView = mHandleDraw.create(mPrims, mPan.pan);
    overlayView = mOverlay.create({ primaries: [mBand.PRIMARY_LOW, mBand.PRIMARY_MID, mBand.PRIMARY_HIGH], format: mReadout.format, agFormat: mReadout.autoGainText });
    particleView = mPartDraw.create(mBand.quantize);
    tipView = mTipDraw.create();
    hoverHelp = mHover.create({ help: mHelp.get, update: function () { return state.update; }, info: mInfoView.create(viewBox), tip: mTipModel.create() });
    frameLoop = mLoop.create({ feed: feed, tick: hoverHelp.tick, redraw: function () { mgraphics.redraw(); } });
}

// ---------------------------------------------------------------- state
// Theme tokens asked from live.colors and their fallbacks (used until the replies arrive)
var TOKENS = ["live_control_bg", "live_control_fg", "live_value_arc", "live_control_selection", "live_lcd_bg", "live_record"];
var colors = {
    live_control_bg: [0.2, 0.2, 0.2, 1],
    live_control_fg: [0.8, 0.8, 0.8, 1],
    live_value_arc: [0.35, 0.7, 1, 1],              // L / R swap colour (blue / cyan in the default theme)
    live_control_selection: [1, 0.6, 0.24, 1],      // accent: what live.tab paints for its active item (orange)
    live_lcd_bg: [0.07, 0.07, 0.07, 1],             // field background: the dark display colour (near black)
    live_record: [1, 0.333, 0.349, 1]               // update dot on the info icon (red)
};
var bufMeta = null;         // Buffer object of the meta buffer, null = not bound
var bufGrains = null;       // Buffer object of the grain ring, null = not bound
var state = { p: 0, w: 1, autoGain: 1, update: 0 }; // position and width in the parameter domain -1..1, Auto Gain 0 / 1 (defaults = the parameter defaults), update 1 = newer release
var layoutBox = null;       // cached arc layout and the size it was made for

// gesture glue: mouse events -> state + `position` / `width` out of outlet 1 (see js/input/gestures.js)
if (modulesOk) {
    gest = mGest.create({
        mouse: mMouse.create(mHit.hit), hit: mHit.hit, layout: arcLayout, state: state, monoHidden: function () { return mono.isMono(); },
        send: function (name, v) { outlet(1, name, v); }, redraw: function () { mgraphics.redraw(); },
        hover: hoverHelp.hover, leave: hoverHelp.leave, press: hoverHelp.press
    });
}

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
    return !!gest && gest.held() !== null;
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

// setAutoGain(v): the Auto Gain parameter changed (0 / 1). Stored and repainted; sends nothing out.
function setAutoGain(v) {
    if (isNaN(Number(v))) return;
    state.autoGain = Number(v) ? 1 : 0;
    mgraphics.redraw();
}

// update(v): `update <0|1>` from the release check: a newer release exists (1) -> red dot on the info icon.
function update(v) {
    state.update = Number(v) ? 1 : 0;
    mgraphics.redraw();
}

// bang(): one poll from the qmetro; frame_loop.js reads and repaints only while the view is visible.
function bang() {
    if (modulesOk) frameLoop.poll(Date.now(), bufMeta, bufGrains, OUT_PATH);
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

// The handlers hand the events to the gesture glue (js/input/gestures.js), which owns hover state and the value output.
// onclick(x, y, button, cmd, shift, caps, opt): press; grabs the point or a whisker (line or L / R tag).
function onclick(x, y, button, cmd, shift, caps, opt) { if (modulesOk) gest.down(x, y, opt); }
onclick.local = 1;

// ondrag(x, y, button, cmd, shift, caps, opt): move with the button held; button 0 = release.
function ondrag(x, y, button, cmd, shift, caps, opt) { if (modulesOk) gest.drag(x, y, button, opt); }
ondrag.local = 1;

// ondblclick(x, y, ...): reset what is under the mouse (point: centre, whisker: full width, field: both).
function ondblclick(x, y) { if (modulesOk) gest.dblclick(x, y); }
ondblclick.local = 1;

// onidle(x, y, ...): mouse over the view without a button: highlight the handle under it.
function onidle(x, y) { if (modulesOk) gest.idle(x, y); }
onidle.local = 1;

// onidleout(): the mouse left the view.
function onidleout() { if (modulesOk) gest.idleOut(); }
onidleout.local = 1;

// onwheel(...): wheel over the view; widens / narrows only while the point is held (the machine decides).
function onwheel() {
    if (!modulesOk) return;
    if (DEBUG) post(tag + ": onwheel " + Array.prototype.join.call(arguments, " ") + "\n");
    gest.wheel(mMouse.wheelDelta(arguments));
}
onwheel.local = 1;

// ---------------------------------------------------------------- painting
// palette(): the theme colours under the names the drawing modules use.
function palette() {
    return { bg: colors.live_lcd_bg, fg: colors.live_control_fg, accent: colors.live_control_selection, swap: colors.live_value_arc, record: colors.live_record };
}

// paint(): grid + cone, particles, handles, overlays. A module that failed to load -> hint only.
function paint() {
    if (!modulesOk) { paintBroken(); return; }
    frameLoop.painted();
    var g = mgraphics, L = arcLayout(), pal = palette();
    var scene = { p: state.p, w: state.w, mono: mono.isMono(), hot: gest.hot(), autoGain: state.autoGain, gainDb: feed.gainDb(), agHover: gest.overButton(), update: state.update };
    arcView.drawBase(g, L, pal);
    arcView.drawSector(g, L, scene, pal);
    particleView.draw(g, L, pool);
    handleView.draw(g, L, scene, pal);
    overlayView.draw(g, L, scene, pal);
    var tip = hoverHelp.tooltip();
    if (tip) tipView.draw(g, L, tip, pal, overlayView.readoutBox(g, L, scene));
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
