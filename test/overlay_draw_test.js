// overlay_draw_test.js - jsc unit test for js/field/overlay_draw.js (band legend, MONO / L/R SWAP chips, value readout on the scope)
// What: the legend lists the three Band Mix ranges with their data colours (top left), both chips are always drawn and light
//       only while active (top right, clear of the info icon corner), the readout appears only for a hovered / held handle.
// Why:  the scope is the whole device UI; status and values are small overlays on it.
// Run:  jsc test/mocks.js test/overlay_draw_test.js -- <project root>   (tools/run_tests.py does this). Prints "OVERLAY DRAW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// loadModule(path): evaluate a CommonJS-style module file and return its exports
function loadModule(path) {
    var m = { exports: {} };
    (new Function("module", "exports", read(path)))(m, m.exports);
    return m.exports;
}
var band = loadModule(ROOT + "js/color/band_mix.js");
var ro = loadModule(ROOT + "js/model/readout.js");
var geom = loadModule(ROOT + "js/field/arc_geom.js");
var view = loadModule(ROOT + "js/field/overlay_draw.js").create({ primaries: [band.PRIMARY_LOW, band.PRIMARY_MID, band.PRIMARY_HIGH], format: ro.format, agFormat: ro.autoGainText });
var L = geom.layout(392, 161);
var COL = { bg: [0.1, 0.1, 0.1, 1], fg: [0.8, 0.8, 0.8, 1], accent: [1, 0.5, 0, 1], swap: [0, 0.5, 1, 1], record: [1, 0.333, 0.349, 1] };
var B = L.agButton;

// draw(scene): recorded commands of one overlay paint
function draw(scene) { var g = makeCtx(392, 161); view.draw(g, L, scene, COL); return g.cmds; }
function texts(c) { return c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }); }
function used(c, rgb) { return c.some(function (l) { return l.indexOf("set_source_rgba " + rgb + " ") === 0; }); }
// scene(over): idle scene (not mono, positive width, nothing hot, Auto Gain Off) with overrides
function scene(over) { var s = { p: 0, w: 1, mono: false, hot: null, autoGain: 0, gainDb: 0, agHover: false }; for (var k in over) s[k] = over[k]; return s; }
// rects(cmds): [x, y, w, h] of every rectangle command
function rects(c) { return c.filter(function (l) { return l.indexOf("rectangle ") === 0; }).map(function (l) { return l.split(" ").slice(1).map(Number); }); }

var off = draw(scene({}));
check(texts(off).indexOf("MONO") >= 0 && texts(off).indexOf("L/R SWAP") >= 0, "both chips drawn while inactive: " + texts(off).join("|"));
check(!used(off, "1 0.5 0") && !used(off, "0 0.5 1"), "inactive chips use neither the accent nor the swap colour");
check(["<300", "300-3k", ">3k Hz"].every(function (t) { return texts(off).indexOf(t) >= 0; }), "legend ranges: " + texts(off).join("|"));
check(used(off, "1 0.35 0.3") && used(off, "0.29 1 0.42") && used(off, "0.3 0.55 1"), "legend squares in the Band Mix primaries");
check(texts(off).length === 6, "nothing else is written while idle (legend, chips, button; no readout): " + texts(off).join("|"));

// low-key overlay text: every fg-coloured text / plate has alpha <= 0.7
var fgAlpha = off.filter(function (l) { return l.indexOf("set_source_rgba 0.8 0.8 0.8 ") === 0; }).map(function (l) { return Number(l.split(" ")[4]); });
check(fgAlpha.length > 0 && Math.max.apply(null, fgAlpha) <= 0.7, "overlay in low alpha: " + fgAlpha.join(","));

var mono = draw(scene({ mono: true }));
check(used(mono, "1 0.5 0") && !used(mono, "0 0.5 1"), "MONO lit in the accent colour only");
var swap = draw(scene({ w: -0.5 }));
check(used(swap, "0 0.5 1") && !used(swap, "1 0.5 0"), "L/R SWAP lit in the swap colour only");
var both = draw(scene({ w: -0.5, mono: true }));
check(used(both, "1 0.5 0") && !used(both, "0 0.5 1"), "mono wins over swap (the whiskers are hidden)");

