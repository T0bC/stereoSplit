// arc_draw_test.js - jsc unit test for js/field/arc_draw.js (rim, grid, whiskers, point) against a recording context
// What: base layer (background, grid arcs, listener), handle layer (point at the position, whiskers + sector, hidden in
//       mono, swap colour for negative width, hover highlight, badges).
// Why:  the drawing is checked through the recorded mgraphics commands; the regression golden covers the whole view.
// Run:  jsc test/mocks.js test/arc_draw_test.js -- <project root>   (tools/run_tests.py does this). Prints "ARC DRAW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// loadModule(path): evaluate a CommonJS-style module file and return its exports
function loadModule(path) {
    var m = { exports: {} };
    (new Function("module", "exports", read(path)))(m, m.exports);
    return m.exports;
}
var prims = loadModule(ROOT + "js/core/prims.js");
var geom = loadModule(ROOT + "js/field/arc_geom.js");
var panMod = loadModule(ROOT + "js/model/pan_model.js");
var view = loadModule(ROOT + "js/field/arc_draw.js").create(prims, panMod.pan);
var L = geom.layout(360, 165);
var COL = { bg: [0.1, 0.1, 0.1, 1], fg: [0.8, 0.8, 0.8, 1], accent: [1, 0.5, 0, 1], swap: [0, 0.5, 1, 1] };

// base(): commands of the base layer; handles(scene): commands of the handle layer
function base() { var g = makeCtx(360, 165); view.drawBase(g, L, COL); return g.cmds; }
function handles(scene) { var g = makeCtx(360, 165); view.drawHandles(g, L, scene, COL); return g.cmds; }
// texts(cmds): strings shown; colorsUsed(cmds): distinct "r,g,b" of the colour commands
function texts(c) { return c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }); }
function used(c, rgb) { return c.some(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }); }
// scene(p, w, mono, path, hot): scene object
function scene(p, w, mono, path, hot) { return { p: p, w: w, mono: !!mono, path: path === undefined ? 1 : path, hot: hot || null }; }

var b = base();
check(b.indexOf("rectangle 0 0 360 165") >= 0, "background fills the canvas");
check(used(b, "0.1 0.1 0.1"), "background uses the bg token");
check(b.filter(function (l) { return l.indexOf("arc ") === 0; }).length >= 3, "grid arcs at correlation +1 / 0 / -1");
check(texts(b).indexOf("L") >= 0 && texts(b).indexOf("R") >= 0, "L / R corner labels: " + texts(b).join("|"));

var h = handles(scene(0.2, 0.5));
var pt = L.fieldPoint(0.2, 1);
check(h.some(function (l) { return l.indexOf("arc " + Math.round(pt.x * 1e6) / 1e6 + " " + Math.round(pt.y * 1e6) / 1e6 + " 5.5") === 0; }), "point disc at the position on the rim");
check(texts(h).indexOf("L") >= 0 && texts(h).indexOf("R") >= 0, "whisker tags L / R when not mono");
check(h.some(function (l) { return l.indexOf("close_path") === 0; }), "shaded sector between the whiskers");
check(used(h, "1 0.5 0"), "accent colour for normal width");
check(texts(h).indexOf("OUTPUT") >= 0, "OUTPUT badge for path 1: " + texts(h).join("|"));
check(texts(handles(scene(0.2, 0.5, false, 0))).indexOf("INPUT") >= 0, "INPUT badge for path 0");

var m = handles(scene(0.2, 0.5, true));
check(texts(m).indexOf("L") < 0 && texts(m).indexOf("R") < 0, "mono: no whisker tags");
check(!m.some(function (l) { return l.indexOf("close_path") === 0; }), "mono: no sector");
check(texts(m).indexOf("MONO") >= 0, "mono: MONO badge");
check(m.some(function (l) { return l.indexOf("arc ") === 0; }), "mono: the point is still drawn");

var sw = handles(scene(0, -0.5));
check(used(sw, "0 0.5 1") && !used(sw, "1 0.5 0"), "negative width uses the swap colour");
check(texts(sw).indexOf("L/R SWAP") >= 0, "swap badge");

var hot = handles(scene(0, 0.5, false, 1, "whiskerL"));
function nUsed(c, rgb) { return c.filter(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }).length; }
check(nUsed(hot, "0.8 0.8 0.8") > nUsed(handles(scene(0, 0.5)), "0.8 0.8 0.8"), "held / hovered handle drawn in the fg colour");

// tiny canvas must not throw
var threw = null;
try { var g2 = makeCtx(40, 40); view.drawBase(g2, geom.layout(40, 40), COL); view.drawHandles(g2, geom.layout(40, 40), scene(1, -1), COL); } catch (e) { threw = String(e); }
check(threw === null, "small canvas: " + threw);

if (fails.length) {
    print("ARC DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("arc draw test failed");
}
print("ARC DRAW TEST OK (" + nChecks + " checks)");
