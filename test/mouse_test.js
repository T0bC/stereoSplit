// mouse_test.js - jsc unit test for js/input/mouse.js (mouse events -> new position p and width w)
// What: grabbing the point / a whisker / empty field, dragging with clamping, Alt = one whisker only, whiskers crossing into
//       swap, wheel width only while the point is held, double-click reset, mono (hidden whiskers).
// Why:  this machine is the only place that turns mouse gestures into parameter values; each gesture must behave as designed.
// Run:  jsc test/mouse_test.js -- <project root>   (tools/run_tests.py does this). Prints "MOUSE TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
// near(a, b, tol): |a - b| <= tol
function near(a, b, tol) { return Math.abs(a - b) <= tol; }
// loadModule(path): evaluate a CommonJS-style module file and return its exports
function loadModule(path) {
    var m = { exports: {} };
    (new Function("module", "exports", read(path)))(m, m.exports);
    return m.exports;
}

var geom = loadModule(ROOT + "js/field/arc_geom.js");
var ht = loadModule(ROOT + "js/field/hit_test.js");
var mouse = loadModule(ROOT + "js/input/mouse.js");
var L = geom.layout(360, 169);
var NOALT = { alt: false }, ALT = { alt: true };

// st(p, w, mono): a state; pos(pos, corr): pixel of a position; on(m, pos): event at a position on the rim
function st(p, w, mono) { return { p: p, w: w, monoHidden: !!mono }; }
function pos(v, c) { return L.fieldPoint(v, c === undefined ? 1 : c); }
// grab(m, state, v, mods): press at position v on the rim
function grab(m, state, v, mods) { var q = pos(v); return m.down(q.x, q.y, mods || NOALT, L, state); }
// move(m, v, mods): drag to position v on the rim
function move(m, v, mods) { var q = pos(v); return m.drag(q.x, q.y, mods || NOALT); }

check(typeof mouse.create === "function", "create() exported");
check(mouse.WHEEL_STEP === 0.1, "WHEEL_STEP = 0.1 (one notch = 10 % width): " + mouse.WHEEL_STEP);
var m = mouse.create(ht.hit);
["down", "drag", "up", "wheel", "dblclick", "held"].forEach(function (n) { check(typeof m[n] === "function", n + " method"); });

// --- the Auto Gain button is no handle: press grabs nothing, double click resets nothing
var BT = L.agButton;
var mb = mouse.create(ht.hit);
check(mb.down(BT.x + 5, BT.y + 5, NOALT, L, st(0.3, 0.5)) === null && mb.held() === null, "press on the button: nothing grabbed, no value");
check(mb.drag(BT.x - 40, BT.y + 60, NOALT) === null && mb.wheel(1) === null, "drag / wheel after a button press change nothing");
check(mb.dblclick(BT.x + 5, BT.y + 5, L, st(0.3, 0.5)) === null, "double click on the button resets nothing");

// --- chips and the info icon are no handles either
["monoChip", "swapChip", "infoIcon"].forEach(function (k) {
    var R = L[k], mc = mouse.create(ht.hit);
    check(mc.down(R.x + 3, R.y + 3, NOALT, L, st(0.3, 0.5)) === null && mc.held() === null, k + ": press grabs nothing and moves nothing");
    check(mc.dblclick(R.x + 3, R.y + 3, L, st(0.3, 0.5)) === null, k + ": double click resets nothing");
});

// --- idle machine does nothing
check(m.held() === null, "nothing held at the start");
check(m.drag(100, 50, NOALT) === null, "drag without down: no change");
check(m.wheel(1) === null, "wheel without a held point: no change");
check(m.up() === null, "up without down: no change");

// --- point: down moves p to the angle under the mouse, w stays; drag follows; clamped at hard L / R
var s0 = st(0, 0.4);
var r = grab(m, st(0.1, 0.4), 0.1);
check(m.held() === "point" && near(r.p, 0.1, 1e-9) && r.w === 0.4, "press on the point: p at the pointer, w kept");
r = move(m, 0.6);
check(near(r.p, 0.6, 1e-9) && r.w === 0.4, "drag the point: p follows, w kept");
r = move(m, -0.35);
check(near(r.p, -0.35, 1e-9) && r.w === 0.4, "drag the point left");
var far = m.drag(L.cx + 400, L.cy, NOALT);
check(far.p === 1 && far.w === 0.4, "drag far right: p clamped to 1");
far = m.drag(L.cx - 400, L.cy, NOALT);
check(far.p === -1, "drag far left: p clamped to -1");
check(m.up() === null && m.held() === null, "up ends the drag");
check(m.drag(100, 50, NOALT) === null, "no drag after up");
check(s0.p === 0 && s0.w === 0.4, "the state passed to down is not modified");
var sCopy = st(0.1, 0.4);
grab(m, sCopy, 0.3);
move(m, 0.5);
check(sCopy.p === 0.1 && sCopy.w === 0.4, "dragging does not modify the state passed to down");
m.up();

