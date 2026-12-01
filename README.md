# Clearsight

**A webcam vision screening kiosk that measures how much detail you can
resolve at a known distance — answered entirely with hand gestures.**

Sit at a mark 120 cm from a laptop. The camera works out how far away you
actually are. Eye-chart symbols are drawn at a true visual angle for that
distance. You answer by pointing; nothing is touched and nothing is read
aloud. Two minutes later it reports an acuity estimate and prints a receipt.

Built for a master's thesis in Information Design and Data Visualization at
Northeastern University, Vancouver.

**[Try it](https://wrahool007.github.io/clearsight/)** — allow camera access
when asked. Nothing is uploaded; everything runs in your browser.

> A screening estimate, not a medical diagnosis. It measures how much detail
> you can resolve. It cannot say why, and it cannot diagnose myopia or any
> other condition.

---

## Why it exists

Uncorrected refractive error is the leading cause of distance vision
impairment worldwide, and most of it is correctable. The gap is not treatment
but detection: people do not know their vision has changed, because it changes
slowly and quietly.

A conventional chart needs a clinic, a trained examiner, a literate patient
and six metres of room. Clearsight asks what is left if you remove all four.

---

## How it measures

**Visual angle.** A 20/20 optotype subtends 5 arcminutes overall, and its
critical detail — the gap in a ring, the stroke of an E — subtends exactly
1 arcminute. For line 20/N the angle scales by N/20:

```
theta(N) = 5 * (N/20) arcminutes
height   = 2 * distance * tan(theta/2)
```

The check that validates the whole chain: at 6000 mm, 20/20 must come to
**8.7266 mm**. It does.

**Distance from the iris.** The horizontal iris is roughly constant at
11.7 mm across the population, so `distance = focal_px * 11.7 / iris_px`,
read from MediaPipe Face Landmarker. Focal length is estimated from the field
of view and can be calibrated against a tape measure.

**The distance is locked when the test starts.** Re-reading it every trial
would let leaning change the optotype size mid-run, and a larger line could
then appear smaller than the one before it.

**Grid fitting.** Each optotype is rounded so its critical detail is a whole
number of device pixels — but only when the gap is already 3 px or more.
Below that, rounding collapses neighbouring lines onto the same stimulus. The
report records the line as drawn alongside the nominal line.

---

## The honest limitation

A browser cannot know its display's physical size, and at 120 cm on a typical
laptop the 20/20 gap is **under one pixel**. That line cannot be rendered, so
passing it would mean nothing.

The tool computes the finest line the screen can honestly draw and says so on
screen rather than pretending. This is a central methodological finding of the
project, not a defect worked around quietly.

---

## The charts

Three, all constructed on a 5 x 5 grid with a one-unit stroke:

| Chart | How you answer | Reading needed |
|---|---|---|
| **Landolt rings** | point at the gap | no |
| **Tumbling E** | three fingers, turned the way the E points | no |
| **Snellen letters** | thumbs up or down | yes |

Two of the three need no literacy and no shared language at all.

---

## Answering

MediaPipe Hand and Pose landmarks, read from the same camera that measures
distance.

- **Point** — index finger for the ring, three fingers held flat for the E
- **Thumbs up / down** — for the letter chart
- **Head shake** — "I can't see it", in every mode
- **Fist** — skip to a larger size
- **Whole arm** — at range, read from shoulder to wrist against shoulder width

A gesture must be held for about a second, and the hand must leave the frame
before the next sign is listened for. Without that, one raised hand answered
several optotypes in a row.

---

## Procedure

Starts at 20/20. Up to five trials per line, three correct to pass. A line
ends the moment it is decided either way. A failed or skipped line steps one
size larger and never back down. The first line passed is the reported acuity.

---

## The interface

Ten languages — English, French, Spanish, German, Hindi, Nepali, Persian,
Mandarin, Korean, Amharic — with Persian setting the page right to left.

Light and dark. The test panel stays black on white in both, because contrast
is part of the measurement.

Type steps up sharply from the glasses-off screen onward, since everything
after that point is read without correction. The setup screens stay at normal
sizes. That difference is deliberate.

Nothing scrolls. Any screen left alone for 75 seconds returns to the start, so
the next visitor never meets a stranger's result.

---

## The receipt

An 80 mm thermal slip: the verdict, the acuity, and a vertical ladder from
20/200 to 20/20 with the bands named — blind, low vision, reduced, slightly
reduced, normal — and a marker showing where the person falls.

A single acuity figure means little to someone who has never seen one. A
position on the whole range means something immediately.

---

## Running it

**Hosted** — open the link. Camera access requires HTTPS, which GitHub Pages
provides.

**Locally** — double-click `start-windows.bat` or `start-mac-linux.command`.
Opening `index.html` directly will not work: browsers refuse camera access and
block ES modules on `file://` addresses. See `DEPLOY.md` to host your own copy.

Internet is needed on first load for the MediaPipe models and the fonts; both
are cached afterwards.

---

## What is in the folder

| File | What it is |
|---|---|
| `index.html` | the screens |
| `styles.css` | styling, theming and the print sheet |
| `app.js` | measurement, gestures, staircase, results |
| `i18n.js` | the ten languages |
| `receipt.js` | draws the receipt as a 1-bit bitmap |
| `hands.js` | drawn hand and head shapes |
| `fonts/` | optotype typefaces |
| `Images/gestures/` | the hand photographs |

---

## Privacy

Camera frames are processed in the browser and never leave it. No result is
uploaded, no image is stored, no account is needed. Hosting serves files and
nothing more.

---

## Credits

Project developed and designed by **Rahul Kharel**.

Optotype construction follows Snellen (1862) and ISO 8596. Tracking by Google
MediaPipe. Hand photographs made for this project. The typographic approach
draws on Pena, *About Visual Acuity and Type Design: A Protocol*,
Design Issues 41(2), 2025.
