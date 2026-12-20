/*
 stereo_math.js  --  pure stereo analysis formulas: position and correlation from channel powers

 WHAT   positionFromPowers(PL, PR) -> -1..1   where a source sits between hard left (-1) and hard right (1).
          theta = atan2(sqrt(PR), sqrt(PL)), position = 4 theta / pi - 1: the inverse of the pan law (a mono signal
          panned to v has PL = cos^2, PR = sin^2 of theta = (v + 1) pi / 4 and reads back v). Silence -> 0.
        correlation(PL, PR, X) -> -1..1   X / sqrt(PL PR) with PL = <L^2>, PR = <R^2>, X = <L R>.
          Returns 1 for silence (PL + PR < 1e-10) and when one channel is silent (PL PR <= 1e-8 (PL + PR)^2, i.e. more
          than 80 dB below the other): a single source is "mono" on the field, and the division stays defined.
 WHY    gen/lib/stereo_funcs.genexpr evaluates the same formulas on the window powers of the grains and on the slow
        stats; this mirror lets the view and the tests use them. Both are checked against test/analysis_cases.json.
 API    module.exports = { positionFromPowers, correlation, SILENCE, ONE_SIDED }. No Max or drawing calls.
*/

"use strict";

var SILENCE = 1e-10;   // PL + PR below this counts as silence
var ONE_SIDED = 1e-8;  // PL PR <= ONE_SIDED (PL + PR)^2 counts as one silent channel

// positionFromPowers(PL, PR): position -1 (hard L) .. 1 (hard R) from the channel powers; 0 for silence.
function positionFromPowers(PL, PR) {
    if (PL + PR < SILENCE) {
        return 0;
    }
    return Math.atan2(Math.sqrt(PR), Math.sqrt(PL)) * 4 / Math.PI - 1;
}

// correlation(PL, PR, X): normalised cross term in -1..1; 1 for silence or when one channel is silent.
function correlation(PL, PR, X) {
    var tot = PL + PR;
    if (tot < SILENCE || PL * PR <= ONE_SIDED * tot * tot) {
        return 1;
    }
    var c = X / Math.sqrt(PL * PR);
    return c > 1 ? 1 : (c < -1 ? -1 : c);
}

if (typeof module !== "undefined") {
    module.exports = { positionFromPowers: positionFromPowers, correlation: correlation, SILENCE: SILENCE, ONE_SIDED: ONE_SIDED };
}
