// main_view_smoke_test.js - jsc smoke test for main_view.js (v8ui entry) with the host mocks of test/mocks.js
// What: loads main_view.js, checks the module loader (4 modules, success line), binds a fake meta buffer, paints
//       meters at -6 / -20 dB and checks the recorded bar rectangles against axes.js, the hover tooltip text
//       (1 kHz / -12 dB), the theme request / reply, the unknown-buffer error line and the red hint when no module
//       resolves.
// Why:  quick check that the entry file runs at all, without the golden regression. The number of loaded modules
//       asserted here is the "loader_modules" value in project.json.
// Run:  jsc test/main_view_smoke_test.js -- <project root>   (tools/run_tests.py does this). Prints "MAIN VIEW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
load(ROOT + "test/mocks.js");
load(ROOT + "test/fixtures.js");
TEST.root = ROOT;

var fails = [], nChecks = 0;
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
function near(a, b) { return Math.abs(a - b) < 1e-4; }
// fresh(mode): reload main_view.js with the given require mode and a clean recorder
function fresh(mode) {
    TEST.reqMode = mode; TEST.cache = {}; TEST.reqLog = []; TEST.posts = []; TEST.out = [];
    mgraphics.size = [420, 169]; mgraphics.cmds = [];
    FX.reset();
    DEBUG_ON = true;
    load(ROOT + "main_view.js");
}
// repaint(): clear the recorder and paint once
function repaint() { mgraphics.cmds = []; paint(); }
// texts(): strings of the show_text commands of the last paint
function texts() { return mgraphics.cmds.filter(function (c) { return c.indexOf("show_text ") === 0; }).map(function (c) { return c.substr(10); }); }
// rects(): [x, y, w, h] of every rectangle command of the last paint
function rects() { return mgraphics.cmds.filter(function (c) { return c.indexOf("rectangle ") === 0; }).map(function (c) { return c.split(" ").slice(1).map(Number); }); }

// --- loader, both resolution patterns
["dot", "bare"].forEach(function (mode) {
    fresh(mode);
    check(modulesOk === true, mode + ": modulesOk");
    check(TEST.reqLog.length === 4, mode + ": 4 modules loaded, got " + TEST.reqLog.length);
    check(TEST.posts.length === 1 && TEST.posts[0] === "stereoSplit: modules loaded via " + (mode === "dot" ? "./sub/name" : "bare name"), mode + ": loader line: " + TEST.posts.join("|"));
});

// --- meters
fresh("dot");
buffers("m");
FX.setMeta({ mainL: -6, mainR: -6, scL: -20, scR: -20 });
repaint();
var bars = rects().filter(function (r) { return r[2] === 5 && r[1] > 0; });   // BAR_W = 5, bars (not the 2 px caps)
check(bars.length === 4, "4 bars, got " + bars.length);
var y6 = mAxes.dbToY(-6, 169, -60, 0), y20 = mAxes.dbToY(-20, 169, -60, 0);
check(bars.length === 4 && near(bars[0][1], y6) && near(bars[1][1], y6) && near(bars[2][1], y20) && near(bars[3][1], y20), "bar tops at -6 / -20 dB");
check(bars.length === 4 && near(bars[0][1] + bars[0][3], 169), "bars reach the bottom");
check(bars.length === 4 && bars[0][0] < bars[1][0] && bars[1][0] < bars[2][0] && bars[2][0] < bars[3][0] && bars[3][0] + 5 <= 420, "bar order left to right, inside the view");
// clip cap
FX.setMeta({ mainL: 3 }); repaint();
check(rects().some(function (r) { return r[1] === 0 && r[3] === 2; }), "peak >= 0 dB gets a cap");
// silence = no bars
FX.setMeta({}); repaint();
check(rects().filter(function (r) { return r[2] === 5; }).length === 0, "silence draws no bars");

// --- hover
onidle(mAxes.freqToX(1000, 420, 20, 20000), mAxes.dbToY(-12, 169, -60, 0)); repaint();
var t = texts();
check(t.indexOf("Freq  1.00 kHz") >= 0 && t.indexOf("Level -12.0 dB") >= 0, "hover rows: " + t.slice(-2).join(" | "));
onidleout(); repaint();
check(texts().filter(function (s) { return s.indexOf("Freq") === 0; }).length === 0, "readout hidden after onidleout");

// --- theme
theme();
check(TEST.out.length === 3 && TEST.out[0] === "0 live_value_arc", "theme asks 3 tokens: " + TEST.out.join("|"));
messagename = "live_value_arc"; anything(0.25, 0.5, 0.75, 1);
FX.setMeta({ mainL: -6 }); repaint();
check(mgraphics.cmds.indexOf("set_source_rgba 0.25 0.5 0.75 1") >= 0, "theme colour used for the bars");

// --- unknown buffer
TEST.posts = [];
buffers("nope");
check(TEST.posts.length === 1 && TEST.posts[0].indexOf("stereoSplit: buffers() failed") === 0, "unknown buffer: one error line");
repaint();   // must not throw

// --- loader failure
fresh("none");
check(modulesOk === false, "none: modulesOk false");
var errs = TEST.posts.filter(function (p) { return p.indexOf("stereoSplit: could not load module") === 0; });
check(errs.length === 4 && !TEST.posts.some(function (p) { return p.indexOf("modules loaded via") >= 0; }), "none: 4 error lines, no success line");
repaint();
check(texts().some(function (s) { return s.indexOf("module load failed") >= 0; }), "red hint painted");

if (fails.length) { print("MAIN VIEW TEST FAILED: " + fails.join("; ")); quit(1); }
print("MAIN VIEW TEST OK (" + nChecks + " checks)");
