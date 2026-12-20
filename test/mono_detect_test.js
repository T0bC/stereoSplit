// mono_detect_test.js - jsc unit test for js/model/mono_detect.js
// What: scripted correlation sequences (10 ms steps) drive the hysteresis detector: enter after 300 ms above 0.98,
//       leave after 100 ms below 0.95, no toggling on flicker around either threshold.
// Why:  the whiskers are hidden while the input is mono; near-mono material must not make them flicker.
// Run:  jsc test/mono_detect_test.js -- <project root>   (tools/run_tests.py does this). Prints "MONO DETECT TEST OK".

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

var md = loadModule(ROOT + "js/model/mono_detect.js");

// run(det, corr, ms, dt): feed a constant correlation for ms milliseconds; returns the flag after the last step and
// the number of steps at which it changed
function run(det, corr, ms, dt) {
    var changes = 0, last = det.isMono();
    for (var t = 0; t < ms; t += dt) {
        var f = det.step(corr, dt);
        if (f !== last) { changes++; last = f; }
    }
    return { mono: last, changes: changes };
}

check(typeof md.createMonoDetect === "function", "createMonoDetect() exported");

// --- starts not mono; enters only after 300 ms continuously above 0.98
(function () {
    var d = md.createMonoDetect();
    check(d.isMono() === false, "starts not mono");
    check(run(d, 0.99, 290, 10).mono === false, "290 ms above 0.98: still not mono");
    check(run(d, 0.99, 10, 10).mono === true, "300 ms above 0.98: mono");
})();

// --- an interruption restarts the 300 ms hold
(function () {
    var d = md.createMonoDetect();
    run(d, 0.99, 250, 10);
    run(d, 0.97, 10, 10);
    check(run(d, 0.99, 250, 10).mono === false, "dip to 0.97 restarts the entry timer");
    check(run(d, 0.99, 50, 10).mono === true, "300 ms after the dip: mono");
})();

// --- flicker around the entry threshold never toggles
(function () {
    var d = md.createMonoDetect(), changes = 0;
    for (var i = 0; i < 400; i++) { if (d.step(i % 2 ? 0.97 : 0.99, 10)) changes++; }
    check(changes === 0 && d.isMono() === false, "0.99 / 0.97 flicker never reaches mono");
})();

// --- leaves after 100 ms below 0.95; correlation between 0.95 and 0.98 keeps the state
(function () {
    var d = md.createMonoDetect();
    run(d, 1, 300, 10);
    check(d.isMono() === true, "mono after 300 ms of corr 1");
    check(run(d, 0.96, 1000, 10).mono === true, "0.96 (between thresholds) stays mono");
    check(run(d, 0.94, 90, 10).mono === true, "90 ms below 0.95: still mono");
    check(run(d, 0.94, 10, 10).mono === false, "100 ms below 0.95: not mono");
    check(run(d, 0.96, 1000, 10).mono === false, "0.96 does not re-enter mono");
})();

// --- flicker around the leave threshold never toggles
(function () {
    var d = md.createMonoDetect();
    run(d, 1, 300, 10);
    var left = false;
    for (var i = 0; i < 400; i++) { if (!d.step(i % 2 ? 0.96 : 0.94, 10)) left = true; }
    check(left === false && d.isMono() === true, "0.94 / 0.96 flicker never leaves mono");
})();

// --- step sizes do not matter, only the elapsed time (1 ms steps and one 300 ms step)
(function () {
    var a = md.createMonoDetect(), b = md.createMonoDetect();
    check(run(a, 0.99, 300, 1).mono === true && b.step(0.99, 300) === true, "300 ms in 1 ms steps or one step: mono");
})();

// --- reset and custom thresholds
(function () {
    var d = md.createMonoDetect({ enterAbove: 0.9, enterMs: 50, leaveBelow: 0.8, leaveMs: 20 });
    check(run(d, 0.95, 50, 10).mono === true, "custom enter: 0.9 / 50 ms");
    check(run(d, 0.7, 20, 10).mono === false, "custom leave: 0.8 / 20 ms");
    run(d, 0.95, 50, 10);
    d.reset();
    check(d.isMono() === false, "reset clears the state");
})();

if (fails.length) {
    print("MONO DETECT TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("mono detect test failed");
}
print("MONO DETECT TEST OK (" + nChecks + " checks)");
