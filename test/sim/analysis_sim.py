#!/usr/bin/env python3
"""
analysis_sim.py  --  offline check of the gen~ analysis (split pan, stats, bands, grains) without Max

What: runs test signals through the 1:1 Python model of the gen~ (test/sim/gen_model.py) and checks the numbers:
        - grain position of a mono / one-channel signal after split_pan at several (p, w) = the expected pan
        - correlation for L = R, L = -R, independent noise (grains and slow stats), silence guard
        - band energies of 100 Hz / 1 kHz / 8 kHz sines land in the right band (>= 20 dB above the others), also
          for L = -R and at 44.1 / 48 / 96 kHz
        - time constants: smoothing of Position (20 ms) and slow stats (300 ms) reach 63.2 % after one time constant
        - grain ring: one grain per 256 samples, write index wraps at 512, meta frames hold the documented values
        - formulas against the shared table test/analysis_cases.json
      The biquad coefficients are also compared with scipy's Butterworth design when scipy is installed.
Why:  nothing of the gen~ code can be run in Max during development; this is the closest executable specification.
      A change in the genexpr files must be mirrored here, then this script must pass.
Run:  conda run -n m4l-dev python test/sim/analysis_sim.py      (about 10 seconds; manual script, not part of run_tests.py)
      Prints a summary and "ANALYSIS SIM OK", exit code 1 on any failed check.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gen_model import Gen, GR_SLOTS, GR_WIN, stereo_corr, stereo_pos  # noqa: E402,F401

ROOT = Path(__file__).resolve().parent.parent.parent


# ---------------------------------------------------------------- helpers + checks
FAILS, NCHECK, LINES = [], [0], []


def check(cond, msg):
    """Count a check; remember the message when it fails."""
    NCHECK[0] += 1
    if not cond:
        FAILS.append(msg)


def note(msg):
    """Add a summary line (printed at the end)."""
    LINES.append(msg)


def split_expect(p, w, in_l, in_r):
    """Closed-form output of the pan law for constant gains (independent of the sample code): (out L, out R) amplitude."""
    vl, vr = min(1, max(-1, p - w)), min(1, max(-1, p + w))
    tl, tr = (vl + 1) * math.pi / 4, (vr + 1) * math.pi / 4
    return math.cos(tl) * in_l + math.cos(tr) * in_r, math.sin(tl) * in_l + math.sin(tr) * in_r


def sine(n, f, sr, amp=0.5):
    """n samples of an amplitude amp sine."""
    return amp * np.sin(2 * np.pi * f * np.arange(n) / sr)


def test_formulas():
    """stereoPos / stereoCorr against the shared table."""
    table = json.loads((ROOT / "test" / "analysis_cases.json").read_text())
    for c in table["cases"]:
        check(abs(stereo_pos(c["PL"], c["PR"]) - c["pos"]) <= table["tolerance"], "table pos: " + c["name"])
        check(abs(stereo_corr(c["PL"], c["PR"], c["X"]) - c["corr"]) <= table["tolerance"], "table corr: " + c["name"])
    note("formulas: %d table cases match" % len(table["cases"]))


def test_biquads():
    """Band coefficients: -6.02 dB at the crossover (LR4); compare with scipy's Butterworth when installed."""
    g = Gen(48000)
    g.band_coefs()
    for j, fc in enumerate((300, 300, 3000, 3000)):
        b0, b1, a1, a2 = g.bdC[j * 4:j * 4 + 4]
        z = np.exp(-1j * 2 * np.pi * fc / 48000)
        h = (b0 + b1 * z + b0 * z * z) / (1 + a1 * z + a2 * z * z)
        db = 20 * np.log10(abs(h) ** 2)
        check(abs(db + 6.0206) < 0.01, "LR4 section %d: -6.02 dB at fc (got %.3f)" % (j, db))
    try:
        from scipy.signal import butter
    except ImportError:
        note("bands: LR4 sections -6.02 dB at fc (scipy not installed, coefficient comparison skipped)")
        return
    worst = 0.0
    for j, (fc, btype) in enumerate(((300, "low"), (300, "high"), (3000, "low"), (3000, "high"))):
        b, a = butter(2, fc / 24000, btype=btype)
        worst = max(worst, max(abs(x - y) for x, y in zip([b[0], b[1], a[1], a[2]], g.bdC[j * 4:j * 4 + 4])))
    check(worst < 1e-9, "coefficients vs scipy butter, worst %g" % worst)
    note("bands: LR4 sections -6.02 dB at fc, coefficients = scipy butter (max diff %.1e)" % worst)


