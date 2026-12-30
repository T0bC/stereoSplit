// main_view_smoke_test.js - jsc smoke test for the stage-arc view in main_view.js with the host mocks of test/mocks.js
// What: loads main_view.js through the module loader (both resolution patterns), checks the Max handlers (buffers, theme,
//       bang, setPosition / setWidth), the mouse gestures and what goes out to the parameters, the particle
//       feed, mono hiding and the paint (background, grid, cone, handles outside the rim, overlays).
// Why:  quick check that the entry file runs at all and that the parameter path has no feedback loop, without the golden
//       regression. The number of loaded modules asserted here is the "loader_modules" value in project.json.
// Run:  jsc test/main_view_smoke_test.js -- <project root>   (tools/run_tests.py does this). Prints "MAIN VIEW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
load(ROOT + "test/mocks.js");
load(ROOT + "test/fixtures.js");
TEST.root = ROOT;

var N_MODULES = 22;   // prims, pan_model, mono_detect, grain_reader, band_mix, arc_geom, hit_test, particles, feed, frame_loop, arc_draw, particle_draw, handle_draw, overlay_draw, readout, mouse, gestures, help_text, tooltip_model, tooltip_draw, info_view, hover_help
var fails = [], nChecks = 0;
var notes = [];   // attribute messages sent to this v8ui's own box (Info View): the loader finds it as this.box
var box = { message: function () { notes.push(Array.prototype.join.call(arguments, "|").substr(0, 40)); } };
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// fresh(mode, debug): reload main_view.js with the given require mode and a clean recorder
function fresh(mode, debug) {
    TEST.reqMode = mode; TEST.cache = {}; TEST.reqLog = []; TEST.posts = []; TEST.out = [];
    mgraphics.size = [392, 161]; mgraphics.cmds = [];
    FX.reset();
    DEBUG_ON = !!debug;
    load(ROOT + "main_view.js");
}
// repaint(): clear the recorder and paint once
function repaint() { mgraphics.cmds = []; paint(); }
// texts(): strings of the show_text commands of the last paint
function texts() { return mgraphics.cmds.filter(function (c) { return c.indexOf("show_text ") === 0; }).map(function (c) { return c.substr(10); }); }
// colorOf(i): "r,g,b,a" of the i-th set_source_rgba command of the last paint
function colorOf(i) {
    var cs = mgraphics.cmds.filter(function (c) { return c.indexOf("set_source_rgba ") === 0; });
    return cs[i] ? cs[i].substr(16).split(" ").join(",") : null;
}
// params(): the Position / Width messages sent out of outlet 1 since the last call
function params() {
    var o = TEST.out.filter(function (l) { return l.indexOf("1 ") === 0; }).map(function (l) { var a = l.split(" "); return a[0] + " " + a[1] + " " + Number(a[2]).toFixed(3).replace(/\.?0+$/, ""); });
    TEST.out = [];
    return o.join("|");
}
// at(pos, corr): pixel of a field position in the current layout
function L0() { return mGeom.layout(392, 161); }
function at(pos, corr) { return L0().handlePoint(pos); }

// --- loader, both resolution patterns
["dot", "bare"].forEach(function (mode) {
    fresh(mode, true);
    check(modulesOk === true, mode + ": modulesOk");
    check(TEST.reqLog.length === N_MODULES, mode + ": " + N_MODULES + " modules loaded, got " + TEST.reqLog.length);
    check(TEST.posts.length === 1 && TEST.posts[0] === "stereoSplit: modules loaded via " + (mode === "dot" ? "./sub/name" : "bare name"), mode + ": loader line: " + TEST.posts.join("|"));
});

// --- silent console on load (DEBUG off)
fresh("dot", false);
check(TEST.posts.length === 0, "no Console output on load: " + TEST.posts.join("|"));
check(outlets === 2, "two outlets (colour tokens, parameters)");

// --- handlers do not throw
var threw = null;
try { buffers("m", "g"); theme(); bang(); onresize(392, 161); } catch (e) { threw = String(e); }
check(threw === null, "buffers/theme/bang/onresize do not throw: " + threw);
check(TEST.posts.length === 0, "handlers are silent: " + TEST.posts.join("|"));

