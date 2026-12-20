// info_icon_test.js - jsc unit test for info_icon.js (the logic behind the info icon the scope draws)
// What: `update <0|1>` remembers whether a newer release exists; the click message `about 1` from the scope (arrives as an
//       int) sends `open <page>`, or `open <releases>` while an update exists; anything else sends nothing.
// Why:  the URLs and the launchbrowser path live in this one allowlisted file; the scope only reports the click.
// Run:  jsc test/info_icon_test.js -- <project root>   (tools/run_tests.py does this). Prints "INFO ICON TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }

var autowatch = 0, inlets = 1, outlets = 0, sent = [];
// outlet(): recorded Max outlet
function outlet() { sent.push(Array.prototype.join.call(arguments, " ")); }
load(ROOT + "info_icon.js");

check(outlets === 1, "one outlet");
msg_int(1);
check(sent.join("|") === "0 open https://t0bc.github.io/stereoSplit/", "click opens the page: " + sent.join("|"));
sent = [];
update(1); msg_int(1);
check(sent.join("|") === "0 open https://github.com/T0bC/stereoSplit/releases", "click while an update exists opens the releases: " + sent.join("|"));
sent = [];
update(0); msg_int(0);
check(sent.length === 0, "msg_int(0) sends nothing");
msg_int(1);
check(sent.join("|") === "0 open https://t0bc.github.io/stereoSplit/", "update 0 goes back to the page");

if (fails.length) {
    print("INFO ICON TEST FAILED (" + fails.length + " of " + nChecks + " checks):");
    fails.forEach(function (f) { print("  " + f); });
    throw new Error("info icon test failed");
}
print("INFO ICON TEST OK (" + nChecks + " checks)");
