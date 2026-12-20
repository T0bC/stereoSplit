/*
 prims.js  --  small drawing / formatting helpers shared by the view modules

 WHAT   fillRect (solid rectangle), label (small text), hline / vline (1 px lines) on a drawing context, and fmtDb (dB text).
 WHY    View modules need the same few primitives; a module they can all use without requiring each other
        (main_view.js passes this module to them, factory pattern create(prims)).
 API    module.exports = { fillRect, label, hline, vline, fmtDb }; g = a drawing context (mgraphics or an offscreen MGraphics).
*/

"use strict";

// fillRect(g, x, y, w, h, r, gr, b, a): solid rectangle in the given colour.
function fillRect(g, x, y, w, h, r, gr, b, a) {
    g.set_source_rgba(r, gr, b, a);
    g.rectangle(x, y, w, h);
    g.fill();
}

// label(g, str, x, y, r, gr, b, a): draw a small 9 px text with its baseline at y.
function label(g, str, x, y, r, gr, b, a) {
    // Ableton Sans like the patch labels; Max falls back to its default face if the font is missing.
    g.select_font_face("Ableton Sans Medium Regular");
    g.set_font_size(9);
    g.set_source_rgba(r, gr, b, a);
    g.move_to(x, y);
    g.show_text(str);
}

// hline(g, y, w, r, gr, b, a): 1 px horizontal line across the view, snapped to pixels.
function hline(g, y, w, r, gr, b, a) {
    var yy = Math.round(y) + 0.5;
    g.set_source_rgba(r, gr, b, a);
    g.set_line_width(1);
    g.move_to(0, yy);
    g.line_to(w, yy);
    g.stroke();
}

// vline(g, x, h, r, gr, b, a): 1 px vertical line over the full height.
function vline(g, x, h, r, gr, b, a) {
    var xx = Math.round(x) + 0.5;
    g.set_source_rgba(r, gr, b, a);
    g.set_line_width(1);
    g.move_to(xx, 0);
    g.line_to(xx, h);
    g.stroke();
}

// fmtDb(db): "-12.3 dB", or "-inf" for silence (null or below -120).
function fmtDb(db) {
    return (db === null || db === undefined || db < -120) ? "-inf" : db.toFixed(1) + " dB";
}

if (typeof module !== "undefined") {
    module.exports = { fillRect: fillRect, label: label, hline: hline, vline: vline, fmtDb: fmtDb };
}
