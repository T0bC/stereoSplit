/*
 info_view.js  --  Live glue: writes the help of the hovered element into Live's Info View

 WHAT   create(box) -> { show(key, title, text) }
          box  the v8ui's own patcher box (`this.box`), or null (tests, browser): then everything is a no-op
          show sets the box attributes annotation_name (title) and annotation (text) through box.message, but only when
          key differs from the previous call, so mouse moves inside one element send nothing.
 WHY    The Info View reads these attributes live while the mouse hovers the box; changing them per hovered element
        gives every element its own help text without extra boxes.
 API    module.exports = { create }. No other Max calls.
*/

"use strict";

// create(box): an Info View writer for the box.
function create(box) {
    var last = null;   // key of the last help written

    // show(key, title, text): write title + text when the key changed.
    function show(key, title, text) {
        if (!box || typeof box.message !== "function" || key === last) return;
        last = key;
        box.message("annotation_name", title);
        box.message("annotation", text);
    }

    return { show: show };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
