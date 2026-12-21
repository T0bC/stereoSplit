/*
 grain_reader.js  --  decodes a snapshot of the grain ring buffer into grain objects

 WHAT   The gen~ analysis writes one grain per 256 samples into a ring (buffer ---grains, 1 channel). Per slot 10 frames:
          frame = slot * 10 + path * 5 + field    path 0 = input (reserved, the gen~ never writes it), 1 = output
          field 0 position (-1..1)  1 correlation (-1..1)  2 eLow  3 eMid  4 eHigh (band mean powers of the window)
        The write index (---meta frame 2) is the NEXT slot to write, so the newest grain sits at writeIdx - 1.
        decode(data, writeIdx, path, count) -> newest-first array of { pos, corr, eLow, eMid, eHigh } (count default and
        maximum = ring size; the ring size is data.length / 10). newCount(prevIdx, writeIdx, ringSize) -> grains written
        since the previous read (prevIdx < 0 = never read = whole ring). layout = the constants above.
 WHY    One place that knows the frame layout of gen/lib/grains.genexpr; the view and the tests share it.
 API    module.exports = { decode, newCount, layout }. data = plain array or typed array. No Max or drawing calls.
*/

"use strict";

var FIELDS = 5, PATHS = 2, SLOTS = 512;
var layout = { fields: FIELDS, paths: PATHS, frameSize: FIELDS * PATHS, slots: SLOTS, frames: FIELDS * PATHS * SLOTS };

// decode(data, writeIdx, path, count): newest-first grains of one path (0 in, 1 out).
function decode(data, writeIdx, path, count) {
    var ring = Math.floor(data.length / layout.frameSize);
    var n = count === undefined ? ring : Math.min(count, ring);
    var out = [];
    if (ring === 0) {
        return out;
    }
    var newest = (((Math.round(writeIdx) - 1) % ring) + ring) % ring;
    for (var i = 0; i < n; i++) {
        var slot = (newest - i + ring) % ring;
        var b = slot * layout.frameSize + path * FIELDS;
        out.push({ pos: data[b], corr: data[b + 1], eLow: data[b + 2], eMid: data[b + 3], eHigh: data[b + 4] });
    }
    return out;
}

// newCount(prevIdx, writeIdx, ringSize): number of grains written since the read at prevIdx (at most ringSize).
function newCount(prevIdx, writeIdx, ringSize) {
    if (prevIdx < 0) {
        return ringSize;
    }
    return (Math.round(writeIdx) - Math.round(prevIdx) + ringSize) % ringSize;
}

if (typeof module !== "undefined") {
    module.exports = { decode: decode, newCount: newCount, layout: layout };
}
