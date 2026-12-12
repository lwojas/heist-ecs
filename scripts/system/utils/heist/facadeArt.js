import { palette, style } from "../../../data/heist/VisualStyle.js";
import { alpha, canvas, dimTrapezoid, shade, warpDown, trapezoidEdge } from "./paint.js";

// The south face of a building, drawn beneath its roof so the camera seems to
// lean north: you see the wall front (sign, awning, windows, door) as well as
// the roof. The face is a trapezoid, wide where it meets the roof (nearer the
// camera) and narrower at the ground. Details are painted flat as an
// elevation, then warped row by row onto the trapezoid, so windows and signs
// taper with the wall. Everything here is bitmap decoration; collision only
// covers the first style.facade.block px (see buildNav).

const MATERIALS = {
  slate: "#2c333d",
  brick: "#40302f",
  concrete: "#383c42",
  dark: "#2a2527",
};
const WARM = "#ffcf86";
const COOL = "#b8e2ff";

function wallFill(ctx, x, y, w, h, material, rnd) {
  const base = MATERIALS[material] ?? MATERIALS.slate;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, shade(base, -0.42));
  g.addColorStop(0.18, shade(base, -0.05));
  g.addColorStop(0.7, base);
  g.addColorStop(1, shade(base, -0.34));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (material === "brick" || material === "dark") {
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    for (let r = 4; r < h - 3; r += 4) ctx.fillRect(x, y + r, w, 1);
    for (let r = 0, row = 0; r < h - 3; r += 4, row++) {
      for (let bx = row % 2 ? 6 : 0; bx < w; bx += 12) ctx.fillRect(x + bx, y + r, 1, 4);
    }
  }
  for (let i = 0; i < w / 5; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.12)";
    ctx.fillRect(x + rnd() * w, y + 4 + rnd() * (h - 8), 2 + rnd() * 5, 1 + rnd() * 2);
  }
}

// Plinth along the bottom of the flat elevation
function plinth(ctx, w, h) {
  ctx.fillStyle = palette.ink;
  ctx.fillRect(0, h - 3, w, 3);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(0, h - 3, w, 0.8);
}

function glassPane(ctx, x, y, w, h, light, goods, rnd) {
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, alpha(light, 0.22));
  g.addColorStop(1, alpha(light, 0.78));
  ctx.fillStyle = "#10151b";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (goods) {
    for (let gx = x + 3; gx < x + w - 4; gx += 5) {
      ctx.fillStyle = goods[Math.floor(rnd() * goods.length)];
      ctx.fillRect(gx, y + h - 3 - rnd() * 3, 3, 3 + rnd() * 2);
    }
  }
  // diagonal reflection
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.25, y);
  ctx.lineTo(x + w * 0.45, y);
  ctx.lineTo(x + w * 0.2, y + h);
  ctx.lineTo(x + w * 0.05, y + h);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x, y + h - 1, w, 1);
}

const SIGN_H = 13;

// A sign board standing on the roof's south edge, like an extra facade perched
// above the wall. Painted flat, then warped with the same lean as the walls.
export function drawRoofSign(ctx, rect, def) {
  const { x, y, w, h } = rect;
  ctx.font = "bold 9px Menlo, 'IBM Plex Mono', monospace";
  const sw = Math.ceil(ctx.measureText(def.sign).width) + 18;
  const flat = canvas(sw, SIGN_H);
  const f = flat.getContext("2d");
  f.fillStyle = palette.ink;
  f.fillRect(0, 0, sw, SIGN_H);
  f.fillStyle = "#0e1217";
  f.fillRect(1, 1, sw - 2, SIGN_H - 2);
  f.fillStyle = "rgba(255,255,255,0.1)";
  f.fillRect(1, 1, sw - 2, 1);
  f.font = ctx.font;
  f.textAlign = "center";
  f.textBaseline = "middle";
  f.shadowColor = def.signColor;
  f.shadowBlur = 7;
  f.fillStyle = def.signColor;
  f.fillText(def.sign, sw / 2, SIGN_H / 2 + 0.5);
  f.shadowBlur = 0;
  f.fillText(def.sign, sw / 2, SIGN_H / 2 + 0.5);
  const inset = (style.facade.inset * SIGN_H) / style.facade.height;
  const sx = Math.round(x + w / 2 - sw / 2);
  const sy = y + h - SIGN_H;
  warpDown(ctx, flat, sx, sy, inset);
  trapezoidEdge(ctx, sx, sy, sw, SIGN_H, inset);
}