// --- click on empty field grabs the point and moves it to that angle
var e = m.down(pos(0.5, 0).x, pos(0.5, 0).y, NOALT, L, st(-0.6, 0.3));
check(m.held() === "point" && near(e.p, 0.5, 1e-9) && e.w === 0.3, "click on empty field: point jumps to the angle");
m.up();
check(m.down(-5, 50, NOALT, L, st(0, 1)) === null && m.held() === null, "press outside the canvas: nothing");

// --- whisker drag, default: both whiskers move symmetrically (p stays, w changes)
var s = st(0.2, 0.3);   // vL = -0.1, vR = 0.5
check(grab(m, s, -0.1) === null && m.held() === "whiskerL", "press on whisker L: held, no value change yet");
r = move(m, -0.4);
check(near(r.p, 0.2, 1e-12) && near(r.w, 0.6, 1e-9), "whisker L to -0.4: p stays, w = p - pan = 0.6");
r = move(m, 0.2);
check(near(r.p, 0.2, 1e-12) && near(r.w, 0, 1e-9), "whisker L onto p: width 0 (mono)");
r = move(m, 0.7);
check(near(r.p, 0.2, 1e-12) && near(r.w, -0.5, 1e-9), "whisker L past p: crossed, w negative (swap)");
r = m.drag(L.cx - 400, L.cy, NOALT);
check(near(r.w, 1, 1e-9), "whisker L far left: w clamps to 1");
r = m.drag(L.cx + 400, L.cy, NOALT);
check(near(r.w, -0.8, 1e-9), "whisker L far right: pan clamps to hard R, w = 0.2 - 1");
m.up();
grab(m, s, 0.5);
check(m.held() === "whiskerR", "press on whisker R");
r = move(m, 0.9);
check(near(r.p, 0.2, 1e-12) && near(r.w, 0.7, 1e-9), "whisker R to 0.9: w = pan - p = 0.7");
r = move(m, -0.3);
check(near(r.p, 0.2, 1e-12) && near(r.w, -0.5, 1e-9), "whisker R across p: swap");
m.up();

// --- Alt: only the dragged whisker moves, the other stays put (p and w both change)
grab(m, s, -0.1, ALT);
r = move(m, -0.5, ALT);
check(near(r.p - r.w, -0.5, 1e-9) && near(r.p + r.w, 0.5, 1e-9), "Alt on whisker L: vL = -0.5, vR stays 0.5");
check(near(r.p, 0, 1e-9) && near(r.w, 0.5, 1e-9), "Alt on whisker L: p = 0, w = 0.5");
r = move(m, 0.9, ALT);
check(near(r.p, 0.7, 1e-9) && near(r.w, -0.2, 1e-9), "Alt: L dragged past the fixed R: swap, p = 0.7, w = -0.2");
check(near(Math.min(1, Math.max(-1, r.p - r.w)), 0.9, 1e-9) && near(r.p + r.w, 0.5, 1e-9), "Alt after crossing: vL = 0.9, vR = 0.5");
m.up();
grab(m, s, 0.5, ALT);
r = move(m, 0.9, ALT);
check(near(r.p - r.w, -0.1, 1e-9) && near(r.p + r.w, 0.9, 1e-9), "Alt on whisker R: vR = 0.9, vL stays -0.1");
r = move(m, -0.6, ALT);
check(near(r.p - r.w, -0.1, 1e-9) && near(r.p + r.w, -0.6, 1e-9) && r.w < 0, "Alt: R past the fixed L: swap");
m.up();
// Alt works from the clamped whisker (vR = 1 although p + w = 1.3)
grab(m, st(0.8, 0.5), 0.3, ALT);
r = move(m, 0, ALT);
check(near(r.p - r.w, 0, 1e-9) && near(r.p + r.w, 1, 1e-9), "Alt with a clamped other whisker keeps it at hard right");
m.up();
// Alt can change in the middle of a drag
grab(m, s, -0.1);
r = move(m, -0.4, NOALT);
r = move(m, -0.6, ALT);
check(near(r.p - r.w, -0.6, 1e-9) && near(r.p + r.w, 0.8, 1e-9), "switching Alt mid-drag: the other whisker stays where it was (0.8)");
m.up();

