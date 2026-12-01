/* ══════════════════════════════════════════════
   Clearsight — distance vision screening
   Version 1 (revised)

   Every optotype is constructed on a 5 × 5 grid with a
   stroke of one unit, so the critical detail subtends
   exactly one fifth of the overall height — the condition
   Snellen set in 1862 and the one ISO 8596 still uses.

   Distance comes from the apparent size of the iris, whose
   horizontal diameter is roughly constant at 11.7 mm.
   Answers come from the hands and from a head shake.
   ══════════════════════════════════════════════ */

import { FaceLandmarker, GestureRecognizer, PoseLandmarker, FilesetResolver }
  from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { drawReceipt, loadQR, readyFonts } from "./receipt.js?v=202611270024";
import { hand, HEAD } from "./hands.js?v=202611270024";
import { LANGS, t, lang, setLang, initLang } from "./i18n.js?v=202611270024";

/* ─────────── tuning ─────────── */
const IRIS_MM     = 11.7;   // horizontal iris diameter, 11.7 ± 0.5 mm
const HOLD_MS     = 1200;   // a gesture must be held this long to count
const SETTLE_MS   = 1100;   // dead time after a new optotype appears
const REST_MS     = 700;    // rest between answering and the next sign
const FEEDBACK_MS = 1000;   // how long each trial's outcome stays visible
const TRIALS      = 5;      // trials per line
const PASS_MARK   = 3;      // correct answers needed to pass a line
const TOL_CM      = 5;      // 115-125 cm around the 120 cm mark      // tolerance on the test distance
const MIN_GAP_PX  = 2.5;
const DIST_LO     = 115;    // the near edge of the mark
const DIST_HI     = 130;    // the far edge
const TEST_CM     = 120;    // what the chart is scaled to
const SNAP_MIN_GAP = 3;     // below this, draw the exact size instead    // advisory only: gaps thinner than this blur shut
const SETTLE_S    = 3;      // seconds held on the mark before the count
const SHAKE_DEV   = 0.13;   // nose offset, in eye-widths, that counts as a turn
const SHAKE_TURNS = 3;      // direction reversals needed for a shake
const SHAKE_MS    = 1800;   // window for those reversals
const POINT_MIN   = 0.07;   // minimum finger vector length to read a direction
const SECTOR_TOL  = 21;     // degrees of slack when snapping to a direction

/* ─────────── constants ─────────── */
const L_RING = [469,470,471,472], R_RING = [474,475,476,477];
const L_CTR  = 468, R_CTR = 473;
const NOSE = 1, EYE_L = 33, EYE_R = 263;
const BAR_MIN = 20, BAR_MAX = 140;
const DENS = [20,25,32,40,50,63,80,100,125,160,200];
const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],
  [10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const FINGERS = [[5,8],[9,12],[13,16],[17,20]];   // MCP → tip, index to little

/* Clockwise from "pointing right", as ISO 8596 numbers the ring. */
const DIR8 = { "right":0, "down-right":45, "down":90, "down-left":135,
               "left":180, "up-left":225, "up":270, "up-right":315 };
const DIRS8 = Object.keys(DIR8);
const DIRS4 = ["up","right","down","left"];

/* ─────────── state ─────────── */
const S = {
  chart:"landolt", birth:2000, targetCm:120, mmPerPx:.26, dpr:1, focalPx:0,
  tune:100, fontReady:false, capRatio:1,
  face:null, hands:null, stream:null,
  distMm:null, lastDist:null, phase:"idle",
  levelIdx:0, trial:0, correct:0, answer:null, log:[], marks:[],
  accepting:false, locked:false, holdKey:null, holdStart:0,
  shake:{sign:0, turns:0, t0:0}
};

const $ = id => document.getElementById(id);
const pctOf = cm => Math.max(0, Math.min(100, (cm-BAR_MIN)/(BAR_MAX-BAR_MIN)*100));
const directional = () => S.chart === "landolt" || S.chart === "tumbling";
const dirsFor = () => DIRS4;   // four for every chart now

const ORDER = ["attract","setup","howto","ready","position","test","result"];
function show(id){
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === id));
  const at = ORDER.indexOf(id);
  document.querySelectorAll(".stepper li").forEach(li => {
    const i = ORDER.indexOf(li.dataset.step);
    li.className = i < at ? "done" : i === at ? "now" : "";
  });
  window.scrollTo({top:0, behavior:"smooth"});
}

/* Back buttons. Leaving the test abandons it, so the run is reset rather than
   left half-recorded; everything else is just navigation. */
document.addEventListener("click", e => {
  const b = e.target.closest(".back");
  if(!b) return;
  const to = b.dataset.back;
  stopDemos();
  if(S.phase === "test"){
    S.levelIdx = 0; S.trial = 0; S.correct = 0;
    S.log = []; S.marks = []; S.accepting = false; S.locked = false;
  }
  S.holdKey = null;
  S.shake = {sign:0, turns:0, t0:0};
  if(to === "howto"){ buildHowto(); S.phase = "idle"; }
  else if(to === "setup"){ S.phase = "idle"; readDisplay(); }
  else if(to === "ready")    S.phase = "ready";
  else if(to === "position") S.phase = "position";
  show(to);
});

/* ═════════ how big is a pixel ═════════

   CSS defines one pixel as 1/96 inch, and that is what the browser reports
   through window.screen and devicePixelRatio. Reading it is automatic and
   re-reads itself on every resize, zoom or change of monitor.

   It is an estimate, not a measurement: no browser exposes the true physical
   size of a display, so a panel whose real density differs from the nominal
   96 dpi will be out by that difference. The ruler on the setup screen is
   there to check it against a real one, and the slider corrects it. Any
   correction is remembered per display. */

const CSS_MM_PER_PX = 25.4 / 96;

function displaySignature(){
  return window.screen.width + "x" + window.screen.height +
         "@" + (window.devicePixelRatio || 1);
}
function savedTune(){
  try{
    const o = JSON.parse(localStorage.getItem("clearsight.tune") || "null");
    return o && o.sig === displaySignature() ? o.pct : 100;
  }catch(e){ return 100; }
}
function storeTune(pct){
  try{
    localStorage.setItem("clearsight.tune",
      JSON.stringify({sig: displaySignature(), pct: pct}));
  }catch(e){ /* private browsing — fine for this session */ }
}

/* Re-read the display and republish every derived number. */
function readDisplay(pct){
  S.dpr  = window.devicePixelRatio || 1;
  S.tune = pct === undefined ? +$("tune").value : pct;
  S.mmPerPx = CSS_MM_PER_PX * (100 / S.tune);

  const wCss = window.screen.width, hCss = window.screen.height;
  const diagIn = Math.hypot(wCss, hCss) * S.mmPerPx / 25.4;
  $("detected").innerHTML =
    '<b>' + Math.round(wCss * S.dpr) + ' x ' + Math.round(hCss * S.dpr) + '</b>' +
    '<span>physical pixels</span>' +
    '<b>' + S.dpr.toFixed(2) + '\u00d7</b><span>pixel ratio</span>' +
    '<b>' + S.mmPerPx.toFixed(4) + '</b><span>mm per pixel</span>' +
    '<b>' + diagIn.toFixed(1) + ' in</b><span>implied diagonal</span>';
  const bar = $("rulerBar");
  if(bar) bar.style.width = (100 / S.mmPerPx) + "px";
}

let lastSig = "";
function watchDisplay(){
  const sig = displaySignature();
  const changed = sig !== lastSig && lastSig !== "";
  lastSig = sig;
  if(changed){
    const pct = savedTune();
    $("tune").value = pct;
    readDisplay(pct);
    $("displayTag").textContent = "Display changed — scale re-read";
    setTimeout(() => { $("displayTag").textContent = ""; }, 4000);
  }else{
    readDisplay();
  }
}
window.addEventListener("resize", watchDisplay);

const arcminRad = m => (m/60) * Math.PI/180;
const optotypeMm = (den, mm) => 2 * mm * Math.tan(arcminRad(5*den/20)/2);
/* With no camera there is no measured distance, and every optotype would
   be sized from NaN — which is why the panel came up blank. The mark on
   the floor is the fallback: it is where the chair is anyway. */
const sizeDist = () => S.testDistMm || S.distMm || TEST_CM*10;
const optotypePx = den => optotypeMm(den, sizeDist()) / S.mmPerPx;

