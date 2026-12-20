/*
 handle_draw.js  --  draws the handles outside the scope rim: accent arc, whiskers, L / R tags and the position point

 WHAT   create(prims, pan) -> { draw(g, L, scene, col) }   (pan = pan_model.pan; modules do not require each other)
          L     arc_geom layout (handles sit on the handle arc L.rh, tags on L.tags)
          col   { bg, fg, accent, swap } = [r, g, b, a] theme colours
          scene { p, w, mono, hot }: position and width -1..1, whiskers + arc + tags hidden while mono, hot = the hovered or
                held handle ("point" | "whiskerL" | "whiskerR" | null), drawn in the fg colour
        A negative width (L / R swapped) draws the handles in the swap colour. All lines are thin (arc 1.5 px, whisker 1 px,
        point ring 1.2 px); the point and the whiskers sit on the frame OUTSIDE the rim, so particles on the rim stay visible.
 WHY    Drawn after the particles. The generous grab areas live in hit_test.js; what is drawn here is deliberately slim.
 API    module.exports = { create }. Draws only; no state, no Max calls besides the mgraphics context passed in.
*/

"use strict";

var TAU = Math.PI * 2;
var WHISKER_IN = 4;       // whisker reaches this far inside the handle arc, px
var WHISKER_OUT = 7.5;    // and this far outside it (up to the tag box)
var POINT_R = 3.5;        // radius of the point

// create(prims, pan): a drawer bound to the shared helpers and the pan model.
function create(prims, pan) {
    var setc = prims.setc, text = prims.text;

    // drawArc(g, L, vL, vR, c, col): the accent arc on the handle arc between the two whiskers.
    function drawArc(g, L, vL, vR, c, col) {
        var ta = Math.min(vL, vR) * L.span, tb = Math.max(vL, vR) * L.span;
        g.set_line_cap("butt");
        prims.arcLine(g, L.cx, L.cy, L.rh, ta, tb, 1.5, c, 1);
    }

    // drawWhisker(g, L, v, tagPt, ch, c, col): one thin whisker across the handle arc with its tag box and letter.
    function drawWhisker(g, L, v, tagPt, ch, c, col) {
        var t = v * L.span, s = Math.sin(t), co = Math.cos(t);
        prims.line(g, L.cx + (L.rh - WHISKER_IN) * s, L.cy - (L.rh - WHISKER_IN) * co,
                   L.cx + (L.rh + WHISKER_OUT) * s, L.cy - (L.rh + WHISKER_OUT) * co, 1, c, 1);
        prims.fillRect(g, tagPt.x - L.tag / 2, tagPt.y - L.tag / 2, L.tag, L.tag, c[0], c[1], c[2], c[3]);
        text(g, ch, tagPt.x, tagPt.y + 3, 9, col.bg, 1, "center");
    }

    // drawPoint(g, L, p, c, hot, col): the position point on the handle arc.
    function drawPoint(g, L, p, c, hot, col) {
        var q = L.handlePoint(p);
        setc(g, col.bg, 0.75);
        g.arc(q.x, q.y, POINT_R + 1.5, 0, TAU);
        g.fill();
        setc(g, col.fg, 1);
        g.arc(q.x, q.y, POINT_R, 0, TAU);
        g.fill();
        setc(g, hot ? col.fg : c, 1);
        g.set_line_width(1.2);
        g.arc(q.x, q.y, POINT_R, 0, TAU);
        g.stroke();
    }

    // draw(g, L, scene, col): the whole handle layer.
    function draw(g, L, scene, col) {
        var c = scene.w < 0 ? col.swap : col.accent;
        var v = pan(scene.p, scene.w), hot = scene.hot;
        if (!scene.mono) {
            var tg = L.tags(v.vL, v.vR);
            drawArc(g, L, v.vL, v.vR, c, col);
            drawWhisker(g, L, v.vL, tg.L, "L", hot === "whiskerL" ? col.fg : c, col);
            drawWhisker(g, L, v.vR, tg.R, "R", hot === "whiskerR" ? col.fg : c, col);
        }
        drawPoint(g, L, scene.p, c, hot === "point", col);
    }

    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
