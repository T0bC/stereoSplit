/*
 feed.js  --  reads the analysis buffers each frame: ages the particles, spawns the new grains, tracks mono

 WHAT   create({ reader, pool, mono }) -> { update(bufMeta, bufGrains, path, dtMs), gainDb(), resume() }
          reader = grain_reader, pool = particles pool, mono = mono_detect instance (modules do not require each other).
        Per frame: peek the meta buffer (frame 2 write index, 3 ring size, 5 / 6 input power L / R, 7 input correlation),
        read frame 12 (applied auto-gain in dB; gainDb() returns the last value, 0 before the first frame or when it is not
        a number), age the pool by dtMs, step the mono detector (skipped while the input is silent, so a pause keeps the state),
        and spawn the grains written since the previous frame from the selected path (the device writes path 1 = output only).
        update() returns true when the picture may have changed (living particles now or last frame, new gain, mono flip),
        so the view can skip the repaint of an idle device.
 GRAINS carry no sequence number: the number of new grains = write index now - write index at the last frame (modulo
        ring size, grain_reader.newCount). The first frame only remembers the index (the 3 s of history are not replayed);
        resume() forgets the index, so the frame after a pause does the same.
 ALSO   seededRng(seed) -> () => [0, 1): small deterministic generator for the particle jitter (repeatable test pictures).
 API    module.exports = { create, seededRng }. Buffer objects only need peek(channel, start, count); null = not bound yet.
*/

"use strict";

var META_FRAMES = 16;
var GAIN_FRAME = 12;         // meta frame with the applied auto-gain in dB
var SILENCE_POWER = 1e-10;   // input power L + R at or below this = silent

// toArray(x): peek() result (number or array-like) as a plain array.
function toArray(x) {
    return typeof x === "number" ? [x] : Array.prototype.slice.call(x);
}

// seededRng(seed): linear congruential generator, returns a function giving numbers in [0, 1).
function seededRng(seed) {
    var s = seed >>> 0;
    return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

// create(deps): a feed bound to its reader, pool and mono detector.
function create(deps) {
    var lastIdx = -1;   // write index at the previous frame, -1 = no frame yet
    var gain = 0;       // applied auto-gain dB of the last frame
    var wasAlive = false;   // the pool had living particles at the previous frame

    // spawnNew(bufGrains, idx, ring, path): spawn the grains written since the last frame.
    function spawnNew(bufGrains, idx, ring, path) {
        var n = lastIdx < 0 ? 0 : deps.reader.newCount(lastIdx, idx, ring);
        lastIdx = idx;
        if (n <= 0) return;
        var data = toArray(bufGrains.peek(1, 0, deps.reader.layout.frames));
        deps.pool.ingest(deps.reader.decode(data, idx, path, n), 0);
    }

    // update(bufMeta, bufGrains, path, dtMs): one frame, see the header. Returns true when the picture may differ from the
    // last frame: particles alive now or at the previous frame (so the frame that retires the last one still repaints),
    // the applied gain changed, or the mono state flipped.
    function update(bufMeta, bufGrains, path, dtMs) {
        if (!bufMeta) return false;
        var meta = toArray(bufMeta.peek(1, 0, META_FRAMES));
        var oldGain = gain, oldMono = deps.mono.isMono();
        gain = isFinite(meta[GAIN_FRAME]) ? meta[GAIN_FRAME] : 0;
        deps.pool.step(dtMs);
        if (meta[5] + meta[6] > SILENCE_POWER) deps.mono.step(meta[7], dtMs);
        if (bufGrains) spawnNew(bufGrains, Math.round(meta[2]), meta[3] > 0 ? meta[3] : deps.reader.layout.slots, path);
        var alive = deps.pool.aliveCount() > 0, changed = alive || wasAlive || gain !== oldGain || deps.mono.isMono() !== oldMono;
        wasAlive = alive;
        return changed;
    }

    // gainDb(): the applied auto-gain (dB) of the last frame.
    function gainDb() {
        return gain;
    }

    // resume(): frames were skipped: forget the write index, so the grains written meanwhile are not replayed.
    function resume() {
        lastIdx = -1;
    }

    return { update: update, gainDb: gainDb, resume: resume };
}

if (typeof module !== "undefined") {
    module.exports = { create: create, seededRng: seededRng };
}