// positions: legend in the top left, chips in the top right, the info icon corner (right 28 px) free, all inside the canvas
var rs = rects(off);
var chips = rs.filter(function (r) { return r[2] > 20 && r[1] < 18; });
check(chips.length >= 2 && chips.every(function (r) { return r[0] + r[2] <= L.w - 20 && r[1] >= 0 && r[1] + r[3] <= 30; }), "chips in the top row, clear of the right corner: " + JSON.stringify(chips));
var squares = rs.filter(function (r) { return r[2] === 6 && r[3] === 6; });
check(squares.length === 3 && squares.every(function (r) { return r[0] < 120 && r[1] < 30; }), "legend squares at the top left: " + JSON.stringify(squares));

// Auto Gain button: under L/R SWAP, filled accent plate + dark text when On, outline + "AUTO GAIN" when Off
function btnRects(c) { return rects(c).filter(function (r) { return r[1] === B.y; }); }
check(texts(off).indexOf("AUTO GAIN") >= 0 && texts(off).indexOf("AG +0.0 dB") < 0, "Off: AUTO GAIN text");
check(!used(off, "1 0.5 0"), "Off: no accent plate");
var offOutline = off.some(function (l, i) { return l === "rectangle " + (B.x + 0.5) + " " + (B.y + 0.5) + " " + (B.w - 1) + " " + (B.h - 1) && off[i + 1] === "stroke"; });
check(offOutline, "Off: outlined plate (stroke), not filled");
check(!off.some(function (l, i) { return l === "rectangle " + B.x + " " + B.y + " " + B.w + " " + B.h && off[i + 1] === "fill"; }), "Off: no filled plate");
var on = draw(scene({ autoGain: 1, gainDb: -1.84 }));
check(texts(on).indexOf("AG -1.8 dB") >= 0 && texts(on).indexOf("AUTO GAIN") < 0, "On: AG text with the dB: " + texts(on).join("|"));
var fillAt = on.findIndex(function (l) { return l === "rectangle " + B.x + " " + B.y + " " + B.w + " " + B.h; });
check(fillAt > 0 && on[fillAt - 1] === "set_source_rgba 1 0.5 0 1" && on[fillAt + 1] === "fill", "On: plate filled in the accent colour");
var txtAt = on.findIndex(function (l) { return l === "show_text AG -1.8 dB"; });
check(txtAt > fillAt && on.slice(fillAt, txtAt).indexOf("set_source_rgba 0.1 0.1 0.1 1") >= 0, "On: text drawn after the plate in the dark (bg) colour");
check(btnRects(on).some(function (r) { return r[0] + r[2] === L.w - 24 && r[2] === B.w; }), "button aligned with the L/R SWAP right edge");
check(texts(draw(scene({ autoGain: 1, gainDb: 0.02 }))).indexOf("AG 0.0 dB") >= 0, "On, tiny dB: 0.0 dB");
check(texts(draw(scene({ autoGain: 1, gainDb: 6 }))).indexOf("AG +6.0 dB") >= 0, "On, +6 dB");
// text centred and inside the plate at the widest strings
["AG +6.0 dB", "AG -3.0 dB", "AUTO GAIN"].forEach(function (str) {
    var tw = makeCtx(1, 1).text_measure(str)[0];
    check(tw + 8 <= B.w, str + " fits the button (text " + tw + " px of " + B.w + ")");
});
var hov = draw(scene({ autoGain: 0, agHover: true })), hovOn = draw(scene({ autoGain: 1, agHover: true }));
check(hov.join("\n") !== off.join("\n") && hovOn.join("\n") !== on.join("\n"), "hover changes the picture (both states)");
check(texts(hov).length === texts(off).length, "hover adds no text");

