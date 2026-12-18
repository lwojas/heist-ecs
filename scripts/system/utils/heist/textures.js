// Procedural pixel-art-ish textures drawn with canvas, so the prototype needs
// no external assets. Style tokens live in data/heist/VisualStyle.js; people
// are in characterArt.js, cars in vehicleArt.js, building faces in facadeArt.js.
import { canvas, register, registerLight } from "./paint.js";
import { registerCharacters } from "./characterArt.js";
import { registerVehicles } from "./vehicleArt.js";
import { registerBlastArt } from "./blastArt.js";
import { registerCctvArt } from "./cctvArt.js";
import { drawLocker, drawWeaponCrate, drawPickup, drawChalkOutline, registerTransformerTextures } from "./propArt.js";
import { paintRoof, paintPitchedRoof, PITCH_RISE } from "./roofArt.js";

export { paintRoof };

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

export function drawRoofTexture(w, h, seed = 1, kind = "flat") {
  // a pitched roof's eaves hang below its footprint (see roofArt.js), so its texture is taller
  const c = canvas(w, kind === "pitched" ? h + PITCH_RISE : h);
  const ctx = c.getContext("2d");
  (kind === "pitched" ? paintPitchedRoof : paintRoof)(ctx, 0, 0, w, h, seed);
  return c;
}

export function generateTextures(gameWidth = 1280, gameHeight = 720) {
  registerCharacters();
  registerVehicles();
  registerBlastArt();
  registerLight("glow_red", glow(255, 50, 60));
  registerLight("glow_blue", glow(60, 110, 255));
  registerLight("glow_white", glow(255, 235, 190));
  // status light on the collar: a bright 2px core with a faint halo pixel ring
  const led = canvas(4, 4);
  const lctx = led.getContext("2d");
  lctx.fillStyle = "rgba(255,70,60,0.35)";
  lctx.fillRect(0, 0, 4, 4);
  lctx.fillStyle = "#ff4a3d";
  lctx.fillRect(1, 1, 2, 2);
  registerLight("collar_led", led);
  registerLight("vignette", vignette(gameWidth, gameHeight));

  // a small round droplet for blood spray, tinted per particle
  const drop = canvas(8, 8);
  const dctx = drop.getContext("2d");
  const dgrad = dctx.createRadialGradient(4, 4, 0.5, 4, 4, 4);
  dgrad.addColorStop(0, "#c02424");
  dgrad.addColorStop(0.7, "#8a1515");
  dgrad.addColorStop(1, "rgba(110,16,16,0)");
  dctx.fillStyle = dgrad;
  dctx.fillRect(0, 0, 8, 8);
  register("blood_drop", drop);

  // the "z" a sleeper breathes out (FxSystem), drawn upright: it is a particle, never rotated with the body
  const z = canvas(12, 12);
  const zctx = z.getContext("2d");
  zctx.font = "bold 11px sans-serif";
  zctx.textAlign = "center";
  zctx.textBaseline = "middle";
  zctx.lineWidth = 2.5;
  zctx.strokeStyle = "#101820";
  zctx.strokeText("z", 6, 6.5);
  zctx.fillStyle = "#e8f1ff";
  zctx.fillText("z", 6, 6.5);
  registerLight("sleep_z", z);

  register("locker", drawLocker());
  register("weapon_crate", drawWeaponCrate());
  registerTransformerTextures();

  let c;
  let ctx;

  register("pickup", drawPickup());
  register("chalk_outline", drawChalkOutline());

  registerCctvArt();

  register("roof", drawRoofTexture(64, 64));
}
