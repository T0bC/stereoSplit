// particle_draw_test.js - jsc unit test for js/field/particle_draw.js (particle pool -> small squares on the arc)
// What: one pixel-aligned square per living particle at its field position (no arcs), edge from the particle size, colours
//       snapped to 16 steps, same-colour particles share a fill, alpha holds then fades, particles on one cell are drawn
//       once, nothing drawn for an empty pool.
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
function pool(n) { return particles.createPool({ capacity: n || 16, jitter: 0, bandMix: band.bandMix }); }
// draw(p): commands of one draw call
function draw(p) { var g = makeCtx(360, 165); drawer.draw(g, L, p); return g.cmds; }
function count(c, name) { return c.filter(function (l) { return l.indexOf(name + " ") === 0 || l === name; }).length; }

check(draw(pool()).length === 0, "empty pool draws nothing");

var p = pool();
p.spawn({ pos: 0.5, corr: 0.5, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: -0.5, corr: -0.5, eLow: 0.1, eMid: 0, eHigh: 0 });
var c = draw(p);
check(count(c, "rectangle") === 2, "one square per particle: " + count(c, "rectangle"));
check(count(c, "arc") === 0 && count(c, "move_to") === 0, "no circles");
check(count(c, "fill") === 1, "same colour and alpha share one fill: " + count(c, "fill"));
var sizes = []; p.forEachAlive(function (v) { sizes.push(v.size * L.rm / 135); });
var edge = Math.max(1, Math.round(sizes[0] * 0.9));
var q = L.fieldPoint(0.5, 0.5);
var rq = c.filter(function (l) { return l.indexOf("rectangle ") === 0; }).map(function (l) { return l.split(" ").map(Number); })
    .filter(function (f) { return Math.abs(f[1] + f[3] / 2 - q.x) <= 0.5 + 1e-3 && Math.abs(f[2] + f[4] / 2 - q.y) <= 0.5 + 1e-3; })[0];
check(!!rq, "square centred on the field point (within the half-pixel round)");
if (rq) check(rq[3] === edge && rq[4] === edge, "edge = round(0.9 x size x rim / 135): " + rq[3] + " vs " + edge);
check(c.some(function (l) { return l.indexOf("set_source_rgba 1 0.333333 0.333333 ") === 0; }), "low band only = low primary, quantised (1 0.35 0.3 -> 1 5/15 5/15)");

// pixel alignment: top-left corners and edges are integers, edge >= 1
p = pool();
[[0.13, 0.37], [-0.61, -0.22], [0.9, 0.05], [-0.3, 0.7]].forEach(function (q2) { p.spawn({ pos: q2[0], corr: q2[1], eLow: 0.1, eMid: 0.02, eHigh: 0.01 }); });
var rects = draw(p).filter(function (l) { return l.indexOf("rectangle ") === 0; }).map(function (l) { return l.split(" ").map(Number); });
check(rects.length === 4, "four squares drawn");
check(rects.every(function (f) { return f.slice(1).every(function (x) { return x === Math.round(x); }) && f[3] >= 1 && f[3] === f[4]; }),
      "integer corners, square, edge >= 1: " + JSON.stringify(rects));
// two particles within one pixel of each other land on the same cell: drawn once
p = pool();
p.spawn({ pos: 0.2, corr: 0.2, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: 0.2005, corr: 0.2005, eLow: 0.1, eMid: 0, eHigh: 0 });
check(count(draw(p), "rectangle") === 1, "sub-pixel neighbours share one cell and are drawn once");

// dedupe: 1000 particles at one position cost one square (any colour), and the next frame draws again
p = pool(1200);
for (var n = 0; n < 1000; n++) p.spawn({ pos: 0.1, corr: 0.3, eLow: 0.1, eMid: n % 2 ? 0.05 : 0, eHigh: 0 });
var cd = draw(p);
check(p.aliveCount() === 1000, "1000 particles alive: " + p.aliveCount());
check(count(cd, "rectangle") <= 3 && count(cd, "rectangle") >= 1, "concentrated cloud: few squares: " + count(cd, "rectangle"));
check(count(cd, "arc") === 0, "no arcs for a concentrated cloud");
check(count(draw(p), "rectangle") === count(cd, "rectangle"), "the next frame draws the same squares again (stamp per frame)");
// spread particles are all drawn (distinct cells)
p = pool(200);
for (n = 0; n < 100; n++) p.spawn({ pos: -0.9 + n * 0.018, corr: 0.4, eLow: 0.1, eMid: 0, eHigh: 0 });
check(count(draw(p), "rectangle") > 60, "spread particles keep their own squares: " + count(draw(p), "rectangle"));
// size change of the canvas re-allocates the grid without errors
var g2 = makeCtx(200, 100); var L2 = geom.layout(200, 100);
var thrown = null; try { drawer.draw(g2, L2, p); drawer.draw(makeCtx(360, 165), L, p); } catch (e) { thrown = String(e); }
check(thrown === null, "canvas size change is handled: " + thrown);

// different colours -> different fills; quantised: two near colours share a bucket
p = pool();
p.spawn({ pos: 0, corr: 0, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: 0.3, corr: 0, eLow: 0, eMid: 0.1, eHigh: 0 });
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
p.step(650);   // age 0.81: inside the fade-out
var a1 = alphaOf(draw(p));
check(a1 < a0 && a1 > 0, "alpha decreases with age: " + a0 + " -> " + a1);

if (fails.length) {
    print("PARTICLE DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("particle draw test failed");
}
print("PARTICLE DRAW TEST OK (" + nChecks + " checks)");
