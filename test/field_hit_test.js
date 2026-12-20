// field_hit_test.js - jsc unit test for js/field/hit_test.js (what is under the mouse in the stage-arc field)
// What: point / whisker / field / none for a pixel, grab radii, whisker priority and overlap rules, swap (crossed whiskers),
//       clamped whiskers, hidden whiskers (mono input).
// Why:  the mouse acts on whatever this says is under the cursor; wrong priorities make the wrong handle move.
// Run:  jsc test/field_hit_test.js -- <project root>   (tools/run_tests.py does this). Prints "FIELD HIT TEST OK".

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
var ht = loadModule(ROOT + "js/field/hit_test.js");
var L = geom.layout(392, 161);
check(typeof ht.hit === "function", "hit() exported");

// st(p, w, mono): a state object; rim(pos): pixel of a position on the handle arc; hit(state, pixel, dx, dy): result at pixel + offset
function st(p, w, mono) { return { p: p, w: w, monoHidden: !!mono }; }
function rim(pos) { return L.handlePoint(pos); }
function hitAt(s, pt, dx, dy) { return ht.hit(L, s, pt.x + (dx || 0), pt.y + (dy || 0)); }
// posApart(px): position difference whose rim points near the top lie about px pixels apart
function posApart(px) { return px / (L.rh * L.span); }

// --- exported radii (the grab sizes)
check(ht.WHISKER_R === 10 && ht.POINT_R === 8 && ht.POINT_CORE === 4 && ht.OVERLAP === 6, "grab radii 10 / 8 / 4 / 6");

// --- Auto Gain button: wins over everything under it, the pixels just outside miss
var B = L.agButton;
check(B && B.h === 13 && B.y === 20 && B.x + B.w === L.w - 24, "button rect under L/R SWAP, right edge aligned: " + JSON.stringify(B));
check(ht.hit(L, st(0, 1), B.x + B.w / 2, B.y + B.h / 2) === "agButton", "centre of the button");
check(ht.hit(L, st(0, 1), B.x, B.y) === "agButton" && ht.hit(L, st(0, 1), B.x + B.w - 0.5, B.y + B.h - 0.5) === "agButton", "button corners hit");
check(ht.hit(L, st(0, 1), B.x - 1, B.y + 5) !== "agButton" && ht.hit(L, st(0, 1), B.x + B.w, B.y + 5) !== "agButton", "just left / right of the button misses");
check(ht.hit(L, st(0, 1), B.x + 5, B.y - 1) !== "agButton" && ht.hit(L, st(0, 1), B.x + 5, B.y + B.h) !== "agButton", "just above / below the button misses");
check(ht.hit(L, st(0, 1), B.x + 5, B.y - 1) === "field", "the pixel above is the field again");
// a small canvas: the button lies over the field, it still wins
var narrow = geom.layout(120, 60), nb = narrow.agButton;
check(ht.hit(narrow, st(0, 1), nb.x + 2, nb.y + 2) === "agButton", "button before the field in a small canvas");
check(ht.hit(narrow, st(1, 1), -5, 3) === "none", "outside the canvas is still none");

// --- chips and info icon: own targets, tested right after the button (they win over what lies under them)
["monoChip", "swapChip", "infoIcon"].forEach(function (k) {
    var r = L[k];
    check(ht.hit(L, st(0, 1), r.x + r.w / 2, r.y + r.h / 2) === k, k + ": centre");
    check(ht.hit(L, st(0, 1), r.x, r.y) === k && ht.hit(L, st(0, 1), r.x + r.w - 0.5, r.y + r.h - 0.5) === k, k + ": corners");
    check(ht.hit(L, st(0, 1), r.x - 1, r.y + 3) !== k && ht.hit(L, st(0, 1), r.x + r.w, r.y + 3) !== k, k + ": just left / right misses");
    check(ht.hit(L, st(0, 1), r.x + 3, r.y + r.h) !== k, k + ": just below misses");
});

// --- point
var s = st(0.2, 0.5);
check(hitAt(s, rim(0.2)) === "point", "exactly on the point");
check(hitAt(s, rim(0.2), 0, 7) === "point", "7 px off the point is still the point");
check(hitAt(s, rim(0.2), 0, 8.5) === "field", "8.5 px off the point is the field");
check(hitAt(s, rim(0.2), 0, -7) === "point", "point grab reaches both sides of the handle arc");

// --- whiskers at vL = p - w, vR = p + w on the rim
check(hitAt(s, rim(-0.3)) === "whiskerL", "whisker L at p - w");
check(hitAt(s, rim(0.7)) === "whiskerR", "whisker R at p + w");
check(hitAt(s, rim(-0.3), 9, 0) === "whiskerL", "9 px off a whisker still hits it");
check(hitAt(s, rim(-0.3), 11, 0) === "field", "11 px off a whisker is the field");
check(hitAt(s, rim(0.7), 0, 9) === "whiskerR", "whisker grab is a disc, vertical too");

// --- field / none
check(hitAt(s, { x: 196, y: 100 }) === "field", "inside the canvas but on nothing");
check(ht.hit(L, s, 5, 100) === "field", "canvas corner region is the field");
check(ht.hit(L, s, -1, 50) === "none" && ht.hit(L, s, L.w + 1, 50) === "none", "left / right of the canvas is none");
check(ht.hit(L, s, 100, -1) === "none" && ht.hit(L, s, 100, L.h + 1) === "none", "above / below the canvas is none");

