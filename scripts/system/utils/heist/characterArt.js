import { roleColors, style } from "../../../data/heist/VisualStyle.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { canvas, register, ellipse, inkedEllipse, inked, limb, volume, shade, alpha } from "./paint.js";

// People, painted top-down facing +x on a 40x40 canvas (centre 20,20):
// ground shadow, legs, shoulders, arms, head, then cap and weapon. Frames:
//   pose  base | gun (pistol levelled, both hands) | startled (forearms up before the face: lost their sight) | up (hands raised) | knifeready (the normal walk with a blade in the right hand)
//         dart | taser (the walk with that device in the right hand, raised a little; its tip is the weapon's `muzzle`)
//         fried (a phone overload: one arm flung out, the other hand clutching the phone at the head, hair on end,
//         the head scorched, with a bolt of lightning off it; step 0 and 1 are two crackle variants the sprite system flickers between)
//         and the melee frames, each a stage of a swing (see MELEE_POSES, picked by meleePose.js):
//         jabwind / jab (guard, then the lead fist out), stabwind / stab (knife hand drawn back, then
//         thrust), slashwind / slash (blade out wide, then swept across the front)
//   step  0 feet together | 1 left foot forward | 2 right foot forward
// Walking cycles the steps (see walk in VisualStyle.js and ActorSpriteSystem). Melee frames are
// a held stance, so they only exist at step 0.

const SIZE = 40;
const C = SIZE / 2;
const STRIDE = 5;
const SWING = 2.6;
export const MELEE_POSES = ["jabwind", "jab", "stabwind", "stab", "slashwind", "slash"];
export const THROW_POSES = ["throwwind", "throw"]; // arm cocked back with the canister, then arm out after the release

export function pawnKey(spriteKey, pose = "base", step = 0) {
  return `${spriteKey}${pose === "base" ? "" : "_" + pose}${step ? "_" + (step === 1 ? "a" : "b") : ""}`;
}

function drawLegs(ctx, col, step) {
  const hipX = 18;
  const front = step === 0 ? [22.5, 22.5] : step === 1 ? [hipX + STRIDE + 3, hipX - STRIDE + 1] : [hipX - STRIDE + 1, hipX + STRIDE + 3];
  [14.8, 25.2].forEach((y, i) => {
    limb(ctx, hipX, y, front[i], y, 4.6, col.legs);
    inkedEllipse(ctx, front[i] + 1.4, y, 2.9, 2.4, col.shoe);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(front[i] + 0.2, y - 1.5, 2.2, 0.8);
  });
}