/* Build every line's size once, when the test starts.

   Two faults made the chart behave oddly. The distance was re-read on every
   trial, so leaning in or out changed the size mid-run and a larger line
   could appear smaller than the one before it. And grid fitting rounds to
   whole device pixels, which can round two neighbouring lines to the same
   width — or, at the bottom of the scale, round a larger line down below a
   smaller one.

   Freezing the distance fixes the first. Forcing each step to be strictly
   wider than the one before it fixes the second: where rounding would
   collapse or invert two lines, the larger one is pushed up by one pixel
   instead. Both are recorded, so the line as drawn is always reported. */
function buildSizes(){
  const dpr = S.dpr || 1;
  let prev = 0;
  S.sizes = DENS.map(den => {
    const ideal  = optotypeMm(den, sizeDist()) / S.mmPerPx;
    const gapDev = ideal * dpr / 5;
    let px = ideal, snap = gapDev, fit = false;

    /* Snap only where snapping is nearly free. Above three device pixels,
       rounding the gap shifts the optotype by at most a sixth of a step and
       buys a hard edge. Below that, rounding is a bigger lie than the blur
       it cures: neighbouring lines round to the same width, or a larger
       line rounds below a smaller one. There the exact size is drawn and
       the softness is accepted. */
    if(gapDev >= SNAP_MIN_GAP){
      snap = Math.round(gapDev);
      px = snap * 5 / dpr;
      if(px <= prev){ snap += 1; px = snap * 5 / dpr; }
      fit = true;
    }
    prev = px;
    return {den:den, px:px, gapDev:snap, effDen:den * px / ideal, fit:fit};
  });
}

/* Grid fitting — the same idea as font hinting, applied to the optotype
   instead of to a glyph.

   An optotype whose one-unit gap works out to, say, 2.4 device pixels has
   its edges land mid-pixel, and antialiasing renders them as grey mush: the
   gap is neither open nor closed. Rounding the whole optotype so the gap is
   a whole number of device pixels puts every edge on a pixel boundary, and
   the gap comes out as a hard black-to-white step.

   The cost is honesty about size. Snapping changes the angle the optotype
   subtends, so the line it actually represents is no longer exactly the
   nominal one. Rather than hide that, the true value is computed and
   reported: a run can be scored on what was drawn, not on what was asked
   for. Below one device pixel nothing can be done — the gap cannot exist —
   and that is what the distance warning is for. */
function fitted(den){
  const ideal  = optotypePx(den);                 // CSS px, exact
  const dpr    = S.dpr || 1;
  const gapDev = ideal * dpr / 5;                 // the critical detail
  if(gapDev < 1) return {px:ideal, gapDev:gapDev, effDen:den, snapped:false};
  const snapDev = Math.round(gapDev);
  const px      = snapDev * 5 / dpr;
  return {px:px, gapDev:snapDev, effDen:den * px / ideal, snapped:true};
}
/* the critical detail is one fifth of the height, by construction */
const gapPhysPx = (den, mm) => (optotypeMm(den, mm)/5) * S.dpr / S.mmPerPx;
function finestRenderable(mm){
  for(let i=0;i<DENS.length;i++) if(gapPhysPx(DENS[i], mm) >= MIN_GAP_PX) return DENS[i];
  return null;
}
function distanceFor2020(){
  const gapMm = MIN_GAP_PX * S.mmPerPx / S.dpr;
  return (gapMm * 5) / (2 * Math.tan(arcminRad(5)/2)) / 10;   // cm
}

/* ══════════════════════════════════════════════
   OPTOTYPES — all on a 5 × 5 grid, stroke 1 unit

   Three published optotype typefaces are used when present in fonts/.
   None of them documents which character gives which orientation, so the
   mapping below was recovered from the outlines: each glyph's ink centroid
   sits away from the side that is open, and the offset from the centre of
   the box gives the direction. Both faces turned out to cycle in a fixed
   order, the ring every eight characters and the E every four.
   ══════════════════════════════════════════════ */

const FACES = {
  landolt: {
    family:"LandoltTwo", ready:false, asc:0, ink:1,
    ch:{ "down-left":"A", "down":"B", "down-right":"C", "left":"D",
         "right":"E", "up-left":"F", "up":"G", "up-right":"H" }
  },
  tumbling: {
    family:"TumblingETwo", ready:false, asc:0, ink:1,
    ch:{ "down":"A", "right":"B", "left":"C", "up":"D" }
  },
  snellen: {
    family:"SnellenChart", ready:false, asc:0, ink:1, ch:null
  }
};

/* Measure a face rather than trust it: the ink of these glyphs does not sit
   on the baseline the way ordinary type does, so the ascent and the total ink
   height are read from the font and used to place and scale it exactly. */
async function measureFace(f){
  try{
    await document.fonts.load('100px "' + f.family + '"');
    if(!document.fonts.check('100px "' + f.family + '"')) return;
    const cx = document.createElement("canvas").getContext("2d");
    cx.font = '100px "' + f.family + '"';
    const probe = f.ch ? f.ch["right"] : "E";
    const m = cx.measureText(probe);
    const a = m.actualBoundingBoxAscent || 0, d = m.actualBoundingBoxDescent || 0;
    if(a + d < 30 || a + d > 160) return;          // measurement looks wrong
    f.asc = a; f.ink = a + d; f.ready = true;
  }catch(e){ /* missing font — the drawn fallback covers it */ }
}

/* Draw a glyph at exactly D pixels of ink height, centred in a D x D box. */
function glyphBox(D, f, ch){
  const size = 100 * D / f.ink;                    // scale ink height to D
  const base = f.asc * D / f.ink;                  // baseline inside the box
  return '<svg width="' + D + '" height="' + D + '" viewBox="0 0 ' + D + ' ' + D +
    '" role="img" aria-label="optotype"><text x="' + (D/2) + '" y="' + base +
    '" font-family="' + f.family + '" font-size="' + size +
    '" text-anchor="middle" fill="#000">' + ch + '</text></svg>';
}

/* Landolt ring (ISO 8596). Outer diameter 5 units, stroke 1 unit, so the
   centreline radius is 2 and the inner diameter is 3. The gap is one unit
   of arc, which is the critical detail. Eight orientations. */
function drawLandolt(D, dir){
  const f = FACES.landolt;
  if(f.ready) return glyphBox(D, f, f.ch[dir]);
  const circ = 2 * Math.PI * 2;                    // centreline radius = 2 units
  return `<svg width="${D}" height="${D}" viewBox="0 0 5 5" role="img"
    aria-label="Landolt ring"><circle cx="2.5" cy="2.5" r="2" fill="none" stroke="#000"
    stroke-width="1" stroke-dasharray="${circ-1} 1" stroke-dashoffset="-0.5"
    transform="rotate(${DIR8[dir]} 2.5 2.5)"/></svg>`;
}

/* Tumbling E. Three bars and three gaps, each exactly one unit. */
function drawTumblingE(D, dir){
  const f = FACES.tumbling;
  if(f.ready && f.ch[dir]) return glyphBox(D, f, f.ch[dir]);
  return `<svg width="${D}" height="${D}" viewBox="0 0 5 5" role="img"
    aria-label="Tumbling E"><path d="M0 0h1v5H0z M0 0h5v1H0z M0 2h5v1H0z M0 4h5v1H0z"
    fill="#000" transform="rotate(${DIR8[dir]} 2.5 2.5)"/></svg>`;
}

/* Snellen letters. The classic ten, each drawn on the same 5 x 5 grid with a
   one-unit stroke — not a text font, whose stroke weight and proportions vary
   from letter to letter and would break the one-fifth critical-detail rule. */
const SNELLEN_PATHS = {
  D:"M0.5 0.5H2.5A2 2 0 0 1 2.5 4.5H0.5Z",
  E:"M0.5 0V5 M0 0.5H5 M0 2.5H5 M0 4.5H5",
  F:"M0.5 0V5 M0 0.5H5 M0 2.5H4",
  L:"M0.5 0V5 M0 4.5H5",
  N:"M0.5 5V0 M0.5 0L4.5 5 M4.5 5V0",
  P:"M0.5 0V5 M0.5 0.5H2.4A1.1 1.1 0 0 1 2.4 2.7H0.5",
  T:"M0 0.5H5 M2.5 0.5V5",
  Z:"M0.5 0.5H4.5L0.5 4.5H4.5"
};
const SNELLEN = ["C","D","E","F","L","N","O","P","T","Z"];

/* Photographs of a real hand, one per answer. Drawn icons read as
   decoration; a photograph reads as an instruction.

   The Tumbling E has its own set. That chart rejects a single pointing
   finger on purpose — the answer is three fingers held flat, the bars of
   the E — so showing the pointing hand there would illustrate the one
   gesture the tool will not accept. */
