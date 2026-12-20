/*
 gestures.js  --  glue between the v8ui mouse events and the mouse state machine: values out, hover state

 WHAT   create(deps) -> { down, drag, dblclick, idle, idleOut, wheel, held, hot }
          deps = { mouse, hit, layout, state, monoHidden, send, redraw }
            mouse       machine from mouse.js (down / drag / up / wheel / dblclick / held)
            hit         hit_test.hit (hover highlight)           layout()      current arc_geom layout
            state       the view's { p, w } (-1..1); changed values are written into it
            monoHidden() true while the whiskers are hidden        send(name, v) "position" -50..50 / "width" -100..100 %
            redraw()    repaint request
          down(x, y, alt)  drag(x, y, button, alt) (button 0 = release)  dblclick(x, y)  wheel(delta)
          idle(x, y) / idleOut()  hover highlight of the point or a whisker while no button is down
          held()  what the mouse holds ("point" | "whiskerL" | "whiskerR" | null)
          hot()   the held or hovered handle (null if none): the handle drawn highlighted + the value readout
 WHY    main_view.js only wires Max handlers; this module owns what a gesture does to the state and to the parameters.
 API    module.exports = { create }. No Max calls: everything goes through deps.
*/

"use strict";

// create(deps): a gesture glue bound to the machine, hit test and the view state.
function create(deps) {
    var hover = null;   // handle under the mouse while no button is down

    // view(): what the machine and the hit test need to know.
    function view() {
        return { p: deps.state.p, w: deps.state.w, monoHidden: deps.monoHidden() };
    }

    // apply(res): take new { p, w } from the machine; changed values go out to the parameters.
    function apply(res) {
        if (!res) return;
        var s = deps.state;
        if (res.p !== s.p) { s.p = res.p; deps.send("position", res.p * 50); }
        if (res.w !== s.w) { s.w = res.w; deps.send("width", res.w * 100); }
    }

    // down(x, y, alt): press; grabs the point or a whisker (also by its L / R tag).
    function down(x, y, alt) {
        apply(deps.mouse.down(x, y, { alt: !!alt }, deps.layout(), view()));
        hover = null;
        deps.redraw();
    }

    // drag(x, y, button, alt): move with the button held; button 0 = release.
    function drag(x, y, button, alt) {
        if (!button) deps.mouse.up();
        else apply(deps.mouse.drag(x, y, { alt: !!alt }));
        deps.redraw();
    }

    // dblclick(x, y): reset what is under the mouse (point: centre, whisker: full width, field: both).
    function dblclick(x, y) {
        apply(deps.mouse.dblclick(x, y, deps.layout(), view()));
        deps.mouse.up();
        deps.redraw();
    }

    // idle(x, y): mouse over the view without a button: remember the handle under it.
    function idle(x, y) {
        var h = deps.hit(deps.layout(), view(), x, y);
        h = (h === "field" || h === "none") ? null : h;
        if (h !== hover) { hover = h; deps.redraw(); }
    }

    // idleOut(): the mouse left the view.
    function idleOut() {
        hover = null;
        deps.redraw();
    }

    // wheel(delta): widens / narrows only while the point is held (the machine decides).
    function wheel(delta) {
        apply(deps.mouse.wheel(delta));
        deps.redraw();
    }

    // held(): what the mouse holds.
    function held() {
        return deps.mouse.held();
    }

    // hot(): the held or hovered handle.
    function hot() {
        return deps.mouse.held() || hover;
    }

    return { down: down, drag: drag, dblclick: dblclick, idle: idle, idleOut: idleOut, wheel: wheel, held: held, hot: hot };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
