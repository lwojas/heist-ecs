import { palette, style } from "../../../data/heist/VisualStyle.js";
import { alpha, shade } from "./paint.js";

// The south face of a building, drawn beneath its roof so the camera seems to
// lean north: you see the wall front (sign, awning, windows, door) as well as
// the roof. Everything here is bitmap decoration; collision only covers the
// first style.facade.block px (see buildNav).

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

function lip(ctx, x, y, w, h) {
  // roof edge catching light on top, plinth and outline at the base
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y - 1, w, 1.4);
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x, y + h - 3, w, 0.8);
  ctx.fillRect(x - 1, y - 1, 1.4, h + 1);
  ctx.fillRect(x + w - 0.4, y - 1, 1.4, h + 1);
}

function groundShadow(ctx, x, y, w) {
  const g = ctx.createLinearGradient(0, y, 0, y + 14);
  g.addColorStop(0, "rgba(0,0,0,0.5)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - 2, y, w + 8, 14);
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

function sign(ctx, cx, y, text, color, h = 11) {
  ctx.font = "bold 9px Menlo, 'IBM Plex Mono', monospace";
  const w = Math.ceil(ctx.measureText(text).width) + 14;
  const x = Math.round(cx - w / 2);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#0e1217";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x, y, w, 1);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = color;
  ctx.shadowBlur = 7;
  ctx.fillStyle = color;
  ctx.fillText(text, cx, y + h / 2 + 0.5);
  ctx.shadowBlur = 0;
  ctx.fillText(text, cx, y + h / 2 + 0.5);
  ctx.restore();
  return { x, w };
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

// def: { style, material, sign, signColor, awning, light, number }
// doors: absolute x centres and widths of south doors, left clear of windows
export function drawFacade(ctx, rect, def, doors, rnd) {
  const { x, y, w } = rect;
  const h = style.facade.height;
  wallFill(ctx, x, y, w, h, def.material ?? "slate", rnd);
  groundShadow(ctx, x, y + h, w);
  const gaps = doors.map((d) => [d.x - d.w / 2 - 7, d.x + d.w / 2 + 7]);
  const spans = [];
  let cursor = x + 12;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a - cursor > 14) spans.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (x + w - 12 - cursor > 14) spans.push([cursor, x + w - 12]);

  if (def.style === "shop") {
    sign(ctx, x + w / 2, y + 3, def.sign, def.signColor ?? WARM);
    if (def.awning) for (const [a, b] of spans) awning(ctx, a, b, y + 15, def.awning);
    for (const [a, b] of spans) {
      const panes = Math.max(1, Math.round((b - a) / 44));
      const pw = (b - a - (panes - 1) * 3) / panes;
      for (let i = 0; i < panes; i++) glassPane(ctx, a + i * (pw + 3), y + 22, pw, 7, def.light ?? COOL, def.goods, rnd);
    }
    for (const d of doors) door(ctx, d.x, y + 17, d.w, h - 20, def.light ?? COOL);
  } else if (def.style === "house") {
    for (const [a, b] of spans) {
      for (let wx = a + 8; wx + 14 < b; wx += 36) {
        const lit = rnd() > 0.35;
        ctx.fillStyle = palette.ink;
        ctx.fillRect(wx - 1, y + 8, 16, 13);
        ctx.fillStyle = lit ? alpha(WARM, 0.8) : "#0f1318";
        ctx.fillRect(wx, y + 9, 14, 11);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(wx + 6.5, y + 9, 1, 11);
        ctx.fillRect(wx, y + 14, 14, 1);
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fillRect(wx - 1, y + 21, 16, 1.4);
      }
    }
    for (const d of doors) {
      door(ctx, d.x, y + 10, d.w, h - 13, WARM, false);
      ctx.fillStyle = "#5a4636";
      ctx.fillRect(d.x - d.w / 2 + 1, y + 11, d.w - 2, h - 15);
      ctx.fillStyle = "#e4c27a";
      ctx.fillRect(d.x + d.w / 2 - 5, y + 20, 2, 2);
      ctx.font = "bold 7px Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(235,225,200,0.85)";
      ctx.fillText(def.number ?? "", d.x - d.w / 2 - 9, y + 17);
      ctx.textAlign = "start";
      ctx.fillStyle = WARM;
      ctx.fillRect(d.x + d.w / 2 + 3, y + 10, 2, 2);
    }
  } else {
    // anonymous building: rows of windows, a few lit
    for (const [a, b] of spans) {
      for (let wx = a + 4; wx + 12 < b; wx += 26) {
        const lit = rnd() > 0.62;
        ctx.fillStyle = palette.ink;
        ctx.fillRect(wx - 1, y + 9, 14, 13);
        ctx.fillStyle = lit ? alpha(rnd() > 0.3 ? WARM : COOL, 0.75) : "#0f1318";
        ctx.fillRect(wx, y + 10, 12, 11);
        ctx.fillStyle = "rgba(255,255,255,0.1)";
        ctx.fillRect(wx, y + 10, 12, 1);
        ctx.fillRect(wx - 1, y + 22, 14, 1.2);
      }
    }
    if (def.style === "precinct") {
      sign(ctx, x + w / 2, y + 3, "POLICE", "#8fb4ff");
      for (const d of doors) door(ctx, d.x, y + 17, d.w, h - 20, "#9bbcff");
    }
  }
  lip(ctx, x, y, w, h);
}

export { COOL, WARM };