const PHOTO = {
  up:"point-up", down:"point-down", left:"point-left", right:"point-right",
  yes:"thumb-up", no:"thumb-down", skip:"fist"
};
const PHOTO_E = {
  up:"e-up", down:"e-down", left:"e-left", right:"e-right"
};
function photoFor(k){
  const name = (S.chart === "tumbling" && PHOTO_E[k]) ? PHOTO_E[k] : PHOTO[k];
  return `Images/gestures/${name}.png`;
}
function drawSnellen(D, ch){
  const f = FACES.snellen;
  if(f.ready) return glyphBox(D, f, ch);
  let inner;
  if(ch === "O"){
    inner = `<circle cx="2.5" cy="2.5" r="2" fill="none" stroke="#000" stroke-width="1"/>`;
  }else if(ch === "C"){
    const circ = 2 * Math.PI * 2, gap = circ/4;    // the C opens through 90 degrees
    inner = `<circle cx="2.5" cy="2.5" r="2" fill="none" stroke="#000" stroke-width="1"
      stroke-dasharray="${circ-gap} ${gap}" stroke-dashoffset="${-gap/2}"/>`;
  }else{
    inner = `<path d="${SNELLEN_PATHS[ch]}" fill="none" stroke="#000" stroke-width="1"
      stroke-linecap="butt" stroke-linejoin="miter"/>`;
  }
  return `<svg width="${D}" height="${D}" viewBox="0 0 5 5" role="img"
    aria-label="Snellen letter">${inner}</svg>`;
}

/* ─────────── gesture icons ─────────── */
/* The glyphs point up, so a compass bearing needs +90 to face the right way. */
const ICON = inner => `<svg width="40" height="40" viewBox="0 0 24 24"
  aria-hidden="true">${inner}</svg>`;
function iconFor(key){
  if(key in DIR8)
    return ICON(hand(S.chart === "tumbling" ? "three" : "point", {spin:DIR8[key]+90}));
  if(key === "yes")  return ICON(hand("thumb"));
  if(key === "no")   return ICON(hand("thumb", {flip:true}));
  if(key === "skip") return ICON(hand("fist"));
  return ICON(`<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor"
    stroke-width="2" stroke-dasharray="2 3"/>`);
}
const TITLE = s => s.replace(/(^|-)([a-z])/g, (_,a,b) => (a?" ":"") + b.toUpperCase());
function labelFor(key){
  if(key in DIR8)    return t("g." + key);
  if(key === "yes")  return t("g.yes");
  if(key === "no")   return t("g.no");
  if(key === "skip") return t("g.skip");
  return t("t.wait");
}
const promptFor = () => t(S.chart === "snellen" ? "t.3"
                        : S.chart === "tumbling" ? "t.2" : "t.1");

/* ─────────── models ─────────── */
async function loadModels(){
  const files = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
  S.face = await FaceLandmarker.createFromOptions(files, {
    baseOptions:{ modelAssetPath:
      "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate:"GPU" },
    runningMode:"VIDEO", numFaces:1, outputFaceBlendshapes:false
  });
  /* Across a room a hand is a few dozen pixels wide; an arm is hundreds.
     Pose tracking is only loaded for the far setting, where it earns the
     extra work per frame. */
  if(S.far){
    S.pose = await PoseLandmarker.createFromOptions(files, {
      baseOptions:{ modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        delegate:"GPU" },
      runningMode:"VIDEO", numPoses:1
    });
  }
  S.hands = await GestureRecognizer.createFromOptions(files, {
    baseOptions:{ modelAssetPath:
      "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
      delegate:"GPU" },
    runningMode:"VIDEO", numHands:1,
    minHandDetectionConfidence: S.far ? 0.3 : 0.5,
    minHandPresenceConfidence:  S.far ? 0.3 : 0.5,
    minTrackingConfidence:      S.far ? 0.3 : 0.5
  });
}

/* ─────────── canvas ─────────── */
function fitCanvas(cv, video){
  const r = cv.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  if(cv.width !== Math.round(r.width*dpr)){
    cv.width  = Math.round(r.width*dpr);
    cv.height = Math.round(r.height*dpr);
  }
  const ctx = cv.getContext("2d");
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,cv.width,cv.height);
  const vw = video.videoWidth, vh = video.videoHeight;
  const sc = Math.max(cv.width/vw, cv.height/vh);
  ctx.translate((cv.width - vw*sc)/2, (cv.height - vh*sc)/2);
  ctx.scale(sc, sc);
  return ctx;
}

function ringWidth(lm, idx, w, h){
  let max = 0;
  for(let i=0;i<idx.length;i++)
    for(let j=i+1;j<idx.length;j++){
      const a = lm[idx[i]], b = lm[idx[j]];
      max = Math.max(max, Math.hypot((a.x-b.x)*w, (a.y-b.y)*h));
    }
  return max;                                   // widest chord ≈ iris diameter
}

function drawEyes(ctx, lm, vw, vh, inZone, t){
  const col = inZone ? "#2b8f6a" : "#d9962f";
  const pulse = 1 + Math.sin(t/420) * 0.07;
  for(const [ctr, ring] of [[L_CTR,L_RING],[R_CTR,R_RING]]){
    const cx = lm[ctr].x*vw, cy = lm[ctr].y*vh;
    const rad = Math.max(3, ringWidth(lm, ring, vw, vh)/2);
    ctx.beginPath(); ctx.arc(cx, cy, rad*1.95*pulse, 0, Math.PI*2);
    ctx.strokeStyle = col+"44"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI*2);
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI*2);
    ctx.fillStyle = col; ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(lm[L_CTR].x*vw, lm[L_CTR].y*vh);
  ctx.lineTo(lm[R_CTR].x*vw, lm[R_CTR].y*vh);
  ctx.strokeStyle = col+"88"; ctx.lineWidth = 1.5;
  ctx.setLineDash([6,5]); ctx.stroke(); ctx.setLineDash([]);
}

function drawHand(ctx, lm, vw, vh, active){
  const col = active ? "#0e7c86" : "#8aa3ab";
  ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.lineCap = "round";
  for(const [a,b] of HAND_LINKS){
    ctx.beginPath();
    ctx.moveTo(lm[a].x*vw, lm[a].y*vh);
    ctx.lineTo(lm[b].x*vw, lm[b].y*vh);
    ctx.stroke();
  }
  ctx.fillStyle = "#fff"; ctx.strokeStyle = col; ctx.lineWidth = 2;
  for(const p of lm){
    ctx.beginPath(); ctx.arc(p.x*vw, p.y*vh, 3.6, 0, Math.PI*2);
    ctx.fill(); ctx.stroke();
  }
}

/* ─────────── head shake means "no" ─────────── */
function detectShake(lm, now){
  const span = Math.abs(lm[EYE_R].x - lm[EYE_L].x);
  if(span < 1e-4) return false;
  const mid = (lm[EYE_R].x + lm[EYE_L].x)/2;
  const dev = (lm[NOSE].x - mid)/span;
  const sign = dev > SHAKE_DEV ? 1 : dev < -SHAKE_DEV ? -1 : 0;
  if(sign === 0) return false;
  const sh = S.shake;
  if(now - sh.t0 > SHAKE_MS){ sh.sign = sign; sh.turns = 1; sh.t0 = now; return false; }
  if(sign !== sh.sign){
    sh.sign = sign; sh.turns++;
    if(sh.turns >= SHAKE_TURNS){ sh.turns = 0; sh.t0 = 0; return true; }
  }
  return false;
}

/* ─────────── the arm as a pointer ───────────

   Shoulder, elbow and wrist, from the pose model. The direction is the
   line from shoulder to wrist, measured against shoulder width so it is
   the same whatever the distance. Whichever arm is further from its
   shoulder is the one doing the pointing; both arms raised together means
   skip.

   This is the reliable answer at range. A hand at two metres is perhaps
   sixty pixels across and the detector struggles; a raised arm spans a
   third of the frame. */
const L_SH = 11, R_SH = 12, L_EL = 13, R_EL = 14,
      L_WR = 15, R_WR = 16, L_HIP = 23, R_HIP = 24;
const ARM_RAISE  = 0.15;   // how far above the hip a wrist must be, in shoulder widths
const ARM_REACH  = 0.55;   // how far the wrist must be from its shoulder
const ARM_RATIO  = 1.25;   // how clearly one axis must beat the other
const ARM_STABLE = 3;      // consecutive reads before an arm answer counts

/* An arm hanging by your side is already about one and a half shoulder
   widths from the shoulder, and it points straight down — which is why an
   earlier version read "down" from everybody, continuously, without anyone
   lifting a finger. Reach alone cannot tell resting from pointing.

   The test is height instead: the wrist has to be clearly above the hip.
   Nobody rests like that, so it only happens on purpose. Direction then
   comes from the shoulder-to-wrist line, and the reading has to repeat
   across several frames before it counts at all. */
