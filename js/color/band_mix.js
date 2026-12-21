/*
 band_mix.js  --  Band Mix colour model: low / mid / high band energy -> particle colour

 WHAT   bandMix(eLow, eMid, eHigh, out) -> { r, g, b } (0..1). rgb = sum(E_i * primary_i), divided by the largest
        channel, so the strongest channel is always 1 and the colour depends on the band balance only, never on the
        level. Low only = warm red, mid only = green, high only = azure blue, low + high = pink, all equal = a light
        blue-white.
        Total energy at or below SILENCE (about -100 dB), or a non-finite input -> GREY (no balance to show).
        quantize(c, levels) snaps a channel to `levels` steps (the drawing layer uses 16 to keep a colour cache small).
 INPUT  e* = mean-square energy per band (E = RMS^2), bands split at 300 / 3000 Hz by the analysis.
 CREDIT model as in duckScope (spectral band-energy colour mode, re-implemented there and here, not copied).
 COLOUR The primaries are DATA colours (hue = frequency), not theme tokens: they encode the signal, not the UI. They are
        softened RGB with closer brightness than pure RGB (pure blue reads at 2.2:1 contrast on the dark field, this azure
        at about 6:1), so high-band content is as visible as low and mid. The theme only decides what they are drawn on (dark field, additive blending); the
        silence grey matches the neutral "no information" grey of the field.
 API    module.exports = { bandMix, quantize, PRIMARY_LOW, PRIMARY_MID, PRIMARY_HIGH, GREY, SILENCE }. Pure code.
*/

"use strict";

var PRIMARY_LOW = [1, 0.35, 0.3];    // warm red   #FF594D
var PRIMARY_MID = [0.29, 1, 0.42];   // green      #4AFF6B
var PRIMARY_HIGH = [0.3, 0.55, 1];   // azure blue #4D8CFF (pure blue is too dark on the scope background)
var GREY = 176 / 255;             // fallback for silence (#b0b0b0)
var SILENCE = 1e-10;              // total energy at or below this -> grey

// bandMix(eLow, eMid, eHigh, out): colour of one grain. Writes into `out` when given (no allocation), else returns a
// new object. Non-finite or silent input gives the grey fallback.
function bandMix(eLow, eMid, eHigh, out) {
    var c = out || { r: 0, g: 0, b: 0 };
    var r = eLow * PRIMARY_LOW[0] + eMid * PRIMARY_MID[0] + eHigh * PRIMARY_HIGH[0];
    var g = eLow * PRIMARY_LOW[1] + eMid * PRIMARY_MID[1] + eHigh * PRIMARY_HIGH[1];
    var b = eLow * PRIMARY_LOW[2] + eMid * PRIMARY_MID[2] + eHigh * PRIMARY_HIGH[2];
    var m = Math.max(r, g, b);
    if (!(m > SILENCE) || !isFinite(m) || r < 0 || g < 0 || b < 0) {
        c.r = c.g = c.b = GREY;
        return c;
    }
    c.r = r / m; c.g = g / m; c.b = b / m;
    return c;
}

// quantize(x, levels): x in 0..1 (clamped) snapped to `levels` equal steps (levels >= 2); 0 and 1 are kept.
function quantize(x, levels) {
    var v = x < 0 ? 0 : (x > 1 ? 1 : x);
    return Math.round(v * (levels - 1)) / (levels - 1);
}

if (typeof module !== "undefined") {
    module.exports = { bandMix: bandMix, quantize: quantize, PRIMARY_LOW: PRIMARY_LOW, PRIMARY_MID: PRIMARY_MID,
                       PRIMARY_HIGH: PRIMARY_HIGH, GREY: GREY, SILENCE: SILENCE };
}
