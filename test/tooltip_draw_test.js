// tooltip_draw_test.js - jsc unit test for js/field/tooltip_draw.js (one-line tooltip next to the pointer)
// What: placement below-right of the pointer, flipped to stay inside the scope and clear of an avoided rect; the plate and
//       the text are drawn in theme colours; a missing tooltip draws nothing.
// Why:  the Info View hint of a v8ui sits at the box bottom, so the device draws its own tooltip at the pointer.
// Run:  jsc test/mocks.js test/tooltip_draw_test.js -- <project root>   (tools/run_tests.py does this). Prints "TOOLTIP DRAW TEST OK".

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
var geom = loadModule(ROOT + "js/field/arc_geom.js");
var td = loadModule(ROOT + "js/field/tooltip_draw.js");
var L = geom.layout(392, 161);
var COL = { bg: [0.1, 0.1, 0.1, 1], fg: [0.8, 0.8, 0.8, 1], accent: [1, 0.5, 0, 1], swap: [0, 0.5, 1, 1] };
var W = 80, H = 13;

// place(x, y, avoid): placement of an 80 x 13 plate for a pointer at (x, y)
function place(x, y, avoid) { return td.place(L, { x: x, y: y }, { w: W, h: H }, avoid || null); }
var a = place(100, 50);
check(a.x === 110 && a.y === 68, "below-right of the pointer: " + JSON.stringify(a));
a = place(380, 50);
check(a.x === 380 - 10 - W && a.y === 68, "right edge: flipped to the left of the pointer: " + JSON.stringify(a));
a = place(100, 150);
check(a.x === 110 && a.y === 150 - 6 - H, "bottom edge: flipped above the pointer: " + JSON.stringify(a));
a = place(380, 150);
check(a.x === 290 && a.y === 131, "bottom right corner: above-left: " + JSON.stringify(a));
a = place(100, 50, { x: 105, y: 60, w: 60, h: 20 });
check(a.y !== 68 && !(a.x < 165 && a.x + W > 105 && a.y < 80 && a.y + H > 60), "an avoided rect is not covered: " + JSON.stringify(a));
a = td.place(L, { x: 200, y: 80 }, { w: 500, h: H }, null);
check(a.x >= 2 && a.y >= 2, "a plate wider than the scope is clamped to the left / top margin: " + JSON.stringify(a));

// draw: plate + text, theme colours only
var g = makeCtx(392, 161), v = td.create();
v.draw(g, L, { text: "Position tip", x: 100, y: 50 }, COL, null);
var tw = g.text_measure("Position tip")[0];
check(g.cmds.indexOf("show_text Position tip") > 0, "text drawn: " + g.cmds.join("|"));
check(g.cmds.indexOf("rectangle 110 68 " + (tw + 8) + " 13") >= 0, "plate sized to the text");
var fill = g.cmds.indexOf("rectangle 110 68 " + (tw + 8) + " 13");
check(g.cmds[fill - 1].indexOf("set_source_rgba 0.1 0.1 0.1 ") === 0 && g.cmds[fill + 1] === "fill", "plate in the background colour");
check(g.cmds.every(function (c) { return c.indexOf("set_source_rgba ") !== 0 || /^set_source_rgba (0\.1 0\.1 0\.1|0\.8 0\.8 0\.8) /.test(c); }), "only the bg and fg tokens are used");
var g2 = makeCtx(392, 161);
v.draw(g2, L, null, COL, null);
check(g2.cmds.length === 0, "no tooltip: nothing drawn");

if (fails.length) {
    print("TOOLTIP DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("tooltip draw test failed");
}
print("TOOLTIP DRAW TEST OK (" + nChecks + " checks)");