function armPoint(lm, ctx, vw, vh){
  const seen = i => lm[i] && (lm[i].visibility === undefined || lm[i].visibility > 0.4);
  if(!seen(L_SH) || !seen(R_SH)) return null;
  const span = Math.hypot(lm[L_SH].x - lm[R_SH].x, lm[L_SH].y - lm[R_SH].y);
  if(span < 1e-3) return null;

  const sides = [[L_SH,L_EL,L_WR,L_HIP],[R_SH,R_EL,R_WR,R_HIP]];
  const arms = [];
  for(const [sh, el, wr, hip] of sides){
    if(!seen(wr)) continue;
    // if the hips are out of frame, assume they sit a torso below the shoulders
    const hipY = seen(hip) ? lm[hip].y : lm[sh].y + 1.3*span;
    const dx = lm[wr].x - lm[sh].x, dy = lm[wr].y - lm[sh].y;
    arms.push({
      sh:sh, el:el, wr:wr, dx:dx, dy:dy,
      reach: Math.hypot(dx,dy)/span,
      raised: lm[wr].y < hipY - ARM_RAISE*span,
      overShoulder: lm[wr].y < lm[sh].y
    });
  }
  if(!arms.length) return null;

  const up = arms.filter(x => x.raised && x.reach >= ARM_REACH);
  if(ctx){
    const show = up[0] || arms.reduce((m,x) => x.reach > m.reach ? x : m);
    drawArm(ctx, lm, show, vw, vh, up.length > 0);
  }
  if(!up.length) return null;                       // nothing is being raised

  if(up.length === 2 && up.every(x => x.overShoulder)) return "skip";

  const best = up.reduce((m,x) => x.reach > m.reach ? x : m);
  const dx = -best.dx, dy = best.dy;                // un-mirror the camera view
  if(Math.abs(dx) > Math.abs(dy) * ARM_RATIO) return dx > 0 ? "right" : "left";
  if(Math.abs(dy) > Math.abs(dx) * ARM_RATIO) return dy > 0 ? "down"  : "up";
  return null;                                      // a diagonal is not an answer
}

function drawArm(ctx, lm, arm, vw, vh, live){
  const col = live ? "#0e7c86" : "#8aa3ab";
  const P = i => [lm[i].x*vw, lm[i].y*vh];
  const a = P(arm.sh), b = P(arm.el), c = P(arm.wr);
  ctx.strokeStyle = col; ctx.lineWidth = live ? 6 : 4; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); ctx.lineTo(c[0],c[1]);
  ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.lineWidth = 3;
  for(const p of [a,b,c]){
    ctx.beginPath(); ctx.arc(p[0], p[1], live ? 7 : 5, 0, Math.PI*2);
    ctx.fill(); ctx.stroke();
  }
}

/* ─────────── hand gesture ─────────── */
function extendedCount(lm){
  let n = 0;
  const palm = Math.hypot(lm[0].x-lm[9].x, lm[0].y-lm[9].y) || 1;
  for(const [mcp, tip] of FINGERS){
    const reach = Math.hypot(lm[tip].x-lm[0].x, lm[tip].y-lm[0].y);
    const knuckle = Math.hypot(lm[mcp].x-lm[0].x, lm[mcp].y-lm[0].y);
    if(reach > knuckle + palm*0.25) n++;
  }
  return n;
}

/* Snap a pointing vector to an allowed direction, but only when it sits
   clearly inside that sector — an ambiguous diagonal returns nothing. */
function snapDirection(dx, dy){
  let deg = Math.atan2(dy, dx) * 180/Math.PI;
  if(deg < 0) deg += 360;
  let best = null, bestDiff = 999;
  for(const name of dirsFor()){
    let diff = Math.abs(deg - DIR8[name]);
    if(diff > 180) diff = 360 - diff;
    if(diff < bestDiff){ bestDiff = diff; best = name; }
  }
  return bestDiff <= SECTOR_TOL ? best : null;
}

function readHand(video, ts, ctx, vw, vh){
  const res = S.hands.recognizeForVideo(video, ts);
  if(!res.landmarks?.length) return {hand:false, key:null, fingers:0};
  const lm = res.landmarks[0];
  const name = res.gestures?.[0]?.[0]?.categoryName || "";

  let key = null, fingers = 0;
  if(name === "Thumb_Up")         key = "yes";
  else if(name === "Thumb_Down")  key = "no";
  else if(name === "Closed_Fist") key = "skip";
  else{
    fingers = extendedCount(lm);
    /* The Tumbling E must be answered with an E-shaped hand: three or more
       fingers held out together. A single pointing finger is rejected, so the
       gesture mirrors the optotype rather than merely indicating a direction.
       The Landolt ring is the opposite case — one finger, aimed at the gap. */
    const needE = S.chart === "tumbling";
    if(!needE || fingers >= 3){
      const use = fingers >= 3 ? FINGERS : [FINGERS[0]];
      let dx = 0, dy = 0;
      for(const [mcp, tip] of use){
        dx += -(lm[tip].x - lm[mcp].x);         // un-mirror the camera view
        dy +=  (lm[tip].y - lm[mcp].y);
      }
      dx /= use.length; dy /= use.length;
      if(Math.hypot(dx,dy) >= POINT_MIN) key = snapDirection(dx, dy);
    }
  }
  if(ctx) drawHand(ctx, lm, vw, vh, !!key);
  return {hand:true, key, fingers};
}

/* ══════════ 1 · setup ══════════ */
function pickChart(name){
  S.chart = name;
  document.querySelectorAll(".choice").forEach(c =>
    c.classList.toggle("selected", c.dataset.chart === name));
}
$("choices").addEventListener("click", e => {
  const b = e.target.closest("[data-chart]");
  if(b) pickChart(b.dataset.chart);
});

$("tune").addEventListener("input", e => {
  readDisplay(+e.target.value);
  storeTune(+e.target.value);
});

$("go").onclick = () => {
  /* A handler that throws leaves a dead button and no explanation, which
     is how this one failed before. Any fault now lands on screen. */
  try{
    S.birth    = +$("birth").value;
    S.targetCm = TEST_CM;
    S.far      = true;              // the chair is at the mark, always
    readDisplay();
    buildHowto();
  }catch(err){
    console.error("Clearsight setup:", err);
    $("setupErr").textContent = err.message;
  }
  show("howto");                     // move on regardless
};

/* Load every optotype face that is present, then say so on the cards. */
async function initFonts(){
  await Promise.all(Object.values(FACES).map(measureFace));
  S.fontReady = FACES.snellen.ready;
  /* The three faces have different metrics, so set at the same font size
     they come out different heights and sit on different baselines. Each
     is drawn instead at a measured ink height, which makes the row even. */
  document.querySelectorAll(".chart-glyph").forEach(el => {
    const f = FACES[el.dataset.face];
    const ch = el.dataset.ch || el.textContent.trim();
    el.dataset.ch = ch;
    if(f && f.ready) el.innerHTML = glyphBox(56, f, ch);
    else el.style.fontFamily = f ? '"' + f.family + '"' : "inherit";
  });
}

$("tune").value = savedTune();
readDisplay();
lastSig = displaySignature();
initFonts();

/* ══════════ 2 · how it works ══════════ */
/* ─────────── how to answer ───────────

   Every gesture on one page with its meaning written underneath, rather
   than three animated cards. A still photograph of a hand is read faster
   than a moving one, and this page is read once, standing, before the
   test begins — so it should be a reference, not a performance. */

/* The answers are laid out the way a remote control lays out a direction
   pad: four directions on a cross, "I can't see it" at the centre where a
   centre button would be, and skip as a separate disc to the side, because
   skip is not an answer to the optotype at all.

   On the instruction page each direction also carries the sign it answers,
   placed so the hand points at it — the ring sits above the upward hand,
   to the left of the leftward hand, and so on. The pointing is then
   literal rather than something to work out. The panel beside the test
   drops the signs and keeps only the hands, because by then the chart is
   on screen a few centimetres away and showing it twice only competes. */

const AXIS = { up:"v", down:"v", left:"h", right:"h" };

function cell(key, lab, pos, sign){
  const hand = `<img src="${photoFor(key)}" alt="">`;
  let body = hand;
  if(sign){
    const opto = `<span class="opt">${drawOne(44, key)}</span>`;
    /* the sign goes on the side the hand points towards */
    const optoFirst = (key === "up" || key === "left");
    body = `<span class="pair ${AXIS[key]}">${
      optoFirst ? opto + hand : hand + opto}</span>`;
  }
  /* the tile carries the shape and sits behind; the content sits on top,
     so the clip-path can never cut the hand or the label */
  return `<span class="dp ${pos}">
    <span class="tile"></span>
    <span class="inner">${body}<b>${t(lab)}</b></span>
  </span>`;
}

