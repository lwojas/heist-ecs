import { palette } from "../../../data/heist/VisualStyle.js";
import { litBox, seeded } from "./paint.js";

// The ground between the roads. Each block (the area the roads enclose) gets
// one of a few surface variants, and a sidewalk of paving flags runs along
// every kerb.
//
// Everything sits on one grid unit, UNIT (the same 20px as the nav grid and
// every layout coordinate). Roads, blocks and sidewalks all start and end on
// unit lines, and every surface pattern puts a joint on every unit line, so
// wherever two surfaces meet the pattern lines up, and a texture can be placed
// anywhere on the map without looking cut. Patterns are anchored to the world
// origin, so neighbouring blocks agree. Roads are painted over the ground
// afterwards, so nothing is cut off. Wear (cracks, stains, puddles, litter)
// breaks the surfaces up. Everything is ambient: lights come later.

export const UNIT = 20;
export const SIDEWALK = UNIT * 2; // the kerb is drawn inside the sidewalk's last 3px
const VARIANTS = ["slabs", "pavers", "aggregate"];

// Pieces of [from, to] that are not inside any of the cut ranges
export function spans(from, to, cuts) {
  let out = [[from, to]];
  for (const [c0, c1] of cuts) {
    out = out.flatMap(([a, b]) => (c1 <= a || c0 >= b ? [[a, b]] : [[a, Math.max(a, c0)], [Math.min(b, c1), b]].filter(([p, q]) => q > p)));
  }
  return out;
}

// Stable pseudo-random 0..1 for a grid cell, so overlapping strips agree
function hash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function blocks(layout) {
  const cuts = (axis, size) => {
    const list = layout.roads.filter((r) => r.axis === axis).sort((a, b) => (axis === "v" ? a.x - b.x : a.y - b.y));
    const out = [];
    let at = 0;
    for (const r of list) {
      const start = axis === "v" ? r.x : r.y;
      const len = axis === "v" ? r.w : r.h;
      out.push([at, start]);
      at = start + len;
    }
    out.push([at, size]);
    return out;
  };
  const xs = cuts("v", layout.width);
  const ys = cuts("h", layout.height);
  return xs.flatMap(([x0, x1]) => ys.map(([y0, y1]) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 })));
}

function clipTo(ctx, r, paint) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  paint();
  ctx.restore();
}

// ---------------------------------------------------------------- surfaces

// Concrete slabs, one per unit, with tone variation and joints lit on one side.
// Every second joint is a little deeper, so the field reads as larger panels.
function slabs(ctx, b, rnd) {
  ctx.fillStyle = "#262b32";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  for (let gy = Math.floor(b.y / UNIT) * UNIT; gy < b.y + b.h; gy += UNIT) {
    for (let gx = Math.floor(b.x / UNIT) * UNIT; gx < b.x + b.w; gx += UNIT) {
      const t = hash(gx, gy);
      ctx.fillStyle = t > 0.5 ? `rgba(255,255,255,${(t - 0.5) * 0.07})` : `rgba(0,0,0,${(0.5 - t) * 0.16})`;
      ctx.fillRect(gx, gy, UNIT, UNIT);
      ctx.fillStyle = gx % (UNIT * 2) === 0 ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.26)";
      ctx.fillRect(gx, gy, 1, UNIT);
      ctx.fillStyle = gy % (UNIT * 2) === 0 ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.26)";
      ctx.fillRect(gx, gy, UNIT, 1);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fillRect(gx + 1, gy + 1, UNIT - 1, 1);
      ctx.fillRect(gx + 1, gy + 1, 1, UNIT - 1);
    }
  }
  speckle(ctx, b, rnd, 0.0035, 0.1);
}

