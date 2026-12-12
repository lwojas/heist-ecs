import { palette } from "../../../data/heist/VisualStyle.js";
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
// The ridge runs along the house. It is seen from the south, so the south slope is the one facing us and
// is drawn larger, and the ridge sits north of the middle; the north slope is foreshortened (shorter
// courses, lit from the top-left) and carries the chimney, which obeys the same rule as every upright
// thing: footprint on top, a tapered south face below.

const SLATE_TONES = ["#3d434c", "#4a3d3b", "#34404a", "#483f35"];
const RIDGE_AT = 0.4; // how far down the roof the ridge sits (north of the middle: the south slope faces us)

function courses(ctx, x0, y0, w, h, spacing, rnd, tone) {
  for (let cy = y0, n = 0; cy < y0 + h; cy += spacing, n++) {
    const hh = Math.min(spacing, y0 + h - cy);
    // shingles: each course has its own stagger and tone variation
    const width = 12 + (n % 2) * 2;
    for (let sx = x0 - (n % 2) * (width / 2); sx < x0 + w; sx += width) {
      const left = Math.max(sx, x0);
      const right = Math.min(sx + width, x0 + w);
      if (right <= left) continue;
      ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.06})` : `rgba(0,0,0,${rnd() * 0.12})`;
      ctx.fillRect(left, cy, right - left, hh);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(sx, cy, 1, hh);
    }
    ctx.fillStyle = "rgba(0,0,0,0.38)"; // the lower edge of each course
    ctx.fillRect(x0, cy + hh - 1, w, 1);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(x0, cy, w, 1);
  }
  void tone;
}

export function paintPitchedRoof(ctx, x, y, w, h, seed = 1) {
  const rnd = seeded(seed);
  const tone = SLATE_TONES[Math.floor(rnd() * SLATE_TONES.length)];
  const ridge = Math.round(y + h * RIDGE_AT);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y, w, h);
  // north slope: faces away and is foreshortened, but catches the light from the top-left
  ctx.fillStyle = shade(tone, 0.05);
  ctx.fillRect(x + 1, y + 1, w - 2, ridge - y - 1);
  courses(ctx, x + 1, y + 1, w - 2, ridge - y - 1, 5, rnd, tone);
  // south slope: faces the viewer, so it is bigger and its courses are further apart
  ctx.fillStyle = shade(tone, -0.16);
  ctx.fillRect(x + 1, ridge, w - 2, y + h - ridge - 1);
  courses(ctx, x + 1, ridge, w - 2, y + h - ridge - 1, 8, rnd, tone);
  // the south slope darkens towards the eave and lightens under the ridge
  const g = ctx.createLinearGradient(0, ridge, 0, y + h);
  g.addColorStop(0, "rgba(255,255,255,0.05)");
  g.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = g;
  ctx.fillRect(x + 1, ridge, w - 2, y + h - ridge - 1);
  // ridge cap: a lit edge on its north side, a shadow it throws south
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + 1, ridge - 1, w - 2, 3);
  ctx.fillStyle = shade(tone, 0.28);
  ctx.fillRect(x + 1, ridge - 1, w - 2, 1);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(x + 1, ridge + 2, w - 2, 3);
  // gutters along the eaves, barge boards on the gable ends
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(x + 1, y + h - 4, w - 2, 3);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x + 1, y + h - 4, w - 2, 1);
  ctx.fillStyle = shade(tone, 0.12);
  ctx.fillRect(x + 1, y + 1, 1, h - 2);
  ctx.fillRect(x + w - 2, y + 1, 1, h - 2);
  // chimney on the north slope, off-centre
  const cw = 18;
  const ch = 14;
  const cx = Math.round(x + w * (0.3 + rnd() * 0.4));
  const cy = Math.round(ridge - ch - 12);
  litBox(ctx, cx, cy, cw, ch, "#5a3f36");
  perspectiveFace(ctx, cx, cy + ch, cw, 12, (f, fw, fd) => {
    f.fillStyle = "#4a3329";
    f.fillRect(0, 0, fw, fd);
    f.fillStyle = "rgba(0,0,0,0.35)";
    for (let by = 3; by < fd; by += 4) f.fillRect(0, by, fw, 1);
    for (let bx = 4; bx < fw; bx += 6) f.fillRect(bx, 0, 1, fd);
  });
  inkedEllipse(ctx, cx + cw / 2, cy + ch / 2, 4, 3, "#15181d");
  dimRect(ctx, x, y, w, h);
}