// --- swap: whiskers crossed (w < 0), L sits right of R
var sw = st(0, -0.5);
check(hitAt(sw, rim(0.5)) === "whiskerL", "swap: whisker L at p - w = +0.5");
check(hitAt(sw, rim(-0.5)) === "whiskerR", "swap: whisker R at p + w = -0.5");

// --- clamped whiskers (each channel pan is clamped to hard L / R)
var cl = st(0.8, 0.5);
check(hitAt(cl, rim(1)) === "whiskerR", "whisker R clamped to the right end");
check(hitAt(cl, rim(0.3)) === "whiskerL", "whisker L unclamped at 0.3");
var cl2 = st(0.9, 0.5);
check(hitAt(cl2, rim(1)) === "whiskerR", "clamped R wins at the right end");

// --- hidden whiskers (mono input): not hittable, the point still is
var mo = st(0.2, 0.5, true);
check(hitAt(mo, rim(-0.3)) === "field", "mono: whisker position is just field");
check(hitAt(mo, rim(0.7)) === "field", "mono: whisker R position is just field");
check(hitAt(mo, rim(0.2)) === "point", "mono: the point is still hittable");
check(hitAt(st(0, 0, true), rim(0)) === "point", "mono, w = 0: point");

// --- overlap: whisker apart from the point (>= 6 px): the nearer handle wins
var far = st(0, posApart(7));
var wR = rim(posApart(7)), pt = rim(0);
check(hitAt(far, pt, 1, 0) === "point", "whisker 7 px away, pointer near the point: point");
check(hitAt(far, wR, -1, 0) === "whiskerR", "whisker 7 px away, pointer near the whisker: whisker R");
check(hitAt(far, { x: (pt.x + wR.x) / 2 + 1, y: pt.y }) === "whiskerR", "closer to the whisker by a hair: whisker R");
check(hitAt(far, { x: (pt.x + wR.x) / 2 - 1, y: pt.y }) === "point", "closer to the point by a hair: point");

// --- overlap: whisker almost on the point (< 6 px): the core (4 px) is the point, the rest the whisker
var near = st(0, posApart(3));
var nR = rim(posApart(3));
check(hitAt(near, pt, 0, 0) === "point", "whiskers 3 px away, pointer on the point: point");
check(hitAt(near, pt, 0, 3.5) === "point", "within the 4 px core: point");
check(hitAt(near, pt, 0, 6) === "whiskerR" || hitAt(near, pt, 0, 6) === "whiskerL", "outside the core but within the point disc: a whisker");
check(hitAt(near, nR, 4, 0) === "whiskerR", "just right of the right whisker: whisker R");
check(hitAt(near, rim(-posApart(3)), -4, 0) === "whiskerL", "just left of the left whisker: whisker L");

// --- overlap: w = 0, both whiskers on the point; the pointer side decides (left = L, right = R)
var z = st(0.1, 0), zp = rim(0.1);
check(hitAt(z, zp) === "point", "w = 0: pointer on the point is the point");
check(hitAt(z, zp, -6, 0) === "whiskerL", "w = 0: left of the point grabs whisker L");
check(hitAt(z, zp, 6, 0) === "whiskerR", "w = 0: right of the point grabs whisker R");

// --- swap overlap: the pointer side still picks the whisker that is visually there (left one = R when crossed)
var zs = st(0.1, -posApart(2)), zsp = rim(0.1);
check(hitAt(zs, zsp, -6, 0) === "whiskerR", "tiny swap: left of the point is whisker R");
check(hitAt(zs, zsp, 6, 0) === "whiskerL", "tiny swap: right of the point is whisker L");

// --- L / R tag boxes grab their whisker like the whisker line
var tg = L.tags(-0.3, 0.7);
check(hitAt(s, tg.L) === "whiskerL", "centre of the L tag grabs whisker L");
check(hitAt(s, tg.R) === "whiskerR", "centre of the R tag grabs whisker R");
check(hitAt(s, tg.L, 6.5, -6.5) === "whiskerL", "the corner of the L tag box still grabs it");
check(hitAt(s, tg.L, 0, -8) === "field", "8 px above the tag centre is the field");
check(hitAt(s, tg.R, 8, 0) === "field", "8 px beside the tag centre is the field");
check(hitAt(st(0.2, 0.5, true), tg.L) === "field", "mono: the tags are gone, so no grab");
var tx = L.tags(0.3, -0.3);
check(hitAt(st(0, -0.3), tx.L) === "whiskerL" && hitAt(st(0, -0.3), tx.R) === "whiskerR", "swap: tag L (right side) grabs whisker L");
var tn = L.tags(0.1, 0.1);
check(hitAt(st(0.1, 0), tn.L) === "whiskerL" && hitAt(st(0.1, 0), tn.R) === "whiskerR", "w = 0: the two tags step apart and each grabs its own whisker");
var tcl = L.tags(-1, 0.3);
check(hitAt(st(-0.35, 0.65), tcl.L) === "whiskerL", "clamped whisker: its tag still grabs it");

if (fails.length) {
    print("FIELD HIT TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("field hit test failed");
}
print("FIELD HIT TEST OK (" + nChecks + " checks)");
