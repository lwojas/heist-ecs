import { palette, style, blastFx } from "../../../data/heist/VisualStyle.js";
import { canvas, register, registerLight, shade, seeded, litBox, perspectiveFace, dim } from "./paint.js";

// Art for the remote bomb and what it does: the planted bomb, the fireball's frames, the flames left
// behind, smoke, flying chips and the rubble that fills a doorway. Same rules as everything else:
// ink outline on every shape, three or four tones lit from the top-left, nothing bare. Fireball and flame
// are light sources, so they are registered without the ambient dim.

const TAU = Math.PI * 2;

// ---- the planted bomb -----------------------------------------------------------------------------

// Where its light sits, from the sprite's centre
export const BOMB_LED = { x: 7, y: -5 };

const CASING = "#434a40";
const BAND = "#d9a22f";

function bombFace(f, w, d) {
  const g = f.createLinearGradient(0, 0, 0, d);
  g.addColorStop(0, shade(CASING, -0.12));
  g.addColorStop(1, shade(CASING, -0.42));
  f.fillStyle = g;
  f.fillRect(0, 0, w, d);
  f.fillStyle = "rgba(255,255,255,0.14)";
  f.fillRect(0, 0, w, 1);
  f.fillStyle = BAND;
  f.fillRect(2, 2, 5, d - 4);
  f.fillStyle = palette.ink;
  for (let x = 11; x < w - 3; x += 4) f.fillRect(x, 2, 1, d - 4); // wiring
  f.fillRect(0, d - 2, w, 2);
}

// A satchel charge seen from above: a dark casing with an amber band, a keypad, an aerial and a light
export function drawBomb() {
  const c = canvas(32, 48);
  const ctx = c.getContext("2d");
  const x = 5;
  const y = 14;
  const w = 22;
  const h = 14;
  litBox(ctx, x, y, w, h, CASING);
  ctx.fillStyle = BAND;
  ctx.fillRect(x + 2, y + 2, 4, h - 4);
  ctx.fillStyle = shade(CASING, 0.3);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) ctx.fillRect(x + 9 + i * 3, y + 7 + j * 3, 2, 2);
  // the light: a dark housing with the lamp itself on the glow sprite
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + w - 8, y + 2, 6, 5);
  ctx.fillStyle = blastFx.bomb.led;
  ctx.fillRect(x + w - 7, y + 3, 4, 3);
  // aerial
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 4, y);
  ctx.lineTo(x + 1, y - 10);
  ctx.stroke();
  ctx.fillStyle = blastFx.bomb.led;
  ctx.fillRect(x, y - 12, 3, 3);
  perspectiveFace(ctx, x, y + h, w, 9, bombFace);
  return c;
}

// ---- fireball ---------------------------------------------------------------------------------------

// Lobes of a billowing cloud: offsets and radii as fractions of the cloud's radius
function lobes(rnd, count, wobble) {
  const out = [{ a: 0, d: 0, r: 0.72 }];
  for (let i = 0; i < count; i++) {
    out.push({ a: (i / count) * TAU + (rnd() - 0.5) * wobble, d: 0.42 + rnd() * 0.22, r: 0.36 + rnd() * 0.16 });
  }
  return out;
}

// The union of the lobes as one path, scaled and shifted toward the lit side
function cloudPath(ctx, cx, cy, R, ls, scale = 1, ox = 0, oy = 0) {
  ctx.beginPath();
  for (const l of ls) {
    const x = cx + Math.cos(l.a) * l.d * R * scale + ox * R;
    const y = cy + Math.sin(l.a) * l.d * R * scale + oy * R;
    ctx.moveTo(x + l.r * R * scale, y);
    ctx.arc(x, y, l.r * R * scale, 0, TAU);
  }
}

// One outlined cloud in several tones. `tones` run from the rim inwards; each is smaller and nearer the
// light than the last, which is the whole of the shading.
function cloud(ctx, cx, cy, R, ls, tones, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = "round";
  cloudPath(ctx, cx, cy, R, ls);
  ctx.lineWidth = style.outline * 2.4;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  tones.forEach(([colour, scale, shift]) => {
    cloudPath(ctx, cx, cy, R, ls, scale, -shift, -shift * 1.2);
    ctx.fillStyle = colour;
    ctx.fill();
  });
  ctx.restore();
}

// A star-shaped flash for the first frame
function flash(ctx, cx, cy, R) {
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU + 0.2;
    const r = i % 2 ? R * 0.34 : R * (i % 4 === 0 ? 1 : 0.72);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = style.outline * 2.4;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.fillStyle = blastFx.fire.hot;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - 3, cy - 4, R * 0.36, 0, TAU);
  ctx.fillStyle = blastFx.fire.core;
  ctx.fill();
}

