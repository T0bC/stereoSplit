/*
 regression.js  --  golden-snapshot regression run for the device's v8ui view (main_view.js)

 WHAT   Drives main_view.js through scripted scenarios using only its PUBLIC interface (the Max messages buffers /
        theme / bang, the mouse handlers onidle / onidleout / ondrag, paint(), onresize()) and records, per frame, a
        hash of every drawing command plus all Console lines, the drawn text and the outlet messages. Prints one JSON
        document; tools/run_tests.py compares it with test/golden/regression.json. Because only the public interface
        is used, the same scenarios run before and after internal refactors.
 WHY    A refactor must be invisible: identical commands = identical picture.
 SCENARIOS
   unbound          paint before buffers() (grid only, no meters)
   silence          bound, all peaks 0 (no bars)
   meters_m6_m20    main -6 dB / sidechain -20 dB (bars at fixed heights), then sizes 420 x 169 -> 212 x 100 -> 420 x 169
   meters_clip      peaks at 0 dB and above (record-colour cap), peaks below the floor
   meters_move      eight frames with changing levels
   hover_1k         mouse at 1 kHz / -12 dB (tooltip text "1.00 kHz"), moves to the edges (tooltip flips), mouse leaves
   theme            theme request (token names on the outlet), replies change the bar colours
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

// frame(meta): publish the meta values (if given), paint once, record the frame
function frame(meta) {
    if (meta) FX.setMeta(meta);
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
        onidle(5, 5); anything(1, 0, 0, 1); theme(); frame();
        onidleout(); bang(); onresize(420, 169); ondrag(9, 9, 1); frame();
        failRes.frames = cur.frames.length; failRes.posts = TEST.posts.slice();
    } catch (e) { failRes.error = String(e); }
    print("@@RESULT@@" + JSON.stringify({ mode: "none", loaderFail: failRes }));
    quit();
}

run("unbound", function () {
    begin();
    frame(); frame();
    onidle(100, 50); frame();
});

run("silence", function () {
    begin(); bind();
    frame({}); frame(); frame();
});

run("meters_m6_m20", function () {
    begin(); bind();
    frame({ mainL: -6, mainR: -6, scL: -20, scR: -20 });
    frame();
    mgraphics.size = [212, 100]; onresize(212, 100); frame();
    mgraphics.size = [420, 169]; onresize(420, 169); frame();
});

run("meters_clip", function () {
    begin(); bind();
    frame({ mainL: 0, mainR: 3, scL: -1, scR: 0.5 });
    frame({ mainL: -59, mainR: -61, scL: -90, scR: -200 });
    frame({ mainL: -120 });
});

run("meters_move", function () {
    begin(); bind();
    var lv = [-40, -30, -18, -12, -6, -3, -9, -24];
    for (var i = 0; i < lv.length; i++) frame({ mainL: lv[i], mainR: lv[(i + 3) % 8], scL: lv[(i + 5) % 8] - 6, scR: lv[(i + 1) % 8] - 10 });
});

run("hover_1k", function () {
    begin(); bind();
    var x1k = mAxes.freqToX(1000, 420, 20, 20000), y12 = mAxes.dbToY(-12, 169, -60, 0);
    frame({ mainL: -6, mainR: -8, scL: -20, scR: -22 });
    onidle(x1k, y12); frame();
    onidle(2, 3); frame();            // tooltip stays inside at the top-left corner
    onidle(418, 167); frame();        // tooltip flips left / up at the bottom-right corner
    ondrag(500, -10, 1); frame();     // outside the view: clamped
    onidleout(); frame();
});

run("theme", function () {
    begin(); bind();
    frame({ mainL: -10, mainR: -10, scL: -10, scR: -10 });
    theme();
    messagename = "live_value_arc"; anything(0.1, 0.9, 0.2, 1); frame();
    messagename = "live_control_selection"; anything(0.9, 0.1, 0.9, 1); frame();
    messagename = "live_unknown"; anything(1, 1, 1, 1); frame();     // not a theme token: ignored
});

run("unknown_buffer", function () {
    begin();
    buffers("nope");
    frame(); frame();
});

print("@@RESULT@@" + JSON.stringify({ mode: TEST.reqMode, loader: Object.keys(LOADER), results: RESULTS }));
