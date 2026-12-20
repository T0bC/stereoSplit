/*
 demo_model.js  --  output model of the browser demo: input grain statistics + Position / Width -> output grain

 WHAT   create({ pan, math, autogain }, { sr }) -> model, built from the device's own modules (pan_model.pan, stereo_math,
        autogain.create(pan)). One step() = one analysis grain (256 samples):
          g = 12 numbers: broadband PL, PR, X, then low / mid / high band PL, PR, X (mean powers of L, R and <L R> in the window)
          the pan matrix (gLL, gLR, gRL, gRR of the smoothed Position / Width) turns them into output powers:
            PLo = gLL^2 PL + gRL^2 PR + 2 gLL gRL X      PRo = gLR^2 PL + gRR^2 PR + 2 gLR gRR X
            Xo  = gLL gLR PL + gRL gRR PR + (gLL gRR + gRL gLR) X
          position / correlation of the output window come from stereo_math; the band energy of a grain is the mean of the L
          and R band powers, 0.5 (PLo + PRo) of that band. Auto Gain: target dB from the slow input statistics (300 ms one-pole)
          and the smoothed gains, slewed with a 50 ms one-pole on the dB value, applied as a power factor to every output value.
        Smoothing of Position / Width is the gen~'s 20 ms one-pole, evaluated once per grain.
        model.setTarget(position -50..50, width -100..100), setAutoGain(0|1), snap() (smoothed = target), reset() (slow stats and
        gain back to 0), step(g) -> { pos, corr, eLow, eMid, eHigh, gainDb, inCorr, inPL, inPR, outPL, outPR, outCorr },
        input(g) -> the input grain { pos, corr, eLow, eMid, eHigh }, state() -> { p, w, autoGain, gainDb }.
        writeGrain(ring, slot, inGrain, out) and writeMeta(meta, nextIdx, sr, out) write the layouts of the device's buffers
        ---grains (10 frames per slot: input path 0..4, output path 5..9) and ---meta (frames 0..12).
 WHY    The demo page has no audio: it feeds the real view with these numbers, which are the ones the gen~ would produce
        (checked against test/sim/gen_model.py by test/demo_model_test.js).
 API    module.exports = { create, writeGrain, writeMeta, GRAIN, RING_SLOTS } (window.DEMO_MODEL in the page). Pure logic.
*/

"use strict";

var GRAIN = 256;           // samples per analysis grain
var RING_SLOTS = 512;      // slots of the grain ring

