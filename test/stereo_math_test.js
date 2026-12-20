// stereo_math_test.js - jsc unit test for js/model/stereo_math.js against the shared numbers test/analysis_cases.json
// What: position (inverse pan law) and correlation from stereo powers must match the hand-derived table, and a mono
//       source panned with js/model/pan_model.js must read back its own pan position.
// Why:  gen/lib/stereo_funcs.genexpr computes the same formulas; this table is the single source for both.
// Run:  jsc test/stereo_math_test.js -- <project root>   (tools/run_tests.py does this). Prints "STEREO MATH TEST OK".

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

var sm = loadModule(ROOT + "js/model/stereo_math.js");
var pm = loadModule(ROOT + "js/model/pan_model.js");
var table = JSON.parse(read(ROOT + "test/analysis_cases.json"));
var tol = table.tolerance;

check(typeof sm.positionFromPowers === "function", "positionFromPowers() exported");
check(typeof sm.correlation === "function", "correlation() exported");

// --- shared table
table.cases.forEach(function (c) {
    var pos = sm.positionFromPowers(c.PL, c.PR);
    var corr = sm.correlation(c.PL, c.PR, c.X);
    check(near(pos, c.pos, tol), c.name + ": position = " + pos + ", expected " + c.pos);
    check(near(corr, c.corr, tol), c.name + ": correlation = " + corr + ", expected " + c.corr);
});

// --- a mono source panned by the pan law reads back its own position over the whole range
(function () {
    var worst = 0;
    for (var v = -1; v <= 1.0001; v += 0.05) {
        var g = pm.gains(v);
        var pl = g.toL * g.toL, pr = g.toR * g.toR, x = g.toL * g.toR;
        worst = Math.max(worst, Math.abs(sm.positionFromPowers(pl, pr) - v), Math.abs(sm.correlation(pl, pr, x) - 1));
    }
    check(worst < 1e-12, "mono source at v reads back v, corr 1; worst error " + worst);
})();

// --- the full split pan chain: a mono input panned by pan(p, w) reads back the pan of its channel
(function () {
    var r = pm.pan(0.25, 0.5);                       // vL = -0.25, vR = 0.75
    var pl = r.gLL * r.gLL, pr = r.gLR * r.gLR;      // signal on input L only
    check(near(sm.positionFromPowers(pl, pr), r.vL, 1e-12), "input L only reads back vL");
    pl = r.gRL * r.gRL; pr = r.gRR * r.gRR;          // signal on input R only
    check(near(sm.positionFromPowers(pl, pr), r.vR, 1e-12), "input R only reads back vR");
})();

// --- correlation never leaves -1..1 even with slightly inconsistent powers
check(sm.correlation(1, 1, 1.5) === 1 && sm.correlation(1, 1, -1.5) === -1, "correlation clamped to -1..1");

if (fails.length) {
    print("STEREO MATH TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("stereo math test failed");
}
print("STEREO MATH TEST OK (" + nChecks + " checks)");