def test_position(sr=48000):
    """Grain position of mono / one-channel input after the split pan; the input pair has stats only, no grains."""
    n = int(0.6 * sr)
    s = sine(n, 997, sr)
    rows = []
    for p, w, kind in ((0, 1, "mono"), (0.5, 0, "mono"), (-0.5, 0, "mono"), (0.25, 0.5, "mono"), (0.5, 1, "Lonly"),
                       (-1, 0.3, "Ronly"), (0, -1, "Lonly"), (0.3, -0.6, "Ronly")):
        g = Gen(sr)
        g.panPos, g.panWidth = p * 50, w * 100
        l = s if kind in ("mono", "Lonly") else np.zeros(n)
        r = s if kind in ("mono", "Ronly") else np.zeros(n)
        g.run(l, r)                       # 0.6 s = 30 smoothing time constants: settled
        ol, orr = split_expect(p, w, 0.0 if kind == "Ronly" else 1.0, 0.0 if kind == "Lonly" else 1.0)
        pos_e = stereo_pos(ol * ol, orr * orr)
        go = g.grains(1, 1)[0]
        check(abs(go[0] - pos_e) < 1e-6, "out position %s p=%g w=%g: %g vs %g" % (kind, p, w, go[0], pos_e))
        check(abs(go[1] - 1) < 1e-6, "out corr %s p=%g w=%g: %g" % (kind, p, w, go[1]))
        check(not g.grains(0, 512).any(), "input grain frames (path 0) stay unwritten")
        pos_in = {"mono": 0.0, "Lonly": -1.0, "Ronly": 1.0}[kind]
        pi = g.pairs[0]
        check(abs(stereo_pos(pi.stPL, pi.stPR) - pos_in) < 1e-6, "input slow-stat position %s" % kind)
        rows.append("%s p=%.2f w=%.2f -> %.4f" % (kind, p, w, go[0]))
    note("position: output grain positions match the pan law in 8 cases, input stats position and unwritten input grains checked; " + "; ".join(rows[:3]) + " ...")


def test_correlation(sr=48000):
    """Correlation of L = R, L = -R, independent noise (grains and slow stats, identity pan); silence guard."""
    n = int(1.2 * sr)
    rng = np.random.default_rng(1)
    noise = rng.standard_normal(n) * 0.2
    other = rng.standard_normal(n) * 0.2
    got = {}
    for name, l, r, expect in (("L=R", noise, noise, 1.0), ("L=-R", noise, -noise, -1.0), ("independent", noise, other, 0.0)):
        g = Gen(sr)
        g.run(l, r)
        grains = g.grains(1, 100)
        if name == "independent":
            m, sd = grains[:, 1].mean(), grains[:, 1].std()
            check(abs(m) < 0.05 and sd < 0.15, "independent noise grain corr mean %.3f sd %.3f" % (m, sd))
            check(abs(g.meta[7]) < 0.1, "independent noise slow corr %.3f" % g.meta[7])
            got[name] = "grain mean %.3f sd %.3f, slow %.3f" % (m, sd, g.meta[7])
        else:
            check(np.all(np.abs(grains[:, 1] - expect) < 1e-9), "%s grain corr" % name)
            check(abs(g.meta[7] - expect) < 1e-6, "%s slow corr in %.6f" % (name, g.meta[7]))
            got[name] = "%.3f" % g.meta[7]
    g = Gen(sr)
    g.run(np.zeros(4096), np.zeros(4096))
    gr = g.grains(1, 1)[0]
    check(gr[0] == 0 and gr[1] == 1 and gr[2] == gr[3] == gr[4] == 0, "silence grain: %s" % gr)
    check(g.meta[7] == 1 and g.meta[10] == 1, "silence slow corr")
    note("correlation: L=R %s, L=-R %s, independent %s; silence -> pos 0, corr 1" % (got["L=R"], got["L=-R"], got["independent"]))


