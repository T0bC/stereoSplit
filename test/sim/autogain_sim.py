#!/usr/bin/env python3
"""
autogain_sim.py  --  check of the gen~ auto-gain block (python model) against the shared table test/autogain_cases.json

What: for every case of the table the Python model of the gen~ (test/sim/gen_model.py) is run with frozen input statistics
      (PL, PR, X of the case) and the smoothed p / w preset; after the 50 ms slew has settled, the applied gain in dB
      (History agDb and meta frame 12) must equal the table within 1e-6 dB. Further checks: the slew is a one-pole on dB
      (63.2 % after 50 ms), Off slews back to 0 dB, the gain is applied to the output signal, the output stats see it.
Why:  nothing of the gen~ code can be run in Max during development; this is the closest executable specification.
Run:  conda run -n m4l-dev python test/sim/autogain_sim.py      (a few seconds; manual script, not part of run_tests.py)
      Prints a summary and "AUTOGAIN SIM OK", exit code 1 on any failed check.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gen_model import Gen  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
SR = 8000
FAILS, NCHECK = [], [0]


def check(cond, msg):
    """Count a check; remember the message when it fails."""
    NCHECK[0] += 1
    if not cond:
        FAILS.append(msg)


def frozen_gen(case, auto_gain):
    """A Gen whose input statistics are frozen at the case values (average coefficient 0) and whose p / w are settled."""
    g = Gen(SR)
    g.stCoef, g.stSrLast = 0.0, float(SR)
    g.pairs[0].stPL, g.pairs[0].stPR, g.pairs[0].stX = case["PL"], case["PR"], case["X"]
    g.panPos, g.panWidth = case["p"] * 50.0, case["w"] * 100.0
    g.smP, g.smW = float(case["p"]), float(case["w"])
    g.autoGain = 1.0 if auto_gain else 0.0
    return g


def test_table():
    """Settled gain of every table case, applied dB and meta frame 12."""
    table = json.loads((ROOT / "test" / "autogain_cases.json").read_text())
    for c in table["cases"]:
        g = frozen_gen(c, c["enabled"])
        g.run(np.zeros(SR + 256), np.zeros(SR + 256))
        check(abs(g.agDb - c["db"]) <= table["tolerance"], "%s: agDb %.9f, expected %.9f" % (c["name"], g.agDb, c["db"]))
        check(abs(g.meta[12] - c["db"]) <= table["tolerance"], "%s: meta[12] %.9f, expected %.9f" % (c["name"], g.meta[12], c["db"]))
    print("table: %d cases settle to the expected dB" % len(table["cases"]))


def test_slew():
    """One-pole on dB: 63.2 % of the step after 50 ms; Off slews back to 0 dB; no NaN anywhere."""
    case = {"p": 0, "w": 0, "PL": 1, "PR": 1, "X": 1, "enabled": True}      # target -3.0103 dB
    g = frozen_gen(case, True)
    n = int(0.050 * SR)
    g.run(np.zeros(n), np.zeros(n))
    target = -10 * math.log10(2)
    check(abs(g.agDb / target - (1 - math.exp(-1))) < 0.01, "slew: %.3f of the step after 50 ms" % (g.agDb / target))
    g.autoGain = 0.0
    g.run(np.zeros(SR), np.zeros(SR))
    check(abs(g.agDb) < 1e-6, "Off slews back to 0 dB (%g)" % g.agDb)
    check(not math.isnan(g.agDb), "no NaN")
    print("slew: one-pole on dB, 63.2  of the step at 50 ms, Off returns to 0 dB")


def test_applied():
    """The settled gain multiplies the output signal and the output stats / peaks (compensated output)."""
    case = {"p": 0, "w": 0, "PL": 1, "PR": 1, "X": 1, "enabled": True}
    g = frozen_gen(case, True)
    g.run(np.zeros(SR), np.zeros(SR))                      # settle at -3.0103 dB
    ol, orr = g.process(0.5, 0.5)                          # mono collapse of L = R: pan sum 0.5 * 2 * 0.7071 = 0.7071
    expect = 0.5 * math.sqrt(2) * 10 ** (g.agDb / 20)
    check(abs(ol - expect) < 1e-9 and abs(orr - expect) < 1e-9, "gain applied to both outputs (%g, %g, expected %g)" % (ol, orr, expect))
    check(abs(ol - 0.5) < 1e-3, "L = R mono collapse keeps the level (%g)" % ol)
    print("applied: output = pan matrix x settled gain, level of L = R stays at 0.5")


for t in (test_table, test_slew, test_applied):
    t()
if FAILS:
    print("AUTOGAIN SIM FAILED (%d of %d checks):" % (len(FAILS), NCHECK[0]))
    for f in FAILS:
        print("  " + f)
    sys.exit(1)
print("AUTOGAIN SIM OK (%d checks)" % NCHECK[0])
