/*
 hit_test.js  --  what is under the mouse in the stage-arc field: a control, the point, a whisker, empty field or nothing

 WHAT   hit(L, state, x, y) -> "agButton" | "monoChip" | "swapChip" | "infoIcon" | "point" | "whiskerL" | "whiskerR" |
          "field" | "none"
          L      layout from arc_geom (needs L.w, L.h, L.handlePoint, L.tags and L.agButton)
          state  { p, w, monoHidden }: position and width -1..1; the point and the whiskers sit on the handle arc, the
                 whiskers at the channel pans vL = clamp(p - w) and vR = clamp(p + w) (crossed when w < 0);
                 monoHidden = the whiskers and their tags are not shown
          "none" = the pixel is outside the canvas, "field" = inside it but on no handle,
          "agButton" / "monoChip" / "swapChip" / "infoIcon" = inside that layout rect (L.agButton ...); these are tested
          first, so nothing under them can be grabbed.
        Grab radii in px: WHISKER_R 10 (disc around a whisker), POINT_R 8 (disc around the point), POINT_CORE 4,
        OVERLAP 6 (whisker closer to the point than this counts as sitting on it), TAG_HIT 7 (half edge of the grab box
        around an L / R tag centre). A pixel that is on no handle but inside a tag box grabs that whisker (the nearer tag
        when the boxes overlap).
        Priority: a lone whisker in reach wins over the field. Two whiskers in reach: the nearer one; when they are equally
        near (both on the same spot) the pointer side decides, the whisker with the smaller pan on the left.
        Whisker and point both in reach: if the whisker is OVERLAP or more away from the point, the nearer of the two wins;
        otherwise the inner POINT_CORE disc is the point and the rest of the point disc the whisker.
 WHY    Handles overlap at width 0 and near the centre; fixed rules keep the right handle under the mouse.
 API    module.exports = { hit, WHISKER_R, POINT_R, POINT_CORE, OVERLAP }. Pure math, no Max or drawing calls.
*/

"use strict";

var WHISKER_R = 10;
var POINT_R = 8;
var POINT_CORE = 4;
var OVERLAP = 6;
var TAG_HIT = 7;
var CONTROLS = ["agButton", "monoChip", "swapChip", "infoIcon"];   // layout rects that are controls, tested before the handles
var TIE = 0.5;   // two whisker distances closer than this count as equal

// clamp1(v): v limited to hard left / right.
function clamp1(v) {
    return v < -1 ? -1 : (v > 1 ? 1 : v);
}

// dist(a, x, y): distance from pixel a = { x, y } to (x, y).
function dist(a, x, y) {
    return Math.sqrt((x - a.x) * (x - a.x) + (y - a.y) * (y - a.y));
}

// whiskerCands(L, state, pt, x, y): the visible whiskers within WHISKER_R of (x, y) as { id, d, pan, apart } (apart =
// distance to the point pt); none when the whiskers are hidden.
function whiskerCands(L, state, pt, x, y) {
    var out = [];
    if (state.monoHidden) return out;
    [["whiskerL", clamp1(state.p - state.w)], ["whiskerR", clamp1(state.p + state.w)]].forEach(function (a) {
        var c = L.handlePoint(a[1]), d = dist(c, x, y);
        if (d <= WHISKER_R) out.push({ id: a[0], d: d, pan: a[1], apart: dist(c, pt.x, pt.y) });
    });
    return out;
}

// pickWhisker(cands, x, ptx): the whisker that wins among the candidates (nearest; on a tie the pointer side decides).
function pickWhisker(cands, x, ptx) {
    if (cands.length === 0) return null;
    if (cands.length === 1) return cands[0];
    var a = cands[0], b = cands[1];
    if (Math.abs(a.d - b.d) < TIE) {
        var lo = a.pan <= b.pan ? a : b, hi = lo === a ? b : a;
        return x < ptx ? lo : hi;
    }
    return a.d < b.d ? a : b;
}

// tagHit(L, state, x, y): "whiskerL" / "whiskerR" when (x, y) is inside a tag box, else null.
function tagHit(L, state, x, y) {
    if (state.monoHidden) return null;
    var t = L.tags(clamp1(state.p - state.w), clamp1(state.p + state.w)), best = null, bestD = 1e9;
    [["whiskerL", t.L], ["whiskerR", t.R]].forEach(function (a) {
        var d = dist(a[1], x, y);
        if (Math.abs(x - a[1].x) <= TAG_HIT && Math.abs(y - a[1].y) <= TAG_HIT && d < bestD) { best = a[0]; bestD = d; }
    });
    return best;
}

// controlAt(L, x, y): "agButton" / "monoChip" / "swapChip" / "infoIcon" when (x, y) is inside that rect, else null.
function controlAt(L, x, y) {
    for (var i = 0; i < CONTROLS.length; i++) {
        var b = L[CONTROLS[i]];
        if (b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return CONTROLS[i];
    }
    return null;
}

// hit(L, state, x, y): the target under pixel (x, y), see the header.
function hit(L, state, x, y) {
    if (x < 0 || y < 0 || x > L.w || y > L.h) return "none";
    var c = controlAt(L, x, y);
    if (c) return c;
    var pt = L.handlePoint(state.p);
    var dP = dist(pt, x, y);
    var best = pickWhisker(whiskerCands(L, state, pt, x, y), x, pt.x);
    if (best && dP <= POINT_R) {
        if (best.apart >= OVERLAP) return best.d < dP ? best.id : "point";
        return dP <= POINT_CORE ? "point" : best.id;
    }
    if (best) return best.id;
    if (dP <= POINT_R) return "point";
    return tagHit(L, state, x, y) || "field";
}

if (typeof module !== "undefined") {
    module.exports = { hit: hit, WHISKER_R: WHISKER_R, POINT_R: POINT_R, POINT_CORE: POINT_CORE, OVERLAP: OVERLAP, TAG_HIT: TAG_HIT };
}