// --- paint: themed background, grid, handles, badges
repaint();
var cmds = mgraphics.cmds;
var rectAt = cmds.indexOf("rectangle 0 0 392 161");
check(rectAt > 0 && cmds[rectAt - 1].indexOf("set_source_rgba ") === 0 && cmds[rectAt + 1] === "fill", "background rectangle filled with a colour");
check(texts().indexOf("OUTPUT") < 0 && texts().indexOf("INPUT") < 0, "no path caption: " + texts().join("|"));
check(texts().indexOf("L") >= 0 && texts().indexOf("R") >= 0, "tags painted: " + texts().join("|"));
check(["<300", "300-3k", ">3k Hz", "MONO", "L/R SWAP"].every(function (t) { return texts().indexOf(t) >= 0; }), "legend and chips painted: " + texts().join("|"));
check(texts().filter(function (t) { return t.indexOf("\u00b7") >= 0; }).length === 0, "no readout while idle");
check(cmds.some(function (c) { return c.indexOf("stroke") === 0; }), "grid strokes");

// --- theme: asks 5 tokens, replies change the painted colours
TEST.out = [];
theme();
check(TEST.out.join("|") === "0 live_control_bg|0 live_control_fg|0 live_value_arc|0 live_control_selection|0 live_lcd_bg|0 live_record", "theme asks 6 tokens: " + TEST.out.join("|"));
messagename = "live_lcd_bg"; anything(0.25, 0.5, 0.75, 1);
repaint();
check(colorOf(0) === "0.25,0.5,0.75,1", "field background uses the live_lcd_bg token: " + colorOf(0));
messagename = "live_control_selection"; anything(0.9, 0.8, 0.7, 1); repaint();
check(mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 0.9 0.8 0.7 ") === 0; }), "handles use the accent token (live_control_selection = the active tab colour)");
messagename = "live_value_arc"; anything(0.1, 0.2, 0.3, 1); repaint();
check(!mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 0.1 0.2 0.3 ") === 0; }), "swap colour (live_value_arc) unused while the width is positive");
messagename = "live_unknown"; anything(1, 1, 1, 1); repaint();
check(colorOf(0) === "0.25,0.5,0.75,1", "unknown token ignored");

// --- parameter messages set the state and send nothing out
TEST.out = [];
setPosition(-20); setWidth(50);
check(state.p === -0.4 && state.w === 0.5, "setPosition / setWidth scale to -1..1: " + state.p + " " + state.w);
check(TEST.out.length === 0, "messages from the parameters send nothing out (no feedback loop)");
setPosition("x"); setWidth(500);
check(state.p === -0.4 && state.w === 1, "bad value ignored, width clamped");
setAutoGain(0);
check(state.autoGain === 0 && TEST.out.length === 0, "setAutoGain(0) stored, sends nothing out");
setAutoGain("x"); setAutoGain(1);
check(state.autoGain === 1, "setAutoGain: bad value ignored, 1 stored");
setPosition(0); setWidth(100);

// --- Auto Gain button: shows the applied dB, a press toggles through outlet 1 only (state follows setAutoGain)
FX.put(12, -1.84); bang(); repaint();
check(texts().indexOf("AG -1.8 dB") >= 0 && texts().indexOf("AUTO GAIN") < 0, "On: button shows meta frame 12: " + texts().join("|"));
setAutoGain(0); repaint();
check(texts().indexOf("AUTO GAIN") >= 0 && texts().indexOf("AG -1.8 dB") < 0, "Off: button reads AUTO GAIN");
setAutoGain(1);
var ab = L0().agButton, bx = ab.x + ab.w / 2, by = ab.y + ab.h / 2;
TEST.out = []; setPosition(10); setWidth(70);
onclick(bx, by, 1, 0, 0, 0, 0);
check(TEST.out.join("|") === "1 autogain 0", "press on the button while On sends autogain 0: " + TEST.out.join("|"));
check(state.autoGain === 1, "the view does not change autoGain itself");
check(gest.held() === null && state.p === 0.2 && state.w === 0.7, "button press grabs nothing and moves nothing");
TEST.out = [];
ondrag(bx - 60, by + 40, 1, 0, 0, 0, 0); ondrag(bx - 60, by + 40, 0, 0, 0, 0, 0); ondblclick(bx, by);
check(TEST.out.length === 0 && state.p === 0.2 && state.w === 0.7, "drag after the press and double click do nothing: " + TEST.out.join("|"));
setAutoGain(0); onclick(bx, by, 1, 0, 0, 0, 0);
check(TEST.out.join("|") === "1 autogain 1", "press while Off sends autogain 1: " + TEST.out.join("|"));
onclick(ab.x - 2, by, 1, 0, 0, 0, 0); ondrag(0, 0, 0, 0, 0, 0, 0);
check(TEST.out.join("|") === "1 autogain 1|1 position " + (state.p * 50), "a press beside the button is the field again");
TEST.out = []; setAutoGain(1);
onidle(bx, by); repaint();
check(gest.hot() === null && texts().filter(function (t) { return t.indexOf("\u00b7") >= 0; }).length === 0, "hovering the button shows no handle readout");
onidleout(); FX.put(12, 0); setPosition(0); setWidth(100);

// --- mouse: grab the point, drag, release
var q = at(0, 1);
onclick(q.x, q.y, 1, 0, 0, 0, 0);
check(gest.held() === "point", "press on the point holds it");
q = at(0.5, 1);
ondrag(q.x, q.y, 1, 0, 0, 0, 0);
var sent = params();
check(sent === "1 position 25", "drag sends position 25: " + sent);
setPosition(-30);
check(Math.abs(state.p - 0.5) < 1e-9, "parameter echo ignored while held");
ondrag(q.x, q.y, 0, 0, 0, 0, 0);
check(gest.held() === null, "ondrag button 0 releases");
setPosition(-30);
check(state.p === -0.6, "parameter message accepted after release");

// --- wheel while the point is held widens, otherwise nothing
setPosition(0); setWidth(50);
TEST.out = [];
onwheel(0, 0, 0, 2);
check(params() === "" && state.w === 0.5, "wheel without a held point does nothing");
q = at(0, 1); onclick(q.x, q.y, 1, 0, 0, 0, 0);
onwheel(q.x, q.y, 0, 2);
sent = params();
check(sent === "1 width 70", "wheel while held: width 70 % (2 notches x 10 %): " + sent);
ondrag(q.x, q.y, 0, 0, 0, 0, 0);

// --- whisker drag changes the width only, Alt moves one whisker
setPosition(0); setWidth(100);
q = at(1, 1); onclick(q.x, q.y, 1, 0, 0, 0, 0);
check(gest.held() === "whiskerR", "press on the right whisker holds it");
q = at(0.5, 1); ondrag(q.x, q.y, 1, 0, 0, 0, 0);
sent = params();
check(sent === "1 width 50", "whisker drag: width 50: " + sent);
ondrag(q.x, q.y, 0, 0, 0, 0, 0);
setWidth(100);

// --- double click resets
setPosition(30); setWidth(20);
q = L0().fieldPoint(0.3, 0); ondblclick(q.x, q.y, 1, 0, 0, 0, 0);
check(state.p === 0 && state.w === 1, "double click on empty field resets both: " + state.p + " " + state.w);
sent = params();
check(sent === "1 position 0|1 width 100", "reset sends both values: " + sent);
check(gest.held() === null, "nothing held after the double click");

// --- whisker grabbed by its L / R tag
setPosition(0); setWidth(60);
q = mGeom.layout(392, 161).tags(-0.6, 0.6).L; onclick(q.x, q.y, 1, 0, 0, 0, 0);
check(gest.held() === "whiskerL", "press on the L tag holds whisker L");
ondrag(q.x, q.y, 0, 0, 0, 0, 0);
setWidth(100);

// --- hover highlight, value readout while hot, gone after the mouse leaves
q = at(0, 1); onidle(q.x, q.y); repaint();
check(gest.hot() === "point", "hover on the point is hot");
check(texts().indexOf("C \u00b7 100 %") >= 0, "readout while hovering: " + texts().join("|"));
onidleout(); repaint();
check(gest.hot() === null, "hover cleared");
check(texts().indexOf("C \u00b7 100 %") < 0, "readout hidden again");

// --- feed: the first frame only remembers the write index, later frames spawn the new grains
var clock = 0; Date.now = function () { clock += 33; return clock; };
FX.put(2, 0); FX.put(3, 512);
bang();
for (var s = 0; s < 3; s++) FX.grain(s, 1, 0.3, 0, 0.1, 0.05, 0.01);
FX.put(2, 3);
bang();
check(pool.aliveCount() === 3 * BURST, "3 new output grains become " + 3 * BURST + " particles: " + pool.aliveCount());
repaint();
check(mgraphics.cmds.filter(function (c) { return c.indexOf("rectangle ") === 0; }).length >= 4, "particle squares painted");

// --- idle skip: bang() repaints only while particles live (plus the frame that clears them) or something else changed
var redraws = 0; mgraphics.redraw = function () { redraws++; };
bang(); check(redraws === 1, "bang with living particles repaints");
Date.now = function () { clock += 1000; return clock; };
for (i = 0; i < 12; i++) { bang(); paint(); }
redraws = 0; bang(); bang();
check(pool.aliveCount() === 0 && redraws === 0, "idle bang (no particles, same gain / mono) does not repaint: " + redraws);
Date.now = function () { clock += 33; return clock; };
mgraphics.redraw = function () {};

// --- hover help: Info View text on change only, tooltip after the mouse rests, hidden while pressed; icon click, update dot
setPosition(0); setWidth(100); notes = []; TEST.out = [];
q = at(0, 1); onidle(q.x, q.y); onidle(q.x + 1, q.y);
check(notes.join(";") === "annotation_name|Position;annotation|Where the stereo image sits, ", "Info View gets the point's help once: " + notes.join(";"));
repaint();
check(texts().indexOf("Drag: position \u00b7 Wheel while held: width") < 0, "no tooltip right away");
for (i = 0; i < 14; i++) { bang(); paint(); }
repaint();
check(texts().indexOf("Drag: position \u00b7 Wheel while held: width") >= 0, "tooltip after the mouse rested: " + texts().join("|"));
onclick(q.x, q.y, 1, 0, 0, 0, 0); repaint();
check(texts().indexOf("Drag: position \u00b7 Wheel while held: width") < 0, "tooltip hidden while a button is down");
ondrag(q.x, q.y, 0, 0, 0, 0, 0); notes = []; TEST.out = [];
onidleout();
check(notes.join(";").indexOf("annotation_name|stereoSplit") === 0, "leaving writes the general help: " + notes.join(";"));
var ic = L0().infoIcon, ix = ic.x + ic.w / 2, iy = ic.y + ic.h / 2;
setPosition(10); TEST.out = [];
onclick(ix, iy, 1, 0, 0, 0, 0); ondrag(ix, iy, 0, 0, 0, 0, 0);
check(TEST.out.join("|") === "1 about 1" && state.p === 0.2, "icon click sends about 1 and moves nothing: " + TEST.out.join("|"));
notes = []; onidle(ix, iy);
check(notes[0] === "annotation_name|About stereoSplit", "icon hover: About help: " + notes.join(";"));
repaint();
check(!mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 1 0.333 0.349 ") === 0; }), "no update dot by default");
update(1); repaint();
check(mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 1 0.333 0.349 ") === 0; }), "update 1: red dot on the icon");
update(0); onidleout(); setPosition(0);

// --- chips: L/R SWAP lights for a negative width, MONO wins over it
repaint();
check(!mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 0.1 0.2 0.3 ") === 0; }), "swap colour unused while the width is positive");
setWidth(-50); messagename = "live_value_arc"; anything(0.1, 0.2, 0.3, 1); repaint();
check(mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 0.1 0.2 0.3 1") === 0; }), "negative width: swap colour in use (chip + handles)");
setWidth(100);

// --- mono input hides the whiskers
FX.put(5, 0.1); FX.put(6, 0.1); FX.put(7, 0.995);
for (var i = 0; i < 12; i++) { bang(); paint(); }
setWidth(100);
repaint();
check(mono.isMono() === true && texts().filter(function (t) { return t === "R"; }).length === 1, "mono: no whisker tags (only the corner label R): " + texts().join("|"));
check(mgraphics.cmds.some(function (c) { return c.indexOf("set_source_rgba 0.9 0.8 0.7 1") === 0; }), "mono: MONO chip lit in the accent colour");
q = L0().tags(-0.5, 0.5).L; onclick(q.x, q.y, 1, 0, 0, 0, 0);
check(gest.held() === "point", "mono: the L tag is gone, a press there grabs the point");
ondrag(q.x, q.y, 0, 0, 0, 0, 0);

// --- unknown buffer: one error line, paint still works
TEST.posts = [];
buffers("nope", "g");
check(TEST.posts.length === 1 && TEST.posts[0].indexOf("stereoSplit: buffers() failed") === 0, "unknown buffer: one error line");
bang(); repaint();

// --- loader failure
fresh("none", false);
check(modulesOk === false, "none: modulesOk false");
var errs = TEST.posts.filter(function (p) { return p.indexOf("stereoSplit: could not load module") === 0; });
check(errs.length === N_MODULES && TEST.posts.length === N_MODULES, "none: one error line per module: " + TEST.posts.join("|"));
threw = null;
try { onclick(10, 10, 1); ondrag(10, 10, 0); ondblclick(10, 10); onidle(10, 10); onwheel(1, 2, 3, 4); bang(); setPosition(1); } catch (e) { threw = String(e); }
check(threw === null, "none: handlers do not throw: " + threw);
repaint();
check(texts().some(function (s) { return s.indexOf("module load failed") >= 0; }), "red hint painted");

if (fails.length) { print("MAIN VIEW TEST FAILED: " + fails.join("; ")); quit(1); }
print("MAIN VIEW TEST OK (" + nChecks + " checks)");
