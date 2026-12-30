// feed_test.js - jsc unit test for js/field/feed.js (buffers -> particle pool + mono flag)
// What: first read spawns nothing, later reads spawn only the grains written since (wrap-around too), path selection,
//       mono detection from the input correlation (held on silence), missing buffers.
// Why:  the grains carry no sequence number, so the number of new grains comes from the write index; a miscount would
//       double-draw or drop particles.
// Run:  jsc test/feed_test.js -- <project root>   (tools/run_tests.py does this). Prints "FEED TEST OK".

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
var reader = loadModule(ROOT + "js/model/grain_reader.js");
var particles = loadModule(ROOT + "js/field/particles.js");
var monoMod = loadModule(ROOT + "js/model/mono_detect.js");
var feedMod = loadModule(ROOT + "js/field/feed.js");

var RING = 512;
// fakeBuf(arr): Buffer-like object over a plain array (peek(ch, start, n))
function fakeBuf(arr) { return { peek: function (ch, s, n) { return arr.slice(s, s + n); } }; }
// setup(): fresh meta + grain arrays, pool, mono detector and feed
function setup() {
    var o = { meta: new Array(16).fill(0), grains: new Array(5120).fill(0) };
    o.meta[3] = RING;
    o.pool = particles.createPool({ capacity: 600 });
    o.mono = monoMod.createMonoDetect();
    o.feed = feedMod.create({ reader: reader, pool: o.pool, mono: o.mono });
    o.bm = fakeBuf(o.meta); o.bg = fakeBuf(o.grains);
    return o;
}
// put(o, slot, path, pos): write a loud grain into a slot
function put(o, slot, path, pos) {
    var b = slot * 10 + path * 5;
    o.grains[b] = pos; o.grains[b + 1] = 0; o.grains[b + 2] = 0.1; o.grains[b + 3] = 0.1; o.grains[b + 4] = 0.1;
}

var o = setup();
for (var s = 0; s < 8; s++) { put(o, s, 0, 0.1); put(o, s, 1, -0.2); }
o.meta[2] = 8;
o.feed.update(o.bm, o.bg, 1, 33);
check(o.pool.aliveCount() === 0, "first read spawns nothing (history is not replayed)");
o.meta[2] = 11; // 3 new grains: slots 8..10
for (s = 8; s < 11; s++) { put(o, s, 0, 0.5); put(o, s, 1, -0.5); }
o.feed.update(o.bm, o.bg, 1, 33);
check(o.pool.aliveCount() === 3, "3 new grains: " + o.pool.aliveCount());
var seen = [];
o.pool.forEachAlive(function (v) { seen.push(v.pos); });
check(seen.every(function (p) { return p === -0.5; }), "path 1 = output grains: " + seen.join(","));
o.feed.update(o.bm, o.bg, 1, 33);
check(o.pool.aliveCount() === 3, "no new write index: nothing spawned");

// wrap-around: index 510 -> 2 = 4 new grains
o = setup(); o.meta[2] = 510;
o.feed.update(o.bm, o.bg, 0, 33);
for (s = 0; s < 3; s++) put(o, s, 0, 0.25);
put(o, 510, 0, 0.25); put(o, 511, 0, 0.25);
o.meta[2] = 2;
o.feed.update(o.bm, o.bg, 0, 33);
check(o.pool.aliveCount() === 4, "wrap: 4 grains, got " + o.pool.aliveCount());

// pool ages with the frame time
o.feed.update(o.bm, o.bg, 0, 900);
check(o.pool.aliveCount() === 0, "particles retire after their lifetime");

// mono: input correlation (meta 7) above 0.98 for 300 ms while the input has power
o = setup(); o.meta[5] = 0.1; o.meta[6] = 0.1; o.meta[7] = 0.99;
for (var i = 0; i < 8; i++) o.feed.update(o.bm, o.bg, 1, 33);
check(o.mono.isMono() === false, "not mono before 300 ms");
for (i = 0; i < 3; i++) o.feed.update(o.bm, o.bg, 1, 33);
check(o.mono.isMono() === true, "mono after 300 ms");
// silence (no power) keeps the state instead of counting as correlation 1 / 0
o.meta[5] = 0; o.meta[6] = 0; o.meta[7] = 0;
for (i = 0; i < 10; i++) o.feed.update(o.bm, o.bg, 1, 33);
check(o.mono.isMono() === true, "silence holds the mono state");
o.meta[5] = 0.1; o.meta[6] = 0.1;
for (i = 0; i < 4; i++) o.feed.update(o.bm, o.bg, 1, 33);
check(o.mono.isMono() === false, "wide input leaves mono after 100 ms");

