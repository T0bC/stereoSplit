/*
 help_text.js  --  the hover help of every element of the scope: tooltip line, Info View title and text

 WHAT   get(target, update) -> { tip, title, text }
          target  "none" | "point" | "whiskerL" | "whiskerR" | "agButton" | "monoChip" | "swapChip" | "field" | "infoIcon"
                  (the hit_test targets; anything else gives the generic "none" help)
          update  1 while a newer release exists: the info icon's tip then reads "New version available"
          tip     one line for the tooltip next to the pointer (null = no tooltip)
          title / text  Live's Info View (annotation_name / annotation)
        TARGETS lists the known targets.
 WHY    One place for every user-visible help string, so the tooltip and the Info View always say the same thing.
        Glyphs are written as escapes: middle dot \u00b7, plus-minus \u00b1, minus sign \u2212.
 API    module.exports = { get, TARGETS }. Pure data, no Max or drawing calls.
*/

"use strict";

var DOT = " \u00b7 ";
var WHISKER = "Drag to change the width on both sides; hold Alt to move only this channel. Drag past the other whisker to swap left and right. Double-click: 100 %.";

var HELP = {
    none: { tip: null, title: "stereoSplit", text: "Places the left and right channels in the stereo field. Drag the point to move the image, drag a whisker to set the width. The particles show the output: left / right = where it sits, distance from the centre = correlation, colour = low / mid / high. Hover anything for help." },
    point: { tip: "Drag: position" + DOT + "Wheel while held: width", title: "Position", text: "Where the stereo image sits, from 50L to 50R. Drag to move both channels together. Hold the point and turn the mouse wheel to widen or narrow (10 % per notch). Double-click: centre." },
    whiskerL: { tip: "Left channel" + DOT + "drag: width", title: "Width (left channel)", text: "Where the left input channel is panned. " + WHISKER },
    whiskerR: { tip: "Right channel" + DOT + "drag: width", title: "Width (right channel)", text: "Where the right input channel is panned. " + WHISKER },
    agButton: { tip: "Auto Gain: click on / off", title: "Auto Gain", text: "Keeps the loudness steady while Position and Width change, so comparing settings is fair. The number is the gain applied right now (at most \u00b16 dB). Click to switch on or off." },
    monoChip: { tip: "Input is mono", title: "MONO", text: "Lights when the left and right input are (almost) the same. Width then changes nothing you can hear; only Position moves the sound." },
    swapChip: { tip: "Left and right swapped", title: "L/R SWAP", text: "Lights while Width is negative: the left input plays on the right and the right input on the left." },
    field: { tip: "Correlation: +1 mono" + DOT + "0 wide" + DOT + "\u22121 cancels in mono", title: "Stereo field", text: "Each particle is a short slice of the output. Left / right = where it sits. Distance from the centre = correlation: +1 at the rim = mono or focused, 0 = wide or unrelated, \u22121 at the centre = anti-phase, which cancels when summed to mono. Particles below 0 warn of mono problems. Colour: red below 300 Hz, green 300 Hz to 3 kHz, blue above 3 kHz." },
    infoIcon: { tip: "About stereoSplit", title: "About stereoSplit", text: "Opens the stereoSplit page in your browser. When a newer release is available the icon shows a dot and a click opens the releases page instead." }
};
var TARGETS = Object.keys(HELP);

// get(target, update): the help entry of a target (a copy); the info icon's tip follows the update flag.
function get(target, update) {
    var h = HELP.hasOwnProperty(target) ? HELP[target] : HELP.none;
    var tip = (target === "infoIcon" && update) ? "New version available" : h.tip;
    return { tip: tip, title: h.title, text: h.text };
}

if (typeof module !== "undefined") {
    module.exports = { get: get, TARGETS: TARGETS };
}
