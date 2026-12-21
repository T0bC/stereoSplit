// hover_help_test.js - jsc unit test for js/input/hover_help.js (hovered element -> Info View text + tooltip)
// What: hover writes the element's help to the Info View writer and restarts the tooltip delay, targets without a tip never
//       get a tooltip, leave writes the general help, press hides, the tooltip carries the update-dependent text.
// Why:  the glue decides what the user sees on hover; the parts it calls are tested on their own.
// Run:  jsc test/hover_help_test.js -- <project root>   (tools/run_tests.py does this). Prints "HOVER HELP TEST OK".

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
var hh = loadModule(ROOT + "js/input/hover_help.js");
var help = loadModule(ROOT + "js/model/help_text.js");
var tm = loadModule(ROOT + "js/model/tooltip_model.js");
var iv = loadModule(ROOT + "js/input/info_view.js");

var sent = [], upd = 0;
var h = hh.create({ help: help.get, update: function () { return upd; }, info: iv.create({ message: function (k, v) { sent.push(k + "=" + v.substr(0, 12)); } }), tip: tm.create() });

h.hover("point", 10, 20);
check(sent.join("|") === "annotation_name=Position|annotation=Where the st", "hover writes title and text: " + sent.join("|"));
h.hover("point", 12, 20);
check(sent.length === 2, "moving inside one element writes nothing more");
check(h.tooltip() === null, "no tooltip right away");
h.tick(400);
var t = h.tooltip();
check(t && t.text === help.get("point", 0).tip && t.x === 12 && t.y === 20 && t.target === "point", "tooltip after the delay: " + JSON.stringify(t));
h.press();
check(h.tooltip() === null, "press hides the tooltip");
h.hover("infoIcon", 5, 5); h.tick(400);
check(h.tooltip().text === "About stereoSplit", "icon tip");
upd = 1;
check(h.tooltip().text === "New version available", "icon tip follows the update flag");
h.hover("none", 1, 1); h.tick(1000);
check(h.tooltip() === null, "target without a tip: never a tooltip");
h.hover("point", 1, 1);
sent = [];
h.leave();
check(sent.join("|").indexOf("annotation_name=stereoSplit") === 0 && h.tooltip() === null, "leave writes the general help and hides: " + sent.join("|"));
h.leave();
check(sent.length === 2, "leave twice writes once");

// tick(dt) passes the tooltip's "visible tooltip changed" flag on
h.hover("point", 3, 3);
check(h.tick(100) === false && h.tick(300) === true && h.tick(10) === false, "tick returns true when the tooltip appears");

if (fails.length) {
    print("HOVER HELP TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("hover help test failed");
}
print("HOVER HELP TEST OK (" + nChecks + " checks)");