function awning(ctx, x0, x1, y, color) {
  const h = 6;
  const stripe = 8;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x0 - 1, y - 1, x1 - x0 + 2, h + 3);
  for (let x = x0, i = 0; x < x1; x += stripe, i++) {
    const w = Math.min(stripe, x1 - x);
    ctx.fillStyle = i % 2 ? shade(color, 0.5) : color;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w / 2, y + h + 2);
    ctx.lineTo(x + w, y + h);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x0, y, x1 - x0, 1);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(x0, y + h - 2, x1 - x0, 2);
  const g = ctx.createLinearGradient(0, y + h + 2, 0, y + h + 8);
  g.addColorStop(0, "rgba(0,0,0,0.4)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x0, y + h + 2, x1 - x0, 6);
}

function door(ctx, cx, y, w, h, light, glassy = true) {
  const x = cx - w / 2;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 2, y - 1, w + 4, h + 1);
  ctx.fillStyle = "#79828d";
  ctx.fillRect(x - 1, y, w + 2, h);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, alpha(light, 0.35));
  g.addColorStop(1, alpha(light, 0.9));
  ctx.fillStyle = "#0f1318";
  ctx.fillRect(x + 1, y + 1, w - 2, h - 1);
  if (glassy) {
    ctx.fillStyle = g;
    ctx.fillRect(x + 1, y + 1, w - 2, h - 1);
    ctx.fillStyle = "#79828d";
    ctx.fillRect(cx - 0.5, y + 1, 1, h - 1);
  }
}

