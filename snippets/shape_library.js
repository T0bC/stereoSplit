/*
 shape_library.js  --  PATTERN (not wired): a user library file shared by all sets (JSON, via Max Dict)

 WHAT   Reads / writes a small JSON file {"version": 1, "slots": [null | flat point list, x4]} in the user's Music folder,
        one GLOBAL file for all Live sets and device instances. The slots hold curves of js/shape/shape_model.js in its flat
        serialised form (x0 y0 c0 x1 y1 c1 ...). The same code works for any small user data.
 WHY    Presets the user makes in one set must be there in the next one. The file API is Max `Dict` (import_json /
        export_json); reads first check the file with `File`, because Dict prints "dictwrap: file not found" to the Console
        even inside try / catch.
 Verified in duckScope; not yet loaded in the template. Documentation only: copy the pieces into main_view.js, load
 js/shape/shape_model.js there (loadModule("js/shape", "shape_model.js") as mShape) and set LIB_FILE. Needs the globals
 `jsSelf = this` and `tag` of the entry file.
*/

"use strict";

var LIB_SLOTS = 4;
var LIB_FILE = "stereoSplit-shapes.json";   // file name in <home>/Music
var libWarned = false;       // the "library disabled" Console line is posted once

// libPath(): absolute path of the library file. this.patcher.filepath is a POSIX path ("/Users/x/...") or a Max style
// path ("Macintosh HD:/Users/x/...") on macOS and "C:/Users/x/..." on Windows. /Users/<name>/ is taken from any of them
// -> <home>/Music/<file> (Windows keeps the drive letter); on Mac otherwise the device's own folder; else "" (library
// disabled, e.g. an unsaved device).
function libPath() {
    var fp = "";
    try { fp = String(jsSelf.patcher.filepath || ""); } catch (e) { fp = ""; }
    if (!fp) return "";
    var w = /^([A-Za-z]:)[\/\\]+Users[\/\\]+([^\/\\:]+)[\/\\]/.exec(fp);   // Windows: C:/Users/<name>/...
    if (w) return w[1] + "/Users/" + w[2] + "/Music/" + LIB_FILE;
    if (/^[A-Za-z]:[\/\\]/.test(fp)) return "";   // Windows path outside a user folder: no home, library disabled
    var m = /\/Users\/([^\/:]+)\//.exec(fp);
    if (m) return "/Users/" + m[1] + "/Music/" + LIB_FILE;
    var k = fp.lastIndexOf("/");
    if (k < 0) return "";
    return fp.substring(0, k + 1).replace(/^[^\/]*:(?=\/)/, "") + LIB_FILE;
}

// libExists(path): true when the file can be opened for reading (Max `File`); any exception = missing.
function libExists(path) {
    try {
        var f = new File(path, "read"), ok = !!f.isopen;
        f.close();
        return ok;
    } catch (e) { return false; }
}

// libRead(): the slots (null | flat list) freshly read from the file; all null on a missing / bad file; null when the
// library is disabled (no path).
function libRead() {
    var path = libPath(), slots = [], i;
    if (!path) {
        if (!libWarned) { libWarned = true; if (DEBUG) post(tag + ": library disabled (no device path)\n"); }
        return null;
    }
    for (i = 0; i < LIB_SLOTS; i++) slots.push(null);
    if (!libExists(path)) return slots;   // no file yet = empty library, silently (no Dict call)
    try {
        var d = new Dict();
        d.import_json(path);
        var o = JSON.parse(d.stringify());
        if (o && o.slots && o.slots.length) {
            for (i = 0; i < LIB_SLOTS && i < o.slots.length; i++) {
                var pts = (o.slots[i] && o.slots[i].length) ? mShape.parse(o.slots[i].slice()) : null;
                slots[i] = pts ? mShape.serialize(pts) : null;
            }
        }
    } catch (e) { /* missing / unreadable file = empty library */ }
    return slots;
}

// libWrite(slots): write the library file; returns true on success (Console line on error).
function libWrite(slots) {
    var path = libPath();
    if (!path) return false;
    try {
        var d = new Dict();
        d.parse(JSON.stringify({ version: 1, slots: slots }));
        d.export_json(path);
        return true;
    } catch (e) { post(tag + ": library write failed (" + path + "): " + e + "\n"); return false; }
}
