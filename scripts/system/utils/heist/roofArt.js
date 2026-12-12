import { palette, style } from "../../../data/heist/VisualStyle.js";
import { dimRect, inkedEllipse, litBox, perspectiveFace, seeded, shade } from "./paint.js";

// A flat roof: a parapet lit on its north and west edges, the shadow it throws
// inward, gravel and tar seams, and rooftop plant. The plant obeys the same
// perspective rule as everything else: its footprint is the top, and a short
// tapered south face hangs below it.

const PARAPET = "#39404a";
const PARAPET_WIDTH = 6;
const KEEP_CLEAR_SOUTH = 22; // room for the store sign standing on the south edge
const METAL = "#4b525c";

function acUnit(ctx, x, y, w, h) {
  litBox(ctx, x, y, w, h, METAL);
  const fans = w > 44 ? 2 : 1;
  const r = Math.min(h / 2 - 3, (w / fans) / 2 - 3);
  for (let i = 0; i < fans; i++) {
    const cx = x + (w / fans) * (i + 0.5);
    const cy = y + h / 2;
    inkedEllipse(ctx, cx, cy, r, r, "#15181d");
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (let a = 0; a < 4; a++) {
      const ang = a * (Math.PI / 4);
      ctx.moveTo(cx + Math.cos(ang) * r * 0.9, cy + Math.sin(ang) * r * 0.9);
      ctx.lineTo(cx - Math.cos(ang) * r * 0.9, cy - Math.sin(ang) * r * 0.9);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.stroke();
    inkedEllipse(ctx, cx, cy, 1.8, 1.8, "#5c6470");
  }
  perspectiveFace(ctx, x, y + h, w, 6, (f, fw, fd) => {
    const g = f.createLinearGradient(0, 0, 0, fd);
    g.addColorStop(0, shade(METAL, -0.1));
    g.addColorStop(1, shade(METAL, -0.45));
    f.fillStyle = g;
    f.fillRect(0, 0, fw, fd);
    f.fillStyle = "rgba(0,0,0,0.4)";
    for (let sx = 3; sx < fw - 2; sx += 3) f.fillRect(sx, 1, 1, fd - 2);
  });
}

function vent(ctx, x, y, size) {
  const r = size / 2;
  const cx = x + r;
  const cy = y + r;
  // a short stack: darker body behind and below, lit cap on top
  inkedEllipse(ctx, cx, cy + 3, r, r, shade(METAL, -0.4));
  inkedEllipse(ctx, cx, cy, r, r, shade(METAL, 0.05));
  inkedEllipse(ctx, cx, cy, r * 0.6, r * 0.6, "#15181d");
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fillRect(cx - r * 0.5, cy - r * 0.9, r, 1);
}

function skylight(ctx, x, y, w, h) {
  litBox(ctx, x, y, w, h, "#3a4650");
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "rgba(140,195,225,0.55)");
  g.addColorStop(1, "rgba(60,105,135,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + w / 2 - 0.5, y + 2, 1, h - 4);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(x + 4, y + h - 3);
  ctx.lineTo(x + 10, y + 3);
  ctx.lineTo(x + 14, y + 3);
  ctx.lineTo(x + 8, y + h - 3);
  ctx.fill();
  perspectiveFace(ctx, x, y + h, w, 4, (f, fw, fd) => {
    f.fillStyle = shade("#3a4650", -0.3);
    f.fillRect(0, 0, fw, fd);
  });
}

function tank(ctx, cx, cy, r) {
  // wooden water tank: body behind, lid on top with hoops and slats
  inkedEllipse(ctx, cx, cy + 7, r, r, "#3b2f24");
  inkedEllipse(ctx, cx, cy, r, r, "#5d4a36");
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 8;
    ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    ctx.lineTo(cx - Math.cos(ang) * r, cy - Math.sin(ang) * r);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.arc(cx - r * 0.25, cy - r * 0.3, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
}

export function paintRoof(ctx, x, y, w, h, seed = 1) {
  const rnd = seeded(seed);
  // parapet, lit top-left
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PARAPET;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
  ctx.fillRect(x + w - 3, y + 1, 2, h - 2);
  // roof surface
  const sx = x + PARAPET_WIDTH;
  const sy = y + PARAPET_WIDTH;
  const sw = w - PARAPET_WIDTH * 2;
  const sh = h - PARAPET_WIDTH * 2;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(sx - 1, sy - 1, sw + 2, sh + 2);
  ctx.fillStyle = palette.roof;
  ctx.fillRect(sx, sy, sw, sh);
  // the north and west parapets shade the surface beside them
  let g = ctx.createLinearGradient(0, sy, 0, sy + 9);
  g.addColorStop(0, "rgba(0,0,0,0.4)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(sx, sy, sw, 9);
  g = ctx.createLinearGradient(sx, 0, sx + 9, 0);
  g.addColorStop(0, "rgba(0,0,0,0.3)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(sx, sy, 9, sh);
  // tar seams in both directions and gravel
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  for (let i = 50 + rnd() * 30; i < sw - 20; i += 70 + rnd() * 40) ctx.fillRect(sx + i, sy + 2, 1.5, sh - 4);
  for (let i = 40 + rnd() * 30; i < sh - 20; i += 80 + rnd() * 50) ctx.fillRect(sx + 2, sy + i, sw - 4, 1.5);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let i = 50 + rnd() * 30; i < sw - 20; i += 70 + rnd() * 40) ctx.fillRect(sx + i + 1.5, sy + 2, 1, sh - 4);
  for (let i = 0; i < (sw * sh) / 70; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.12)";
    ctx.fillRect(sx + rnd() * sw, sy + rnd() * sh, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // staining
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.05})`;
    ctx.fillRect(sx + rnd() * sw, sy + rnd() * sh, 10 + rnd() * 34, 5 + rnd() * 14);
  }

  // rooftop plant, placed without overlaps
  const placed = [];
  const count = Math.max(2, Math.floor((sw * sh) / 11000));
  for (let n = 0; n < count; n++) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const roll = rnd();
      const kind = roll < 0.42 ? "ac" : roll < 0.66 ? "vent" : roll < 0.9 ? "skylight" : sw > 200 && sh > 120 ? "tank" : "vent";
      const uw = kind === "ac" ? 26 + rnd() * 26 : kind === "skylight" ? 28 + rnd() * 18 : kind === "tank" ? 30 : 11;
      const uh = kind === "ac" ? 20 + rnd() * 8 : kind === "skylight" ? 18 + rnd() * 8 : kind === "tank" ? 30 : 11;
      const reach = uh + (kind === "ac" ? 6 : kind === "skylight" ? 4 : kind === "tank" ? 8 : 3);
      if (sw < uw + 28 || sh < reach + KEEP_CLEAR_SOUTH + 20) continue;
      const ux = Math.floor(sx + 14 + rnd() * (sw - uw - 28));
      const uy = Math.floor(sy + 14 + rnd() * (sh - reach - KEEP_CLEAR_SOUTH - 14));
      const box = { x: ux - 8, y: uy - 8, w: uw + 16, h: reach + 16 };
      if (placed.some((p) => box.x < p.x + p.w && box.x + box.w > p.x && box.y < p.y + p.h && box.y + box.h > p.y)) continue;
      placed.push(box);
      if (kind === "ac") acUnit(ctx, ux, uy, uw, uh);
      else if (kind === "vent") vent(ctx, ux, uy, uw);
      else if (kind === "skylight") skylight(ctx, ux, uy, uw, uh);
      else tank(ctx, ux + uw / 2, uy + uh / 2, uw / 2);
      break;
    }
  }
  dimRect(ctx, x, y, w, h);
}

// ---- a pitched (gabled) roof -----------------------------------------------------------------------
// The ridge runs north-south and the house shows its gable end to the south, like the front of a cottage.
// The eaves sit on the building's footprint (so the wall below them is untouched) and the ridge, being
// higher, is lifted RISE towards the north by the same perspective rule as every upright thing here.
// Both ends of the roof are therefore chevrons (^): the south one is the thick bargeboard over the gable
// wall, the north one is the back gable's edge, and the slopes between them lean. The slopes face west
// (lit) and east (shaded). The texture is RISE taller than the footprint and is drawn RISE above it.

export const PITCH_RISE = 34;
const SLATE_TONES = ["#3d434c", "#4a3d3b", "#34404a", "#483f35"];
const BARGE = 11; // thickness of the bargeboard chevron
const TRIM = "#b4bbc3";
const SIDING = "#9ba1a9";

// courses are columns of tiles running parallel to the ridge; `dir` points up the slope to the ridge
function courses(ctx, x0, y0, w, h, rnd, eave, dir) {
  const count = Math.round(w / 7);
  for (let n = 0; n < count; n++) {
    const t = n / count; // 0 at the eave, 1 at the ridge
    const cx = eave + dir * t * w;
    const cw = 7 - t * 2.5; // foreshortened near the ridge
    const left = dir > 0 ? cx : cx - cw;
    const tile = 10 + (n % 2) * 5;
    for (let ty = y0 - (n % 2) * (tile / 2); ty < y0 + h; ty += tile) {
      ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.06})` : `rgba(0,0,0,${rnd() * 0.12})`;
      ctx.fillRect(left, ty, cw, tile);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(left, ty, cw, 1);
    }
    ctx.fillStyle = "rgba(0,0,0,0.36)";
    ctx.fillRect(dir > 0 ? left + cw - 1 : left, y0, 1, h);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(dir > 0 ? left : left + cw - 1, y0, 1, h);
  }
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
}