// readout: only while a handle is hovered / held, near the point, formatted like the Live displays
var hot = draw(scene({ p: -0.04, w: 0.251, hot: "point" }));
check(texts(hot).indexOf(ro.format(-0.04, 0.251)) >= 0, "readout text while hot: " + texts(hot).join("|"));
check(texts(draw(scene({ p: 0.5, w: -0.5, hot: "whiskerL" }))).indexOf("25R \u00b7 -50 %") >= 0, "readout also for a whisker");
check(texts(draw(scene({ hot: null }))).indexOf(ro.format(0, 1)) < 0, "no readout while idle");
var hr = draw(scene({ p: 1, hot: "point" })), ht = texts(hr).indexOf(ro.format(1, 1));
check(ht >= 0, "readout at hard right");
var plate = rects(hr).filter(function (r) { return r[2] > 30 && r[1] > 30; })[0];
check(plate && plate[0] >= 0 && plate[0] + plate[2] <= L.w, "readout stays inside the canvas: " + JSON.stringify(plate));
var plateC = rects(draw(scene({ p: 0, hot: "point" }))).filter(function (r) { return r[2] > 30 && r[1] > 30; })[0];
check(plateC && Math.abs(plateC[0] + plateC[2] / 2 - L.cx) < 1 && plateC[1] + plateC[3] < L.cy - L.rm + 25, "readout sits just inside the rim at the point's angle: " + JSON.stringify(plateC));

// info icon in the top right corner (disc with the i cut out) + update dot only while update is set
var IC = L.infoIcon;
check(off.filter(function (l) { return l.indexOf("arc_negative ") === 0; }).length === 3, "icon: disc with the dot and the stem of the i cut out");
check(off.some(function (l) { return l === "arc " + (IC.x + IC.w / 2) + " " + (IC.y + IC.h / 2) + " " + (Math.min(IC.w, IC.h) / 2 - 0.5) + " 0 " + r6(2 * Math.PI); }), "icon disc centred in the icon rect");
check(!used(off, "1 0.333 0.349"), "no update dot without the update flag");
var withDot = draw(scene({ update: 1 }));
check(used(withDot, "1 0.333 0.349"), "update dot in the record colour");
check(withDot.some(function (l) { return l === "arc " + (IC.x + IC.w - 2.5) + " " + (IC.y + 2.5) + " 2.5 0 " + r6(2 * Math.PI); }), "update dot at the icon's top right");
check(!used(draw(scene({ update: 0 })), "1 0.333 0.349"), "update 0: no dot");
var iconFg = off.filter(function (l, i) { return l.indexOf("set_source_rgba 0.8 0.8 0.8 0.") === 0 && off[i + 1] && off[i + 1].indexOf("arc ") === 0; });
check(iconFg.length >= 1, "icon uses the control foreground token at low alpha");
// chips are drawn at the layout rects
check(rects(off).some(function (r) { return r[0] === L.monoChip.x && r[1] === L.monoChip.y && r[2] === L.monoChip.w; }) && rects(off).some(function (r) { return r[0] === L.swapChip.x && r[2] === L.swapChip.w; }), "chips drawn at L.monoChip / L.swapChip");

// readoutBox: the readout plate rect, for the tooltip to stay clear of it
var rb = view.readoutBox(makeCtx(392, 161), L, scene({ p: 0, hot: "point" }));
var plateB = rects(draw(scene({ p: 0, hot: "point" }))).filter(function (r) { return r[2] > 30 && r[1] > 30; })[0];
check(rb && plateB && rb.x === plateB[0] && rb.y === plateB[1] && rb.w === plateB[2] && rb.h === plateB[3], "readoutBox = the drawn readout plate: " + JSON.stringify(rb) + " " + JSON.stringify(plateB));
check(view.readoutBox(makeCtx(392, 161), L, scene({ hot: null })) === null, "no readout box while idle");

var threw = null;
try { var g = makeCtx(10, 10); view.draw(g, geom.layout(10, 10), scene({ mono: true, w: -1, hot: "point" }), COL); view.draw(g, L, undefined, COL); } catch (e) { threw = String(e); }
check(threw === null, "tiny canvas / missing scene do not throw: " + threw);

if (fails.length) {
    print("OVERLAY DRAW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("overlay draw test failed");
}
print("OVERLAY DRAW TEST OK (" + nChecks + " checks)");
