// band_mix_test.js - jsc unit test for js/color/band_mix.js
// What: pure bands give the primaries, equal energies give white, silence gives the grey fallback, the result is
//       normalised (max channel 1) and level independent, the out argument is reused, quantize() snaps to levels.
// Why:  the particle colour is the Band Mix model; the view relies on these exact properties.
// Run:  jsc test/band_mix_test.js -- <project root>   (tools/run_tests.py does this). Prints "BAND MIX TEST OK".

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
// isRgb(c, r, g, b): c equals the colour (r, g, b) within 1e-9
function isRgb(c, r, g, b) { return near(c.r, r, 1e-9) && near(c.g, g, 1e-9) && near(c.b, b, 1e-9); }

var bm = loadModule(ROOT + "js/color/band_mix.js");
check(typeof bm.bandMix === "function", "bandMix exported");
check(typeof bm.quantize === "function", "quantize exported");
check(bm.PRIMARY_LOW && bm.PRIMARY_MID && bm.PRIMARY_HIGH, "primaries exported");

// --- pure bands -> primaries
check(isRgb(bm.bandMix(1, 0, 0), 1, 0, 0), "pure low = red");
check(isRgb(bm.bandMix(0, 1, 0), 0, 1, 0), "pure mid = green");
check(isRgb(bm.bandMix(0, 0, 1), 0, 0, 1), "pure high = blue");
check(isRgb(bm.bandMix(1e-6, 0, 0), 1, 0, 0), "tiny pure low is still normalised to 1");

// --- mixes
check(isRgb(bm.bandMix(0.3, 0.3, 0.3), 1, 1, 1), "equal energies = white");
check(isRgb(bm.bandMix(0.5, 0, 0.5), 1, 0, 1), "low + high = magenta");
var c = bm.bandMix(0.5, 0.25, 0.1);
check(near(c.r, 1, 1e-12) && near(c.g, 0.5, 1e-12) && near(c.b, 0.2, 1e-12), "ratio kept: 0.5 / 0.25 / 0.1 -> 1 / 0.5 / 0.2");

// --- normalisation and level independence
[[0.2, 0.05, 0.9], [1, 1, 0.01], [1e-8, 3e-8, 2e-8]].forEach(function (e) {
    var a = bm.bandMix(e[0], e[1], e[2]);
    check(near(Math.max(a.r, a.g, a.b), 1, 1e-12), "max channel is 1 for " + e);
    check(a.r >= 0 && a.g >= 0 && a.b >= 0 && a.r <= 1 && a.g <= 1 && a.b <= 1, "channels in 0..1 for " + e);
    var b = bm.bandMix(e[0] * 1000, e[1] * 1000, e[2] * 1000);
    check(isRgb(b, a.r, a.g, a.b), "level independent for " + e);
});

// --- silence fallback (grey, defined, never NaN)
[[0, 0, 0], [1e-12, 0, 0], [NaN, 0, 0], [-1, 0, 0]].forEach(function (e) {
    var s = bm.bandMix(e[0], e[1], e[2]);
    check(near(s.r, 176 / 255, 1e-9) && s.r === s.g && s.g === s.b, "silence -> grey fallback for " + e);
});

// --- out argument is filled and returned (no allocation)
var out = { r: 0, g: 0, b: 0 };
var ret = bm.bandMix(0, 0, 1, out);
check(ret === out && isRgb(out, 0, 0, 1), "out reused and returned");
bm.bandMix(1, 0, 0, out);
check(isRgb(out, 1, 0, 0), "out overwritten on the next call");

// --- quantize
var q = bm.quantize(0.5, 16);
check(near(q, Math.round(0.5 * 15) / 15, 1e-12), "quantize 16 levels: 0.5 -> 8/15");
check(bm.quantize(0, 16) === 0 && bm.quantize(1, 16) === 1, "quantize keeps 0 and 1");
check(bm.quantize(1.4, 16) === 1 && bm.quantize(-0.2, 16) === 0, "quantize clamps");

if (fails.length) {
    print("BAND MIX TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("band mix test failed");
}
print("BAND MIX TEST OK (" + nChecks + " checks)");
