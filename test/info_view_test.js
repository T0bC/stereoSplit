// info_view_test.js - jsc unit test for js/input/info_view.js (writes the hovered element's help into Live's Info View)
// What: annotation_name + annotation are set through the box only when the key changes; no box = no-op.
// Why:  Info View shows the box attributes live while hovering; sending them every mouse move would flood the patch.
// Run:  jsc test/info_view_test.js -- <project root>   (tools/run_tests.py does this). Prints "INFO VIEW TEST OK".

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
var iv = loadModule(ROOT + "js/input/info_view.js");

var sent = [];
var box = { message: function () { sent.push(Array.prototype.join.call(arguments, "|")); } };
var v = iv.create(box);
v.show("point", "Position", "text A");
check(sent.join(";") === "annotation_name|Position;annotation|text A", "first show sends title and text: " + sent.join(";"));
v.show("point", "Position", "text A");
v.show("point", "Position", "text A");
check(sent.length === 2, "same key again sends nothing");
v.show("field", "Stereo field", "text B");
check(sent.length === 4 && sent[3] === "annotation|text B", "a new key sends again");
v.show("infoIcon", "About", "text C"); v.show("infoIcon", "About", "text D");
check(sent.length === 6, "same key with different text (state change is the caller's key) still sends nothing: " + sent.length);
var v2 = iv.create(null), threw = null;
try { v2.show("point", "a", "b"); v2.show("none", "c", "d"); } catch (e) { threw = String(e); }
check(threw === null, "no box: no-op, no exception: " + threw);
var v3 = iv.create({});
try { v3.show("point", "a", "b"); } catch (e) { threw = String(e); }
check(threw === null, "box without message(): no-op");

if (fails.length) {
    print("INFO VIEW TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("info view test failed");
}
print("INFO VIEW TEST OK (" + nChecks + " checks)");
