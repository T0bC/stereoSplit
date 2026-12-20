// demo_model_test.js - jsc unit test for site/demo_model.js (the browser demo's output model)
// What: input grain statistics + Position / Width / Auto Gain -> output grain, applied Auto Gain dB and the buffer layouts the
//       view reads. Checks: identity (p 0, w 1), swap (w -1), mono collapse (w 0), anti-phase input, smoothing, the ring / meta
//       layout (decoded with js/model/grain_reader.js) and agreement with the gen~ model (test/demo_model_cases.json, made
//       by tools/demo_data.py from test/sim/gen_model.py).
// Why:  the demo page runs the real view on this model instead of audio; it must give the numbers the device would.
// Run:  jsc test/demo_model_test.js -- <project root>   (tools/run_tests.py does this). Prints "DEMO MODEL TEST OK".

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
var math = loadModule(ROOT + "js/model/stereo_math.js");
var autogain = loadModule(ROOT + "js/model/autogain.js");
var reader = loadModule(ROOT + "js/model/grain_reader.js");
var demo = loadModule(ROOT + "site/demo_model.js");
var cases = JSON.parse(read(ROOT + "test/demo_model_cases.json"));

// make(sr): a fresh model bound to the device's own modules
function make(sr) {
    return demo.create({ pan: panModel.pan, math: math, autogain: autogain.create(panModel.pan) }, { sr: sr });
}

// settle(m, g, n): feed the same grain n times (long enough for the smoothing, slow stats and the gain slew); last output
function settle(m, g, n) {
    var out = null;
    for (var i = 0; i < n; i++) out = m.step(g);
    return out;
}

// a generic input grain: broadband PL, PR, X, then low / mid / high band PL, PR, X
var G = [0.20, 0.10, 0.06, 0.04, 0.03, 0.01, 0.12, 0.05, 0.04, 0.04, 0.02, 0.01];
var inPos = math.positionFromPowers(G[0], G[1]);
var inCorr = math.correlation(G[0], G[1], G[2]);
var inLow = 0.5 * (G[3] + G[4]), inMid = 0.5 * (G[6] + G[7]), inHigh = 0.5 * (G[9] + G[10]);

check(typeof demo.create === "function", "create() exported");

// --- identity: p 0, w 1, Auto Gain on -> output grain = input grain, 0 dB
(function () {
    var m = make(44100);
    m.setTarget(0, 100); m.setAutoGain(1);
    var o = settle(m, G, 300);
    check(near(o.pos, inPos, 1e-9) && near(o.corr, inCorr, 1e-9), "identity: position / correlation unchanged");
    check(near(o.eLow, inLow, 1e-9) && near(o.eMid, inMid, 1e-9) && near(o.eHigh, inHigh, 1e-9), "identity: band energies unchanged");
    check(o.gainDb === 0, "identity: 0 dB (" + o.gainDb + ")");
})();

// --- w = -1 swaps L and R: position mirrored, correlation and energies kept
(function () {
    var m = make(44100);
    m.setTarget(0, -100); m.setAutoGain(1);
    var o = settle(m, G, 300);
    check(near(o.pos, -inPos, 1e-9) && near(o.corr, inCorr, 1e-9), "swap: position mirrored, correlation kept (" + o.pos + ")");
    check(near(o.eMid, inMid, 1e-9) && near(o.gainDb, 0, 1e-9), "swap: energy kept, 0 dB");
})();

// --- w = 0 collapses to mono: correlation +1, position at p; Auto Gain compensates the level
(function () {
    var m = make(44100);
    m.setTarget(0, 0); m.setAutoGain(0);
    var o = settle(m, G, 300);
    check(near(o.corr, 1, 1e-9) && near(o.pos, 0, 1e-9), "mono: corr +1, centred (" + o.corr + ", " + o.pos + ")");
    var m2 = make(44100);
    m2.setTarget(0, 0); m2.setAutoGain(1);
    var o2 = settle(m2, G, 600);
    var pout = 0.5 * (G[0] + G[1] + 2 * G[2]);   // both channels = (L + R) / sqrt 2: power 0.5 (PL + PR + 2 X) each
    check(near(o2.gainDb, 10 * Math.log((G[0] + G[1]) / (2 * pout)) / Math.LN10, 1e-6), "mono: Auto Gain dB (" + o2.gainDb + ")");
    check(near(o2.eMid, o.eMid * Math.pow(10, o2.gainDb / 10), 1e-9), "mono: Auto Gain scales the band energy by the gain squared");
})();