// create(deps, opts): a model bound to the device's modules; opts.sr = sample rate of the data.
function create(deps, opts) {
    var sr = opts.sr || 44100;
    var cSmooth = 1 - Math.exp(-GRAIN / (0.02 * sr));    // Position / Width, 20 ms
    var cStats = 1 - Math.exp(-GRAIN / (0.3 * sr));      // slow input statistics, 300 ms
    var cSlew = 1 - Math.exp(-GRAIN / (0.05 * sr));      // Auto Gain slew, 50 ms
    var tgt = { p: 0, w: 1 };                            // targets in -1..1
    var cur = { p: 0, w: 1 };                            // smoothed
    var slow = { pl: 0, pr: 0, x: 0 };
    var ag = { on: 1, db: 0 };

    // setTarget(position, width): Position -50..50, Width -100..100 % (the parameter values).
    function setTarget(position, width) {
        tgt.p = position / 50;
        tgt.w = width / 100;
    }

    // setAutoGain(on): Auto Gain switch 0 / 1.
    function setAutoGain(on) { ag.on = on ? 1 : 0; }

    // snap(): jump the smoothed values to the targets.
    function snap() { cur.p = tgt.p; cur.w = tgt.w; }

    // reset(): forget the slow statistics and the applied gain.
    function reset() {
        slow.pl = slow.pr = slow.x = 0;
        ag.db = 0;
    }

    // band(g, k, gn, lin2): output energy of band k (0 low, 1 mid, 2 high) = mean of the L and R output band powers.
    function band(g, k, gn, lin2) {
        var pl = g[3 + 3 * k], pr = g[4 + 3 * k], x = g[5 + 3 * k];
        var lo = gn.gLL * gn.gLL * pl + gn.gRL * gn.gRL * pr + 2 * gn.gLL * gn.gRL * x;
        var ro = gn.gLR * gn.gLR * pl + gn.gRR * gn.gRR * pr + 2 * gn.gLR * gn.gRR * x;
        return 0.5 * (lo + ro) * lin2;
    }

    // slewGain(): slew the applied Auto Gain dB towards the target of the smoothed gains and the slow input statistics.
    function slewGain() {
        var target = deps.autogain.targetDb(cur.p, cur.w, slow.pl, slow.pr, slow.x, ag.on);
        if (Math.abs(target) < 1e-9) target = 0;
        ag.db += cSlew * (target - ag.db);
        if (target === 0 && Math.abs(ag.db) < 1e-6) ag.db = 0;
    }

    // step(g): one grain; returns the output values (see header).
    function step(g) {
        cur.p += cSmooth * (tgt.p - cur.p);
        cur.w += cSmooth * (tgt.w - cur.w);
        slow.pl += cStats * (g[0] - slow.pl);
        slow.pr += cStats * (g[1] - slow.pr);
        slow.x += cStats * (g[2] - slow.x);
        slewGain();
        var gn = deps.pan(cur.p, cur.w);
        var lin2 = Math.pow(10, ag.db / 10);
        var pl = (gn.gLL * gn.gLL * g[0] + gn.gRL * gn.gRL * g[1] + 2 * gn.gLL * gn.gRL * g[2]) * lin2;
        var pr = (gn.gLR * gn.gLR * g[0] + gn.gRR * gn.gRR * g[1] + 2 * gn.gLR * gn.gRR * g[2]) * lin2;
        var x = (gn.gLL * gn.gLR * g[0] + gn.gRL * gn.gRR * g[1] + (gn.gLL * gn.gRR + gn.gRL * gn.gLR) * g[2]) * lin2;
        var sl = (gn.gLL * gn.gLL * slow.pl + gn.gRL * gn.gRL * slow.pr + 2 * gn.gLL * gn.gRL * slow.x) * lin2;
        var sr2 = (gn.gLR * gn.gLR * slow.pl + gn.gRR * gn.gRR * slow.pr + 2 * gn.gLR * gn.gRR * slow.x) * lin2;
        var sx = (gn.gLL * gn.gLR * slow.pl + gn.gRL * gn.gRR * slow.pr + (gn.gLL * gn.gRR + gn.gRL * gn.gLR) * slow.x) * lin2;
        return {
            pos: deps.math.positionFromPowers(pl, pr), corr: deps.math.correlation(pl, pr, x),
            eLow: band(g, 0, gn, lin2), eMid: band(g, 1, gn, lin2), eHigh: band(g, 2, gn, lin2), gainDb: ag.db,
            inPL: slow.pl, inPR: slow.pr, inCorr: deps.math.correlation(slow.pl, slow.pr, slow.x),
            outPL: sl, outPR: sr2, outCorr: deps.math.correlation(sl, sr2, sx)
        };
    }

    // input(g): the input grain as the gen~ writes it (position, correlation, band energies).
    function input(g) {
        return {
            pos: deps.math.positionFromPowers(g[0], g[1]), corr: deps.math.correlation(g[0], g[1], g[2]),
            eLow: 0.5 * (g[3] + g[4]), eMid: 0.5 * (g[6] + g[7]), eHigh: 0.5 * (g[9] + g[10])
        };
    }

    // state(): smoothed position / width (-1..1), Auto Gain switch and applied dB.
    function state() { return { p: cur.p, w: cur.w, autoGain: ag.on, gainDb: ag.db }; }

    return { setTarget: setTarget, setAutoGain: setAutoGain, snap: snap, reset: reset, step: step, input: input, state: state };
}

// writeGrain(ring, slot, inGrain, out): write one grain (input path frames 0..4, output path 5..9) into ring slot.
function writeGrain(ring, slot, inGrain, out) {
    var b = slot * 10;
    ring[b] = inGrain.pos; ring[b + 1] = inGrain.corr; ring[b + 2] = inGrain.eLow; ring[b + 3] = inGrain.eMid; ring[b + 4] = inGrain.eHigh;
    ring[b + 5] = out.pos; ring[b + 6] = out.corr; ring[b + 7] = out.eLow; ring[b + 8] = out.eMid; ring[b + 9] = out.eHigh;
}

// writeMeta(meta, nextIdx, sr, out): meta frames: 0 / 1 output peaks, 2 write index, 3 ring size, 4 sample rate, 5 / 6 / 7 input
// PL / PR / correlation, 8 / 9 / 10 output PL / PR / correlation, 11 grain size, 12 applied Auto Gain dB.
function writeMeta(meta, nextIdx, sr, out) {
    meta[0] = Math.sqrt(2 * out.outPL); meta[1] = Math.sqrt(2 * out.outPR);
    meta[2] = nextIdx; meta[3] = RING_SLOTS; meta[4] = sr;
    meta[5] = out.inPL; meta[6] = out.inPR; meta[7] = out.inCorr;
    meta[8] = out.outPL; meta[9] = out.outPR; meta[10] = out.outCorr;
    meta[11] = GRAIN; meta[12] = out.gainDb;
}

if (typeof module !== "undefined") {
    module.exports = { create: create, writeGrain: writeGrain, writeMeta: writeMeta, GRAIN: GRAIN, RING_SLOTS: RING_SLOTS };
} else if (typeof window !== "undefined") {
    window.DEMO_MODEL = { create: create, writeGrain: writeGrain, writeMeta: writeMeta, GRAIN: GRAIN, RING_SLOTS: RING_SLOTS };
}
