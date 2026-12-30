// hidden_view_test.js - jsc test: main_view.js stops reading the buffers while the device view is hidden
// What: drives bang() / paint() as Max does (paint() only follows a requested redraw, and never while hidden) with a
//       controllable clock, and counts buffer reads and redraw requests: hidden detection, probe redraw, resume after
//       a pause (particles, mono, tooltip, clock set back).
// Why:  the qmetro keeps sending bang to a hidden view; without this every hidden device reads its buffers all the time.
// Run:  jsc test/hidden_view_test.js -- <project root>   (tools/run_tests.py does this). Prints "HIDDEN VIEW TEST OK".

var ROOT = String(arguments[0] || ".").replace(/\/?$/, "/");
load(ROOT + "test/mocks.js");
load(ROOT + "test/fixtures.js");
TEST.root = ROOT;

var fails = [], nChecks = 0;
// check(c, msg): count a check, remember the message when it fails
function check(c, msg) { nChecks++; if (!c) fails.push(msg); }
var clock = 1000000, nRedraw = 0, idx = 0;
Date.now = function () { return clock; };

// poll(): one qmetro bang, 33 ms after the previous one
function poll() { clock += 33; bang(); }
// tick(): one poll of a visible view: paint() follows a requested redraw. true = one was requested
function tick() { var n = nRedraw; poll(); if (nRedraw === n) return false; paint(); return true; }
// ticks(n): n visible polls
function ticks(n) { for (var k = 0; k < n; k++) tick(); }
// polls(n): n polls of a hidden view
function polls(n) { for (var k = 0; k < n; k++) poll(); }
// reads(fn): number of buffer reads made by fn
function reads(fn) { var n = TEST.nPeek; fn(); return TEST.nPeek - n; }
// feedGrains(n): write n loud output grains behind the write index and advance it
function feedGrains(n) {
    for (var k = 0; k < n; k++) FX.grain((idx + k) % 512, 1, 0.3, 0, 0.1, 0.05, 0.01);
    idx = (idx + n) % 512;
    FX.put(2, idx);
}
// changing(): new display data, then one hidden poll
function changing() { feedGrains(1); poll(); }
// input(corr): input with power and this correlation
function input(corr) { FX.put(5, 0.1); FX.put(6, 0.1); FX.put(7, corr); }
// shown(corr): a freshly loaded, visible, settled view; returns right after a painted probe redraw (nothing outstanding)
function shown(corr) {
    TEST.cache = {}; FX.reset(); idx = 0;
    mgraphics.size = [392, 161]; mgraphics.cmds = [];
    load(ROOT + "main_view.js");
    mgraphics.redraw = function () { nRedraw++; };
    buffers("m", "g");
    FX.put(3, 512);
    if (corr !== undefined) input(corr);
    paint();
    ticks(100);
    for (var k = 0; k < 31 && !tick(); k++) {}
}
// hide(): change data until the view counts as hidden
function hide() { for (var k = 0; k < 60; k++) changing(); }
// hoverPoint(): mouse resting on the position point
function hoverPoint() { var q = mGeom.layout(392, 161).handlePoint(0); onidle(q.x, q.y); }

// --- visible, data changing: every poll reads; feed and hover tick both run
shown();
var dry = 0;
for (var i = 0; i < 100; i++) { if (!reads(function () { feedGrains(1); poll(); })) dry++; paint(); }
check(dry === 0, "visible: " + dry + " of 100 polls without a read");
hoverPoint();
for (i = 0; i < 20; i++) { feedGrains(1); tick(); }
check(hoverHelp.tooltip() !== null, "visible with changing data: the hover tick runs too (tooltip appears)");

// --- hidden, data changing: 7 unanswered polls still read, the 8th reads nothing
shown();
changing();                                   // asks for a redraw that is never painted
var early = 0;
for (i = 0; i < 7; i++) if (reads(changing)) early++;
check(early === 7, "hidden: 7 unanswered polls still read: " + early);
check(reads(changing) === 0, "hidden: the 8th unanswered poll reads nothing");
var n = reads(function () { for (var k = 0; k < 300; k++) changing(); });
check(n === 0, "hidden: " + n + " reads in 300 polls");

