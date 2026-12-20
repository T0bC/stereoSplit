#!/usr/bin/env python3
"""
run_tests.py -- one-command test run for the device's v8ui JavaScript, driven by project.json

What: runs every unit test listed in project.json "tests" under macOS `jsc` (JavaScriptCore) and, if
      project.json has a "regression" block, the golden-snapshot regression: the entry JS is driven through
      scripted scenarios with the mocks in test/, the recorded drawing commands / Console lines are compared
      with the golden file, once per require() resolution mode (must give identical output). A last run with
      a resolver that finds nothing checks the loader-failure handling (no exception, one error line per module).
Why:  refactors must not change the picture unintentionally. Identical command streams = identical picture.

project.json:
    "console_prefix": "<name>"                      prefix of the entry JS's Console lines
    "tests": [{"file": "test/x_test.js", "ok": "X TEST OK", "preload": ["test/mocks.js"]}]
                    run as `jsc [preload...] file -- <project root>`; pass = exit 0 + the ok marker in stdout
                    ("preload" is optional)
    "regression": {"script": "test/regression.js", "golden": "test/golden/regression.json",
                   "modes": ["dot", "bare"], "loader_modules": N, "preload": [...]}
                    run as `jsc <preload> script -- <project root> <mode>`; the script prints
                    "@@RESULT@@" + JSON ({"results": {...}, "loader": [...]}; mode "none" -> {"loaderFail": {...}}).
                    default preload = test/mocks.js (+ test/fixtures.js if it exists).
                    N = number of modules the entry JS loads (0 = no loader check).

Usage (project root):
    python3 tools/run_tests.py            unit tests + compare with golden, exit 1 on any difference
    python3 tools/run_tests.py --update   rewrite the golden file (ONLY for intended visual changes!)
A missing golden file skips the comparison with a hint (run --update on known-good code first).
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECT = json.loads((ROOT / "project.json").read_text())
JSC_CANDIDATES = [
    "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc",
    "/System/Library/Frameworks/JavaScriptCore.framework/Helpers/jsc",
    "/usr/local/bin/jsc",
]
MARK = "@@RESULT@@"
PREFIX = PROJECT.get("console_prefix", PROJECT["name"])
# Expected module-loader Console line per require mode
EXPECT_LOADER = {"dot": PREFIX + ": modules loaded via ./sub/name",
                 "bare": PREFIX + ": modules loaded via bare name"}
ERROR_LINE = PREFIX + ": could not load module"


def find_jsc():
    """Return the path of the jsc binary or exit with a message."""
    for c in JSC_CANDIDATES:
        if Path(c).exists():
            return c
    sys.exit("jsc (JavaScriptCore shell) not found; looked in: " + ", ".join(JSC_CANDIDATES))


def default_preload():
    """Mock files every regression run loads first: test/mocks.js and, if present, test/fixtures.js."""
    return [f for f in ("test/mocks.js", "test/fixtures.js") if (ROOT / f).exists()]


def run_mode(reg, mode):
    """Run the regression script under jsc for one require mode; return the parsed results dict."""
    preload = reg.get("preload", default_preload())
    cmd = [find_jsc(), *preload, reg["script"], "--", str(ROOT), mode]
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if p.returncode != 0 or MARK not in p.stdout:
        sys.exit("jsc failed (mode %s):\n%s\n%s" % (mode, p.stdout[-2000:], p.stderr[-2000:]))
    return json.loads(p.stdout.split(MARK, 1)[1])


def diff(golden, new):
    """Compare two result dicts. Returns a list of human-readable difference lines."""
    out = []
    for name in sorted(set(golden) | set(new)):
        g, n = golden.get(name), new.get(name)
        if g is None or n is None:
            out.append("%s: %s" % (name, "missing in new run" if n is None else "not in golden"))
        elif g != n:
            if "error" in n:
                out.append("%s: ERROR %s" % (name, n["error"]))
                continue
            why = []
            for key in sorted((set(g) | set(n)) - {"frames"}):
                if g.get(key) != n.get(key):
                    why.append("%s %s -> %s" % (key, g.get(key) if key != "posts" else "...", n.get(key) if key != "posts" else "..."))
            gf, nf = g.get("frames", []), n.get("frames", [])
            if len(gf) != len(nf):
                why.append("frame count %d -> %d" % (len(gf), len(nf)))
            for i, (a, b) in enumerate(zip(gf, nf)):
                if a != b:
                    why.append("first differing frame %d (commands %s -> %s)" % (i, a.get("n"), b.get("n")))
                    break
            out.append("%s: %s" % (name, "; ".join(why) or "differs"))
    return out


def summarize(results):
    """One-line statistics proving the golden data is not trivial."""
    ok = [v for v in results.values() if "error" not in v]
    return "%d scenarios, %d frames, strokes %d, blits %d, max distinct colors %d, errors %d" % (
        len(results), sum(len(v.get("frames", [])) for v in ok), sum(v.get("strokes", 0) for v in ok),
        sum(v.get("blits", 0) for v in ok), max([v.get("colors", 0) for v in ok] or [0]), len(results) - len(ok))


def run_unit(test):
    """Run one unit test; returns True if jsc exits 0 and prints the ok marker."""
    f = test["file"]
    if not (ROOT / f).exists():
        print("%s: FAILED (file not found)" % f)
        return False
    cmd = [find_jsc(), *test.get("preload", []), f, "--", str(ROOT)]
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    ok = p.returncode == 0 and test["ok"] in p.stdout
    print("%s: %s" % (f, p.stdout.strip() if ok else "FAILED\n" + p.stdout[-1500:] + p.stderr[-1500:]))
    return ok


def run_regression(reg, update):
    """Golden comparison for every mode + loader-failure check. Returns the number of problems."""
    golden_path = ROOT / reg["golden"]
    modes = reg.get("modes", ["dot", "bare"])
    run0 = run_mode(reg, modes[0])
    first = run0["results"]
    print("run (%s): %s" % (modes[0], summarize(first)))
    if update:
        golden_path.parent.mkdir(parents=True, exist_ok=True)
        golden_path.write_text(json.dumps(first, indent=1, sort_keys=True) + "\n")
        print("golden rewritten: %s" % golden_path.relative_to(ROOT))
        return 0
    if not golden_path.exists():
        print("regression: no golden file %s; run `python3 tools/run_tests.py --update` on known-good code first (skipped)"
              % golden_path.relative_to(ROOT))
        return 0
    golden = json.loads(golden_path.read_text())
    bad = 0
    for mode in modes:
        run = run0 if mode == modes[0] else run_mode(reg, mode)
        res = run["results"]
        d = diff(golden, res)
        print("mode %-4s: %d scenarios, %d differences; loader line: %s" % (mode, len(res), len(d), run.get("loader") or "(none)"))
        if run.get("loader") and mode in EXPECT_LOADER and run["loader"] != [EXPECT_LOADER[mode]]:
            print("   LOADER LINE MISMATCH, expected %s" % EXPECT_LOADER[mode])
            bad += 1
        for line in d[:20]:
            print("   " + line)
        bad += len(d)
    # loader failure: nothing resolves -> no exception, one error line per module, no success line
    n_mod = reg.get("loader_modules", 0)
    if n_mod:
        lf = run_mode(reg, "none")["loaderFail"]
        errs = [p for p in lf.get("posts", []) if p.startswith(ERROR_LINE)]
        ok = lf.get("error") is None and len(errs) == n_mod and not any("modules loaded via" in p for p in lf.get("posts", []))
        print("mode none: loader failure handling %s (%d '%s' lines, error=%s)" % ("ok" if ok else "FAILED", len(errs), ERROR_LINE, lf.get("error")))
        if not ok:
            bad += 1
    else:
        print("mode none: loader failure check skipped (loader_modules = 0)")
    return bad


def main():
    """Run unit tests, then the regression; print RESULT and return the exit code."""
    update = "--update" in sys.argv[1:]
    reg = PROJECT.get("regression")
    bad = 0
    if not update:
        for test in PROJECT.get("tests", []):
            if not run_unit(test):
                bad += 1
    if reg:
        bad += run_regression(reg, update)
    elif update:
        print("no \"regression\" block in project.json; nothing to update")
    if update:
        return 0
    print("RESULT: %s" % ("OK, 0 diffs vs golden" if not bad else "FAILED, %d problem(s)" % bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
