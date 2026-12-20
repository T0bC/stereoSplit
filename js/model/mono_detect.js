/*
 mono_detect.js  --  hysteresis detector: is the input (nearly) mono?

 WHAT   createMonoDetect(opts) -> { step(corr, dtMs) -> bool, isMono() -> bool, reset() }.
        Not mono -> mono when the correlation stays above enterAbove (default 0.98) for enterMs (300 ms) without a break.
        Mono -> not mono when it stays below leaveBelow (0.95) for leaveMs (100 ms) without a break.
        Between the thresholds the state holds and the running timer restarts, so flicker around a threshold
        never toggles. step() takes the elapsed time, so the result does not depend on the call rate.
 WHY    The whiskers are hidden while the input is mono; near-mono material must not make them flicker.
        opts may override enterAbove, enterMs, leaveBelow, leaveMs.
 API    module.exports = { createMonoDetect }. No Max or drawing calls.
*/

"use strict";

// createMonoDetect(opts): new detector, starts not mono.
function createMonoDetect(opts) {
    var o = opts || {};
    var enterAbove = o.enterAbove !== undefined ? o.enterAbove : 0.98;
    var enterMs = o.enterMs !== undefined ? o.enterMs : 300;
    var leaveBelow = o.leaveBelow !== undefined ? o.leaveBelow : 0.95;
    var leaveMs = o.leaveMs !== undefined ? o.leaveMs : 100;
    var mono = false;
    var held = 0;   // ms the condition for the next state change has held without a break

    return {
        // step(corr, dtMs): advance by dtMs with correlation corr; returns the mono flag.
        step: function (corr, dtMs) {
            var condition = mono ? corr < leaveBelow : corr > enterAbove;
            held = condition ? held + dtMs : 0;
            if (held >= (mono ? leaveMs : enterMs)) {
                mono = !mono;
                held = 0;
            }
            return mono;
        },
        // isMono(): the current flag.
        isMono: function () { return mono; },
        // reset(): back to not mono with no running timer.
        reset: function () { mono = false; held = 0; }
    };
}

if (typeof module !== "undefined") {
    module.exports = { createMonoDetect: createMonoDetect };
}
