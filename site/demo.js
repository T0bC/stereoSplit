/*
 demo.js  --  drives stereoSplit's real scope view in the browser from precomputed input statistics

 WHAT   Loads the per-signal grain statistics (site/data/<id>.js, script tags), plays them as a loop on a clock (one grain per
        256 samples, 172 per second), pushes every grain through the output model (demo_model.js: split-pan matrix of the
        current Position / Width, Auto Gain) and writes the result into the emulated buffers ---meta and ---grains in the
        layout the device's gen~ uses. main_view.js then reads, colours and draws them exactly like in Live.
        The view's own `position` / `width` / `autogain` outlet messages (mouse gestures) drive the model like the Live
        parameters do, and the values are echoed back with setPosition / setWidth / setAutoGain.
 WHY    Shows the device's drawing code unchanged without any audio in the browser. Needs shim.js, device/modules.js,
        device/main_view.js, demo_model.js (as window.DEMO_MODEL) and the data files' loader to run first.
 HOOKS  window.DEMO: init(), select(id), play(on), setParams(position -50..50, width -100..100), setAutoGain(0|1), seek(sec),
        recordStep(ms) (page opened with #record: the clock is virtual and advances only through recordStep), state.
        A click on the view's info icon opens the release page in a new tab (Live: the same through info_icon.js).
        ui.js builds the page around it and sets DEMO.onChange (a parameter changed) / DEMO.onSignal (data loaded).
*/

"use strict";