// --- anti-phase input (R = -L): correlation stays -1 at full width, the mono collapse cancels
(function () {
    var A = [0.1, 0.1, -0.1, 0.03, 0.03, -0.03, 0.05, 0.05, -0.05, 0.02, 0.02, -0.02];
    var m = make(44100);
    m.setTarget(0, 100); m.setAutoGain(1);
    var o = settle(m, A, 300);
    check(near(o.corr, -1, 1e-9) && near(o.pos, 0, 1e-9), "anti-phase: corr -1 at w 1 (" + o.corr + ")");
    var m0 = make(44100);
    m0.setTarget(0, 0); m0.setAutoGain(0);
    var o0 = settle(m0, A, 300);
    check(o0.eMid < 1e-12 && o0.eLow < 1e-12, "anti-phase: w 0 cancels (" + o0.eMid + ")");
    check(near(o0.corr, 1, 1e-12), "anti-phase: silence reads corr 1");
})();

// --- smoothing: one grain moves the pan by 1 - exp(-256 / (0.02 sr)) of the way (same one-pole as the gen~)
(function () {
    var m = make(44100);
    m.setTarget(50, 100); m.setAutoGain(0);
    m.step(G);
    var c = 1 - Math.exp(-256 / (0.02 * 44100));
    check(near(m.state().p, c, 1e-12) && near(m.state().w, 1, 1e-12), "smoothing: p after one grain " + m.state().p);
    m.setTarget(0, 100); m.snap();
    check(m.state().p === 0 && m.state().w === 1, "snap() jumps to the target");
})();

// --- silence: nothing breaks, position 0, correlation 1, 0 dB
(function () {
    var m = make(44100);
    m.setTarget(-30, 40); m.setAutoGain(1);
    var o = settle(m, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 50);
    check(o.pos === 0 && o.corr === 1 && o.gainDb === 0 && isFinite(o.eLow), "silence");
})();

// --- buffers: ring + meta layouts as the view reads them
(function () {
    var m = make(44100);
    m.setTarget(10, 80); m.setAutoGain(1);
    var o = settle(m, G, 300);
    var ring = new Float64Array(5120), meta = new Float64Array(16);
    demo.writeGrain(ring, 7, m.input(G), o);
    demo.writeMeta(meta, 8, 44100, o);
    var out = reader.decode(ring, 8, 1, 1)[0], inn = reader.decode(ring, 8, 0, 1)[0];
    check(near(out.pos, o.pos, 0) && near(out.corr, o.corr, 0) && near(out.eHigh, o.eHigh, 0), "ring: output path decodes");
    check(near(inn.pos, inPos, 1e-12) && near(inn.eLow, inLow, 1e-12), "ring: input path decodes");
    check(meta[2] === 8 && meta[3] === 512 && meta[4] === 44100 && meta[11] === 256, "meta: write index, ring size, sr, window");
    check(near(meta[12], o.gainDb, 0) && near(meta[7], o.inCorr, 0), "meta: applied dB (frame 12), input correlation (frame 7)");
    check(meta[5] > 0 && meta[6] > 0, "meta: input powers (frames 5, 6)");
})();

// --- agreement with the gen~ model (test/demo_model_cases.json)
cases.cases.forEach(function (c) {
    var m = make(cases.sr);
    m.setTarget(c.position, c.width); m.setAutoGain(c.autoGain);
    var o = settle(m, c.input, 600), e = c.expect;
    check(near(o.pos, e.pos, 2e-4), c.name + ": pos " + o.pos + " vs " + e.pos);
    check(near(o.corr, e.corr, 2e-4), c.name + ": corr " + o.corr + " vs " + e.corr);
    ["eLow", "eMid", "eHigh"].forEach(function (k) {
        check(near(o[k], e[k], 5e-3 * e[k] + 1e-7), c.name + ": " + k + " " + o[k] + " vs " + e[k]);
    });
    check(near(o.gainDb, e.gainDb, 0.03), c.name + ": gain " + o.gainDb + " vs " + e.gainDb + " dB");
});

if (fails.length) {
    print("DEMO MODEL TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("demo model test failed");
}
print("DEMO MODEL TEST OK (" + nChecks + " checks)");
