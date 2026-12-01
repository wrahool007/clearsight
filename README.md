# Clearsight — version 1 (revised)

*Hands by Tabler Icons (MIT). Optotypes constructed on a 5 x 5 grid.*

A browser prototype that screens distance visual acuity using a webcam.
Distance is measured from the apparent size of the iris. Answers are given by
hand gesture and by shaking the head.

Built for the Information Design Studio II master thesis, with the data
visualization layer as the Visual Technologies component.

---

## What changed in this revision

**1. Every optotype is now built on a 5 × 5 grid.**

| Optotype | Before | Now |
|---|---|---|
| Landolt ring | correct 5 × 5, but only 4 orientations | correct 5 × 5, **8 orientations** per ISO 8596 |
| Tumbling E | correct 5 × 5 | unchanged, 4 orientations |
| Letters | **Helvetica text** — not a grid optotype | **Snellen letters** drawn as geometry on the 5 × 5 grid |

The letters were the real flaw. A text font has a stroke weight and proportions
that vary from letter to letter, so the critical detail was not a consistent
one fifth of the height. The ten Snellen letters (C D E F L N O P T Z) are now
drawn as paths with a one-unit stroke on the same grid as the other two charts,
so every optotype in the tool has the same critical-detail ratio. The Snellen E
is drawn from the identical construction as the Tumbling E.

**2. A fist skips to the next larger size.** If a line is clearly beyond you,
there is no value in sitting through the remaining tries. The line is recorded
as *skipped* rather than failed, because those trials were never run. A line
also ends early once enough answers are missed that it can no longer be passed.

**3. The gesture art is Tabler Icons (MIT).** Properly drawn hands rather than
stacked rectangles: `hand-finger` for pointing, a three-finger hand for the E,
`hand-grab` for the fist, `hand-stop` for the open hand, `thumb-up` mirrored for
thumbs down. All embedded as path data, so nothing loads from the network. The
head is custom, because a shake needs the facial features to move independently
of the outline and no icon set can do that.

**4. The Tumbling E needs a three-finger hand.** A single pointing finger is
rejected in that mode, so the gesture reproduces the optotype rather than merely
indicating a direction. The Landolt ring is the opposite — one finger, aimed at
the gap. The two modes can no longer be answered the same way by accident.

**5. The instructions come before the test, not as a wall of text.**
Setup → How it works → Get ready → Distance → Test → Result. The "how it works"
screen is specific to the chart you chose and shows animated cartoon-hand
demonstrations: the optotype appears on a small screen in the distance while the
answering hand sits near and in front, matching where things actually are during
the test. Both turn together, so every direction is shown being answered. The head shake and
the open-hand-into-fist are animated the same way, in one drawing language.
All of it is SVG with CSS animation — no image or video files, nothing to load,
and it respects `prefers-reduced-motion`. The glasses instruction
now appears on its own screen immediately before the camera starts, and a
thumbs-up begins distance measurement.

---

**6. Back buttons on every step,** and a consistent page background: faint
concentric rings from two corners, a lens motif carried across all six screens.
Leaving mid-test resets the run rather than leaving it half-recorded.

**7. One screen per step — nothing scrolls.** Each screen is sized to the
viewport and its contents shrink to fit, using `clamp()` on type and flexible
grid rows. Below 860 px wide or 560 px tall the layout gives up and allows
scrolling rather than crushing itself.

**8. Screen scale is read from the browser.** CSS defines one pixel as 1/96
inch, and `window.screen` plus `devicePixelRatio` report it. The setup screen
shows what was detected — physical pixels, pixel ratio, millimetres per pixel,
implied diagonal — and re-reads itself on every resize, zoom or change of
monitor, with no input from the user.

It is an estimate, not a measurement. No browser exposes the true physical size
of a display, so a panel whose real density differs from the nominal 96 dpi
will be out by that difference, and that error passes straight into every
optotype. The on-screen ruler is there to check it against a real one; the
slider corrects it and the correction is remembered per display. For the
validation study, check the ruler before collecting data and record the
correction factor — it belongs in the methods.

**9. The real Snellen typeface.** `fonts/snellen.ttf` ships with the
project (Andrew Howlett, SIL Open Font Licence — keep the licence alongside it).

It is a true optotype face: every glyph is exactly one em tall and one em wide,
drawn on the 5 x 5 grid, mapped to the ordinary letters A-Z. So the font size
*is* the optotype height, with no cap-height guesswork. The tool still measures
the ratio at startup with canvas `TextMetrics` rather than trusting that, and
falls back to the drawn 5 x 5 letters if the font is missing. The result screen
records which was used.

## Files

| File | What it is |
|---|---|
| `index.html` | Structure — the six screens |
| `styles.css` | Styling, theme tokens and animation |
| `hands.js` | Tabler hand glyphs and the animated head |
| `fonts/` | Where the Snellen TrueType font goes — see the README inside |
| `app.js` | MediaPipe, optotypes, distance, gestures, staircase, results |
| `start-mac-linux.command` | Double-click to run on macOS or Linux |
| `start-windows.bat` | Double-click to run on Windows |

