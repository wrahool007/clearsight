/* ══════════════════════════════════════════════
   THE RECEIPT, DRAWN AS DOTS

   A browser rasterises text with grey edges. A thermal head can only
   burn a dot or leave it, so those greys arrive as scattered specks.
   So the page draws the slip itself at exactly 576 dots across — the
   printable width of an 80 mm head — and forces every pixel to black
   or white before printing it at 1:1.

   The type is Silkscreen, a pixel font drawn on an 8 px grid. Every
   size below is a multiple of 8, which is the whole reason to use it:
   at those sizes each stroke is a whole number of dots and the glyph
   prints exactly as it was drawn, the same way the printer's own
   resident font does.
   ══════════════════════════════════════════════ */

export const DOTS = 576;
const PAD = 8;
const CUT = 170;                       // luminance at or below this burns
const F   = '"Silkscreen", monospace';

/* every size a multiple of 8 */
const S = {
  brand:16, date:16, hello:16, verdict:32, sub:16,
  chip:32, chipLab:16, ladHead:16, acuity:24, band:16,
  flag:16, noteH:16, noteP:16, factK:16, factV:16,
  credit:16, name:24, who:16, fine:16
};

export function drawReceipt(d){
  const cv = document.createElement("canvas");
  cv.width = DOTS; cv.height = 5000;
  const c = cv.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, DOTS, cv.height);
  c.fillStyle = "#000"; c.strokeStyle = "#000";
  c.textBaseline = "top";

  const L = PAD, R = DOTS - PAD, W = R - L;
  let y = PAD;

  const font = (size, bold) => { c.font = `${bold ? 700 : 400} ${size}px ${F}`; };
  const put = (s, x, size, bold, align) => {
    font(size, bold); c.textAlign = align || "left"; c.fillText(s, x, y);
  };
  const wrap = (s, x, size, bold, lead, width, align) => {
    font(size, bold); c.textAlign = align || "left";
    const out = [], words = String(s).split(/\s+/);
    let line = "";
    for(const w of words){
      const t = line ? line + " " + w : w;
      if(c.measureText(t).width <= (width || W)) line = t;
      else { if(line) out.push(line); line = w; }
    }
    if(line) out.push(line);
    for(const ln of out){ c.fillText(ln, x, y); y += lead; }
  };
  const rule = (h, before, after, grey) => {
    y += before || 0;
    c.fillStyle = grey ? "#808080" : "#000";
    c.fillRect(L, y, W, h);
    c.fillStyle = "#000";
    y += h + (after || 0);
  };
  const box = (x, top, w, h, lw) => {
    c.fillStyle = "#000";
    c.fillRect(x, top, w, lw); c.fillRect(x, top + h - lw, w, lw);
    c.fillRect(x, top, lw, h); c.fillRect(x + w - lw, top, lw, h);
  };

  /* ── head ── */
  (function brand(){
    const cy = y + 10, r = 9;
    c.lineWidth = 2;
    c.beginPath(); c.ellipse(L + r, cy, r, r * 0.62, 0, 0, Math.PI*2); c.stroke();
    c.beginPath(); c.arc(L + r, cy, 4, 0.6, 5.8); c.stroke();
    put("CLEARSIGHT", L + 26, S.brand, true);
    put(d.when, R, S.date, false, "right");
    y += 26;
  })();
  rule(3, 0, 16);

  /* ── headline ── */
  wrap(d.hello, L, S.hello, false, 22);
  y += 6;
  wrap(d.verdict.toUpperCase(), L, S.verdict, true, 40);
  y += 6;
  wrap(d.sub, L, S.sub, false, 22);
  y += 14;

  /* ── result ── */
  (function chip(){
    const pad = 14, h = 48;
    font(S.chip, true);      const wa = c.measureText(d.acuity).width;
    font(S.chipLab, true);   const wb = c.measureText(d.yours.toUpperCase()).width;
    box(L, y, wa + wb + pad*3, h, 3);
    c.textAlign = "left";
    font(S.chip, true);    c.fillText(d.acuity, L + pad, y + 9);
    font(S.chipLab, true); c.fillText(d.yours.toUpperCase(), L + pad + wa + pad, y + 17);
    y += h + 20;
  })();

  /* ── ladder ── */
  put(d.ladHead.toUpperCase(), L, S.ladHead, true); y += 26;
  (function ladder(){
    const ROW = 32;
    const labW = 126, brX = L + 132, numX = L + 150, spX = L + 300, flagX = L + 322;
    const top = y;
    d.lines.forEach((n, i) => {
      const ry = top + i*ROW + ROW/2, here = n === d.den;
      c.fillStyle = "#808080";
      const a = (i === 0 ? ry : ry - ROW/2);
      const b = (i === d.lines.length-1 ? ry : ry + ROW/2);
      c.fillRect(spX - 1, a, 3, b - a);
      c.fillStyle = "#000";
      font(S.acuity, true); c.textAlign = "left";
      c.fillText("20/" + n, numX, ry - S.acuity/2 - 2);
      c.beginPath(); c.arc(spX, ry, here ? 5 : 4, 0, Math.PI*2); c.fill();
      if(here){
        c.lineWidth = 3;
        c.beginPath(); c.arc(spX, ry, 12, 0, Math.PI*2); c.stroke();
      }
    });
    for(const b of d.bands){
      const i = d.lines.indexOf(b.from), j = d.lines.indexOf(b.to);
      const t0 = top + i*ROW + 3, h = (j - i + 1)*ROW - 6;
      c.fillStyle = "#000";
      c.fillRect(brX, t0, 3, h);
      c.fillRect(brX, t0, 9, 3); c.fillRect(brX, t0 + h - 3, 9, 3);
      const parts = b.label.split("\n");
      c.textAlign = "right"; font(S.band, true);
      const first = t0 + h/2 - (parts.length*S.band + (parts.length-1)*4)/2;
      parts.forEach((p, k) => c.fillText(p, L + labW, first + k*(S.band + 4)));
    }
    const i = d.lines.indexOf(d.den);
    if(i > -1){
      const fy = top + i*ROW + ROW/2;
      font(S.flag, true); c.textAlign = "left";
      const tw = c.measureText(d.youHere.toUpperCase()).width + 20;
      const bh = 30;
      c.beginPath();
      c.moveTo(flagX, fy); c.lineTo(flagX + 10, fy - 8);
      c.lineTo(flagX + 10, fy + 8); c.closePath(); c.fill();
      box(flagX + 10, fy - bh/2, Math.min(tw, R - flagX - 12), bh, 3);
      c.fillText(d.youHere.toUpperCase(), flagX + 20, fy - S.flag/2 - 1);
    }
    y = top + d.lines.length*ROW + 20;
  })();

  /* ── notes ── */
  for(const [head, body, strong] of [[d.meansH, d.means, true], [d.nextH, d.next, false]]){
    const start = y, pad = 14;
    y += pad;
    put(head.toUpperCase(), L + pad, S.noteH, true); y += 26;
    wrap(body, L + pad, S.noteP, false, 22, W - pad*2);
    y += pad - 4;
    box(L, start, W, y - start, strong ? 3 : 2);
    y += 14;
  }

  /* ── facts ── */
  y += 8;
  (function facts(){
    const xs = [L, L + Math.round(W*0.36), L + Math.round(W*0.72)];
    c.textAlign = "left";
    d.facts.forEach((f, i) => {
      font(S.factK, true);  c.fillText(f[0].toUpperCase(), xs[i], y);
      font(S.factV, false); c.fillText(f[1], xs[i], y + 24);
    });
    y += 54;
  })();

  /* ── code and credit ── */
  rule(3, 10, 18);
  if(d.qr){
    const side = 328;                       // 41 modules x 8 dots
    c.imageSmoothingEnabled = false;
    c.drawImage(d.qr, Math.round(L + (W - side)/2), y, side, side);
    y += side + 18;
  }
  const mid = L + W/2;
  put(d.by.toUpperCase(), mid, S.credit, true, "center"); y += 24;
  put(d.name, mid, S.name, true, "center"); y += 34;
  wrap(d.who, mid, S.who, false, 22, W, "center");
  rule(3, 14, 14);
  wrap(d.fine, mid, S.fine, true, 22, W, "center");
  y += PAD;

  /* ── crop and binarise ── */
  const H = Math.ceil(y);
  const out = document.createElement("canvas");
  out.width = DOTS; out.height = H;
  const o = out.getContext("2d");
  o.fillStyle = "#fff"; o.fillRect(0, 0, DOTS, H);
  o.drawImage(cv, 0, 0, DOTS, H, 0, 0, DOTS, H);
  const img = o.getImageData(0, 0, DOTS, H), p = img.data;
  for(let i = 0; i < p.length; i += 4){
    const v = (0.299*p[i] + 0.587*p[i+1] + 0.114*p[i+2]) <= CUT ? 0 : 255;
    p[i] = p[i+1] = p[i+2] = v; p[i+3] = 255;
  }
  o.putImageData(img, 0, 0);
  return out.toDataURL("image/png");
}

export function loadQR(src){
  return new Promise(res => {
    const i = new Image();
    i.onload = () => res(i); i.onerror = () => res(null);
    i.src = src;
  });
}

/* the pixel font must be present before anything is measured or drawn */
export async function readyFonts(){
  if(!document.fonts) return;
  try{
    await Promise.all([
      document.fonts.load('400 16px "Silkscreen"'),
      document.fonts.load('700 16px "Silkscreen"')
    ]);
    await document.fonts.ready;
  }catch(e){}
}
