// Procedural pixel-art-ish textures drawn with canvas, so the prototype needs
// no external assets. Palette follows the concept art: near-black blues,
// warm amber streetlight, cold interior white, police red/blue.
export const palette = {
  ink: "#05070a",
  asphalt: "#14171d",
  asphaltLight: "#1b1f26",
  pavement: "#262b32",
  pavementLine: "#1d2127",
  roof: "#2b3038",
  roofEdge: "#0c0e12",
  amber: "#f2a33a",
  wall: "#07080b",
};

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function register(key, c) {
  game.cache.addImage(key, "", c);
}

function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

const roleColors = {
  player: { body: "#232a36", trim: "#3a4658", skin: "#d2a984", hair: "#17120e" },
  clerk: { body: "#4f6a58", trim: "#6f8d78", skin: "#d8b08a", hair: "#2a2118" },
  customer: { body: "#7a5a3a", trim: "#9a7a52", skin: "#c99a74", hair: "#1c1612" },
  guard: { body: "#20315c", trim: "#38508a", skin: "#d2a984", hair: "#101216" },
  police: { body: "#1b2a4f", trim: "#6fa0ff", skin: "#d8b08a", hair: "#15171c" },
  resident: { body: "#6a4a5e", trim: "#8a6680", skin: "#c99a74", hair: "#3a2a20" },
};

// Characters face +x. Pose: base | gun (arm extended) | up (hands raised)
function drawPawn(role, pose) {
  const col = roleColors[role];
  const c = canvas(34, 34);
  const ctx = c.getContext("2d");
  ellipse(ctx, 17, 18, 11, 12, "rgba(0,0,0,0.35)");
  // shoulders / torso
  ellipse(ctx, 16, 17, 6.5, 11, col.body);
  ellipse(ctx, 16, 17, 4, 8, col.trim);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(16, 17, 6.5, 11, 0, 0, Math.PI * 2);
  ctx.stroke();
  // arms
  ctx.lineCap = "round";
  ctx.strokeStyle = col.body;
  ctx.lineWidth = 4;
  if (pose === "up") {
    ctx.beginPath();
    ctx.moveTo(16, 8);
    ctx.lineTo(21, 3);
    ctx.moveTo(16, 26);
    ctx.lineTo(21, 31);
    ctx.stroke();
    ellipse(ctx, 22, 2.5, 2.5, 2.5, col.skin);
    ellipse(ctx, 22, 31.5, 2.5, 2.5, col.skin);
  } else if (pose === "gun") {
    ctx.beginPath();
    ctx.moveTo(17, 10);
    ctx.lineTo(25, 15);
    ctx.moveTo(17, 24);
    ctx.lineTo(25, 18);
    ctx.stroke();
    ellipse(ctx, 26, 16.5, 2.4, 2.4, col.skin);
    ctx.fillStyle = "#0b0d10";
    ctx.fillRect(25, 15.5, 8, 2.6);
    ctx.fillStyle = "#3a4048";
    ctx.fillRect(26, 15.8, 6, 1);
  } else {
    ctx.beginPath();
    ctx.moveTo(16, 8);
    ctx.lineTo(20, 9);
    ctx.moveTo(16, 26);
    ctx.lineTo(20, 25);
    ctx.stroke();
    ellipse(ctx, 21, 9, 2.2, 2.2, col.skin);
    ellipse(ctx, 21, 25, 2.2, 2.2, col.skin);
  }
  // head
  ellipse(ctx, 17, 17, 5.2, 5.2, col.skin);
  ellipse(ctx, 15.5, 17, 4.2, 5, col.hair);
  if (role === "police" || role === "guard") ellipse(ctx, 16.5, 17, 5.6, 5.6, col.body);
  return c;
}

function drawDead(role) {
  const col = roleColors[role] ?? roleColors.customer;
  const c = canvas(40, 40);
  const ctx = c.getContext("2d");
  ellipse(ctx, 20, 20, 15, 12, "rgba(74,15,16,0.75)");
  ellipse(ctx, 20, 20, 11, 6, col.body, 0.4);
  ellipse(ctx, 29, 18, 4.5, 4.5, col.skin);
  return c;
}

const carColors = ["#59626f", "#7a2c2c", "#2c4c7c", "#355a40"];

function drawCar(color, { police = false, wreck = false } = {}) {
  const c = canvas(72, 40);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.roundRect(6, 8, 62, 28, 8);
  ctx.fill();
  const body = police ? "#16213f" : color;
  ctx.fillStyle = wreck ? "#232427" : body;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(5, 5, 62, 30, 8);
  ctx.fill();
  ctx.stroke();
  if (police) {
    ctx.fillStyle = wreck ? "#3a3c40" : "#e4e8f0";
    ctx.fillRect(22, 5, 20, 30);
    ctx.fillStyle = "#16213f";
    ctx.fillRect(26, 5, 12, 30);
  }
  // cabin
  ctx.fillStyle = wreck ? "#101113" : "#0d1118";
  ctx.beginPath();
  ctx.roundRect(24, 9, 24, 22, 5);
  ctx.fill();
  ctx.fillStyle = "rgba(160,190,220,0.22)";
  ctx.fillRect(44, 10, 3, 20);
  // lights
  ctx.fillStyle = wreck ? "#222" : "#ffe9a8";
  ctx.fillRect(63, 8, 3, 6);
  ctx.fillRect(63, 26, 3, 6);
  ctx.fillStyle = wreck ? "#222" : "#a02020";
  ctx.fillRect(5, 8, 2, 6);
  ctx.fillRect(5, 26, 2, 6);
  if (police) {
    ctx.fillStyle = "#ff3a3a";
    ctx.fillRect(34, 11, 4, 8);
    ctx.fillStyle = "#3a7bff";
    ctx.fillRect(34, 21, 4, 8);
  }
  return c;
}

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
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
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
    ctx.fillStyle = "#1a1d23";
    ctx.fillRect(ux, uy, uw, uh);
    ctx.fillStyle = "#3b414b";
    ctx.fillRect(ux + 2, uy + 2, uw - 4, uh - 4);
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
  for (const role of Object.keys(roleColors)) {
    register(`pawn_${role}`, drawPawn(role, "base"));
    register(`pawn_${role}_gun`, drawPawn(role, "gun"));
    register(`pawn_${role}_up`, drawPawn(role, "up"));
  }
  register("pawn_dead", drawDead("customer"));
  carColors.forEach((color, i) => {
    register(`car_${i}`, drawCar(color));
    register(`car_${i}_wreck`, drawCar(color, { wreck: true }));
  });
  register("car_police", drawCar(null, { police: true }));
  register("car_police_wreck", drawCar(null, { police: true, wreck: true }));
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
