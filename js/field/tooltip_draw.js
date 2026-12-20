/*
 tooltip_draw.js  --  the one-line tooltip next to the pointer

 WHAT   create() -> { draw(g, L, tip, col, avoid) }
          tip    { text, x, y } (x, y = pointer in canvas pixels) or null = draws nothing
          col    { bg, fg } theme colours [r, g, b, a]
          avoid  { x, y, w, h } rect the plate must not cover (the value readout) or null
        place(L, ptr, size, avoid) -> { x, y }: top left of a size = { w, h } plate. Preferred spot below-right of the
        pointer; if it leaves the scope or covers avoid, the spots above-right, below-left, above-left are tried, and last
        the first one clamped into the scope.
        Plate: field background colour with a faint foreground outline, 8 px text like the chips.
 WHY    The Info View hint of a v8ui is placed at the box bottom, not at the pointer, so the device draws its own tooltip.
 API    module.exports = { create, place }. Draws only; no state.
*/

"use strict";

var OFF_X = 10;      // pointer to plate, sideways, px
var OFF_BELOW = 18;  // pointer to plate top when below, px
var OFF_ABOVE = 6;   // pointer to plate bottom when above, px
var MARGIN = 2;      // minimum distance to the scope edge, px
var PAD = 4;         // text padding inside the plate, px
var PLATE_H = 13;    // plate height = chip height

// fits(L, r, avoid): true when rect r lies inside the scope and does not overlap avoid.
function fits(L, r, avoid) {
    if (r.x < MARGIN || r.y < MARGIN || r.x + r.w > L.w - MARGIN || r.y + r.h > L.h - MARGIN) return false;
    if (avoid && r.x < avoid.x + avoid.w && r.x + r.w > avoid.x && r.y < avoid.y + avoid.h && r.y + r.h > avoid.y) return false;
    return true;
}

// place(L, ptr, size, avoid): top left of the plate, see the header.
function place(L, ptr, size, avoid) {
    var right = ptr.x + OFF_X, left = ptr.x - OFF_X - size.w, below = ptr.y + OFF_BELOW, above = ptr.y - OFF_ABOVE - size.h;
    var spots = [[right, below], [right, above], [left, below], [left, above]];
    for (var i = 0; i < spots.length; i++) {
        if (fits(L, { x: spots[i][0], y: spots[i][1], w: size.w, h: size.h }, avoid)) return { x: spots[i][0], y: spots[i][1] };
    }
    return {
        x: Math.max(MARGIN, Math.min(L.w - MARGIN - size.w, right)),
        y: Math.max(MARGIN, Math.min(L.h - MARGIN - size.h, below))
    };
}

// create(): a tooltip drawer.
function create() {
    // draw(g, L, tip, col, avoid): plate + text for tip, nothing when tip is null.
    function draw(g, L, tip, col, avoid) {
        if (!tip) return;
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(8);
        var size = { w: g.text_measure(tip.text)[0] + 2 * PAD, h: PLATE_H };
        var at = place(L, tip, size, avoid), bg = col.bg, f = col.fg;
        g.set_source_rgba(bg[0], bg[1], bg[2], bg[3] * 0.95);
        g.rectangle(at.x, at.y, size.w, size.h);
        g.fill();
        g.set_source_rgba(f[0], f[1], f[2], f[3] * 0.3);
        g.set_line_width(1);
        g.rectangle(at.x + 0.5, at.y + 0.5, size.w - 1, size.h - 1);
        g.stroke();
        g.set_source_rgba(f[0], f[1], f[2], f[3] * 0.9);
        g.move_to(at.x + PAD, at.y + 9.5);
        g.show_text(tip.text);
    }

    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create, place: place };
}
