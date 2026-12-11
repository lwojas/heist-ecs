import { palette, style } from "../../../data/heist/VisualStyle.js";

// Small canvas helpers shared by the character, vehicle and building painters
// so every object gets the same outline, tones and shadow (see VisualStyle.js).

export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

// Registers a texture lit only by ambient light, so it is dimmed to match the
// world. Light sprites (glows, beams, vignette) use registerLight instead.
export function register(key, c) {
  game.cache.addImage(key, "", dim(c));
}

export function registerLight(key, c) {
  game.cache.addImage(key, "", c);
}

// Darken a canvas, keeping its transparency
export function dim(c, amount = style.ambientDim) {
  const ctx = c.getContext("2d");
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = `rgba(0,0,0,${amount})`;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.restore();
  return c;
}

export function dimRect(ctx, x, y, w, h) {
  ctx.fillStyle = `rgba(0,0,0,${style.ambientDim})`;
  ctx.fillRect(x, y, w, h);
}

export function dimTrapezoid(ctx, x, y, w, h, inset) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + inset, y + h);
  ctx.lineTo(x + w - inset, y + h);
  ctx.lineTo(x + w, y);
  ctx.closePath();
  ctx.fillStyle = `rgba(0,0,0,${style.ambientDim})`;
  ctx.fill();
}

// Deterministic 0..1 generator so painted detail is stable between loads
export function seeded(seed) {
  let s = Math.abs(Math.floor(seed)) * 9301 + 49297;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

function parse(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// amount -1..1: towards black or white
export function shade(hex, amount) {
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  const out = parse(hex).map((v) => Math.round(v + (target - v) * t));
  return `rgb(${out[0]},${out[1]},${out[2]})`;
}

export function alpha(hex, a) {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// Filled shape with the house ink outline. `path` builds the path on ctx.
export function inked(ctx, fill, path, width = style.outline) {
  ctx.beginPath();
  path(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
}

export function inkedEllipse(ctx, x, y, rx, ry, fill, rot = 0) {
  inked(ctx, fill, (c) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2));
}

// Rounded limb: ink outline underneath, colour on top
export function limb(ctx, x1, y1, x2, y2, width, fill) {
  ctx.lineCap = "round";
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = width + style.outline * 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Soft radial gradient, offset towards the lit side, for rounded volumes
export function volume(ctx, cx, cy, r, base, { lit = style.tone.lit, dark = style.tone.shade, ox = -0.3, oy = -0.3 } = {}) {
  const g = ctx.createRadialGradient(cx + r * ox, cy + r * oy, r * 0.1, cx, cy, r * 1.1);
  g.addColorStop(0, shade(base, lit));
  g.addColorStop(0.55, base);
  g.addColorStop(1, shade(base, dark));
  return g;
}

// Axis-aligned prop/box with outline, lit top-left edge and shaded bottom-right
export function litBox(ctx, x, y, w, h, fill) {
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = shade(fill, style.tone.lit);
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillStyle = shade(fill, style.tone.shade);
  ctx.fillRect(x + 1, y + h - 2, w - 2, 1);
  ctx.fillRect(x + w - 2, y + 1, 1, h - 2);
}

// Soft shadow thrown away from the light by something with a rectangular footprint
export function castShadow(ctx, x, y, w, h, reach = 8, a = style.shadow.alpha) {
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ctx.shadowColor = `rgba(0,0,0,${a})`;
  ctx.shadowBlur = reach;
  ctx.fillRect(x + reach * 0.4, y + reach * 0.6, w, h);
  ctx.restore();
}

// Copy a flat w x h elevation onto the ground as a trapezoid: full width at
// y (against the roof), narrowing by `inset` on each side at y + h.
export function warpDown(ctx, src, x, y, inset) {
  const w = src.width;
  const h = src.height;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  for (let r = 0; r < h; r++) {
    const cut = (inset * (r + 0.5)) / h;
    ctx.drawImage(src, 0, r, w, 1, x + cut, y + r, w - cut * 2, 1);
  }
  ctx.restore();
}

export function trapezoidEdge(ctx, x, y, w, h, inset) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + inset, y + h);
  ctx.lineTo(x + w - inset, y + h);
  ctx.lineTo(x + w, y);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = style.outline;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 1.2, y);
  ctx.lineTo(x + inset + 1.2, y + h - 3);
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

// A south face for any upright object: painted flat (w x depth) by
// paintFlat(ctx, w, depth), then tapered with the same lean as the walls
// (scaled by depth so the angle is constant). x, y is the top-left of the
// face, i.e. the south edge of the object's top surface.
export function perspectiveFace(ctx, x, y, w, depth, paintFlat) {
  const inset = (style.facade.inset * depth) / style.facade.height;
  const flat = canvas(Math.ceil(w), depth);
  paintFlat(flat.getContext("2d"), flat.width, depth);
  warpDown(ctx, flat, x, y, inset);
  trapezoidEdge(ctx, x, y, w, depth, inset);
}
