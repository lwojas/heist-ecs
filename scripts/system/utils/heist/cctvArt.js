import { palette, style } from "../../../data/heist/VisualStyle.js";
import { canvas, register, registerLight, inked, ellipse, shade, alpha } from "./paint.js";

// Wall-mounted security camera. It hangs on an interior north wall, so like everything else it is
// seen from the south and above: a bolted plate on the wall, a short arm, then the housing with its
// lit top face, a darker front face and a lens in the end that points into the room. Painted facing
// east (the lens end on the right); the west-facing sprite is its mirror image.
const S = 32;
const BODY = "#6d7782";
const HOUSING = { x: 7, y: 12, w: 17, h: 6, front: 5 };

function plate(ctx, dx = 0) {
  // backplate on the wall face, foreshortened, with two bolts
  inked(ctx, "#59616b", (c) => c.rect(10 + dx, 3, 12, 6));
  ctx.fillStyle = shade("#59616b", style.tone.lit);
  ctx.fillRect(11 + dx, 4, 10, 1);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(12 + dx, 6, 2, 2);
  ctx.fillRect(18 + dx, 6, 2, 2);
  // arm from the plate down to the housing
  inked(ctx, "#4a525c", (c) => c.rect(14 + dx, 9, 4, 4));
}

function housing(ctx) {
  const { x, y, w, h, front } = HOUSING;
  // front face (darker): the side nearest the viewer
  inked(ctx, shade(BODY, style.tone.shade), (c) => c.rect(x, y + h, w, front));
  // top face
  inked(ctx, BODY, (c) => c.rect(x, y, w, h));
  ctx.fillStyle = shade(BODY, style.tone.lit * 1.6);
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  // sun visor over the lens end
  ctx.fillStyle = shade(BODY, style.tone.shade * 0.6);
  ctx.fillRect(x + w - 6, y + 1, 5, 2);
  // status LED
  ctx.fillStyle = "#ff4a3d";
  ctx.fillRect(x + 2, y + 2, 2, 2);
  // second LED, green: dark here, lit by CCTVFxSystem while the player is in view
  ctx.fillStyle = "#17301c";
  ctx.fillRect(x + 5, y + 2, 2, 2);
}

function lens(ctx) {
  const { x, y, w, h, front } = HOUSING;
  const cx = x + w - 1;
  const cy = y + h + front / 2;
  // lens barrel seen end-on, poking out of the housing toward the room
  inked(ctx, "#2a2f36", (c) => c.ellipse(cx, cy, 3.2, 3.6, 0, 0, Math.PI * 2));
  ellipse(ctx, cx, cy, 2, 2.4, "#10151c");
  ellipse(ctx, cx - 0.6, cy - 0.8, 0.8, 0.9, "rgba(190,230,255,0.9)");
}

function shadow(ctx) {
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(17, 25, 9, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function working() {
  const c = canvas(S, S);
  const ctx = c.getContext("2d");
  shadow(ctx);
  plate(ctx);
  housing(ctx);
  lens(ctx);
  return c;
}

function destroyed() {
  const c = canvas(S, S);
  const ctx = c.getContext("2d");
  shadow(ctx);
  plate(ctx);
  // the housing has torn off one bolt and sags about the other
  ctx.save();
  ctx.translate(14, 12);
  ctx.rotate(0.38);
  ctx.translate(-14, -12);
  housing(ctx);
  // dead LED
  ctx.fillStyle = "#2a1210";
  ctx.fillRect(HOUSING.x + 2, HOUSING.y + 2, 2, 2);
  // smashed lens: black socket with shards
  const { x, y, w, h, front } = HOUSING;
  const cx = x + w - 1;
  const cy = y + h + front / 2;
  inked(ctx, "#0a0c10", (p) => p.ellipse(cx, cy, 3.4, 3.8, 0, 0, Math.PI * 2));
  ctx.strokeStyle = "rgba(190,215,235,0.7)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, cy - 2);
  ctx.lineTo(cx + 1, cy + 1);
  ctx.moveTo(cx + 2, cy - 2.5);
  ctx.lineTo(cx - 1, cy + 2.5);
  ctx.moveTo(cx - 3, cy + 1);
  ctx.lineTo(cx + 3, cy);
  ctx.stroke();
  // scorching around the lens and across the top
  ctx.fillStyle = "rgba(5,6,8,0.55)";
  ctx.beginPath();
  ctx.ellipse(cx - 1, cy - 3, 5, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x + 3, y + 1, 7, 3);
  ctx.restore();
  // snapped cable dangling from the housing
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(10, 14);
  ctx.quadraticCurveTo(7, 19, 9, 25);
  ctx.stroke();
  ctx.strokeStyle = "#c9892a";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(9, 24);
  ctx.lineTo(10.5, 26);
  ctx.stroke();
  // sparks at the break
  ctx.fillStyle = alpha("#ffcf5a", 0.9);
  ctx.fillRect(9, 25, 1, 1);
  ctx.fillRect(11, 26, 1, 1);
  return c;
}

function mirrored(src) {
  const c = canvas(S, S);
  const ctx = c.getContext("2d");
  ctx.translate(S, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return c;
}

// The lit green LED and its glow, centred on a 12px square, laid over the camera while it can see the player
function greenLed() {
  const c = canvas(12, 12);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(6, 6, 0.5, 6, 6, 6);
  g.addColorStop(0, "rgba(90,255,120,0.85)");
  g.addColorStop(1, "rgba(90,255,120,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 12, 12);
  ctx.fillStyle = "#7dff8f";
  ctx.fillRect(5, 5, 2, 2);
  return c;
}

// Where the green LED sits relative to the camera's position, for each facing (the sprite is 32px, centred)
export const LED_OFFSET = { r: { x: -3, y: -1 }, l: { x: 3, y: -1 } };

export function registerCctvArt() {
  const ok = working();
  const dead = destroyed();
  register("cctv_r", ok);
  register("cctv_l", mirrored(ok));
  register("cctv_r_dead", dead);
  register("cctv_l_dead", mirrored(dead));
  registerLight("cctv_led_green", greenLed());
}

// Which sprite a camera shows: the lens end leans left or right with the way it points
export const cctvKey = (angle, destroyed) => `cctv_${Math.cos(angle) >= 0 ? "r" : "l"}${destroyed ? "_dead" : ""}`;
