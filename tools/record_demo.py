"""Record the README animations (GIF + poster PNG + animated WebP) from site/index.html.

GitHub renders no JavaScript, so the demo page is captured as looping images instead. The page is opened with
the #record hash: its clock then advances only through DEMO.recordStep(ms), so every frame is exact and the
result is deterministic. Each frame is an element screenshot of the device replica (title bar included),
assembled with Pillow (one shared palette per animation, no dithering, optimised GIF).

Scenarios (lists of steps, see run_script):
  hero  about 5 s: wide pad, the point glides to the right and back, then the whiskers narrow to 30 % and widen again.
  tour  about 12 s: mono voice (MONO chip, width has no effect), drums with width going negative (L/R SWAP, Auto
        Gain readout changing), anti-phase signal (particles near the centre) collapsing when width reaches 0.

Usage: conda run -n m4l-dev python tools/record_demo.py [--fps 25] [--scale 2] [--out site/media] [--only hero|tour]
Needs: pip install playwright pillow; python -m playwright install chromium (see environment.yml).
"""
import argparse
import io
import pathlib

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
LABELS = {"pad": "Wide pad", "mono": "Mono voice", "drums": "Drums", "anti": "Anti-phase"}   # data labels per signal id
SETTLE_MS = 700          # silent run after a signal change: particles and the slow statistics settle before frames count

# Steps: ("signal", id, caption) | ("set", position, width) | ("hold", ms) | ("ramp", ms, position, width).
HERO = [
    ("signal", "pad", ""), ("set", 0, 100), ("hold", 500),
    ("ramp", 1300, 30, 100), ("hold", 200), ("ramp", 1300, 0, 100), ("hold", 150),
    ("ramp", 900, 0, 30), ("hold", 200), ("ramp", 900, 0, 100),
]
TOUR = [
    ("signal", "mono", "Mono voice: one line on the arc, MONO chip, no whiskers"), ("set", 0, 100), ("hold", 700),
    ("ramp", 1100, 0, 30), ("ramp", 1100, 0, 100),
    ("signal", "drums", "Drums: width past 0 swaps left and right"), ("set", 0, 100), ("hold", 500),
    ("ramp", 900, 20, 100), ("ramp", 1700, 20, -100), ("hold", 400), ("ramp", 1100, 0, 100),
    ("signal", "anti", "Anti-phase: correlation -1, cancels in mono"), ("set", 0, 100), ("hold", 1100),
    ("ramp", 1400, 0, 0), ("hold", 700),
]
CSS = (".pulse{animation:none!important;outline:none!important}#debug{display:none!important}"
       ".caption{height:16px;background:#2b2b2b;color:#c9c9c9;font:11px/16px 'Helvetica Neue',Arial,sans-serif;padding-left:8px}")


def smooth(t):
    """Smoothstep easing of t in 0..1."""
    return t * t * (3 - 2 * t)


def pick_signal(page, sid):
    """Select a demo signal through the page UI and wait until its data is the active one."""
    page.evaluate("id => DEMOUI.setSignal(id)", sid)
    page.wait_for_function("l => { const s = DEMO.state.sig; return s && s.label === l; }", arg=LABELS[sid])