function skipDisc(){
  return `<div class="skipbox">
    <div class="skipdisc"><img src="${photoFor("skip")}" alt=""></div>
    <b>${t("h.sk")}</b>
  </div>`;
}

function dpadHTML(sign){
  if(S.chart === "snellen")
    return `<div class="dpad pair2">
      ${cell("yes","h.sees","yes", false)}
      ${cell("no","h.nosee","no", false)}
    </div>`;
  return `<div class="dpad">
    ${cell("up","g.up","up", sign)}
    ${cell("left","g.left","left", sign)}
    ${cell("no","h.no","mid", false)}
    ${cell("right","g.right","right", sign)}
    ${cell("down","g.down","down", sign)}
  </div>`;
}

/* A short standing explanation beside the pad, so the page says what to
   do as well as showing it. */
function howUse(){
  return `<aside class="howuse">
    <h2>${t("u.h")}</h2>
    <ol>
      <li>${t("u.1")}</li>
      <li>${t("u.2")}</li>
      <li>${t("u.3")}</li>
    </ol>
    <p class="hint">${t("u.4")}</p>
  </aside>`;
}

function buildHowto(){
  $("demos").innerHTML =
    howUse() +
    `<div class="card padcard">${dpadHTML(true)}</div>` +
    `<div class="skipcol">${skipDisc()}</div>`;
}

function buildKey(){
  $("gkey").innerHTML = dpadHTML(false);
  $("gkeySkip").innerHTML = skipDisc();
}

function stopDemos(){}

/* ══════════ 3 · get ready ══════════ */
$("toReady").onclick = async () => {
  stopDemos();
  const btn = $("toReady");
  btn.disabled = true; btn.textContent = "Starting camera…";
  $("setupErr2").textContent = "";
  show("ready");
  try{
    /* At arm's length a hand fills a good part of the frame. Across a
       room it is a few dozen pixels wide, and the detector needs every
       one of them, so the far setting asks for the largest frame the
       camera will give. */
    S.stream = await navigator.mediaDevices.getUserMedia({
      video: S.far ? { width:{ideal:1920}, height:{ideal:1080} }
                   : { width:{ideal:1280}, height:{ideal:720} },
      audio:false });
    for(const id of ["vid0","vid","vid2"]) $(id).srcObject = S.stream;
    await new Promise(r => $("vid0").onloadedmetadata = r);

    await loadModels();
    S.focalPx = 0.866 * $("vid0").videoWidth;      // ≈60° horizontal field of view
    $("focal").value = Math.round(S.focalPx);

    $("camtag0").textContent = "show a thumbs up";
    S.phase = "ready";
    requestAnimationFrame(loop);
  }catch(e){
    $("setupErr2").textContent = "Couldn't start the camera: " + e.message +
      " — you can still press Enter to continue without it.";
  }finally{
    btn.disabled = false; btn.textContent = "Next";
  }
};

function stepReady(now){
  const video = $("vid0"), cv = $("ov0");
  if(!video.videoWidth) return;
  const ctx = fitCanvas(cv, video);
  const {hand, key} = readHand(video, now, ctx, video.videoWidth, video.videoHeight);
  $("camtag0").className = "camtag " + (hand ? "locked" : "");
  $("camtag0").textContent = hand ? t("t.got") : t("r.go");

  const strip = $("gostrip") || document.querySelector(".gostrip");
  if(key !== "yes"){
    S.holdKey = null;
    $("ringFg0").style.strokeDashoffset = 226.2;
    strip.className = "gostrip";
    $("ghint0").textContent = hand ? t("t.hand") : t("r.hold");
    return;
  }
  if(S.holdKey !== "yes"){ S.holdKey = "yes"; S.holdStart = now; }
  const p = Math.min(1, (now - S.holdStart)/HOLD_MS);
  $("ringFg0").style.strokeDashoffset = 226.2 * (1-p);
  strip.className = "gostrip " + (p >= 1 ? "good" : "live");
  $("ghint0").textContent = p < 1 ? t("t.hold") : t("t.got");
  if(p >= 1) enterPosition();
}

function enterPosition(){
  S.holdKey = null;
  buildScale();
  show("position");
  S.phase = "position";
}

window.addEventListener("keydown", e => {
  if(S.phase === "ready" && e.key === "Enter"){ e.preventDefault(); enterPosition(); }
});

/* ══════════ 4 · distance ══════════ */
function buildScale(){
  const lo = DIST_LO, hi = DIST_HI;
  $("band").style.left  = pctOf(lo) + "%";
  $("band").style.width = (pctOf(hi) - pctOf(lo)) + "%";
  $("bandLabel").style.left = pctOf(S.targetCm) + "%";
  $("bandLabel").textContent = `test distance · ${lo}–${hi} cm`;
  $("ticks").innerHTML = [30,60,90,120]
    .map(v => `<span style="left:${pctOf(v)}%">${v}</span>`).join("");
}

$("focal").oninput = e => { const v = +e.target.value; if(v > 50) S.focalPx = v; };
$("calib").onclick = () => {
  const cm = +$("known").value;
  if(!cm || !S.lastDist) return;
  const irisPx = S.focalPx * IRIS_MM / S.lastDist;
  S.focalPx = irisPx * (cm*10) / IRIS_MM;
  $("focal").value = Math.round(S.focalPx);
  $("guide").innerHTML = `<span class="chip ok">Calibrated — readings are tighter now</span>`;
};

function stepPosition(now){
  const video = $("vid"), cv = $("ov");
  if(!video.videoWidth) return;
  const ctx = fitCanvas(cv, video);
  const lm = S.face.detectForVideo(video, now).faceLandmarks?.[0];

  if(!lm || lm.length < 478){
    S.steadyFrom = null;
    $("countdown").classList.remove("on");
    $("camshell").classList.remove("found");
    $("camtag").className = "camtag";
    $("camtag").textContent = t("d.look");
    $("distNum").textContent = "—";
    $("guide").innerHTML = `<span class="chip">${t("d.look")}</span>`;
    $("begin").disabled = true;
    return;
  }

  const vw = video.videoWidth, vh = video.videoHeight;
  const d = (ringWidth(lm,L_RING,vw,vh) + ringWidth(lm,R_RING,vw,vh))/2;
  if(d < 2) return;

  const mm = S.focalPx * IRIS_MM / d;
  S.distMm = mm; S.lastDist = mm;
  const cm = mm/10;
  const inZone = cm >= DIST_LO && cm <= DIST_HI;
  const off = cm < DIST_LO ? cm - DIST_LO : cm > DIST_HI ? cm - DIST_HI : 0;

  drawEyes(ctx, lm, vw, vh, inZone, now);
  $("camshell").classList.add("found");
  $("distNum").textContent = cm.toFixed(0);
  $("needle").style.left = pctOf(cm) + "%";
  $("needle").classList.toggle("in", inZone);
  $("camtag").className = "camtag " + (inZone ? "locked" : "adjust");
  $("camtag").textContent = inZone ? t("d.good") : t("d.look");

  if(inZone){
    /* Nobody at a kiosk wants to lean forward and press a button at the
       exact moment they are correctly seated. Holding the mark is the
       instruction, so holding it is also the trigger: five steady seconds,
       then a visible three-two-one, then the test. Drifting out cancels
       it, so there is no commitment until the count reaches zero. */
    if(!S.steadyFrom) S.steadyFrom = now;
    const held = (now - S.steadyFrom) / 1000;
    const left = Math.ceil(SETTLE_S + 3 - held);
    if(held >= SETTLE_S && left >= 1 && left <= 3){
      $("countdown").classList.add("on");
      $("countNum").textContent = left;
    }else{
      $("countdown").classList.remove("on");
    }
    if(held >= SETTLE_S + 3 && !S.autoGo){ S.autoGo = true; beginTest(); }
    $("guide").innerHTML = `<span class="chip ok pulse">${t("d.good")}</span>`;
    $("begin").disabled = false;
    const finest = finestRenderable(mm);
    if(finest && finest > 20){
      const need = Math.round(distanceFor2020());
      /* stepPosition runs every frame. Rewriting this panel each time
         destroyed the button between press and release, so it could never
         be clicked. It is only redrawn when what it says actually
         changes. */
      const sig = "warn|" + finest + "|" + need + "|" + lang();
      if(S.noteSig !== sig){
        S.noteSig = sig;
        const fill = (k,o) => t(k).replace(/\{(\w+)\}/g, (_,n) => o[n]);
        $("resnote").className = "resnote";
        $("resnote").textContent =
          fill("d.note", {cm:S.targetCm, line:finest, need:need});
      }
    }else{
      const sig = "ok|" + lang();
      if(S.noteSig !== sig){
        S.noteSig = sig;
        $("resnote").className = "resnote ok";
        $("resnote").textContent = t("d.ok").replace("{cm}", S.targetCm);
      }
    }
  }else{
    S.steadyFrom = null;
    $("countdown").classList.remove("on");
    const word = off < 0 ? t("d.back") : t("d.fwd");
    $("guide").innerHTML =
      `<span class="chip warn">${word} \u00b7 ${Math.abs(off).toFixed(0)} cm</span>`;
    $("begin").disabled = true;
  }
}

