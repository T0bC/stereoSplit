/*
 fixtures.js  --  synthetic meta + grain buffers for the regression tests

 WHAT   Builds what gen~ writes into the meta buffer (16 frames x 1 channel) and the grain ring (5120 frames x 1 channel,
        512 slots x 10 frames), all zero until set. FX.reset() clears both; FX.put(frame, value) sets one meta frame;
        FX.grain(slot, path, pos, corr, eLow, eMid, eHigh) writes one grain. The buffers live in TEST.store.m and
        TEST.store.g (see mocks.js).
 WHY    The view is tested against fixed inputs so any change in its drawing output shows up. No random numbers:
        every run gives identical data.

 Globals: FX = { reset, put } (needs TEST from mocks.js).
*/

var FX = (function () {
    var FRAMES = 16;

    // reset(): fresh zeroed meta buffer "m" (what gen~ has written before any audio runs)
    function reset() {
        TEST.store.m = { frames: FRAMES, chans: 1, d: [new Float64Array(FRAMES)] };
        TEST.store.g = { frames: 5120, chans: 1, d: [new Float64Array(5120)] };
    }

    // grain(slot, path, pos, corr, eLow, eMid, eHigh): write one grain (path 0 input, 1 output) into the ring
    function grain(slot, path, pos, corr, eLow, eMid, eHigh) {
        var d = TEST.store.g.d[0], b = slot * 10 + path * 5;
        d[b] = pos; d[b + 1] = corr; d[b + 2] = eLow; d[b + 3] = eMid; d[b + 4] = eHigh;
    }

    // put(frame, value): write one value into the meta buffer
    function put(frame, value) {
        TEST.store.m.d[0][frame] = value;
    }

    return { reset: reset, put: put, grain: grain };
})();