// Brick pavers in a basketweave: each half-unit cell holds a pair of pavers,
// alternating horizontal and vertical, so the pattern repeats exactly within
// a unit and always meets a unit line on a joint.
function pavers(ctx, b, rnd) {
  const cell = UNIT / 2;
  const tones = ["#34312f", "#2e2b2d", "#393532", "#2b292c", "#36322f"];
  ctx.fillStyle = "#171618";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  const paver = (x, y, w, h) => {
    ctx.fillStyle = tones[Math.floor(hash(x, y) * tones.length)];
    ctx.fillRect(x, y, w - 1, h - 1);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(x, y, w - 1, 1);
  };
  for (let gy = Math.floor(b.y / cell) * cell; gy < b.y + b.h; gy += cell) {
    for (let gx = Math.floor(b.x / cell) * cell; gx < b.x + b.w; gx += cell) {
      const flip = (gx / cell + gy / cell) % 2 === 0;
      for (let k = 0; k < 2; k++) {
        if (flip) paver(gx, gy + (k * cell) / 2, cell, cell / 2);
        else paver(gx + (k * cell) / 2, gy, cell / 2, cell);
      }
    }
  }
  // unit lines get a slightly deeper joint, so the weave reads as panels
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  for (let gx = Math.floor(b.x / UNIT) * UNIT; gx < b.x + b.w; gx += UNIT) ctx.fillRect(gx, b.y, 1, b.h);
  for (let gy = Math.floor(b.y / UNIT) * UNIT; gy < b.y + b.h; gy += UNIT) ctx.fillRect(b.x, gy, b.w, 1);
  speckle(ctx, b, rnd, 0.002, 0.08);
}

// Exposed-aggregate concrete: dense fine speckle, with a saw-cut joint on every
// unit line (deeper every second one)
function aggregate(ctx, b, rnd) {
  ctx.fillStyle = "#292e35";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  speckle(ctx, b, rnd, 0.05, 0.2);
  for (let gx = Math.floor(b.x / UNIT) * UNIT; gx < b.x + b.w; gx += UNIT) {
    ctx.fillStyle = gx % (UNIT * 2) === 0 ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.24)";
    ctx.fillRect(gx, b.y, 1, b.h);
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    ctx.fillRect(gx + 1, b.y, 1, b.h);
  }
  for (let gy = Math.floor(b.y / UNIT) * UNIT; gy < b.y + b.h; gy += UNIT) {
    ctx.fillStyle = gy % (UNIT * 2) === 0 ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.24)";
    ctx.fillRect(b.x, gy, b.w, 1);
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    ctx.fillRect(b.x, gy + 1, b.w, 1);
  }
}