def run_script(page, steps, fps, el, caption_el):
    """Play the steps on the virtual clock; return the device screenshots (PIL images) of the recorded parts."""
    step_ms = 1000 / fps
    frames, pos, wid = [], 0.0, 100.0

    def tick(record):
        """Advance one frame; keep it when record is true."""
        page.evaluate("ms => DEMO.recordStep(ms)", step_ms)
        if record:
            frames.append(Image.open(io.BytesIO(el.screenshot())).convert("RGB"))

    def run_ms(ms, record, p1=None, w1=None):
        """Run ms of the clock, moving the parameters from the current values to p1 / w1 (eased)."""
        nonlocal pos, wid
        n = max(1, round(ms / step_ms))
        p0, w0 = pos, wid
        for i in range(1, n + 1):
            if p1 is not None:
                f = smooth(i / n)
                pos, wid = p0 + (p1 - p0) * f, w0 + (w1 - w0) * f
                page.evaluate("v => DEMO.setParams(v[0], v[1])", [pos, wid])
            tick(record)

    for s in steps:
        if s[0] == "signal":
            pick_signal(page, s[1])
            if caption_el is not None:
                page.evaluate("t => { document.querySelector('.caption').textContent = t; }", s[2])
            pos, wid = 0.0, 100.0
            page.evaluate("DEMO.setParams(0, 100)")
            run_ms(SETTLE_MS, False)
        elif s[0] == "set":
            pos, wid = float(s[1]), float(s[2])
            page.evaluate("v => DEMO.setParams(v[0], v[1])", [pos, wid])
        elif s[0] == "hold":
            run_ms(s[1], True)
        elif s[0] == "ramp":
            run_ms(s[1], True, float(s[2]), float(s[3]))
    return frames


def save(frames, out, name, fps):
    """Write <name>.gif (shared palette, optimised), <name>.webp (lossy) and <name>.png (middle frame poster)."""
    dur = round(1000 / fps)
    sample = frames[:: max(1, len(frames) // 14)]       # one palette from a sample keeps colours stable between frames
    w, h = sample[0].size
    sheet = Image.new("RGB", (w, h * len(sample)))
    for i, f in enumerate(sample):
        sheet.paste(f, (0, i * h))
    pal = sheet.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    gif = out / (name + ".gif")
    q[0].save(gif, save_all=True, append_images=q[1:], duration=dur, loop=0, optimize=True, disposal=1)
    webp = out / (name + ".webp")
    frames[0].save(webp, save_all=True, append_images=frames[1:], duration=dur, loop=0, quality=80, method=4)
    frames[len(frames) // 2].save(out / (name + ".png"))
    return gif, webp


def main():
    """Parse the options, record the scenarios and print file sizes."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--fps", type=int, default=25)
    ap.add_argument("--scale", type=float, default=2)
    ap.add_argument("--out", default="site/media")
    ap.add_argument("--only", choices=["hero", "tour"])
    ap.add_argument("--frames-dir", default=None, help="also write every frame as PNG here (for checking)")
    a = ap.parse_args()
    out = pathlib.Path(a.out)
    if not out.is_absolute():
        out = ROOT / out
    out.mkdir(parents=True, exist_ok=True)
    url = (ROOT / "site" / "index.html").as_uri() + "#record"
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        for name, steps in (("hero", HERO), ("tour", TOUR)):
            if a.only and a.only != name:
                continue
            ctx = br.new_context(viewport={"width": 1300, "height": 900}, device_scale_factor=a.scale)
            page = ctx.new_page()
            page.goto(url)
            page.wait_for_function("() => window.DEMO && DEMO.recording && DEMO.state.sig")
            page.add_style_tag(content=CSS)
            if name == "tour":
                page.evaluate("() => { const c = document.createElement('div'); c.className = 'caption';"
                              " document.querySelector('.devwrap').appendChild(c); }")
            frames = run_script(page, steps, a.fps, page.locator(".devwrap"), True if name == "tour" else None)
            gif, webp = save(frames, out, "stereosplit-" + name, a.fps)
            if a.frames_dir:
                d = pathlib.Path(a.frames_dir)
                d.mkdir(parents=True, exist_ok=True)
                for i, f in enumerate(frames):
                    f.save(d / ("%s_%03d.png" % (name, i)))
            print(name, len(frames), "frames, %.1f s" % (len(frames) / a.fps), "gif %.2f MB" % (gif.stat().st_size / 1e6),
                  "webp %.2f MB" % (webp.stat().st_size / 1e6), "size", frames[0].size)
            ctx.close()
        br.close()


if __name__ == "__main__":
    main()
