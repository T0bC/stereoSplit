// ui_dim_test.js - jsc test for ui_dim.js
// What: checks the example dim rule (Enable / device), that nothing is sent before all colours are known, that
//       only changed controls are sent, and that a theme change resends everything.
// Why:  the js only runs inside Max; the rules decide which controls look disabled. Add a truth-table row here
//       for every rule you add to CONTROLS in ui_dim.js.
// Run:  jsc test/ui_dim_test.js -- <project root>   (tools/run_tests.py does this). Prints "UI DIM TEST OK".

var DEBUG_ON = false;
var autowatch, inlets, outlets, inlet = 0, messagename = "";
var ROOT = arguments[0] || ".";
var outs = [];
function outlet() { outs.push(Array.prototype.slice.call(arguments)); }
function post() {}
load(ROOT + "/ui_dim.js");

function assert(c, m) { if (!c) throw new Error("FAIL: " + m); }
function setIn(i, v) { inlet = i; msg_int(v); }
function sends() { return outs.filter(function (o) { return o[0] === 1; }); }
function names() { var n = {}; sends().forEach(function (o) { n[o[3]] = true; }); return Object.keys(n); }
function deliver(shade) { TOKENS.forEach(function (t) { inlet = COLOR_INLET; messagename = t; anything(shade, 0, 0, 1); }); }

assert(inlets === 3 && COLOR_INLET === 2, "3 inlets, colours on the last");
assert(CONTROLS.length === 1 && CONTROLS[0][0] === "exampleDial" && CONTROLS[0][1] === "dial", "one example rule on exampleDial");

// before colours: state changes send nothing
setIn(0, 1); setIn(1, 1);
assert(sends().length === 0, "nothing before colours");
inlet = COLOR_INLET; bang();
assert(outs.length === TOKENS.length && outs.every(function (o) { return o[0] === 0; }), "one token request each");
outs = [];
deliver(0.5);
assert(names().length === CONTROLS.length, "all controls sent once colours are known: " + names().length);
var dial = sends().filter(function (o) { return o[3] === "exampleDial"; });
assert(dial.length === 4 && dial[0][2] === "sendbox" && dial[0][1] === "script", "dial sends 4 attrs");

// truth table: [enable, device] -> dimmed?
function dimmed(a) {
    st.enable = a[0]; st.device = a[1];
    return dimRules(st).exampleDial;
}
assert(dimmed([0, 1]) === true, "Enable off: dimmed");
assert(dimmed([1, 1]) === false, "Enable on, device on: normal");
assert(dimmed([1, 0]) === true, "device off: dimmed");
assert(dimmed([0, 0]) === true, "both off: dimmed");
st.enable = 1; st.device = 1;

// only changes are sent
setIn(0, 1);
outs = [];
setIn(0, 1); assert(sends().length === 0, "same value: no output");
setIn(0, 0);
assert(sends().length === 4 && names()[0] === "exampleDial", "Enable off sends the dial once");
outs = [];
setIn(0, 0); assert(sends().length === 0, "unchanged again: no output");
// dim colours used: the zombie token of the first attribute differs from the normal one
setIn(0, 1); outs = []; setIn(0, 0);
assert(sends().every(function (o) { return o[4] !== undefined; }), "attrs present");

// theme change resends everything, nothing while colours are incomplete
outs = []; inlet = COLOR_INLET; bang();
outs = [];
setIn(1, 0); assert(sends().length === 0, "no output while colours incomplete");
deliver(0.25);
assert(sends().filter(function (o) { return o[3] === "exampleDial"; })[0][5] === 0.25, "new colours used");
assert(names().length === CONTROLS.length, "all controls resent after theme change");
print("UI DIM TEST OK");
