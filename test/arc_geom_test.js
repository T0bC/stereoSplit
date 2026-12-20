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
["layout", "posToAngle", "angleToPos", "corrToRadius", "radiusToCorr", "polarToXY", "xyToPolar", "fieldPoint", "posAt", "handlePoint", "tags"]
    .forEach(function (n) { check(typeof geom[n] === "function", n + " exported"); });

// --- layout: proportions of the 392 x 161 device scope
var L = geom.layout(392, 161);
check(L.w === 392 && L.h === 161, "layout keeps the canvas size");
check(L.cx === 196, "centre x is the middle of the canvas, got " + L.cx);
check(L.cy === 149, "centre y sits 12 px above the bottom, got " + L.cy);
check(L.rm === 122, "rim radius = h - 12 - 19 - 8 (room for the handles outside), got " + L.rm);
check(L.rh === 130, "handle radius = rim + 8, got " + L.rh);
check(near(L.r0, 122 * 0.16, 1e-12), "inner radius = 16 % of the rim, got " + L.r0);
check(near(L.span, 80 * Math.PI / 180, 1e-12), "angular span = 80 degrees each side, got " + L.span);
check(L.cy - L.rh - geom.TAG_OFF - geom.TAG / 2 >= 0 && L.cx - L.rh * Math.sin(L.span) - geom.TAG > 0, "handles and tags stay inside the canvas");
var L2 = geom.layout(200, 100);
check(L2.cx === 100 && L2.cy === 88 && L2.rm === 61 && L2.rh === 69, "layout follows other sizes: " + [L2.cx, L2.cy, L2.rm, L2.rh]);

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

// --- handle radius: the point and the whiskers sit outside the rim
var hp = geom.handlePoint(L, 0);
check(near(hp.x, L.cx, 1e-9) && near(hp.y, L.cy - L.rh, 1e-9), "handlePoint(0) = top of the handle arc");
var hr = geom.handlePoint(L, 1);
check(near(Math.hypot(hr.x - L.cx, hr.y - L.cy), L.rh, 1e-9) && near(hr.x - L.cx, L.rh * Math.sin(L.span), 1e-9), "hard R on the handle arc");
check(L.handlePoint(0.3).x === geom.handlePoint(L, 0.3).x, "layout.handlePoint = handlePoint");

// --- tags: L / R label boxes outside the whiskers; they step aside when the whiskers are close
var tg = geom.tags(L, -0.5, 0.5);
var tl = geom.polarToXY(L, -0.5 * L.span, L.rh + geom.TAG_OFF);
check(near(tg.L.x, tl.x, 1e-9) && near(tg.L.y, tl.y, 1e-9), "tag L sits radially outside its whisker");
check(near(Math.hypot(tg.R.x - L.cx, tg.R.y - L.cy), L.rh + geom.TAG_OFF, 1e-9), "tag R at the tag radius");
var tn = geom.tags(L, 0.1, 0.1);
check(tn.L.x < tn.R.x && near(tn.R.x - tn.L.x, 14, 0.5), "close whiskers: tags 14 px apart, L left of R: " + (tn.R.x - tn.L.x));
var tx = geom.tags(L, 0.3, -0.3);
check(tx.L.x > tx.R.x, "crossed whiskers (swap): the L tag is on the right");
var tc = geom.tags(L, 0.1, 0.1 + 0.2 / L.span);
check(tc.L.x < tc.R.x, "tags stay ordered by the whisker positions");
check(L.tags(-0.5, 0.5).L.x === tg.L.x, "layout.tags = tags");

// --- Auto Gain button rect: 13 px high, 20 px from the top, right edge at the chip edge (24 px room for the info icon)
var Lb = geom.layout(392, 161);
check(Lb.agButton.y === 20 && Lb.agButton.h === 13 && Lb.agButton.w === 60 && Lb.agButton.x + Lb.agButton.w === 392 - 24, "agButton rect: " + JSON.stringify(Lb.agButton));
check(Lb.chipRight === 392 - 24, "chipRight: " + Lb.chipRight);

// --- chip rects and the info icon rect: the one place the drawing and the hit test read
check(JSON.stringify(Lb.swapChip) === JSON.stringify({ x: 368 - 52, y: 4, w: 52, h: 13 }), "swapChip rect: " + JSON.stringify(Lb.swapChip));
check(JSON.stringify(Lb.monoChip) === JSON.stringify({ x: 368 - 52 - 3 - 36, y: 4, w: 36, h: 13 }), "monoChip rect: " + JSON.stringify(Lb.monoChip));
check(JSON.stringify(Lb.infoIcon) === JSON.stringify({ x: 376, y: 4, w: 12, h: 12 }), "infoIcon rect (scope-local): " + JSON.stringify(Lb.infoIcon));
check(Lb.swapChip.x + Lb.swapChip.w < Lb.infoIcon.x, "the icon does not touch the L/R SWAP chip");

if (fails.length) {
    print("ARC GEOM TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("arc geom test failed");
}
print("ARC GEOM TEST OK (" + nChecks + " checks)");
