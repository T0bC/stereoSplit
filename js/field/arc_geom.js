/*
 arc_geom.js  --  geometry of the stage arc: a listener at the bottom centre looking up at a fan of positions

 WHAT   layout(w, h) -> { w, h, cx, cy, rm, r0, span, fieldPoint(), posAt() } for a canvas of w x h pixels.
          cx, cy   centre of the arc (listener), 12 px above the bottom edge
          rm, r0   rim radius (correlation +1) and inner radius (correlation -1, 16 % of the rim)
          tag      edge of an L / R tag box (TAG)
          rh       handle radius = rm + 8: the position point and the whiskers sit on this arc, outside the scope, so
                   particles on the rim are never covered; the L / R tag boxes sit TAG_OFF further out
          span     half opening angle in radians (80 degrees): position -1 / +1 = hard L / R = the arc ends
        Angles are measured from straight up, positive to the right. Screen y points down.
        posToAngle(L, pos) / angleToPos(L, theta)   position -1..1 <-> angle (angleToPos clamps to the arc ends)
        corrToRadius(L, corr) / radiusToCorr(L, r)  correlation -1..1 <-> radius (both clamp)
        polarToXY(L, theta, r) / xyToPolar(L, x, y) -> { x, y } / { theta, r }
        fieldPoint(L, pos, corr) -> { x, y }; posAt(L, x, y) -> position -1..1 under a pixel
        L.chipRight = w - 24 (right edge of the top-right chips, the info icon corner is free) and
        L.agButton = { x, y, w, h } (the Auto Gain button: 60 x 13 px, right edge at chipRight, 20 px from the top = directly
        under the L/R SWAP chip)
        L.monoChip / L.swapChip = { x, y, w, h } (the status chips, 13 px high at y 4, MONO 36 px wide, 3 px left of
        L/R SWAP 52 px wide, which ends at chipRight) and L.infoIcon = { x, y, w, h } (12 x 12 at y 4, right edge 4 px inside
        the canvas); drawing and hit test read these same rects
        handlePoint(L, pos) -> { x, y } on the handle arc; tags(L, vL, vR) -> { L: {x, y}, R: {x, y} } centres of the L / R
        tag boxes (TAG px square, moved 14 px apart sideways while the whiskers are closer than 0.3 rad)
 WHY    The view draws and the mouse reads the same arc; one place defines how position and correlation map to pixels.
        The layout object also carries fieldPoint / handlePoint / tags / polar(theta, r) / posAt / radius(corr) as methods so modules that must not require each other can use it.
 API    module.exports = { layout, posToAngle, angleToPos, corrToRadius, radiusToCorr, polarToXY, xyToPolar, fieldPoint,
        posAt, handlePoint, tags, SPAN, TAG, TAG_OFF, HANDLE_GAP }. Pure math, no Max or drawing calls.
*/

"use strict";

var SPAN = 80 * Math.PI / 180;   // half opening angle of the arc
var HANDLE_GAP = 8;              // handle arc radius minus rim radius, px
var TAG = 11;                    // edge of an L / R tag box, px
var TAG_OFF = 13;                // tag centre radius minus handle radius, px
var TAG_STEP = 7;                // sideways shift of a tag while the whiskers are close, px
var TAG_NEAR = 0.3;              // whiskers closer than this (radians) count as close
var ICON_ROOM = 24;              // free strip at the right edge for the info icon, px
var AG_Y = 20;                   // top of the Auto Gain button: chip top 4 + chip height 13 + 3 gap
var AG_W = 60;                   // button width, px (fits "AG -3.0 dB" at the chip font)
var AG_H = 13;                   // button height = chip height
var CHIP_Y = 4;                  // top of the status chips and the info icon
var SWAP_W = 52;                 // L/R SWAP chip width, px
var MONO_W = 36;                 // MONO chip width, px
var CHIP_GAP = 3;                // gap between the two chips, px
var ICON = 12;                   // info icon edge, px
var ICON_MARGIN = 4;             // info icon distance from the right edge, px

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

// handlePoint(L, pos): the pixel of a position on the handle arc (radius rh).
function handlePoint(L, pos) {
    return polarToXY(L, posToAngle(L, pos), L.rh);
}

// tags(L, vL, vR): centres of the L / R tag boxes for the channel pans vL / vR; close whiskers push their tags apart.
function tags(L, vL, vR) {
    var tl = vL * L.span, tr = vR * L.span;
    var near = Math.abs(tl - tr) < TAG_NEAR, leftIsL = tl <= tr;
    // one(t, left): tag centre radially outside angle t, shifted sideways (left < 0) when the whiskers are close
    function one(t, left) {
        var o = near ? (left ? -TAG_STEP : TAG_STEP) : 0;
        var q = polarToXY(L, t, L.rh + TAG_OFF);
        return { x: q.x + o * Math.cos(t), y: q.y + o * Math.sin(t) };
    }
    return { L: one(tl, leftIsL), R: one(tr, !leftIsL) };
}

// layout(w, h): geometry of a w x h canvas; the handle arc and the tags fit inside the height.
function layout(w, h) {
    var rm = h - 12 - Math.ceil(TAG_OFF + TAG / 2) - HANDLE_GAP;
    var L = { w: w, h: h, cx: w / 2, cy: h - 12, rm: rm, rh: rm + HANDLE_GAP, tag: TAG, r0: rm * 0.16, span: SPAN };
    L.chipRight = w - ICON_ROOM;
    L.agButton = { x: L.chipRight - AG_W, y: AG_Y, w: AG_W, h: AG_H };
    L.swapChip = { x: L.chipRight - SWAP_W, y: CHIP_Y, w: SWAP_W, h: AG_H };
    L.monoChip = { x: L.chipRight - SWAP_W - CHIP_GAP - MONO_W, y: CHIP_Y, w: MONO_W, h: AG_H };
    L.infoIcon = { x: w - ICON_MARGIN - ICON, y: CHIP_Y, w: ICON, h: ICON };
    L.fieldPoint = function (pos, corr) { return fieldPoint(L, pos, corr); };
    L.polar = function (theta, r) { return polarToXY(L, theta, r); };
    L.handlePoint = function (pos) { return handlePoint(L, pos); };
    L.tags = function (vL, vR) { return tags(L, vL, vR); };
    L.posAt = function (x, y) { return posAt(L, x, y); };
    L.radius = function (corr) { return corrToRadius(L, corr); };
    return L;
}

if (typeof module !== "undefined") {
    module.exports = {
        layout: layout, posToAngle: posToAngle, angleToPos: angleToPos, corrToRadius: corrToRadius,
        radiusToCorr: radiusToCorr, polarToXY: polarToXY, xyToPolar: xyToPolar, fieldPoint: fieldPoint, posAt: posAt,
        handlePoint: handlePoint, tags: tags, SPAN: SPAN, TAG: TAG, TAG_OFF: TAG_OFF, HANDLE_GAP: HANDLE_GAP
    };
}