function speckle(ctx, r, rnd, density, strength) {
  const count = Math.floor(r.w * r.h * density);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * strength})` : `rgba(0,0,0,${rnd() * strength * 1.6})`;
    ctx.fillRect(r.x + rnd() * r.w, r.y + rnd() * r.h, 1 + rnd() * 2, 1 + rnd() * 1.5);
  }
}

// ---------------------------------------------------------------- sidewalks

// Sidewalk strips: exactly SIDEWALK wide, flush with the road edge
function stripsOf(layout) {
  const out = [];
  for (const r of layout.roads) {
    if (r.axis === "h") {
      out.push({ x: r.x, y: r.y - SIDEWALK, w: r.w, h: SIDEWALK });
      out.push({ x: r.x, y: r.y + r.h, w: r.w, h: SIDEWALK });
    } else {
      out.push({ x: r.x - SIDEWALK, y: r.y, w: SIDEWALK, h: r.h });
      out.push({ x: r.x + r.w, y: r.y, w: SIDEWALK, h: r.h });
    }
  }
  return out;
}

// Paving flags: lighter than the surrounding ground, so the sidewalk reads as its own surface
function flags(ctx, s) {
  clipTo(ctx, s, () => {
    ctx.fillStyle = "#2f353d";
    ctx.fillRect(s.x, s.y, s.w, s.h);
    for (let gy = Math.floor(s.y / UNIT) * UNIT; gy < s.y + s.h; gy += UNIT) {
      for (let gx = Math.floor(s.x / UNIT) * UNIT; gx < s.x + s.w; gx += UNIT) {
        const t = hash(gx + 7, gy + 3);
        ctx.fillStyle = t > 0.5 ? `rgba(255,255,255,${(t - 0.5) * 0.08})` : `rgba(0,0,0,${(0.5 - t) * 0.14})`;
        ctx.fillRect(gx, gy, UNIT, UNIT);
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.fillRect(gx, gy, UNIT, 1);
        ctx.fillRect(gx, gy, 1, UNIT);
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(gx + 1, gy + 1, UNIT - 1, 1);
        ctx.fillRect(gx + 1, gy + 1, 1, UNIT - 1);
      }
    }
  });
}

// The sidewalk's outer edge where it meets the block's own surface: a dark
// joint with a lit lip. It stops where another sidewalk takes over.
function outerEdges(ctx, layout) {
  for (const r of layout.roads) {
    const cross = layout.roads.filter((o) => o.axis !== r.axis);
    const reach = SIDEWALK;
    if (r.axis === "h") {
      const cuts = cross.map((o) => [o.x - reach, o.x + o.w + reach]);
      for (const [a, b] of spans(r.x, r.x + r.w, cuts)) {
        for (const y of [r.y - reach, r.y + r.h + reach - 1]) {
          ctx.fillStyle = "rgba(0,0,0,0.45)";
          ctx.fillRect(a, y, b - a, 1);
          ctx.fillStyle = "rgba(255,255,255,0.07)";
          ctx.fillRect(a, y + (y < r.y ? 1 : -1), b - a, 1);
        }
      }
    } else {
      const cuts = cross.map((o) => [o.y - reach, o.y + o.h + reach]);
      for (const [a, b] of spans(r.y, r.y + r.h, cuts)) {
        for (const x of [r.x - reach, r.x + r.w + reach - 1]) {
          ctx.fillStyle = "rgba(0,0,0,0.45)";
          ctx.fillRect(x, a, 1, b - a);
          ctx.fillStyle = "rgba(255,255,255,0.07)";
          ctx.fillRect(x + (x < r.x ? 1 : -1), a, 1, b - a);
        }
      }
    }
  }
}

// Tactile paving where each crossing meets the sidewalk
function tactile(ctx, layout) {
  const patch = (x, y, w, h) => {
    ctx.fillStyle = "#5c5230";
    ctx.fillRect(x, y, w, h);
    for (let py = y + 2; py < y + h - 1; py += 4) {
      for (let px = x + 2; px < x + w - 1; px += 4) {
        ctx.fillStyle = "#847746";
        ctx.fillRect(px, py, 2, 2);
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(px + 1, py + 1, 1, 1);
      }
    }
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };
  const hs = layout.roads.filter((r) => r.axis === "h");
  const vs = layout.roads.filter((r) => r.axis === "v");
  for (const h of hs) {
    for (const v of vs) {
      // crossings of the vertical road, a unit back from the junction: one unit
      // wide on the sidewalk, as deep as the zebra stripes (two units)
      for (const y of [h.y - UNIT * 3, h.y + h.h + UNIT]) {
        patch(v.x - UNIT, y, UNIT, UNIT * 2);
        patch(v.x + v.w, y, UNIT, UNIT * 2);
      }
      // crossings of the horizontal road
      for (const x of [v.x - UNIT * 3, v.x + v.w + UNIT]) {
        patch(x, h.y - UNIT, UNIT * 2, UNIT);
        patch(x, h.y + h.h, UNIT * 2, UNIT);
      }
    }
  }
}

// ---------------------------------------------------------------- wear

function crack(ctx, x, y, rnd) {
  let a = rnd() * Math.PI * 2;
  const pts = [[x, y]];
  for (let i = 0; i < 4 + Math.floor(rnd() * 3); i++) {
    a += (rnd() - 0.5) * 1.2;
    const [px, py] = pts[pts.length - 1];
    pts.push([px + Math.cos(a) * (6 + rnd() * 10), py + Math.sin(a) * (6 + rnd() * 10)]);
  }
  const line = (dx, dy, color) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  line(0, 0, "rgba(0,0,0,0.45)");
  line(1, 1, "rgba(255,255,255,0.06)");
}

function puddle(ctx, x, y, rnd) {
  const rx = 9 + rnd() * 16;
  const ry = 4 + rnd() * 6;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rnd() * 0.5 - 0.25, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(100,130,165,0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - rx * 0.2, y - ry * 0.3, rx * 0.55, ry * 0.35, 0, Math.PI, Math.PI * 1.9);
  ctx.strokeStyle = "rgba(200,220,255,0.14)";
  ctx.stroke();
}

function litter(ctx, x, y, rnd) {
  const colors = ["#5a4a36", "#4a5a3a", "#7a7a80", "#6a5a44"];
  for (let i = 0; i < 3 + Math.floor(rnd() * 4); i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x + (rnd() - 0.5) * 16, y + (rnd() - 0.5) * 12, 2 + rnd() * 2, 1.5 + rnd() * 2);
  }
  ctx.globalAlpha = 1;
}

function wear(ctx, r, rnd) {
  const count = Math.floor((r.w * r.h) / 5500);
  for (let i = 0; i < count; i++) {
    const x = r.x + rnd() * r.w;
    const y = r.y + rnd() * r.h;
    const roll = rnd();
    if (roll < 0.36) crack(ctx, x, y, rnd);
    else if (roll < 0.62) {
      ctx.fillStyle = `rgba(0,0,0,${0.07 + rnd() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + rnd() * 12, 4 + rnd() * 8, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (roll < 0.78) puddle(ctx, x, y, rnd);
    else if (roll < 0.88) {
      ctx.fillStyle = "rgba(20,20,22,0.7)";
      ctx.fillRect(x, y, 2, 2);
    } else litter(ctx, x, y, rnd);
  }
}

