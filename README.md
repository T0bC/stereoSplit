# stereoSplit

A Max for Live audio effect for Ableton Live 12: place a stereo source anywhere in the stereo field by panning its left and right channels independently, on a visual stage with live particles.

**Status:** in development, no release yet.

## What it does

### Placement

- **Independent left / right pan:** the left and right input channels are panned separately, with the same constant-power law as Live's Split Stereo Pan Mode (the output nulls against Live's mixer).
    + Narrow, offset or mirror a stereo source without a second track.
    + Negative width swaps left and right; each channel stops at hard left / right.
    + Smooth, click-free parameter changes.
- **Auto Gain:** keeps the loudness steady while you change Position / Width, so before / after comparisons are fair (on by default).
    + The gain is predicted from the pan settings and the input, so it reacts instantly; it glides smoothly and stays within +-6 dB.
    + The button on the scope shows the gain currently applied.

### Stage view

- **Stage arc:** the scope is the control. Drag the point to move the source, drag a whisker (or its L / R tag) to change the width; hold Alt to move one whisker only.
    + Mouse wheel while holding the point changes the width.
    + Double-click: point -> centre, whisker -> full width, empty field -> both.
- **Live particles:** the output is drawn as particles placed by stereo position and correlation, coloured by frequency band (low / mid / high).
- **Status chips:** MONO when the input is mono, L/R SWAP while the channels are swapped; the exact values show while you hover or drag.

## Install

1. Download `stereoSplit.amxd` from the [latest release](https://github.com/T0bC/stereoSplit/releases).
2. Drag it onto a track in Live (or keep it in your User Library).

## Controls

| Control | What it does |
|---|---|
| Position | Where the source sits, 50L .. C .. 50R. Automatable. |
| Width | Spread of the two channels, -100 .. 100 %; 100 % = unchanged, 0 % = mono, negative = left / right swapped. Automatable. |
| Auto Gain | Button under L/R SWAP: On (filled) keeps the loudness steady and shows the applied gain in dB; Off = no compensation. Automatable. |

## Requirements

- Ableton Live 12 Suite with Max 9 (bundled)
- macOS (Windows untested)

## License

GPL-3.0, see `LICENSE`.

## Releases

Versions are `YYYY.N`; see [Releases](https://github.com/T0bC/stereoSplit/releases) for notes. The device checks once per Live session whether a newer release exists (plain request to the GitHub Releases API, nothing is sent about you).
