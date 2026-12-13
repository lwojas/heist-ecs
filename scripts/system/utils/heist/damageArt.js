import { palette, style } from "../../../data/heist/VisualStyle.js";
import { canvas, dim, seeded, shade, warpDown } from "./paint.js";

// What a blast leaves on a building, painted as overlays on the roof and the south face. Cosmetic only:
// the same painters serve every building, and how bad it looks follows `severity` (0..1, from how near
// the blast was) and which way it came from. Same rules as the rest of the art: ink outlines, three
// tones lit from the top-left. The face is painted flat and then tapered onto the wall's trapezoid
// (warpDown), exactly like the windows are, so the damage leans with the wall.

const TAU = Math.PI * 2;
const SOOT = "#07080b";
const CHAR = "#14110f";
const BEAM = "#4a3a2c";
const BEAM_LIT = "#6a5440";
const EMBER = "#e0701c";
const CHUNK = ["#3a3f47", "#4a4038", "#2f343b", "#555c66"];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function jag(ctx, x0, y0, x1, y1, rnd, segments = 5, spread = 4) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    ctx.lineTo(x0 + (x1 - x0) * t + (rnd() - 0.5) * spread * 2, y0 + (y1 - y0) * t + (rnd() - 0.5) * spread * 2);
  }
  ctx.lineTo(x1, y1);
}

// A crack: dark line with a lit edge beside it
function crack(ctx, x0, y0, x1, y1, rnd) {
  jag(ctx, x0, y0, x1, y1, rnd);
  ctx.strokeStyle = "rgba(5,7,10,0.85)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.save();
  ctx.translate(1, 1);
  jag(ctx, x0, y0, x1, y1, seeded(Math.floor(x0 * 13 + y0)), 5, 0.1);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function soot(ctx, x, y, r, a) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, `rgba(4,5,7,${a})`);
  g.addColorStop(0.6, `rgba(4,5,7,${a * 0.55})`);
  g.addColorStop(1, "rgba(4,5,7,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function chip(ctx, x, y, s, rnd) {
  const tone = CHUNK[Math.floor(rnd() * CHUNK.length)];
  const a = rnd() * TAU;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.4);
  ctx.lineTo(s * 0.3, -s * 0.8);
  ctx.lineTo(s, s * 0.1);
  ctx.lineTo(-s * 0.4, s * 0.7);
  ctx.closePath();
  ctx.fillStyle = tone;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.fillStyle = shade(tone, style.tone.lit * 1.6);
  ctx.fillRect(-s * 0.7, -s * 0.4, s, 1);
  ctx.restore();
}

