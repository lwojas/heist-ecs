
// Street furniture. A lamp post stands upright (the camera leans north, so its
// stem rises up the screen from the base) and follows the same faux perspective
// as the buildings: the top is larger than the foot, the lamp head shows its
// top and a short tapered south face, never its side. One asset serves every
// road: it is drawn once, facing right, and mirrored when the road is on the
// other side. Its light pool is placed on the ground towards the road, not
// under the drawn head.
//
// A lamp is two parts so it sorts correctly without per-frame work. The foot
// (plate and collar) is baked into the city under everything. The upright
// (stem, branch, head) is a static sprite in `lampLayer`, above cars and people.

import { palette, style } from "../../../data/heist/VisualStyle.js";
import { canvas, dim, perspectiveFace, register, shade } from "./paint.js";

const METAL = "#4a515b";
const BASE = { x: 24, y: 72 }; // where the post meets the ground, in asset pixels
const SIZE = { w: 64, h: 80 };
const STEM = 26;
const REACH = 24; // branch reach sideways
const POOL_REACH = 28; // ground distance from the post to the centre of its light
const FAR_FROM_ROAD = 140;
const FOOT = 6; // the stem below this height belongs to the foot, which people walk in front of
const LEAN = style.facade.inset / style.facade.height; // wall taper per px of height
const STEM_TOP = 5; // half-width of the stem at the top, which is nearer the camera
const STEM_FOOT = STEM_TOP - LEAN * STEM * 0.75; // three quarters of a wall's lean: a thin post can't taper fully without vanishing
const SLOPE = (STEM_TOP - STEM_FOOT) / STEM; // half-width gained per px of height
const HEAD = { w: 18, top: 7, face: 5 }; // lamp head: roof, then south face, in px

export const lampLayer = "fg4"; // above people (fg3), below roofs (fg5)
export const LAMP_KEY = "lamp_upright";

function paintFoot() {
  const c = canvas(SIZE.w, SIZE.h);
  const ctx = c.getContext("2d");
  const { x, y } = BASE;

  // base plate, foreshortened to an ellipse, with bolts
  ctx.beginPath();
  ctx.ellipse(x, y, 7, 3.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y - 0.4, 5.8, 3, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(METAL, -0.15);
  ctx.fill();
  ctx.fillStyle = palette.ink;
  for (const bx of [-4, 4]) ctx.fillRect(x + bx - 0.6, y - 0.8, 1.2, 1);

  // lower stem and collar
  ctx.beginPath();
  ctx.moveTo(x - STEM_FOOT, y - 1);
  ctx.lineTo(x - STEM_FOOT - SLOPE * FOOT, y - FOOT);
  ctx.lineTo(x + STEM_FOOT + SLOPE * FOOT, y - FOOT);
  ctx.lineTo(x + STEM_FOOT, y - 1);
  ctx.closePath();
  ctx.fillStyle = shade(METAL, -0.2);
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 3.4, y - 9, 6.8, 3);
  ctx.fillStyle = shade(METAL, 0.05);
  ctx.fillRect(x - 2.8, y - 8.4, 5.6, 1.6);
  return c;
}

