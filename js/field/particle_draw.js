/*
 particle_draw.js  --  draws the particle pool as small coloured squares on the stage arc

 WHAT   create(quantize) -> { draw(g, L, pool) }. One pixel-aligned square per living particle at fieldPoint(pos + jx,
        corr + jy). Edge e = max(1, round(DOT_SCALE_SQ * size * k)) px: size = particle size at the reference rim radius
        (135 px), k = rim radius / 135; DOT_SCALE_SQ 0.9 gives a square about as wide as the earlier round dot (diameter
        0.9 * edge). The top-left corner sits on integer pixels, so the fill needs no antialiasing (fast rectilinear path).
        Colour channels are snapped to 16 steps and the opacity to 12 steps (quantize = band_mix.quantize, passed in
        because modules do not require each other); squares of the same colour and opacity share one fill.
 DEDUPE A stamp grid (one cell per canvas pixel, stamped with the frame number, so it is never cleared) lets only the first
        particle on a top-left cell paint: work is bounded by the number of distinct cells. A concentrated cloud (narrow
        width, mono input: hundreds of particles on a few pixels) is therefore cheap.
 WHY    Hundreds of particles per frame; per-edge antialiasing of overlapping circles made the paint slow enough to stall
        the UI. No allocation per frame: buckets, their coordinate arrays and the stamp grid are reused. The colours are
        the Band Mix data colours (hue = frequency), not theme tokens.
 API    module.exports = { create }. g = drawing context, L = arc_geom layout, pool = particles.js pool.
*/

"use strict";

var LEVELS = 16;         // colour steps per channel
var ALPHA_STEPS = 12;    // opacity steps
var ALPHA_MIN = 0.04;    // fainter particles are skipped
var REF_RIM = 135;       // rim radius of the reference field (360 x 169)
var DOT_SCALE_SQ = 0.9;  // square edge per particle size (px at the reference rim)
var MAX_BUCKETS = 4096;  // the bucket cache is dropped when it grows past this (many distinct colours over time)

// create(quantize): a particle drawer using the given channel quantiser quantize(x, levels).
function create(quantize) {
    var stamp = new Uint32Array(0), gw = 0, gh = 0, frame = 0;   // dedupe grid + frame stamp
    var buckets = new Map(), active = [];                        // code -> { c, n, xy }; buckets used this frame
    var L = null, k = 1;                                         // layout and size factor of the current frame

    // resetGrid(w, h): size the stamp grid for the canvas (fresh zeroed grid on a size change).
    function resetGrid(w, h) {
        if (w !== gw || h !== gh) { stamp = new Uint32Array(w * h); gw = w; gh = h; frame = 0; }
        if (++frame > 4294967294) { stamp.fill(0); frame = 1; }
    }

    // bucketFor(r, g, b, a): the (reused) bucket of a quantised colour + opacity; joins the active list on first use.
    function bucketFor(r, g, b, a, ai) {
        var code = ((r * (LEVELS + 1) + g) * (LEVELS + 1) + b) * (ALPHA_STEPS + 1) + ai;
        var bk = buckets.get(code);
        if (!bk) { bk = { c: [r, g, b, a], n: 0, xy: [] }; buckets.set(code, bk); }
        if (bk.n === 0) active.push(bk);
        return bk;
    }

    // add(v): bucket one particle unless its top-left cell was already taken this frame.
    function add(v) {
        var ai = Math.round(Math.min(1, v.alpha) * ALPHA_STEPS);
        if (ai / ALPHA_STEPS < ALPHA_MIN) return;
        var pt = L.fieldPoint(v.pos + v.jx, v.corr + v.jy);
        var e = Math.max(1, Math.round(v.size * k * DOT_SCALE_SQ));
        var x0 = Math.round(pt.x - e / 2), y0 = Math.round(pt.y - e / 2);
        if (x0 < 0 || y0 < 0 || x0 >= gw || y0 >= gh) return;
        var cell = y0 * gw + x0;
        if (stamp[cell] === frame) return;
        stamp[cell] = frame;
        var bk = bucketFor(quantizeIdx(v.r), quantizeIdx(v.g), quantizeIdx(v.b), ai / ALPHA_STEPS, ai);
        var i = bk.n * 3;
        bk.xy[i] = x0; bk.xy[i + 1] = y0; bk.xy[i + 2] = e;
        bk.n++;
    }

    // quantizeIdx(x): channel step index 0..LEVELS-1 (quantize returns the stepped value i / (LEVELS - 1)).
    function quantizeIdx(x) { return Math.round(quantize(x, LEVELS) * (LEVELS - 1)); }

    // draw(g, L, pool): paint every living particle of the pool, batched by colour + opacity.
    function draw(g, layout, pool) {
        L = layout; k = L.rm / REF_RIM;
        resetGrid(Math.ceil(L.w), Math.ceil(L.h));
        if (buckets.size > MAX_BUCKETS) buckets.clear();
        active.length = 0;
        pool.forEachAlive(add);
        for (var i = 0; i < active.length; i++) {
            var bk = active[i], c = bk.c, xy = bk.xy;
            g.set_source_rgba(c[0] / (LEVELS - 1), c[1] / (LEVELS - 1), c[2] / (LEVELS - 1), c[3]);
            for (var j = 0, n = bk.n * 3; j < n; j += 3) g.rectangle(xy[j], xy[j + 1], xy[j + 2], xy[j + 2]);
            g.fill();
            bk.n = 0;
        }
    }
    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
