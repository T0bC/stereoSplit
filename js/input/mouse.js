/*
 mouse.js  --  state machine that turns mouse events in the stage-arc field into new position p and width w

 WHAT   create(hit) -> machine. hit = the hit test (hit_test.js hit), passed in because modules do not require each other.
        The controls ("agButton", "monoChip", "swapChip", "infoIcon" from the hit test) are no handles: press, drag, wheel and
        double click on them change nothing.
        Every method returns the new { p, w } (both -1..1, the parameter domain; the caller scales to Position / Width) or
        null when nothing changed.
          down(x, y, mods, L, state)  press; L = arc_geom layout, state = { p, w, monoHidden }, mods = { alt }
              point or empty field: grab the point and move p to the angle under the mouse (w kept)
              a whisker: grab it, no value change yet.  Outside the canvas: nothing is grabbed
          drag(x, y, mods)    point: p follows the angle (clamped to hard L / R, w kept)
              whisker, default: both whiskers move symmetrically, p stays, w = p - pan (L) or pan - p (R), clamped
              whisker with Alt: only that whisker moves, the other stays put (p and w both change); Alt is read on every move
              dragging a whisker past the other / past p makes w negative = L/R swap
          up()                release
          wheel(dy)           dy > 0 = wheel up = wider, by dy * WHEEL_STEP, clamped to -1..1; symmetric (p kept);
              only while the point is held, otherwise null (scrolling over the device by accident changes nothing)
          dblclick(x, y, L, state)  on the point: p = 0; on a whisker: w = 1; on empty field: p = 0 and w = 1
          held()              "point" | "whiskerL" | "whiskerR" | null, for highlighting
        WHEEL_STEP = 0.10 per unit of dy: one notch (dy 1) changes the width by 10 %.
 HELPER wheelDelta(args) -> vertical wheel amount from the arguments of the v8ui onwheel handler: the 10th argument when
        there are 10 or more (the 8 mouse arguments first, then dx, dy), else the 4th (x, y, dx, dy); 0 when missing.
 WHY    The only place where mouse gestures become parameter values; kept free of Max calls so it can be unit-tested.
 API    module.exports = { create, wheelDelta, WHEEL_STEP }. Pure logic, no Max or drawing calls.
*/

"use strict";

var WHEEL_STEP = 0.1;

// clamp1(v): v limited to -1..1.
function clamp1(v) {
    return v < -1 ? -1 : (v > 1 ? 1 : v);
}

// wheelDelta(args): vertical wheel amount out of the onwheel arguments (layout unknown: both forms are accepted).
function wheelDelta(args) {
    var a = Array.prototype.slice.call(args);
    var d = a.length >= 10 ? a[9] : a[3];
    return typeof d === "number" && isFinite(d) ? d : 0;
}

// isControl(h): true for the hit targets that are controls, not handles or field.
function isControl(h) {
    return h === "agButton" || h === "monoChip" || h === "swapChip" || h === "infoIcon";
}

// create(hit): a new mouse state machine (see the header for the methods).
function create(hit) {
    var kind = null;   // what is held: "point" | "whiskerL" | "whiskerR" | null
    var L = null;      // layout of the current drag
    var cur = { p: 0, w: 1 };

    // result(): copy of the current values for the caller.
    function result() {
        return { p: cur.p, w: cur.w };
    }

    // dragWhisker(pan, alt): move the held whisker to pan (see header for the two modes).
    function dragWhisker(pan, alt) {
        var left = kind === "whiskerL";
        if (alt) {
            // the other whisker stays: its pan is fixed, p is the middle and w half the distance
            var other = clamp1(left ? cur.p + cur.w : cur.p - cur.w);
            cur.p = clamp1((pan + other) / 2);
            cur.w = clamp1(left ? (other - pan) / 2 : (pan - other) / 2);
        } else {
            cur.w = clamp1(left ? cur.p - pan : pan - cur.p);
        }
    }

    // down(x, y, mods, layout, state): press, see header.
    function down(x, y, mods, layout, state) {
        kind = null;
        var h = hit(layout, state, x, y);
        if (h === "none" || isControl(h)) return null;
        L = layout;
        cur = { p: state.p, w: state.w };
        if (h === "whiskerL" || h === "whiskerR") { kind = h; return null; }
        kind = "point";
        cur.p = clamp1(L.posAt(x, y));
        return result();
    }

    // drag(x, y, mods): mouse moved with the button held, see header.
    function drag(x, y, mods) {
        if (kind === null) return null;
        var pan = L.posAt(x, y);
        if (kind === "point") cur.p = clamp1(pan);
        else dragWhisker(pan, !!(mods && mods.alt));
        return result();
    }

    // up(): release the drag. Always null (no value change).
    function up() {
        kind = null;
        return null;
    }

    // wheel(dy): widen / narrow symmetrically while the point is held, see header.
    function wheel(dy) {
        if (kind !== "point") return null;
        cur.w = clamp1(cur.w + dy * WHEEL_STEP);
        return result();
    }

    // dblclick(x, y, layout, state): reset what is under the mouse, see header.
    function dblclick(x, y, layout, state) {
        var h = hit(layout, state, x, y);
        if (h === "none" || isControl(h)) return null;
        if (h === "point") return { p: 0, w: state.w };
        if (h === "whiskerL" || h === "whiskerR") return { p: state.p, w: 1 };
        return { p: 0, w: 1 };
    }

    // held(): what is held right now.
    function held() {
        return kind;
    }

    return { down: down, drag: drag, up: up, wheel: wheel, dblclick: dblclick, held: held };
}

if (typeof module !== "undefined") {
    module.exports = { create: create, wheelDelta: wheelDelta, WHEEL_STEP: WHEEL_STEP };
}
