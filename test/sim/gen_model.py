"""
gen_model.py  --  sample-by-sample Python model of the stereoSplit gen~ (split pan + analysis)

What: re-implements 1:1 (names kept) gen/main.genexpr and gen/lib/{split_pan,autogain,stereo_funcs,stereo_stats,bands,grains}.genexpr:
      Gen(sr).process(in1, in2) -> (out1, out2) per sample, with the meta frames (Gen.meta) and the grain ring (Gen.grain)
      filled exactly like the buffers of the device. The input pair has slow stats only; bands and grains run for the
      output pair (grain path 1), the input grain frames (path 0) stay 0 like the unwritten buffer.
Why:  nothing of the gen~ code can be run in Max during development; this is the closest executable specification.
      A change in the genexpr files must be mirrored here; test/sim/analysis_sim.py checks the numbers.
Assumption: a gen~ History behaves like a variable inside one sample (a read after an assignment sees the new value).
"""

import math

import numpy as np

GR_WIN = 256          # samples per grain
GR_SLOTS = 512        # grain ring size


# ---------------------------------------------------------------- stereo_funcs.genexpr
def stereo_pos(pl, pr):
    """stereoPos: position -1..1 from the channel powers (0 for silence)."""
    r = 0.0
    if pl + pr >= 1e-10:
        r = math.atan2(math.sqrt(pr), math.sqrt(pl)) * 1.2732395447351628 - 1
    return r


def stereo_corr(pl, pr, x):
    """stereoCorr: correlation -1..1 (1 for silence or one silent channel)."""
    tot = pl + pr
    r = 1.0
    if tot >= 1e-10 and pl * pr > 1e-8 * tot * tot:
        r = min(1.0, max(-1.0, x / math.sqrt(pl * pr)))
    return r


def auto_gain_db(pl, pr, x, g_ll, g_lr, g_rl, g_rr):
    """autoGainDb: dB gain that restores the input power after the pan matrix, clamped to +-6 (0 for silence)."""
    pin = pl + pr
    pout = (g_ll * g_ll + g_lr * g_lr) * pl + (g_rl * g_rl + g_rr * g_rr) * pr + 2 * (g_ll * g_rl + g_lr * g_rr) * x
    r = 0.0
    if pin >= 1e-10 and pout >= 1e-10:
        r = min(6.0, max(-6.0, 4.342944819032518 * math.log(pin / pout)))
    return r


# ---------------------------------------------------------------- one analysed pair (stats + bands + grains)
class Pair:
    """State of one analysed pair (path 0 = input: stats only in the gen~, 1 = output: stats + bands + grains).
    The band / grain state exists for every pair so tools (tools/demo_data.py) can run the band filters on any signal."""

    def __init__(self, path):
        self.path = path
        self.stPL = self.stPR = self.stX = 0.0
        self.stCorr = 1.0
        self.bdZ = [0.0] * 32
        self.bdV = [0.0] * 4
        self.grS = [0.0] * 6      # grSL, grSR, grSX, grELo, grEMid, grEHi