function drawTorso(ctx, col) {
  inked(ctx, volume(ctx, 18, C, 11, col.body), (c) => c.ellipse(18, C, 5.9, 10.6, 0, 0, Math.PI * 2));
  // shoulder / back panel, lit from the upper left
  ctx.beginPath();
  ctx.ellipse(18.2, C - 0.6, 3.6, 7.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = alpha(col.trim, 0.8);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(13, C);
  ctx.lineTo(23, C);
  ctx.stroke();
  if (col.accent) {
    // clerk apron strap / officer radio and badge
    ctx.fillStyle = col.accent;
    if (col.hat) {
      ctx.fillRect(15.2, 11.6, 3.4, 2.2);
      ctx.fillStyle = shade(col.accent, -0.35);
      ctx.fillRect(20.2, 25.6, 2, 1.8);
    } else {
      ctx.fillRect(19.6, 11, 1.8, 18);
    }
  }
}

function drawHead(ctx, role, col) {
  inkedEllipse(ctx, 20.2, 14.6, 1.1, 1.5, shade(col.skin, -0.12));
  inkedEllipse(ctx, 20.2, 25.4, 1.1, 1.5, shade(col.skin, -0.12));
  inked(ctx, volume(ctx, 20.5, C, 5.2, col.skin), (c) => c.arc(20.5, C, 5.1, 0, Math.PI * 2));
  const long = col.long;
  ellipse(ctx, long ? 18.4 : 19.2, C, long ? 5 : 4.3, long ? 5.3 : 4.9, col.hair);
  ellipse(ctx, 17.4, C - 1.4, 2.4, 2, shade(col.hair, 0.18));
  if (col.hat) {
    inkedEllipse(ctx, 25.3, C, 2.3, 3.7, shade(col.hat, -0.35));
    inked(ctx, volume(ctx, 20, C, 6, col.hat, { lit: 0.22 }), (c) => c.arc(20, C, 5.9, 0, Math.PI * 2));
    ctx.beginPath();
    ctx.arc(20, C, 4.1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ellipse(ctx, 22.6, C, 1.3, 1.1, role === "police" ? "#cfd6e4" : col.accent);
  }
}

// A knife with its grip at (x, y), pointing along `angle`: ink outline, steel blade, dark grip
function knife(ctx, x, y, angle, len = 8) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = "#050607";
  ctx.beginPath();
  ctx.moveTo(1.2, -1.9);
  ctx.lineTo(len + 2.2, 0);
  ctx.lineTo(1.2, 1.9);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e2e8ee";
  ctx.beginPath();
  ctx.moveTo(1.9, -1);
  ctx.lineTo(len + 0.8, 0);
  ctx.lineTo(1.9, 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#2a2118"; // grip
  ctx.fillRect(-2, -1.5, 3.4, 3);
  ctx.restore();
}

// Melee stances. The left (lead) arm is the -y side facing +x; the knife is in the right hand.
function drawMeleeArms(ctx, col, pose) {
  const hand = (x, y, r = 2.2) => inkedEllipse(ctx, x, y, r, r, col.skin);
  const guard = () => {
    limb(ctx, 18, 11.4, 24.4, 15.4, 3.9, col.body);
    hand(26, 16, 2.3);
  };
  switch (pose) {
    case "jabwind": // both fists up
      guard();
      limb(ctx, 18, 28.6, 23.4, 24.6, 3.9, col.body);
      hand(25, 24.2, 2.3);
      break;
    case "jab": // lead fist straight out, rear fist at the chin
      limb(ctx, 18, 11.4, 31.6, 17.2, 3.9, col.body);
      hand(34, 17.6, 2.8);
      limb(ctx, 18, 28.6, 23, 25, 3.9, col.body);
      hand(24.4, 24.6, 2.3);
      break;
    case "stabwind": // knife hand drawn back to the hip, point forward
      guard();
      limb(ctx, 18, 28.6, 21.6, 26.8, 3.9, col.body);
      knife(ctx, 23, 26.4, -0.1, 7);
      hand(22.4, 26.8, 2.1);
      break;
    case "stab": // thrust: arm fully out, blade past the hand
      limb(ctx, 18, 11.4, 23.6, 15.6, 3.9, col.body);
      hand(25, 16, 2.1);
      limb(ctx, 18, 28.6, 30, 22.4, 3.9, col.body);
      knife(ctx, 31.4, 21.8, -0.05, 6.4);
      hand(30.8, 22.4, 2.1);
      break;
    case "slashwind": // blade drawn out wide on the right
      guard();
      limb(ctx, 18, 28.6, 24.6, 33.6, 3.9, col.body);
      knife(ctx, 26, 34.2, -0.7, 7.4);
      hand(25.4, 33.8, 2.1);
      break;
    case "slash": // swept across the front to the left
      limb(ctx, 18, 11.4, 23.4, 14.4, 3.9, col.body);
      hand(24.6, 14.8, 2.1);
      limb(ctx, 18, 28.6, 28.6, 17.4, 3.9, col.body);
      knife(ctx, 29.8, 15.6, -0.95, 7.4);
      hand(29.2, 16.4, 2.1);
      break;
  }
}

// Throwing stances: the right arm swings from back (holding the canister) to forward (empty hand)
function drawThrowArms(ctx, col, pose) {
  const hand = (x, y, r = 2.2) => inkedEllipse(ctx, x, y, r, r, col.skin);
  limb(ctx, 18, 11.4, 24.4, 15.4, 3.9, col.body);
  hand(26, 16, 2.3);
  if (pose === "throwwind") {
    limb(ctx, 18, 28.6, 13, 35.4, 3.9, col.body);
    hand(11.6, 36.4, 2.2);
    inkedEllipse(ctx, 9.6, 38, 3.4, 2.1, "#8fa14a"); // the canister
  } else {
    limb(ctx, 18, 28.6, 32, 23, 3.9, col.body);
    hand(33.6, 22.2, 2.2);
  }
}

// The device in the right hand, tip at the weapon's muzzle so projectiles leave from it
function tool(ctx, kind) {
  const m = weapons[kind === "dart" ? "dart_gun" : "taser"].muzzle;
  const tipX = C + m.forward;
  const y = C + m.side;
  if (kind === "dart") {
    ctx.fillStyle = "#050607";
    ctx.fillRect(23.5, y - 2, tipX - 22.5, 4);
    ctx.fillStyle = "#59616b";
    ctx.fillRect(24.5, y - 1.1, tipX - 25, 2.2);
    ctx.fillStyle = "#8fdcff"; // the dart showing in the muzzle
    ctx.fillRect(tipX - 3, y - 0.7, 3, 1.4);
    ctx.fillStyle = "#050607";
    ctx.fillRect(24, y + 1.6, 2.6, 2.6); // grip
  } else {
    ctx.fillStyle = "#050607";
    ctx.fillRect(23.5, y - 2.6, tipX - 25, 5.2);
    ctx.fillStyle = "#f2c230"; // yellow body
    ctx.fillRect(24.4, y - 1.7, tipX - 26.8, 3.4);
    ctx.fillStyle = "#1a1d22";
    ctx.fillRect(28, y - 1.7, 1.2, 3.4);
    ctx.fillStyle = "#050607"; // the two prongs
    ctx.fillRect(tipX - 2, y - 1.9, 2, 0.9);
    ctx.fillRect(tipX - 2, y + 1, 2, 0.9);
    ctx.fillStyle = "#bfe6ff";
    ctx.fillRect(tipX - 0.4, y - 1.8, 0.8, 0.7);
    ctx.fillRect(tipX - 0.4, y + 1.1, 0.8, 0.7);
  }
}

function drawArms(ctx, col, pose, step) {
  if (MELEE_POSES.includes(pose)) return drawMeleeArms(ctx, col, pose);
  if (THROW_POSES.includes(pose)) return drawThrowArms(ctx, col, pose);
  const swing = step === 1 ? -SWING : step === 2 ? SWING : 0;
  const hand = (x, y, r = 2.2) => inkedEllipse(ctx, x, y, r, r, col.skin);
  if (pose === "up") {
    limb(ctx, 18, 10.8, 24.5, 4.8, 3.9, col.body);
    limb(ctx, 18, 29.2, 24.5, 35.2, 3.9, col.body);
    hand(26, 3.8, 2.7);
    hand(26, 36.2, 2.7);
  } else if (pose === "startled") {
    // both forearms thrown up in front of the face
    limb(ctx, 18, 10.8, 25.5, 15.2, 3.9, col.body);
    limb(ctx, 18, 29.2, 25.5, 24.8, 3.9, col.body);
    hand(26.6, 15.8, 2.4);
    hand(26.6, 24.2, 2.4);
  } else if (pose === "fried") {
    limb(ctx, 18, 10.8, 11.5, 4.4, 3.9, col.body); // jerked out and back
    hand(10.4, 3.4, 2.6);
    limb(ctx, 18, 29.2, 21.2, 27.4, 3.9, col.body); // the hand is still at the ear
    hand(21.8, 27.8, 2.4);
  } else if (pose === "gun") {
    limb(ctx, 18, 11.4, 26.4, 18.8, 3.9, col.body);
    limb(ctx, 18, 28.6, 27.6, 21.4, 3.9, col.body);
    hand(27.2, 19.4, 2.1);
    // pistol: ink body, slide highlight, muzzle
    ctx.fillStyle = "#050607";
    ctx.fillRect(27, 18.7, 11.5, 3.2);
    ctx.fillStyle = "#3d444d";
    ctx.fillRect(28, 19.1, 9.5, 1.1);
    ctx.fillStyle = "#1a1d22";
    ctx.fillRect(28, 20.6, 4, 0.9);
    hand(28.6, 21.4, 2.1);
  } else if (pose === "dart" || pose === "taser") {
    // walking, left arm swinging; the right hand holds the device out in front, slightly raised
    limb(ctx, 17, 10.6, 20.6 + swing, 11.4, 3.9, col.body);
    hand(22 + swing, 11.6);
    limb(ctx, 18, 28.6, 24.4, 26, 3.9, col.body);
    tool(ctx, pose);
    hand(25.2, 26.2, 2.1);
  } else {
    limb(ctx, 17, 10.6, 20.6 + swing, 11.4, 3.9, col.body);
    limb(ctx, 17, 29.4, 20.6 - swing, 28.6, 3.9, col.body);
    hand(22 + swing, 11.6);
    if (pose === "knifeready") knife(ctx, 23.4 - swing, 28.4, 0.1, 7); // the normal walk, blade in the right hand
    hand(22 - swing, 28.4);
  }
}

// A jagged line of lightning through `pts`: a pale blue glow under a white-hot core
function bolt(ctx, pts) {
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  trace();
  ctx.strokeStyle = "rgba(110,190,255,0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();
  trace();
  ctx.strokeStyle = "#f2fbff";
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

// The phone overload, in two layers round an ordinary head. Behind it: a pale flash and the hair standing out in
// spikes, inked like everything else so they read against the ground.
function drawFriedAura(ctx, col, variant) {
  const hx = 20.5;
  const hy = C;
  ellipse(ctx, hx, hy, 9.5, 9.5, "rgba(150,215,255,0.16)");
  ellipse(ctx, hx, hy, 7, 7, "rgba(190,235,255,0.2)");
  ctx.lineCap = "round";
  for (const [colour, width] of [["#050607", 3], [col.hair, 1.5]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.45 + (i / 8) * 1.1) + variant * 0.12;
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(a) * 4, hy + Math.sin(a) * 4);
      ctx.lineTo(hx + Math.cos(a) * 9, hy + Math.sin(a) * 9);
      ctx.stroke();
    }
  }
}

// In front of it: soot on the head, the phone by the ear with a lit screen, and a bolt of lightning arcing off.
// `variant` 0 / 1 differ only in the bolt and spikes, so swapping between them crackles.
function drawFriedHead(ctx, variant) {
  const hx = 20.5;
  const hy = C;
  ellipse(ctx, hx + 1.2, hy + 0.4, 3.4, 3.8, "rgba(20,14,10,0.34)"); // scorched
  ellipse(ctx, hx - 1.4, hy - 1.4, 1.6, 1.3, "rgba(255,255,255,0.5)"); // the flash catching the crown
  // the phone, by the ear
  ctx.fillStyle = "#050607";
  ctx.fillRect(17.6, 24.6, 5.6, 3.4);
  ctx.fillStyle = "#bff0ff";
  ctx.fillRect(18.4, 25.3, 3.8, 1.8);
  ellipse(ctx, 20.3, 26.2, 4.6, 3.2, "rgba(150,215,255,0.28)");
  // one short bolt off the head, and it jumps to the other side between the two variants
  const pts = variant ? [[hx - 3, hy + 4], [14.5, 26.5], [15.8, 28.6], [10.5, 32]] : [[hx + 3, hy - 3], [26, 14], [27.6, 11.6], [32, 8.5]];
  bolt(ctx, pts);
  ctx.fillStyle = "#f2fbff";
  [[22.8, 29], [17.4, 29.2], [23.8, 23.6]].forEach(([x, y], i) => ctx.fillRect(x + (variant ? i - 1 : 1 - i) * 0.6, y, 1, 1));
}

export function drawPawn(role, pose = "base", step = 0) {
  const col = roleColors[role];
  const c = canvas(SIZE, SIZE);
  const ctx = c.getContext("2d");
  const { dx, dy, alpha: a } = style.shadow;
  ellipse(ctx, 18 + dx, C + dy, 11, 12.5, `rgba(0,0,0,${a})`);
  const fried = pose === "fried"; // its steps are crackle variants, not strides
  drawLegs(ctx, col, fried ? 0 : step);
  drawTorso(ctx, col);
  drawArms(ctx, col, pose, fried ? 0 : step);
  if (fried) drawFriedAura(ctx, col, step ? 1 : 0);
  drawHead(ctx, role, col);
  if (fried) drawFriedHead(ctx, step ? 1 : 0);
  return c;
}

// A body on the ground, head towards +x: pooled blood, sprawled limbs, hips,
// waist, shoulders and head so it reads as a person even at a glance.
export function drawDead(role) {
  const col = roleColors[role] ?? roleColors.customer;
  const c = canvas(64, 48);
  const ctx = c.getContext("2d");
  const cy = 24;
  // blood pool, darker at the edges and glossy near the wound
  ellipse(ctx, 34, cy + 1, 15, 10.5, "rgba(62,8,10,0.85)");
  ellipse(ctx, 27, cy + 6, 7, 5, "rgba(62,8,10,0.8)");
  ellipse(ctx, 41, cy - 5, 6.5, 4.5, "rgba(62,8,10,0.75)");
  ellipse(ctx, 22, cy - 3, 4.5, 3.6, "rgba(62,8,10,0.7)");
  ellipse(ctx, 36, cy, 8.5, 5.5, "rgba(112,16,18,0.75)");
  ellipse(ctx, 34.5, cy - 1.5, 3.4, 1.6, "rgba(190,60,58,0.35)");
  ctx.fillStyle = "rgba(70,10,12,0.8)";
  [[12, 38], [52, 12], [47, 40], [58, 34], [16, 9]].forEach(([x, y]) => ctx.fillRect(x, y, 1.6, 1.6));
  // body shadow
  ellipse(ctx, 33 + style.shadow.dx * 0.5, cy + 2.5, 22, 11, "rgba(0,0,0,0.3)");
  // legs apart, one knee bent
  limb(ctx, 24, cy - 3.6, 5.5, cy - 8.2, 5, col.legs);
  limb(ctx, 24, cy + 3.6, 8, cy + 8.6, 5, col.legs);
  inkedEllipse(ctx, 3.8, cy - 8.8, 3.4, 2.5, col.shoe, -0.25);
  inkedEllipse(ctx, 6.2, cy + 9.4, 3.4, 2.5, col.shoe, 0.35);
  // arm flung overhead and one at the side
  limb(ctx, 40.5, cy - 9.6, 48.5, cy - 17.5, 4.1, col.body);
  limb(ctx, 40.5, cy + 9.6, 32, cy + 15.5, 4.1, col.body);
  inkedEllipse(ctx, 50.2, cy - 19, 2.4, 2.4, col.skin);
  inkedEllipse(ctx, 29.8, cy + 16.6, 2.4, 2.4, col.skin);
  // hips, waist, shoulders
  inkedEllipse(ctx, 23.5, cy, 5, 7.6, col.legs);
  inked(ctx, volume(ctx, 31, cy, 9, col.body), (g) => g.ellipse(31, cy, 9.2, 7.6, 0, 0, Math.PI * 2));
  inked(ctx, volume(ctx, 40, cy, 11, col.body), (g) => g.ellipse(40, cy, 5.8, 10.6, 0, 0, Math.PI * 2));
  ellipse(ctx, 34, cy + 0.5, 4.8, 3.6, "rgba(60,8,10,0.75)");
  ellipse(ctx, 33, cy, 2.2, 1.5, "rgba(130,24,24,0.5)");
  // head, face down
  inked(ctx, volume(ctx, 50.5, cy, 5.2, col.skin), (g) => g.arc(50.5, cy, 5.1, 0, Math.PI * 2));
  ellipse(ctx, 51.3, cy, 4.5, 4.9, col.hair);
  if (col.hat) inkedEllipse(ctx, 58, cy + 8, 4.2, 4.2, col.hat);
  return c;
}

// Out cold, not dead: the same footprint as a body but no blood, limbs loose by the sides, head resting
// on one cheek. The drifting "z"s are an emitter in FxSystem, so they stay upright whichever way the body lies.
export function drawAsleep(role) {
  const col = roleColors[role] ?? roleColors.customer;
  const c = canvas(64, 48);
  const ctx = c.getContext("2d");
  const cy = 24;
  ellipse(ctx, 33 + style.shadow.dx * 0.5, cy + 2.5, 22, 11, "rgba(0,0,0,0.3)");
  // legs straight, slightly apart
  limb(ctx, 24, cy - 3, 5, cy - 4.5, 5, col.legs);
  limb(ctx, 24, cy + 3, 5.5, cy + 5, 5, col.legs);
  inkedEllipse(ctx, 3.4, cy - 4.8, 3.4, 2.5, col.shoe, -0.1);
  inkedEllipse(ctx, 3.8, cy + 5.4, 3.4, 2.5, col.shoe, 0.15);
  // arms resting at the sides
  limb(ctx, 40, cy - 9.4, 31, cy - 12.5, 4.1, col.body);
  limb(ctx, 40, cy + 9.4, 31, cy + 12.5, 4.1, col.body);
  inkedEllipse(ctx, 28.6, cy - 13.2, 2.4, 2.4, col.skin);
  inkedEllipse(ctx, 28.6, cy + 13.2, 2.4, 2.4, col.skin);
  inkedEllipse(ctx, 23.5, cy, 5, 7.2, col.legs);
  inked(ctx, volume(ctx, 31, cy, 9, col.body), (g) => g.ellipse(31, cy, 9.2, 7.4, 0, 0, Math.PI * 2));
  inked(ctx, volume(ctx, 40, cy, 11, col.body), (g) => g.ellipse(40, cy, 5.6, 10, 0, 0, Math.PI * 2));
  // head turned to one side
  inked(ctx, volume(ctx, 49.5, cy + 1.5, 5.2, col.skin), (g) => g.arc(49.5, cy + 1.5, 5.1, 0, Math.PI * 2));
  ellipse(ctx, 48.2, cy + 0.8, 4.2, 4.3, col.hair);
  if (col.hat) inkedEllipse(ctx, 56, cy + 9, 4.2, 4.2, col.hat);
  return c;
}

export function registerCharacters() {
  for (const role of Object.keys(roleColors)) {
    for (const pose of ["base", "gun", "up", "knifeready", "dart", "taser"]) {
      for (const step of [0, 1, 2]) register(pawnKey(`pawn_${role}`, pose, step), drawPawn(role, pose, step));
    }
    for (const pose of [...MELEE_POSES, ...THROW_POSES, "startled"]) register(pawnKey(`pawn_${role}`, pose, 0), drawPawn(role, pose, 0));
    for (const step of [0, 1]) register(pawnKey(`pawn_${role}`, "fried", step), drawPawn(role, "fried", step));
    register(`pawn_${role}_dead`, drawDead(role));
    register(`pawn_${role}_asleep`, drawAsleep(role));
  }
}