function paintElevation(ctx, w, h, def, doors, rnd) {
  const x = 0;
  const y = 0;
  wallFill(ctx, x, y, w, h, def.material ?? "slate", rnd);
  const gaps = doors.map((d) => [d.x - d.w / 2 - 7, d.x + d.w / 2 + 7]);
  const spans = [];
  let cursor = x + 12;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a - cursor > 14) spans.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (x + w - 12 - cursor > 14) spans.push([cursor, x + w - 12]);

  if (def.style === "shop") {
    if (def.awning) for (const [a, b] of spans) awning(ctx, a, b, y + 4, def.awning);
    for (const [a, b] of spans) {
      const panes = Math.max(1, Math.round((b - a) / 44));
      const pw = (b - a - (panes - 1) * 3) / panes;
      for (let i = 0; i < panes; i++) glassPane(ctx, a + i * (pw + 3), y + 14, pw, h - 18, def.light ?? COOL, def.goods, rnd);
    }
    // doors run almost the full height of the wall
    for (const d of doors) door(ctx, d.x, y + 4, d.w, h - 7, def.light ?? COOL);
  } else if (def.style === "industrial") {
    // high slit windows along the wall, roller shutters where the doors are
    for (const [a, b] of spans) {
      for (let wx = a + 6; wx + 20 < b; wx += 40) {
        ctx.fillStyle = palette.ink;
        ctx.fillRect(wx - 1, y + 5, 22, 7);
        ctx.fillStyle = rnd() > 0.5 ? alpha(COOL, 0.45) : "#0f1318";
        ctx.fillRect(wx, y + 6, 20, 5);
      }
    }
    for (const d of doors) {
      ctx.fillStyle = palette.ink;
      ctx.fillRect(d.x - d.w / 2 - 1, y + 3, d.w + 2, h - 5);
      ctx.fillStyle = "#4a515b";
      ctx.fillRect(d.x - d.w / 2, y + 4, d.w, h - 7);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      for (let sy = y + 8; sy < y + h - 4; sy += 4) ctx.fillRect(d.x - d.w / 2, sy, d.w, 1);
      ctx.fillStyle = def.signColor ?? "#e2c26a";
      ctx.fillRect(d.x - d.w / 2, y + 4, d.w, 2);
    }
  } else if (def.style === "house") {
    for (const [a, b] of spans) {
      for (let wx = a + 8; wx + 14 < b; wx += 36) {
        const lit = rnd() > 0.35;
        ctx.fillStyle = palette.ink;
        ctx.fillRect(wx - 1, y + 4, 16, 14);
        ctx.fillStyle = lit ? alpha(WARM, 0.8) : "#0f1318";
        ctx.fillRect(wx, y + 5, 14, 12);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(wx + 6.5, y + 5, 1, 12);
        ctx.fillRect(wx, y + 10, 14, 1);
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fillRect(wx - 1, y + 18, 16, 1.4);
      }
    }
    for (const d of doors) {
      door(ctx, d.x, y + 4, d.w, h - 7, WARM, false);
      ctx.fillStyle = "#5a4636";
      ctx.fillRect(d.x - d.w / 2 + 1, y + 5, d.w - 2, h - 9);
      ctx.fillStyle = "#e4c27a";
      ctx.fillRect(d.x + d.w / 2 - 5, y + 16, 2, 2);
      ctx.font = "bold 7px Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(235,225,200,0.85)";
      ctx.fillText(def.number ?? "", d.x - d.w / 2 - 9, y + 14);
      ctx.textAlign = "start";
      ctx.fillStyle = WARM;
      ctx.fillRect(d.x + d.w / 2 + 3, y + 7, 2, 2);
    }
  } else {
    // anonymous building: rows of windows, a few lit
    for (const [a, b] of spans) {
      for (let wx = a + 4; wx + 12 < b; wx += 26) {
        const lit = rnd() > 0.62;
        ctx.fillStyle = palette.ink;
        ctx.fillRect(wx - 1, y + 4, 14, 13);
        ctx.fillStyle = lit ? alpha(rnd() > 0.3 ? WARM : COOL, 0.75) : "#0f1318";
        ctx.fillRect(wx, y + 5, 12, 11);
        ctx.fillStyle = "rgba(255,255,255,0.1)";
        ctx.fillRect(wx, y + 5, 12, 1);
        ctx.fillRect(wx - 1, y + 17, 14, 1.2);
      }
    }
    // stains and drainpipes break up the plain wall below the windows
    for (let i = 0; i < w / 60; i++) {
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.fillRect(x + rnd() * w, y + 18, 2 + rnd() * 3, h - 22);
    }
    if (def.style === "precinct") {
      for (const d of doors) door(ctx, d.x, y + 4, d.w, h - 7, "#9bbcff");
    }
  }
  plinth(ctx, w, h);
}

// def: { style, material, sign, signColor, awning, light, number }
// doors: absolute x centres and widths of south doors, left clear of windows
export function drawFacade(ctx, rect, def, doors, rnd) {
  const { x, y, w } = rect;
  const h = rect.h ?? style.facade.height;
  const inset = (style.facade.inset * h) / style.facade.height;
  const flat = canvas(w, h);
  paintElevation(
    flat.getContext("2d"),
    w,
    h,
    def,
    doors.map((d) => ({ x: d.x - x, w: d.w })),
    rnd,
  );
  warpDown(ctx, flat, x, y, inset);
  dimTrapezoid(ctx, x, y, w, h, inset);
  trapezoidEdge(ctx, x, y, w, h, inset);
}