// missing buffers: no throw
var threw = null;
try { o.feed.update(null, null, 1, 33); o.feed.update(o.bm, null, 1, 33); } catch (e) { threw = String(e); }
check(threw === null, "missing buffers do not throw: " + threw);

// applied auto-gain dB (meta 12): 0 before any frame, follows the buffer, bad value reads 0
o = setup();
check(typeof o.feed.gainDb === "function" && o.feed.gainDb() === 0, "gainDb() is 0 before the first frame");
o.meta[12] = -1.8; o.feed.update(o.bm, o.bg, 1, 33);
check(o.feed.gainDb() === -1.8, "gainDb() reads meta frame 12: " + o.feed.gainDb());
o.meta[12] = 2.5; o.feed.update(o.bm, null, 1, 33);
check(o.feed.gainDb() === 2.5, "gainDb() updates every frame (also without grain buffer)");
o.meta[12] = NaN; o.feed.update(o.bm, o.bg, 1, 33);
check(o.feed.gainDb() === 0, "NaN reads 0");
o.feed.update(null, null, 1, 33);
check(o.feed.gainDb() === 0, "missing meta buffer keeps the last value");

// update() return value = "the picture may have changed": living particles now or at the previous frame, gain or mono change
o = setup();
check(o.feed.update(null, null, 1, 33) === false, "no meta buffer: nothing to repaint");
check(o.feed.update(o.bm, o.bg, 1, 33) === false, "idle first frame (silent, no particles): no repaint");
check(o.feed.update(o.bm, o.bg, 1, 33) === false, "idle frames stay false");
o.meta[2] = 2; put(o, 0, 1, 0.3); put(o, 1, 1, 0.3);
check(o.feed.update(o.bm, o.bg, 1, 33) === true, "new particles: repaint");
check(o.feed.update(o.bm, o.bg, 1, 33) === true, "living particles: repaint");
check(o.feed.update(o.bm, o.bg, 1, 1000) === true, "the frame in which the last particle retires: one more repaint (clears it)");
check(o.pool.aliveCount() === 0 && o.feed.update(o.bm, o.bg, 1, 33) === false, "then idle again");
o.meta[12] = -1.5;
check(o.feed.update(o.bm, o.bg, 1, 33) === true, "applied gain changed: repaint");
check(o.feed.update(o.bm, o.bg, 1, 33) === false, "same gain: no repaint");
o.meta[5] = 0.1; o.meta[6] = 0.1; o.meta[7] = 0.99;
var res = [];
for (i = 0; i < 12; i++) res.push(o.feed.update(o.bm, o.bg, 1, 33));
check(o.mono.isMono() === true && res.filter(Boolean).length === 1, "mono flips once: exactly one repaint: " + res.join(","));

// resume(): the write index is forgotten, grains written meanwhile are not replayed
o = setup();
check(typeof o.feed.resume === "function", "resume() exists");
if (o.feed.resume) {
    o.feed.resume();                                     // before any frame: harmless
    o.meta[2] = 8; o.feed.update(o.bm, o.bg, 1, 33);
    for (s = 8; s < 200; s++) put(o, s, 1, 0.3);
    o.meta[2] = 200;
    o.feed.resume();
    o.feed.update(o.bm, o.bg, 1, 33);
    check(o.pool.aliveCount() === 0, "resume: no replay of the grains written meanwhile: " + o.pool.aliveCount());
    for (s = 200; s < 205; s++) put(o, s, 1, 0.3);
    o.meta[2] = 205;
    o.feed.update(o.bm, o.bg, 1, 33);
    check(o.pool.aliveCount() === 5, "resume: following grains counted from the remembered index: " + o.pool.aliveCount());
}

// seededRng: repeatable numbers in [0, 1)
var r1 = feedMod.seededRng(7), r2 = feedMod.seededRng(7), a1 = r1(), a2 = r2(), b1 = r1();
check(a1 === a2 && a1 !== b1 && a1 >= 0 && a1 < 1 && b1 >= 0 && b1 < 1, "seededRng is repeatable and in [0, 1)");

if (fails.length) {
    print("FEED TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("feed test failed");
}
print("FEED TEST OK (" + nChecks + " checks)");
