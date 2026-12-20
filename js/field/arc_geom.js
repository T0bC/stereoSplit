/*
 arc_geom.js  --  geometry of the stage arc: a listener at the bottom centre looking up at a fan of positions

 WHAT   layout(w, h) -> { w, h, cx, cy, rm, r0, span, fieldPoint(), posAt() } for a canvas of w x h pixels.
          cx, cy   centre of the arc (listener), 12 px above the bottom edge
          rm, r0   rim radius (correlation +1) and inner radius (correlation -1, 16 % of the rim)
          span     half opening angle in radians (80 degrees): position -1 / +1 = hard L / R = the arc ends
        Angles are measured from straight up, positive to the right. Screen y points down.
        posToAngle(L, pos) / angleToPos(L, theta)   position -1..1 <-> angle (angleToPos clamps to the arc ends)
        corrToRadius(L, corr) / radiusToCorr(L, r)  correlation -1..1 <-> radius (both clamp)
        polarToXY(L, theta, r) / xyToPolar(L, x, y) -> { x, y } / { theta, r }
        fieldPoint(L, pos, corr) -> { x, y }; posAt(L, x, y) -> position -1..1 under a pixel
 WHY    The view draws and the mouse reads the same arc; one place defines how position and correlation map to pixels.
        The layout object also carries fieldPoint / posAt / radius(corr) as methods so modules that must not require each other can use it.
 API    module.exports = { layout, posToAngle, angleToPos, corrToRadius, radiusToCorr, polarToXY, xyToPolar, fieldPoint,
        posAt, SPAN }. Pure math, no Max or drawing calls.
*/

"use strict";

var SPAN = 80 * Math.PI / 180;   // half opening angle of the arc

// clamp(x, lo, hi): x limited to [lo, hi].
function clamp(x, lo, hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

// posToAngle(L, pos): position -1..1 -> angle in radians (0 = straight up, +span = hard right).
function posToAngle(L, pos) {
    return pos * L.span;
}

// angleToPos(L, theta): angle -> position, clamped to hard L / R at the arc ends.
function angleToPos(L, theta) {
    return clamp(theta / L.span, -1, 1);
}

// corrToRadius(L, corr): correlation -1..1 -> radius (+1 on the rim, -1 at the inner radius).
function corrToRadius(L, corr) {
    return L.r0 + (clamp(corr, -1, 1) + 1) / 2 * (L.rm - L.r0);
}

// radiusToCorr(L, r): radius -> correlation -1..1 (clamped).
function radiusToCorr(L, r) {
    return clamp((r - L.r0) / (L.rm - L.r0) * 2 - 1, -1, 1);
}

// polarToXY(L, theta, r): angle from straight up + radius around the centre -> pixel { x, y }.
function polarToXY(L, theta, r) {
    return { x: L.cx + r * Math.sin(theta), y: L.cy - r * Math.cos(theta) };
}

// xyToPolar(L, x, y): pixel -> { theta, r } around the centre (theta in -pi..pi, 0 = straight up).
function xyToPolar(L, x, y) {
    var dx = x - L.cx, dy = L.cy - y;
    return { theta: dx === 0 && dy === 0 ? 0 : Math.atan2(dx, dy), r: Math.sqrt(dx * dx + dy * dy) };
}

// fieldPoint(L, pos, corr): the pixel of a position / correlation pair (position on the arc, correlation as radius).
function fieldPoint(L, pos, corr) {
    return polarToXY(L, posToAngle(L, pos), corrToRadius(L, corr));
}

// posAt(L, x, y): position -1..1 of the angle under a pixel (radius ignored, clamped at the arc ends).
function posAt(L, x, y) {
    return angleToPos(L, xyToPolar(L, x, y).theta);
}

// layout(w, h): geometry of a w x h canvas; mirrors the proportions of the 360 x 169 device field.
function layout(w, h) {
    var rm = h - 12 - 22;
    var L = { w: w, h: h, cx: w / 2, cy: h - 12, rm: rm, r0: rm * 0.16, span: SPAN };
    L.fieldPoint = function (pos, corr) { return fieldPoint(L, pos, corr); };
    L.posAt = function (x, y) { return posAt(L, x, y); };
    L.radius = function (corr) { return corrToRadius(L, corr); };
    return L;
}

if (typeof module !== "undefined") {
    module.exports = {
        layout: layout, posToAngle: posToAngle, angleToPos: angleToPos, corrToRadius: corrToRadius,
        radiusToCorr: radiusToCorr, polarToXY: polarToXY, xyToPolar: xyToPolar, fieldPoint: fieldPoint, posAt: posAt, SPAN: SPAN
    };
}
