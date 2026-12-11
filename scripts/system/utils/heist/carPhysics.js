import { clamp } from "./geometry.js";

// Lightweight 2D rigid-body car model, pure maths (no Phaser, no entities).
//
// Each car is an oriented box with position, velocity, heading and yaw rate.
//  - Driving uses a "bicycle" tyre model: front and rear axles each push sideways
//    against their own slip, up to a grip limit. Steering alone therefore turns a
//    rolling car, and a car thrown sideways keeps sliding until the tyres bite.
//  - Collisions are impulse based (mass, rotational inertia, restitution, friction)
//    so off-centre hits spin cars, heavy cars bully light ones, and glancing blows
//    scrape and slew. Walls are the NavGrid's blocked cells, treated as static boxes.
// Handling and weight come from the vehicle's `handling` (data/heist/VehicleModels.js).

const SLOP = 0.05; // px of overlap tolerated so resting contact does not jitter
const REST_SPEED = 25; // approach speeds below this do not bounce

const YAW_DAMP = 0.8; // 1/s, keeps a slide from winding up into an endless spin

// Sideways tyre force: linear for small slip, then rolls off smoothly to the grip limit
const tyre = (demand, limit) => limit * Math.tanh(demand / limit);

// `body` is { x, y, v } where v is a VehicleComponent
export function integrate(body, dt, { throttle, steer, maxSpeed }) {
  const v = body.v;
  const h = v.handling;
  const cos = Math.cos(v.angle);
  const sin = Math.sin(v.angle);
  const vf = v.vx * cos + v.vy * sin;
  const vl = -v.vx * sin + v.vy * cos;

  // Steering: the wheel angle chases the input, and turns less sharply at speed
  const speedFrac = clamp(Math.abs(vf) / h.maxSpeed, 0, 1);
  const lock = h.steerLow + (h.steerHigh - h.steerLow) * speedFrac;
  v.steerAngle += clamp(steer * lock - v.steerAngle, -h.steerRate * dt, h.steerRate * dt);
  const cd = Math.cos(v.steerAngle);
  const sd = Math.sin(v.steerAngle);

  // Engine, brakes and resistance along the heading
  let af = 0;
  if (throttle > 0) af = vf < 0 ? h.brake * throttle : h.accel * throttle * clamp(1 - (vf / maxSpeed) ** 3, 0, 1); // holds full push until near top speed
  else if (throttle < 0) {
    const reverseTop = maxSpeed * h.reverseFrac;
    af = vf > 0 ? h.brake * throttle : h.accel * 0.6 * throttle * clamp(1 - (Math.abs(vf) / reverseTop) ** 3, 0, 1);
  } else af = -Math.sign(vf) * Math.min(Math.abs(vf) / dt, h.roll);
  if (v.handbrake) af -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, h.brake * 0.15);
  af -= h.drag * vf;
  if (vf > maxSpeed) af -= (vf - maxSpeed) * 2; // shoved or damaged past the limit: bleed it off

  // Tyres: sideways force opposes each axle's slip, capped at the grip limit
  const slipFront = (vl + v.spin * h.cgToFront) * cd - vf * sd;
  const slipRear = vl - v.spin * h.cgToRear;
  // Rear-wheel drive: the harder the engine pushes, the less grip is left for cornering
  const powerLoad = clamp(h.accel / h.rearGrip, 0, 1) * Math.max(throttle, 0);
  const rearGrip = (v.handbrake ? h.rearGrip * 0.22 : h.rearGrip) * (1 - 0.3 * powerLoad);
  const front = -tyre(h.cornering * slipFront, h.grip);
  const rear = -tyre(h.cornering * slipRear, rearGrip);
  af -= front * sd;
  const al = front * cd + rear;
  const yawAccel = (h.cgToFront * front * cd - h.cgToRear * rear) / h.yawGyration2 - v.spin * YAW_DAMP;

  v.vx += (af * cos - al * sin) * dt;
  v.vy += (af * sin + al * cos) * dt;
  v.spin += yawAccel * dt;
  v.angle += v.spin * dt;
  body.x += v.vx * dt;
  body.y += v.vy * dt;

  // Settle: a coasting car at a crawl simply stops
  if (!throttle && Math.hypot(v.vx, v.vy) < 4 && Math.abs(v.spin) < 0.08) {
    v.vx = v.vy = v.spin = 0;
  }
  v.speed = v.vx * Math.cos(v.angle) + v.vy * Math.sin(v.angle);
}

// ---- Collision shapes ----

function shapeOf(body) {
  const v = body.v;
  const c = Math.cos(v.angle);
  const s = Math.sin(v.angle);
  return { x: body.x, y: body.y, c, s, hl: v.handling.length / 2, hw: v.handling.width / 2 };
}

function corners(sh) {
  const out = [];
  for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const lx = a * sh.hl;
    const ly = b * sh.hw;
    out.push({ x: sh.x + lx * sh.c - ly * sh.s, y: sh.y + lx * sh.s + ly * sh.c });
  }
  return out;
}

