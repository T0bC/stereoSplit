/*
 fixtures.js  --  synthetic meta buffer for the regression tests

 WHAT   Builds what gen~ writes into the meta buffer (16 frames x 1 channel): frame 0..3 = peak main L / main R /
        sidechain L / sidechain R (linear), frame 4 = sample rate, the rest reserved (0). FX.setMeta(o) takes dB values
        or linear values; FX.reset() clears the buffer. The buffer lives in TEST.store.m (see mocks.js).
 WHY    The view is tested against fixed inputs so any change in its drawing output shows up. No random numbers:
        every run gives identical data.

 Globals: FX = { reset, setMeta, lin } (needs TEST from mocks.js).
*/

var FX = (function () {
    var FRAMES = 16;

    // reset(): fresh zeroed meta buffer "m" (what gen~ has written before any audio runs)
    function reset() {
        TEST.store.m = { frames: FRAMES, chans: 1, d: [new Float64Array(FRAMES)] };
    }

    // lin(db): dB -> linear amplitude (null / -Infinity -> 0)
    function lin(db) {
        return (db === null || db === -Infinity) ? 0 : Math.pow(10, db / 20);
    }

    // setMeta(o): o = {mainL, mainR, scL, scR} in dB (omitted = silence), o.sr = sample rate (default 48000)
    function setMeta(o) {
        var d = TEST.store.m.d[0];
        d[0] = lin(o.mainL === undefined ? null : o.mainL);
        d[1] = lin(o.mainR === undefined ? null : o.mainR);
        d[2] = lin(o.scL === undefined ? null : o.scL);
        d[3] = lin(o.scR === undefined ? null : o.scR);
        d[4] = o.sr || 48000;
    }

    return { reset: reset, setMeta: setMeta, lin: lin };
})();
