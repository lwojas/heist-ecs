import { palette } from "../../../data/heist/VisualStyle.js";
import { canvas, dim, litBox, inkedEllipse, perspectiveFace, registerLight, shade } from "./paint.js";

// Furniture, bins and the stash locker. Every item follows the building rule:
// its footprint is the top surface, drawn from above, and its south face hangs
// below it as a tapered trapezoid (see paint.perspectiveFace). Faces are
// painted flat first, so details taper with the wall.

const GOODS = ["#c94a3a", "#d9b24a", "#4a8cc9", "#58a868", "#a8a8b0"];

// How tall each kind stands, i.e. how much south face to show
const DEPTH = { pickup: 7, counter: 10, shelf: 14, fridge: 12, case: 8, sofa: 7, table: 9, pump: 12, dumpster: 13, crate: 11, weapon_crate: 12, locker: 24 };

function base(f, w, d, fill) {
  const g = f.createLinearGradient(0, 0, 0, d);
  g.addColorStop(0, shade(fill, -0.12));
  g.addColorStop(1, shade(fill, -0.42));
  f.fillStyle = g;
  f.fillRect(0, 0, w, d);
  f.fillStyle = "rgba(255,255,255,0.14)";
  f.fillRect(0, 0, w, 1);
}

const faces = {
  counter(f, w, d) {
    base(f, w, d, "#5a616c");
    f.fillStyle = "rgba(0,0,0,0.4)";
    for (let x = 30; x < w - 6; x += 40) f.fillRect(x, 1, 1, d - 3);
    f.fillStyle = palette.ink;
    f.fillRect(0, d - 2, w, 2);
  },
  shelf(f, w, d) {
    base(f, w, d, "#4b4036");
    for (const row of [2, 8]) {
      for (let x = 2, i = row; x < w - 3; x += 5, i++) {
        f.fillStyle = GOODS[i % GOODS.length];
        f.fillRect(x, row, 3.4, 3.4);
      }
      f.fillStyle = "rgba(0,0,0,0.5)";
      f.fillRect(1, row + 4, w - 2, 1);
    }
  },
  fridge(f, w, d) {
    base(f, w, d, "#1f3a46");
    for (let x = 2; x < w - 8; x += 20) {
      const g = f.createLinearGradient(0, 1, 0, d);
      g.addColorStop(0, "rgba(190,230,255,0.75)");
      g.addColorStop(1, "rgba(120,180,215,0.4)");
      f.fillStyle = g;
      f.fillRect(x, 2, 17, d - 4);
      f.fillStyle = palette.ink;
      f.fillRect(x + 15, 4, 1, d - 8);
    }
  },
  case(f, w, d) {
    base(f, w, d, "#2a3640");
    f.fillStyle = "rgba(150,205,235,0.6)";
    f.fillRect(2, 1.5, w - 4, d - 3.5);
    f.fillStyle = "#fff";
    for (let x = 8; x < w - 6; x += 24) f.fillRect(x, 3, 2, 2);
  },
  sofa(f, w, d) {
    base(f, w, d, "#58455f");
    f.fillStyle = "rgba(0,0,0,0.35)";
    for (let x = w / 3; x < w - 4; x += w / 3) f.fillRect(x, 1, 1, d - 2);
    f.fillStyle = palette.ink;
    f.fillRect(2, d - 2, 3, 2);
    f.fillRect(w - 5, d - 2, 3, 2);
  },
  table(f, w, d) {
    base(f, w, d, "#6b5236");
    f.fillStyle = palette.ink;
    f.fillRect(1, 2, 3, d - 2);
    f.fillRect(w - 4, 2, 3, d - 2);
  },
  pump(f, w, d) {
    base(f, w, d, "#d8dde4");
    f.fillStyle = "#c0392b";
    f.fillRect(0, 0, w, 3);
    f.fillStyle = "#101418";
    f.fillRect(w / 2 - 6, 4, 12, 5);
    f.fillStyle = "#7fd0c4";
    f.fillRect(w / 2 - 5, 5, 7, 2);
  },
  dumpster(f, w, d) {
    base(f, w, d, "#2f5a3d");
    f.fillStyle = "rgba(0,0,0,0.35)";
    for (let x = 5; x < w - 2; x += 6) f.fillRect(x, 3, 1, d - 4);
    f.fillStyle = "rgba(0,0,0,0.5)";
    f.fillRect(0, 2, w, 1);
    f.fillStyle = palette.ink;
    f.fillRect(2, d - 2, 4, 2);
    f.fillRect(w - 6, d - 2, 4, 2);
  },
  crate(f, w, d) {
    base(f, w, d, "#6a5232");
    f.fillStyle = "rgba(0,0,0,0.4)";
    for (let y = 4; y < d; y += 4) f.fillRect(0, y, w, 1);
    f.fillRect(w / 2, 0, 1, d);
  },
  weapon_crate(f, w, d) {
    base(f, w, d, "#3f4a3a");
    f.fillStyle = "rgba(0,0,0,0.4)";
    for (let y = 4; y < d; y += 4) f.fillRect(0, y, w, 1);
    f.fillStyle = "#f2a33a"; // stencilled band
    f.fillRect(0, 4, w, 3);
    f.fillStyle = palette.ink;
    f.fillRect(w / 2 - 4, 8, 8, 1);
  },
  pickup(f, w, d) {
    base(f, w, d, "#e8edf2");
    f.fillStyle = "#f2a33a";
    f.fillRect(w / 2 - 2, 1, 4, d - 2);
  },
  locker(f, w, d) {
    base(f, w, d, "#5b6470");
    f.strokeStyle = palette.ink;
    f.lineWidth = 1;
    f.strokeRect(2.5, 2.5, w - 5, d - 5);
    f.fillStyle = palette.ink;
    f.fillRect(w / 2 - 7, 5, 14, 3);
    f.fillStyle = "rgba(255,255,255,0.18)";
    f.fillRect(w / 2 - 7, 8, 14, 1);
    f.fillStyle = "#f2a33a";
    f.fillRect(w / 2 - 6, 12, 12, 2);
    f.fillStyle = "#0e1217";
    f.fillRect(w - 9, 16, 5, 5);
    f.fillStyle = "#7fd0c4";
    f.fillRect(w - 8, 17, 3, 1);
  },
};

