/*
 regression.js  --  golden-snapshot regression run for the device's v8ui view (main_view.js)

 WHAT   Drives main_view.js through scripted scenarios using only its PUBLIC interface (the Max messages buffers /
        theme / bang, paint(), onresize()) and records, per frame, a hash of every drawing command plus all Console
        lines, the drawn text and the outlet messages. Prints one JSON document; tools/run_tests.py compares it with
        test/golden/regression.json. Because only the public interface is used, the same scenarios run before and
        after internal refactors.
 WHY    A refactor must be invisible: identical commands = identical picture.
 SCENARIOS
   unbound          paint before buffers() (arc without particles, default size)
   bound            buffers bound, repeated frames and bang
   params           setPosition / setWidth messages move the point, whiskers and the swap chip
   grains           new grains in the ring become output particles
   mono             input correlation near 1 for a while hides the whiskers
   mouse            drag the point, drag a whisker (also by its tag), wheel while held, hover readout, double click (parameter values sent out)
   resize           sizes 392 x 161 -> 212 x 100 -> 392 x 161
   theme            theme request (token names on the outlet), replies change the colours, unknown token ignored
   unknown_buffer   buffers() with a buffer that does not exist (one Console error line, paint still works)
 Extra mode "none" (no module can be found): every message and paint must still run without an exception; the Console
   gets one "could not load module" line per module and no success line.
 Usage: jsc mocks.js fixtures.js regression.js -- <deviceRoot> [requireMode]
*/

var ENTRY = "main_view.js";
var RESULTS = {};
var LOADER = {};         // distinct "modules loaded via ..." Console lines seen (not part of the golden)
var cur = null;          // current scenario record

// begin(): fresh buffers + a freshly loaded entry file, size 392 x 161
function begin() {
    FX.reset();
    TEST.cache = {}; TEST.reqLog = []; TEST.posts = [];
    TEST.nStrokes = 0; TEST.nBlits = 0; TEST.colors = {}; TEST.out = [];
    mgraphics.size = [392, 161];
    mgraphics.cmds = [];
    cur = { frames: [], texts: [] };
    DEBUG_ON = true;   // goldens include the informational Console lines
    load(TEST.root + ENTRY);
}

// bind(): send the buffers message (as the patch does at loadbang)
function bind() { buffers("m", "g"); }

// frame(): paint once, record the frame
function frame() {
    mgraphics.cmds = [];
    paint();
    var c = mgraphics.cmds;
    cur.frames.push({ n: c.length, h: hashStr(c.join("\n")) });
    cur.texts.push(c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }));
}

// shownBang(): one bang of a visible view: Max paints it (else the view counts as hidden). The paint is not recorded:
// no frame, and the stroke / blit / colour counters stay as they were.
function shownBang() {
    bang();
    var strokes = TEST.nStrokes, blits = TEST.nBlits, seen = TEST.colors;
    TEST.colors = {};
    paint();
    TEST.nStrokes = strokes; TEST.nBlits = blits; TEST.colors = seen;
}

// finish(name): store the scenario result with summary counters
function finish(name) {
    // the module-loader info line is checked separately by the runner (not part of the golden)
    var posts = TEST.posts.filter(function (p) {
        if (p.indexOf(": modules loaded via") > 0) { LOADER[p] = 1; return false; }
        return true;
    });
    RESULTS[name] = {
        frames: cur.frames, texts: cur.texts, posts: posts,
        strokes: TEST.nStrokes, blits: TEST.nBlits, colors: Object.keys(TEST.colors).length, surfaces: TEST.surfaces
    };
    if (TEST.out.length) RESULTS[name].out = TEST.out.slice();
}

// run(name, fn): execute a scenario; an exception is recorded as the result (shows up as a diff)
function run(name, fn) {
    try { fn(); finish(name); }
    catch (e) { RESULTS[name] = { error: String(e) + " " + (e && e.stack ? String(e.stack).split("\n")[0] : "") }; }
}

// ticking(fn): run fn with a Date.now that advances 33 ms per call (frames age the particles), then restore it
function ticking(fn) {
    var saved = Date.now, t = 1000000;
    Date.now = function () { t += 33; return t; };
    try { fn(); } finally { Date.now = saved; }
}