// --- hidden: the hover tick is skipped, a tooltip does not time out into view
shown();
hide();
hoverPoint();
polls(300);
check(hoverHelp.tooltip() === null, "hidden: no tooltip after 300 polls");
paint(); clock += 60000; poll();
check(hoverHelp.tooltip() === null, "resume: the hover tick gets at most 100 ms");
paint();
ticks(20);
check(hoverHelp.tooltip() !== null, "resume: the tooltip appears after the normal delay");

// --- silent and visible: only a probe redraw, every 30 polls
shown();
var asks = [];
for (i = 1; i <= 300; i++) if (tick()) asks.push(i);
check(asks.join() === "30,60,90,120,150,180,210,240,270,300", "silent: probe redraws at polls " + asks.join());

// --- silent and visible: a tooltip that appears is drawn at once, not at the next probe
shown();
hoverPoint();
var tipAt = 0;
for (i = 1; i <= 29; i++) if (tick() && !tipAt) tipAt = i;
check(tipAt === 13, "silent: redraw requested when the tooltip appears (400 ms = poll 13): " + tipAt);

// --- silent and hidden: detected 8 polls after the unanswered probe, the probe goes on
shown();
var withRead = 0;
for (i = 1; i <= 37; i++) if (reads(poll)) withRead++;
check(withRead === 37, "silent and hidden: polls 1..37 read (probe at 30, 7 missed): " + withRead);
check(reads(poll) === 0, "silent and hidden: poll 38 reads nothing");
var before = nRedraw;
n = reads(function () { polls(300); });
check(n === 0 && nRedraw - before === 10, "silent and hidden: " + n + " reads, " + (nRedraw - before) + " probes in 300 polls");

// --- paint() reads and requests nothing; the first bang after it reads again
shown();
hide();
var asked = nRedraw;
check(reads(paint) === 0 && nRedraw === asked, "paint() after hiding: no read, no redraw request");
check(reads(poll) > 0, "the first bang after paint() reads again");
check(nRedraw === asked + 1, "resume: a redraw is requested");

// --- resume after a long pause: nothing from before or during the pause shows up
shown();
hide();
check(pool.aliveCount() > 0, "particles alive when the view was hidden");
feedGrains(500);
clock += 60000;
paint(); poll();
check(pool.aliveCount() === 0, "resume: no old particles, no replayed history: " + pool.aliveCount());
paint();
feedGrains(3); tick();
check(pool.aliveCount() === 3, "resume: the 3 grains written afterwards spawn: " + pool.aliveCount());

// --- mono is right at once after the pause, both directions
shown(0.5);
check(mono.isMono() === false, "wide input: not mono");
hide();
input(0.995);
polls(100);
paint(); poll();
check(mono.isMono() === true, "resume: the input turned mono while hidden");

shown(0.995);
check(mono.isMono() === true, "mono input: mono");
hide();
input(0.5);
polls(100);
paint(); poll();
check(mono.isMono() === false, "resume: the input turned wide while hidden");

// --- clock set back while hidden: no negative time
shown(0.5);
hide();
input(0.995);
clock -= 3600000;
var threw = null;
try { paint(); poll(); } catch (e) { threw = String(e); }
check(threw === null, "clock back: no throw: " + threw);
var negative = 0;
pool.forEachAlive(function (v) { if (v.age < 0) negative++; });
check(negative === 0, "clock back: " + negative + " particles with a negative age");
paint();
ticks(40);
check(mono.isMono() === true, "clock back: the mono detector runs on");
check(pool.aliveCount() === 0, "clock back: the particles retire: " + pool.aliveCount());

if (fails.length) { print("HIDDEN VIEW TEST FAILED: " + fails.join("; ")); quit(1); }
print("HIDDEN VIEW TEST OK (" + nChecks + " checks)");
