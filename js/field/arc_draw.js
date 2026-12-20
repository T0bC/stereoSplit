/*
 arc_draw.js  --  draws the stage arc: rim, grid, listener, shaded sector, whisker arc, whiskers, point, badges

 WHAT   create(prims, pan) -> { drawBase, drawHandles }   (pan = pan_model.pan; modules do not require each other)
          drawBase(g, L, col)             background, position spokes, correlation arcs (+1 / 0 / -1) with labels, listener
          drawHandles(g, L, scene, col)   everything that sits above the particles: sector between the whiskers, the arc
                                          joining them, both whiskers with L / R tags, the position point, the badges
        L     arc_geom layout        col   { bg, fg, accent, swap } = [r, g, b, a] theme colours
        scene { p, w, mono, path, hot }: position and width -1..1, whiskers hidden while mono, path 0 input / 1 output,
              hot = the hovered or held handle ("point" | "whiskerL" | "whiskerR" | null), drawn in the fg colour
        A negative width (L / R swapped) draws the handles in the swap colour. Angles: 0 = straight up, the canvas arc
        starts at -pi / 2.
 WHY    Mirrors the stage-arc view of the design mockup. Colours are theme tokens only; the particles (Band Mix data
        colours) are drawn between the two layers by particle_draw.js.
 API    module.exports = { create }. Draws only; no state, no Max calls besides the mgraphics context passed in.
*/

"use strict";

var FONT = "Ableton Sans Medium Regular";
var TAU = Math.PI * 2;
var HALF_PI = Math.PI / 2;
var SPOKES = [-1, -0.5, 0, 0.5, 1];
var ARC_LABELS = [[1, "+1 mono"], [0, "0 wide"], [-1, "-1 anti"]];
var WHISKER_LEN = 9;      // half length of a whisker across the rim, px
var TAG = 12;             // edge of the L / R tag square, px