// --- wheel: widens / narrows symmetrically only while the point is held
grab(m, st(0.1, 0.2), 0.1);
r = m.wheel(2);
check(near(r.w, 0.2 + 2 * mouse.WHEEL_STEP, 1e-12) && r.p !== undefined && near(r.p, 0.1, 1e-9), "wheel up while the point is held: wider, p kept");
r = m.wheel(-3);
check(near(r.w, 0.2 + 2 * mouse.WHEEL_STEP - 3 * mouse.WHEEL_STEP, 1e-12), "wheel down: narrower");
r = m.wheel(1000);
check(r.w === 1, "wheel clamps at w = 1");
r = m.wheel(-1000);
check(r.w === -1, "wheel clamps at w = -1");
r = move(m, 0.3);
check(r.w === -1 && near(r.p, 0.3, 1e-9), "drag after wheel keeps the wheel width");
m.up();
check(m.wheel(1) === null, "wheel after release: no change");
grab(m, s, -0.1);
check(m.wheel(1) === null, "wheel while a whisker is held: no change");
m.up();
m.down(-5, 50, NOALT, L, s);
check(m.wheel(1) === null, "wheel after a press outside the canvas: no change");
grab(m, st(0, 0.5), 0);
check(m.wheel(0) !== null && m.wheel(0).w === 0.5, "wheel with dy = 0 changes nothing");
m.up();

// --- double click: point -> p = 0; whisker -> w = 1; empty field -> both reset; outside -> nothing
function dbl(state, v, c) { var q = pos(v, c); return m.dblclick(q.x, q.y, L, state); }
r = dbl(st(0.4, 0.3), 0.4);
check(r.p === 0 && near(r.w, 0.3, 1e-12), "double click on the point: p = 0, w kept");
r = dbl(st(0.4, 0.3), 0.7);
check(r.w === 1 && near(r.p, 0.4, 1e-12), "double click on whisker R: w = 1, p kept");
r = dbl(st(0.4, 0.3), 0.1);
check(r.w === 1 && near(r.p, 0.4, 1e-12), "double click on whisker L: w = 1");
r = dbl(st(0.4, -0.3), 0.7);
check(r.w === 1, "double click on a crossed whisker: w = 1 (back to normal)");
r = dbl(st(0.4, 0.3), -0.8, 0);
check(r.p === 0 && r.w === 1, "double click on empty field: p = 0, w = 1");
check(m.dblclick(-3, 5, L, st(0.4, 0.3)) === null, "double click outside the canvas: nothing");
r = dbl(st(0.4, 0.3, true), 0.7);
check(r.p === 0 && r.w === 1, "mono: the hidden whisker spot is empty field -> full reset");

// --- mono: whiskers cannot be grabbed, the press grabs the point instead
var sm = st(0.2, 0.5, true);
r = grab(m, sm, 0.7);
check(m.held() === "point" && near(r.p, 0.7, 1e-9) && r.w === 0.5, "mono: pressing where a whisker would be grabs the point");
m.up();

// --- a new press resets any drag still in progress (lost mouse-up)
grab(m, s, -0.1);
grab(m, st(0, 0.5), 0.5);
check(m.held() === "whiskerR", "a new press replaces a stale drag");
m.up();

// --- wheelDelta: vertical wheel amount out of the onwheel arguments (short form x, y, dx, dy; long form with the 8 mouse args first)
check(mouse.wheelDelta([10, 20, 0, 2]) === 2, "short form: dy is the 4th argument");
check(mouse.wheelDelta([10, 20, 1, 0, 0, 0, 0, 0, 0, -3]) === -3, "long form: dy is the 10th argument");
check(mouse.wheelDelta([10, 20]) === 0 && mouse.wheelDelta([]) === 0, "too few arguments: 0");
check(mouse.wheelDelta([1, 2, 0, "x"]) === 0, "non-numeric: 0");

if (fails.length) {
    print("MOUSE TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("mouse test failed");
}
print("MOUSE TEST OK (" + nChecks + " checks)");
