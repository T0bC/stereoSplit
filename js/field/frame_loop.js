/*
 frame_loop.js  --  one poll of the redraw timer: advance a frame while the view is visible, stop reading while hidden

 WHAT   create({ feed, tick, redraw }) -> { poll(now, bufMeta, bufGrains, path), painted() }
          feed     the buffer feed (update, resume)          tick(dtMs)  hover timing, true when the picture changed
          redraw() asks Max for a paint()
          poll     one timer poll, now = Date.now(): advances a frame unless hidden, asks for a redraw when something
                   changed or as the periodic probe
          painted  paint() ran, so the view is visible; reads and sends nothing, the next poll resumes
 WHY    The timer also runs while the device view is hidden (another track selected). Max never calls paint() on a
        hidden view but paints as soon as it is shown again: a redraw asked by poll() and still unpainted after
        HIDE_POLLS polls means hidden. A silent view asks for a redraw every PROBE_POLLS polls, so it is detected too.
 TIME   The frame time is the gap to the last frame that was really read, at most MAX_DT, never negative (the clock can
        be set back). The first frame after hidden time feeds the whole gap, so old particles retire and the mono
        detector is right at once; the grains written meanwhile are not replayed.
 API    module.exports = { create }. No Max calls: everything goes through deps.
*/

"use strict";

var HIDE_POLLS = 8;     // unanswered polls until the view counts as hidden
var PROBE_POLLS = 30;   // polls without a redraw request until the next probe
var MAX_DT = 100;       // longest frame time of a visible frame (ms)

// create(deps): a frame loop bound to its feed, hover tick and redraw request.
function create(deps) {
    var asked = false;      // a redraw asked by poll() is not painted yet
    var missed = 0;         // polls since then
    var idle = 0;           // polls since the last redraw request
    var hidden = false;
    var lastRead = null;    // time of the last frame read, null = none yet

    // advance(now, bufMeta, bufGrains, path, resumed): read one frame; true when the picture may have changed.
    function advance(now, bufMeta, bufGrains, path, resumed) {
        var gap = lastRead === null ? 0 : Math.max(0, now - lastRead);
        lastRead = now;
        if (resumed) deps.feed.resume();
        var moved = deps.feed.update(bufMeta, bufGrains, path, resumed ? gap : Math.min(MAX_DT, gap));
        var ticked = deps.tick(Math.min(MAX_DT, gap));
        return moved || ticked;
    }

    // poll(now, bufMeta, bufGrains, path): one timer poll, see the header.
    function poll(now, bufMeta, bufGrains, path) {
        if (asked) missed++;
        var wasHidden = hidden;
        hidden = missed >= HIDE_POLLS;
        var changed = !hidden && advance(now, bufMeta, bufGrains, path, wasHidden);
        if (changed || ++idle >= PROBE_POLLS) {
            asked = true;
            idle = 0;
            deps.redraw();
        }
    }

    // painted(): paint() ran, nothing is outstanding.
    function painted() {
        asked = false;
        missed = 0;
    }

    return { poll: poll, painted: painted };
}

if (typeof module !== "undefined") {
    module.exports = { create: create };
}
