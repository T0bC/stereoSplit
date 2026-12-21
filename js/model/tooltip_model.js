/*
 tooltip_model.js  --  when the tooltip is visible: after the mouse rests on a target, never while a button is down

 WHAT   create(opts) -> { move(target, x, y), press(), leave(), tick(dt), state() }
          move(target, x, y)  the mouse moved (no button) over target; target null = nothing to show. Restarts the delay.
          press()             a button went down: hidden until the next move
          leave()             the mouse left the view: hidden until the next move
          tick(dt)            dt ms passed (one frame of the redraw loop; bad values are ignored); true when the tooltip
                              has just appeared (the view needs a repaint)
          state()             null, or { target, x, y } once the mouse has rested DELAY_MS on the target
        opts.delayMs overrides DELAY_MS (400 ms).
 WHY    Timing counts the frames of the existing redraw loop (no timers), so the tooltip needs no extra Max object.
 API    module.exports = { create, DELAY_MS }. Pure logic, no Max or drawing calls.
*/

"use strict";

var DELAY_MS = 400;

// create(opts): a tooltip timing state, hidden at the start.
function create(opts) {
    var delay = (opts && typeof opts.delayMs === "number") ? opts.delayMs : DELAY_MS;
    var cur = null;       // { target, x, y } the mouse rests on, null = hidden / nothing
    var waited = 0;       // ms since the last movement

    // move(target, x, y): restart the delay on the new position.
    function move(target, x, y) {
        cur = target ? { target: target, x: x, y: y } : null;
        waited = 0;
    }

    // press(): hide until the next move.
    function press() {
        cur = null;
    }

    // leave(): hide until the next move.
    function leave() {
        cur = null;
    }

    // tick(dt): time passes; true when the visible tooltip changed (it just appeared).
    function tick(dt) {
        var before = state() !== null;
        if (typeof dt === "number" && dt > 0 && isFinite(dt)) waited += dt;
        return !before && state() !== null;
    }

    // state(): the tooltip to show now, or null.
    function state() {
        return (cur && waited >= delay) ? { target: cur.target, x: cur.x, y: cur.y } : null;
    }

    return { move: move, press: press, leave: leave, tick: tick, state: state };
}

if (typeof module !== "undefined") {
    module.exports = { create: create, DELAY_MS: DELAY_MS };
}
