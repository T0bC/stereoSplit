/*
 ui.js  --  replica of the stereoSplit device frame around the real scope view, plus transport and Info box

 WHAT   Builds the transport bar (Play / Pause, signal buttons), the device's info icon (opens the release page, like the
        device), the Info box (shows the scope's Info text while the mouse is over it) and the one-line signal description.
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

    // buildDevice(): the info icon on the scope's top right corner and the Info box hover.
    function buildDevice() {
        var dev = doc.getElementById("dev");
        var ic = el("a", "info-icon", dev);
        ic.href = "https://github.com/T0bC/stereoSplit/releases/latest";
        ic.target = "_blank";
        ic.rel = "noopener";
        ic.setAttribute("aria-label", "About stereoSplit");
        ic.innerHTML = "<svg viewBox=\"0 0 12 12\" aria-hidden=\"true\"><path d=\"M6 .5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11zM6 2.8a.8.8 0 1 0 0 1.6a.8.8 0 1 0 0-1.6zM6 5.4a.8.8 0 0 1 .8.8v3.2a.8.8 0 0 1-1.6 0V6.2a.8.8 0 0 1 .8-.8z\"/></svg>";
        var view = root.DEVICE_VIEW || { title: "Scope", info: "" };
        var scope = doc.getElementById("scope");
        scope.addEventListener("pointerenter", function () { showInfo(view.title === "View" ? "Scope" : view.title, view.info); });
        scope.addEventListener("pointerleave", function () { showInfo(); });
        ic.addEventListener("pointerenter", function () {
            showInfo("About stereoSplit", "Opens the release page in your browser. In Live the icon opens the project page, and a dot appears on it when a newer release is available.");
        });
        ic.addEventListener("pointerleave", function () { showInfo(); });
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
