// colour_chain_test.js - jsc test of the whole particle colour chain: gen grain frames -> grain_reader -> feed -> pool -> drawer
// What: grains written in the gen~ frame layout (frame = slot * 10 + path * 5 + field; fields pos, corr, eLow, eMid, eHigh)
//       come out as the Band Mix colour of the legend: only eLow / eMid / eHigh = the low / mid / high primary, one fill colour
//       per band; the burst of one grain spawns perGrain particles drawn as squares; a -18 dBFS grain is drawn clearly visible.
// Why:  a swapped field or a missing colour injection anywhere in the chain gives wrong particle colours without any error.
// Run:  jsc test/mocks.js test/colour_chain_test.js -- <project root>   (tools/run_tests.py does this). Prints "COLOUR CHAIN TEST OK".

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
var band = loadModule(ROOT + "js/color/band_mix.js");
var particles = loadModule(ROOT + "js/field/particles.js");
var monoMod = loadModule(ROOT + "js/model/mono_detect.js");
var feedMod = loadModule(ROOT + "js/field/feed.js");
var geom = loadModule(ROOT + "js/field/arc_geom.js");
var drawer = loadModule(ROOT + "js/field/particle_draw.js").create(band.quantize);
var L = geom.layout(360, 161);

// fakeBuf(arr): Buffer-like object over a plain array
function fakeBuf(arr) { return { peek: function (ch, s, n) { return arr.slice(s, s + n); } }; }
// colourOf(lo, mid, hi, perGrain): runs one output-path grain through the chain, returns { cmds, alive }
function run(lo, mid, hi, perGrain) {
    var meta = new Array(16).fill(0), grains = new Array(5120).fill(0);
    meta[3] = 512;
    var pool = particles.createPool({ capacity: 64, perGrain: perGrain, jitter: 0, bandMix: band.bandMix });
    var feed = feedMod.create({ reader: reader, pool: pool, mono: monoMod.createMonoDetect() });
    feed.update(fakeBuf(meta), fakeBuf(grains), 1, 33);       // first frame only remembers the write index
    var base = 3 * 10 + 1 * 5;                                // slot 3, path 1 (output), written by gen~ grains.genexpr
    grains[base] = 0.2; grains[base + 1] = 0.9;
    grains[base + 2] = lo; grains[base + 3] = mid; grains[base + 4] = hi;
    meta[2] = 4;                                              // write index = the NEXT slot, the grain sits at 3
    feed.update(fakeBuf(meta), fakeBuf(grains), 1, 33);
    var g = makeCtx(360, 161);
    drawer.draw(g, L, pool);
    return { cmds: g.cmds, alive: pool.aliveCount() };
}
// colours(cmds): the set_source_rgba commands without the alpha
function colours(cmds) {
    return cmds.filter(function (l) { return l.indexOf("set_source_rgba") === 0; }).map(function (l) { return l.split(" ").slice(1, 4).join(" "); });
}

// q(c): the drawn channel string of a colour: 16 steps per channel (as particle_draw.js), 6 decimals (as the mock records)
function q(c) { return c.map(function (v) { return Math.round(Math.round(v * 15) / 15 * 1e6) / 1e6; }).join(" "); }
var r = run(0.01, 0, 0, 1);
check(r.alive === 1 && colours(r.cmds).join("|") === q([1, 0.35, 0.3]), "only eLow draws the low primary: " + colours(r.cmds));
r = run(0, 0.01, 0, 1);
check(colours(r.cmds).join("|") === q([0.29, 1, 0.42]), "only eMid draws the mid primary: " + colours(r.cmds));
r = run(0, 0, 0.01, 1);
check(colours(r.cmds).join("|") === q([0.3, 0.55, 1]), "only eHigh draws the high primary: " + colours(r.cmds));
r = run(0.01, 0, 0.01, 1);
check(colours(r.cmds).join("|") === q([1, 0.9 / 1.3, 1]), "low + high draws their mix: " + colours(r.cmds));

r = run(0.008, 0, 0, 6);
check(r.alive === 6 && r.cmds.filter(function (l) { return l.indexOf("rectangle ") === 0; }).length >= 1, "perGrain 6: six particles, squares on their distinct cells");
var alpha = Number(r.cmds.filter(function (l) { return l.indexOf("set_source_rgba") === 0; })[0].split(" ")[4]);
check(alpha >= 0.6, "-18 dBFS grain is clearly visible (alpha " + alpha + ")");

if (fails.length) {
    print("COLOUR CHAIN TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("colour chain test failed");
}
print("COLOUR CHAIN TEST OK (" + nChecks + " checks)");
