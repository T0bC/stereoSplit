/*
 ui.js  --  replica of the stereoSplit device frame around the real scope view, plus transport and Info box

 WHAT   Builds the transport bar (Play / Pause, signal buttons), the Info box (shows the Info text the scope view sets
        for the element under the mouse) and the one-line signal description.
        The scope itself is the device's own view, driven by demo.js; this file only builds the page around it.
 WHY    Shows what the device looks like and does in Live without Live. Needs shim.js, device/*.js, demo_model.js and
        demo.js loaded first; DEMOUI.init() builds everything and starts the demo.
*/

"use strict";

(function (root) {
    var doc = root.document;
    var SIGNALS = [
        ["pad", "Wide pad", "A wide pad: left and right are independent (correlation about 0), so the particles spread across the stage."],
        ["mono", "Mono voice", "A voice-like tone, identical in both channels (correlation +1): a single line on the arc, and the whiskers hide while it is mono."],
        ["drums", "Drums", "Kick, snare and hats panned a little off centre, with a wide snare room."],
        ["anti", "Anti-phase", "The right channel is the left one inverted (correlation -1): it sounds wide but cancels in mono. Set Width to 0 to hear nothing."]
    ];
    var UI = { playing: true, signal: "pad", buttons: {}, play: null };

    // el(tag, cls, parent): create an element with a class and append it to parent.
    function el(tag, cls, parent) {
        var e = doc.createElement(tag);
        if (cls) e.className = cls;
        if (parent) parent.appendChild(e);
        return e;
    }

    // showInfo(title, text): fill the Info box; no arguments = the idle hint.
    function showInfo(title, text) {
        var box = doc.getElementById("info");
        box.textContent = "";
        if (!title) {
            el("span", "hint", box).textContent = "Hover the scope to see its Info text, like Live's Info View.";
            return;
        }
        el("b", "", box).textContent = title;
        el("span", "", box).textContent = text;
    }

    // syncPlay(): the Play button's pressed state.
    function syncPlay() {
        UI.play.setAttribute("aria-pressed", UI.playing ? "true" : "false");
        UI.play.setAttribute("aria-label", UI.playing ? "Pause" : "Play");
        UI.play.innerHTML = UI.playing ? "<svg viewBox=\"0 0 12 12\"><rect x=\"2\" y=\"2\" width=\"3\" height=\"8\"/><rect x=\"7\" y=\"2\" width=\"3\" height=\"8\"/></svg>"
            : "<svg viewBox=\"0 0 12 12\"><path d=\"M2 1 L11 6 L2 11 Z\"/></svg>";
    }

    // setSignal(id): choose the signal (buttons, description, demo).
    function setSignal(id) {
        UI.signal = id;
        SIGNALS.forEach(function (s) {
            UI.buttons[s[0]].setAttribute("aria-pressed", s[0] === id ? "true" : "false");
            if (s[0] === id) doc.getElementById("status").textContent = s[2];
        });
        root.DEMO.select(id);
    }

    // setPlaying(on): Play / Pause of the demo clock.
    function setPlaying(on) {
        UI.playing = !!on;
        root.DEMO.play(UI.playing);
        syncPlay();
    }

    // buildTransport(): Play / Pause and the signal buttons.
    function buildTransport() {
        var t = doc.getElementById("transport");
        UI.play = el("button", "tp", t);
        UI.play.type = "button";
        UI.play.addEventListener("click", function () { setPlaying(!UI.playing); });
        syncPlay();
        el("span", "tlabel", t).textContent = "Signal";
        var seg = el("div", "seg", t);
        SIGNALS.forEach(function (s) {
            var b = el("button", "", seg);
            b.type = "button";
            b.textContent = s[1];
            b.addEventListener("click", function () { setSignal(s[0]); });
            UI.buttons[s[0]] = b;
        });
    }

    // buildDevice(): the Info box follows the view's own Info View text (SHIM.onBox) while the pointer is over the scope.
    function buildDevice() {
        var view = root.DEVICE_VIEW || { title: "Scope", info: "" };
        var scope = doc.getElementById("scope"), title = "", inside = false;
        scope.addEventListener("pointerenter", function () {
            inside = true;
            showInfo(view.title === "View" ? "Scope" : view.title, view.info);
        });
        scope.addEventListener("pointerleave", function () { inside = false; showInfo(); });
        root.SHIM.onBox = function (name, text) {
            if (name === "annotation_name") { title = text; return; }
            if (inside && name === "annotation") showInfo(title, text);
        };
    }

    // init(): build the page and start the demo.
    function init() {
        buildTransport();
        buildDevice();
        showInfo();
        root.DEMO.init();
        setSignal("pad");
    }

    root.DEMOUI = { init: init, state: UI, setSignal: setSignal, setPlaying: setPlaying };
}(typeof window !== "undefined" ? window : this));
