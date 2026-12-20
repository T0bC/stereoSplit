/*
 shape_editor_mouse.js  --  PATTERN (not wired): mouse editing of a curve (js/shape/shape_model.js) in a v8ui view

 WHAT   Press / drag / double-click handling for a point curve drawn over the view: press on a point drags it (x snapped to a
        grid unless Shift), press on a segment's bend handle bends it, Option + press on a segment bends it by dragging
        vertically, press on empty space adds a point, double-click deletes a point (or straightens a bend). Edits go
        through the pure functions of shape_model.js; the curve is rendered into a buffer for gen~ while dragging and
        emitted once on mouse-up.
 WHY    The mouse logic is small but easy to get wrong (drag state, commit on mouse-up, edge clamping). Generalised from
        the duck-shape editor of duckScope (names: duckDown / duckDrag -> editDown / editDrag).
 Verified in duckScope; not yet loaded in the template. Documentation only: copy into main_view.js, load
 js/shape/shape_model.js there (loadModule as mShape) and provide: `pts` (the points), `editOn` (editing enabled),
 `area(h)` (the curve area {top, h} in pixels), `renderCurve()` (write the buffer), `emitCurve()` (send the points out of
 outlet 0), `GRID` (snapX grid: divisions or an array, see shape_model.snapX).
 Message flow: press -> onclick(); drag -> ondrag(); the mouse-up arrives in ondrag with button 0 (commit).
*/

"use strict";

var pts = [[0, 0, 0], [1, 1, 0]];   // curve points [x, y, curve]
var editOn = 1;                     // 1 = editing enabled
var GRID = 16;                      // x snap: divisions or an array of allowed x values
var drag = null;                    // active drag: {mode: "point"|"curve"|"bend", idx, y0, c0, shift} or null
var edited = false;                 // the current drag changed something (commit emits only then)

// gainAt(y, a): value 0..1 for a mouse y in the area a (top = 1, bottom = 0)
function gainAt(y, a) {
    return Math.max(0, Math.min(1, 1 - (y - a.top) / a.h));
}

// editDrag(x, y, shift): apply the active drag at the mouse position (live buffer render).
function editDrag(x, y, shift) {
    var w = mgraphics.size[0], a = area(mgraphics.size[1]);
    if (drag.mode === "bend") {
        var q0 = pts[drag.idx], q1 = pts[drag.idx + 1];
        if (Math.abs(q1[1] - q0[1]) >= 0.01) mShape.setCurve(pts, drag.idx, mShape.solveCurve((gainAt(y, a) - q0[1]) / (q1[1] - q0[1])));
    } else if (drag.mode === "curve") {
        var up = (drag.y0 - y) / Math.max(20, a.h * 0.5);
        var p0 = pts[drag.idx], p1 = pts[drag.idx + 1];
        mShape.setCurve(pts, drag.idx, drag.c0 + (p1[1] >= p0[1] ? -up : up));
    } else {
        var nx = Math.max(0, Math.min(1, x / w));
        mShape.movePoint(pts, drag.idx, (shift || drag.shift) ? nx : mShape.snapX(nx, GRID), gainAt(y, a));
    }
    edited = true;
    renderCurve();
}

// editDown(x, y, shift, option): mouse down: start a point drag, a bend drag, a curve drag or add a point.
function editDown(x, y, shift, option) {
    var w = mgraphics.size[0], a = area(mgraphics.size[1]), ay = y - a.top;
    edited = false;
    var hi = mShape.hitPoint(pts, x, ay, w, a.h, 8);
    if (hi >= 0) { drag = { mode: "point", idx: hi, y0: y, c0: 0, shift: !!shift }; return; }
    var bi = mShape.hitHandle(pts, x, ay, w, a.h, 7);
    if (bi >= 0) { drag = { mode: "bend", idx: bi, y0: y, c0: pts[bi][2], shift: false }; return; }
    if (option) {
        var si = mShape.hitSegment(pts, x, ay, w, a.h, 8);
        if (si >= 0) { drag = { mode: "curve", idx: si, y0: y, c0: pts[si][2], shift: !!shift }; return; }
    }
    var nx = Math.max(0, Math.min(1, x / w));
    var ni = mShape.addPoint(pts, shift ? nx : mShape.snapX(nx, GRID), gainAt(y, a));
    if (ni < 0) return;
    drag = { mode: "point", idx: ni, y0: y, c0: 0, shift: !!shift };
    edited = true;
    renderCurve();
}

// onclick(x, y, but, cmd, shift, capslock, option): v8ui mouse press.
function onclick(x, y, but, cmd, shift, capslock, option) {
    if (editOn && modulesOk) { editDown(x, y, shift, option); mgraphics.redraw(); }
}

// ondrag(x, y, but, cmd, shift): v8ui drag; button 0 = mouse-up -> commit once (emit only if something changed).
function ondrag(x, y, but, cmd, shift) {
    if (editOn && modulesOk && drag) {
        if (but === 0) { drag = null; if (edited) emitCurve(); edited = false; }
        else editDrag(x, y, shift);
    }
    mgraphics.redraw();
}

// ondblclick(x, y): delete the point under the mouse (not the first / last), or straighten a bend, then emit.
function ondblclick(x, y) {
    if (!editOn || !modulesOk) return;
    var w = mgraphics.size[0], a = area(mgraphics.size[1]);
    var hi = mShape.hitPoint(pts, x, y - a.top, w, a.h, 8);
    var bi = hi >= 0 ? -1 : mShape.hitHandle(pts, x, y - a.top, w, a.h, 7);
    drag = null; edited = false;
    if (hi >= 0 && mShape.deletePoint(pts, hi)) { renderCurve(); emitCurve(); }
    else if (bi >= 0) { mShape.setCurve(pts, bi, 0); renderCurve(); emitCurve(); }
    mgraphics.redraw();
}