// Mean of the corners that are furthest along `dir` (the ones driven into the other body)
function deepestPoint(points, ox, oy, dx, dy) {
  let best = -Infinity;
  for (const p of points) best = Math.max(best, (p.x - ox) * dx + (p.y - oy) * dy);
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const p of points) {
    if ((p.x - ox) * dx + (p.y - oy) * dy > best - 1) {
      sx += p.x;
      sy += p.y;
      n++;
    }
  }
  return { x: sx / n, y: sy / n };
}

// Separating-axis test between two oriented boxes. n points from A to B.
function satBoxes(A, B) {
  const axes = [
    { x: A.c, y: A.s, owner: "A" },
    { x: -A.s, y: A.c, owner: "A" },
    { x: B.c, y: B.s, owner: "B" },
    { x: -B.s, y: B.c, owner: "B" },
  ];
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  let best = null;
  for (const u of axes) {
    const ra = A.hl * Math.abs(u.x * A.c + u.y * A.s) + A.hw * Math.abs(-u.x * A.s + u.y * A.c);
    const rb = B.hl * Math.abs(u.x * B.c + u.y * B.s) + B.hw * Math.abs(-u.x * B.s + u.y * B.c);
    const d = dx * u.x + dy * u.y;
    const overlap = ra + rb - Math.abs(d);
    if (overlap <= 0) return null;
    if (!best || overlap < best.depth) best = { depth: overlap, nx: d >= 0 ? u.x : -u.x, ny: d >= 0 ? u.y : -u.y, owner: u.owner };
  }
  // The incident body's corner(s) that went deepest through the reference face
  const point =
    best.owner === "A"
      ? deepestPoint(corners(B), A.x, A.y, -best.nx, -best.ny)
      : deepestPoint(corners(A), B.x, B.y, best.nx, best.ny);
  return { ...best, point };
}

// A blocked NavGrid cell as a box. `skipX/skipY` say which cell faces are interior to a
// larger wall, where a contact normal would be a ghost.
function satBoxCell(A, cx, cy, cell, nav) {
  const x0 = cx * cell;
  const y0 = cy * cell;
  const mx = x0 + cell / 2;
  const my = y0 + cell / 2;
  const dx = mx - A.x;
  const dy = my - A.y;
  const ex = A.hl * Math.abs(A.c) + A.hw * Math.abs(A.s);
  const ey = A.hl * Math.abs(A.s) + A.hw * Math.abs(A.c);
  let best = null;
  const consider = (depth, nx, ny) => {
    if (!best || depth < best.depth) best = { depth, nx, ny };
  };
  // Cell faces (only exposed ones)
  const px = ex + cell / 2 - Math.abs(dx);
  const py = ey + cell / 2 - Math.abs(dy);
  if (px <= 0 || py <= 0) return null;
  const sx = dx >= 0 ? 1 : -1;
  const sy = dy >= 0 ? 1 : -1;
  if (!nav.isSolidCell(cx - sx, cy)) consider(px, sx, 0);
  if (!nav.isSolidCell(cx, cy - sy)) consider(py, 0, sy);
  // Car faces
  for (const u of [{ x: A.c, y: A.s }, { x: -A.s, y: A.c }]) {
    const ra = A.hl * Math.abs(u.x * A.c + u.y * A.s) + A.hw * Math.abs(-u.x * A.s + u.y * A.c);
    const rc = (cell / 2) * (Math.abs(u.x) + Math.abs(u.y));
    const d = dx * u.x + dy * u.y;
    const overlap = ra + rc - Math.abs(d);
    if (overlap <= 0) return null;
    consider(overlap, d >= 0 ? u.x : -u.x, d >= 0 ? u.y : -u.y);
  }
  if (!best) return null;
  return { ...best, point: deepestPoint(corners(A), A.x, A.y, best.nx, best.ny) };
}

// ---- Impulse resolution ----