// How big the fire and the smoke are in each frame, as a fraction of the frame's half size (the fire
// swells, hollows out and dies down while the smoke climbs and thins)
const TIMELINE = [
  { fire: 0.2, smoke: 0, smokeAlpha: 1, star: 1 },
  { fire: 0.5, smoke: 0, smokeAlpha: 1 },
  { fire: 0.76, smoke: 0.3, smokeAlpha: 1 },
  { fire: 0.9, smoke: 0.58, smokeAlpha: 1 },
  { fire: 0.8, smoke: 0.82, smokeAlpha: 1 },
  { fire: 0.56, smoke: 0.94, smokeAlpha: 0.95 },
  { fire: 0.34, smoke: 1, smokeAlpha: 0.85 },
  { fire: 0.14, smoke: 1, smokeAlpha: 0.65 },
  { fire: 0, smoke: 1, smokeAlpha: 0.4 },
];

export function fireballFrame(i) {
  const size = blastFx.frameSize;
  const c = canvas(size, size);
  const ctx = c.getContext("2d");
  const half = size / 2 - 6;
  const t = TIMELINE[i];
  const sm = blastFx.smoke;
  const fi = blastFx.fire;
  if (t.smoke > 0) {
    const ls = lobes(seeded(500), 8, 0.5);
    cloud(ctx, half + 6, half + 6, half * t.smoke, ls, [[sm.shade, 1, 0], [sm.base, 0.88, 0.05], [sm.lit, 0.62, 0.12]], t.smokeAlpha);
  }
  if (t.star) {
    flash(ctx, half + 6, half + 6, half * 0.62);
  } else if (t.fire > 0) {
    const ls = lobes(seeded(40 + i * 3), 7, 0.35);
    cloud(ctx, half + 6, half + 6, half * t.fire, ls, [[fi.rim, 1, 0], [fi.base, 0.82, 0.05], [fi.hot, 0.55, 0.1], [fi.core, 0.28, 0.14]]);
  }
  return c;
}

// ---- flames and smoke -----------------------------------------------------------------------------------

function teardrop(ctx, cx, baseY, w, h, sway) {
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, baseY);
  ctx.bezierCurveTo(cx - w / 2, baseY - h * 0.45, cx + sway * 0.4 - w * 0.12, baseY - h * 0.62, cx + sway, baseY - h);
  ctx.bezierCurveTo(cx + w * 0.18 + sway * 0.4, baseY - h * 0.6, cx + w / 2, baseY - h * 0.45, cx + w / 2, baseY);
  ctx.quadraticCurveTo(cx, baseY + w * 0.3, cx - w / 2, baseY);
  ctx.closePath();
}

// One frame of a small fire: three outlined tongues side by side, medium, tall, then small, each swaying
// and flickering out of step with the others
export function flameFrame(i) {
  const f = blastFx.flame;
  const c = canvas(56, 56);
  const ctx = c.getContext("2d");
  const base = 48;
  const k = i % 4;
  const tongues = [
    { x: 14, w: 15, h: [27, 30, 26, 29][k], sway: [-3, 2, -2, 3][k] }, // medium
    { x: 29, w: 17, h: [38, 35, 39, 36][k], sway: [2, -3, 3, -2][k] }, // tall
    { x: 43, w: 11, h: [17, 19, 16, 20][k], sway: [-2, 3, -3, 2][k] }, // small
  ];
  ctx.lineJoin = "round";
  const tones = [[f.outer, 1, 0], [f.mid, 0.74, 1.5], [f.inner, 0.42, 2]];
  // the tall one last, so it overlaps its neighbours
  for (const t of [tongues[0], tongues[2], tongues[1]]) {
    teardrop(ctx, t.x, base, t.w, t.h, t.sway);
    ctx.lineWidth = style.outline * 2.2;
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
    tones.forEach(([colour, scale, up]) => {
      teardrop(ctx, t.x - 0.5, base - up, t.w * scale, t.h * scale, t.sway * scale);
      ctx.fillStyle = colour;
      ctx.fill();
    });
  }
  return c;
}

export function smokePuff() {
  const c = canvas(28, 28);
  const ctx = c.getContext("2d");
  const sm = blastFx.smoke;
  cloud(ctx, 14, 14, 11, lobes(seeded(77), 4, 0.6), [[sm.shade, 1, 0], [sm.base, 0.85, 0.05], [sm.lit, 0.55, 0.1]], 0.9);
  return c;
}

