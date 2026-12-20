// help_text_test.js - jsc unit test for js/model/help_text.js (hover help: tooltip line + Info View title / text per target)
// What: every target has its exact approved strings, the info icon tip follows the update flag, unknown targets fall back.
// Why:  the same strings feed the tooltip and Live's Info View; a typo here is user-visible in two places.
// Run:  jsc test/help_text_test.js -- <project root>   (tools/run_tests.py does this). Prints "HELP TEXT TEST OK".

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
var ht = loadModule(ROOT + "js/model/help_text.js");
var M = "\u00b7", PM = "\u00b1", MINUS = "\u2212";

var EXPECT = {
    none: [null, "stereoSplit", "Places the left and right channels in the stereo field. Drag the point to move the image, drag a whisker to set the width. The particles show the output: left / right = where it sits, distance from the centre = correlation, colour = low / mid / high. Hover anything for help."],
    point: ["Drag: position " + M + " Wheel while held: width", "Position", "Where the stereo image sits, from 50L to 50R. Drag to move both channels together. Hold the point and turn the mouse wheel to widen or narrow (10 % per notch). Double-click: centre."],
    whiskerL: ["Left channel " + M + " drag: width", "Width (left channel)", "Where the left input channel is panned. Drag to change the width on both sides; hold Alt to move only this channel. Drag past the other whisker to swap left and right. Double-click: 100 %."],
    whiskerR: ["Right channel " + M + " drag: width", "Width (right channel)", "Where the right input channel is panned. Drag to change the width on both sides; hold Alt to move only this channel. Drag past the other whisker to swap left and right. Double-click: 100 %."],
    agButton: ["Auto Gain: click on / off", "Auto Gain", "Keeps the loudness steady while Position and Width change, so comparing settings is fair. The number is the gain applied right now (at most " + PM + "6 dB). Click to switch on or off."],
    monoChip: ["Input is mono", "MONO", "Lights when the left and right input are (almost) the same. Width then changes nothing you can hear; only Position moves the sound."],
    swapChip: ["Left and right swapped", "L/R SWAP", "Lights while Width is negative: the left input plays on the right and the right input on the left."],
    field: ["Correlation: +1 mono " + M + " 0 wide " + M + " " + MINUS + "1 cancels in mono", "Stereo field", "Each particle is a short slice of the output. Left / right = where it sits. Distance from the centre = correlation: +1 at the rim = mono or focused, 0 = wide or unrelated, " + MINUS + "1 at the centre = anti-phase, which cancels when summed to mono. Particles below 0 warn of mono problems. Colour: red below 300 Hz, green 300 Hz to 3 kHz, blue above 3 kHz."],
    infoIcon: ["About stereoSplit", "About stereoSplit", "Opens the stereoSplit page in your browser. When a newer release is available the icon shows a dot and a click opens the releases page instead."]
};
Object.keys(EXPECT).forEach(function (k) {
    var h = ht.get(k, 0), e = EXPECT[k];
    check(h.tip === e[0], k + " tip: " + h.tip);
    check(h.title === e[1], k + " title: " + h.title);
    check(h.text === e[2], k + " text: " + h.text);
});
check(ht.get("infoIcon", 1).tip === "New version available" && ht.get("infoIcon", 1).title === "About stereoSplit", "info icon tip while an update exists");
check(ht.get("point", 1).tip === ht.get("point", 0).tip, "the update flag changes only the icon");
check(ht.get("bogus", 0).title === "stereoSplit" && ht.get(undefined, 0).tip === null, "unknown target falls back to the generic text");
check(ht.TARGETS.length === 9 && ht.TARGETS.indexOf("infoIcon") >= 0, "TARGETS lists the nine targets");

if (fails.length) {
    print("HELP TEXT TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("help text test failed");
}
print("HELP TEXT TEST OK (" + nChecks + " checks)");
