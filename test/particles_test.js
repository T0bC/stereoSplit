// particles_test.js - jsc unit test for js/field/particles.js
// What: pool cap and recycling of the oldest, spawn mapping (pos / corr / colour / level), fade, ageing and death,
//       seeded jitter, no spawn for silence or bad input, ingest() dedupe by sequence number.
// Why:  the view draws whatever forEachAlive() yields; these rules decide what the player sees.
// Run:  jsc test/particles_test.js -- <project root>   (tools/run_tests.py does this). Prints "PARTICLES TEST OK".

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
// seeded(seed): deterministic RNG (mulberry32) returning numbers in [0, 1)
function seeded(seed) {
    var a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        var t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
// grain(pos, corr, lo, mid, hi, seq): a grain object
function grain(pos, corr, lo, mid, hi, seq) { return { pos: pos, corr: corr, eLow: lo, eMid: mid, eHigh: hi, seq: seq }; }
// list(pool): copy of all alive particles
function list(pool) { var a = []; pool.forEachAlive(function (p) { a.push(JSON.parse(JSON.stringify(p))); }); return a; }

var bandMix = loadModule(ROOT + "js/color/band_mix.js");
var P = loadModule(ROOT + "js/field/particles.js");
// mk(opts): pool with the real Band Mix colour injected (the view does the same; modules do not require each other)
function mk(opts) { opts.bandMix = bandMix.bandMix; return P.createPool(opts); }
check(typeof P.createPool === "function", "createPool exported");

// --- without an injected colour function the particle is white (no crash)
(function () {
    var pool = P.createPool({ capacity: 2 });
    pool.spawn(grain(0, 0, 0.1, 0, 0, 1));
    var p = list(pool)[0];
    check(p.r === 1 && p.g === 1 && p.b === 1, "no bandMix injected: white");
})();

// --- spawn mapping
(function () {
    var pool = mk({ capacity: 8, lifeMs: 1000 });
    check(pool.spawn(grain(0.5, -0.25, 0.01, 0, 0, 1)) === true, "spawn returns true");
    var a = list(pool);
    check(a.length === 1, "one alive after spawn");
    check(near(a[0].pos, 0.5, 1e-6) && near(a[0].corr, -0.25, 1e-6), "pos / corr kept in the parameter domain");
    check(near(a[0].r, bandMix.PRIMARY_LOW[0], 1e-6) && near(a[0].g, bandMix.PRIMARY_LOW[1], 1e-6) && near(a[0].b, bandMix.PRIMARY_LOW[2], 1e-6), "pure low grain = low primary (band_mix passthrough)");
    check(a[0].age === 0, "age starts at 0");
    pool.spawn(grain(3, -9, 0, 0, 0.01, 2));
    var b = list(pool);
    check(b[1].pos === 1 && b[1].corr === -1, "pos / corr clamped to -1..1");
    check(near(b[1].b, 1, 1e-6), "pure high grain is blue");
})();

// --- level: loud -> bigger, brighter; quiet -> faint but visible; floor
(function () {
    var pool = mk({ capacity: 8, lifeMs: 1000 });
    pool.spawn(grain(0, 0, 1, 0, 0, 1));          // 0 dB
    pool.spawn(grain(0, 0, 1e-6, 0, 0, 2));       // -60 dB, below the floor
    pool.spawn(grain(0, 0, 1e-3, 0, 0, 3));       // -30 dB
    var a = list(pool);
    check(a[0].size > a[2].size && a[2].size > a[1].size, "size grows with loudness");
    check(a[0].alpha > a[2].alpha && a[2].alpha > a[1].alpha, "alpha grows with loudness");
    check(a[1].alpha > 0.3 && a[1].alpha < 0.5, "quiet grain stays visible but faint (alpha " + a[1].alpha + ")");
    check(near(a[0].alpha, 1, 1e-6), "full-scale grain alpha 1 at age 0");
    check(near(a[0].size, 3.3, 1e-6) && near(a[1].size, 1.8, 1e-6), "size 1.8 .. 3.3");
    check(P.levelOf(1) === 1 && P.levelOf(1e-12) === 0 && P.levelOf(0.01) > 0.5 && P.levelOf(0.01) < 1, "levelOf maps loudness to 0..1");
    // dB map: a -18 dBFS sine (mean square 0.008 = -21 dB) is clearly visible, -30 dB still above half, the floor is -54 dB
    check(P.levelOf(0.008) > 0.7, "-18 dBFS material is clearly visible: " + P.levelOf(0.008));
    check(P.levelOf(1e-3) > 0.5 && P.levelOf(3e-6) < 0.05 && near(P.levelOf(1e-5), 1 / 42 * 4, 1e-6), "dB map: -30 dB > 0.5, floor -54 dB");
})();

// --- highWeight: high-band energy counts extra for the level (size / opacity), never for colour or silence
(function () {
    var flat = mk({ capacity: 4, lifeMs: 1000 }), tilt = mk({ capacity: 4, lifeMs: 1000, highWeight: 16 });
    flat.spawn(grain(0, 0, 0, 0, 1e-3, 1));
    tilt.spawn(grain(0, 0, 0, 0, 1e-3, 1));
    var a = list(flat)[0], b = list(tilt)[0];
    check(near(a.level, P.levelOf(1e-3), 1e-9) && near(b.level, P.levelOf(16e-3), 1e-9), "high band +12 dB for the level: " + a.level + " -> " + b.level);
    check(near(a.r, b.r, 1e-12) && near(a.g, b.g, 1e-12) && near(a.b, b.b, 1e-12), "highWeight leaves the colour alone");
    var low = mk({ capacity: 4, lifeMs: 1000, highWeight: 16 });
    low.spawn(grain(0, 0, 1e-3, 0, 0, 1));
    check(near(list(low)[0].level, P.levelOf(1e-3), 1e-9), "highWeight leaves low-band grains alone");
    check(tilt.spawn(grain(0, 0, 0, 0, 0, 2)) === false, "silence still spawns nothing");
})();

// --- no spawn for silence or bad input
(function () {
    var pool = mk({ capacity: 8 });
    check(pool.spawn(grain(0, 0, 0, 0, 0, 1)) === false, "exact silence: no spawn");
    check(pool.spawn(grain(0, 0, NaN, 0, 0, 2)) === false, "NaN energy: no spawn");
    check(pool.spawn(grain(NaN, 0, 1, 0, 0, 3)) === false, "NaN pos: no spawn");
    check(pool.spawn(null) === false && pool.spawn({}) === false, "malformed grain: no spawn");
    check(pool.aliveCount() === 0, "nothing alive");
})();

// --- pool cap and recycling of the oldest
(function () {
    var pool = mk({ capacity: 4, lifeMs: 1000 });
    for (var i = 0; i < 6; i++) pool.spawn(grain(i / 10, 0, 0.1, 0, 0, i + 1));
    var a = list(pool);
    check(pool.aliveCount() === 4 && a.length === 4, "alive count capped at capacity");
    var ps = a.map(function (p) { return Math.round(p.pos * 10); }).sort();
    check(ps.join(",") === "2,3,4,5", "oldest two recycled, newest four kept: " + ps);
    check(pool.capacity === 4, "capacity exposed");
})();

// --- step: ageing, fade monotonic, death, recycled slot restarts
(function () {
    var pool = mk({ capacity: 4, lifeMs: 100 });
    pool.spawn(grain(0, 0, 0.1, 0, 0, 1));
    var last = Infinity, mono = true, lastAge = -1, ageUp = true;
    for (var i = 0; i < 9; i++) {
        pool.step(10);
        var a = list(pool);
        if (a.length !== 1) { mono = false; break; }
        if (!(a[0].alpha <= last)) mono = false;
        if (!(a[0].age > lastAge)) ageUp = false;
        last = a[0].alpha; lastAge = a[0].age;
    }
    check(mono, "alpha never increases while alive");
    check(ageUp && near(lastAge, 0.9, 1e-6), "age rises 0..1 (" + lastAge + ")");
    pool.step(10);
    check(pool.aliveCount() === 0 && list(pool).length === 0, "particle dies at its lifetime");
    pool.step(1000);
    check(pool.aliveCount() === 0, "stepping an empty pool is harmless");
    pool.spawn(grain(0.2, 0, 0.1, 0, 0, 2));
    check(list(pool)[0].age === 0, "a reused slot restarts at age 0");
    pool.step(0); pool.step(-5);
    check(list(pool)[0].age === 0, "dt <= 0 does not age");
})();

// --- fade shape: holds near full opacity, then fades to 0 over the last ~38 % of the life
(function () {
    var lv = 1;
    check(near(P.alphaAt(lv, 0), 1, 1e-9) && near(P.alphaAt(lv, 0.5), 1, 1e-9) && near(P.alphaAt(lv, 0.62), 1, 1e-9), "full opacity for the first 62 % of the life");
    check(P.alphaAt(lv, 0.81) > 0.3 && P.alphaAt(lv, 0.81) < 0.7, "about half way through the fade at 81 %: " + P.alphaAt(lv, 0.81));
    check(near(P.alphaAt(lv, 1), 0, 1e-9), "gone at the end of the life");
    var mono = true, last = 2;
    for (var a = 0; a <= 1.0001; a += 0.01) { var v = P.alphaAt(lv, a); if (v > last + 1e-12) mono = false; last = v; }
    check(mono, "fade never increases with age");
    check(near(P.alphaAt(0, 0.3), 0.4, 1e-9), "a quiet grain holds its faint base opacity (0.4)");
})();

// --- jitter: deterministic with a seeded RNG, zero by default, bounded
(function () {
    function run(seed) {
        var pool = mk({ capacity: 16, jitter: 0.02, rng: seeded(seed) });
        for (var i = 0; i < 8; i++) pool.spawn(grain(0, 0, 0.1, 0, 0, i + 1));
        return list(pool).map(function (p) { return [p.jx, p.jy]; });
    }
    var a = run(7), b = run(7), c = run(8);
    check(JSON.stringify(a) === JSON.stringify(b), "same seed gives the same jitter");
    check(JSON.stringify(a) !== JSON.stringify(c), "other seed gives other jitter");
    check(a.every(function (j) { return Math.abs(j[0]) <= 0.02 && Math.abs(j[1]) <= 0.02; }), "jitter within +-jitter");
    check(a.some(function (j) { return j[0] !== 0; }), "jitter is not all zero");
    var pool = mk({ capacity: 4 });
    pool.spawn(grain(0, 0, 0.1, 0, 0, 1));
    var p = list(pool)[0];
    check(p.jx === 0 && p.jy === 0, "default RNG: no jitter");
})();

// --- burst: perGrain particles per grain, same place and colour, independent jitter (default 1 = one per grain)
(function () {
    var pool = mk({ capacity: 64, perGrain: 5, jitter: 0.02, rng: seeded(3), lifeMs: 1000 });
    check(pool.spawn(grain(0.4, 0.6, 0.1, 0, 0, 1)) === true, "burst spawn returns true");
    var a = list(pool);
    check(a.length === 5, "perGrain 5: five particles, got " + a.length);
    check(a.every(function (p) { return near(p.pos, 0.4, 1e-6) && near(p.corr, 0.6, 1e-6) && near(p.r, 1, 1e-6); }), "burst keeps position and colour");
    var jxs = {}; a.forEach(function (p) { jxs[p.jx] = 1; });
    check(Object.keys(jxs).length === 5, "each burst particle has its own jitter");
    check(pool.spawn(grain(0, 0, 0, 0, 0, 2)) === false && pool.aliveCount() === 5, "silent grain: no burst");
    var one = mk({ capacity: 8 });
    one.spawn(grain(0, 0, 0.1, 0, 0, 1));
    check(one.aliveCount() === 1, "default perGrain is 1");
})();

// --- ingest: only grains newer than lastSeq, oldest first, returns the new lastSeq
(function () {
    var pool = mk({ capacity: 32, lifeMs: 1000 });
    var g = [grain(0.3, 0, 0.1, 0, 0, 12), grain(0.2, 0, 0.1, 0, 0, 11), grain(0.1, 0, 0.1, 0, 0, 10)];
    var last = pool.ingest(g, 10);
    check(last === 12, "ingest returns the newest seq");
    var a = list(pool);
    check(a.length === 2 && near(a[0].pos, 0.2, 1e-6) && near(a[1].pos, 0.3, 1e-6), "only seq 11, 12 spawned, oldest first");
    check(pool.ingest(g, last) === 12 && pool.aliveCount() === 2, "same grains again: nothing spawned");
    check(pool.ingest([], 12) === 12 && pool.ingest(null, 12) === 12, "empty / null list keeps lastSeq");
    check(pool.ingest(g, -1) === 12 && pool.aliveCount() === 5, "lastSeq -1 spawns all three");
    // counter restart (newest seq below lastSeq): spawn all, follow the new counter
    var pool2 = mk({ capacity: 32 });
    check(pool2.ingest([grain(0, 0, 0.1, 0, 0, 2), grain(0, 0, 0.1, 0, 0, 1)], 500) === 2 && pool2.aliveCount() === 2, "counter restart: all spawned, lastSeq follows");
    // silent grains advance the sequence but do not spawn
    var pool3 = mk({ capacity: 8 });
    check(pool3.ingest([grain(0, 0, 0, 0, 0, 5), grain(0, 0, 0.1, 0, 0, 4)], 3) === 5 && pool3.aliveCount() === 1, "silent grain skipped, seq still advances");
    // no seq field: every grain is new, lastSeq unchanged
    var pool4 = mk({ capacity: 8 });
    var r = pool4.ingest([{ pos: 0, corr: 0, eLow: 0.1, eMid: 0, eHigh: 0 }, { pos: 0.1, corr: 0, eLow: 0.1, eMid: 0, eHigh: 0 }], 7);
    check(r === 7 && pool4.aliveCount() === 2, "no seq field: all spawned, lastSeq unchanged");
})();

// --- allocation-free drawing view: forEachAlive passes one reused object
(function () {
    var pool = mk({ capacity: 4 });
    pool.spawn(grain(0, 0, 0.1, 0, 0, 1)); pool.spawn(grain(0.5, 0, 0.1, 0, 0, 2));
    var seen = [];
    pool.forEachAlive(function (p) { if (seen.indexOf(p) < 0) seen.push(p); });
    check(seen.length === 1, "forEachAlive reuses one view object");
    pool.clear();
    check(pool.aliveCount() === 0, "clear empties the pool");
})();

if (fails.length) {
    print("PARTICLES TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("particles test failed");
}
print("PARTICLES TEST OK (" + nChecks + " checks)");
