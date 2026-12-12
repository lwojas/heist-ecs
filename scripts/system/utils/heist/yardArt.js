import { palette, style } from "../../../data/heist/VisualStyle.js";
import { canvas, litBox, seeded, warpDown, perspectiveFace, shade, dimRect } from "./paint.js";

// A house's back garden: worn grass with a path from the back door to the gate, and a chainlink
// fence on three sides (the fourth is the house). The fence follows the same perspective rule as
// every upright thing in this game: it is seen from the south, so its top rail is the footprint
// and its mesh hangs below it as a tapered south face (the side runs are seen edge-on: a rail and posts).
//
// `yard` is { x, y, w, h } including the fence, whose posts and rails sit in the middle of the
// 20px nav cells it occupies (RING). `gate` is { x, w }: where the north fence is open.

const FENCE_HEIGHT = 14; // the mesh face hanging below the top rail
const RING = 20; // the nav grid cell the fence stands in
const POST_EVERY = 60;
const GRASS = "#273027";
const DIRT = "#38342c";
const METAL = "#5c6670";

function ground(ctx, yard, gate, rnd) {
  ctx.fillStyle = GRASS;
  ctx.fillRect(yard.x, yard.y, yard.w, yard.h);
  // worn path from the back door (south edge of the yard) up to the gate
  ctx.fillStyle = DIRT;
  ctx.fillRect(gate.x - 12, yard.y + RING / 2, 24, yard.h - RING / 2);
  for (let i = 0; i < (yard.w * yard.h) / 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "rgba(120,150,110,0.10)" : "rgba(0,0,0,0.16)";
    ctx.fillRect(yard.x + rnd() * yard.w, yard.y + rnd() * yard.h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // tufts and a few leaves
  for (let i = 0; i < 9; i++) {
    const tx = yard.x + RING + rnd() * (yard.w - RING * 2);
    const ty = yard.y + RING + rnd() * (yard.h - RING * 1.4);
    if (Math.abs(tx - gate.x) < 18) continue;
    ctx.strokeStyle = "rgba(90,125,85,0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = -1; b <= 1; b++) {
      ctx.moveTo(tx + b * 2, ty);
      ctx.lineTo(tx + b * 3, ty - 3 - rnd() * 2);
    }
    ctx.stroke();
  }
}

// The mesh of the north fence: flat diamonds, then warped as a south face
function meshFace(ctx, x, y, w) {
  const depth = FENCE_HEIGHT;
  const inset = (style.facade.inset * depth) / style.facade.height;
  const flat = canvas(Math.ceil(w), depth);
  const f = flat.getContext("2d");
  f.fillStyle = "rgba(14,18,22,0.34)"; // see-through: the ground shows, a little darker
  f.fillRect(0, 0, flat.width, depth);
  f.strokeStyle = "rgba(176,186,196,0.62)";
  f.lineWidth = 1;
  f.beginPath();
  for (let i = -depth; i < flat.width + depth; i += 5) {
    f.moveTo(i, 0);
    f.lineTo(i + depth, depth);
    f.moveTo(i + depth, 0);
    f.lineTo(i, depth);
  }
  f.stroke();
  warpDown(ctx, flat, x, y + 2, inset);
  // top rail (the footprint, lit on its north edge) and bottom rail
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y - 1, w, 3);
  ctx.fillStyle = "rgba(200,210,220,0.55)";
  ctx.fillRect(x, y - 1, w, 1);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + inset, y + depth + 1, w - inset * 2, 2);
}

function post(ctx, x, y, tall) {
  const depth = FENCE_HEIGHT + (tall ? 3 : 0);
  litBox(ctx, x - 2, y - 2, 4, 4, METAL);
  perspectiveFace(ctx, x - 2, y + 2, 4, depth, (f, fw, fd) => {
    const g = f.createLinearGradient(0, 0, 0, fd);
    g.addColorStop(0, shade(METAL, -0.05));
    g.addColorStop(1, shade(METAL, -0.45));
    f.fillStyle = g;
    f.fillRect(0, 0, fw, fd);
  });
}

export function drawYard(ctx, yard, gate, seed = 1) {
  const rnd = seeded(seed);
  ground(ctx, yard, gate, rnd);
  const left = yard.x + RING / 2;
  const right = yard.x + yard.w - RING / 2;
  const top = yard.y + RING / 2;
  const bottom = yard.y + yard.h;
  const gateL = gate.x - gate.w / 2;
  const gateR = gate.x + gate.w / 2;
  // the fence throws a soft shadow on the garden to its east and south (light from the top-left)
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.fillRect(left + 2, top + 3, 3, bottom - top - 3);
  ctx.fillRect(right - 6, top + 3, 3, bottom - top - 3);
  ctx.fillRect(left + 2, top + FENCE_HEIGHT + 3, gateL - left, 3);
  ctx.fillRect(gateR, top + FENCE_HEIGHT + 3, right - gateR, 3);
  // north fence, open at the gate
  for (const [a, b] of [[left, gateL], [gateR, right]]) if (b - a > 6) meshFace(ctx, a, top, b - a);
  // the side fences, seen edge-on: a rail down to the house wall
  for (const x of [left, right]) {
    ctx.fillStyle = palette.ink;
    ctx.fillRect(x - 1.5, top, 3, bottom - top);
    ctx.fillStyle = "rgba(200,210,220,0.5)";
    ctx.fillRect(x - 1.5, top, 1, bottom - top);
  }
  // posts at the corners, along the runs and each side of the gate
  const spots = [[left, top], [right, top], [gateL, top], [gateR, top]];
  for (let y = top + POST_EVERY; y < bottom - 20; y += POST_EVERY) spots.push([left, y], [right, y]);
  for (let x = left + POST_EVERY; x < right - 20; x += POST_EVERY) if (Math.abs(x - gate.x) > gate.w) spots.push([x, top]);
  for (const [x, y] of spots.sort((p, q) => p[1] - q[1])) post(ctx, x, y, x === gateL || x === gateR);
  dimRect(ctx, yard.x, yard.y, yard.w, yard.h);
}
