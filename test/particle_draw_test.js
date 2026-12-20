// particle_draw_test.js - jsc unit test for js/field/particle_draw.js (particle pool -> small squares on the arc)
// What: one square per living particle at its field position, colours snapped to 16 steps, same-colour particles share a
//       fill, alpha fades, nothing drawn for an empty pool.
// Why:  the particles are the main picture of the device; their position mapping must equal the point / whisker mapping.
// Run:  jsc test/mocks.js test/particle_draw_test.js -- <project root>   (tools/run_tests.py does this). Prints "PARTICLE DRAW TEST OK".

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
var geom = loadModule(ROOT + "js/field/arc_geom.js");
var band = loadModule(ROOT + "js/color/band_mix.js");
var particles = loadModule(ROOT + "js/field/particles.js");
var drawer = loadModule(ROOT + "js/field/particle_draw.js").create(band.quantize);
var L = geom.layout(360, 165);

// pool(): a pool with the Band Mix colour model and no jitter
function pool() { return particles.createPool({ capacity: 16, jitter: 0, bandMix: band.bandMix }); }
// draw(p): commands of one draw call
function draw(p) { var g = makeCtx(360, 165); drawer.draw(g, L, p); return g.cmds; }
function count(c, name) { return c.filter(function (l) { return l.indexOf(name + " ") === 0 || l === name; }).length; }

check(draw(pool()).length === 0, "empty pool draws nothing");

var p = pool();
p.spawn({ pos: 0.5, corr: 0.5, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: -0.5, corr: -0.5, eLow: 0.1, eMid: 0, eHigh: 0 });
var c = draw(p);
check(count(c, "rectangle") === 2, "one square per particle: " + count(c, "rectangle"));
check(count(c, "fill") === 1, "same colour and alpha share one fill: " + count(c, "fill"));
var q = L.fieldPoint(0.5, 0.5);
check(c.some(function (l) { return l.indexOf("rectangle ") === 0 && Math.abs(Number(l.split(" ")[1]) + Number(l.split(" ")[3]) / 2 - q.x) < 1e-3; }), "square centred on the field point");
check(c.some(function (l) { return l.indexOf("set_source_rgba 1 0 0 ") === 0; }), "low band only = red");

// different colours -> different fills; quantised: two near colours share a bucket
p = pool();
p.spawn({ pos: 0, corr: 0, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: 0, corr: 0, eLow: 0, eMid: 0.1, eHigh: 0 });
check(count(draw(p), "fill") === 2, "two colours, two fills");
p = pool();
p.spawn({ pos: 0, corr: 0, eLow: 0.1, eMid: 0.0110, eHigh: 0 });
p.spawn({ pos: 0.1, corr: 0, eLow: 0.1, eMid: 0.0111, eHigh: 0 });
check(count(draw(p), "fill") === 1, "near colours share a quantised fill");

// alpha fades with age
p = pool();
p.spawn({ pos: 0, corr: 0, eLow: 0.1, eMid: 0, eHigh: 0 });
function alphaOf(cm) { var l = cm.filter(function (x) { return x.indexOf("set_source_rgba") === 0; })[0]; return Number(l.split(" ")[4]); }
var a0 = alphaOf(draw(p));
p.step(400);
var a1 = alphaOf(draw(p));
check(a1 < a0 && a1 > 0, "alpha decreases with age: " + a0 + " -> " + a1);

if (fails.length) {
    print("PARTICLE DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("particle draw test failed");
}
print("PARTICLE DRAW TEST OK (" + nChecks + " checks)");