/* ══════════ 5 · test ══════════ */
function beginTest(){
  S.testDistMm = S.distMm;       // lock the distance the chart is scaled to
  buildSizes();
  show("test");
  S.phase = "test";
  const how = S.chart === "landolt"
      ? "Point at the gap — eight positions, diagonals included"
    : S.chart === "tumbling"
      ? "Make an E with your fingers and point it the way the E points"
      : "Thumbs up if you can read it, thumbs down if you can't";
  $("keyhint").innerHTML = `${how}. Shake your head for "can't see it", make a fist to
    skip to a bigger size. Keyboard: ${directional()
      ? `<kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> <kbd>←</kbd>${S.chart === "landolt"
        ? `, diagonals <kbd>Q</kbd> <kbd>E</kbd> <kbd>Z</kbd> <kbd>C</kbd>` : ""}`
      : `<kbd>Y</kbd>`} <kbd>N</kbd> <kbd>S</kbd> to skip`;
  buildLineStrip();
  buildKey();
  newTrial();
}

$("begin").onclick = beginTest;

function buildLineStrip(){
  $("lines").innerHTML = DENS.map((d,i) => `<b data-i="${i}">20/${d}</b>`).join("");
}
function paintLineStrip(){
  document.querySelectorAll("#lines b").forEach(b => {
    const i = +b.dataset.i;
    b.className = i < S.levelIdx ? "past" : i === S.levelIdx ? "now" : "";
  });
}


/* ─────────── the test loop ───────────
   Runs every frame while the test is on screen: it keeps the distance
   honest, listens for a head shake, reads the hand, and advances the
   hold timer. */
function stepTest(now){
  const video = $("vid2"), cv = $("ov2");
  if(!video || !video.videoWidth) return;
  const ctx = fitCanvas(cv, video);
  const vw = video.videoWidth, vh = video.videoHeight;

  const lm = S.face.detectForVideo(video, now).faceLandmarks?.[0];
  let shook = false;
  if(lm && lm.length >= 478){
    const d = (ringWidth(lm,L_RING,vw,vh) + ringWidth(lm,R_RING,vw,vh))/2;
    if(d > 2){
      const mm = S.focalPx * IRIS_MM / d;
      const cm = mm/10;
      const held = Math.abs(cm - S.targetCm) <= TOL_CM*2.4;
      $("distWatch").textContent = cm.toFixed(0) + " cm";
      $("distWatch").className = "chip " + (held ? "ok" : "warn");
      drawEyes(ctx, lm, vw, vh, held, now);
    }
    if(S.accepting) shook = detectShake(lm, now);
  }

  let {hand, key, fingers} = readHand(video, now, ctx, vw, vh);

  /* At range the arm leads, because it is the thing the camera can
     actually see; close up the hand does. A head turn is never an answer
     — only a shake, which still means "I can't see it". */
  if(S.pose && !key){
    S.poseTick = (S.poseTick || 0) + 1;
    if(S.poseTick % 2 === 0){                    // every other frame is plenty
      const pr = S.pose.detectForVideo(video, now);
      const raw = pr.landmarks?.length
        ? armPoint(pr.landmarks[0], ctx, vw, vh) : null;
      if(raw && raw === S.armRaw) S.armN = (S.armN || 0) + 1;
      else { S.armRaw = raw; S.armN = raw ? 1 : 0; }
      S.armKey = (S.armN >= ARM_STABLE) ? raw : null;
    }
    if(S.armKey){ key = S.armKey; hand = true; }
  }

  $("camtag2").className = "camtag " + (hand ? "locked" : "");
  $("camtag2").textContent = hand ? t("t.got") : t("t.hand");

  if(!S.accepting) return;

  /* wait for an empty frame before listening again */
  if(S.needClear){
    if(!key && !shook){ S.needClear = false; }
    else { paintGesture("none", 0, t("t.rest")); return; }
  }
  if(shook) return submit("no");

  if(directional() && key === "yes"){        // thumbs up means nothing here
    paintGesture("none", 0, promptFor());
    return;
  }

  const valid = key && (key === "skip" || (directional()
    ? dirsFor().includes(key) || key === "no"
    : ["yes","no"].includes(key)));

  if(!valid){
    S.holdKey = null;
    const hint = !hand ? t("t.hand")
      : (S.chart === "tumbling" && fingers > 0 && fingers < 3)
        ? t("h.2.p") : t("t.hand");
    paintGesture("none", 0, hint);
    return;
  }

  if(key !== S.holdKey){ S.holdKey = key; S.holdStart = now; }
  const p = Math.min(1, (now - S.holdStart)/HOLD_MS);
  paintGesture(key, p, p < 1 ? t("t.hold") : t("t.got"));
  if(p >= 1){ key === "skip" ? skipLevel() : submit(key); }
}

function paintGesture(key, progress, hint){
  $("gicon").innerHTML = PHOTO[key]
    ? `<img class="gphoto" src="${photoFor(key)}" alt="">` : iconFor(key);
  $("glabel").textContent = labelFor(key);
  $("ghint").textContent = hint;
  $("ringFg").style.strokeDashoffset = 213.6 * (1 - progress);
  $("gbox").className = "gbox" + (key === "none" ? ""
    : progress >= 1 ? " good" : " live");
}

/* ══════════════════════════════════════════════
   ONE OPTOTYPE AT A TIME

   A single sign, centred, with nothing else on the panel. The size for
   every line was fixed when the test began, so the ladder only ever rises
   and leaning in or out cannot change it. A line ends the moment it is
   decided either way, so nobody sits through trials that cannot alter the
   outcome.
   ══════════════════════════════════════════════ */

function pickAnswer(prev){
  const pool = S.chart === "snellen" ? SNELLEN : dirsFor();
  let v, guard = 0;
  do { v = pool[Math.floor(Math.random()*pool.length)]; }
  while(v === prev && ++guard < 12);      // never the same sign twice running
  return v;
}

function drawOne(px, v){
  if(S.chart === "landolt")  return drawLandolt(px, v);
  if(S.chart === "tumbling") return drawTumblingE(px, v);
  return drawSnellen(px, v);
}

function paintDots(){
  let h = "";
  for(let i=0;i<TRIALS;i++){
    const m = S.marks[i];
    h += `<i class="${m === true ? "hit" : m === false ? "miss"
          : i === S.trial ? "now" : ""}"></i>`;
  }
  $("trialdots").innerHTML = h;
}

function newTrial(){
  const den = DENS[S.levelIdx];
  paintLineStrip(); paintDots();

  const fit = (S.sizes && S.sizes[S.levelIdx]) || fitted(den);
  const px  = fit.px;
  S.effDen = fit.effDen;
  S.gapDev = fit.gapDev;

  if(px > Math.min(window.innerWidth*0.8, 620))
    return finish(S.levelIdx > 0 ? DENS[S.levelIdx-1] : null, "too-large");

  S.answer = pickAnswer(S.answer);
  $("stage").innerHTML = `<span class="opt-wrap">${drawOne(px, S.answer)}</span>`;

  S.locked = false; S.holdKey = null;
  S.shake = {sign:0, turns:0, t0:0};
  /* The hand has to go away before the next sign can be answered.
     Without this a gesture held through the change was read again
     immediately, and one raised hand answered several optotypes. */
  S.needClear = true;
  paintGesture("none", 0, t("t.rest"));
  setTimeout(() => {
    S.accepting = true;
    paintGesture("none", 0, promptFor());
  }, SETTLE_MS);
}

window.addEventListener("keydown", e => {
  if(S.phase !== "test" || !S.accepting) return;
  const map = {
    ArrowUp:"up", ArrowRight:"right", ArrowDown:"down", ArrowLeft:"left",
    y:"yes", Y:"yes", n:"no", N:"no", s:"skip", S:"skip"
  };
  const k = map[e.key];
  if(!k) return;
  if(k === "skip"){ e.preventDefault(); return skipLevel(); }
  const valid = directional() ? dirsFor().includes(k) || k === "no"
                              : ["yes","no"].includes(k);
  if(valid){ e.preventDefault(); submit(k); }
}, true);

