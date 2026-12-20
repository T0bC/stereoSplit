// main_view_smoke_test.js - jsc smoke test for the placeholder view in main_view.js with the host mocks of test/mocks.js
// What: loads main_view.js through the module loader (both resolution patterns), checks the Max handlers (buffers, theme,
//       bang, theme replies) and the paint: a background filled with a theme colour and the device name text.
// Why:  quick check that the entry file runs at all, without the golden regression. The number of loaded modules
//       asserted here is the "loader_modules" value in project.json.
// Run:  jsc test/main_view_smoke_test.js -- <project root>   (tools/run_tests.py does this). Prints "MAIN VIEW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
load(ROOT + "test/mocks.js");
load(ROOT + "test/fixtures.js");
TEST.root = ROOT;

var N_MODULES = 2;   // prims.js + placeholder.js
var fails = [], nChecks = 0;
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// fresh(mode, debug): reload main_view.js with the given require mode and a clean recorder
function fresh(mode, debug) {
    TEST.reqMode = mode; TEST.cache = {}; TEST.reqLog = []; TEST.posts = []; TEST.out = [];
    mgraphics.size = [420, 169]; mgraphics.cmds = [];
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

// --- handlers do not throw
var threw = null;
TEST.store["---meta"] = TEST.store.m;
try { buffers("---meta"); theme(); bang(); onresize(420, 169); } catch (e) { threw = String(e); }
check(threw === null, "buffers/theme/bang/onresize do not throw: " + threw);
check(TEST.posts.length === 0, "handlers are silent: " + TEST.posts.join("|"));

// --- paint: themed background + device name
repaint();
var cmds = mgraphics.cmds;
var rectAt = cmds.indexOf("rectangle 0 0 420 169");
check(rectAt > 0 && cmds[rectAt - 1].indexOf("set_source_rgba ") === 0 && cmds[rectAt + 1] === "fill", "background rectangle filled with a colour");
check(texts().indexOf("stereoSplit") >= 0, "device name painted: " + texts().join("|"));
check(!cmds.some(function (c) { return c.indexOf("stroke") === 0; }), "no grid / meter strokes");

// --- theme: asks tokens, replies change the painted colours
TEST.out = [];
theme();
check(TEST.out.length === 2 && TEST.out[0] === "0 live_control_bg" && TEST.out[1] === "0 live_control_fg", "theme asks 2 tokens: " + TEST.out.join("|"));
messagename = "live_control_bg"; anything(0.25, 0.5, 0.75, 1);
messagename = "live_control_fg"; anything(0.9, 0.8, 0.7, 1);
repaint();
check(colorOf(0) === "0.25,0.5,0.75,1", "background uses the bg token: " + colorOf(0));
check(colorOf(1) === "0.9,0.8,0.7,1", "text uses the fg token: " + colorOf(1));
messagename = "live_unknown"; anything(1, 1, 1, 1); repaint();
check(colorOf(0) === "0.25,0.5,0.75,1", "unknown token ignored");

// --- no mouse handlers of the old scope view
check(typeof onidle === "undefined" && typeof ondrag === "undefined" && typeof onidleout === "undefined", "no hover handlers");

// --- unknown buffer: one error line, paint still works
TEST.posts = [];
buffers("nope");
check(TEST.posts.length === 1 && TEST.posts[0].indexOf("stereoSplit: buffers() failed") === 0, "unknown buffer: one error line");
repaint();

// --- loader failure
fresh("none", false);
check(modulesOk === false, "none: modulesOk false");
var errs = TEST.posts.filter(function (p) { return p.indexOf("stereoSplit: could not load module") === 0; });
check(errs.length === N_MODULES && TEST.posts.length === N_MODULES, "none: one error line per module: " + TEST.posts.join("|"));
repaint();
check(texts().some(function (s) { return s.indexOf("module load failed") >= 0; }), "red hint painted");

if (fails.length) { print("MAIN VIEW TEST FAILED: " + fails.join("; ")); quit(1); }
print("MAIN VIEW TEST OK (" + nChecks + " checks)");
