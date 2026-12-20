/*
 shim.js  --  Max drawing host emulation (mgraphics, MGraphics, Image) for the stereoSplit browser demo

 WHAT   Provides the drawing globals the device's v8ui scripts expect from Max: mgraphics (the view's drawing
        context, mapped onto a Canvas 2D), MGraphics + Image (offscreen surfaces and snapshots). Only the calls the
        device uses are implemented (path, stroke / fill, text, rounded rectangles, close_path, offscreen blits).
        Coordinates are plain pixels, origin top-left (relative_coords = 0).
 WHY    The demo page shows the real drawing code, so the host API has to exist in the page. Path semantics follow
        Max / cairo: stroke() and fill() clear the path, and arc() always starts its own sub-path.
 USAGE  Load first; shim_host.js (buffers, require, outlets, attach) follows. Sets window.SHIM, mgraphics, MGraphics, Image.
*/

"use strict";

(function (root) {
    var FONT_STACK = "\"Ableton Sans Medium\", \"Helvetica Neue\", Helvetica, Arial, sans-serif";

    // SHIM: shared state and the small public API of this file.
    var SHIM = {
        store: {},           // buffer~ emulation: name -> { frames, chans, d: [Float64Array, ...] }
        dirty: true,         // set by mgraphics.redraw(), cleared by takeDirty()
        dpr: 1,              // device pixel ratio used for every surface created after attach()
        files: {},           // module sources by path (filled by device/modules.js), used by require()
        outlets: [],         // messages the scripts sent to their outlets (not routed anywhere)
        main: null,          // the main Surface (what mgraphics is)
        quiet: false         // true = post() prints nothing
    };

    // rgba(r, g, b, a): CSS colour string from 0..1 components.
    function rgba(r, g, b, a) {
        return "rgba(" + Math.round(r * 255) + "," + Math.round(g * 255) + "," + Math.round(b * 255) + "," + a + ")";
    }

    // Surface(w, h, canvas): a drawing context with the mgraphics method set over a Canvas 2D context.
    // canvas = an existing canvas (main view) or null (a new offscreen canvas is created).
    function Surface(w, h, canvas) {
        this.size = [w, h];
        this.relative_coords = 0;
        this.autofill = 0;
        this.canvas = null;
        this.c = null;
        this.color = "rgba(0,0,0,1)";
        this.alpha = 1;
        this.fontPx = 10;
        this.cx = 0;
        this.cy = 0;
        this.setCanvas(canvas, w, h);
    }

    // setCanvas(canvas, w, h): (re)bind to a canvas (or create one) sized w x h CSS pixels at SHIM.dpr.
    Surface.prototype.setCanvas = function (canvas, w, h) {
        var dpr = SHIM.dpr;
        if (!canvas && typeof document !== "undefined") canvas = document.createElement("canvas");
        this.canvas = canvas;
        this.size = [w, h];
        if (!canvas) { this.c = null; return; }
        canvas.width = Math.max(1, Math.round(w * dpr));
        canvas.height = Math.max(1, Math.round(h * dpr));
        this.c = canvas.getContext("2d");
        this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.c.lineJoin = "miter";
        this.c.lineCap = "butt";
        this.c.beginPath();
        this.applyFont();
    };

    // applyFont(): push the current font size / face to the canvas context.
    Surface.prototype.applyFont = function () {
        if (this.c) this.c.font = this.fontPx + "px " + FONT_STACK;
    };

    // clear(): wipe the whole surface (Max starts every paint on a transparent surface).
    Surface.prototype.clear = function () {
        if (!this.c) return;
        this.c.save();
        this.c.setTransform(1, 0, 0, 1, 0, 0);
        this.c.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.c.restore();
        this.c.beginPath();
    };

    // init(): mgraphics.init() has nothing to do here.
    Surface.prototype.init = function () { };

    // redraw(): the view wants a repaint; the page's frame loop performs it.
    Surface.prototype.redraw = function () { SHIM.dirty = true; };

    // set_source_rgba(r, g, b, a): fill / stroke colour, components 0..1.
    Surface.prototype.set_source_rgba = function (r, g, b, a) {
        this.color = rgba(r, g, b, a);
        this.alpha = a;
    };

    // set_line_width(w): stroke width in pixels.
    Surface.prototype.set_line_width = function (w) { if (this.c) this.c.lineWidth = w; };

    // set_line_cap(name): "butt" | "round" | "square".
    Surface.prototype.set_line_cap = function (name) { if (this.c) this.c.lineCap = String(name); };

    // set_line_join(name): "miter" | "round" | "bevel".
    Surface.prototype.set_line_join = function (name) { if (this.c) this.c.lineJoin = String(name); };

    // move_to(x, y): start a new sub-path (also the text origin).
    Surface.prototype.move_to = function (x, y) {
        this.cx = x; this.cy = y;
        if (this.c) this.c.moveTo(x, y);
    };

    // line_to(x, y): line from the current point.
    Surface.prototype.line_to = function (x, y) {
        this.cx = x; this.cy = y;
        if (this.c) this.c.lineTo(x, y);
    };

    // close_path(): close the current sub-path with a straight line to its start.
    Surface.prototype.close_path = function () { if (this.c) this.c.closePath(); };

    // rectangle(x, y, w, h): rectangle sub-path.
    Surface.prototype.rectangle = function (x, y, w, h) {
        if (this.c) this.c.rect(x, y, w, h);
    };

    // rectangle_rounded(x, y, w, h, rx, ry): rounded rectangle sub-path (corner radius rx / ry).
    Surface.prototype.rectangle_rounded = function (x, y, w, h, rx, ry) {
        var c = this.c;
        if (!c) return;
        var r = Math.max(0, Math.min(rx, w / 2, h / 2));
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.arcTo(x + w, y, x + w, y + r, r);
        c.lineTo(x + w, y + h - r);
        c.arcTo(x + w, y + h, x + w - r, y + h, r);
        c.lineTo(x + r, y + h);
        c.arcTo(x, y + h, x, y + h - r, r);
        c.lineTo(x, y + r);
        c.arcTo(x, y, x + r, y, r);
        c.closePath();
    };

    // arc(cx, cy, r, a0, a1): clockwise arc (y down) as a NEW sub-path starting at the arc's own start point. Max does
    // not join it to a preceding move_to (text origins set by move_to + show_text must not leave a line behind); a
    // canvas arc would draw a line from the pending point to the arc start.
    Surface.prototype.arc = function (cx, cy, r, a0, a1) {
        if (!this.c) return;
        this.c.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
        this.c.arc(cx, cy, r, a0, a1);
    };

    // arc_negative(cx, cy, r, a0, a1): like arc but counter-clockwise (angle decreasing from a0), also its own sub-path.
    Surface.prototype.arc_negative = function (cx, cy, r, a0, a1) {
        if (!this.c) return;
        this.c.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
        this.c.arc(cx, cy, r, a0, a1, true);
    };

    // stroke(): stroke the path and clear it (cairo semantics; a canvas path persists).
    Surface.prototype.stroke = function () {
        var c = this.c;
        if (!c) return;
        c.strokeStyle = this.color;
        c.stroke();
        c.beginPath();
    };

    // fill(): fill the path and clear it.
    Surface.prototype.fill = function () {
        var c = this.c;
        if (!c) return;
        c.fillStyle = this.color;
        c.fill();
        c.beginPath();
    };

    // select_font_face(name): the device asks for its UI font; the canvas uses the fixed stack above.
    Surface.prototype.select_font_face = function () { this.applyFont(); };

    // set_font_size(px): text size in pixels.
    Surface.prototype.set_font_size = function (px) { this.fontPx = px; this.applyFont(); };

    // text_measure(str): [width, height] of the text in the current font.
    Surface.prototype.text_measure = function (str) {
        var w = this.c ? this.c.measureText(String(str)).width : String(str).length * this.fontPx * 0.55;
        return [w, this.fontPx];
    };

    // show_text(str): draw text with its baseline at the current point, in the current colour.
    Surface.prototype.show_text = function (str) {
        var c = this.c;
        if (!c) return;
        c.fillStyle = this.color;
        c.textBaseline = "alphabetic";
        c.fillText(String(str), this.cx, this.cy);
    };

    // image_surface_draw(im, sx, sy, sw, sh, dx, dy, dw, dh): blit a snapshot (source rect -> destination
    // rect, in pixels). Shorter forms: (im, x, y) and (im, x, y, w, h). The colour's alpha scales the blit.
    Surface.prototype.image_surface_draw = function (im, a1, a2, a3, a4, a5, a6, a7, a8) {
        var c = this.c, s = im && im.src;
        if (!c || !s || !s.canvas) return;
        var d = SHIM.dpr, sx, sy, sw, sh, dx, dy, dw, dh;
        if (arguments.length >= 9) {
            sx = a1; sy = a2; sw = a3; sh = a4; dx = a5; dy = a6; dw = a7; dh = a8;
        } else {
            sx = 0; sy = 0; sw = s.size[0]; sh = s.size[1];
            dx = a1 || 0; dy = a2 || 0; dw = (a3 === undefined) ? sw : a3; dh = (a4 === undefined) ? sh : a4;
        }
        if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
        var prev = c.globalAlpha;
        c.globalAlpha = this.alpha;
        c.drawImage(s.canvas, sx * d, sy * d, sw * d, sh * d, dx, dy, dw, dh);
        c.globalAlpha = prev;
    };

    // MGraphics(w, h): offscreen surface (called with new).
    function MGraphics(w, h) { return new Surface(w, h, null); }

    // Image(src): snapshot of an offscreen surface. The device never draws on a surface after taking
    // its snapshot, so the snapshot just keeps the surface (no copy).
    function Image(src) {
        this.src = src;
        this.size = src.size;
        this.freepeer = function () { };
    }

    SHIM.main = new Surface(420, 169, null);

    root.SHIM = SHIM;
    root.mgraphics = SHIM.main;
    root.MGraphics = MGraphics;
    root.Image = Image;
}(typeof window !== "undefined" ? window : this));
