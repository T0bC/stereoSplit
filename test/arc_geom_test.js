// arc_geom_test.js - jsc unit test for js/field/arc_geom.js (stage-arc geometry)
// What: layout proportions, position <-> angle, correlation <-> radius, polar <-> xy and field points, all with round trips.
// Why:  the view draws and the mouse reads the same geometry; a wrong mapping would show a point where the audio is not.
// Run:  jsc test/arc_geom_test.js -- <project root>   (tools/run_tests.py does this). Prints "ARC GEOM TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// near(a, b, tol): |a - b| <= tol
function near(a, b, tol) { return Math.abs(a - b) <= tol; }
// loadModule(path): evaluate a CommonJS-style module file and return its exports
function loadModule(path) {
    var m = { exports: {} };
    (new Function("module", "exports", read(path)))(m, m.exports);
    return m.exports;
}

var geom = loadModule(ROOT + "js/field/arc_geom.js");
["layout", "posToAngle", "angleToPos", "corrToRadius", "radiusToCorr", "polarToXY", "xyToPolar", "fieldPoint", "posAt"]
    .forEach(function (n) { check(typeof geom[n] === "function", n + " exported"); });

// --- layout: proportions of the 360 x 169 device field
var L = geom.layout(360, 169);
check(L.w === 360 && L.h === 169, "layout keeps the canvas size");
check(L.cx === 180, "centre x is the middle of the canvas, got " + L.cx);
check(L.cy === 157, "centre y sits 12 px above the bottom, got " + L.cy);
check(L.rm === 135, "rim radius = h - 12 - 22, got " + L.rm);
check(near(L.r0, 135 * 0.16, 1e-12), "inner radius = 16 % of the rim, got " + L.r0);
check(near(L.span, 80 * Math.PI / 180, 1e-12), "angular span = 80 degrees each side, got " + L.span);
check(L.cy - L.rm > 0 && L.cx - L.rm * Math.sin(L.span) > 0, "the rim stays inside the canvas");
var L2 = geom.layout(200, 100);
check(L2.cx === 100 && L2.cy === 88 && L2.rm === 66, "layout follows other sizes: " + [L2.cx, L2.cy, L2.rm]);

// --- position <-> angle
check(geom.posToAngle(L, 0) === 0, "centre = straight up");
check(near(geom.posToAngle(L, 1), L.span, 1e-12) && near(geom.posToAngle(L, -1), -L.span, 1e-12), "hard L / R = arc ends");
check(near(geom.posToAngle(L, 0.5), L.span / 2, 1e-12), "linear in position");
check(geom.angleToPos(L, 10) === 1 && geom.angleToPos(L, -10) === -1, "angles past the ends clamp to hard L / R");
check(geom.angleToPos(L, L.span * 1.01) === 1, "just past the end clamps");
for (var i = -10; i <= 10; i++) {
    var p = i / 10;
    check(near(geom.angleToPos(L, geom.posToAngle(L, p)), p, 1e-12), "pos round trip " + p);
}

// --- correlation <-> radius: +1 rim, -1 inner, 0 halfway
check(near(geom.corrToRadius(L, 1), L.rm, 1e-12), "corr +1 on the rim");
check(near(geom.corrToRadius(L, -1), L.r0, 1e-12), "corr -1 at the inner radius");
check(near(geom.corrToRadius(L, 0), (L.rm + L.r0) / 2, 1e-12), "corr 0 halfway");
check(near(geom.corrToRadius(L, 2), L.rm, 1e-12) && near(geom.corrToRadius(L, -2), L.r0, 1e-12), "corr clamps to -1..1");
for (var j = -10; j <= 10; j++) {
    var c = j / 10;
    check(near(geom.radiusToCorr(L, geom.corrToRadius(L, c)), c, 1e-12), "corr round trip " + c);
}
check(geom.radiusToCorr(L, 0) === -1 && geom.radiusToCorr(L, 9999) === 1, "radius outside clamps to corr -1 / +1");

// --- polar <-> xy
var o = geom.polarToXY(L, 0, 100);
check(near(o.x, L.cx, 1e-9) && near(o.y, L.cy - 100, 1e-9), "angle 0 is straight above the centre");
var r = geom.polarToXY(L, Math.PI / 2, 50);
check(near(r.x, L.cx + 50, 1e-9) && near(r.y, L.cy, 1e-9), "positive angle goes right");
[-1.2, -0.7, 0, 0.3, 1.1].forEach(function (a) {
    [5, 40, 135].forEach(function (rad) {
        var q = geom.xyToPolar(L, geom.polarToXY(L, a, rad).x, geom.polarToXY(L, a, rad).y);
        check(near(q.theta, a, 1e-9) && near(q.r, rad, 1e-9), "polar round trip " + a + " / " + rad);
    });
});
var pc = geom.xyToPolar(L, L.cx, L.cy);
check(pc.r === 0 && pc.theta === 0, "centre point has radius 0 and angle 0");

// --- fieldPoint / posAt
var f = geom.fieldPoint(L, 0, 1);
check(near(f.x, L.cx, 1e-9) && near(f.y, L.cy - L.rm, 1e-9), "fieldPoint(0, 1) = top of the rim");
var fr = geom.fieldPoint(L, 1, 1);
check(near(fr.x, L.cx + L.rm * Math.sin(L.span), 1e-9) && near(fr.y, L.cy - L.rm * Math.cos(L.span), 1e-9), "hard R on the rim");
var fl = geom.fieldPoint(L, -1, 1);
check(near(fl.x + fr.x, 2 * L.cx, 1e-9) && near(fl.y, fr.y, 1e-9), "hard L mirrors hard R");
var fi = geom.fieldPoint(L, 0.3, -1);
check(near(Math.hypot(fi.x - L.cx, fi.y - L.cy), L.r0, 1e-9), "corr -1 point at the inner radius");
for (var m = -10; m <= 10; m++) {
    var pos = m / 10, cr = (m % 5) / 5, fp = geom.fieldPoint(L, pos, cr);
    var pr = geom.xyToPolar(L, fp.x, fp.y);
    check(near(geom.angleToPos(L, pr.theta), pos, 1e-9) && near(geom.radiusToCorr(L, pr.r), cr, 1e-9), "fieldPoint round trip " + pos + " / " + cr);
}
check(near(geom.posAt(L, fr.x, fr.y), 1, 1e-9) && near(geom.posAt(L, f.x, f.y), 0, 1e-9), "posAt reads the position of a point");
check(geom.posAt(L, L.cx + 500, L.cy + 5) === 1 && geom.posAt(L, L.cx - 500, L.cy + 5) === -1, "posAt clamps outside the span");
check(geom.posAt(L, L.cx, L.cy) === 0, "posAt at the centre is 0");

// --- layout object carries the same functions as methods (modules that cannot require each other use them)
check(near(L.fieldPoint(0.4, 0.2).x, geom.fieldPoint(L, 0.4, 0.2).x, 1e-12), "layout.fieldPoint = fieldPoint");
check(L.posAt(L.cx + 30, L.cy - 50) === geom.posAt(L, L.cx + 30, L.cy - 50), "layout.posAt = posAt");

if (fails.length) {
    print("ARC GEOM TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("arc geom test failed");
}
print("ARC GEOM TEST OK (" + nChecks + " checks)");