function paintUpright() {
  const c = canvas(SIZE.w, SIZE.h);
  const ctx = c.getContext("2d");
  const { x, y } = BASE;
  const top = y - STEM;
  const from = y - FOOT;

  // stem: tapers towards the ground like a wall, with the same lean
  const widthAt = (py) => STEM_FOOT + ((STEM_TOP - STEM_FOOT) * (y - py)) / STEM;
  ctx.beginPath();
  ctx.moveTo(x - widthAt(from), from);
  ctx.lineTo(x - STEM_TOP, top);
  ctx.lineTo(x + STEM_TOP, top);
  ctx.lineTo(x + widthAt(from), from);
  ctx.closePath();
  const g = ctx.createLinearGradient(x - STEM_TOP, 0, x + STEM_TOP, 0);
  g.addColorStop(0, shade(METAL, -0.4));
  g.addColorStop(0.5, shade(METAL, 0.2));
  g.addColorStop(1, shade(METAL, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = style.outline;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();

  // cap where the branch leaves: the top of the post, seen from above
  ctx.beginPath();
  ctx.ellipse(x, top - 0.5, STEM_TOP + 1.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, top - 0.8, STEM_TOP - 0.2, 1.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(METAL, 0.15);
  ctx.fill();

  // branch: a shallow arch out to the head. Height is already the lean, so it
  // rises only a little; it does not hang like a side view.
  const end = { x: x + REACH, y: top - 1 };
  const arm = () => {
    ctx.beginPath();
    ctx.moveTo(x, top - 1);
    ctx.quadraticCurveTo(x + REACH * 0.5, top - 5, end.x, end.y);
  };
  ctx.lineCap = "round";
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 4.2;
  arm();
  ctx.stroke();
  ctx.strokeStyle = METAL;
  ctx.lineWidth = 2.4;
  arm();
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 0.8;
  ctx.save();
  ctx.translate(0, -0.8);
  arm();
  ctx.stroke();
  ctx.restore();

  // lamp head: its top, then a short tapered south face lit warm underneath.
  // Centred on the end of the branch, with the top at the branch's height.
  const hx = end.x - HEAD.w / 2;
  const hy = end.y - HEAD.top / 2;
  ctx.beginPath();
  ctx.roundRect(hx - 1, hy - 1, HEAD.w + 2, HEAD.top + 2, 3.4);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  const roof = ctx.createLinearGradient(0, hy, 0, hy + HEAD.top);
  roof.addColorStop(0, shade(METAL, 0.25));
  roof.addColorStop(1, shade(METAL, -0.1));
  ctx.beginPath();
  ctx.roundRect(hx, hy, HEAD.w, HEAD.top, 2.8);
  ctx.fillStyle = roof;
  ctx.fill();
  perspectiveFace(ctx, hx, hy + HEAD.top, HEAD.w, HEAD.face, (f, w, h) => {
    const body = f.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, shade(METAL, -0.3));
    body.addColorStop(0.55, shade(METAL, -0.45));
    body.addColorStop(1, "#d98a2c");
    f.fillStyle = body;
    f.fillRect(0, 0, w, h);
    f.fillStyle = "#fff1cc"; // the lens, glimpsed along the bottom edge
    f.fillRect(2, h - 1.5, w - 4, 1.5);
  });
  return c;
}

// The upright texture, for the lamp sprites (see spawnLamps)
export function registerLampTextures() {
  register(LAMP_KEY, paintUpright());
}

// Which way the branch points, and the unit vector from the post towards the road
function side(layout, l) {
  let best = null;
  for (const r of layout.roads) {
    const nx = Math.max(r.x, Math.min(l.x, r.x + r.w));
    const ny = Math.max(r.y, Math.min(l.y, r.y + r.h));
    const d = Math.hypot(nx - l.x, ny - l.y);
    if (!best || d < best.d) best = { d, dx: nx - l.x, dy: ny - l.y };
  }
  const u = !best || best.d < 1 || best.d > FAR_FROM_ROAD ? { x: 0, y: 1 } : { x: best.dx / best.d, y: best.dy / best.d };
  // roads running alongside (above or below) have no sideways direction: lean towards the middle of the map
  const dir = Math.abs(u.x) > 0.3 ? Math.sign(u.x) : l.x < layout.width / 2 ? 1 : -1;
  return { u, dir };
}

// Centre of the lamp's light on the ground
export function lampPool(layout, l) {
  const { u } = side(layout, l);
  return { x: l.x + u.x * POOL_REACH, y: l.y + u.y * POOL_REACH };
}

// Baked into the city: the glow at the head and the foot of the post. The
// upright part is a sprite (see spawnLamps).
let foot = null;

export function drawLamp(ctx, layout, l) {
  foot ??= dim(paintFoot());
  const { dir } = side(layout, l);
  // glow at the drawn head, where the light actually is
  const hx = l.x + dir * REACH;
  const hy = l.y - STEM + 4;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(hx, hy, 1, hx, hy, 24);
  g.addColorStop(0, "rgba(255,190,100,0.5)");
  g.addColorStop(1, "rgba(255,170,80,0)");
  ctx.fillStyle = g;
  ctx.fillRect(hx - 24, hy - 24, 48, 48);
  ctx.restore();
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.scale(dir, 1);
  ctx.drawImage(foot, -BASE.x, -BASE.y);
  ctx.restore();
}

// One static sprite per lamp, all sharing a texture. Nothing is sorted per
// frame: the whole upright part sits in one layer above the actors.
export function spawnLamps(layout, group) {
  for (const l of layout.lamps) {
    const { dir } = side(layout, l);
    const sprite = game.add.sprite(l.x, l.y, LAMP_KEY);
    sprite.anchor.setTo(BASE.x / SIZE.w, BASE.y / SIZE.h);
    sprite.scale.x = dir;
    group.add(sprite);
  }
}
