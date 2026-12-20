// handle_draw_test.js - jsc unit test for js/field/handle_draw.js (accent arc, whiskers, L / R tags, point outside the rim)
// What: the handle layer sits on the handle arc (outside the rim), uses thin lines, hides the whiskers + tags in mono, takes
//       the swap colour for a negative width and the fg colour for the hovered / held handle.
// Why:  checked through the recorded mgraphics commands; the regression golden covers the whole view.
// Run:  jsc test/mocks.js test/handle_draw_test.js -- <project root>   (tools/run_tests.py does this). Prints "HANDLE DRAW TEST OK".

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
var view = loadModule(ROOT + "js/field/handle_draw.js").create(prims, panMod.pan);
var L = geom.layout(392, 161);
var COL = { bg: [0.1, 0.1, 0.1, 1], fg: [0.8, 0.8, 0.8, 1], accent: [1, 0.5, 0, 1], swap: [0, 0.5, 1, 1] };

// handles(scene): commands of the handle layer; texts / used / nUsed: helpers over a command list
function handles(scene) { var g = makeCtx(392, 161); view.draw(g, L, scene, COL); return g.cmds; }
function texts(c) { return c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }); }
function used(c, rgb) { return c.some(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }); }
function nUsed(c, rgb) { return c.filter(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }).length; }
// scene(p, w, mono, hot): scene object
function scene(p, w, mono, hot) { return { p: p, w: w, mono: !!mono, hot: hot || null }; }
function rnd(v) { return Math.round(v * 1e6) / 1e6; }

var h = handles(scene(0.2, 0.5));
var pt = L.handlePoint(0.2);
check(h.some(function (l) { return l.indexOf("arc " + rnd(pt.x) + " " + rnd(pt.y) + " 3.5") === 0; }), "point ring at the position on the handle arc");
check(!h.some(function (l) { return l.indexOf("arc " + rnd(L.fieldPoint(0.2, 1).x) + " " + rnd(L.fieldPoint(0.2, 1).y)) === 0; }), "nothing drawn at the rim position");
check(h.filter(function (l) { return l.indexOf("arc " + L.cx + " " + L.cy + " " + L.rh + " ") === 0; }).length === 1, "accent arc between the whiskers on the handle radius");
check(texts(h).join("|") === "L|R", "tags L / R only (no badges, no captions): " + texts(h).join("|"));
check(used(h, "1 0.5 0"), "accent colour for normal width");
var widths = h.filter(function (l) { return l.indexOf("set_line_width ") === 0; }).map(function (l) { return Number(l.split(" ")[1]); });
check(widths.length > 0 && Math.max.apply(null, widths) <= 1.5, "thin lines (<= 1.5 px): " + widths.join(","));
check(!h.some(function (l) { return l.indexOf("close_path") === 0; }), "the cone is not part of this layer");

// tags are filled squares at the tag centres
var tg = L.tags(-0.3, 0.7);
var half = L.tag / 2;
check(h.some(function (l) { return l === "rectangle " + rnd(tg.L.x - half) + " " + rnd(tg.L.y - half) + " " + L.tag + " " + L.tag; }), "tag L box at L.tags centre");
check(h.some(function (l) { return l === "rectangle " + rnd(tg.R.x - half) + " " + rnd(tg.R.y - half) + " " + L.tag + " " + L.tag; }), "tag R box at L.tags centre");

var m = handles(scene(0.2, 0.5, true));
check(texts(m).length === 0, "mono: no whisker tags");
check(m.filter(function (l) { return l.indexOf("arc " + L.cx + " " + L.cy + " " + L.rh + " ") === 0; }).length === 0, "mono: no accent arc");
check(m.some(function (l) { return l.indexOf("arc ") === 0; }), "mono: the point is still drawn");

var sw = handles(scene(0, -0.5));
check(used(sw, "0 0.5 1") && !used(sw, "1 0.5 0"), "negative width uses the swap colour");

var hot = handles(scene(0, 0.5, false, "whiskerL"));
check(nUsed(hot, "0.8 0.8 0.8") > nUsed(handles(scene(0, 0.5)), "0.8 0.8 0.8"), "held / hovered handle drawn in the fg colour");
var hp = handles(scene(0, 0.5, false, "point"));
check(nUsed(hp, "0.8 0.8 0.8") > nUsed(handles(scene(0, 0.5)), "0.8 0.8 0.8"), "hovered point drawn in the fg colour");

// tiny canvas must not throw
var threw = null;
try { var g2 = makeCtx(40, 40); view.draw(g2, geom.layout(40, 40), scene(1, -1), COL); } catch (e) { threw = String(e); }
check(threw === null, "small canvas: " + threw);

if (fails.length) {
    print("HANDLE DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("handle draw test failed");
}
print("HANDLE DRAW TEST OK (" + nChecks + " checks)");