/* A fist abandons the line. It is logged as skipped, not failed: the
   remaining optotypes were never shown, so they were never trials. */
function skipLevel(){
  if(S.locked) return;
  S.locked = true; S.accepting = false; S.holdKey = null;
  const den = DENS[S.levelIdx];
  S.log.push({line:`20/${den}`, score:`${S.correct}/${S.trial}`, passed:false,
              skipped:true, eff:S.effDen, gap:S.gapDev});

  $("gbox").className = "gbox bad";
  $("gicon").innerHTML = iconFor("skip");
  $("glabel").textContent = labelFor("skip");
  $("ghint").textContent = `20/${den}`;
  $("ringFg").style.strokeDashoffset = 0;

  nextLevel();
}

function submit(key){
  if(S.locked) return;
  S.locked = true; S.accepting = false; S.holdKey = null;

  const right = directional() ? (key === S.answer) : (key === "yes");
  if(right) S.correct++;
  S.marks[S.trial] = right;
  paintDots();

  $("gbox").className = "gbox " + (right ? "good" : "bad");
  $("gicon").innerHTML = PHOTO[key]
    ? `<img class="gphoto" src="${photoFor(key)}" alt="">` : iconFor(key);
  $("glabel").textContent = labelFor(key);
  $("ghint").textContent = right ? t("t.ok") : t("t.no");
  $("ringFg").style.strokeDashoffset = 0;

  S.trial++;
  S.needClear = true;
  const missed = S.trial - S.correct;

  if(S.correct >= PASS_MARK || missed > TRIALS - PASS_MARK || S.trial >= TRIALS){
    const den = DENS[S.levelIdx];
    const passed = S.correct >= PASS_MARK;
    S.log.push({line:`20/${den}`, score:`${S.correct}/${S.trial}`, passed,
                eff:S.effDen, gap:S.gapDev});
    if(passed) return setTimeout(() => finish(den, "passed"), FEEDBACK_MS);
    return setTimeout(nextLevel, FEEDBACK_MS);
  }
  setTimeout(newTrial, FEEDBACK_MS);
}

function nextLevel(){
  S.levelIdx++; S.trial = 0; S.correct = 0; S.marks = [];
  if(S.levelIdx >= DENS.length)
    return setTimeout(() => finish(null, "floor"), FEEDBACK_MS);
  setTimeout(newTrial, FEEDBACK_MS);
}

/* ══════════ 6 · result ══════════ */
function finish(den, reason){
  S.result = {den:den, reason:reason};
  S.phase = "done"; S.accepting = false;
  if(S.stream) S.stream.getTracks().forEach(t => t.stop());
  S.armKey = null; S.armRaw = null; S.armN = 0;

  const age = new Date().getFullYear() - S.birth;
  const card = $("verdictCard");

  if(den && den <= 25){
    card.className = "card verdictcard good";
    $("verdictTag").textContent = t("v.bravo") + " \u00b7 " + t("v.good");
    $("verdict").textContent = `20/${den}`;
    $("verdictBody").textContent = t("v.good.p") + " " + t("v.glasses");
  }else if(den){
    card.className = "card verdictcard refer";
    $("verdictTag").textContent = t("v.check");
    $("verdict").textContent = `20/${den}`;
    $("verdictBody").textContent =
      t("v.check.p") + " " + t("v.glasses");
  }else if(reason === "too-large"){
    card.className = "card verdictcard refer";
    $("verdictTag").textContent = t("v.inc");
    $("verdict").textContent = "—";
    $("verdictBody").textContent = t("v.inc.p");
  }else{
    card.className = "card verdictcard refer";
    $("verdictTag").textContent = t("v.inc");
    $("verdict").textContent = "—";
    $("verdictBody").textContent = t("v.inc.p");
  }

  const passed = !!den && den <= 25;
  buildReport(den, passed);
  if(passed) setTimeout(celebrate, 260);

  $("acuityScale").innerHTML = DENS.map((d,i) => {
    const cls = d === den ? "mine" : d <= 25 ? "norm" : "";
    return `<i class="${cls}" style="animation-delay:${i*35}ms">20/${d}</i>`;
  }).join("");

  const faceTag = FACES[S.chart] && FACES[S.chart].ready ? " · typeface" : " · drawn";
  const chartName = {landolt:"Landolt rings, 8 orientations" + faceTag,
                     tumbling:"Tumbling E, 4 orientations" + faceTag,
                     snellen:"Snellen letters" + faceTag}[S.chart];
  let rows;
  rows = `<tr><th>${t("r.line")}</th><th>${t("r.drawn")}</th><th>${t("r.gap")}</th>` +
         `<th>${t("r.score")}</th><th>${t("r.res")}</th></tr>`;
  for(const r of S.log)
    rows += `<tr><td>${r.line}</td><td>${r.eff ? "20/"+r.eff.toFixed(0) : "—"}</td>` +
      `<td>${r.gap ? r.gap.toFixed(1)+" px" : "—"}</td><td>${r.score}</td><td>${
      r.skipped ? "–" : r.passed ? "\u2713" : "\u2717"}</td></tr>`;
  rows += `<tr><td>${t("r.scale")}</td><td colspan="4">${
    S.mmPerPx.toFixed(4)} mm per pixel</td></tr>`;
  rows += `<tr><td>${t("r.dist")}</td><td colspan="4">${S.distMm ? (S.distMm/10).toFixed(0)+" cm" : "—"}</td></tr>`;
  const finest = S.distMm ? finestRenderable(S.distMm) : null;
  rows += `<tr><td>${t("r.finest")}</td><td colspan="4">${finest ? "20/"+finest : "—"}</td></tr>`;
  rows += `<tr><td>${t("r.chart")}</td><td colspan="4">${chartName}</td></tr>`;
  $("log").innerHTML = rows;

  show("result");
}

/* ─────────── celebration ───────────
   Two bursts from the lower corners, angled inwards, under gravity. It
   runs for a few seconds and stops; a kiosk that keeps animating behind a
   medical-adjacent result reads as a game rather than a screening. */