// create(prims, pan): a view bound to the shared helpers and the pan model.
function create(prims, pan) {
    // setc(g, c, a): source colour c ([r, g, b, a]) with its alpha multiplied by a (default 1).
    function setc(g, c, a) {
        g.set_source_rgba(c[0], c[1], c[2], c[3] * (a === undefined ? 1 : a));
    }

    // text(g, str, x, y, size, c, a, align): text with its baseline at y, aligned left / right / center of x.
    function text(g, str, x, y, size, c, a, align) {
        g.select_font_face(FONT);
        g.set_font_size(size);
        setc(g, c, a);
        var tw = align === "left" || !align ? 0 : g.text_measure(str)[0];
        g.move_to(align === "center" ? x - tw / 2 : x - tw, y);
        g.show_text(str);
    }

    // line(g, x1, y1, x2, y2, width, c, a): one stroked segment.
    function line(g, x1, y1, x2, y2, width, c, a) {
        setc(g, c, a);
        g.set_line_width(width);
        g.move_to(x1, y1);
        g.line_to(x2, y2);
        g.stroke();
    }

    // arcLine(g, L, r, t0, t1, width, c, a): stroked circle arc around the listener, angles from straight up.
    function arcLine(g, L, r, t0, t1, width, c, a) {
        setc(g, c, a);
        g.set_line_width(width);
        g.arc(L.cx, L.cy, r, t0 - HALF_PI, t1 - HALF_PI);
        g.stroke();
    }

    // drawGrid(g, L, col): position spokes, the three correlation arcs, the ground line.
    function drawGrid(g, L, col) {
        SPOKES.forEach(function (p) {
            var e = L.fieldPoint(p, 1);
            line(g, L.cx, L.cy, e.x, e.y, 1, col.fg, p === 0 ? 0.11 : 0.05);
        });
        [1, 0, -1].forEach(function (c) {
            arcLine(g, L, L.radius(c), -L.span, L.span, 1, col.fg, 0.17);
        });
        var rim = L.fieldPoint(1, 1);
        line(g, L.cx - (rim.x - L.cx) - 6, L.cy + 0.5, rim.x + 6, L.cy + 0.5, 1, col.fg, 0.1);
    }

    // drawLabels(g, L, col): correlation labels at the left arc ends, L / R at the bottom corners.
    function drawLabels(g, L, col) {
        ARC_LABELS.forEach(function (a) {
            var q = L.fieldPoint(-1, a[0]);
            text(g, a[1], q.x - 4, q.y + 3, 8, col.fg, 0.4, "right");
        });
        text(g, "L", 6, L.h - 4, 8, col.fg, 0.4, "left");
        text(g, "R", L.w - 12, L.h - 4, 8, col.fg, 0.4, "left");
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

    // drawSector(g, L, ta, tb, c): translucent wedge between two angles plus the thick arc on the rim joining the whiskers.
    function drawSector(g, L, ta, tb, c, col) {
        setc(g, c, 0.1);
        g.move_to(L.cx, L.cy);
        g.arc(L.cx, L.cy, L.rm, ta - HALF_PI, tb - HALF_PI);
        g.close_path();
        g.fill();
        g.set_line_cap("butt");
        arcLine(g, L, L.rm, ta, tb, 6, col.bg, 0.7);
        arcLine(g, L, L.rm, ta, tb, 3, c, 1);
    }

    // drawTag(g, x, y, ch, c, col): filled square with the channel letter.
    function drawTag(g, x, y, ch, c, col) {
        prims.fillRect(g, x - TAG / 2, y - TAG / 2, TAG, TAG, c[0], c[1], c[2], c[3]);
        text(g, ch, x, y + 3, 9, col.bg, 1, "center");
    }

    // drawWhisker(g, L, t, ch, c, near, left, col): one whisker across the rim at angle t with its tag.
    function drawWhisker(g, L, t, ch, c, near, left, col) {
        var s = Math.sin(t), co = Math.cos(t);
        g.set_line_cap("round");
        line(g, L.cx + (L.rm - WHISKER_LEN) * s, L.cy - (L.rm - WHISKER_LEN) * co,
             L.cx + (L.rm + WHISKER_LEN) * s, L.cy - (L.rm + WHISKER_LEN) * co, 7, col.bg, 0.7);
        line(g, L.cx + (L.rm - WHISKER_LEN) * s, L.cy - (L.rm - WHISKER_LEN) * co,
             L.cx + (L.rm + WHISKER_LEN) * s, L.cy - (L.rm + WHISKER_LEN) * co, 4, c, 1);
        g.set_line_cap("butt");
        var o = near ? (left ? -7 : 7) : 0;
        drawTag(g, L.cx + (L.rm + 16) * s + o * co, L.cy - (L.rm + 16) * co + o * s, ch, c, col);
    }

    // drawWhiskers(g, L, vL, vR, c, hot, col): sector, arc and both whiskers (the hot one in the fg colour).
    function drawWhiskers(g, L, vL, vR, c, hot, col) {
        var tl = vL * L.span, tr = vR * L.span;
        drawSector(g, L, Math.min(tl, tr), Math.max(tl, tr), c, col);
        var near = Math.abs(tl - tr) < 0.3, leftIsL = tl <= tr;
        drawWhisker(g, L, tl, "L", hot === "whiskerL" ? col.fg : c, near, leftIsL, col);
        drawWhisker(g, L, tr, "R", hot === "whiskerR" ? col.fg : c, near, !leftIsL, col);
    }

    // drawPoint(g, L, p, c, hot, col): the position point on the rim.
    function drawPoint(g, L, p, c, hot, col) {
        var q = L.fieldPoint(p, 1);
        setc(g, col.bg, 0.75);
        g.arc(q.x, q.y, 7, 0, TAU);
        g.fill();
        setc(g, col.fg, 1);
        g.arc(q.x, q.y, 5.5, 0, TAU);
        g.fill();
        setc(g, hot ? col.fg : c, 1);
        g.set_line_width(2);
        g.arc(q.x, q.y, 5.5, 0, TAU);
        g.stroke();
    }

    // drawBadge(g, L, str, c): boxed label (MONO / L/R SWAP) at the top right.
    function drawBadge(g, L, str, c, col) {
        var x = L.w - 44, y = 8;
        setc(g, col.bg, 0.85);
        g.rectangle(x, y, 38, 13);
        g.fill();
        setc(g, c, 1);
        g.set_line_width(1);
        g.rectangle(x + 0.5, y + 0.5, 37, 12);
        g.stroke();
        text(g, str, x + 19, y + 9, str.length > 4 ? 7 : 8, c, 1, "center");
    }

    // drawBadges(g, L, scene, c, col): path name at the top right, MONO or L/R SWAP badge when it applies.
    function drawBadges(g, L, scene, c, col) {
        if (scene.mono) drawBadge(g, L, "MONO", col.accent, col);
        else if (scene.w < 0) drawBadge(g, L, "L/R SWAP", col.swap, col);
        text(g, scene.path === 1 ? "OUTPUT" : "INPUT", L.w - 6, 7, 8, col.fg, 0.5, "right");
    }

    // drawHandles(g, L, scene, col): the layer above the particles.
    function drawHandles(g, L, scene, col) {
        var c = scene.w < 0 ? col.swap : col.accent;
        var v = pan(scene.p, scene.w);
        if (!scene.mono) drawWhiskers(g, L, v.vL, v.vR, c, scene.hot, col);
        drawPoint(g, L, scene.p, c, scene.hot === "point", col);
        drawBadges(g, L, scene, c, col);
    }

    return { drawBase: drawBase, drawHandles: drawHandles };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