def test_bands():
    """Sines in the right band, >= 20 dB above the others, at 3 sample rates; also anti-phase."""
    out = []
    for sr in (44100, 48000, 96000):
        for freq, idx, name in ((100, 0, "low"), (1000, 1, "mid"), (8000, 2, "high")):
            for sign in (1.0, -1.0):
                s = sine(int(0.25 * sr), freq, sr, 0.5)
                g = Gen(sr)
                g.run(s, sign * s)
                e = g.grains(1, 8)[:, 2:5].mean(axis=0)
                db = 10 * np.log10(np.maximum(e, 1e-30))
                sep = db[idx] - max(db[i] for i in range(3) if i != idx)
                ref = 10 * np.log10(0.125)       # amplitude 0.5 sine: mean power 0.125 per channel
                check(sep >= 20, "%d Hz at %d Hz sr (sign %+d): separation %.1f dB" % (freq, sr, sign, sep))
                check(abs(db[idx] - ref) < 1.5, "%d Hz band level %.2f dB vs expected %.2f" % (freq, db[idx], ref))
                if sr == 48000 and sign > 0:
                    out.append("%d Hz -> %s, +%.0f dB" % (freq, name, sep))
    note("bands (48 kHz, L=R): " + "; ".join(out) + "; 44.1 / 96 kHz and L=-R also >= 20 dB")


def test_time_constants(sr=48000):
    """Position smoothing 20 ms and slow stats 300 ms: 63.2 % after one time constant."""
    g = Gen(sr)
    g.panPos = 50.0
    g.panWidth = 100.0
    for _ in range(int(0.020 * sr)):
        g.process(0.0, 0.0)
    frac = g.smP
    check(abs(frac - 0.632) < 0.01, "smoothing after 20 ms: %.3f" % frac)
    g = Gen(sr)
    s = sine(int(0.3 * sr), 1000, sr, 1.0)
    g.run(s, np.zeros(len(s)))
    frac2 = g.pairs[0].stPL / 0.5
    check(abs(frac2 - 0.632) < 0.02, "stats after 300 ms: %.3f" % frac2)
    note("time constants: position smoothing %.3f at 20 ms, slow power %.3f at 300 ms (target 0.632)" % (frac, frac2))


def test_ring(sr=48000):
    """One grain per 256 samples, write index wraps at 512, meta frames, window means of a DC level."""
    g = Gen(sr)
    n = 256 * 515
    g.run(np.full(n, 0.1), np.full(n, 0.1))
    check(g.ticks == 515, "ticks %d" % g.ticks)
    check(g.meta[2] == 3 and g.meta[3] == 512 and g.meta[4] == sr and g.meta[11] == 256, "meta frames 2 / 3 / 4 / 11: %s" % g.meta[:12])
    check(g.meta[2] == g.grIdx, "meta write index = next slot")
    gr = g.grains(1, 512)
    check(np.allclose(gr[:, 0], 0, atol=1e-12) and np.allclose(gr[:, 1], 1), "all 512 slots written, mono input")
    check(abs(gr[0, 2] - 0.01) < 1e-9 and gr[0, 3] < 1e-9 and gr[0, 4] < 1e-9, "DC 0.1: window power 0.01 in the low band, %s" % gr[0])
    settle = 0.01 * (1 - math.exp(-n / sr / 0.3))      # one-pole step response after n samples
    check(abs(g.meta[5] - settle) < 1e-7 and abs(g.meta[6] - settle) < 1e-7, "slow power of DC 0.1 = %g (%g)" % (settle, g.meta[5]))
    note("ring: 515 windows -> next slot %d (wrapped), ring %d, samplerate %d, window %d; DC 0.1 -> window power %.4f in the low band"
         % (g.meta[2], g.meta[3], g.meta[4], g.meta[11], gr[0, 2]))


def main():
    """Run every check, print the summary."""
    test_formulas()
    test_biquads()
    test_position()
    test_correlation()
    test_bands()
    test_time_constants()
    test_ring()
    for line in LINES:
        print("  " + line)
    if FAILS:
        print("ANALYSIS SIM FAILED (%d of %d checks):" % (len(FAILS), NCHECK[0]))
        for f in FAILS:
            print("  " + f)
        return 1
    print("ANALYSIS SIM OK (%d checks)" % NCHECK[0])
    return 0


if __name__ == "__main__":
    sys.exit(main())