// ---------------------------------------------------------------- public

export function drawGround(ctx, layout) {
  const rnd = seeded(layout.width * 3 + layout.height);
  const offset = Math.floor(rnd() * VARIANTS.length);
  const painters = { slabs, pavers, aggregate };
  blocks(layout).forEach((b, i) => {
    clipTo(ctx, b, () => painters[VARIANTS[(i + offset) % VARIANTS.length]](ctx, b, rnd));
  });
  const strips = stripsOf(layout);
  for (const s of strips) flags(ctx, s);
  outerEdges(ctx, layout);
  tactile(ctx, layout);
  for (const b of blocks(layout)) clipTo(ctx, b, () => wear(ctx, b, rnd));
  for (const s of strips) clipTo(ctx, s, () => wear(ctx, s, rnd));
}

// The kerb's gutter: a darker, wetter band of asphalt along each kerb, so the
// road settles into its edge instead of stopping at a hard line
export function drawGutters(ctx, layout) {
  for (const r of layout.roads) {
    const cross = layout.roads.filter((o) => o.axis !== r.axis);
    const band = (x, y, w, h) => {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "rgba(120,150,185,0.05)";
      ctx.fillRect(x, y, w, h);
    };
    if (r.axis === "h") {
      for (const [a, b] of spans(r.x, r.x + r.w, cross.map((o) => [o.x, o.x + o.w]))) {
        band(a, r.y, b - a, 4);
        band(a, r.y + r.h - 4, b - a, 4);
      }
    } else {
      for (const [a, b] of spans(r.y, r.y + r.h, cross.map((o) => [o.y, o.y + o.h]))) {
        band(r.x, a, 4, b - a);
        band(r.x + r.w - 4, a, 4, b - a);
      }
    }
  }
}

// A parking area behind a shop: tarmac with a kerb, bay lines, wheel stops and
// oil stains. x, y, w, h are unit multiples; bays are two units wide and three deep.
export function drawLot(ctx, x, y, w, h) {
  const rnd = seeded(x * 5 + y);
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#1c2026";
  ctx.fillRect(x, y, w, h);
  speckle(ctx, { x, y, w, h }, rnd, 0.02, 0.12);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rnd() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(x + rnd() * w, y + UNIT * 3 + rnd() * (h - UNIT * 6), 8 + rnd() * 14, 5 + rnd() * 8, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const bay = UNIT * 2;
  const depth = UNIT * 3;
  for (const top of [y, y + h - depth]) {
    ctx.fillStyle = "rgba(220,224,230,0.3)";
    for (let bx = x; bx <= x + w - 1; bx += bay) ctx.fillRect(bx, top, 2, depth);
    ctx.fillRect(x, top < y + h / 2 ? top : top + depth - 2, w, 2);
    // wheel stops at the end of each bay
    const stopY = top < y + h / 2 ? top + 4 : top + depth - 8;
    for (let bx = x + bay / 2; bx < x + w; bx += bay) litBox(ctx, bx - 8, stopY, 16, 4, "#4a4f57");
  }
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y, 1, h);
}
