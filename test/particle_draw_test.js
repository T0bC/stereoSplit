// particle_draw_test.js - jsc unit test for js/field/particle_draw.js (particle pool -> small round dots on the arc)
// What: one dot (move_to + full arc, area equal to the size-edge square) per living particle at its field position, colours snapped to 16 steps, same-colour particles share a
//       fill, alpha holds then fades, centres snapped to pixels, nothing drawn for an empty pool.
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
check(count(c, "arc") === 2, "one dot per particle: " + count(c, "arc"));
check(count(c, "rectangle") === 0, "no squares: " + count(c, "rectangle"));
check(count(c, "move_to") === 2, "each dot starts its own sub-path (no connecting lines): " + count(c, "move_to"));
check(count(c, "fill") === 1, "same colour and alpha share one fill: " + count(c, "fill"));
var q = L.fieldPoint(0.5, 0.5);
var arcQ = c.filter(function (l) { return l.indexOf("arc ") === 0 && Math.abs(Number(l.split(" ")[1]) - q.x) <= 0.5 + 1e-3 && Math.abs(Number(l.split(" ")[2]) - q.y) <= 0.5 + 1e-3; })[0];
check(!!arcQ, "dot centred on the field point (within the half-pixel snap)");
if (arcQ) {
    var f = arcQ.split(" ").map(Number);
    check(Math.abs(f[4]) < 1e-9 && Math.abs(f[5] - 2 * Math.PI) < 1e-4, "full circle 0..2pi: " + arcQ);
    var mi = c.indexOf(arcQ) - 1, mv = c[mi].split(" ").map(Number);
    check(c[mi].indexOf("move_to ") === 0 && Math.abs(mv[1] - (f[1] + f[3])) < 1e-3 && Math.abs(mv[2] - f[2]) < 1e-3, "move_to the arc start point right before the arc: " + c[mi]);
    var sizes = []; p.forEachAlive(function (v) { sizes.push(v.size * L.rm / 135); });
    var rWant = 0.8 * sizes[0] / Math.sqrt(Math.PI);  // 0.8 = DOT_SCALE
    check(Math.abs(f[3] - rWant) < 1e-3, "radius = 0.8 x the radius of a circle with the area of the size-edge square: " + f[3] + " vs " + rWant);
}
check(c.some(function (l) { return l.indexOf("set_source_rgba 1 0 0 ") === 0; }), "low band only = red");

// pixel snap: every dot centre sits on the pixel grid (integer for an even diameter, pixel centre for an odd one)
p = pool();
[[0.13, 0.37], [-0.61, -0.22], [0.9, 0.05], [-0.3, 0.7]].forEach(function (q2) { p.spawn({ pos: q2[0], corr: q2[1], eLow: 0.1, eMid: 0.02, eHigh: 0.01 }); });
var arcs = draw(p).filter(function (l) { return l.indexOf("arc ") === 0; }).map(function (l) { return l.split(" ").map(Number); });
check(arcs.length === 4, "four dots drawn");
check(arcs.every(function (f) {
    var odd = Math.round(2 * f[3]) % 2 === 1, off = odd ? 0.5 : 0;
    return Math.abs(f[1] - off - Math.round(f[1] - off)) < 1e-9 && Math.abs(f[2] - off - Math.round(f[2] - off)) < 1e-9;
}), "centres snapped to the pixel grid: " + JSON.stringify(arcs));
// two particles within one pixel of each other land on the same snapped point
p = pool();
p.spawn({ pos: 0.2, corr: 0.2, eLow: 0.1, eMid: 0, eHigh: 0 });
p.spawn({ pos: 0.2005, corr: 0.2005, eLow: 0.1, eMid: 0, eHigh: 0 });
var sa = draw(p).filter(function (l) { return l.indexOf("arc ") === 0; });
check(sa.length === 2 && sa[0] === sa[1], "sub-pixel offsets snap to the same dot: " + sa.join(" | "));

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
p.step(650);   // age 0.81: inside the fade-out
var a1 = alphaOf(draw(p));
check(a1 < a0 && a1 > 0, "alpha decreases with age: " + a0 + " -> " + a1);

if (fails.length) {
    print("PARTICLE DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("particle draw test failed");
}
print("PARTICLE DRAW TEST OK (" + nChecks + " checks)");
