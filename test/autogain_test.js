// autogain_test.js - jsc unit test for js/model/autogain.js against the shared numbers table test/autogain_cases.json
// What: every case of the table (identity, mono collapse, swap, clamps, silence, Off) must give the expected target gain in dB;
//       plus structural properties (never NaN, always within +-6 dB, applying the gain restores the input power).
// Why:  the JS mirror and gen/lib/stereo_funcs.genexpr (autoGainDb) must give the same numbers; the table is the single source.
// Run:  jsc test/autogain_test.js -- <project root>   (tools/run_tests.py does this). Prints "AUTOGAIN TEST OK".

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

var panModel = loadModule(ROOT + "js/model/pan_model.js");
var ag = loadModule(ROOT + "js/model/autogain.js").create(panModel.pan);
var table = JSON.parse(read(ROOT + "test/autogain_cases.json"));

check(typeof ag.targetDb === "function", "targetDb() exported");
check(typeof ag.powerOut === "function", "powerOut() exported");

// --- shared table
table.cases.forEach(function (c) {
    var db = ag.targetDb(c.p, c.w, c.PL, c.PR, c.X, c.enabled);
    check(near(db, c.db, table.tolerance), c.name + ": " + db + " dB, expected " + c.db);
});

// --- identity is exact: no rounding noise, so the unity case stays at exactly 0 dB
check(ag.targetDb(0, 1, 1, 0.5, 0.3, true) === 0, "identity: exactly 0 dB");

// --- sweep: finite and within +-6 dB for physical statistics; the gain makes the output power equal to the input power
(function () {
    var worst = 0, bad = 0;
    for (var p = -1; p <= 1.0001; p += 0.25) {
        for (var w = -1; w <= 1.0001; w += 0.25) {
            for (var rho = -0.9; rho <= 0.9001; rho += 0.3) {
                var pl = 1, pr = 0.4, x = rho * Math.sqrt(pl * pr);
                var db = ag.targetDb(p, w, pl, pr, x, true);
                if (!isFinite(db) || db < -6 || db > 6) bad++;
                if (db > -6 && db < 6) {
                    var lin = Math.pow(10, db / 20);
                    worst = Math.max(worst, Math.abs(lin * lin * ag.powerOut(p, w, pl, pr, x) - (pl + pr)));
                }
            }
        }
    }
    check(bad === 0, "sweep: " + bad + " values not finite or outside +-6 dB");
    check(worst < 1e-12, "gain restores the input power, worst error " + worst);
})();

// --- Off wins over everything, also with garbage statistics
check(ag.targetDb(0, 0, 1, 1, -1, false) === 0 && ag.targetDb(0.2, 0.7, NaN, 1, 0, false) === 0, "Off -> 0 dB");

if (fails.length) {
    print("AUTOGAIN TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("autogain test failed");
}
print("AUTOGAIN TEST OK (" + nChecks + " checks)");
