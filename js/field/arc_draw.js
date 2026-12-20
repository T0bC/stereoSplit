/*
 arc_draw.js  --  draws the stage arc: background, grid, handle track, labels, listener, and the cone between the whiskers

 WHAT   create(prims, pan) -> { drawBase, drawSector }   (pan = pan_model.pan; modules do not require each other)
          drawBase(g, L, col)           background, position spokes, correlation arcs (+1 / 0 / -1) with labels, the faint
                                        handle track (the frame outside the rim the handles run on), listener
          drawSector(g, L, scene, col)  translucent cone from the listener to the rim between the two whiskers (very low
                                        alpha); nothing while the whiskers are hidden (mono)
        L     arc_geom layout        col   { bg, fg, accent, swap } = [r, g, b, a] theme colours
        scene { p, w, mono }: position and width -1..1; a negative width (L / R swapped) tints the cone with the swap colour
        Angles: 0 = straight up, the canvas arc starts at -pi / 2.
 WHY    The scope under the particles. The cone is drawn BEFORE the particles and kept faint so it never hides them; the
        handles (handle_draw.js) and the overlays (overlay_draw.js) come after the particles. Colours are theme tokens only;
        the particles (Band Mix data colours) are drawn by particle_draw.js.
 API    module.exports = { create }. Draws only; no state, no Max calls besides the mgraphics context passed in.
*/

"use strict";

var TAU = Math.PI * 2;
var HALF_PI = Math.PI / 2;
var SPOKES = [-1, -0.5, 0, 0.5, 1];
var ARC_LABELS = [[1, "+1 mono"], [0, "0 wide"], [-1, "-1 anti"]];
var CONE_ALPHA = 0.06;    // opacity of the cone between the whiskers

// create(prims, pan): a view bound to the shared helpers and the pan model.
function create(prims, pan) {
    var setc = prims.setc, text = prims.text, line = prims.line;

    // drawGrid(g, L, col): position spokes, the three correlation arcs, the handle track, the ground line.
    function drawGrid(g, L, col) {
        SPOKES.forEach(function (p) {
            var e = L.fieldPoint(p, 1);
            line(g, L.cx, L.cy, e.x, e.y, 1, col.fg, p === 0 ? 0.2 : 0.1);
        });
        [1, 0, -1].forEach(function (c) {
            prims.arcLine(g, L.cx, L.cy, L.radius(c), -L.span, L.span, 1, col.fg, 0.3);
        });
        prims.arcLine(g, L.cx, L.cy, L.rh, -L.span, L.span, 1, col.fg, 0.15);
        var rim = L.handlePoint(1);
        line(g, L.cx - (rim.x - L.cx) - 6, L.cy + 0.5, rim.x + 6, L.cy + 0.5, 1, col.fg, 0.2);
    }

    // drawLabels(g, L, col): correlation labels at the left arc ends, L / R at the bottom corners.
    function drawLabels(g, L, col) {
        ARC_LABELS.forEach(function (a) {
            var q = L.fieldPoint(-1, a[0]);
            text(g, a[1], q.x - 4, q.y + 3, 8, col.fg, 0.55, "right");
        });
        text(g, "L", 6, L.h - 4, 8, col.fg, 0.55, "left");
        text(g, "R", L.w - 12, L.h - 4, 8, col.fg, 0.55, "left");
    }

    // drawListener(g, L, col): small head circle with a chevron at the arc centre.
    function drawListener(g, L, col) {
        setc(g, col.fg, 0.55);
        g.set_line_width(1.2);
        g.arc(L.cx, L.cy + 3, 4.5, 0, TAU);
        g.stroke();
        g.move_to(L.cx - 2.5, L.cy - 0.8);
        g.line_to(L.cx, L.cy - 6);
        g.line_to(L.cx + 2.5, L.cy - 0.8);
        g.stroke();
    }

    // drawBase(g, L, col): the layer under the particles.
    function drawBase(g, L, col) {
        prims.fillRect(g, 0, 0, L.w, L.h, col.bg[0], col.bg[1], col.bg[2], col.bg[3]);
        drawGrid(g, L, col);
        drawLabels(g, L, col);
        drawListener(g, L, col);
    }

    // drawSector(g, L, scene, col): faint cone between the whiskers, from the listener to the rim.
    function drawSector(g, L, scene, col) {
        if (scene.mono) return;
        var v = pan(scene.p, scene.w);
        var ta = Math.min(v.vL, v.vR) * L.span, tb = Math.max(v.vL, v.vR) * L.span;
        setc(g, scene.w < 0 ? col.swap : col.accent, CONE_ALPHA);
        // arc first, then the line down to the apex: mgraphics arc does not join a preceding move_to (seen in Live:
        // move_to + arc filled only the segment under the chord)
        g.arc(L.cx, L.cy, L.rm, ta - HALF_PI, tb - HALF_PI);
        g.line_to(L.cx, L.cy);
        g.close_path();
        g.fill();
    }

    return { drawBase: drawBase, drawSector: drawSector };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
