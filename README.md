# stereoSplit

[![Latest release](https://img.shields.io/github/v/release/T0bC/stereoSplit?label=release)](https://github.com/T0bC/stereoSplit/releases/latest)
[![License: GPL-3.0](https://img.shields.io/github/license/T0bC/stereoSplit)](LICENSE)
[![Ableton Live 12](https://img.shields.io/badge/Ableton%20Live-12-black)](#requirements)
[![Max for Live](https://img.shields.io/badge/Max%20for%20Live-device-blueviolet)](#requirements)
[![Platform: macOS tested](https://img.shields.io/badge/platform-macOS%20tested-lightgrey)](#requirements)
[![Demo](https://img.shields.io/badge/demo-in%20your%20browser-c76a00)](https://t0bc.github.io/stereoSplit/)

A Max for Live audio effect for Ableton Live 12: place a stereo source anywhere in the stereo field by panning its left and right channels **independently**, on a visual stage with live particles.

Disclaimer: You don't need this device. You can also do it manually in Live by right clicking on the track and selecting "Split Stereo to Mono" and then panning the two mono tracks independently. This device is just a visual interface for that.

<p align="center">
  <a href="https://t0bc.github.io/stereoSplit/"><img src="site/media/stereosplit-hero.gif" width="548" alt="stereoSplit: the position point glides along the stage arc, then the width whiskers narrow and widen"></a>
</p>

**[Try the demo in your browser](https://t0bc.github.io/stereoSplit/)**: the real scope drawing code on prepared signals, drag the point and the whiskers, no Live needed, no sound. **[Download the latest release](https://github.com/T0bC/stereoSplit/releases/latest)**.

**DISCLAIMER**: This device was built with the help of Claude Code.

## What it does

The left and right input channels are panned separately, with the same constant-power law as Live's Split Stereo Pan Mode (the output nulls against Live's mixer). You can narrow, offset or mirror a stereo source without a second track. One **Position** moves the whole image, one **Width** sets how far apart the two channels sit, and the scope is the control surface.

<p align="center">
  <img src="site/media/stereosplit-tour.gif" width="548" alt="stereoSplit tour: a mono voice, drums with width going negative (L/R SWAP), an anti-phase signal that collapses at width 0">
</p>

- **Position:** where the source sits, 50L .. C .. 50R.
- **Width:** -100 .. 100 %. 100 % = unchanged, 0 % = mono, negative = left and right swapped. Each channel stops at hard left / right.
- **Smooth:** parameter changes are click-free (20 ms smoothing).
- **Auto Gain:** keeps the loudness steady while you change Position / Width, so before / after comparisons are fair (on by default).
    + The gain is predicted from the pan settings and the input, so it reacts instantly; it glides smoothly and stays within +-6 dB.
    + The button on the scope shows the gain currently applied (`AG -1.8 dB`); Off reads `AUTO GAIN`.

## How to use

The scope is the control. Everything is also an ordinary Live parameter (automation and undo work).

- **Point:** drag it along the arc to move the whole image (Position). It sits on a frame just outside the rim, so particles are never hidden.
- **Whiskers:** drag a whisker (its line or its `L` / `R` tag) to change the width; both whiskers move together. Pull one past the other and the channels swap.
    + Hold `Alt` (Option) to move only that whisker.
- **Mouse wheel:** while the point is held, each notch changes the width by 10 %. The wheel does nothing on hover, so scrolling past the device by accident changes nothing.
- **Double-click:** the point goes back to the centre, a whisker to 100 % width, an empty spot of the field resets both.
- **Hover or drag** shows the exact values next to the point (`2L · 25 %`).
- Hover any element for a short tip; Live's Info View shows the full text.

## The scope

The scope shows the **output** of the device (what you hear after placement) as particles on a stage seen from above, with you at the bottom centre.

- **Angle = position:** left to right across the arc.
- **Distance from the centre = correlation**, how alike the left and right channel are:
    + **+1 (rim): mono / focused.** Both channels carry the same signal; it is a single line on the arc.
    + **0 (middle arc): wide / unrelated.** Left and right differ, typical for pads, reverbs and stereo recordings.
    + **-1 (centre): anti-phase.** One channel is the inverse of the other. It sounds wide, but it **cancels when summed to mono**.
    + Particles below 0 are a mono-compatibility warning.
- **Colour = frequency:** red below 300 Hz, green 300 Hz - 3 kHz, blue above 3 kHz (the legend is top left). Mixed content blends the colours.
- **Cone:** the faint wedge between the two whiskers shows the span the image covers; it takes a different colour while left and right are swapped.
- **Chips and button** (top right):
    + `MONO` lights while the input is mono (correlation above 0.98 for 300 ms); the whiskers hide, because width has nothing to spread.
    + `L/R SWAP` lights while the width is negative.
    + `AG` is the Auto Gain button.
- **Info icon** (`i`, top right): opens the project page. Once per Live session the device checks for a newer release; a red dot appears on the icon when there is one (see [Update check](#update-check)).

## Parameters

| Parameter | What it does |
|---|---|
| Position | Where the source sits, 50L .. C .. 50R. Automatable, modulatable (bipolar). |
| Width | Spread of the two channels, -100 .. 100 %; negative = left / right swapped. Automatable, modulatable (bipolar). |
| Auto Gain | Off / On (default On). Automatable. |

Push: one bank with Position, Width and Auto Gain. The scope itself is not shown on Push.

## Update check

- Once per Live session the device asks GitHub for the newest stereoSplit release (one plain request to the GitHub Releases API; nothing about you or your set is sent, no identifiers).
- Newer release: a red dot appears on the `i` icon, and the icon then opens the releases page; otherwise it opens the project page.
- Offline or no answer: nothing happens.
- That is the only network use in the device; there is no tracking or telemetry.

## Requirements

- Ableton Live 12 Suite (or Standard with Max for Live), with the bundled Max 9.
- macOS is the tested platform. Windows is untested.

## Install

1. Download `stereoSplit.amxd` from the [latest release](https://github.com/T0bC/stereoSplit/releases/latest).
2. Drag it onto a track in Live (or keep it in your User Library).

## Development

The `.amxd` is generated. Never edit it by hand: edit the sources under `src/patch/`, `js/`, `gen/` and pack. Run from the repository root:

```sh
python3 tools/amxd.py pack         # sources -> stereoSplit.amxd (runs lint)
python3 tools/amxd.py check        # the packed device matches the sources
python3 tools/run_tests.py         # unit tests + golden drawing regression, must report 0 diffs
```

- Tests run under macOS `jsc` (JavaScriptCore); `--update` rewrites the golden file, only for intended visual changes.
- The browser demo lives in `site/` (open `site/index.html` directly or serve it, for example with GitHub Pages):
    + `python3 tools/build_site.py` copies the device's drawing code into `site/device/` (rerun after changing the view code).
    + `conda run -n m4l-dev python tools/demo_data.py` regenerates the synthetic signals' statistics in `site/data/` (conda env from `environment.yml`).
    + `conda run -n m4l-dev python tools/record_demo.py` records the README animations into `site/media/` (headless Chromium via Playwright; `python -m playwright install chromium` once). The page opened with `#record` runs on a virtual clock, so the recordings are deterministic.
- Every file starts with a header comment (what / why) and every function has a comment. Keep parameters compatible after a release (names never renamed or removed, enum items only appended).

## Contributing

Issues and pull requests are welcome. Please run `python3 tools/run_tests.py` and `python3 tools/amxd.py lint` and include the result in the PR. No tracking code; the only network use is the update check (lint rejects everything else).

## Releases

Versions are `YYYY.N` (year, then a counter that restarts each year); every release is a Git tag with a GitHub release and notes. Notes of a release that could break existing sets start with **BREAKING**. See [Releases](https://github.com/T0bC/stereoSplit/releases).

## License

GPL-3.0, see [LICENSE](LICENSE).
