/*
 overlay_draw.js  --  small overlays on the scope: band legend, MONO / L/R SWAP chips, Auto Gain button and the value readout

 WHAT   create({ primaries, format, agFormat }) -> { draw(g, L, scene, col) }
          primaries = [low, mid, high] Band Mix primaries ([r, g, b] 0..1), format(p, w) -> "2L · 25 %" and
          agFormat(on, db) -> "AG -1.8 dB" / "AUTO GAIN" (readout.js), all passed in because modules do not require each other
          scene { p, w, mono, hot, autoGain, gainDb, agHover, update }: position / width -1..1, mono flag, hot = hovered or
          held handle (or null), Auto Gain 0 / 1 and the applied dB, agHover = mouse over the button, update = 1 while a
          newer release exists
          col   { bg, fg, accent, swap, record } = [r, g, b, a] theme colours (record = the red of the update dot)
        readoutBox(g, L, scene) -> { x, y, w, h } of the readout plate, or null while scene.hot is not set
        Auto Gain button (rect L.agButton, directly under the L/R SWAP chip): On = plate filled in the accent colour with the
        text in the field background colour; Off = outline only (faint fg) with dim fg text; hover brightens the outline (On:
        a thin fg outline on the plate). Text is centred. A button, unlike the status chips, is the only thing that fills.
        Top left: the legend (red < 300, green 300-3k, blue > 3k Hz). Top right: the info icon (L.infoIcon: a disc in fg at
        low alpha with the i cut out, a record-coloured dot at its top right while scene.update is set) and, left of it,
        the chips (L.monoChip / L.swapChip);
        MONO lights in the accent colour while the input is mono, L/R SWAP in the swap colour while w < 0 and not mono
        (an outline plus the text; a dim chip is a faint fg plate with faint text). Readout: a small plate with the value
        text just inside the rim at the point's angle, only while scene.hot is set. Everything is low-key (fg at low alpha).
 WHY    The scope is the whole device UI; the status and the legend sit on it, the exact values appear on demand.
        The legend squares are Band Mix data colours (not theme tokens); everything else follows the theme.
 API    module.exports = { create }; the result has draw and readoutBox. Draws only; no state, no Max calls besides the mgraphics context passed in.
*/

"use strict";

var CHIP_H = 13;
var CHIP_Y = 4;          // legend baseline reference (chip row top)
var LEGEND = ["<300", "300-3k", ">3k Hz"];
var READ_BELOW = 14;     // readout centre this far inside the rim, px

// create(opts): an overlay drawer bound to the Band Mix primaries and the readout formatter.
function create(opts) {
    var prim = (opts && opts.primaries) || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    var format = (opts && opts.format) || function () { return ""; };
    var agFormat = (opts && opts.agFormat) || function () { return ""; };

    // text(g, str, x, y, c, a): 8 px text, baseline at y, left aligned, colour c with alpha multiplied by a.
    function text(g, str, x, y, c, a) {
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(8);
        g.set_source_rgba(c[0], c[1], c[2], c[3] * a);
        g.move_to(x, y);
        g.show_text(str);
    }

    // chip(g, R, str, on, c, col): one status chip in rect R; lit = dark plate + outline + text in colour c.
    function chip(g, R, str, on, c, col) {
        var f = col.fg, x = R.x, y = R.y, w = R.w;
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

    // button(g, B, s, col): the Auto Gain button in rect B = { x, y, w, h } for scene s.
    function button(g, B, s, col) {
        var f = col.fg, on = !!s.autoGain, str = agFormat(on, s.gainDb);
        if (on) {
            g.set_source_rgba(col.accent[0], col.accent[1], col.accent[2], col.accent[3]);
            g.rectangle(B.x, B.y, B.w, B.h);
            g.fill();
        }
        if (!on || s.agHover) {
            g.set_source_rgba(f[0], f[1], f[2], f[3] * (s.agHover ? (on ? 0.8 : 0.7) : 0.3));
            g.set_line_width(1);
            g.rectangle(B.x + 0.5, B.y + 0.5, B.w - 1, B.h - 1);
            g.stroke();
        }
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(8);
        var c = on ? col.bg : f;
        text(g, str, B.x + (B.w - g.text_measure(str)[0]) / 2, B.y + 9.5, c, on ? 1 : (s.agHover ? 0.8 : 0.5));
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

    // readoutBox(g, L, scene): rect of the readout plate (just inside the rim at the point's angle), null while not hot.
    function readoutBox(g, L, scene) {
        if (!scene || !scene.hot) return null;
        g.select_font_face("Ableton Sans Medium Regular");
        g.set_font_size(9);
        var pw = g.text_measure(format(scene.p, scene.w))[0] + 8;
        var q = L.polar(scene.p * L.span, L.rm - READ_BELOW);
        return { x: Math.max(2, Math.min(L.w - 2 - pw, q.x - pw / 2)), y: q.y - 7, w: pw, h: CHIP_H };
    }

    // readout(g, L, scene, col): value text on a dark plate just inside the rim at the point's angle.
    function readout(g, L, scene, col) {
        var str = format(scene.p, scene.w), B = readoutBox(g, L, scene);
        g.set_source_rgba(col.bg[0], col.bg[1], col.bg[2], col.bg[3] * 0.8);
        g.rectangle(B.x, B.y, B.w, B.h);
        g.fill();
        g.set_font_size(9);
        g.set_source_rgba(col.fg[0], col.fg[1], col.fg[2], col.fg[3] * 0.7);
        g.move_to(B.x + 4, B.y + 10);
        g.show_text(str);
    }

    // icon(g, R, update, col): the "i" in a disc (one path: the disc runs clockwise, the dot and the stem of the i
    // counter-clockwise, so the non-zero winding fill leaves them as holes) and the update dot at its top right.
    function icon(g, R, update, col) {
        var cx = R.x + R.w / 2, cy = R.y + R.h / 2, r = Math.min(R.w, R.h) / 2 - 0.5, ir = 0.8;
        var dotY = R.y + R.h * 0.30, y1 = R.y + R.h * 0.45, y2 = R.y + R.h * 0.80, f = col.fg;
        g.set_source_rgba(f[0], f[1], f[2], f[3] * 0.6);
        g.arc(cx, cy, r, 0, 2 * Math.PI);
        g.close_path();
        g.move_to(cx + ir, dotY);
        g.arc_negative(cx, dotY, ir, 0, -2 * Math.PI);
        g.close_path();
        g.move_to(cx + ir, y1);
        g.arc_negative(cx, y1, ir, 0, Math.PI);
        g.line_to(cx - ir, y2);
        g.arc_negative(cx, y2, ir, Math.PI, 0);
        g.close_path();
        g.fill();
        if (!update) return;
        var c = col.record || [1, 0.333, 0.349, 1];
        g.set_source_rgba(c[0], c[1], c[2], c[3]);
        g.arc(R.x + R.w - 2.5, R.y + 2.5, 2.5, 0, 2 * Math.PI);
        g.fill();
    }

    // draw(g, L, scene, col): legend, chips, Auto Gain button and (while a handle is hot) the readout.
    function draw(g, L, scene, col) {
        var s = scene || {};
        legend(g, CHIP_Y + 9.5, col);
        chip(g, L.monoChip, "MONO", !!s.mono, col.accent, col);
        chip(g, L.swapChip, "L/R SWAP", !s.mono && s.w < 0, col.swap, col);
        button(g, L.agButton, s, col);
        icon(g, L.infoIcon, !!s.update, col);
        if (s.hot) readout(g, L, s, col);
    }

    return { draw: draw, readoutBox: readoutBox };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