function face(ctx, kind, x, y, w, limit) {
  const depth = Math.max(0, Math.min(DEPTH[kind], limit));
  if (depth < 3) return;
  perspectiveFace(ctx, x, y, w, depth, faces[kind]);
}

// Furniture inside a building. `limit` stops the face running past the floor.
export function drawProp(ctx, kind, x, y, w, h, limit = Infinity) {
  switch (kind) {
    case "counter": {
      litBox(ctx, x, y, w, h, "#5a616c");
      ctx.fillStyle = "#2b2f36";
      ctx.fillRect(x + 3, y + h - 5, w - 6, 2);
      litBox(ctx, x + w / 2 - 12, y + 3, 24, 9, "#2b2f36");
      ctx.fillStyle = "#7fd0c4";
      ctx.fillRect(x + w / 2 - 9, y + 5, 10, 3);
      ctx.fillStyle = "#c9ced6";
      ctx.fillRect(x + w / 2 + 4, y + 5, 6, 4);
      ctx.fillStyle = "#d9b24a";
      ctx.fillRect(x + 8, y + 5, 5, 4);
      ctx.fillStyle = "#c94a3a";
      ctx.fillRect(x + w - 14, y + 5, 5, 4);
      break;
    }
    case "shelf": {
      litBox(ctx, x, y, w, h, "#4b4036");
      const long = w > h;
      for (let i = 0; i < (long ? w : h) / 7 - 1; i++) {
        ctx.fillStyle = GOODS[i % GOODS.length];
        if (long) ctx.fillRect(x + 4 + i * 7, y + 5, 4, h - 10);
        else ctx.fillRect(x + 5, y + 4 + i * 7, w - 10, 4);
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        if (long) ctx.fillRect(x + 4 + i * 7, y + 5, 4, 1);
        else ctx.fillRect(x + 5, y + 4 + i * 7, 4, 1);
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      if (long) ctx.fillRect(x + 2, y + h / 2 - 0.5, w - 4, 1);
      else ctx.fillRect(x + w / 2 - 0.5, y + 2, 1, h - 4);
      break;
    }
    case "fridge": {
      litBox(ctx, x, y, w, h, "#2c5160");
      ctx.fillStyle = "rgba(190,230,255,0.55)";
      ctx.fillRect(x + 3, y + 3, w - 6, 3);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      for (let fx = x + 20; fx < x + w - 6; fx += 20) ctx.fillRect(fx, y + 2, 1, h - 4);
      break;
    }
    case "case": {
      litBox(ctx, x, y, w, h, "#33414c");
      ctx.fillStyle = "rgba(130,190,225,0.8)";
      ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(x + 3, y + 3, w - 6, 1);
      ctx.fillStyle = "#fff";
      for (let i = 0; i < w / 24; i++) ctx.fillRect(x + 8 + i * 24, y + 8, 3, 3);
      break;
    }
    case "sofa": {
      litBox(ctx, x, y, w, h, "#58455f");
      ctx.fillStyle = shade("#58455f", -0.25);
      ctx.fillRect(x + 2, y + 2, w - 4, 5);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      for (let sx = x + w / 3; sx < x + w - 4; sx += w / 3) ctx.fillRect(sx, y + 7, 1, h - 9);
      break;
    }
    case "table":
      litBox(ctx, x, y, w, h, "#6b5236");
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(x + 5, y + 8, w - 10, 1);
      ctx.fillRect(x + 5, y + 16, w - 10, 1);
      break;
    case "pump": {
      // the pump stands on a plinth; its face hangs from the plinth's south edge
      litBox(ctx, x - 6, y - 6, w + 12, h + 12, "#3a3f47");
      litBox(ctx, x, y, w, h, "#d8dde4");
      ctx.fillStyle = "#c0392b";
      ctx.fillRect(x + 1, y + 1, w - 2, 8);
      ctx.fillStyle = "#101418";
      ctx.fillRect(x + 4, y + 14, w - 8, 6);
      ctx.fillStyle = "#7fd0c4";
      ctx.fillRect(x + 5, y + 15, 6, 2);
      face(ctx, kind, x - 6, y + h + 6, w + 12, limit);
      return;
    }
    default:
      litBox(ctx, x, y, w, h, "#555");
      return;
  }
  face(ctx, kind, x, y + h, w, limit);
}

// Bins and crates on the street. Centred on s.x, s.y with a 40x26 footprint.
export function drawSearchable(ctx, s) {
  const dumpster = s.kind === "dumpster";
  const x = s.x - 20;
  const y = s.y - 12;
  litBox(ctx, x, y, 40, 26, dumpster ? "#2f5a3d" : "#6a5232");
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  if (dumpster) {
    ctx.fillRect(x + 2, s.y, 36, 1);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(x + 3, y + 3, 34, 2);
  } else {
    ctx.fillRect(x + 2, s.y - 4, 36, 1);
    ctx.fillRect(x + 2, s.y + 5, 36, 1);
  }
  face(ctx, dumpster ? "dumpster" : "crate", x, y + 26, 40, Infinity);
}

// The stash locker sprite. The sprite is anchored at its centre, so the
// footprint sits in the middle of the canvas and the face hangs below it.
export function drawLocker() {
  const c = canvas(32, 64);
  const ctx = c.getContext("2d");
  const w = 24;
  const x = 4;
  const y = 24;
  litBox(ctx, x, y, w, 16, "#5b6470");
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + 8, y + 6, 8, 3);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fillRect(x + 8, y + 5, 8, 1);
  face(ctx, "locker", x, y + 16, w, Infinity);
  return c;
}

