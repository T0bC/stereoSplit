#!/usr/bin/env python3
"""demo_data.py -- precompute the analysis data of the stereoSplit browser demo.

WHAT  Synthesises four stereo test signals (no samples), runs them through the analysis of the gen~ model
      (test/sim/gen_model.py: 256-sample grains, LR4 bands at 300 / 3000 Hz, applied here to the demo INPUT; the device
      itself only analyses bands / grains of its output) and writes one script file per signal to
      site/data/<id>.js. Per grain it stores the window powers PL = <L^2>, PR = <R^2> and the cross term X = <L R>,
      broadband and for the low / mid / high band. Also writes test/demo_model_cases.json, reference numbers of the
      gen~ model for the browser output model (test/demo_model_test.js).
WHY   The demo page runs the device's real drawing code. The page applies the split-pan matrix to these input
      statistics itself (site/demo_model.js), so no audio and no filtering happen in the browser.
SIGNALS  pad    wide pad: chord of detuned saws, independent partials per channel (correlation about 0)
         mono   mono voice-like tone: vibrato phrase with formant-shaped harmonics, L = R (correlation +1)
         drums  kick / snare / hats panned a little, snare room noise decorrelated
         anti   arpeggio with R = -L (correlation -1: cancels in mono)
FILE FORMAT  site/data/<id>.js sets window.DEMO_DATA["<id>"] = { label, sr, grain, n, d } with d = 12 arrays of n numbers
         (4 significant digits): 0..2 broadband PL, PR, X; 3..5 low band PL, PR, X; 6..8 mid; 9..11 high.
         A band's PL / PR are the mean power of the band-filtered channel (the gen~'s band energy of the output pair
         is 0.5 (PL + PR) of that band). Loops are N = 1724 grains = 441344 samples at 44.1 kHz (10.008 s).
USAGE  conda run -n m4l-dev python tools/demo_data.py [--only pad|mono|drums|anti] [--no-fixture]
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "test" / "sim"))
from gen_model import GR_WIN, Gen, Pair, stereo_corr, stereo_pos  # noqa: E402

SR = 44100
NGRAIN = 1724
N = NGRAIN * GR_WIN
DF = SR / N                       # frequency grid: multiples of DF repeat exactly every loop
TARGET_RMS = 0.11                 # about -19 dBFS per channel
LABELS = {"pad": "Wide pad", "mono": "Mono voice", "drums": "Drums", "anti": "Anti-phase"}


def per(f):
    """Nearest frequency that repeats exactly over the loop."""
    return round(f / DF) * DF


def t_axis():
    """Time axis of one loop in seconds."""
    return np.arange(N) / SR


def level(l, r):
    """Scale a stereo pair so the louder channel has the target RMS, peak <= 0.9 (relative levels are kept)."""
    rms = max(np.sqrt(np.mean(l * l)), np.sqrt(np.mean(r * r)))
    k = min(TARGET_RMS / rms, 0.9 / max(abs(l).max(), abs(r).max()))
    return l * k, r * k


def make_pad(rng):
    """Wide pad: chord of detuned saw voices, each channel with its own detune, phases and tremolo."""
    t = t_axis()
    chans = []
    for ch in range(2):
        y = np.zeros(N)
        for f0 in (110.0, 164.8, 220.0, 261.6, 329.6, 493.9):
            for v in range(3):
                f = per(f0 * (1 + rng.uniform(-0.006, 0.006)))
                trem = 0.75 + 0.25 * np.sin(2 * math.pi * per(rng.uniform(0.15, 0.5)) * t + rng.uniform(0, 6.28))
                for k in range(1, 15):
                    if f * k < 9000:
                        y += trem * np.sin(2 * math.pi * f * k * t + rng.uniform(0, 6.28)) / k ** 1.1
        chans.append(y)
    common = 0.12 * sum(np.sin(2 * math.pi * per(f) * t) for f in (110.0, 220.0, 329.6))
    return level(chans[0] + common, chans[1] + common)


def make_mono(rng):
    """Mono voice: a phrase of notes with vibrato, formant-shaped harmonics, breath noise; silent between notes."""
    y = np.zeros(N)
    notes = [(0.3, 1.3, 220.0), (1.6, 2.5, 261.6), (2.8, 4.1, 329.6), (4.5, 5.3, 293.7), (5.6, 7.0, 246.9),
             (7.3, 8.2, 196.0), (8.4, 9.9, 220.0)]
    for a, b, f in notes:
        i0, i1 = int(a * SR), int(b * SR)
        tt = np.arange(i1 - i0) / SR
        env = np.minimum(1, tt / 0.04) * np.minimum(1, (tt[-1] - tt) / 0.12)
        fi = f * (1 + 0.012 * np.sin(2 * math.pi * 5.5 * tt) * np.minimum(1, tt / 0.4))
        ph = 2 * math.pi * np.cumsum(fi) / SR
        v = np.zeros(len(tt))
        for k in range(1, 30):
            fk = f * k
            if fk < 10000:
                form = np.exp(-((fk - 700) / 350) ** 2) + 0.6 * np.exp(-((fk - 1250) / 500) ** 2) + 0.15 * np.exp(-((fk - 3000) / 900) ** 2)
                v += (0.06 + form) * np.sin(k * ph) / k ** 0.7
        breath = np.diff(rng.standard_normal(len(tt) + 1)) * 0.02
        y[i0:i1] += env * (v + breath)
    l, _ = level(y, y)
    return l, l.copy()


def pan_gains(v):
    """Constant-power pan gains (L, R) for a pan v in -1..1 (Live's split-pan law)."""
    th = (v + 1) * math.pi / 4
    return math.cos(th), math.sin(th)


def add_hit(l, r, sig, start, pan):
    """Add a mono hit panned to pan at sample start (wrapping around the loop end)."""
    gl, gr = pan_gains(pan)
    idx = (start + np.arange(len(sig))) % N
    l[idx] += gl * sig
    r[idx] += gr * sig


def make_drums(rng):
    """Drums at 120 BPM: kick on 1 and 3 (pan -0.12), snare on 2 and 4 (+0.18 with wide room noise), 8th hats alternating."""
    l, r = np.zeros(N), np.zeros(N)
    beat = N / 40.0                                   # 5 bars of 4 beats
    th = np.arange(int(0.5 * SR)) / SR
    kick = np.sin(2 * math.pi * (45 * th + 105 * 0.045 * (1 - np.exp(-th / 0.045)))) * np.exp(-th / 0.12) * 1.3
    kick[:40] += np.linspace(0.6, 0, 40)
    ts = np.arange(int(0.4 * SR)) / SR
    hat_len = int(0.08 * SR)
    for b in range(40):
        s0 = int(b * beat)
        if b % 4 in (0, 2):
            add_hit(l, r, kick, s0, -0.12)
        if b % 4 in (1, 3):
            noise = np.diff(rng.standard_normal(len(ts) + 1)) * np.exp(-ts / 0.07)
            tone = np.sin(2 * math.pi * 190 * ts) * np.exp(-ts / 0.05)
            snare = 0.5 * noise + 0.6 * tone
            room = [0.25 * np.diff(rng.standard_normal(len(ts) + 1)) * np.exp(-ts / 0.16) for _ in range(2)]
            add_hit(l, r, snare, s0, 0.18)
            idx = (s0 + np.arange(len(ts))) % N
            l[idx] += room[0]
            r[idx] += room[1]
        for h in range(2):
            hs = int(s0 + h * beat / 2)
            hn = np.diff(np.diff(rng.standard_normal(hat_len + 2))) * np.exp(-np.arange(hat_len) / (0.012 * SR)) * 0.35
            add_hit(l, r, hn, hs, 0.45 if (b * 2 + h) % 2 else -0.4)
    return level(l, r)


def make_anti(rng):
    """Anti-phase arpeggio: a mono saw / square mix with R = -L (correlation -1)."""
    t = t_axis()
    step = N / 80.0                                    # 16th notes of the loop
    seq = [110.0, 164.8, 220.0, 329.6, 261.6, 220.0, 164.8, 130.8]
    y = np.zeros(N)
    for s in range(80):
        f = per(seq[s % len(seq)] * (2 if (s // 16) % 2 else 1))
        i0, i1 = int(s * step), int((s + 1) * step)
        tt = t[i0:i1] - t[i0]
        env = np.exp(-tt / 0.16) * np.minimum(1, tt / 0.004)
        v = np.zeros(len(tt))
        for k in range(1, 20):
            if f * k < 9000:
                v += np.sin(2 * math.pi * f * k * tt) / k
        y[i0:i1] += env * v
    y += 0.25 * np.sin(2 * math.pi * per(55.0) * t)
    l, _ = level(y, y)
    return l, -l


def analyse(left, right, sr, warm=None):
    """Grain statistics of a stereo signal: array (n, 12) of broadband and low / mid / high band PL, PR, X per grain.

    Bands use the gen model's LR4 filters (Gen.bands) on L, R and L + R separately (the filters are linear, so the
    power of the sum gives the cross term). warm = (l, r) tail played first to settle the filters; not recorded."""
    gen = Gen(sr)
    gen.band_coefs()
    st = [Pair(0), Pair(1), Pair(2)]
    if warm is not None:
        for a, b in zip(*warm):
            gen.bands(st[0], float(a), 0.0)
            gen.bands(st[1], float(b), 0.0)
            gen.bands(st[2], float(a + b), 0.0)
    n = len(left) // GR_WIN
    acc = np.zeros((len(left), 9))
    for i in range(len(left)):
        a, b = float(left[i]), float(right[i])
        acc[i, 0:3] = gen.bands(st[0], a, 0.0)
        acc[i, 3:6] = gen.bands(st[1], b, 0.0)
        acc[i, 6:9] = gen.bands(st[2], a + b, 0.0)
    g = acc[:n * GR_WIN].reshape(n, GR_WIN, 9).mean(axis=1) * 2          # mean power per band, per stream
    ll, rr = left[:n * GR_WIN].reshape(n, GR_WIN), right[:n * GR_WIN].reshape(n, GR_WIN)
    out = np.zeros((n, 12))
    out[:, 0], out[:, 1], out[:, 2] = (ll * ll).mean(1), (rr * rr).mean(1), (ll * rr).mean(1)
    for b in range(3):
        pl, pr, ps = g[:, b], g[:, 3 + b], g[:, 6 + b]
        out[:, 3 + 3 * b], out[:, 4 + 3 * b], out[:, 5 + 3 * b] = pl, pr, (ps - pl - pr) / 2
    return out


def fmt(v):
    """Number as compact JSON text (4 significant digits)."""
    return "0" if v == 0 else ("%.4g" % v)


def write_data(name, stats, outdir):
    """Write site/data/<name>.js."""
    rows = ",".join("[" + ",".join(fmt(v) for v in stats[:, j]) + "]" for j in range(12))
    head = '{"label":"%s","sr":%d,"grain":%d,"n":%d,"d":[%s]}' % (LABELS[name], SR, GR_WIN, len(stats), rows)
    text = ("/* %s.js -- generated by tools/demo_data.py: grain statistics of the '%s' demo signal. */\n"
            "window.DEMO_DATA = window.DEMO_DATA || {};\nwindow.DEMO_DATA[\"%s\"] = %s;\n" % (name, LABELS[name], name, head))
    (outdir / (name + ".js")).write_text(text, encoding="utf-8")
    return len(text)


def make_fixture():
    """Reference numbers: sines with whole periods per grain through the gen model at settled p / w / Auto Gain."""
    sr = 16000
    cases = []
    n = 188 * GR_WIN                                    # about 3 s, a whole number of grains (windows align with the gen's)
    t = np.arange(n) / sr
    freqs = (4 * sr / GR_WIN, 16 * sr / GR_WIN, 80 * sr / GR_WIN)         # 250 / 1000 / 5000 Hz
    sets = [
        ("identity", 0, 100, 1, (1.0, 0.7), (0.0, 0.6)),
        ("narrow left, Auto Gain", -30, 60, 1, (0.8, 0.5), (0.4, 1.9)),
        ("swapped, Auto Gain off", 20, -70, 0, (0.6, 0.9), (0.0, 1.1)),
        ("anti-phase, mono collapse", 0, 20, 1, (0.7, 0.7), (0.0, math.pi)),
    ]
    for name, pos, wid, ag, amp, ph in sets:
        l = sum(amp[0] * a * np.sin(2 * math.pi * f * t) for f, a in zip(freqs, (0.3, 0.6, 0.2)))
        r = sum(amp[1] * a * np.sin(2 * math.pi * f * t + ph[1] + k * ph[0]) for k, (f, a) in enumerate(zip(freqs, (0.3, 0.6, 0.2))))
        gen = Gen(sr)
        gen.panPos, gen.panWidth, gen.autoGain = float(pos), float(wid), float(ag)
        gen.run(l, r)
        tail = slice(n - 4 * GR_WIN, n)
        stats = analyse(l[tail], r[tail], sr, warm=(l[n - 4 * GR_WIN - 2000:n - 4 * GR_WIN], r[n - 4 * GR_WIN - 2000:n - 4 * GR_WIN]))[-1]
        og = gen.grains(1, 1)[0]
        cases.append({"name": name, "position": pos, "width": wid, "autoGain": ag, "input": [float("%.9g" % v) for v in stats],
                      "expect": {"pos": float("%.9g" % og[0]), "corr": float("%.9g" % og[1]), "eLow": float("%.9g" % og[2]),
                                 "eMid": float("%.9g" % og[3]), "eHigh": float("%.9g" % og[4]), "gainDb": float("%.9g" % gen.meta[12])}})
    doc = {"sr": sr, "note": "Reference numbers of test/sim/gen_model.py for site/demo_model.js (test/demo_model_test.js). "
           "input = grain statistics (12 values, see tools/demo_data.py) of sines with whole periods per grain; expect = newest "
           "output grain (path 1) and the applied Auto Gain dB after 3 s. position / width in parameter units.", "cases": cases}
    (ROOT / "test" / "demo_model_cases.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    return len(cases)


def main():
    """Generate the data files and the fixture."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=sorted(LABELS))
    ap.add_argument("--no-fixture", action="store_true")
    args = ap.parse_args()
    outdir = ROOT / "site" / "data"
    outdir.mkdir(parents=True, exist_ok=True)
    makers = {"pad": make_pad, "mono": make_mono, "drums": make_drums, "anti": make_anti}
    total = 0
    for i, (name, fn) in enumerate(makers.items()):
        if args.only and args.only != name:
            continue
        l, r = fn(np.random.default_rng(100 + i))
        warm = (l[-int(0.5 * SR):], r[-int(0.5 * SR):])
        stats = analyse(l, r, SR, warm)
        size = write_data(name, stats, outdir)
        total += size
        corr = [stereo_corr(*row[:3]) for row in stats[::40]]
        print("%-6s %6d bytes  mean corr %+.2f  mean pos %+.2f  peak %.2f" % (
            name, size, np.mean(corr), np.mean([stereo_pos(*row[:2]) for row in stats[::40]]), max(abs(l).max(), abs(r).max())))
    if not args.no_fixture:
        print("fixture: %d cases" % make_fixture())
    print("data total %d bytes" % total)


if __name__ == "__main__":
    main()