export function paintPitchedRoof(ctx, x, y, w, h, seed = 1) {
  const rnd = seeded(seed);
  const tone = SLATE_TONES[Math.floor(rnd() * SLATE_TONES.length)];
  const R = PITCH_RISE;
  const ridge = Math.round(x + w / 2);
  const N = y + R; // the north eave line: the footprint's north edge
  const S = y + R + h; // the south eave line: the footprint's south edge, where the wall starts
  const top = y; // the ridge's north end
  const low = S - R; // the ridge's south end
  const lean = (style.facade.inset * R) / style.facade.height;
  // the slopes end where the bargeboard begins: its upper edge climbs from the eave corners to the ridge end
  const west = [[x, N], [ridge, top], [ridge, low], [x, S - BARGE]];
  const east = [[ridge, top], [x + w, N], [x + w, S - BARGE], [ridge, low]];
  const slope = (pts, fill, ex, dir, g0, g1, gx0, gx1) => {
    ctx.save();
    polygon(ctx, pts);
    ctx.clip();
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h + R);
    courses(ctx, Math.min(ex, ridge), y, Math.abs(ridge - ex), h + R, rnd, ex, dir);
    const g = ctx.createLinearGradient(gx0, 0, gx1, 0);
    g.addColorStop(0, g0);
    g.addColorStop(1, g1);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h + R);
    ctx.restore();
    polygon(ctx, pts);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = style.outline;
    ctx.stroke();
  };
  slope(west, shade(tone, 0.12), x, 1, "rgba(0,0,0,0.2)", "rgba(255,255,255,0.07)", x, ridge);
  slope(east, shade(tone, -0.3), x + w, -1, "rgba(0,0,0,0.05)", "rgba(0,0,0,0.3)", ridge, x + w);
  // ridge cap, lit on its west side, throwing a shadow east
  ctx.fillStyle = palette.ink;
  ctx.fillRect(ridge - 2, top, 4, low - top);
  ctx.fillStyle = shade(tone, 0.3);
  ctx.fillRect(ridge - 2, top, 1, low - top);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(ridge + 2, top + 1, 4, low - top - 2);
  // gutters down both side eaves (they run the length of the footprint)
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(x + 1, N + 1, 3, h - BARGE - 2);
  ctx.fillRect(x + w - 4, N + 1, 3, h - BARGE - 2);
  // the back gable: a thinner bargeboard along the north edge, a chevron too
  ctx.lineJoin = "miter";
  for (const [lw, col] of [[5, palette.ink], [3, TRIM]]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x + 1, N + 1);
    ctx.lineTo(ridge, top + 1.5);
    ctx.lineTo(x + w - 1, N + 1);
    ctx.stroke();
  }
  // the gable wall: the triangle under the south chevron, board-and-batten siding, tapered like every south face
  const tri = [[x + lean, S], [ridge, low + BARGE], [x + w - lean, S]];
  ctx.save();
  polygon(ctx, tri);
  ctx.clip();
  const gw = ctx.createLinearGradient(0, low + BARGE, 0, S);
  gw.addColorStop(0, shade(SIDING, 0.05));
  gw.addColorStop(1, shade(SIDING, -0.35));
  ctx.fillStyle = gw;
  ctx.fillRect(x, low, w, R + 1);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  for (let bx = x + 4; bx < x + w; bx += 10) ctx.fillRect(bx, low, 1, R + 1);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (let bx = x + 5; bx < x + w; bx += 10) ctx.fillRect(bx, low, 1, R + 1);
  const sh = ctx.createLinearGradient(0, low, 0, low + 10);
  sh.addColorStop(0, "rgba(0,0,0,0.35)");
  sh.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sh;
  ctx.fillRect(x, low, w, 10);
  ctx.restore();
  polygon(ctx, tri);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = style.outline;
  ctx.stroke();
  // a small louvred vent in the gable
  const vx = ridge - 6;
  const vy = low + BARGE + 7;
  litBox(ctx, vx, vy, 12, 8, "#2a2f36");
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  for (let ly = vy + 2; ly < vy + 7; ly += 2) ctx.fillRect(vx + 1, ly, 10, 1);
  // the thick chevron over the gable: bargeboards from each eave up to the ridge end, outlined, lit from the left
  polygon(ctx, [[x, S - BARGE], [ridge, low], [x + w, S - BARGE], [x + w, S], [ridge, low + BARGE], [x, S]]);
  ctx.fillStyle = TRIM;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = style.outline;
  ctx.stroke();
  // the west board catches the light along its top edge; the east board's lower edge is in shadow
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 1, S - BARGE + 1);
  ctx.lineTo(ridge, low + 1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.moveTo(ridge, low + BARGE - 1);
  ctx.lineTo(x + w - 1, S - 1);
  ctx.stroke();
  // the join at the apex
  ctx.fillStyle = palette.ink;
  ctx.fillRect(ridge - 0.5, low, 1, BARGE);
  // chimney on the west slope near the ridge, towards the north
  const cw = 16;
  const ch = 14;
  const cx = Math.round(ridge - cw - 8);
  const cy = Math.round(N + h * (0.12 + rnd() * 0.2));
  litBox(ctx, cx, cy, cw, ch, "#5a3f36");
  perspectiveFace(ctx, cx, cy + ch, cw, 12, (f, fw, fd) => {
    f.fillStyle = "#4a3329";
    f.fillRect(0, 0, fw, fd);
    f.fillStyle = "rgba(0,0,0,0.35)";
    for (let by = 3; by < fd; by += 4) f.fillRect(0, by, fw, 1);
    for (let bx = 4; bx < fw; bx += 6) f.fillRect(bx, 0, 1, fd);
  });
  inkedEllipse(ctx, cx + cw / 2, cy + ch / 2, 4, 3, "#15181d");
  // lit by ambient light only, like the flat roof: darken what was painted, not the clear corners
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = `rgba(0,0,0,${style.ambientDim})`;
  ctx.fillRect(x, y, w, h + R);
  ctx.restore();
}
