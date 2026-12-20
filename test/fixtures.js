/*
 fixtures.js  --  synthetic meta buffer for the regression tests

 WHAT   Builds what gen~ writes into the meta buffer (16 frames x 1 channel, all zero until the device defines its
        contents). FX.reset() clears the buffer; FX.put(frame, value) sets one frame. The buffer lives in
        TEST.store.m (see mocks.js).
 WHY    The view is tested against fixed inputs so any change in its drawing output shows up. No random numbers:
        every run gives identical data.

 Globals: FX = { reset, put } (needs TEST from mocks.js).
*/

var FX = (function () {
    var FRAMES = 16;

    // reset(): fresh zeroed meta buffer "m" (what gen~ has written before any audio runs)
    function reset() {
        TEST.store.m = { frames: FRAMES, chans: 1, d: [new Float64Array(FRAMES)] };
    }

    // put(frame, value): write one value into the meta buffer
    function put(frame, value) {
        TEST.store.m.d[0][frame] = value;
    }

    return { reset: reset, put: put };
})();
