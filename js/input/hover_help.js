/*
 hover_help.js  --  ties the hovered element to its help: Info View text + tooltip

 WHAT   create(deps) -> { hover(target, x, y), leave(), press(), tick(dt), tooltip() }
          deps = { help, update, info, tip }
            help(target, update) -> { tip, title, text }   (help_text.js get)
            update()             1 while a newer release exists
            info                 info_view.js writer: show(key, title, text)
            tip                  tooltip_model.js state: move / press / leave / tick / state
          hover(target, x, y)  the mouse moved over the view without a button: Info View gets the target's help (only on a
                               change, by info), the tooltip delay restarts (targets without a tip never show one)
          leave()              the mouse left: Info View shows the general help ("none"), the tooltip hides
          press()              a button went down: the tooltip hides
          tick(dt)             dt ms passed (one frame); true when the tooltip just appeared
          tooltip()            { text, target, x, y } to draw now, or null
 WHY    One place decides what the hover shows; the model, the Live glue and the drawing stay in their own modules.
 API    module.exports = { create }. No Max calls: everything goes through deps.
*/

"use strict";

// create(deps): a hover help bound to the help texts, the Info View writer and the tooltip timing.
function create(deps) {
    // hover(target, x, y): Info View text + tooltip timing for the target under the mouse.
    function hover(target, x, y) {
        var h = deps.help(target, deps.update());
        deps.info.show(target, h.title, h.text);
        deps.tip.move(h.tip ? target : null, x, y);
    }

    // leave(): general help in the Info View, no tooltip.
    function leave() {
        var h = deps.help("none", deps.update());
        deps.info.show("none", h.title, h.text);
        deps.tip.leave();
    }

    // press(): hide the tooltip.
    function press() {
        deps.tip.press();
    }

    // tick(dt): time passes; true when the tooltip just appeared.
    function tick(dt) {
        return deps.tip.tick(dt) === true;
    }

    // tooltip(): the tooltip to draw now or null.
    function tooltip() {
        var s = deps.tip.state();
        return s ? { text: deps.help(s.target, deps.update()).tip, target: s.target, x: s.x, y: s.y } : null;
    }

    return { hover: hover, leave: leave, press: press, tick: tick, tooltip: tooltip };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
