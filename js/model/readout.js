/*
 readout.js  --  value readout text for the position point and the whiskers: "2L · 25 %"

 WHAT   panText(p)     position -1..1 in Live's pan style: "C", "1L".."50L", "1R".."50R" (half a step rounds up)
        widthText(w)   width -1..1 as integer percent with sign ("25 %", "-50 %"; negative = L/R swapped, never "-0 %")
        format(p, w)   both joined by a middle dot (U+00B7, written as an escape so the file stays ASCII): "2L · 25 %"
        Values past the ends clamp; NaN reads as centre / 0 %.
 WHY    The scope has no Position / Width fields; the exact values appear as text while a handle is hovered or dragged and
        must read like the Live parameter displays.
 API    module.exports = { panText, widthText, format }. Pure formatting, no Max or drawing calls.
*/

"use strict";

var SEP = " \u00b7 ";

// clamp1(v): v limited to -1..1, NaN -> 0.
function clamp1(v) {
    if (!(v === v)) return 0;
    return v < -1 ? -1 : (v > 1 ? 1 : v);
}

// panText(p): Live pan display of position p (-1..1).
function panText(p) {
    var n = Math.round(Math.abs(clamp1(p)) * 50);
    if (n === 0) return "C";
    return n + (p < 0 ? "L" : "R");
}

// widthText(w): width w (-1..1) as integer percent.
function widthText(w) {
    var n = Math.round(clamp1(w) * 100);
    return (n === 0 ? 0 : n) + " %";
}

// format(p, w): "<position> · <width>".
function format(p, w) {
    return panText(p) + SEP + widthText(w);
}

if (typeof module !== "undefined") {
    module.exports = { panText: panText, widthText: widthText, format: format };
}
