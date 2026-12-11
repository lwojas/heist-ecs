import { palette } from "../../../data/heist/VisualStyle.js";
import { canvas, dim, shade } from "./paint.js";

// Street furniture. A lamp post stands upright (the camera leans north, so its
// stem rises up the screen from the base) with a branch at the top carrying the
// lamp head. One asset serves every road: it is drawn once, facing right, and
// mirrored when the road is on the other side. Its light pool is placed on the
// ground towards the road, not under the drawn head.

const METAL = "#4a515b";
const BASE = { x: 24, y: 72 }; // where the post meets the ground, in asset pixels
const STEM = 36;
const REACH = 24; // branch reach sideways
const POOL_REACH = 28; // ground distance from the post to the centre of its light
const FAR_FROM_ROAD = 140;

let asset = null;

function paintAsset() {
  const c = canvas(64, 80);
  const ctx = c.getContext("2d");
  const { x, y } = BASE;
  const top = y - STEM;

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

  // stem: a touch wider at the top, which is nearer the camera
  ctx.beginPath();
  ctx.moveTo(x - 1.9, y - 1);
  ctx.lineTo(x - 2.5, top);
  ctx.lineTo(x + 2.5, top);
  ctx.lineTo(x + 1.9, y - 1);
  ctx.closePath();
  const g = ctx.createLinearGradient(x - 2.5, 0, x + 2.5, 0);
  g.addColorStop(0, shade(METAL, -0.4));
  g.addColorStop(0.5, shade(METAL, 0.2));
  g.addColorStop(1, shade(METAL, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  // collar near the foot and a cap where the branch leaves
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 3.4, y - 9, 6.8, 3);
  ctx.fillStyle = shade(METAL, 0.05);
  ctx.fillRect(x - 2.8, y - 8.4, 5.6, 1.6);
  ctx.beginPath();
  ctx.ellipse(x, top - 0.5, 3.6, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, top - 0.8, 2.6, 1.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(METAL, 0.15);
  ctx.fill();

  // branch: a gooseneck arching up and out, with a brace back to the stem
  const end = { x: x + REACH, y: top + 2 };
  const arm = () => {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.quadraticCurveTo(x + REACH * 0.45, top - 10, end.x, end.y);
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
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, top + 9);
  ctx.lineTo(x + REACH * 0.5, top - 3.4);
  ctx.stroke();

  // lamp head hanging from the end of the branch, lens on its underside
  const hx = end.x;
  const hy = end.y + 2.4;
  ctx.beginPath();
  ctx.roundRect(hx - 8, hy - 3.6, 16, 7.2, 3.4);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  const body = ctx.createLinearGradient(0, hy - 3, 0, hy + 3);
  body.addColorStop(0, shade(METAL, 0.2));
  body.addColorStop(1, shade(METAL, -0.35));
  ctx.beginPath();
  ctx.roundRect(hx - 7, hy - 2.7, 14, 5.4, 2.8);
  ctx.fillStyle = body;
  ctx.fill();
  const lens = ctx.createLinearGradient(0, hy, 0, hy + 4);
  lens.addColorStop(0, "#d98a2c");
  lens.addColorStop(1, "#fff1cc");
  ctx.beginPath();
  ctx.ellipse(hx, hy + 2.2, 5.4, 1.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = lens;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  return c;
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

export function drawLamp(ctx, layout, l) {
  asset ??= dim(paintAsset());
  const { dir } = side(layout, l);
  // glow at the drawn head, where the light actually is
  const hx = l.x + dir * REACH;
  const hy = l.y - STEM + 6;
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
  ctx.drawImage(asset, -BASE.x, -BASE.y);
  ctx.restore();
}