// The north wall seen from inside: same size and taper as an outer south wall,
// so perspective is one rule. Strip lights and posters are painted flat then
// warped. The side walls start where the back wall's slanted edge does and
// run down the room at that inset, so the two meet in one continuous line.
// `openings` are the x ranges of doors in the north wall ({ x, w } in world space): the wall face is cut away
// there, so the doorway is open like a south door and the floor shows through.
export function drawBackWall(ctx, rect, light, rnd, openings = []) {
  const { x, y, w, h: roomH } = rect;
  const { height: h, inset } = style.facade;
  const flat = canvas(w, h);
  const f = flat.getContext("2d");
  const base = "#4a525c";
  const g = f.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(base, -0.45));
  g.addColorStop(0.35, shade(base, -0.1));
  g.addColorStop(1, shade(base, -0.3));
  f.fillStyle = g;
  f.fillRect(0, 0, w, h);
  // skirting along the floor line
  f.fillStyle = "rgba(0,0,0,0.45)";
  f.fillRect(0, h - 4, w, 4);
  f.fillStyle = "rgba(255,255,255,0.1)";
  f.fillRect(0, h - 4, w, 1);
  // posters / notices
  for (let px = 30 + rnd() * 40; px < w - 40; px += 70 + rnd() * 60) {
    f.fillStyle = palette.ink;
    f.fillRect(px - 1, 10, 18, 14);
    f.fillStyle = shade(["#c94a3a", "#d9b24a", "#4a8cc9", "#d9d4c4"][Math.floor(rnd() * 4)], -0.2);
    f.fillRect(px, 11, 16, 12);
    f.fillStyle = "rgba(255,255,255,0.35)";
    f.fillRect(px + 2, 13, 12, 1);
    f.fillRect(px + 2, 16, 8, 1);
  }
  // strip lights
  const count = Math.max(1, Math.floor(w / 190));
  for (let i = 0; i < count; i++) {
    const cx = (w / count) * (i + 0.5);
    f.fillStyle = palette.ink;
    f.fillRect(cx - 24, 3, 48, 6);
    f.fillStyle = "#e9f6ff";
    f.fillRect(cx - 22, 4, 44, 3);
  }
  // side wall faces: taper with the back wall, then straight down the room
  const sideFill = shade(base, -0.55);
  const sides = [
    { edge: x, lean: 1 },
    { edge: x + w, lean: -1 },
  ];
  for (const { edge, lean } of sides) {
    ctx.beginPath();
    ctx.moveTo(edge, y);
    ctx.lineTo(edge + lean * inset, y + h);
    ctx.lineTo(edge + lean * inset, y + roomH);
    ctx.lineTo(edge, y + roomH);
    ctx.closePath();
    ctx.fillStyle = sideFill;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(edge + lean * inset, y + h);
    ctx.lineTo(edge + lean * inset, y + roomH);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = style.outline;
    ctx.stroke();
  }
  for (const o of openings) f.clearRect(o.x - x, 0, o.w, h);
  warpDown(ctx, flat, x, y, inset);
  if (!openings.length) {
    trapezoidEdge(ctx, x, y, w, h, inset);
    return;
  }
  // the same outline, left open at each doorway, with a jamb either side of it
  const gaps = [...openings].sort((a, b) => a.x - b.x);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = style.outline;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + inset, y + h);
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w - inset, y + h);
  let from = x + inset;
  for (const g of gaps) {
    if (g.x - 1 > from) {
      ctx.moveTo(from, y + h);
      ctx.lineTo(g.x, y + h);
    }
    from = g.x + g.w;
  }
  if (x + w - inset > from) {
    ctx.moveTo(from, y + h);
    ctx.lineTo(x + w - inset, y + h);
  }
  ctx.stroke();
  for (const g of gaps) {
    ctx.beginPath();
    ctx.moveTo(g.x, y);
    ctx.lineTo(g.x, y + h);
    ctx.moveTo(g.x + g.w, y);
    ctx.lineTo(g.x + g.w, y + h);
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.35)"; // the jambs' reveal
    ctx.fillRect(g.x - 3, y, 3, h);
    ctx.fillRect(g.x + g.w, y, 3, h);
  }
}

// The strip lights' pool on the floor. Called after the room is dimmed, so the
// light keeps full strength against the darker ambient.
export function drawBackWallLight(ctx, rect, light) {
  const { x, y, w } = rect;
  const h = style.facade.height;
  const count = Math.max(1, Math.floor(w / 190));
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i++) {
    const cx = x + (w / count) * (i + 0.5);
    const r = ctx.createRadialGradient(cx, y + h + 6, 2, cx, y + h + 6, 70);
    r.addColorStop(0, `rgba(${light},0.14)`);
    r.addColorStop(1, `rgba(${light},0)`);
    ctx.fillStyle = r;
    ctx.fillRect(cx - 70, y, 140, h + 80);
  }
  ctx.restore();
}

export { COOL, WARM };