function celebrate(){
  const cv = $("confetti");
  if(!cv || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = cv.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  cv.width = box.width*dpr; cv.height = box.height*dpr;
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  const tint = ["#0e7c86","#2b8f6a","#c77d18","#7fc6cc","#f0a855"];
  const bits = [];
  for(const side of [0,1]){
    for(let i=0;i<70;i++){
      bits.push({
        x: side ? box.width + 10 : -10,
        y: box.height*0.92,
        vx: (side ? -1 : 1) * (5 + Math.random()*7),
        vy: -(9 + Math.random()*7),
        w: 5 + Math.random()*6, h: 3 + Math.random()*5,
        rot: Math.random()*Math.PI, vr: (Math.random()-.5)*0.3,
        c: tint[(Math.random()*tint.length)|0]
      });
    }
  }
  const t0 = performance.now();
  (function frame(now){
    const age = now - t0;
    ctx.clearRect(0,0,box.width,box.height);
    for(const b of bits){
      b.vy += 0.28; b.x += b.vx; b.y += b.vy;
      b.vx *= 0.995; b.rot += b.vr;
      ctx.save(); ctx.translate(b.x,b.y); ctx.rotate(b.rot);
      ctx.globalAlpha = Math.max(0, 1 - age/4200);
      ctx.fillStyle = b.c; ctx.fillRect(-b.w/2,-b.h/2,b.w,b.h);
      ctx.restore();
    }
    if(age < 4200) requestAnimationFrame(frame);
    else ctx.clearRect(0,0,box.width,box.height);
  })(t0);
}

/* ─────────── the printed report ───────────
   Built from the same numbers as the screen, then handed to the browser's
   print dialogue — which is also how it is saved as a PDF, so one button
   covers both the printer and the person who wants a copy. */
function buildReport(den, pass){
  const d = new Date();
  $("rWhen").textContent = d.toLocaleDateString() + " \u00b7 " +
    d.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
  $("rVerdict").textContent = den ? (pass ? t("v.good") : t("v.check")) : t("v.inc");
  $("rAcuity").textContent  = den ? "20/" + den : "\u2014";
  $("rSub").textContent     = den ? (pass ? t("v.good.p") : t("v.check.p")) : t("v.inc.p");
  $("rMeans").textContent   = den ? (pass ? t("rp.good") : t("rp.check")) : t("v.inc.p");
  $("rNextH").textContent   = pass ? t("rp.rem") : t("rp.next");
  $("rNext").textContent    = pass ? t("rp.rem.p") : t("rp.next.p");

  const chart = t({landolt:"c.1", tumbling:"c.2", snellen:"c.3"}[S.chart]);
  const last  = S.log.length ? S.log[S.log.length-1].score : "\u2014";
  $("rFacts").innerHTML =
    fact(t("r.chart"), chart) +
    fact(t("r.dist"), (S.testDistMm ? (S.testDistMm/10).toFixed(0) : TEST_CM) + " cm") +
    fact(t("r.score"), last);

  buildLadder(den);
  renderSlip(den, pass);
}

/* The printed slip is a bitmap we draw ourselves — see receipt.js for
   why. It is built from the same strings as the screen version, so the
   two cannot drift apart. */
let qrImg = null;
async function renderSlip(den, pass){
  await readyFonts();
  if(!qrImg) qrImg = await loadQR("Images/qr.png");
  try{
    const url = drawReceipt({
      when:   $("rWhen").textContent,
      hello:  t("rp.hello"),
      verdict:$("rVerdict").textContent,
      sub:    $("rSub").textContent,
      acuity: den ? "20/" + den : "\u2014",
      yours:  t("rp.yours"),
      ladHead:t("tl.h"),
      lines:  [200,160,125,100,80,63,50,40,32,25,20],
      den:    den,
      bands:  [{from:200,to:200,label:t("tl.1")},
               {from:160,to:100,label:t("tl.2")},
               {from:80, to:50, label:t("tl.3")},
               {from:40, to:32, label:t("tl.5").replace(" ","\n")},
               {from:25, to:20, label:t("tl.4")}],
      youHere:t("tl.you"),
      meansH: t("rp.what"),
      means:  $("rMeans").textContent,
      nextH:  $("rNextH").textContent,
      next:   $("rNext").textContent,
      facts:  [[t("r.chart"), factOf(0)], [t("r.dist"), factOf(1)], [t("r.score"), factOf(2)]],
      by:     t("rp.by"),
      name:   "Rahul Kharel",
      who:    t("rp.who"),
      fine:   t("rp.sub"),
      qr:     qrImg
    });
    $("slipImg").src = url;
    $("slipImg").dataset.ready = "1";   // drawn, but not used for printing
  }catch(err){
    /* if anything goes wrong, fall back to printing the DOM version */
    console.error("Clearsight slip:", err);
    $("report").classList.remove("asbitmap");
  }
}
const factOf = i => {
  const v = $("rFacts").querySelectorAll("span")[i];
  return v ? v.textContent : "\u2014";
};
const fact = (k, v) => `<div class="rfact"><b>${k}</b><span>${v}</span></div>`;

/* The ladder: every line from 20/200 at the top to 20/20 at the bottom, set
   at sizes that fall away the way a chart does, with the bands named beside
   them. A single acuity means little on its own; a position on the whole
   range means something straight away. */
function buildLadder(den){
  const LINES = [200,160,125,100,80,63,50,40,32,25,20];
  const BANDS = [
    {from:200, to:200, k:"tl.1"}, {from:160, to:100, k:"tl.2"},
    {from:80,  to:50,  k:"tl.3"}, {from:40,  to:32,  k:"tl.5"},
    {from:25,  to:20,  k:"tl.4"}
  ];
  /* Every acuity at one size. On an 80 mm roll a chart-style gradient
     would eat half the column, and the bands already say what each
     region means — so the ladder is a list and the ring is the marker. */
  const ROW = 22;   // must match .rrow height in the print sheet
  let html = "";
  for(const n of LINES){
    const here = n === den;
    html += `<div class="rrow${here ? " here" : ""}" style="height:${ROW}px">` +
            `<span></span><span></span>` +
            `<span class="rnum">20/${n}</span>` +
            `<span class="rspine">${here ? '<span class="rring"></span>' : ""}` +
            `<span class="rdot"></span></span><span></span></div>`;
  }
  for(const b of BANDS){
    const i = LINES.indexOf(b.from), j = LINES.indexOf(b.to);
    const top = i*ROW + 2, h = (j-i+1)*ROW - 4;
    html += `<div class="rbracket" style="top:${top}px;height:${h}px"></div>` +
            `<div class="rblabel" style="top:${top + h/2}px">${t(b.k)}</div>`;
  }
  if(den && LINES.indexOf(den) > -1){
    const i = LINES.indexOf(den);
    html += `<div class="ryou" style="top:${i*ROW + ROW/2}px">` +
            `<i></i><b>${t("tl.you")}</b></div>`;
  }
  $("rTimeline").innerHTML = html;
  $("rTimeline").style.height = (LINES.length * ROW) + "px";
}

$("printBtn").onclick = () => {
  /* Rebuild from the stored result rather than trusting what is already in
     the sheet — a language change, or a reprint, would otherwise print
     whatever was there before. */
  if(S.result) buildReport(S.result.den, !!S.result.den && S.result.den <= 25);
  window.print();
};

/* ─────────── kiosk housekeeping ─────────── */

/* Unattended machines need to put themselves back. Any screen left alone
   returns to the welcome state, so the next visitor never walks up to a
   stranger's half-finished test or, worse, their result. */
const IDLE_MS = 75000;
let idleAt = Date.now();
function touch(){ idleAt = Date.now(); }
["pointerdown","keydown","touchstart"].forEach(e =>
  window.addEventListener(e, touch, {passive:true}));
setInterval(() => {
  const on = document.querySelector(".screen.on");
  if(!on || on.id === "attract") return;
  if(S.phase === "test" || S.phase === "position") touch();   // the camera is the activity
  if(Date.now() - idleAt > IDLE_MS) location.reload();
}, 2000);

/* Settings stay out of the visitor's way: three taps on the logo, or the
   A key, reveals them. Nothing here is part of taking a test. */
let taps = 0, tapAt = 0;
function toggleAdmin(){
  const p = $("admin");
  p.classList.toggle("open");
  if(p.classList.contains("open")) readDisplay();
}
$("brand").addEventListener("click", () => {
  const now = Date.now();
  taps = (now - tapAt < 900) ? taps + 1 : 1;
  tapAt = now;
  if(taps >= 3){ taps = 0; toggleAdmin(); }
});
window.addEventListener("keydown", e => {
  if(e.key === "a" || e.key === "A"){
    if(document.activeElement && document.activeElement.tagName === "INPUT") return;
    toggleAdmin();
  }
});
$("adminClose").onclick = toggleAdmin;

/* Light and dark. A kiosk may sit under hall lighting or beside a window,
   and the test panel itself stays white in both because contrast is part
   of the measurement — only the surrounding interface changes. */
function setTheme(mode){
  document.documentElement.dataset.theme = mode;
  try{ localStorage.setItem("clearsight.theme", mode); }catch(e){}
}
$("themeBtn").onclick = () =>
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
(function(){
  let saved = null;
  try{ saved = localStorage.getItem("clearsight.theme"); }catch(e){}
  setTheme(saved || "light");
})();
$("beginNow").onclick = () => { touch(); show("setup"); };

$("langRow").innerHTML = Object.entries(LANGS)
  .map(([k,v]) => `<button type="button" data-lang="${k}" lang="${k}">${v}</button>`).join("");
$("langRow").addEventListener("click", e => {
  const b = e.target.closest("[data-lang]");
  if(b) setLang(b.dataset.lang);
});

$("langSel").innerHTML = Object.entries(LANGS)
  .map(([k,v]) => `<option value="${k}" lang="${k}">${v}</option>`).join("");
$("langSel").addEventListener("change", e => setLang(e.target.value));
window.addEventListener("langchange", () => { $("langSel").value = lang(); });
initLang();

/* Anything script draws has to be redrawn when the language changes. */
window.addEventListener("langchange", () => {
  const on = document.querySelector(".screen.on");
  if(on && on.id === "howto") buildHowto();
  if(on && on.id === "result" && S.result) finish(S.result.den, S.result.reason);
  if(S.phase === "test") paintGesture("none", 0, promptFor());
});

/* ─────────── frame loop ─────────── */
let lastTs = -1;
function loop(){
  const now = performance.now();
  if(now === lastTs){ requestAnimationFrame(loop); return; }
  lastTs = now;
  try{
    if(S.phase === "ready")         stepReady(now);
    else if(S.phase === "position") stepPosition(now);
    else if(S.phase === "test")     stepTest(now);
  }catch(err){
    /* One bad frame must never stop the camera. Report it once and
       carry on, rather than leaving a live screen quietly frozen. */
    if(!S.loopErr){ S.loopErr = true; console.error("Clearsight frame:", err); }
  }
  requestAnimationFrame(loop);
}
