// tooltip_model_test.js - jsc unit test for js/model/tooltip_model.js (when the tooltip shows: delay, move, press, leave)
// What: shown after the delay without movement, reset by movement, hidden while a button is down and after leaving, no
//       tooltip for a target without a tip.
// Why:  the tooltip must not flicker while the mouse travels and must not cover the value readout while dragging.
// Run:  jsc test/tooltip_model_test.js -- <project root>   (tools/run_tests.py does this). Prints "TOOLTIP MODEL TEST OK".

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
var tm = loadModule(ROOT + "js/model/tooltip_model.js");

check(tm.DELAY_MS === 400, "delay 400 ms");
var t = tm.create();
check(t.state() === null, "nothing before any hover");
t.move("point", 10, 20);
t.tick(100);
check(t.state() === null, "not yet after 100 ms");
t.tick(299);
check(t.state() === null, "not yet after 399 ms");
t.tick(1);
var s = t.state();
check(s && s.target === "point" && s.x === 10 && s.y === 20, "shown after 400 ms with target and pointer: " + JSON.stringify(s));
t.move("point", 11, 20);
check(t.state() === null, "any movement hides it");
t.tick(400);
check(t.state() !== null && t.state().x === 11, "shown again 400 ms after the last movement");
t.move("whiskerL", 11, 20);
check(t.state() === null, "a new target restarts the delay");
t.tick(400);
check(t.state().target === "whiskerL", "new target shown");
t.press();
check(t.state() === null, "press hides it");
t.tick(1000);
check(t.state() === null, "stays hidden while pressed (no move events during a drag)");
t.move("point", 5, 5);
t.tick(400);
check(t.state() !== null, "a move after the release brings it back");
t.leave();
t.tick(1000);
check(t.state() === null, "leave hides it for good");
t.move(null, 5, 5);
t.tick(1000);
check(t.state() === null, "a target without a tip never shows");
var t2 = tm.create({ delayMs: 100 });
t2.move("field", 1, 2); t2.tick(100);
check(t2.state() !== null, "custom delay");
t2.tick(-50); t2.tick(NaN);
check(t2.state() !== null, "bad dt ignored");

// tick() returns true only when the visible tooltip changed (it appears), so an idle view needs no repaint
var t3 = tm.create();
check(t3.tick(100) === false, "tick without a target: false");
t3.move("point", 1, 1);
check(t3.tick(100) === false && t3.tick(299) === false, "waiting: false");
check(t3.tick(1) === true, "the tick that reaches the delay: true");
check(t3.tick(100) === false, "already visible: false");
t3.press();
check(t3.tick(100) === false, "hidden: false");
t3.move(null, 1, 1);
check(t3.tick(1000) === false, "target without a tip: false");

if (fails.length) {
    print("TOOLTIP MODEL TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("tooltip model test failed");
}
print("TOOLTIP MODEL TEST OK (" + nChecks + " checks)");
