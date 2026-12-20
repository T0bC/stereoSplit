// pan_model_test.js - jsc unit test for js/model/pan_model.js against the shared numbers table test/pan_cases.json
// What: every case of the table (identity, mono, swap, clamp, off-centre) must match the hand-computed channel pans,
//       gains and swap flag; plus structural properties of the pan law (constant power per input channel, exact identity).
// Why:  the JS mirror and gen/lib/split_pan.genexpr must give the same numbers; this table is the single source for both.
// Run:  jsc test/pan_model_test.js -- <project root>   (tools/run_tests.py does this). Prints "PAN MODEL TEST OK".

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

var model = loadModule(ROOT + "js/model/pan_model.js");
var table = JSON.parse(read(ROOT + "test/pan_cases.json"));
var tol = table.tolerance;
var KEYS = ["vL", "vR", "gLL", "gLR", "gRL", "gRR"];

check(typeof model.pan === "function", "pan() exported");
check(typeof model.gains === "function", "gains() exported");
check(typeof model.clamp === "function", "clamp() exported");

// --- shared table
table.cases.forEach(function (c) {
    var r = model.pan(c.p, c.w);
    KEYS.forEach(function (k) {
        check(near(r[k], c[k], tol), c.name + ": " + k + " = " + r[k] + ", expected " + c[k]);
    });
    check(r.swap === c.swap, c.name + ": swap = " + r.swap + ", expected " + c.swap);
});

// --- identity is exact (no rounding noise): p = 0, w = 1 passes the input through untouched
(function () {
    var r = model.pan(0, 1);
    check(r.gLL === 1 && r.gRR === 1, "identity: diagonal gains exactly 1");
    check(Math.abs(r.gLR) < 1e-15 && Math.abs(r.gRL) < 1e-15, "identity: cross gains ~0 (" + r.gLR + ", " + r.gRL + ")");
})();

// --- constant power: each input channel keeps unit power over the whole p / w plane
(function () {
    var worst = 0;
    for (var p = -1; p <= 1.0001; p += 0.125) {
        for (var w = -1; w <= 1.0001; w += 0.125) {
            var r = model.pan(p, w);
            worst = Math.max(worst, Math.abs(r.gLL * r.gLL + r.gLR * r.gLR - 1), Math.abs(r.gRL * r.gRL + r.gRR * r.gRR - 1));
        }
    }
    check(worst < 1e-12, "constant power per input channel, worst error " + worst);
})();

// --- clamp helper and gains(): the law at three anchor points
check(model.clamp(2, -1, 1) === 1 && model.clamp(-2, -1, 1) === -1 && model.clamp(0.25, -1, 1) === 0.25, "clamp");
(function () {
    var c = model.gains(0);
    check(near(c.toL, Math.SQRT1_2, 1e-12) && near(c.toR, Math.SQRT1_2, 1e-12), "gains(0) = cos(pi/4) both");
    check(near(20 * Math.log(c.toL) / Math.LN10, -3.0103, 1e-4), "centre = -3.01 dB");
    check(model.gains(-1).toL === 1 && model.gains(-1).toR === 0, "gains(-1) = hard left");
    check(model.gains(1).toR === 1 && Math.abs(model.gains(1).toL) < 1e-15, "gains(1) = hard right");
})();

// --- swap is continuous through mono: the flag flips only for w < 0
check(model.pan(0.4, 0).swap === false && model.pan(0.4, -0.001).swap === true, "swap flag boundary at w = 0");

if (fails.length) {
    print("PAN MODEL TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("pan model test failed");
}
print("PAN MODEL TEST OK (" + nChecks + " checks)");
