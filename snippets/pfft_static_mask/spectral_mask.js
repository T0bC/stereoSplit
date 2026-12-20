/*
 * spectral_mask.js - classic `js` object: bin mask + latency switch for spectral_mask~.maxpat (pfft~ static mask).
 *
 * What: (1) computes the low-pass bin mask (1 below f1 = fc / 2^(w/2), 0 above f2 = fc * 2^(w/2), raised cosine in
 *       log2(f) between, widened to 3 bins log-centred on fc if narrower; w = 2/3 octave fixed, N = 4096) and writes it
 *       into a buffer~ (2048 bins), which index~ reads inside pfft~ spectral_mask~;
 *       (2) while the mask path is active (`active 1`) sets the reported device latency to LAT_BASE + PFFT_DELAY and
 *       un-mutes the pfft~ (muted otherwise = no FFT CPU).
 * Why:  an FFT split needs its mask in a buffer, and Live must know the extra latency; Live follows runtime latency changes.
 *       PFFT_DELAY = pfft~ delay measured in a device (N - signal vector size 64 = 4032); the gen~ side must delay its
 *       other paths by the same amount.
 *
 * HOW TO USE
 *   Patch: [pfft~ spectral_mask~ 4096 4] gets the audio; this js sends `set <name>` and `mute 0|1` to the pfft~ left inlet
 *   (outlet 0). The buffer~ ---mask must exist (@samps 2048 @chans 1); resolve its name (--- = per-instance) and send it
 *   as `buf <name>`.
 * Inlet messages:  buf <name> (resolved buffer name, also forwarded as `set <name>` to the pfft~),
 *       cutoff <Hz> (clamped CUT_MIN..CUT_MAX), sr <Hz> (from dspstate~), active <0|1> (mask path on / off).
 * Outlet 0: messages to the pfft~ left inlet (`set <name>`, `mute 0|1`).
 * Constants to set per device: LAT_BASE (the device's own latency without the mask path, samples), CUT_MIN / CUT_MAX.
 * Console prefix "stereoSplit:". The pure math (maskValues, latencyFor) is testable without Max.
 * Copied from the Linear crossover support (mask + latency switch) of duckScope; names generalised.
 * Verified in duckScope; not yet loaded in the template.
 */

"use strict";
// Max js globals: plain assignment (a `var` here shadows the js object property, Max then ignores it)
autowatch = 1;
inlets = 1;
outlets = 1;
var self = this;   // the js object (strict mode: a plain function call has no `this`)

var DEBUG = (typeof DEBUG_ON !== "undefined") ? DEBUG_ON : false;  // informational Console output (tests set DEBUG_ON); errors always print
var N = 4096;                 // pfft~ FFT size (MUST match the pfft~ box)
var BINS = N / 2;             // mask bins 0..2047 (buffer~ length)
var W_OCT = 2 / 3;            // fixed transition width in octaves
var CUT_MIN = 40, CUT_MAX = 500;   // cut-off range in Hz (the gen~ side clamps the same way)
var LAT_BASE = 0;             // device latency without the mask path (samples): set it to the patcher's own latency
var PFFT_DELAY = 4032;        // measured pfft~ delay in samples (N - signal vector size)

var bufName = "";
var fc = -1;                  // cut-off in Hz (clamped), -1 = unknown
var rate = 0;                 // sample rate, 0 = unknown
var lastKey = "";             // "fc|sr|buf" of the last mask write
var lastActive = -1;          // last applied active state (-1 = none yet)

/* Reported latency in samples: with the mask path active LAT_BASE + PFFT_DELAY, else LAT_BASE. */
function latencyFor(on) {
    return on ? LAT_BASE + PFFT_DELAY : LAT_BASE;
}

/* Mask edges {f1, f2} in Hz (fc Hz, sample rate srate): w = 2/3 oct around fc, widened to 3 bins log-centred on fc. */
function maskEdges(fcHz, srate) {
    var f1 = fcHz / Math.pow(2, W_OCT / 2);
    var f2 = fcHz * Math.pow(2, W_OCT / 2);
    var b = srate / N;
    if (f2 - f1 < 3 * b) {
        f1 = (-3 * b + Math.sqrt(9 * b * b + 4 * fcHz * fcHz)) / 2;
        f2 = f1 + 3 * b;
    }
    return { f1: f1, f2: f2 };
}

/* The BINS low-pass mask values (array of numbers) for cut-off fcHz at sample rate srate. */
function maskValues(fcHz, srate) {
    var e = maskEdges(fcHz, srate);
    var l1 = Math.log(e.f1) / Math.LN2, l2 = Math.log(e.f2) / Math.LN2;
    var out = [];
    for (var i = 0; i < BINS; i++) {
        var f = i * srate / N, m;
        if (f <= e.f1) m = 1;
        else if (f >= e.f2) m = 0;
        else m = 0.5 * (1 + Math.cos(Math.PI * (Math.log(f) / Math.LN2 - l1) / (l2 - l1)));
        out.push(m);
    }
    return out;
}

/* buf <name>: remember the resolved buffer name, forward `set <name>` to the pfft~ (index~ inside), redo the mask. */
function buf(name) {
    bufName = String(name);
    outlet(0, "set", bufName);   // VERIFY: reaches `in 1` -> index~ set inside the pfft~ subpatcher
    lastKey = "";
    update();
}

/* cutoff <Hz>: clamped like the gen~ side. */
function cutoff(hz) {
    fc = Math.max(CUT_MIN, Math.min(CUT_MAX, Number(hz)));
    update();
}

/* sr <Hz>: sample rate from dspstate~ (the message name `sr` is this function, the value lives in `rate`). */
function sr(hz) {
    rate = Number(hz);
    update();
}

/* active <0|1>: mask path on / off; applies latency + pfft~ mute on change (and on the first value). */
function active(on) {
    var a = Number(on) ? 1 : 0;
    if (a !== lastActive) {
        lastActive = a;
        var lat = latencyFor(a);
        applyLatency(lat);
        if (DEBUG) post("stereoSplit: latency " + lat + " (mask path " + (a ? "on" : "off") + ")\n");
        outlet(0, "mute", a ? 0 : 1);
    }
}

/* Set the patcher latency attribute (guarded: not available in the jsc test). */
function applyLatency(n) {
    if (typeof self.patcher !== "undefined" && self.patcher) self.patcher.setattr("latency", n);
}

/* Recompute and write the mask when buffer, sample rate and cut-off are all known and fc / sr / buffer changed. */
function update() {
    if (!bufName || rate <= 0 || fc < 0) return;
    var key = fc + "|" + rate + "|" + bufName;
    if (key === lastKey) return;
    lastKey = key;
    var b = new Buffer(bufName);
    b.poke(1, 0, maskValues(fc, rate));   // VERIFY: Buffer.poke(channel, frame, array) writes the whole array
}
