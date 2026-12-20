/*
 placeholder.js  --  minimal themed view: a filled background with the device name centred

 WHAT   draw(g, w, h, bg, fg): fills the view with the background colour and writes "stereoSplit" in the middle in
        the foreground colour. Colours are [r, g, b, a] taken from Live theme tokens by main_view.js.
 WHY    Keeps the device showing something valid in Live while the real view is not built yet; all drawing stays out
        of main_view.js. Factory pattern create(prims), like the other view modules.
 API    module.exports = { create(prims) -> { draw(g, w, h, bg, fg) } }
*/

"use strict";

var NAME = "stereoSplit";
var FONT = "Ableton Sans Medium Regular";
var SIZE = 12;

// create(prims): view object bound to the shared drawing helpers.
function create(prims) {
    // draw(g, w, h, bg, fg): background rectangle, then the device name centred.
    function draw(g, w, h, bg, fg) {
        prims.fillRect(g, 0, 0, w, h, bg[0], bg[1], bg[2], bg[3]);
        g.select_font_face(FONT);
        g.set_font_size(SIZE);
        var tw = g.text_measure(NAME)[0];
        g.set_source_rgba(fg[0], fg[1], fg[2], fg[3]);
        g.move_to(Math.round((w - tw) / 2), Math.round(h / 2 + SIZE / 3));
        g.show_text(NAME);
    }
    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
