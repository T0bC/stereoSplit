/*
 hover.js  --  mouse readout: dashed crosshair and a tooltip box kept inside the view

 WHAT   drawHover draws a dashed crosshair at the mouse and a tooltip box with the given text rows next to it. The box
        flips to the other side of the cursor near the right / bottom edge and is clamped to the view.
 WHY    The view state (mouse position) and the meaning of the rows (here Hz / dB, in another view anything else) live in
        main_view.js; this file only draws, so every view can reuse it.
 API    create(prims) -> { drawHover(g, w, h, hover, rows) }
        hover = {x, y} in pixels, rows = array of strings (one per tooltip line).
*/

"use strict";

// create(prims): hover drawing functions bound to the shared helpers
function create(prims) {
    // drawHover(g, w, h, hover, rows): crosshair + tooltip (see header).
    function drawHover(g, w, h, hover, rows) {
        var hx = Math.max(0, Math.min(w - 1, hover.x));
        var hy = Math.max(0, Math.min(h, hover.y));
        var i;

        // dashed crosshair
        g.set_source_rgba(1, 1, 1, 0.3);
        g.set_line_width(1);
        for (i = 0; i < h; i += 6) { g.move_to(Math.floor(hx) + 0.5, i); g.line_to(Math.floor(hx) + 0.5, Math.min(h, i + 3)); }
        for (i = 0; i < w; i += 6) { g.move_to(i, Math.round(hy) + 0.5); g.line_to(Math.min(w, i + 3), Math.round(hy) + 0.5); }
        g.stroke();

        // tooltip box, kept inside the view
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(10);
        var bw = 0;
        for (i = 0; i < rows.length; i++) bw = Math.max(bw, g.text_measure(rows[i])[0]);
        bw += 8;
        var bh = rows.length * 12 + 4;
        var bx = hx + 10, by = hy + 10;
        if (bx + bw > w) bx = hx - 10 - bw;
        if (by + bh > h) by = hy - 10 - bh;
        bx = Math.max(0, bx); by = Math.max(0, by);
        g.set_source_rgba(0, 0, 0, 0.8);
        g.rectangle(bx, by, bw, bh);
        g.fill();
        g.set_source_rgba(0.88, 0.88, 0.88, 1);   // #e0e0e0
        for (i = 0; i < rows.length; i++) {
            g.move_to(bx + 4, by + 12 + i * 12 - 1);
            g.show_text(rows[i]);
        }
    }

    return { drawHover: drawHover };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
