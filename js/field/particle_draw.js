/*
 particle_draw.js  --  draws the particle pool as small coloured round dots on the stage arc

 WHAT   create(quantize) -> { draw(g, L, pool) }. One dot per living particle at fieldPoint(pos + jx, corr + jy), the
        centre snapped to the pixel grid (see snap). Radius r = DOT_SCALE * edge / sqrt(pi): edge = particle size scaled
        with the field (reference rim radius 135 px); DOT_SCALE 0.8 keeps the dots a little smaller than the same-area
        circle. Colour channels are snapped to 16 steps and the opacity to 12 steps (quantize = band_mix.quantize,
        passed in because modules do not require each other), and dots of the same colour and opacity share one fill,
        so a frame needs few drawing calls.
 SNAP   An antialiased circle looks crisp when its edge falls on pixel boundaries. A dot of even diameter (2, 4 px)
        is centred on a pixel corner (integer x, y), one of odd diameter (3 px) on a pixel centre (integer + 0.5), so
        its coverage is symmetric and the core pixels are fully lit; an unsnapped centre smears the same dot over a
        blurry 3 x 3 patch. The diameter is not rounded, so the loudness -> size map stays continuous.
 WHY    Hundreds of particles per frame; batching keeps the paint inside its time budget. The colours are the Band Mix
        data colours (hue = frequency), not theme tokens.
 API    module.exports = { create }. g = drawing context, L = arc_geom layout, pool = particles.js pool.
*/

"use strict";

var LEVELS = 16;       // colour steps per channel
var ALPHA_STEPS = 12;  // opacity steps
var ALPHA_MIN = 0.04;  // fainter particles are skipped
var REF_RIM = 135;     // rim radius of the reference field (360 x 169)
var TAU = 2 * Math.PI;
var DOT_SCALE = 0.8;   // dots 20 % smaller than the same-area circle (user look check: smaller reads sharper)
var R_PER_EDGE = DOT_SCALE / Math.sqrt(Math.PI); // dot radius per square edge

// snap(v, odd): v on the pixel grid; odd = the dot's rounded diameter is odd, so the centre goes to a pixel centre.
function snap(v, odd) { return odd ? Math.floor(v) + 0.5 : Math.round(v); }

// create(quantize): a particle drawer using the given channel quantiser quantize(x, levels).
function create(quantize) {
    // draw(g, L, pool): paint every living particle of the pool, batched by colour + opacity.
    function draw(g, L, pool) {
        var buckets = {}, keys = [];
        var k = L.rm / REF_RIM;
        pool.forEachAlive(function (v) {
            var a = Math.round(Math.min(1, v.alpha) * ALPHA_STEPS) / ALPHA_STEPS;
            if (a < ALPHA_MIN) return;
            var r = quantize(v.r, LEVELS), gr = quantize(v.g, LEVELS), b = quantize(v.b, LEVELS);
            var key = r + "," + gr + "," + b + "," + a;
            var bk = buckets[key];
            if (!bk) { bk = buckets[key] = { c: [r, gr, b, a], sq: [] }; keys.push(key); }
            var pt = L.fieldPoint(v.pos + v.jx, v.corr + v.jy);
            var rad = v.size * k * R_PER_EDGE, odd = Math.round(2 * rad) % 2 === 1;
            bk.sq.push(snap(pt.x, odd), snap(pt.y, odd), rad);
        });
        for (var i = 0; i < keys.length; i++) {
            var bucket = buckets[keys[i]], c = bucket.c, sq = bucket.sq;
            g.set_source_rgba(c[0], c[1], c[2], c[3]);
            // move_to the arc start first: otherwise each arc is joined to the previous one by a filled line
            for (var j = 0; j < sq.length; j += 3) {
                g.move_to(sq[j] + sq[j + 2], sq[j + 1]);
                g.arc(sq[j], sq[j + 1], sq[j + 2], 0, TAU);
            }
            g.fill();
        }
    }
    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
