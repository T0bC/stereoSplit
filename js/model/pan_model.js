/*
 pan_model.js  --  pure pan-law model: position p and width w -> channel pans, the four gains and the swap flag

 WHAT   pan(p, w) -> { vL, vR, gLL, gLR, gRL, gRR, swap } for p, w in [-1, 1].
          vL = clamp(p - w), vR = clamp(p + w)   pan of the input L / R channel (each clamped to hard left / right)
          gains of a channel at pan v: theta = (v + 1) pi / 4, to out L = cos(theta), to out R = sin(theta)
          gLL, gLR = input L -> out L / out R     gRL, gRR = input R -> out L / out R
          swap = w < 0 (the channels have crossed over; continuous through mono at w = 0)
        gains(v) -> { toL, toR } is the law for one channel; clamp(x, lo, hi) the helper.
 WHY    The law is Live's Split Stereo pan law, measured exact: constant power, -3.01 dB per side at centre, unity at the
        hard sides. gen/lib/split_pan.genexpr computes the same numbers per sample; this mirror lets the view show the
        gains the DSP applies. Both are checked against the table test/pan_cases.json.
 API    module.exports = { pan, gains, clamp }. No Max or drawing calls.
*/

"use strict";

// clamp(x, lo, hi): x limited to [lo, hi].
function clamp(x, lo, hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

// gains(v): gains of one input channel panned to v in [-1, 1] -> { toL, toR } (constant power: toL^2 + toR^2 = 1).
function gains(v) {
    var theta = (v + 1) * Math.PI / 4;
    return { toL: Math.cos(theta), toR: Math.sin(theta) };
}

// pan(p, w): position p and width w (both -1..1) -> channel pans, the four gains and the swap flag.
function pan(p, w) {
    var vL = clamp(p - w, -1, 1);
    var vR = clamp(p + w, -1, 1);
    var l = gains(vL);
    var r = gains(vR);
    return { vL: vL, vR: vR, gLL: l.toL, gLR: l.toR, gRL: r.toL, gRR: r.toR, swap: w < 0 };
}

if (typeof module !== "undefined") {
    module.exports = { pan: pan, gains: gains, clamp: clamp };
}