// A hole punched through the roof: ragged and inked, dark inside with a splintered beam across it and a
// few embers, its north-west lip catching the light
function crater(ctx, cx, cy, r, rnd) {
  const n = 12;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (rnd() - 0.5) * 0.3;
    const rr = r * (0.7 + rnd() * 0.5);
    pts.push([cx + Math.cos(a) * rr * 1.15, cy + Math.sin(a) * rr * 0.9]);
  }
  const path = (scale = 1) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const px = cx + (x - cx) * scale;
      const py = cy + (y - cy) * scale;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
  };
  path(1.18); // the scorched rim
  ctx.fillStyle = CHAR;
  ctx.fill();
  ctx.lineWidth = style.outline * 1.4;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  path(1);
  const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  g.addColorStop(0, "#050607");
  g.addColorStop(1, "#16181e");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.save();
  path(0.96);
  ctx.clip();
  for (let i = 0; i < 2; i++) {
    const y = cy - r * 0.4 + i * r * 0.7 + (rnd() - 0.5) * r * 0.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.3, y + (rnd() - 0.5) * 5);
    ctx.lineTo(cx + r * 1.3, y + (rnd() - 0.5) * 5);
    ctx.stroke();
    ctx.strokeStyle = BEAM;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = BEAM_LIT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.3, y - 1);
    ctx.lineTo(cx + r * 1.3, y - 1);
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? EMBER : "#ffb23a";
    ctx.fillRect(cx + (rnd() - 0.5) * r * 1.5, cy + (rnd() - 0.2) * r * 0.9, 1.5, 1.5);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.18)"; // lit lip, north-west
  ctx.lineWidth = 1;
  ctx.beginPath();
  pts.slice(Math.floor(n * 0.5), n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

// Roof damage in a w x h rectangle. `from` is where the blast was, in the same local coordinates (it can be
// outside the rectangle). Returns where the holes are, so fire can burn in them.
export function paintRoofDamage(ctx, w, h, { severity, from, seed }) {
  const rnd = seeded(seed);
  const small = Math.min(w, h);
  const lean = (v, size) => clamp((v - size / 2) / (size / 2), -1, 1); // -1 west/north .. 1 east/south
  const dx = lean(from.x, w);
  const dy = lean(from.y, h);
  const holes = [];

  // soot and scorching, heavier on the side the blast came from
  const spots = 3 + Math.round(severity * 6);
  for (let i = 0; i < spots; i++) {
    const x = clamp(w * (0.5 + dx * 0.3 + (rnd() - 0.5) * 0.8), 6, w - 6);
    const y = clamp(h * (0.5 + dy * 0.3 + (rnd() - 0.5) * 0.8), 6, h - 6);
    soot(ctx, x, y, small * (0.1 + 0.18 * severity) * (0.6 + rnd()), 0.4 + 0.4 * severity);
  }

  const count = severity < 0.4 ? 0 : severity < 0.72 ? 1 : w * h > 70000 && severity > 0.88 ? 3 : 2;
  const margin = Math.min(22, small * 0.2);
  for (let i = 0; i < count; i++) {
    const r = (6 + (small * 0.26 - 6) * severity) * (0.75 + rnd() * 0.4) * (i ? 0.7 : 1);
    const x = clamp(w * (0.5 + dx * 0.22 + (rnd() - 0.5) * 0.5), margin + r, w - margin - r);
    const y = clamp(h * (0.5 + dy * 0.22 + (rnd() - 0.5) * 0.5), margin + r * 0.8, h - margin - r * 0.8);
    holes.push({ x, y, r });
  }
  // small scars everywhere else
  const scars = 2 + Math.round(severity * 4);
  for (let i = 0; i < scars; i++) {
    const r = 3 + rnd() * 3;
    crater(ctx, 10 + rnd() * (w - 20), 10 + rnd() * (h - 20), r, rnd);
  }
  for (const hole of holes) {
    for (let i = 0; i < 4 + severity * 5; i++) {
      const a = rnd() * TAU;
      const d = hole.r * (1.3 + rnd() * 1.2);
      crack(ctx, hole.x + Math.cos(a) * hole.r, hole.y + Math.sin(a) * hole.r * 0.8, hole.x + Math.cos(a) * d * 1.6, hole.y + Math.sin(a) * d, rnd);
    }
    crater(ctx, hole.x, hole.y, hole.r, rnd);
    const bits = 6 + Math.round(severity * 8);
    for (let i = 0; i < bits; i++) {
      const a = rnd() * TAU;
      const d = hole.r * (1.3 + rnd() * 1.6);
      chip(ctx, hole.x + Math.cos(a) * d * 1.1, hole.y + Math.sin(a) * d * 0.85, 1.5 + rnd() * 2.2, rnd);
    }
  }
  return holes;
}

// Damage to the south wall, flat: its top is where it meets the roof. `avoid` lists the door spans (x, w)
// so holes do not land in a doorway.
export function paintFaceDamage(ctx, w, h, { severity, seed, avoid = [] }) {
  const rnd = seeded(seed);
  const wall = clamp(Math.round((w / 70) * (0.5 + severity * 1.2)), 1, 7);
  const free = (x, span) => !avoid.some((a) => x + span > a.x - a.w / 2 - 4 && x < a.x + a.w / 2 + 4);

  // a smoke-stained wash from the top, deeper the closer the blast
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, `rgba(4,5,7,${0.25 + severity * 0.5})`);
  wash.addColorStop(0.6, `rgba(4,5,7,${0.08 + severity * 0.2})`);
  wash.addColorStop(1, "rgba(4,5,7,0)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // the roof's edge, bitten away
  const bites = severity > 0.5 ? 2 : 1;
  for (let i = 0; i < bites; i++) {
    const bw = 10 + rnd() * 16 * (0.5 + severity);
    const bx = 6 + rnd() * (w - bw - 12);
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx + bw * 0.25, 4 + rnd() * 6);
    ctx.lineTo(bx + bw * 0.55, 2 + rnd() * 4);
    ctx.lineTo(bx + bw * 0.8, 6 + rnd() * 7);
    ctx.lineTo(bx + bw, 0);
    ctx.closePath();
    ctx.fillStyle = "#08090c";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
  }

  for (let i = 0; i < wall; i++) {
    const hw = 9 + rnd() * 13 * (0.6 + severity);
    const hh = 7 + rnd() * 8;
    let x = 8 + rnd() * (w - hw - 16);
    for (let tries = 0; tries < 8 && !free(x, hw); tries++) x = 8 + rnd() * (w - hw - 16);
    if (!free(x, hw)) continue;
    const y = 6 + rnd() * Math.max(2, h * 0.28);
    // soot above the hole, climbing the wall
    const plume = ctx.createLinearGradient(0, y, 0, 0);
    plume.addColorStop(0, `rgba(4,5,7,${0.55 + severity * 0.3})`);
    plume.addColorStop(1, "rgba(4,5,7,0)");
    ctx.fillStyle = plume;
    ctx.fillRect(x - 4, 0, hw + 8, y + 2);
    for (let k = 0; k < 3; k++) crack(ctx, x + hw * rnd(), y + hh * (0.2 + rnd() * 0.6), x + (rnd() - 0.5) * hw * 3.4, y + hh + 3 + rnd() * 9, rnd);
    // the hole itself: ragged, dark, with a few splinters of glass
    ctx.beginPath();
    ctx.moveTo(x, y + hh * 0.2);
    ctx.lineTo(x + hw * 0.3, y - 1);
    ctx.lineTo(x + hw * 0.6, y + hh * 0.15);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x + hw + 1, y + hh * 0.7);
    ctx.lineTo(x + hw * 0.7, y + hh);
    ctx.lineTo(x + hw * 0.35, y + hh * 0.85);
    ctx.lineTo(x - 1, y + hh);
    ctx.closePath();
    ctx.fillStyle = "#050607";
    ctx.fill();
    ctx.lineWidth = style.outline * 1.2;
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
    ctx.fillStyle = "rgba(160,200,225,0.55)";
    for (let g = 0; g < 3; g++) ctx.fillRect(x + 1 + rnd() * (hw - 3), y + hh - 2, 1.5, 2);
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fillRect(x, y, hw * 0.6, 1);
    for (let k = 0; k < 4; k++) chip(ctx, x - 6 + rnd() * (hw + 12), y + hh + 3 + rnd() * (h - y - hh - 5), 1.4 + rnd() * 1.6, rnd);
  }
  // pitted plaster
  for (let i = 0; i < w / 14; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.06)";
    ctx.fillRect(rnd() * w, 4 + rnd() * (h - 8), 1 + rnd() * 3, 1 + rnd() * 2);
  }
  // scorching at the foot of the wall
  const foot = ctx.createLinearGradient(0, h - 12, 0, h);
  foot.addColorStop(0, "rgba(4,5,7,0)");
  foot.addColorStop(1, `rgba(4,5,7,${0.3 + severity * 0.35})`);
  ctx.fillStyle = foot;
  ctx.fillRect(0, h - 12, w, 12);
}

// A finished, ambient-dimmed overlay for a roof w x h. `mask` (optional) is the roof's own image: the
// damage is clipped to it, so a pitched roof's outline is respected.
export function roofDamageCanvas(w, h, opts, mask = null) {
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const holes = paintRoofDamage(ctx, w, h, opts);
  if (mask) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = "source-over";
  }
  return { canvas: dim(c), holes };
}

// A finished overlay for a south face w x h, already tapered onto the wall's trapezoid
export function faceDamageCanvas(w, h, opts) {
  const flat = canvas(w, h);
  paintFaceDamage(flat.getContext("2d"), w, h, opts);
  const inset = (style.facade.inset * h) / style.facade.height;
  const out = canvas(w, h);
  const ctx = out.getContext("2d");
  warpDown(ctx, flat, 0, 0, inset);
  return dim(out);
}
