/*
 particles.js  --  fixed-size particle pool for the stereo field: a small burst of particles per analysis grain, fading with age

 WHAT   createPool(opts) -> pool with
          spawn(grain) -> bool        perGrain jittered particles from a grain; false (nothing spawned) for silence or bad input
          ingest(grains, lastSeq)     spawn only the grains newer than lastSeq -> new lastSeq (see below)
          step(dtMs)                  age all particles, retire the ones past their lifetime
          forEachAlive(fn)            fn(view) per living particle; ONE reused view object, copy what you keep
          aliveCount(), clear(), capacity
        view = { pos, corr, jx, jy, r, g, b, level, alpha, size, age }
          pos, corr  field position in the PARAMETER domain, -1..1 (pos = stereo position, corr = correlation);
                     the drawing layer maps them to pixels, jx / jy are a small offset in the same units
          r, g, b    Band Mix colour (0..1) of the grain      level   loudness 0..1 (see levelOf)
          alpha      opacity now = fade(age) * (0.4 + 0.6 * level): quiet grains stay visible but faint; fade = 1 for the
                     first 62 % of the life, then a smooth fall to 0 over the last 38 %
          size       edge length in px at the reference field size = 1.8 + 1.5 * level
          age        0 (new) .. 1 (gone)
 GRAIN  { pos, corr, eLow, eMid, eHigh, seq? }  e* = mean-square band energies. seq = running grain number from the
        analysis (strictly increasing); it lets ingest() skip grains it has already seen.
 INGEST grains arrive newest first. With seq: spawns the ones with seq > lastSeq, oldest first, returns the newest seq
        seen (silent grains still advance it). A newest seq BELOW lastSeq means the counter restarted: all spawn.
        Without seq every grain is treated as new and lastSeq is returned unchanged (caller passes only new grains).
 POOL   Ring of `capacity` slots, no allocation after creation. A full ring overwrites the slot written longest ago.
 COLOUR opts.bandMix(eLow, eMid, eHigh, out) is injected (js/color/band_mix.js; modules do not require each other);
        without it particles are white.   opts.rng() in [0, 1) feeds the jitter; default is a constant 0.5 = no jitter.
 LEVEL  levelOf: dB of the total mean-square energy, floor (default -54 dB) = 0 .. -12 dB = 1, so -18 dBFS material
        (mean square about -21 dB) is clearly visible.
BURST  perGrain (default 1) particles per grain, each with its own jitter: one grain every 256 samples is sparse, a
        burst turns the grain stream into a dense cloud around the measured position / correlation.
OPTS   capacity 512, lifeMs 800, jitter 0.012 (max offset, parameter units), perGrain 1, floorDb -54, bandMix, rng,
        highWeight 1 (power factor of the high-band energy in the LEVEL only, e.g. 16 = +12 dB: music has far less
        energy above 3 kHz, so shakers / hats would otherwise stay small and faint; colour and silence use raw energy).
 API    module.exports = { createPool, levelOf, alphaAt, sizeOf }. Pure code: no Max or drawing calls.
*/

"use strict";

var SILENCE = 1e-10;       // total energy at or below this (about -100 dB) never spawns
var ALPHA_FLOOR = 0.4;     // opacity of the quietest visible grain
var ALPHA_RANGE = 0.6;     // added opacity at full level
var SIZE_MIN = 1.8;
var SIZE_RANGE = 1.5;
var HOLD = 0.62;           // fraction of the life at full opacity; the rest is the fade-out
var CEIL_DB = -12;         // mean-square energy at or above this (dB) is full level

// clamp(x, lo, hi): x limited to [lo, hi].
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

// levelOf(energy, floorDb): loudness 0..1 of a total mean-square energy: CEIL_DB (-12 dB) and above = 1, floorDb
// (default -54) and below = 0, linear in dB in between.
function levelOf(energy, floorDb) {
    var f = floorDb === undefined ? -54 : floorDb;
    if (!(energy > 0)) return 0;
    return clamp((10 * Math.log(energy) / Math.LN10 - f) / (CEIL_DB - f), 0, 1);
}

// fadeAt(age): 1 until age HOLD, then a smoothstep fall to 0 at age 1 (crisp dots for most of their life).
function fadeAt(age) {
    if (age <= HOLD) return 1;
    var t = (age - HOLD) / (1 - HOLD);
    if (t >= 1) return 0;
    return 1 - t * t * (3 - 2 * t);
}

// alphaAt(level, age): opacity of a particle of this level at age 0..1 (constant, then fades to 0 near the end).
function alphaAt(level, age) {
    return fadeAt(age) * (ALPHA_FLOOR + ALPHA_RANGE * level);
}

// sizeOf(level): particle edge in px at the reference field size.
function sizeOf(level) { return SIZE_MIN + SIZE_RANGE * level; }