// pt(pos, corr): pixel of a field position in the 392 x 161 layout (corr 1 = the handle on the frame outside the rim)
function pt(pos, corr) { var L = mGeom.layout(392, 161); return corr === 1 ? L.handlePoint(pos) : L.fieldPoint(pos, corr); }

// Loader failure check (require mode "none": no module can be found): every message and paint must still run
// without an exception; the Console gets one "could not load module" line per module.
if (TEST.reqMode === "none") {
    var failRes = { error: null };
    try {
        begin(); bind(); frame(); frame();
        anything(1, 0, 0, 1); theme(); frame();
        bang(); onresize(392, 161); frame();
        failRes.frames = cur.frames.length; failRes.posts = TEST.posts.slice();
    } catch (e) { failRes.error = String(e); }
    print("@@RESULT@@" + JSON.stringify({ mode: "none", loaderFail: failRes }));
    quit();
}

run("unbound", function () {
    begin();
    frame(); frame();
});

run("bound", function () {
    begin(); bind();
    frame(); bang(); frame(); frame();
});

run("resize", function () {
    begin(); bind();
    frame();
    mgraphics.size = [212, 100]; onresize(212, 100); frame();
    mgraphics.size = [392, 161]; onresize(392, 161); frame();
});

run("theme", function () {
    begin(); bind();
    frame();
    theme();
    messagename = "live_control_bg"; anything(0.1, 0.9, 0.2, 1); frame();
    messagename = "live_control_fg"; anything(0.9, 0.1, 0.9, 1); frame();
    messagename = "live_unknown"; anything(1, 1, 1, 1); frame();     // not a theme token: ignored
});

run("unknown_buffer", function () {
    begin();
    buffers("nope");
    frame(); frame();
});

run("params", function () {
    begin(); bind();
    frame();
    setPosition(-25); frame();
    setWidth(-60); frame();            // swapped: swap colour + badge
    setPosition(50); setWidth(0); frame();
    setPosition(-100); setWidth(100); frame();      // both whiskers clamped to the left end
});

run("grains", function () {
    begin(); bind();
    ticking(function () {
        FX.put(3, 512); FX.put(2, 0); bang();
        for (var s = 0; s < 12; s++) {
            FX.grain(s, 1, -0.6 + s * 0.1, 0.5 - s * 0.1, 0.1, 0.02 * s, 0.001);
            FX.grain(s, 0, 0.1 * s, 0.9, 0.001, 0.02, 0.1);
        }
        FX.put(2, 6); bang(); frame();
        bang(); frame();
        FX.put(2, 12); bang(); frame();
    });
});

run("mono", function () {
    begin(); bind();
    ticking(function () {
        FX.put(5, 0.1); FX.put(6, 0.1); FX.put(7, 0.995);
        frame();
        for (var i = 0; i < 12; i++) shownBang();
        frame();
        FX.put(7, 0.5);
        for (i = 0; i < 6; i++) shownBang();
        frame();
    });
});

run("mouse", function () {
    begin(); bind();
    var q = pt(0, 1);
    onclick(q.x, q.y, 1, 0, 0, 0, 0);
    q = pt(0.5, 1); ondrag(q.x, q.y, 1, 0, 0, 0, 0); frame();
    onwheel(q.x, q.y, 0, -2); frame();
    ondrag(q.x, q.y, 0, 0, 0, 0, 0);
    onidle(q.x, q.y); frame(); onidleout();
    q = pt(1, 1); onclick(q.x, q.y, 1, 0, 0, 0, 0);
    q = pt(0.2, 1); ondrag(q.x, q.y, 1, 0, 0, 0, 1); frame();       // Alt: one whisker
    ondrag(q.x, q.y, 0, 0, 0, 0, 0);
    var cl = function (v) { return Math.max(-1, Math.min(1, v)); };
    q = mGeom.layout(392, 161).tags(cl(state.p - state.w), cl(state.p + state.w)).R; onclick(q.x, q.y, 1, 0, 0, 0, 0);   // R tag grabs whisker R
    q = pt(0.9, 1); ondrag(q.x, q.y, 1, 0, 0, 0, 0); frame();
    ondrag(q.x, q.y, 0, 0, 0, 0, 0);
    q = pt(0.3, 0); ondblclick(q.x, q.y, 1, 0, 0, 0, 0); frame();
});

print("@@RESULT@@" + JSON.stringify({ mode: TEST.reqMode, loader: Object.keys(LOADER), results: RESULTS }));
