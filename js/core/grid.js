/*
 grid.js  --  logarithmic frequency grid (vertical lines) and level grid (horizontal lines)

 WHAT   drawGrid draws, on a dark canvas, the vertical frequency lines (decades labelled, minor lines between) and the
        horizontal dB lines (labelled every nice step), using the tick lists of axes.js. The 0 dB line is red-tinted.
 WHY    Pure drawing of the background layer, independent of the data. Positions and label collisions are decided
        by axes.js, so this file only turns ticks into lines and text.
 API    create(prims, axes) -> { drawGrid(g, w, h, view) }
        view = { fMin, fMax, dbMin, dbMax } (all optional, axes.js defaults). g = drawing context (the main mgraphics).
        prims = js/core/prims.js, axes = js/core/axes.js.
*/

"use strict";

// create(prims, axes): grid drawing functions bound to the shared helpers
function create(prims, axes) {
    var label = prims.label, hline = prims.hline, vline = prims.vline;

    // drawGrid(g, w, h, view): frequency lines first (vertical), then level lines (horizontal) with their labels.
    function drawGrid(g, w, h, view) {
        view = view || {};
        var fMin = view.fMin || axes.F_MIN, fMax = view.fMax || axes.F_MAX;
        var dbMin = view.dbMin !== undefined ? view.dbMin : axes.DB_MIN;
        var dbMax = view.dbMax !== undefined ? view.dbMax : axes.DB_MAX;
        var i, t;
        var ft = axes.freqTicks(w, fMin, fMax, 28);
        for (i = 0; i < ft.length; i++) {
            t = ft[i];
            if (t.label) {
                vline(g, t.x, h, 0.18, 0.18, 0.18, 1);                  // #2e2e2e
                label(g, t.label, t.x + 3, h - 2, 0.44, 0.44, 0.44, 1); // #707070
            } else {
                vline(g, t.x, h, 0.12, 0.12, 0.12, 1);                  // #1f1f1f
            }
        }
        var dt = axes.dbTicks(h, dbMin, dbMax, 18);
        for (i = 0; i < dt.length; i++) {
            t = dt[i];
            if (t.label) {
                if (t.db >= dbMax - 1e-9) hline(g, t.y, w, 1, 0.25, 0.25, 0.35);   // 0 dBFS, faint red
                else hline(g, t.y, w, 0.18, 0.18, 0.18, 1);
                label(g, t.label, 2, Math.round(t.y) + 9, 0.44, 0.44, 0.44, 1);
            } else {
                hline(g, t.y, w, 0.12, 0.12, 0.12, 1);
            }
        }
    }

    return { drawGrid: drawGrid };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
