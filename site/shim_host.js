/*
 shim_host.js  --  Max host emulation (buffers, require, outlets, handlers) for the stereoSplit browser demo

 WHAT   Provides the non-drawing globals the device's v8ui scripts expect from Max: Buffer (buffer~ access over plain
        arrays), require() / module (CommonJS loader reading the embedded module sources), post / outlet / autowatch /
        outlets and small Dict / File stubs, the view's own `box` (Info View messages -> SHIM.onBox); SHIM.attach, takeDirty and guardHandlers.
 WHY    The device code is loaded unchanged, so the host API it calls has to exist in the page.
 USAGE  Load after shim.js and before the device scripts. SHIM.attach(canvas, w, h) binds the canvas and sizes it for
        the device pixel ratio; SHIM.store[name] = { frames, chans, d: [Float64Array per channel] } holds the buffers;
        SHIM.takeDirty() tells whether the view asked for a repaint. SHIM.guardHandlers() makes the browser's own
        window.onclick-style events harmless (see there).
*/

"use strict";

(function (root) {
    var SHIM = root.SHIM;

    // Buffer(name): buffer~ access over SHIM.store[name]; throws for an unknown name like Max does.
    function Buffer(name) {
        if (!SHIM.store[name]) throw new Error("no buffer " + name);
        this.name = name;
    }
    Buffer.prototype.framecount = function () { return SHIM.store[this.name].frames; };
    Buffer.prototype.channelcount = function () { return SHIM.store[this.name].chans; };
    // peek(ch, start, n): n frames of 1-based channel ch from frame start, as a plain array.
    Buffer.prototype.peek = function (ch, start, n) {
        return Array.prototype.slice.call(SHIM.store[this.name].d[ch - 1], start, start + n);
    };
    // poke(ch, frame, value): write one frame of 1-based channel ch.
    Buffer.prototype.poke = function (ch, f, v) { SHIM.store[this.name].d[ch - 1][f] = v; };

    // Dict / File: the shape library file does not exist in the browser (reads fail, writes are ignored).
    function Dict() { this.txt = "{}"; }
    Dict.prototype.import_json = function () { throw new Error("no file system"); };
    Dict.prototype.export_json = function () { throw new Error("no file system"); };
    Dict.prototype.parse = function (t) { this.txt = t; };
    Dict.prototype.stringify = function () { return this.txt; };
    function File() { this.isopen = false; }
    File.prototype.close = function () { };

    // post(...): Max Console; errors reach the browser console, informational lines are dropped.
    function post() {
        if (SHIM.quiet) return;
        var s = Array.prototype.join.call(arguments, "").replace(/\n$/, "");
        if (typeof console !== "undefined") console.warn(s);
    }

    // outlet(n, ...): remember what a script sends out (the last 200 lines) and pass the argument list
    // to SHIM.onOutlet when the page set one (the page uses it to follow the shape menu).
    function outlet() {
        SHIM.outlets.push(Array.prototype.join.call(arguments, " "));
        if (SHIM.outlets.length > 200) SHIM.outlets.shift();
        if (typeof SHIM.onOutlet === "function") SHIM.onOutlet(Array.prototype.slice.call(arguments));
    }

    // box: the view's own patcher box (`this.box`). message("annotation_name" | "annotation", text) is the Info View
    // text of the hovered element; the page follows it through SHIM.onBox(name, text).
    var box = {
        message: function (name, text) {
            if (typeof SHIM.onBox === "function") SHIM.onBox(String(name), String(text));
        }
    };

    var cache = {};

    // resolveKey(n): path key of a require() argument: "./js/core/x.js" and "js/core/x.js" match
    // the embedded path; a bare "x.js" matches by file name.
    function resolveKey(n) {
        var p = String(n).replace(/^\.\//, "");
        if (Object.prototype.hasOwnProperty.call(SHIM.files, p)) return p;
        var keys = Object.keys(SHIM.files);
        for (var i = 0; i < keys.length; i++) {
            if (keys[i].substring(keys[i].lastIndexOf("/") + 1) === p) return keys[i];
        }
        return null;
    }

    // require(n): CommonJS loader over the embedded sources, cached per file like Max's require.
    function require(n) {
        var key = resolveKey(n);
        if (!key) throw new Error("Cannot find module '" + n + "'");
        if (cache[key]) return cache[key].exports;
        var m = { exports: {} };
        cache[key] = m;
        (new Function("module", "exports", SHIM.files[key] + "\n//# sourceURL=stereoSplit/" + key))(m, m.exports);
        return m.exports;
    }

    // attach(canvas, w, h): bind the main view to a canvas of w x h CSS pixels (crisp at the device pixel ratio).
    SHIM.attach = function (canvas, w, h) {
        SHIM.dpr = (typeof root.devicePixelRatio === "number" && root.devicePixelRatio > 0) ? root.devicePixelRatio : 1;
        if (canvas.style) { canvas.style.width = w + "px"; canvas.style.height = h + "px"; }
        SHIM.main.setCanvas(canvas, w, h);
        SHIM.dirty = true;
    };

    // takeDirty(): true once after every redraw request.
    SHIM.takeDirty = function () { var d = SHIM.dirty; SHIM.dirty = false; return d; };

    // guardHandlers(): the device's mouse handlers (onclick, ondblclick, ondrag, onresize, onwheel) are global
    // functions, which a browser also uses as window event handlers. Wrap them so browser events
    // (Event objects) are ignored while direct calls still reach the device code.
    SHIM.guardHandlers = function () {
        ["onclick", "ondblclick", "ondrag", "onresize", "onwheel"].forEach(function (name) {
            var f = root[name];
            if (typeof f !== "function" || f.deviceGuard) return;
            var g = function () {
                if (arguments[0] && typeof arguments[0] === "object") return undefined;
                return f.apply(this, arguments);
            };
            g.deviceGuard = true;
            root[name] = g;
        });
    };

    root.box = box;
    root.Buffer = Buffer;
    root.Dict = Dict;
    root.File = File;
    root.post = post;
    root.outlet = outlet;
    root.require = require;
    root.autowatch = 0;
    root.outlets = 0;
    root.inlets = 0;
}(typeof window !== "undefined" ? window : this));
