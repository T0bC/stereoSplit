// band_mix_test.js - jsc unit test for js/color/band_mix.js
// What: pure bands give the (balanced) primaries, mixes are their normalised weighted sum, silence gives the grey fallback, the result is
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

// --- primaries: balanced brightness (pure RGB blue was too dark on the scope background); max channel 1 each
var PL = [1, 0.35, 0.3], PM = [0.29, 1, 0.42], PH = [0.3, 0.55, 1];
// expect(e): normalised sum of the primaries weighted by the band energies e
function expect(e) {
    var c = [0, 1, 2].map(function (k) { return e[0] * PL[k] + e[1] * PM[k] + e[2] * PH[k]; });
    var m = Math.max(c[0], c[1], c[2]);
    return { r: c[0] / m, g: c[1] / m, b: c[2] / m };
}
// same(c, e): c equals expect(e)
function same(c, e) { var x = expect(e); return isRgb(c, x.r, x.g, x.b); }
check(bm.PRIMARY_LOW.join() === PL.join() && bm.PRIMARY_MID.join() === PM.join() && bm.PRIMARY_HIGH.join() === PH.join(), "primaries are the balanced set");

// --- pure bands -> primaries
check(isRgb(bm.bandMix(1, 0, 0), PL[0], PL[1], PL[2]), "pure low = low primary");
check(isRgb(bm.bandMix(0, 1, 0), PM[0], PM[1], PM[2]), "pure mid = mid primary");
check(isRgb(bm.bandMix(0, 0, 1), PH[0], PH[1], PH[2]), "pure high = high primary");
check(isRgb(bm.bandMix(1e-6, 0, 0), PL[0], PL[1], PL[2]), "tiny pure low is still normalised to 1");

// --- mixes
check(same(bm.bandMix(0.3, 0.3, 0.3), [1, 1, 1]), "equal energies = sum of the primaries");
check(same(bm.bandMix(0.5, 0, 0.5), [1, 0, 1]), "low + high = mix of both primaries");
check(same(bm.bandMix(0.5, 0.25, 0.1), [0.5, 0.25, 0.1]), "ratio kept: 0.5 / 0.25 / 0.1");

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
check(ret === out && isRgb(out, PH[0], PH[1], PH[2]), "out reused and returned");
bm.bandMix(1, 0, 0, out);
check(isRgb(out, PL[0], PL[1], PL[2]), "out overwritten on the next call");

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