## How to run it

**macOS / Linux** — double-click `start-mac-linux.command`
**Windows** — double-click `start-windows.bat`

Your browser opens at `http://localhost:8000`. Allow camera access when asked.

Opening `index.html` directly will **not** work: browsers refuse camera access
and block ES module loading on `file://` addresses. Internet is needed on first
run, to fetch the MediaPipe models.

---

## Optotype construction

All three charts share one rule: the optotype is five units tall and the
critical detail is one unit, so at 20/20 the whole sign subtends 5 arcminutes
and the detail subtends 1 arcminute.

- **Landolt ring** — centreline radius 2 units, stroke 1 unit, giving outer
  diameter 5 and inner diameter 3. The gap is one unit of arc. Eight
  orientations, at 45° steps. This is the only optotype standardised by ISO.
- **Tumbling E** — three bars and two gaps, each one unit, with a one-unit
  spine. Four orientations.
- **Snellen letters** — C D E F L N O P T Z, each a one-unit stroke on the 5 × 5
  box. O is a ring; C is the same ring opened through 90°; E, F, L and T are bar
  letters on the grid; the rest are stroked paths.

Reference for the Landolt and Tumbling E fonts: Balius, A. and Tàpias, M.,
*Optotip de Landolt* and companion optotype fonts, UPCommons, 2013.

---

## The gestures

| Gesture | Meaning | Where |
|---|---|---|
| **One** index finger, pointing | the direction of the gap | Landolt rings |
| **Three** fingers held together | the direction the E points | Tumbling E |
| Thumbs up | I can read it | Snellen letters |
| Thumbs down | I can't read it | Snellen letters |
| **Shake head left–right** | **I can't see it** | every chart |
| **Closed fist** | **skip to the next larger size** | every chart |

Every gesture must be held until the ring around the icon fills, which stops a
passing movement being read as an answer.

Keyboard fallback: arrow keys, `Q` `E` `Z` `C` for diagonals, `Y` `N`, and `S`
to skip.

---

## How the test runs

1. Starts at the 20/20 line.
2. Up to five trials per line; three correct passes the line.
3. A line ends as soon as it is decided — three correct, or three missed.
4. A failed or skipped line moves one step larger. It never moves back down:
   a descending-only staircase, chosen to keep the test short.
5. The first line that passes is the reported acuity.

---

## A note on screen resolution

A 20/20 optotype at 60 cm is 0.87 mm tall, so its one-unit gap is 0.175 mm —
roughly **one pixel** on a typical 15.6-inch 1080p laptop. Antialiasing fills a
one-pixel gap in, and the optotype becomes unresolvable however good the eye is.

This is a property of the display, not of the optotype construction. The grid is
correct; the pixels are too coarse to show it. On the distance screen the tool
now reports the finest line it can draw cleanly at your current distance, and
what distance a true 20/20 line would need. On that laptop it is about 155 cm.

The notice is advisory — the test still shows every line. See
`clearsight-maths-and-limits.md` for the full derivation.

---

## Settings

All at the top of `app.js`:

| Constant | Default | What it does |
|---|---|---|
| `HOLD_MS` | 1200 | How long a gesture must be held to count |
| `SETTLE_MS` | 600 | Dead time after a new optotype appears |
| `FEEDBACK_MS` | 1000 | How long each trial's outcome stays visible |
| `TRIALS` | 5 | Maximum trials per line |
| `PASS_MARK` | 3 | Correct answers needed to pass a line |
| `TOL_CM` | 5 | Tolerance on the test distance |
| `MIN_GAP_PX` | 2.5 | Advisory threshold for the resolution notice |
| `IRIS_MM` | 11.7 | Assumed horizontal iris diameter |
| `SHAKE_DEV` | 0.13 | How far the head must turn to register |
| `SECTOR_TOL` | 21 | Degrees of slack when snapping a pointing direction |

---

## Known limitations

- Iris-based distance has a reported relative error of roughly 4–10%, and more
  if the focal length is uncalibrated.
- Screen size is typed in by hand. A wrong number mis-scales every optotype.
- At 60 cm, anyone with myopia milder than −1.67 D is inside their own far point
  and will read the chart perfectly — the early cases this tool is meant to
  find. A longer test distance is the fix.
- Eight orientations drop guessing to 12.5% per trial for the Landolt ring; the
  Tumbling E keeps four, so 25%.
- Snellen mode asks whether a letter can be read, which is self-report rather
  than a resolution measurement. The ring and the E are the sound modes.
- Both eyes are tested together, so a problem in one eye can be masked.
- Measures visual acuity only. It cannot diagnose myopia or name a cause.

---

## Not yet built

- The data visualization section that introduces why distance vision matters
- Result export for the validation study
- Age-adjusted norms on the result screen
- A mobile version
