// readout_test.js - jsc unit test for js/model/readout.js (value readout text "2L · 25 %")
// What: Live pan style (C, 1L..50L, 1R..50R), integer width percent with sign, the joined text with a middle dot,
//       rounding, clamping and the "no negative zero" rule.
// Why:  the text shown while hovering / dragging must read like Live's own Position / Width displays.
// Run:  jsc test/readout_test.js -- <project root>   (tools/run_tests.py does this). Prints "READOUT TEST OK".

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
var ro = loadModule(ROOT + "js/model/readout.js");
["panText", "widthText", "format"].forEach(function (n) { check(typeof ro[n] === "function", n + " exported"); });

// --- position in Live pan style
check(ro.panText(0) === "C", "centre is C: " + ro.panText(0));
check(ro.panText(-0.04) === "2L", "p -0.04 = 2L: " + ro.panText(-0.04));
check(ro.panText(0.5) === "25R", "p 0.5 = 25R: " + ro.panText(0.5));
check(ro.panText(-1) === "50L" && ro.panText(1) === "50R", "hard L / R = 50L / 50R");
check(ro.panText(0.02) === "1R" && ro.panText(-0.02) === "1L", "one step = 1R / 1L");
check(ro.panText(0.009) === "C" && ro.panText(-0.009) === "C", "less than half a step is C");
check(ro.panText(3) === "50R" && ro.panText(-3) === "50L", "values past the ends clamp");
check(ro.panText(NaN) === "C", "NaN reads as C");

// --- width in integer percent, negative = swap
check(ro.widthText(1) === "100 %" && ro.widthText(0) === "0 %", "100 % / 0 %");
check(ro.widthText(0.251) === "25 %", "25.1 % shows 25 %: " + ro.widthText(0.251));
check(ro.widthText(-0.5) === "-50 %", "negative width keeps its sign: " + ro.widthText(-0.5));
check(ro.widthText(-0.004) === "0 %", "no negative zero: " + ro.widthText(-0.004));
check(ro.widthText(2) === "100 %" && ro.widthText(-2) === "-100 %", "width clamps");
check(ro.widthText(NaN) === "0 %", "NaN reads as 0 %");

// --- joined text (middle dot written as an escape in the module)
check(ro.format(-0.04, 0.251) === "2L \u00b7 25 %", "joined: " + ro.format(-0.04, 0.251));
check(ro.format(0, 1) === "C \u00b7 100 %", "defaults: " + ro.format(0, 1));
check(ro.format(1, -1) === "50R \u00b7 -100 %", "extremes: " + ro.format(1, -1));

if (fails.length) {
    print("READOUT TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("readout test failed");
}
print("READOUT TEST OK (" + nChecks + " checks)");
