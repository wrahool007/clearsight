Optotype typefaces used by Clearsight.

  snellen.ttf          Snellen letters    — Andrew Howlett, SIL Open Font Licence
                       https://radagast.ca/snellen/
  Landolt_Two.otf      Landolt rings      — eight orientations
  TumblingE_Two.otf    Tumbling E         — four orientations

Keep each font's licence file alongside it when the project is distributed.

Which character gives which orientation is not documented by either optotype
font, so it was recovered from the glyph outlines: the ink centroid of each
glyph sits away from the open side, and its offset from the centre of the box
gives the direction. Both faces cycle in a fixed order.

  Landolt_Two      A down-left   B down    C down-right   D left
                   E right       F up-left G up           H up-right
                   ... and the same cycle repeats every eight characters.
                   '0' is a closed ring with no gap.

  TumblingE_Two    A down   B right   C left   D up
                   ... repeating every four characters.

  snellen.ttf      ordinary letters A-Z; the chart uses C D E F L N O P T Z.

Clearsight measures each face at startup with canvas TextMetrics rather than
assuming a cap height, because the ink of these glyphs does not sit on the
baseline the way ordinary type does. If a font is missing, the matching
optotype is drawn as geometry on the same 5 x 5 grid instead, and the result
screen records which was used.