class Gen:
    """The whole gen~ of the device: process(in1, in2) -> (out1, out2) per sample."""

    def __init__(self, sr):
        self.sr = float(sr)
        self.panPos = 0.0
        self.panWidth = 100.0
        self.autoGain = 1.0
        self.meterDecayMs = 300.0
        self.meta = [0.0] * 16
        self.grain = [0.0] * (GR_SLOTS * 10)
        self.smP, self.smW = 0.0, 1.0
        self.smCoef, self.smSrLast = 0.001, -1.0
        self.agDb, self.agCoef, self.agSrLast = 0.0, 0.001, -1.0
        self.pkL = self.pkR = 0.0
        self.mDecay, self.mSrLast, self.mDecLast = 0.999, -1.0, -1.0
        self.grCnt, self.grIdx = 0, 0
        self.stCoef, self.stSrLast = 0.001, -1.0
        self.bdC = [0.0] * 16
        self.bdSrLast = -1.0
        self.pairs = [Pair(0), Pair(1)]
        self.ticks = 0

    def band_coefs(self):
        """bands.genexpr coefficient block (4 sections x b0, b1, a1, a2)."""
        for j in range(4):
            w0 = 6.283185307179586 * (300 if j < 2 else 3000) / self.sr
            cs = math.cos(w0)
            al = math.sin(w0) * 0.7071067811865476
            a0 = 1 + al
            lp = 1 if (j - 2 * math.floor(j * 0.5) < 0.5) else 0
            b0 = (1 - cs) * 0.5 / a0 if lp else (1 + cs) * 0.5 / a0
            b1 = (1 - cs) / a0 if lp else -(1 + cs) / a0
            self.bdC[j * 4:j * 4 + 4] = [b0, b1, -2 * cs / a0, (1 - al) / a0]

    def bands(self, pr, an_l, an_r):
        """bands.genexpr per-sample block: returns (bdPLo, bdPMid, bdPHi)."""
        c, z, v = self.bdC, pr.bdZ, pr.bdV
        out = [0.0, 0.0, 0.0]
        for s in range(2):
            x = an_l if s < 0.5 else an_r
            for j in range(4):
                y = x if j < 2 else v[1]
                for q in range(2):
                    k = ((s * 4 + j) * 2 + q) * 2
                    b0 = c[j * 4]
                    o = b0 * y + z[k]
                    z[k] = c[j * 4 + 1] * y - c[j * 4 + 2] * o + z[k + 1]
                    z[k + 1] = b0 * y - c[j * 4 + 3] * o
                    y = o
                v[j] = y
            out[0] += 0.5 * v[0] * v[0]
            out[1] += 0.5 * v[2] * v[2]
            out[2] += 0.5 * v[3] * v[3]
        return out

    def analyse(self, pr, an_l, an_r, tick):
        """stereo_stats.genexpr for one pair; bands.genexpr + grains.genexpr as well for the output pair (path 1)."""
        pr.stPL += self.stCoef * (an_l * an_l - pr.stPL)
        pr.stPR += self.stCoef * (an_r * an_r - pr.stPR)
        pr.stX += self.stCoef * (an_l * an_r - pr.stX)
        if tick:
            pr.stCorr = stereo_corr(pr.stPL, pr.stPR, pr.stX)
        if pr.path != 1:
            return
        lo, mid, hi = self.bands(pr, an_l, an_r)
        g = pr.grS
        g[0] += an_l * an_l
        g[1] += an_r * an_r
        g[2] += an_l * an_r
        g[3] += lo
        g[4] += mid
        g[5] += hi
        if tick:
            inv = 1.0 / GR_WIN
            pl, prr, x = g[0] * inv, g[1] * inv, g[2] * inv
            base = self.grIdx * 10 + pr.path * 5
            self.grain[base:base + 5] = [stereo_pos(pl, prr), stereo_corr(pl, prr, x), g[3] * inv, g[4] * inv, g[5] * inv]
            pr.grS = [0.0] * 6

    def auto_gain(self, out_l, out_r, g_ll, g_lr, g_rl, g_rr):
        """autogain.genexpr: slew the dB gain towards the target (input stats of the previous sample) and scale the outputs."""
        if self.sr != self.agSrLast:
            self.agCoef = 1 - math.exp(-1 / (0.05 * self.sr))
            self.agSrLast = self.sr
        p0 = self.pairs[0]
        target = 0.0
        if self.autoGain > 0.5:
            target = auto_gain_db(p0.stPL, p0.stPR, p0.stX, g_ll, g_lr, g_rl, g_rr)
        self.agDb += self.agCoef * (target - self.agDb)
        if target == 0 and abs(self.agDb) < 1e-6:
            self.agDb = 0.0
        lin = math.exp(self.agDb * 0.11512925464970229)
        return out_l * lin, out_r * lin

    def process(self, in1, in2):
        """main.genexpr + split_pan.genexpr for one sample."""
        sr = self.sr
        if sr != self.smSrLast:
            self.smCoef = 1 - math.exp(-1 / (0.020 * sr))
            self.smSrLast = sr
        if sr != self.stSrLast:
            self.stCoef = 1 - math.exp(-1 / (0.3 * sr))
            self.stSrLast = sr
        if sr != self.bdSrLast:
            self.band_coefs()
            self.bdSrLast = sr
        if sr != self.mSrLast or self.meterDecayMs != self.mDecLast:
            self.mDecay = math.exp(-1 / (max(self.meterDecayMs, 1) * 0.001 * sr))
            self.mSrLast, self.mDecLast = sr, self.meterDecayMs
        self.smP += self.smCoef * (self.panPos * 0.02 - self.smP)
        self.smW += self.smCoef * (self.panWidth * 0.01 - self.smW)
        vl = min(1.0, max(-1.0, self.smP - self.smW))
        vr = min(1.0, max(-1.0, self.smP + self.smW))
        thl, thr = (vl + 1) * 0.7853981633974483, (vr + 1) * 0.7853981633974483
        g_ll, g_lr, g_rl, g_rr = math.cos(thl), math.sin(thl), math.cos(thr), math.sin(thr)
        out_l = g_ll * in1 + g_rl * in2
        out_r = g_lr * in1 + g_rr * in2
        out_l, out_r = self.auto_gain(out_l, out_r, g_ll, g_lr, g_rl, g_rr)
        self.pkL = max(abs(out_l), self.pkL * self.mDecay)
        self.pkR = max(abs(out_r), self.pkR * self.mDecay)
        self.grCnt += 1
        tick = False
        if self.grCnt >= GR_WIN:
            tick = True
            self.grCnt = 0
        self.analyse(self.pairs[0], in1, in2, tick)
        self.analyse(self.pairs[1], out_l, out_r, tick)
        if tick:
            nxt = self.grIdx + 1
            if nxt >= GR_SLOTS:
                nxt = 0
            self.grIdx = nxt
            p0, p1 = self.pairs
            self.meta[:13] = [self.pkL, self.pkR, nxt, GR_SLOTS, sr, p0.stPL, p0.stPR, p0.stCorr,
                              p1.stPL, p1.stPR, p1.stCorr, GR_WIN, self.agDb]
            self.ticks += 1
        return out_l, out_r

    def run(self, left, right):
        """Process arrays; returns (out_l, out_r)."""
        ol, orr = np.zeros(len(left)), np.zeros(len(left))
        for i in range(len(left)):
            ol[i], orr[i] = self.process(float(left[i]), float(right[i]))
        return ol, orr

    def grains(self, path, n):
        """The n newest grains of a path as an (n, 5) array (pos, corr, eLow, eMid, eHigh), newest first."""
        out = []
        for i in range(n):
            slot = (self.grIdx - 1 - i) % GR_SLOTS
            b = slot * 10 + path * 5
            out.append(self.grain[b:b + 5])
        return np.array(out)