(function (root) {
    var VIEW_W = 392, VIEW_H = 161;     // the scope view's size in the device (400 x 169 with 4 px margins)
    var FRAME_MS = 1000 / 30;           // paint rate of the device (a 30 fps metro)
    var MAX_GRAINS = 96;                // most grains one step may write (a long pause must not burst)
    var WARM_GRAINS = 110;              // grains played silently after a seek so the slow statistics are settled (0.64 s)
    var ABOUT_URL = "https://github.com/T0bC/stereoSplit/releases/latest";   // what the view's info icon opens (Live: info_icon.js)
    var IDS = ["pad", "mono", "drums", "anti"];

    var REC = /record/.test((root.location && root.location.hash) || "");
    var vnow = 1000;                    // virtual clock in ms (recording mode only)
    var D = {
        id: "pad", sig: null, playing: true, cursor: 0, acc: 0, last: -1, ring: 0, lastPaint: 0,
        model: null, drag: false, started: false, params: { position: 0, width: 100, autoGain: 1 }, onChange: null, onSignal: null, about: false
    };

    // clock(): demo time in ms; real time normally, the virtual clock while recording.
    function clock() { return REC ? vnow : root.performance.now(); }

    // makeBuffer(frames): zeroed 1-channel buffer record for the Buffer emulation.
    function makeBuffer(frames) { return { frames: frames, chans: 1, d: [new Float64Array(frames)] }; }

    // loadSignal(id, cb): call cb(data) once data/<id>.js is available (script tag, loaded once; works from file://).
    function loadSignal(id, cb) {
        var all = root.DEMO_DATA = root.DEMO_DATA || {};
        if (all[id]) { cb(all[id]); return; }
        var s = document.createElement("script");
        s.src = "data/" + id + ".js";
        s.onload = function () { cb(all[id]); };
        s.onerror = function () { if (root.console) root.console.error("stereoSplit demo: cannot load data/" + id + ".js"); };
        document.head.appendChild(s);
    }

    // grainAt(i, out): the 12 statistics of grain i of the loop into the array out.
    function grainAt(i, out) {
        var d = D.sig.d;
        for (var k = 0; k < 12; k++) out[k] = d[k][i];
        return out;
    }

    var g12 = new Array(12);

    // writeOne(): play the grain at the cursor through the model into the ring; advance cursor and write index.
    function writeOne() {
        var M = root.DEMO_MODEL, S = root.SHIM.store;
        grainAt(D.cursor, g12);
        var out = D.model.step(g12);
        M.writeGrain(S["---grains"].d[0], D.ring, D.model.input(g12), out);
        D.ring = (D.ring + 1) % M.RING_SLOTS;
        D.cursor = (D.cursor + 1) % D.sig.n;
        M.writeMeta(S["---meta"].d[0], D.ring, D.sig.sr, out);
    }

    // step(now): advance the loop by the time since the last call and write the grains that completed.
    function step(now) {
        var dt = D.last < 0 ? 0 : now - D.last;
        D.last = now;
        if (!D.playing || !D.sig || dt <= 0 || dt > 500) return;
        D.acc += dt * D.sig.sr / 1000 / root.DEMO_MODEL.GRAIN;
        var n = Math.min(MAX_GRAINS, Math.floor(D.acc));
        D.acc -= Math.floor(D.acc);
        for (var i = 0; i < n; i++) writeOne();
    }

    // paint(): the device's metro tick (reads the buffers, asks for a redraw), then the repaint.
    function paint() {
        root.bang();
        if (root.SHIM.takeDirty()) {
            root.SHIM.main.clear();
            root.paint();
        }
    }

    // frame(): requestAnimationFrame callback; step the data, paint at the device's frame rate.
    function frame() {
        root.requestAnimationFrame(frame);
        var now = clock();
        step(now);
        if (now - D.lastPaint < FRAME_MS) return;
        D.lastPaint = now;
        paint();
    }

    // applyParams(): push the parameter values to the model (the smoothing follows) and echo them to the view.
    function applyParams(echo) {
        var p = D.params;
        D.model.setTarget(p.position, p.width);
        D.model.setAutoGain(p.autoGain);
        if (echo) { root.setPosition(p.position); root.setWidth(p.width); root.setAutoGain(p.autoGain); }
        if (D.onChange) D.onChange(p);
    }

    // setParams(position, width): Position -50..50, Width -100..100 % like the Live parameters.
    function setParams(position, width) {
        D.params.position = position;
        D.params.width = width;
        applyParams(true);
    }

    // setAutoGain(on): Auto Gain 0 / 1.
    function setAutoGain(on) {
        D.params.autoGain = on ? 1 : 0;
        applyParams(true);
    }

    // onOutlet(a): messages the view sends out: outlet 1 carries the parameter values of the mouse gestures and
    // `about 1` (a click on the info icon; the page opens the release page when the button is released).
    function onOutlet(a) {
        if (a[0] !== 1) return;
        var v = Number(a[2]);
        if (a[1] === "about") { D.about = !!v; return; }
        if (a[1] === "position") D.params.position = v;
        else if (a[1] === "width") D.params.width = v;
        else if (a[1] === "autogain") { D.params.autoGain = v ? 1 : 0; applyParams(true); return; }
        else return;
        applyParams(false);
    }

    // seek(sec): jump to a position of the loop; the model is warmed up on the grains before it (nothing is written).
    function seek(sec) {
        if (!D.sig) return;
        var n = D.sig.n, c = ((Math.round(sec * D.sig.sr / root.DEMO_MODEL.GRAIN) % n) + n) % n;
        D.model.reset();
        D.model.snap();
        for (var i = WARM_GRAINS; i > 0; i--) D.model.step(grainAt((c - i + n) % n, g12));
        D.cursor = c;
        D.acc = 0;
    }

    // select(id): choose the signal (data loads on first use); the loop restarts at 0.
    function select(id) {
        D.id = id;
        loadSignal(id, function (s) {
            if (D.id !== id) return;
            D.sig = s;
            seek(0);
            if (D.onSignal) D.onSignal(id, s);
        });
    }

    // play(on): Play / Pause.
    function play(on) { D.playing = !!on; D.last = -1; }

    // mouseXY(e, canvas): mouse position inside the scope canvas in view pixels.
    function mouseXY(e, canvas) {
        var r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    }

    // bindMouse(canvas): pointer events -> the view's Max handlers (onclick / ondrag / onidle / onidleout / ondblclick / onwheel).
    function bindMouse(canvas) {
        canvas.style.touchAction = "none";
        canvas.addEventListener("pointermove", function (e) {
            var m = mouseXY(e, canvas);
            if (D.drag) root.ondrag(m[0], m[1], 1, 0, e.shiftKey ? 1 : 0, 0, e.altKey ? 1 : 0);
            else root.onidle(m[0], m[1]);
        });
        canvas.addEventListener("pointerleave", function () { if (!D.drag) root.onidleout(); });
        canvas.addEventListener("pointerdown", function (e) {
            var m = mouseXY(e, canvas);
            D.drag = true;
            if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
            root.onclick(m[0], m[1], 1, 0, e.shiftKey ? 1 : 0, 0, e.altKey ? 1 : 0);
            e.preventDefault();
        });
        var up = function (e) {
            if (!D.drag) return;
            D.drag = false;
            var m = mouseXY(e, canvas);
            root.ondrag(m[0], m[1], 0, 0, 0, 0, 0);
            if (D.about) { D.about = false; root.open(ABOUT_URL, "_blank", "noopener"); }
        };
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", up);
        canvas.addEventListener("dblclick", function (e) { var m = mouseXY(e, canvas); root.ondblclick(m[0], m[1]); });
        canvas.addEventListener("wheel", function (e) {
            if (!D.drag) return;                          // like the device: the wheel counts only while the point is held
            e.preventDefault();
            var m = mouseXY(e, canvas), dy = -e.deltaY / (e.deltaMode === 1 ? 3 : 100);
            root.onwheel(m[0], m[1], 0, dy);
        }, { passive: false });
    }

    // init(): bind the canvas, create the buffers, start the view, load the first signal, start the loop.
    function init() {
        if (D.started) return;
        D.started = true;
        var canvas = document.getElementById("scope");
        var SHIM = root.SHIM, M = root.DEMO_MODEL;
        if (REC) root.Date.now = function () { return vnow; };
        SHIM.attach(canvas, VIEW_W, VIEW_H);
        SHIM.guardHandlers();
        SHIM.store["---meta"] = makeBuffer(16);
        SHIM.store["---grains"] = makeBuffer(M.RING_SLOTS * 10);
        SHIM.onOutlet = onOutlet;
        var pan = root.require("js/model/pan_model.js").pan;
        D.model = M.create({ pan: pan, math: root.require("js/model/stereo_math.js"), autogain: root.require("js/model/autogain.js").create(pan) }, { sr: 44100 });
        root.buffers("---meta", "---grains");
        root.onresize(VIEW_W, VIEW_H);
        applyParams(true);
        bindMouse(canvas);
        select(D.id);
        if (!REC) root.requestAnimationFrame(frame);
    }

    // recordStep(ms): recording mode: advance the virtual clock by exactly ms, write the grains and paint synchronously.
    function recordStep(ms) {
        vnow += ms;
        step(vnow);
        paint();
    }

    root.DEMO = { init: init, select: select, play: play, setParams: setParams, setAutoGain: setAutoGain, seek: seek, recordStep: recordStep,
        step: step, state: D, ids: IDS, recording: REC };
}(typeof window !== "undefined" ? window : this));
