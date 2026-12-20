// axes_test.js - jsc test for js/core/axes.js (pure axis maps and tick lists)
// What: round trips of the log frequency and linear dB maps, end points, niceStep, fmtFreq, and the tick rules
//       (decade ticks labelled, labels never closer than minLabelPx, minors at least 6 px from every tick).
// Why:  the grid, the meters and the mouse readout all rely on these maps; one wrong tick rule shows up on every view.
// Run:  jsc test/axes_test.js -- <project root>   (tools/run_tests.py does this). Prints "AXES TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var mod = { exports: {} };
(new Function("module", "exports", read(ROOT + "js/core/axes.js")))(mod, mod.exports);
var A = mod.exports, fails = [], nChecks = 0;
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
function near(a, b, e) { return Math.abs(a - b) < (e || 1e-9); }

// frequency axis
check(near(A.freqToX(20, 400), 0) && near(A.freqToX(20000, 400), 400), "freq end points");
check(near(A.freqToX(632.4555320336759, 300), 150, 1e-6), "geometric mean is the middle");
check(near(A.freqToX(200, 300), 100, 1e-6) && near(A.freqToX(2000, 300), 200, 1e-6), "decades are equally wide");
[20, 55, 100, 440, 1000, 12345, 20000].forEach(function (f) { check(near(A.xToFreq(A.freqToX(f, 517), 517), f, 1e-6), "freq round trip " + f); });
check(near(A.freqToX(100, 300, 50, 400), 300 * Math.log(2) / Math.log(8)), "custom range");
// level axis
check(near(A.dbToY(0, 100), 0) && near(A.dbToY(-60, 100), 100) && near(A.dbToY(-30, 100), 50), "dB end points / middle");
[0, -3, -17.5, -60].forEach(function (d) { check(near(A.yToDb(A.dbToY(d, 169), 169), d), "dB round trip " + d); });
check(near(A.dbToY(-6, 120, -48, 6), 120 * 12 / 54), "custom dB range");
// niceStep
check(A.niceStep(0.7) === 1 && A.niceStep(1.2) === 2 && A.niceStep(2.1) === 5 && A.niceStep(5.1) === 10 && near(A.niceStep(0.13), 0.2), "niceStep");
check(A.niceStep(10) === 10 && A.niceStep(20) === 20, "niceStep exact");
// fmtFreq
check(A.fmtFreq(20) === "20" && A.fmtFreq(500) === "500" && A.fmtFreq(1000) === "1k" && A.fmtFreq(2500) === "2.5k" && A.fmtFreq(20000) === "20k", "fmtFreq");
check(A.fmtHz(45.34) === "45.3 Hz" && A.fmtHz(440.2) === "440 Hz" && A.fmtHz(1000) === "1.00 kHz" && A.fmtHz(12345) === "12.35 kHz", "fmtHz");
// frequency ticks at several widths
[120, 300, 420, 800, 1600].forEach(function (w) {
    var t = A.freqTicks(w, 20, 20000, 28), lab = t.filter(function (k) { return k.label; }), i, j;
    check(t.length > 0 && lab.length > 0, "ticks exist at " + w);
    var ok = true;
    for (i = 1; i < t.length; i++) if (t[i].x < t[i - 1].x) ok = false;
    check(ok, "sorted at " + w);
    ok = true;
    for (i = 1; i < lab.length; i++) if (lab[i].x - lab[i - 1].x < 28 - 1e-9) ok = false;
    check(ok, "labels >= 28 px apart at " + w);
    ok = true;
    for (i = 0; i < t.length; i++) for (j = i + 1; j < t.length; j++) if (!t[i].label && Math.abs(t[i].x - t[j].x) < 6 - 1e-9) ok = false;
    check(ok, "minors >= 6 px from every tick at " + w);
    var decades = [100, 1000, 10000].filter(function (f) { return lab.some(function (k) { return near(k.f, f, 1e-6); }); });
    check(decades.length === 3 || w < 200, "decade labels present at " + w);
});
var t420 = A.freqTicks(420, 20, 20000, 28), l420 = t420.filter(function (k) { return k.label; }).map(function (k) { return k.label; });
check(l420.indexOf("100") >= 0 && l420.indexOf("1k") >= 0 && l420.indexOf("10k") >= 0 && l420.indexOf("20") >= 0 && l420.indexOf("20k") >= 0, "420 px labels: " + l420.join(" "));
check(t420.some(function (k) { return near(k.f, 20, 1e-6) && near(k.x, 0, 1e-6); }) && t420.every(function (k) { return k.f >= 19.99 && k.f <= 20001; }), "ticks stay inside 20 Hz .. 20 kHz");
// level ticks
var d169 = A.dbTicks(169, -60, 0, 18), dl = d169.filter(function (k) { return k.label; });
check(dl.length >= 4, "dB labelled ticks");
check(dl.some(function (k) { return k.db === 0 && near(k.y, 0); }) && dl.some(function (k) { return k.db === -60 && near(k.y, 169); }), "0 dB at the top, -60 at the bottom");
var okd = true;
for (var i = 1; i < dl.length; i++) if (dl[i].y - dl[i - 1].y < 18 - 1e-9) okd = false;
check(okd, "dB labels >= 18 px apart");
check(d169.every(function (k) { return k.y >= -1e-9 && k.y <= 169 + 1e-9; }), "dB ticks inside the view");
var d60 = A.dbTicks(60, -60, 0, 18);
check(d60.filter(function (k) { return k.label; }).length < dl.length, "fewer dB labels in a smaller view");
if (fails.length) { print("AXES TEST FAILED: " + fails.join("; ")); quit(1); }
print("AXES TEST OK (" + nChecks + " checks)");
