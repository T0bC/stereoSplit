/*
 regression.js  --  golden-snapshot regression run for the device's v8ui view (main_view.js)

 WHAT   Drives main_view.js through scripted scenarios using only its PUBLIC interface (the Max messages buffers /
        theme / bang, paint(), onresize()) and records, per frame, a hash of every drawing command plus all Console
        lines, the drawn text and the outlet messages. Prints one JSON document; tools/run_tests.py compares it with
        test/golden/regression.json. Because only the public interface is used, the same scenarios run before and
        after internal refactors.
 WHY    A refactor must be invisible: identical commands = identical picture.
 SCENARIOS
   unbound          paint before buffers() (placeholder, default size)
   bound            meta buffer bound, repeated frames and bang
   resize           sizes 420 x 169 -> 212 x 100 -> 420 x 169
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

// begin(): fresh buffers + a freshly loaded entry file, size 420 x 169
function begin() {
    FX.reset();
    TEST.cache = {}; TEST.reqLog = []; TEST.posts = [];
    TEST.nStrokes = 0; TEST.nBlits = 0; TEST.colors = {}; TEST.out = [];
    mgraphics.size = [420, 169];
    mgraphics.cmds = [];
    cur = { frames: [], texts: [] };
    DEBUG_ON = true;   // goldens include the informational Console lines
    load(TEST.root + ENTRY);
}

// bind(): send the buffers message (as the patch does at loadbang)
function bind() { buffers("m"); }

// frame(): paint once, record the frame
function frame() {
    mgraphics.cmds = [];
    paint();
    var c = mgraphics.cmds;
    cur.frames.push({ n: c.length, h: hashStr(c.join("\n")) });
    cur.texts.push(c.filter(function (l) { return l.indexOf("show_text ") === 0; }).map(function (l) { return l.substr(10); }));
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

// Loader failure check (require mode "none": no module can be found): every message and paint must still run
// without an exception; the Console gets one "could not load module" line per module.
if (TEST.reqMode === "none") {
    var failRes = { error: null };
    try {
        begin(); bind(); frame(); frame();
        anything(1, 0, 0, 1); theme(); frame();
        bang(); onresize(420, 169); frame();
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
    mgraphics.size = [420, 169]; onresize(420, 169); frame();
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

print("@@RESULT@@" + JSON.stringify({ mode: TEST.reqMode, loader: Object.keys(LOADER), results: RESULTS }));
