// arc_draw_test.js - jsc unit test for js/field/arc_draw.js (rim, grid, handle track, listener, sector cone)
// What: base layer (background, grid arcs, handle track outside the rim, labels, listener) and the sector cone between the
//       whiskers (very faint, hidden in mono, drawn before the particles).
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
var L = geom.layout(392, 161);
var COL = { bg: [0.1, 0.1, 0.1, 1], fg: [0.8, 0.8, 0.8, 1], accent: [1, 0.5, 0, 1], swap: [0, 0.5, 1, 1] };

// base(): commands of the base layer; sector(scene): commands of the sector layer
function base() { var g = makeCtx(392, 161); view.drawBase(g, L, COL); return g.cmds; }
function sector(scene) { var g = makeCtx(392, 161); view.drawSector(g, L, scene, COL); return g.cmds; }
// texts(cmds): strings shown; used(cmds, rgb): a colour command with this "r g b" exists; alphas(cmds, rgb): their alphas
function texts(c) { return c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }); }
function used(c, rgb) { return c.some(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }); }
function alphas(cmds, rgb) { return cmds.filter(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }).map(function (l) { return Number(l.split(" ")[4]); }); }
// scene(p, w, mono): scene object
function scene(p, w, mono) { return { p: p, w: w, mono: !!mono, hot: null }; }
// arcAt(cmds, r): number of arc commands around the listener with radius r
function arcAt(cmds, r) { return cmds.filter(function (l) { return l.indexOf("arc " + L.cx + " " + L.cy + " " + r + " ") === 0; }).length; }

var b = base();
check(b.indexOf("rectangle 0 0 392 161") >= 0, "background fills the canvas");
check(used(b, "0.1 0.1 0.1"), "background uses the bg token");
check(b.filter(function (l) { return l.indexOf("arc ") === 0; }).length >= 4, "grid arcs at correlation +1 / 0 / -1 plus the handle track");
check(arcAt(b, L.rh) === 1, "handle track (the frame the handles run on) at the handle radius");
check(arcAt(b, L.rm) === 1, "rim arc (correlation +1) at the rim radius");
check(texts(b).indexOf("L") >= 0 && texts(b).indexOf("R") >= 0, "L / R corner labels: " + texts(b).join("|"));
check(texts(b).indexOf("OUTPUT") < 0 && texts(b).indexOf("INPUT") < 0, "no path caption: the view always shows the output");

// grid readable: correlation arcs and the centre spoke are light grey strokes (alpha >= 0.25 / 0.18), labels at least 0.5
var ga = alphas(b, "0.8 0.8 0.8");
check(ga.filter(function (a) { return a >= 0.25; }).length >= 3, "grid arcs clearly visible: " + ga.join(","));
check(ga.some(function (a) { return a >= 0.5; }), "labels readable");

// sector cone: wedge to the rim, very faint, only while the whiskers show
var s = sector(scene(0.2, 0.5));
check(s.some(function (l) { return l.indexOf("close_path") === 0; }), "sector wedge between the whiskers");
check(arcAt(s, L.rm) === 1, "the wedge reaches the rim, not the handle arc");
check(alphas(s, "1 0.5 0").length > 0 && alphas(s, "1 0.5 0").every(function (a) { return a <= 0.08; }), "cone is very faint: " + alphas(s, "1 0.5 0").join(","));
check(sector(scene(0.2, 0.5, true)).length === 0, "mono: no cone");
var sw = sector(scene(0, -0.5));
check(used(sw, "0 0.5 1") && !used(sw, "1 0.5 0"), "negative width tints the cone with the swap colour");
var arcFirst = s.findIndex ? s.findIndex(function (l) { return l.indexOf("arc ") === 0; }) : 0;
check(s[arcFirst + 1].indexOf("line_to " + L.cx + " " + L.cy) === 0, "arc first, then the line to the apex (mgraphics arc ignores a preceding move_to)");

// tiny canvas must not throw
var threw = null;
try { var g2 = makeCtx(40, 40); view.drawBase(g2, geom.layout(40, 40), COL); view.drawSector(g2, geom.layout(40, 40), scene(1, -1), COL); } catch (e) { threw = String(e); }
check(threw === null, "small canvas: " + threw);

if (fails.length) {
    print("ARC DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("arc draw test failed");
}
print("ARC DRAW TEST OK (" + nChecks + " checks)");