// Normal + friction impulse between two bodies (b = null means an immovable wall).
// Returns the normal impulse magnitude (0 if they were already separating).
function applyImpulse(a, b, hit, restitution, friction) {
  const va = a.v;
  const ma = va.handling.mass;
  const ia = ma * va.handling.yawGyration2;
  const mb = b ? b.v.handling.mass : Infinity;
  const ib = b ? mb * b.v.handling.yawGyration2 : Infinity;
  const { nx, ny } = hit;
  const rax = hit.point.x - a.x;
  const ray = hit.point.y - a.y;
  const rbx = b ? hit.point.x - b.x : 0;
  const rby = b ? hit.point.y - b.y : 0;

  const relative = () => {
    const ax = va.vx - va.spin * ray;
    const ay = va.vy + va.spin * rax;
    const bx = b ? b.v.vx - b.v.spin * rby : 0;
    const by = b ? b.v.vy + b.v.spin * rbx : 0;
    return { x: bx - ax, y: by - ay };
  };
  const apply = (jx, jy) => {
    va.vx -= jx / ma;
    va.vy -= jy / ma;
    va.spin -= (rax * jy - ray * jx) / ia;
    if (b) {
      b.v.vx += jx / mb;
      b.v.vy += jy / mb;
      b.v.spin += (rbx * jy - rby * jx) / ib;
    }
  };
  // Effective inverse mass along direction (ux, uy) through the contact point
  const inv = (ux, uy) => {
    const ta = rax * uy - ray * ux;
    const tb = b ? rbx * uy - rby * ux : 0;
    return 1 / ma + (b ? 1 / mb : 0) + (ta * ta) / ia + (b ? (tb * tb) / ib : 0);
  };

  let rel = relative();
  const vn = rel.x * nx + rel.y * ny;
  if (vn >= 0) return 0;
  const e = -vn < REST_SPEED ? 0 : restitution;
  const j = (-(1 + e) * vn) / inv(nx, ny);
  apply(j * nx, j * ny);

  // Coulomb friction along the contact: scrapes speed off and slews the cars round
  rel = relative();
  const tx = -ny;
  const ty = nx;
  const vt = rel.x * tx + rel.y * ty;
  const jt = clamp(-vt / inv(tx, ty), -friction * j, friction * j);
  apply(jt * tx, jt * ty);
  return j;
}

function separate(a, b, hit) {
  const wa = 1 / a.v.handling.mass;
  const wb = b ? 1 / b.v.handling.mass : 0;
  const push = Math.max(hit.depth - SLOP, 0) / (wa + wb);
  a.x -= hit.nx * push * wa;
  a.y -= hit.ny * push * wa;
  if (b) {
    b.x += hit.nx * push * wb;
    b.y += hit.ny * push * wb;
  }
}

// Car against car. `onHit(a, b, speedChangeA, speedChangeB)` reports the crash strength.
export function collideCars(a, b, onHit) {
  const hit = satBoxes(shapeOf(a), shapeOf(b));
  if (!hit) return false;
  const restitution = (a.v.handling.restitution + b.v.handling.restitution) / 2;
  const friction = Math.sqrt(a.v.handling.friction * b.v.handling.friction);
  const j = applyImpulse(a, b, hit, restitution, friction);
  separate(a, b, hit);
  if (j > 0) onHit?.(a, b, j / a.v.handling.mass, j / b.v.handling.mass);
  return true;
}

// Car against the NavGrid walls. `onHit(car, speedChange)` reports the crash strength.
export function collideWalls(a, nav, onHit) {
  const cell = nav.cell;
  for (let pass = 0; pass < 4; pass++) {
    const sh = shapeOf(a);
    const r = Math.hypot(sh.hl, sh.hw);
    const x0 = nav.cellOf(sh.x - r);
    const x1 = nav.cellOf(sh.x + r);
    const y0 = nav.cellOf(sh.y - r);
    const y1 = nav.cellOf(sh.y + r);
    let deepest = null;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!nav.isSolidCell(cx, cy)) continue;
        const hit = satBoxCell(sh, cx, cy, cell, nav);
        if (hit && (!deepest || hit.depth > deepest.depth)) deepest = hit;
      }
    }
    if (!deepest) return;
    const j = applyImpulse(a, null, deepest, a.v.handling.wallRestitution, 0.3);
    separate(a, null, deepest);
    if (j > 0) onHit?.(a, j / a.v.handling.mass);
  }
}

// ---- Cars and people on foot ----

// Deepest push-out of a circle (px, py, pr) from a car's box, or null.
// Returns the unit normal pointing from the car to the circle, plus the contact point.
export function circleVsCar(body, px, py, pr) {
  const sh = shapeOf(body);
  const dx = px - sh.x;
  const dy = py - sh.y;
  const lx = dx * sh.c + dy * sh.s;
  const ly = -dx * sh.s + dy * sh.c;
  const cx = clamp(lx, -sh.hl, sh.hl);
  const cy = clamp(ly, -sh.hw, sh.hw);
  let nlx = lx - cx;
  let nly = ly - cy;
  let depth;
  if (nlx === 0 && nly === 0) {
    // Centre inside the box: leave by the nearest face
    const out = [sh.hl - lx, lx + sh.hl, sh.hw - ly, ly + sh.hw];
    const k = out.indexOf(Math.min(...out));
    [nlx, nly] = [[1, 0], [-1, 0], [0, 1], [0, -1]][k];
    depth = out[k] + pr;
  } else {
    const d = Math.hypot(nlx, nly);
    if (d >= pr) return null;
    depth = pr - d;
    nlx /= d;
    nly /= d;
  }
  return {
    depth,
    nx: nlx * sh.c - nly * sh.s,
    ny: nlx * sh.s + nly * sh.c,
    cx: sh.x + cx * sh.c - cy * sh.s,
    cy: sh.y + cx * sh.s + cy * sh.c,
  };
}

// World velocity of the car's body at a point
export function velocityAt(body, x, y) {
  const v = body.v;
  return { x: v.vx - v.spin * (y - body.y), y: v.vy + v.spin * (x - body.x) };
}
