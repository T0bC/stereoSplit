/*
 * info_icon.js - v8ui (not shown): what a click on the scope's info icon does.
 *
 * What: remembers whether a newer release exists (`update <0|1>` from update_check.js) and, on the click message from
 *       the scope (`about 1`, routed here as the int 1), sends `open <url>`: the stereoSplit page, or the releases page
 *       while a newer release exists.
 * Why:  the scope draws the icon and the update dot itself (a v8ui box under the full-size scope would stay invisible);
 *       the URLs and the browser launch stay in this one allowlisted file.
 * Inlet: `update <0|1>`, int 1 = icon clicked.
 * Outlet 0: `open <url>` (routed to `;max launchbrowser`).
 * Console: silent.
 */

"use strict";
// Max js globals: plain assignment (a `var` here shadows the js object property, Max then ignores it)
autowatch = 1;
inlets = 1;
outlets = 1;

var PAGE_URL = "https://t0bc.github.io/stereoSplit/";
var RELEASES_URL = "https://github.com/T0bC/stereoSplit/releases";
var updateFlag = 0;

// `update <0|1>` from update_check.js: a newer release exists (1) or not (0).
function update(v) {
    updateFlag = Number(v) ? 1 : 0;
}

// Click on the icon (the int 1 from the scope): open the stereoSplit page, or the releases page while an update exists.
function msg_int(v) {
    if (!v) return;
    outlet(0, "open", updateFlag ? RELEASES_URL : PAGE_URL);
}
