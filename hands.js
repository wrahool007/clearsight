/* ══════════════════════════════════════════════
   Gesture illustrations.

   The hands are Tabler Icons (MIT licence), embedded as path
   data so the prototype keeps working offline. Every glyph is
   drawn on a 24 × 24 grid with a 2-unit round stroke, pointing
   UP by default, so one rotation gives any direction.

   Tabler Icons — https://tabler.io/icons — © Paweł Kuna, MIT.
   ══════════════════════════════════════════════ */

/* hand-finger — index out, three curled. One finger, for the Landolt gap. */
const P_POINT = [
  "M8 13v-8.5a1.5 1.5 0 0 1 3 0v7.5",
  "M11 11.5v-2a1.5 1.5 0 1 1 3 0v2.5",
  "M14 10.5a1.5 1.5 0 0 1 3 0v1.5",
  "M17 11.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"
];

/* three fingers out, little finger tucked — the bars of an E.
   Composed from the hand-stop fingers and the hand-finger palm so it
   stays inside the same drawing system. */
const P_THREE = [
  "M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5",
  "M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5",
  "M14 5.5a1.5 1.5 0 0 1 3 0v6.5",
  "M17 11.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"
];

/* hand-grab — every finger curled onto the palm: a closed fist */
const P_FIST = [
  "M8 11v-3.5a1.5 1.5 0 0 1 3 0v2.5",
  "M11 9.5v-3a1.5 1.5 0 0 1 3 0v3.5",
  "M14 7.5a1.5 1.5 0 0 1 3 0v2.5",
  "M17 9.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7l-.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"
];

/* hand-stop — all four fingers out: the open hand before the fist */
const P_OPEN = [
  "M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5",
  "M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5",
  "M14 5.5a1.5 1.5 0 0 1 3 0v6.5",
  "M17 7.5a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"
];

/* thumb-up; mirrored vertically it becomes thumb-down */
const P_THUMB = [
  "M7 11v8a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-7a1 1 0 0 1 1 -1h3a4 4 0 0 0 4 -4v-1a2 2 0 0 1 4 0v5h3a2 2 0 0 1 2 2l-1 5a2 3 0 0 1 -2 2h-7a3 3 0 0 1 -3 -3"
];

const SETS = { point:P_POINT, three:P_THREE, fist:P_FIST, open:P_OPEN, thumb:P_THUMB };

/* name: point | three | fist | open | thumb
   spin: degrees clockwise. The glyphs point up, so add 90 to a
         compass angle measured from "right".
   flip: mirror vertically — turns the thumb up into a thumb down. */
export function hand(name, {spin = 0, flip = false, width = 2.1} = {}){
  const t = [];
  if(spin) t.push(`rotate(${spin} 12 12)`);
  if(flip) t.push("translate(0 24) scale(1 -1)");
  return `<g fill="none" stroke="currentColor" stroke-width="${width}"
    stroke-linecap="round" stroke-linejoin="round"
    ${t.length ? `transform="${t.join(" ")}"` : ""}>${
      SETS[name].map(d => `<path d="${d}"/>`).join("")}</g>`;
}

/* A head seen from the front. The outline holds still while the features
   swing across it and the far ear drops away — that is what reads as a
   turn rather than a slide. Drawn to match Tabler's stroke weight. */
export const HEAD = `<g fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" transform="translate(0 0) scale(0.2)">
  <g class="hd-tilt">
    <ellipse class="hd-earL" cx="28" cy="62" rx="5" ry="8"/>
    <ellipse class="hd-earR" cx="92" cy="62" rx="5" ry="8"/>
    <ellipse cx="60" cy="60" rx="31" ry="37"/>
    <path d="M31 48c6-18 52-18 58 0"/>
    <g class="hd-feat">
      <circle cx="49" cy="60" r="3.2" fill="currentColor" stroke="none"/>
      <circle cx="71" cy="60" r="3.2" fill="currentColor" stroke="none"/>
      <path d="M60 64v8"/>
      <path d="M50 82c6 5 14 5 20 0"/>
    </g>
  </g></g>`;
