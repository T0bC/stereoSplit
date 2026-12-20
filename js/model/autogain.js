/*
 autogain.js  --  pure auto-gain model: the gain that keeps the output power equal to the input power

 WHAT   create(pan) -> { targetDb(p, w, PL, PR, X, enabled), powerOut(p, w, PL, PR, X) }, pan = the pan(p, w) function of
        pan_model.js (passed in: modules do not require each other).
          PL = <L^2>, PR = <R^2>, X = <L R>   slow input statistics (about 300 ms)
          Pin  = PL + PR
          Pout = (gLL^2 + gLR^2) PL + (gRL^2 + gRR^2) PR + 2 (gLL gRL + gLR gRR) X     power after the pan matrix
          gain = sqrt(Pin / Pout), in dB 10 log10(Pin / Pout), clamped to +-6 dB
        0 dB when Off, or when Pin or Pout is below 1e-10 (silence, exact cancellation: nothing to compensate).
        This is the TARGET before the 50 ms slew of the gen~; the device shows the applied dB read from the meta buffer.
 WHY    Same formula as autoGainDb() in gen/lib/stereo_funcs.genexpr; both are checked against test/autogain_cases.json.
 API    module.exports = { create }. No Max or drawing calls.
*/

"use strict";

var FLOOR = 1e-10;      // powers below this count as silence
var LIMIT_DB = 6;       // clamp, +- dB

// create(pan): the model bound to a pan-law function pan(p, w) -> { gLL, gLR, gRL, gRR, ... }.
function create(pan) {
    // powerOut(p, w, PL, PR, X): power of the panned signal for the input statistics.
    function powerOut(p, w, PL, PR, X) {
        var g = pan(p, w);
        return (g.gLL * g.gLL + g.gLR * g.gLR) * PL + (g.gRL * g.gRL + g.gRR * g.gRR) * PR +
            2 * (g.gLL * g.gRL + g.gLR * g.gRR) * X;
    }

    // targetDb(p, w, PL, PR, X, enabled): target gain in dB (before the slew), 0 when Off or silent.
    function targetDb(p, w, PL, PR, X, enabled) {
        if (!enabled) return 0;
        var pin = PL + PR;
        var pout = powerOut(p, w, PL, PR, X);
        if (!(pin >= FLOOR) || !(pout >= FLOOR)) return 0;
        var db = 10 * Math.log(pin / pout) / Math.LN10;
        return db < -LIMIT_DB ? -LIMIT_DB : (db > LIMIT_DB ? LIMIT_DB : db);
    }

    return { targetDb: targetDb, powerOut: powerOut };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
