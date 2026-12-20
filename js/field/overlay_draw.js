/*
 overlay_draw.js  --  small overlays on the scope: band legend, MONO / L/R SWAP chips and the value readout

 WHAT   create({ primaries, format }) -> { draw(g, L, scene, col) }
          primaries = [low, mid, high] Band Mix primaries ([r, g, b] 0..1) and format(p, w) -> "2L · 25 %" (readout.js),
          both passed in because modules do not require each other
          scene { p, w, mono, hot }: position / width -1..1, mono flag, hot = hovered or held handle (or null)
          col   { bg, fg, accent, swap } = [r, g, b, a] theme colours
        Top left: the legend (red < 300, green 300-3k, blue > 3k Hz). Top right, left of the info icon corner: the chips;
        MONO lights in the accent colour while the input is mono, L/R SWAP in the swap colour while w < 0 and not mono
        (an outline plus the text; a dim chip is a faint fg plate with faint text). Readout: a small plate with the value
        text just inside the rim at the point's angle, only while scene.hot is set. Everything is low-key (fg at low alpha).
 WHY    The scope is the whole device UI; the status and the legend sit on it, the exact values appear on demand.
        The legend squares are Band Mix data colours (not theme tokens); everything else follows the theme.
 API    module.exports = { create }. Draws only; no state, no Max calls besides the mgraphics context passed in.
*/

"use strict";

var CHIP_H = 13;
var CHIP_Y = 4;
var ICON_ROOM = 24;      // free strip at the right edge (the info icon sits there), px
var LEGEND = ["<300", "300-3k", ">3k Hz"];
var READ_BELOW = 14;     // readout centre this far inside the rim, px

// create(opts): an overlay drawer bound to the Band Mix primaries and the readout formatter.
function create(opts) {
    var prim = (opts && opts.primaries) || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    var format = (opts && opts.format) || function () { return ""; };

    // text(g, str, x, y, c, a): 8 px text, baseline at y, left aligned, colour c with alpha multiplied by a.
    function text(g, str, x, y, c, a) {
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(8);
        g.set_source_rgba(c[0], c[1], c[2], c[3] * a);
        g.move_to(x, y);
        g.show_text(str);
    }

    // chip(g, x, y, w, str, on, c, col): one status chip; lit = dark plate + outline + text in colour c.
    function chip(g, x, y, w, str, on, c, col) {
        var f = col.fg;
        g.set_source_rgba(on ? col.bg[0] : f[0], on ? col.bg[1] : f[1], on ? col.bg[2] : f[2], on ? col.bg[3] : f[3] * 0.12);
        g.rectangle(x, y, w, CHIP_H);
        g.fill();
        if (on) {
            g.set_source_rgba(c[0], c[1], c[2], c[3]);
            g.set_line_width(1);
            g.rectangle(x + 0.5, y + 0.5, w - 1, CHIP_H - 1);
            g.stroke();
        }
        text(g, str, x + 5, y + 9.5, on ? c : f, on ? 1 : 0.4);
    }

    // legend(g, y, col): coloured squares with their frequency ranges, left to right from x = 6.
    function legend(g, y, col) {
        var x = 6;
        for (var i = 0; i < LEGEND.length; i++) {
            g.set_source_rgba(prim[i][0], prim[i][1], prim[i][2], 1);
            g.rectangle(x, y - 6, 6, 6);
            g.fill();
            text(g, LEGEND[i], x + 9, y, col.fg, 0.55);
            x += 9 + g.text_measure(LEGEND[i])[0] + 8;
        }
    }

    // readout(g, L, scene, col): value text on a dark plate just inside the rim at the point's angle.
    function readout(g, L, scene, col) {
        var str = format(scene.p, scene.w);
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(9);
        var pw = g.text_measure(str)[0] + 8;
        var q = L.polar(scene.p * L.span, L.rm - READ_BELOW);
        var x = Math.max(2, Math.min(L.w - 2 - pw, q.x - pw / 2));
        g.set_source_rgba(col.bg[0], col.bg[1], col.bg[2], col.bg[3] * 0.8);
        g.rectangle(x, q.y - 7, pw, CHIP_H);
        g.fill();
        g.set_font_size(9);
        g.set_source_rgba(col.fg[0], col.fg[1], col.fg[2], col.fg[3] * 0.7);
        g.move_to(x + 4, q.y + 3);
        g.show_text(str);
    }

    // draw(g, L, scene, col): legend, chips and (while a handle is hot) the readout.
    function draw(g, L, scene, col) {
        var s = scene || {};
        legend(g, CHIP_Y + 9.5, col);
        var right = L.w - ICON_ROOM;
        chip(g, right - 52 - 3 - 36, CHIP_Y, 36, "MONO", !!s.mono, col.accent, col);
        chip(g, right - 52, CHIP_Y, 52, "L/R SWAP", !s.mono && s.w < 0, col.swap, col);
        if (s.hot) readout(g, L, s, col);
    }

    return { draw: draw };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