// A chip of masonry or roofing thrown by the blast
export function debrisChip() {
  const c = canvas(8, 8);
  const ctx = c.getContext("2d");
  ctx.beginPath();
  ctx.moveTo(1, 3);
  ctx.lineTo(4, 0.8);
  ctx.lineTo(7, 3.4);
  ctx.lineTo(5.6, 7);
  ctx.lineTo(2, 6.4);
  ctx.closePath();
  ctx.fillStyle = "#3c424b";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(2, 2, 3, 1);
  return c;
}

export function ember() {
  const c = canvas(6, 6);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(3, 3, 0, 3, 3, 3);
  g.addColorStop(0, "#fff1b8");
  g.addColorStop(0.5, "#ffa23a");
  g.addColorStop(1, "rgba(232,116,42,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 6, 6);
  return c;
}

// ---- rubble ---------------------------------------------------------------------------------------------

const RUBBLE = ["#3a3f47", "#4a4038", "#2f343b", "#554a40", "#454b54"];

// A heap of broken masonry and a splintered beam, w x h. Chunks further north are drawn first, so the
// heap piles up toward the viewer.
export function rubblePile(w, h, seed) {
  const rnd = seeded(seed);
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.beginPath();
  ctx.ellipse(w / 2 + 2, h * 0.62, w * 0.5, h * 0.36, 0, 0, TAU);
  ctx.fill();
  const chunks = [];
  const count = Math.round((w * h) / 34);
  for (let i = 0; i < count; i++) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd());
    const size = 3 + rnd() * 5 + (1 - d) * 3; // bigger toward the middle of the heap
    chunks.push({ x: w / 2 + Math.cos(a) * d * w * 0.44, y: h * 0.58 + Math.sin(a) * d * h * 0.34 - (1 - d) * 3, size, tone: RUBBLE[Math.floor(rnd() * RUBBLE.length)], rot: rnd() * TAU });
  }
  chunks.sort((p, q) => p.y - q.y);
  chunks.forEach((k, i) => {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.rot);
    const s = k.size;
    ctx.beginPath();
    ctx.moveTo(-s, -s * 0.5);
    ctx.lineTo(s * 0.2, -s * 0.9);
    ctx.lineTo(s, -s * 0.1);
    ctx.lineTo(s * 0.5, s * 0.8);
    ctx.lineTo(-s * 0.7, s * 0.6);
    ctx.closePath();
    ctx.fillStyle = k.tone;
    ctx.fill();
    ctx.lineWidth = style.outline;
    ctx.strokeStyle = palette.ink;
    ctx.stroke();
    ctx.fillStyle = shade(k.tone, style.tone.lit * 1.6);
    ctx.fillRect(-s * 0.8, -s * 0.5, s * 1.2, 1);
    ctx.fillStyle = shade(k.tone, style.tone.shade);
    ctx.fillRect(-s * 0.6, s * 0.5, s * 1.1, 1);
    ctx.restore();
    if (i === Math.floor(chunks.length * 0.55) || i === Math.floor(chunks.length * 0.8)) {
      // a splintered beam sticking out of the heap
      const bx = k.x - 4;
      const by = k.y - 2;
      const len = 9 + rnd() * 7;
      const ang = -0.5 - rnd() * 1.1 + (i % 2 ? 1.6 : 0);
      ctx.lineCap = "round";
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
      ctx.stroke();
      ctx.strokeStyle = "#6a5440";
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
  });
  // dust settling on top
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = "rgba(150,155,162,0.10)";
    ctx.beginPath();
    ctx.ellipse(w * (0.2 + rnd() * 0.6), h * (0.3 + rnd() * 0.4), w * 0.16, h * 0.12, 0, 0, TAU);
    ctx.fill();
  }
  return dim(c);
}

// ---- registration -------------------------------------------------------------------------------------

function glow(r, g, b) {
  const c = canvas(160, 160);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(80, 80, 2, 80, 80, 80);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.35)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 160);
  return c;
}

export function registerBlastArt() {
  register("bomb", drawBomb());
  for (let i = 0; i < blastFx.frames; i++) registerLight(`blast_${i}`, fireballFrame(i));
  for (let i = 0; i < blastFx.flame.frames; i++) registerLight(`flame_${i}`, flameFrame(i));
  registerLight("smoke_puff", smokePuff());
  registerLight("debris_chip", debrisChip());
  registerLight("ember", ember());
  registerLight("glow_fire", glow(255, 140, 50));
}
