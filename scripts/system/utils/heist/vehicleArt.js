import { palette, carColors } from "../../../data/heist/VisualStyle.js";
import { canvas, register, registerLight, shade } from "./paint.js";

// Cars, painted top-down facing +x on a 72x40 canvas. The police cruiser is
// the reference look (flat panels, dark glass, light bar) and is kept exactly
// as approved. Civilian cars share its silhouette and add depth with
// shading that is symmetric about the car's own axis, because the sprite
// rotates and a baked light direction would spin with it.

// Glass lenses of a car nobody is driving: they reflect rather than shine
const LENS_OFF = "#7d848d";
const TAIL_OFF = "#4e1a1a";

const W = 72;
const H = 40;

function body(ctx, fill) {
  ctx.beginPath();
  ctx.roundRect(5, 5, 62, 30, 8);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawPoliceCar({ wreck = false, lit = true } = {}) {
  const c = canvas(W, H);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.roundRect(6, 8, 62, 28, 8);
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.5;
  body(ctx, wreck ? "#232427" : "#16213f");
  ctx.stroke();
  ctx.fillStyle = wreck ? "#3a3c40" : "#e4e8f0";
  ctx.fillRect(22, 5, 20, 30);
  ctx.fillStyle = "#16213f";
  ctx.fillRect(26, 5, 12, 30);
  ctx.fillStyle = wreck ? "#101113" : "#0d1118";
  ctx.beginPath();
  ctx.roundRect(24, 9, 24, 22, 5);
  ctx.fill();
  ctx.fillStyle = "rgba(160,190,220,0.22)";
  ctx.fillRect(44, 10, 3, 20);
  ctx.fillStyle = wreck ? "#222" : lit ? "#ffe9a8" : LENS_OFF;
  ctx.fillRect(63, 8, 3, 6);
  ctx.fillRect(63, 26, 3, 6);
  ctx.fillStyle = wreck ? "#222" : lit ? "#a02020" : TAIL_OFF;
  ctx.fillRect(5, 8, 2, 6);
  ctx.fillRect(5, 26, 2, 6);
  ctx.fillStyle = "#ff3a3a";
  ctx.fillRect(34, 11, 4, 8);
  ctx.fillStyle = "#3a7bff";
  ctx.fillRect(34, 21, 4, 8);
  return c;
}

function wheels(ctx) {
  ctx.fillStyle = palette.ink;
  for (const x of [13, 51]) {
    ctx.beginPath();
    ctx.roundRect(x, 2.6, 10, 4.4, 1.6);
    ctx.roundRect(x, 33, 10, 4.4, 1.6);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (const x of [14, 52]) {
    ctx.fillRect(x, 3.2, 8, 0.8);
    ctx.fillRect(x, 33.6, 8, 0.8);
  }
}

export function drawCar(color, { wreck = false, lit = true } = {}) {
  const c = canvas(W, H);
  const ctx = c.getContext("2d");
  const paint = wreck ? "#2a2b2f" : color;
  // contact shadow, then a tighter darker core under the body
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.roundRect(5, 8.5, 64, 29, 9);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.roundRect(6, 7.5, 62, 28, 8);
  ctx.fill();
  wheels(ctx);

  // body: crowned across its width so the middle catches light and the flanks fall away
  const g = ctx.createLinearGradient(0, 5, 0, 35);
  g.addColorStop(0, shade(paint, -0.34));
  g.addColorStop(0.28, shade(paint, 0.04));
  g.addColorStop(0.5, shade(paint, 0.17));
  g.addColorStop(0.72, shade(paint, 0.04));
  g.addColorStop(1, shade(paint, -0.34));
  body(ctx, g);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // rim light just inside the outline, and a darker bumper at each end
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(6.5, 6.5, 59, 27, 7);
  ctx.stroke();
  const ends = ctx.createLinearGradient(5, 0, 67, 0);
  ends.addColorStop(0, "rgba(0,0,0,0.3)");
  ends.addColorStop(0.14, "rgba(0,0,0,0)");
  ends.addColorStop(0.86, "rgba(0,0,0,0)");
  ends.addColorStop(1, "rgba(0,0,0,0.26)");
  ctx.fillStyle = ends;
  ctx.beginPath();
  ctx.roundRect(5, 5, 62, 30, 8);
  ctx.fill();

  // panel seams: hood and boot lines, door gaps
  ctx.strokeStyle = "rgba(0,0,0,0.38)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const x of [52, 15]) {
    ctx.moveTo(x, 7);
    ctx.lineTo(x, 33);
  }
  ctx.moveTo(36, 5.5);
  ctx.lineTo(36, 9);
  ctx.moveTo(36, 31);
  ctx.lineTo(36, 34.5);
  ctx.stroke();
  // door handles and mirrors
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(39, 6.4, 3, 0.9);
  ctx.fillRect(39, 32.7, 3, 0.9);
  ctx.fillStyle = shade(paint, -0.15);
  ctx.beginPath();
  ctx.roundRect(46, 3.4, 4, 3, 1);
  ctx.roundRect(46, 33.6, 4, 3, 1);
  ctx.fill();

  // cabin: dark glass, with the lighter roof panel sitting inside it
  ctx.fillStyle = wreck ? "#101113" : palette.glassDark;
  ctx.beginPath();
  ctx.roundRect(24, 9, 24, 22, 5);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 1;
  ctx.stroke();
  const glass = ctx.createLinearGradient(44, 0, 48, 0);
  glass.addColorStop(0, "rgba(160,190,220,0.08)");
  glass.addColorStop(1, "rgba(160,190,220,0.34)");
  ctx.fillStyle = glass;
  ctx.fillRect(43, 10, 4.5, 20);
  ctx.fillStyle = "rgba(160,190,220,0.14)";
  ctx.beginPath();
  ctx.moveTo(44, 10);
  ctx.lineTo(47, 10);
  ctx.lineTo(44.5, 30);
  ctx.lineTo(43, 30);
  ctx.fill();
  const roof = ctx.createLinearGradient(0, 11, 0, 29);
  roof.addColorStop(0, shade(paint, -0.18));
  roof.addColorStop(0.5, shade(paint, 0.2));
  roof.addColorStop(1, shade(paint, -0.18));
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.roundRect(28.5, 11, 14, 18, 3);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(30, 12.2, 11, 0.9);

  // lights: bright when driven, dull glass when parked
  ctx.fillStyle = wreck ? "#222" : lit ? "#ffe9a8" : LENS_OFF;
  ctx.fillRect(63, 8, 3, 6);
  ctx.fillRect(63, 26, 3, 6);
  ctx.fillStyle = wreck ? "#222" : lit ? "#a02020" : TAIL_OFF;
  ctx.fillRect(5, 8, 2, 6);
  ctx.fillRect(5, 26, 2, 6);
  if (!wreck && lit) {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(64, 9, 1.5, 2);
    ctx.fillRect(64, 27, 1.5, 2);
    ctx.fillStyle = "#ff6a5a";
    ctx.fillRect(5, 9, 1, 2);
    ctx.fillRect(5, 27, 1, 2);
  } else if (!wreck) {
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(63, 8, 3, 1);
    ctx.fillRect(63, 26, 3, 1);
  } else {
    // scorch marks
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(55, 20, 9, 7, 0.3, 0, Math.PI * 2);
    ctx.ellipse(18, 15, 6, 4, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

// One headlamp beam, pointing along +x from its left-middle edge. Built from
// stacked wedges, each narrower and fainter at the edge, so the sides feather
// without needing canvas filters.
export const CONE_LENGTH = 220;
const CONE_HALF_HEIGHT = 90;

// `rgb` is the beam's colour at its centre, mid-length and far end
function drawCone(rgb = ["255,236,190", "255,230,175", "255,225,170"]) {
  const c = canvas(CONE_LENGTH, CONE_HALF_HEIGHT * 2);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(0, CONE_HALF_HEIGHT, 4, 0, CONE_HALF_HEIGHT, CONE_LENGTH);
  g.addColorStop(0, `rgba(${rgb[0]},0.85)`);
  g.addColorStop(0.35, `rgba(${rgb[1]},0.4)`);
  g.addColorStop(1, `rgba(${rgb[2]},0)`);
  ctx.fillStyle = g;
  const layers = 9;
  for (let k = 0; k < layers; k++) {
    const half = 0.4 - k * 0.035;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.moveTo(0, CONE_HALF_HEIGHT);
    ctx.lineTo(CONE_LENGTH, CONE_HALF_HEIGHT - Math.tan(half) * CONE_LENGTH);
    ctx.lineTo(CONE_LENGTH, CONE_HALF_HEIGHT + Math.tan(half) * CONE_LENGTH);
    ctx.closePath();
    ctx.fill();
  }
  return c;
}

export function registerVehicles() {
  carColors.forEach((color, i) => {
    register(`car_${i}`, drawCar(color));
    register(`car_${i}_off`, drawCar(color, { lit: false }));
    register(`car_${i}_wreck`, drawCar(color, { wreck: true }));
  });
  register("car_police", drawPoliceCar());
  register("car_police_off", drawPoliceCar({ lit: false }));
  register("car_police_wreck", drawPoliceCar({ wreck: true }));
  registerLight("headlight_cone", drawCone());
  registerLight("torch_cone", drawCone(["255,255,255", "255,255,255", "255,255,255"])); // a police torch: pure white
}
