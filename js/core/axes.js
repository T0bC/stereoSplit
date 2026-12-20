/*
 axes.js  --  pure axis maps and tick lists of a frequency x level view

 WHAT   freqToX / xToFreq (logarithmic frequency axis), dbToY / yToDb (linear level axis), niceStep (1 / 2 / 5 x 10^n),
        fmtFreq, freqTicks (decade + minor frequency ticks with the label-collision rule) and dbTicks.
 WHY    Every spectrum-style view needs the same maps for the grid, the meters and the mouse readout. They are
        pure functions (no Max globals) so one unit test (test/axes_test.js) pins them and grid.js / hover.js / the
        view never repeat the maths.
 UNITS  w, h = view size in pixels; x runs left to right, y runs top (dbMax) to bottom (dbMin).
        Defaults: 20 Hz .. 20 kHz, -60 dB .. 0 dB.
 TICK RULE  freqTicks: candidates are m x 10^n for m = 1..9. Labelled ticks are taken in priority order
        decade (1) first, then 5, then 2, then 3, 4, 6..9; one is accepted only if it is at least minLabelPx
        from every already accepted labelled tick (the same collision rule as the dB grid of the first device built with
        this template). Every other candidate becomes an unlabelled minor tick if it is at least 6 px from every accepted
        tick. The list is sorted by x.
 API    module.exports = { F_MIN, F_MAX, DB_MIN, DB_MAX, freqToX, xToFreq, dbToY, yToDb, niceStep, fmtFreq, fmtHz, freqTicks, dbTicks }
*/

"use strict";

var F_MIN = 20, F_MAX = 20000, DB_MIN = -60, DB_MAX = 0;

// freqToX(f, w, fMin, fMax): x pixel of frequency f on a log axis (not clamped).
function freqToX(f, w, fMin, fMax) {
    fMin = fMin || F_MIN; fMax = fMax || F_MAX;
    return Math.log(f / fMin) / Math.log(fMax / fMin) * w;
}

// xToFreq(x, w, fMin, fMax): inverse of freqToX.
function xToFreq(x, w, fMin, fMax) {
    fMin = fMin || F_MIN; fMax = fMax || F_MAX;
    return fMin * Math.pow(fMax / fMin, x / w);
}

// dbToY(db, h, dbMin, dbMax): y pixel of a level (dbMax at the top, dbMin at the bottom; not clamped).
function dbToY(db, h, dbMin, dbMax) {
    if (dbMin === undefined) dbMin = DB_MIN;
    if (dbMax === undefined) dbMax = DB_MAX;
    return (dbMax - db) / (dbMax - dbMin) * h;
}

// yToDb(y, h, dbMin, dbMax): inverse of dbToY.
function yToDb(y, h, dbMin, dbMax) {
    if (dbMin === undefined) dbMin = DB_MIN;
    if (dbMax === undefined) dbMax = DB_MAX;
    return dbMax - y / h * (dbMax - dbMin);
}

// niceStep(minStep): smallest value of the form 1, 2, 5 or 10 x 10^n that is >= minStep.
function niceStep(minStep) {
    var base = Math.pow(10, Math.floor(Math.log(minStep) / Math.LN10));
    var m = [1, 2, 5, 10];
    for (var i = 0; i < 4; i++) if (m[i] * base >= minStep * 0.9999) return m[i] * base;
    return 10 * base;
}

// fmtFreq(f): "50", "200", "1k", "2.5k", "20k".
function fmtFreq(f) {
    if (f < 1000) return String(Math.round(f));
    var k = Math.round(f / 100) / 10;
    return (k === Math.round(k) ? String(Math.round(k)) : k.toFixed(1)) + "k";
}

// fmtHz(f): readout text with unit: "45.3 Hz", "440 Hz", "1.00 kHz", "12.35 kHz".
function fmtHz(f) {
    if (f >= 999.5) return (f / 1000).toFixed(2) + " kHz";
    return (f < 99.95 ? f.toFixed(1) : String(Math.round(f))) + " Hz";
}

// freqTicks(w, fMin, fMax, minLabelPx): [{f, x, label}] sorted by x; label "" = unlabelled minor tick (see header).
function freqTicks(w, fMin, fMax, minLabelPx) {
    fMin = fMin || F_MIN; fMax = fMax || F_MAX;
    minLabelPx = minLabelPx || 28;
    var cands = [], n, m, f;
    for (n = Math.floor(Math.log(fMin) / Math.LN10); n <= Math.ceil(Math.log(fMax) / Math.LN10); n++) {
        for (m = 1; m <= 9; m++) {
            f = m * Math.pow(10, n);
            if (f >= fMin * 0.9999 && f <= fMax * 1.0001) cands.push({ f: f, m: m, x: freqToX(f, w, fMin, fMax) });
        }
    }
    var order = [1, 5, 2, 3, 4, 6, 7, 8, 9];   // label priority
    var out = [], labelled = [], i, j, k;
    for (i = 0; i < order.length; i++) {
        for (j = 0; j < cands.length; j++) {
            if (cands[j].m !== order[i]) continue;
            var ok = true;
            for (k = 0; k < labelled.length; k++) if (Math.abs(labelled[k] - cands[j].x) < minLabelPx) { ok = false; break; }
            if (!ok) continue;
            labelled.push(cands[j].x);
            out.push({ f: cands[j].f, x: cands[j].x, label: fmtFreq(cands[j].f) });
            cands[j].used = true;
        }
    }
    for (j = 0; j < cands.length; j++) {
        if (cands[j].used) continue;
        var far = true;
        for (k = 0; k < out.length; k++) if (Math.abs(out[k].x - cands[j].x) < 6) { far = false; break; }
        if (far) out.push({ f: cands[j].f, x: cands[j].x, label: "" });
    }
    out.sort(function (a, b) { return a.x - b.x; });
    return out;
}

// dbTicks(h, dbMin, dbMax, minPx): [{db, y, label}] sorted by y. Labelled ticks every niceStep (>= minPx apart),
// unlabelled minor ticks halfway between them when those are at least 6 px apart.
function dbTicks(h, dbMin, dbMax, minPx) {
    if (dbMin === undefined) dbMin = DB_MIN;
    if (dbMax === undefined) dbMax = DB_MAX;
    minPx = minPx || 18;
    var pxPerDb = h / (dbMax - dbMin);
    var step = niceStep(minPx / pxPerDb);
    var out = [], db;
    var first = Math.ceil(dbMin / step - 1e-9) * step;
    for (db = first; db <= dbMax + 1e-9; db += step) {
        out.push({ db: db, y: dbToY(db, h, dbMin, dbMax), label: String(Math.round(db * 100) / 100) });
    }
    if (step * pxPerDb / 2 >= 6) {
        for (db = first - step / 2; db <= dbMax + 1e-9; db += step) {
            if (db >= dbMin - 1e-9 && db <= dbMax + 1e-9) out.push({ db: db, y: dbToY(db, h, dbMin, dbMax), label: "" });
        }
    }
    out.sort(function (a, b) { return a.y - b.y; });
    return out;
}

if (typeof module !== "undefined") {
    module.exports = {
        F_MIN: F_MIN, F_MAX: F_MAX, DB_MIN: DB_MIN, DB_MAX: DB_MAX,
        freqToX: freqToX, xToFreq: xToFreq, dbToY: dbToY, yToDb: yToDb, niceStep: niceStep,
        fmtFreq: fmtFreq, fmtHz: fmtHz, freqTicks: freqTicks, dbTicks: dbTicks
    };
}