// A weapon crate: a military-green box with an amber band, lid seen from above
export function drawWeaponCrate() {
  const c = canvas(36, 56);
  const ctx = c.getContext("2d");
  const x = 4;
  const y = 20;
  const w = 28;
  litBox(ctx, x, y, w, 18, "#3f4a3a");
  ctx.fillStyle = "#f2a33a";
  ctx.fillRect(x + 2, y + 7, w - 4, 3);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x + w / 2 - 5, y + 3, 10, 2);
  face(ctx, "weapon_crate", x, y + 18, w, Infinity);
  return c;
}

// A dropped item: a small box seen from above with its south face below
export function drawPickup() {
  const c = canvas(16, 32);
  const ctx = c.getContext("2d");
  litBox(ctx, 2, 12, 12, 8, "#e8edf2");
  ctx.fillStyle = "#f2a33a";
  ctx.fillRect(7, 13, 2, 6);
  face(ctx, "pickup", 2, 20, 12, Infinity);
  return c;
}

// The chalk outline police leave round a body: the silhouette of the dead pawn sprite (characterArt.js drawDead, same
// 64x48 frame and geometry, so it lies exactly where the body did) traced as a rough white line. The shapes are
// drawn swollen in chalk, then the true shapes are cut out of them, leaving just the outline.
export function drawChalkOutline() {
  const c = canvas(64, 48);
  const ctx = c.getContext("2d");
  const cy = 24;
  const limbs = [[24, cy - 3.6, 5.5, cy - 8.2, 5], [24, cy + 3.6, 8, cy + 8.6, 5], [40.5, cy - 9.6, 48.5, cy - 17.5, 4.1], [40.5, cy + 9.6, 32, cy + 15.5, 4.1]];
  const blobs = [[23.5, cy, 5, 7.6, 0], [31, cy, 9.2, 7.6, 0], [40, cy, 5.8, 10.6, 0], [50.5, cy, 5.1, 5.1, 0], [3.8, cy - 8.8, 3.4, 2.5, -0.25], [6.2, cy + 9.4, 3.4, 2.5, 0.35]];
  const shapes = (grow) => {
    ctx.lineCap = "round";
    for (const [x1, y1, x2, y2, w] of limbs) {
      ctx.lineWidth = w + grow;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    for (const [x, y, rx, ry, rot] of blobs) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx + grow / 2, ry + grow / 2, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  ctx.fillStyle = ctx.strokeStyle = "rgba(238,238,228,0.9)";
  shapes(2.6);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = ctx.strokeStyle = "#000";
  shapes(0);
  return c;
}

// A pad-mounted transformer, 40x20 on the ground: a grey steel box seen from above with a ribbed lid, three
// ceramic bushings and a status lamp, its south face hanging below as the usual tapered trapezoid (double
// doors and a warning plate, painted flat then tapered). The status lamp is drawn after the box is dimmed
// to ambient, so it stays bright: green while the power is on, red while it is cut.
const TRANSFORMER_DEPTH = 12;
function drawTransformer(on) {
  const c = canvas(56, 60);
  const ctx = c.getContext("2d");
  const x = 8;
  const y = 20;
  const w = 40;
  litBox(ctx, x, y, w, 20, "#59646e");
  ctx.fillStyle = "rgba(0,0,0,0.28)"; // the lid's panel, with cooling ribs along its right-hand half
  ctx.fillRect(x + 3, y + 3, w - 6, 14);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  for (let rx = x + 21; rx < x + w - 4; rx += 3) ctx.fillRect(rx, y + 4, 1, 12);
  for (const bx of [x + 7, x + 12, x + 17]) inkedEllipse(ctx, bx, y + 10, 2.1, 2.1, "#cdbb9e");
  perspectiveFace(ctx, x, y + 20, w, TRANSFORMER_DEPTH, (f, fw, d) => {
    f.fillStyle = "#3f4952";
    f.fillRect(0, 0, fw, d);
    f.fillStyle = "rgba(255,255,255,0.14)";
    f.fillRect(0, 0, fw, 1);
    f.fillStyle = palette.ink;
    f.fillRect(fw / 2 - 0.5, 1, 1, d - 3); // the doors meet here
    f.fillRect(2, 2, fw / 2 - 4, 1);
    f.fillRect(fw / 2 + 2, 2, fw / 2 - 4, 1);
    f.fillStyle = "#f2c230"; // warning plate
    f.fillRect(fw - 11, 3, 7, 5);
    f.fillStyle = palette.ink;
    f.fillRect(fw - 8, 4, 1, 2);
    f.fillRect(0, d - 2, fw, 2);
  });
  dim(c);
  const lamp = on ? "61,220,106" : "255,59,48";
  const lx = x + w - 8;
  const ly = y + 7;
  const glow = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 7);
  glow.addColorStop(0, `rgba(${lamp},0.55)`);
  glow.addColorStop(1, `rgba(${lamp},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(lx - 7, ly - 7, 14, 14);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(lx - 2.4, ly - 2.4, 4.8, 4.8);
  ctx.fillStyle = `rgb(${lamp})`;
  ctx.fillRect(lx - 1.6, ly - 1.6, 3.2, 3.2);
  return c;
}

export function registerTransformerTextures() {
  registerLight("transformer_on", drawTransformer(true));
  registerLight("transformer_off", drawTransformer(false));
}
