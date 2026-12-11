// Procedural pixel-art-ish textures drawn with canvas, so the prototype needs
// no external assets. Style tokens live in data/heist/VisualStyle.js; people
// are in characterArt.js, cars in vehicleArt.js, building faces in facadeArt.js.
import { palette } from "../../../data/heist/VisualStyle.js";
import { canvas, register } from "./paint.js";
import { registerCharacters } from "./characterArt.js";
import { registerVehicles } from "./vehicleArt.js";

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

function vignette(w, h) {
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  grad.addColorStop(0, "rgba(3,5,9,0)");
  grad.addColorStop(1, "rgba(3,5,9,0.72)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return c;
}

export function drawRoofTexture(w, h, seed = 1) {
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  paintRoof(ctx, 0, 0, w, h, seed);
  return c;
}

// Dark flat roof with a lit edge, panel seams and rooftop units
export function paintRoof(ctx, x, y, w, h, seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  ctx.fillStyle = palette.roofEdge;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = palette.roof;
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
  // parapet: lit on the north and west edges, shaded on the south and east
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 4, y + 4, w - 8, 1);
  ctx.fillRect(x + 4, y + 4, 1, h - 8);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(x + 4, y + h - 7, w - 8, 3);
  ctx.fillRect(x + w - 7, y + 4, 3, h - 8);
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  for (let i = 40; i < w - 20; i += 60 + Math.floor(rnd() * 30)) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + 6);
    ctx.lineTo(x + i, y + h - 6);
    ctx.stroke();
  }
  for (let i = 0; i < Math.max(2, Math.floor((w * h) / 26000)); i++) {
    const uw = 26 + rnd() * 24;
    const uh = 22 + rnd() * 18;
    const ux = x + 16 + rnd() * Math.max(1, w - uw - 32);
    const uy = y + 16 + rnd() * Math.max(1, h - uh - 32);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(ux + 3, uy + 4, uw, uh);
    ctx.fillStyle = "#1a1d23";
    ctx.fillRect(ux, uy, uw, uh);
    ctx.fillStyle = "#3b414b";
    ctx.fillRect(ux + 2, uy + 2, uw - 4, uh - 4);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(ux + 2, uy + 2, uw - 4, 1);
    ctx.beginPath();
    ctx.arc(ux + uw / 2, uy + uh / 2, Math.min(uw, uh) / 3, 0, Math.PI * 2);
    ctx.fillStyle = "#14171c";
    ctx.fill();
  }
  // grime
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.04 + rnd() * 0.06})`;
    ctx.fillRect(x + 6 + rnd() * (w - 12), y + 6 + rnd() * (h - 12), 8 + rnd() * 30, 4 + rnd() * 12);
  }
}

export function generateTextures(gameWidth = 1280, gameHeight = 720) {
  registerCharacters();
  registerVehicles();
  register("glow_red", glow(255, 50, 60));
  register("glow_blue", glow(60, 110, 255));
  register("glow_white", glow(255, 235, 190));
  register("vignette", vignette(gameWidth, gameHeight));

  let c = canvas(26, 34);
  let ctx = c.getContext("2d");
  ctx.fillStyle = palette.ink;
  ctx.fillRect(0, 0, 26, 34);
  ctx.fillStyle = "#2f3640";
  ctx.fillRect(2, 2, 22, 30);
  ctx.fillStyle = palette.amber;
  ctx.fillRect(6, 6, 14, 4);
  ctx.fillRect(6, 14, 14, 2);
  ctx.fillRect(6, 20, 14, 2);
  register("locker", c);

  c = canvas(14, 14);
  ctx = c.getContext("2d");
  ctx.fillStyle = "#e8edf2";
  ctx.fillRect(1, 1, 12, 12);
  ctx.fillStyle = "#f2a33a";
  ctx.fillRect(4, 4, 6, 6);
  register("pickup", c);

  c = canvas(12, 12);
  ctx = c.getContext("2d");
  ctx.fillStyle = "#15181d";
  ctx.fillRect(0, 2, 12, 8);
  ctx.fillStyle = "#e84a4a";
  ctx.fillRect(8, 4, 3, 4);
  register("cctv", c);

  register("roof", drawRoofTexture(64, 64));
}
