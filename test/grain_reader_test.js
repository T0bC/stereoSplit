// grain_reader_test.js - jsc unit test for js/model/grain_reader.js
// What: a synthetic grain-ring snapshot (documented layout, 4 slots) is decoded newest first for the in and out path,
//       including wrap-around of the write index; newCount() reports how many grains arrived between two reads.
// Why:  the view reads the ring from the buffer and must map frames to grain fields exactly like gen/lib/grains.genexpr writes them.
// Run:  jsc test/grain_reader_test.js -- <project root>   (tools/run_tests.py does this). Prints "GRAIN READER TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }

// loadModule(path): evaluate a CommonJS-style module file and return its exports
function loadModule(path) {
    var m = { exports: {} };
    (new Function("module", "exports", read(path)))(m, m.exports);
    return m.exports;
}

var gr = loadModule(ROOT + "js/model/grain_reader.js");
var L = gr.layout;

check(L.fields === 5 && L.paths === 2 && L.frameSize === 10, "layout: 5 fields, 2 paths, 10 frames per slot");
check(L.slots === 512 && L.frames === 5120, "layout: 512 slots, 5120 frames");

// snap(slots, f): array of slots * 10 frames; f(slot, path, field) gives the value. Encodes slot, path, field in the number.
function snap(slots, f) {
    var a = [];
    for (var s = 0; s < slots; s++) for (var p = 0; p < 2; p++) for (var k = 0; k < 5; k++) a.push(f(s, p, k));
    return a;
}
function code(s, p, k) { return s * 100 + p * 10 + k; }

// --- no wrap: write index 3 of 4 slots -> newest is slot 2, then 1, 0, 3
(function () {
    var a = snap(4, code);
    var g = gr.decode(a, 3, 0);
    check(g.length === 4, "4 grains decoded");
    check(g[0].pos === 200 && g[0].corr === 201 && g[0].eLow === 202 && g[0].eMid === 203 && g[0].eHigh === 204, "newest grain = slot 2, in path, fields in order");
    check(g[1].pos === 100 && g[2].pos === 0 && g[3].pos === 300, "order newest first, wraps to slot 3 last");
    var o = gr.decode(a, 3, 1);
    check(o[0].pos === 210 && o[0].eHigh === 214, "out path = frames + 5");
})();

// --- write index 0: newest is the last slot
(function () {
    var g = gr.decode(snap(4, code), 0, 0);
    check(g[0].pos === 300 && g[1].pos === 200 && g[3].pos === 0, "write index 0 -> newest = slot 3");
})();

// --- count limits the result; count larger than the ring is capped
(function () {
    var a = snap(4, code);
    check(gr.decode(a, 2, 0, 2).length === 2 && gr.decode(a, 2, 0, 2)[1].pos === 0, "count 2 -> two newest");
    check(gr.decode(a, 2, 0, 99).length === 4, "count capped at the ring size");
    check(gr.decode(a, 2, 0, 0).length === 0, "count 0 -> empty");
})();

// --- write index as a float from the buffer (e.g. 3.0000001 or 2.9999999) and out-of-range values
(function () {
    var a = snap(4, code);
    check(gr.decode(a, 2.9999999, 0)[0].pos === 200, "float index rounds to the nearest slot");
    check(gr.decode(a, 7, 0)[0].pos === 200, "index beyond the ring wraps (7 mod 4 = 3)");
    check(gr.decode([], 0, 0).length === 0, "empty snapshot -> no grains");
})();

// --- newCount: grains written between two reads, with wrap-around and a full ring
check(gr.newCount(10, 14, 512) === 4, "newCount 10 -> 14 = 4");
check(gr.newCount(510, 3, 512) === 5, "newCount wraps: 510 -> 3 = 5");
check(gr.newCount(7, 7, 512) === 0, "newCount unchanged = 0");
check(gr.newCount(-1, 7, 512) === 512, "newCount with no previous read = whole ring");

if (fails.length) {
    print("GRAIN READER TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("grain reader test failed");
}
print("GRAIN READER TEST OK (" + nChecks + " checks)");
