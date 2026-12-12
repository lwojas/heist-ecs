import { bloodFx } from "../../../data/heist/VisualStyle.js";

// The numbers behind the blood effects, with no Phaser in them so they can be tested.

const lerp = (range, t) => range[0] + (range[1] - range[0]) * t;

// A spray of droplets for one hit. `from` is where the shot came from (null if unknown),
// so the spray leaves the far side of the person; with no direction it goes anywhere.
export function sprayFor(region, damage, from, at, rnd) {
  const def = bloodFx.hit[region] ?? bloodFx.hit.torso;
  const angle = from ? Math.atan2(at.y - from.y, at.x - from.x) : rnd() * Math.PI * 2;
  const scale = Math.min(1.4, Math.max(0.6, damage / 30)); // a glancing hit sprays less than a heavy one
  return {
    count: Math.max(3, Math.round(def.count * scale)),
    angle,
    spread: from ? def.spread : Math.PI,
    speedMin: def.speed[0],
    speedMax: def.speed[1],
    lifeMin: def.life[0],
    lifeMax: def.life[1],
  };
}

// The burst when someone drops: wide, short, a little more than a hit
export function killBurst(from, at, rnd) {
  const def = bloodFx.kill;
  return {
    count: def.count,
    angle: from ? Math.atan2(at.y - from.y, at.x - from.x) : rnd() * Math.PI * 2,
    spread: def.spread,
    speedMin: def.speed[0],
    speedMax: def.speed[1],
    lifeMin: def.life[0],
    lifeMax: def.life[1],
  };
}

// Speed ranges (x and y) for a Phaser emitter that throws droplets around `angle`.
// Phaser takes a box of speeds, so the sideways allowance stands in for the cone's width.
export function speedBox(s) {
  const vx = Math.cos(s.angle);
  const vy = Math.sin(s.angle);
  const side = s.speedMax * Math.sin(Math.min(s.spread, Math.PI / 2));
  const wide = s.spread >= Math.PI ? s.speedMax : side;
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
  const [x0, x1] = span(vx * s.speedMin, vx * s.speedMax);
  const [y0, y1] = span(vy * s.speedMin, vy * s.speedMax);
  return { x: [x0 - wide * Math.abs(vy), x1 + wide * Math.abs(vy)], y: [y0 - wide * Math.abs(vx), y1 + wide * Math.abs(vx)] };
}

// A stain on the floor is a few overlapping blobs, so it is not a perfect circle.
// Deterministic from `seed` so a stain does not change shape as it grows.
export function stainBlobs(seed, radius) {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const blobs = [{ dx: 0, dy: 0, r: radius }];
  const extra = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < extra; i++) {
    const ang = rnd() * Math.PI * 2;
    blobs.push({ dx: Math.cos(ang) * radius * 0.55, dy: Math.sin(ang) * radius * 0.55, r: radius * (0.4 + rnd() * 0.35) });
  }
  return blobs;
}

export const poolRadius = (rnd) => lerp(bloodFx.pool.radius, rnd());
export const stainRadius = (rnd) => lerp(bloodFx.stain.radius, rnd());
export const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