// createPool(opts): see the header for the options and the pool API.
function createPool(opts) {
    var o = opts || {};
    var cap = o.capacity > 0 ? Math.floor(o.capacity) : 512;
    var lifeMs = o.lifeMs > 0 ? o.lifeMs : 800;
    var jitter = o.jitter >= 0 ? o.jitter : 0.012;
    var floorDb = o.floorDb < 0 ? o.floorDb : -54;
    var burst = o.perGrain >= 1 ? Math.floor(o.perGrain) : 1;
    var mix = typeof o.bandMix === "function" ? o.bandMix : null;
    var rng = typeof o.rng === "function" ? o.rng : function () { return 0.5; };
    var highW = o.highWeight > 0 ? o.highWeight : 1;
    var pos = new Float64Array(cap), corr = new Float64Array(cap), jx = new Float64Array(cap), jy = new Float64Array(cap);
    var cr = new Float64Array(cap), cg = new Float64Array(cap), cb = new Float64Array(cap);
    var lvl_ = new Float64Array(cap), ageMs = new Float64Array(cap), life = new Float64Array(cap);  // life 0 = free
    var head = 0;
    var scratch = { r: 1, g: 1, b: 1 };
    var view = { pos: 0, corr: 0, jx: 0, jy: 0, r: 1, g: 1, b: 1, level: 0, alpha: 0, size: 0, age: 0 };

    // put(g, lvl): write one particle of grain g at the ring head (own jitter, colour from scratch).
    function put(g, lvl) {
        var i = head;
        head = (head + 1) % cap;
        pos[i] = clamp(g.pos, -1, 1);
        corr[i] = clamp(g.corr, -1, 1);
        jx[i] = (rng() * 2 - 1) * jitter;
        jy[i] = (rng() * 2 - 1) * jitter;
        cr[i] = scratch.r; cg[i] = scratch.g; cb[i] = scratch.b;
        lvl_[i] = lvl;
        ageMs[i] = 0;
        life[i] = lifeMs;
    }

    // spawn(grain): perGrain particles into the ring; false for silence or non-finite input.
    function spawn(g) {
        if (!g) return false;
        var e = g.eLow + g.eMid + g.eHigh;
        if (!(e > SILENCE) || !isFinite(e) || !isFinite(g.pos) || !isFinite(g.corr)) return false;
        scratch.r = scratch.g = scratch.b = 1;
        if (mix) mix(g.eLow, g.eMid, g.eHigh, scratch);
        var lvl = levelOf(g.eLow + g.eMid + highW * g.eHigh, floorDb);
        for (var k = 0; k < burst; k++) put(g, lvl);
        return true;
    }

    // ingest(grains, lastSeq): spawn the not-yet-seen grains of a newest-first list; returns the new lastSeq.
    function ingest(grains, lastSeq) {
        if (!grains || !grains.length) return lastSeq;
        var newest = grains[0].seq;
        var hasSeq = typeof newest === "number";
        var seen = hasSeq && newest < lastSeq ? -Infinity : lastSeq;  // counter restart: everything is new
        for (var k = grains.length - 1; k >= 0; k--) {
            var s = grains[k] && grains[k].seq;
            if (typeof s !== "number" || s > seen) spawn(grains[k]);
        }
        return hasSeq ? newest : lastSeq;
    }

    // step(dtMs): age every living particle by dtMs (ignored when <= 0); the ones past their lifetime become free.
    function step(dtMs) {
        if (!(dtMs > 0)) return;
        for (var i = 0; i < cap; i++) {
            if (life[i] > 0) {
                ageMs[i] += dtMs;
                if (ageMs[i] >= life[i]) life[i] = 0;
            }
        }
    }

    // forEachAlive(fn): call fn(view) for every living particle (slot order); the view object is reused.
    function forEachAlive(fn) {
        for (var i = 0; i < cap; i++) {
            if (!(life[i] > 0)) continue;
            var age = ageMs[i] / life[i];
            view.pos = pos[i]; view.corr = corr[i]; view.jx = jx[i]; view.jy = jy[i];
            view.r = cr[i]; view.g = cg[i]; view.b = cb[i];
            view.level = lvl_[i]; view.age = age;
            view.alpha = alphaAt(lvl_[i], age);
            view.size = sizeOf(lvl_[i]);
            fn(view);
        }
    }

    // aliveCount(): number of living particles.
    function aliveCount() {
        var n = 0;
        for (var i = 0; i < cap; i++) if (life[i] > 0) n++;
        return n;
    }

    // clear(): retire every particle.
    function clear() {
        for (var i = 0; i < cap; i++) life[i] = 0;
        head = 0;
    }

    return { spawn: spawn, ingest: ingest, step: step, forEachAlive: forEachAlive, aliveCount: aliveCount,
             clear: clear, capacity: cap };
}

if (typeof module !== "undefined") {
    module.exports = { createPool: createPool, levelOf: levelOf, alphaAt: alphaAt, sizeOf: sizeOf };
}
