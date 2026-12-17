import { NavGrid } from "./NavGrid.js";
import { defaultRenewable } from "../../../data/heist/Recovery.js";
import { WALL, FORECOURT, yardOf } from "../../../data/heist/Establishments.js";
import { roles } from "../../../data/heist/Roles.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { weaponCrates, itemCrates } from "../../../data/heist/WeaponCrates.js";
import { items } from "../../../data/heist/Items.js";
import { traders, traderSites } from "../../../data/heist/Traders.js";
import { spawn, svc } from "./world.js";
import { randRange, randInt, withSeed } from "./rng.js";
import { palette, style } from "../../../data/heist/VisualStyle.js";
import { paintRoof, drawRoofTexture } from "./textures.js";
import { PITCH_RISE } from "./roofArt.js";
import { litBox, castShadow, seeded, dimRect } from "./paint.js";
import { drawFacade, drawBackWall, drawRoofSign } from "./facadeArt.js";
import { drawLamp, lampPool, lampHead } from "./streetArt.js";
import { lighting } from "../../../data/heist/Lighting.js";
import { drawProp, drawSearchable } from "./propArt.js";
import { drawYard } from "./yardArt.js";
import { drawGround, drawGutters, drawLot, spans, UNIT } from "./groundArt.js";
import { crossingRoads, junctionsOf, kindOf } from "../../../data/heist/maps/RoadKit.js";

// Everything about the world is built from data: CityLayout + establishment
// templates. buildNav() is pure and testable; renderCity() paints the
// background bitmap; spawnCity() creates the ECS entities.

// Where a building's power box stands, in world px: the template's spot, or its mirror image along the wall if
// a street lamp is in the way. Null when the template has none.
const LAMP_CLEARANCE = 40;
export function transformerRect(inst, tpl, lamps = []) {
  const t = tpl.transformer;
  if (!t) return null;
  const at = (rx) => ({ x: inst.x + rx, y: inst.y + t.y, w: t.w, h: t.h });
  const clear = (r) => lamps.every((l) => Math.hypot(l.x - (r.x + r.w / 2), l.y - (r.y + r.h / 2)) >= LAMP_CLEARANCE);
  const options = [at(t.x), at(tpl.w - t.x - t.w)];
  return options.find(clear) ?? options[0];
}

export function doorRects(inst, tpl) {
  const { x: ox, y: oy } = inst;
  return (tpl.doors ?? []).map((d) => {
    const half = d.width / 2;
    let rect;
    let exit;
    if (d.side === "n") {
      rect = { x: ox + d.at - half, y: oy, w: d.width, h: WALL };
      exit = { x: ox + d.at, y: oy + WALL / 2, nx: 0, ny: 1 };
    } else if (d.side === "s") {
      rect = { x: ox + d.at - half, y: oy + tpl.h - WALL, w: d.width, h: WALL };
      exit = { x: ox + d.at, y: oy + tpl.h - WALL / 2, nx: 0, ny: -1 };
    } else if (d.side === "w") {
      rect = { x: ox, y: oy + d.at - half, w: WALL, h: d.width };
      exit = { x: ox + WALL / 2, y: oy + d.at, nx: 1, ny: 0 };
    } else {
      rect = { x: ox + tpl.w - WALL, y: oy + d.at - half, w: WALL, h: d.width };
      exit = { x: ox + tpl.w - WALL / 2, y: oy + d.at, nx: -1, ny: 0 };
    }
    return { rect, exit: { ...exit, label: d.label, side: d.side } };
  });
}

export function buildNav(layout, templates) {
  const nav = new NavGrid(layout.width, layout.height, 20);
  const edge = 20;
  nav.blockRect(0, 0, layout.width, edge);
  nav.blockRect(0, layout.height - edge, layout.width, edge);
  nav.blockRect(0, 0, edge, layout.height);
  nav.blockRect(layout.width - edge, 0, edge, layout.height);
  for (const r of layout.roads) nav.markRoad(r.x, r.y, r.w, r.h);
  // Each building's south face is solid for its first nav cell (see style.facade)
  const face = style.facade.block;
  for (const s of layout.solids) {
    nav.blockRect(s.x, s.y, s.w, s.h);
    nav.blockRect(s.x, s.y + s.h, s.w, style.facade.tall.block);
  }
  for (const inst of layout.establishments) {
    const tpl = templates[inst.template];
    const { x, y } = inst;
    nav.blockRect(x, y, tpl.w, WALL);
    // The north wall's drawn face leans into the room (see drawBackWall), so one more cell of floor is solid
    nav.blockRect(x + WALL, y + WALL, tpl.w - WALL * 2, WALL);
    nav.blockRect(x, y + tpl.h - WALL, tpl.w, WALL);
    nav.blockRect(x, y, WALL, tpl.h);
    nav.blockRect(x + tpl.w - WALL, y, WALL, tpl.h);
    for (const w of tpl.walls ?? []) nav.blockRect(x + w.x, y + w.y, w.w, w.h);
    nav.blockRect(x, y + tpl.h, tpl.w, face);
    for (const { rect, exit } of doorRects(inst, tpl)) {
      nav.clearRect(rect.x, rect.y, rect.w, rect.h);
      if (exit.side === "n") nav.clearRect(rect.x, rect.y + WALL, rect.w, WALL);
      if (exit.side === "s") nav.clearRect(rect.x, y + tpl.h, rect.w, face);
    }
    for (const p of tpl.props ?? []) nav.blockLow(x + p.x, y + p.y, p.w, p.h);
    for (const p of tpl.extras ?? []) nav.blockLow(x + p.x, y + p.y, p.w, p.h);
    // the power box is low furniture outside the building: it stops movement, not sight
    const box = transformerRect(inst, tpl, layout.lamps);
    if (box) nav.blockLow(box.x, box.y, box.w, box.h);
    // A chainlink fence stops movement but not sight, so it is low furniture. The gate is the gap in the north run.
    const yard = yardOf(inst, tpl);
    if (yard) {
      const { rect, gate } = yard;
      nav.blockLow(rect.x, rect.y, WALL, rect.h);
      nav.blockLow(rect.x + rect.w - WALL, rect.y, WALL, rect.h);
      nav.blockLow(rect.x, rect.y, gate.x - gate.w / 2 - rect.x, WALL);
      nav.blockLow(gate.x + gate.w / 2, rect.y, rect.x + rect.w - (gate.x + gate.w / 2), WALL);
    }
  }
  return nav;
}

// ---------------------------------------------------------------- rendering

function noise(ctx, x, y, w, h, count, alpha) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * alpha})`;
    ctx.fillRect(x + Math.random() * w, y + Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2);
  }
}

function radial(ctx, x, y, r, color, alpha) {
  // eased falloff so pools blend into each other instead of ending in a visible edge
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) g.addColorStop(t, `rgba(${color},${alpha * (1 - t) ** 2.2})`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const floorStyles = {
  shop: { floor: "#7e8d96", line: "#66757e", light: "190,225,255" },
  luxe: { floor: "#3a3e47", line: "#2c3037", light: "255,225,190" },
  home: { floor: "#5e4630", line: "#4c3826", light: "255,200,140" },
};

// Concrete hard-standing in the pavement's own tone, with expansion joints and
// an inked kerb, so it belongs to the street instead of being a grey slab.
function drawForecourt(ctx, x, y, w, h) {
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x - 1, y, w + 2, h + 1);
  ctx.fillStyle = "#2d333b";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 1;
  // joints on every unit line, deeper every second one, so it meets the sidewalk's flags
  for (let gx = x + UNIT; gx < x + w; gx += UNIT) {
    ctx.fillStyle = (gx - x) % (UNIT * 2) === 0 ? "rgba(0,0,0,0.38)" : "rgba(0,0,0,0.22)";
    ctx.fillRect(gx, y, 1, h);
  }
  for (let gy = y + UNIT; gy < y + h; gy += UNIT) {
    ctx.fillStyle = (gy - y) % (UNIT * 2) === 0 ? "rgba(0,0,0,0.38)" : "rgba(0,0,0,0.22)";
    ctx.fillRect(x, gy, w, 1);
  }
  noise(ctx, x, y, w, h, 260, 0.1);
  // oil stains under the pumps' bays
  for (let i = 0; i < 3; i++) radial(ctx, x + 100 + i * 80, y + 90, 26, "0,0,0", 0.35);
  ctx.fillStyle = "#b8923a";
  ctx.fillRect(x, y + h - 4, w, 2.4);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x, y + h - 4, w, 0.8);
}

// A template's look, with the instance's own brand on top (name, colours, awning, goods)
export const facadeOf = (inst, tpl) => (tpl.facade ? { ...tpl.facade, ...(inst.facade ?? {}) } : null);

function facadeDoors(inst, tpl) {
  return doorRects(inst, tpl)
    .filter(({ exit }) => exit.side === "s")
    .map(({ rect }) => ({ x: rect.x + rect.w / 2, w: rect.w }));
}

function drawEstablishment(ctx, inst, tpl) {
  const { x, y } = inst;
  const look = floorStyles[tpl.palette] ?? floorStyles.shop;
  const face = style.facade.height;
  // exterior hard-standing for extras (forecourt)
  if (tpl.extras?.length) {
    drawForecourt(ctx, x - FORECOURT.side, y + tpl.h, tpl.w + FORECOURT.side * 2, FORECOURT.depth);
  }
  // a back garden behind the house, fenced
  const yard = yardOf(inst, tpl);
  if (yard) drawYard(ctx, yard.rect, yard.gate, x * 5 + y);
  // walls
  ctx.fillStyle = palette.wall;
  ctx.fillRect(x, y, tpl.w, tpl.h);
  ctx.strokeStyle = "#2a3039";
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 1, y - 1, tpl.w + 2, tpl.h + 2);
  if (tpl.facade) {
    const def = { ...facadeOf(inst, tpl), number: inst.number };
    drawFacade(ctx, { x, y: y + tpl.h, w: tpl.w }, def, facadeDoors(inst, tpl), seeded(x * 7 + y));
  }
  // floor
  const fx = x + WALL;
  const fy = y + WALL;
  const fw = tpl.w - WALL * 2;
  const fh = tpl.h - WALL * 2;
  ctx.fillStyle = look.floor;
  ctx.fillRect(fx, fy, fw, fh);
  ctx.strokeStyle = look.line;
  ctx.lineWidth = 1;
  for (let gx = fx; gx <= fx + fw; gx += 20) {
    ctx.beginPath();
    ctx.moveTo(gx + 0.5, fy);
    ctx.lineTo(gx + 0.5, fy + fh);
    ctx.stroke();
  }
  for (let gy = fy; gy <= fy + fh; gy += 20) {
    ctx.beginPath();
    ctx.moveTo(fx, gy + 0.5);
    ctx.lineTo(fx + fw, gy + 0.5);
    ctx.stroke();
  }
  noise(ctx, fx, fy, fw, fh, 140, 0.18);
  // Walls throw shadow onto the floor to their east and south sides (light from the top-left)
  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, fy, fw, fh);
  ctx.clip();
  castShadow(ctx, x, y, tpl.w, WALL, 10, 0.55);
  castShadow(ctx, x, y, WALL, tpl.h, 10, 0.4);
  for (const w of tpl.walls ?? []) castShadow(ctx, x + w.x, y + w.y, w.w, w.h, 10, 0.5);
  ctx.restore();
  const backDoors = doorRects(inst, tpl).filter(({ exit }) => exit.side === "n").map(({ rect }) => ({ x: rect.x, w: rect.w }));
  drawBackWall(ctx, { x: fx, y: fy, w: fw, h: fh }, look.light, seeded(x * 3 + y), backDoors);
  // internal walls
  for (const w of tpl.walls ?? []) {
    litBox(ctx, x + w.x, y + w.y, w.w, w.h, palette.wall);
  }
  // doors: floor-coloured opening with a frame
  for (const { rect } of doorRects(inst, tpl)) {
    ctx.fillStyle = look.floor;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = "#8c939c";
    if (rect.w > rect.h) {
      ctx.fillRect(rect.x, rect.y, 3, rect.h);
      ctx.fillRect(rect.x + rect.w - 3, rect.y, 3, rect.h);
    } else {
      ctx.fillRect(rect.x, rect.y, rect.w, 3);
      ctx.fillRect(rect.x, rect.y + rect.h - 3, rect.w, 3);
    }
  }
  // Painter's order: items further south are drawn later, over the faces of those behind
  const floorBottom = y + tpl.h - WALL;
  const items = [...(tpl.props ?? []), ...(tpl.extras ?? [])].sort((a, b) => a.y + a.h - (b.y + b.h));
  for (const p of items) {
    const outside = (tpl.extras ?? []).includes(p);
    drawProp(ctx, p.kind, x + p.x, y + p.y, p.w, p.h, outside ? Infinity : floorBottom - (y + p.y + p.h));
  }
  // Everything above is lit only by ambient light: dim it, then add the lights
  dimRect(ctx, x - 1, y - 1, tpl.w + 2, tpl.h + 2);
  if (tpl.extras?.length) dimRect(ctx, x - FORECOURT.side, y + tpl.h + face, tpl.w + FORECOURT.side * 2, FORECOURT.depth - face);
  // Its lights (interior pool, strip lights, door and window spill) are not baked: see lightsOf
}

const CURB = "#3a4048";

function manhole(ctx, x, y) {
  ctx.beginPath();
  ctx.arc(x, y, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, 6.4, 0, Math.PI * 2);
  ctx.fillStyle = "#262b32";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  for (let i = -4; i <= 4; i += 2) {
    ctx.moveTo(x - 4, y + i);
    ctx.lineTo(x + 4, y + i);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x - 4, y - 5.2, 5, 1);
}

function stormDrain(ctx, x, y, horizontal) {
  const w = horizontal ? UNIT : 6;
  const h = horizontal ? 6 : UNIT;
  ctx.fillStyle = palette.ink;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#1b1f26";
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  for (let i = 3; i < (horizontal ? w : h) - 2; i += 3) {
    if (horizontal) ctx.fillRect(x + i, y + 1, 1, h - 2);
    else ctx.fillRect(x + 1, y + i, w - 2, 1);
  }
}

function drawRoads(ctx, layout) {
  const rnd = seeded(layout.width + layout.height);
  for (const r of layout.roads) {
    ctx.fillStyle = palette.asphalt;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    noise(ctx, r.x, r.y, r.w, r.h, Math.floor((r.w * r.h) / 120), 0.12);
  }
  // Curbs run along each road but stop where another road crosses it
  // (otherwise a curb line is drawn across the other road's asphalt)
  ctx.fillStyle = CURB;
  for (const r of layout.roads) {
    const cross = crossingRoads(layout.roads, r);
    if (r.axis === "h") {
      for (const [a, b] of spans(r.x, r.x + r.w, cross.map((o) => [o.x, o.x + o.w]))) {
        ctx.fillRect(a, r.y - 3, b - a, 3);
        ctx.fillRect(a, r.y + r.h, b - a, 3);
      }
    } else {
      for (const [a, b] of spans(r.y, r.y + r.h, cross.map((o) => [o.y, o.y + o.h]))) {
        ctx.fillRect(r.x - 3, a, 3, b - a);
        ctx.fillRect(r.x + r.w, a, 3, b - a);
      }
    }
  }
  // curb face: a lit lip on the pavement side
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  for (const r of layout.roads) {
    const cross = crossingRoads(layout.roads, r);
    if (r.axis === "h") {
      for (const [a, b] of spans(r.x, r.x + r.w, cross.map((o) => [o.x, o.x + o.w]))) ctx.fillRect(a, r.y - 3, b - a, 1);
    } else {
      for (const [a, b] of spans(r.y, r.y + r.h, cross.map((o) => [o.y, o.y + o.h]))) ctx.fillRect(r.x - 3, a, 1, b - a);
    }
  }
  drawGutters(ctx, layout);
  // utility covers on the grid: manholes at the centre of a cell in a lane,
  // storm drains one cell wide along the kerb
  for (const r of layout.roads) {
    const along = r.axis === "h" ? r.w : r.h;
    for (let t = 180 + rnd() * 120; t < along - 120; t += 340 + rnd() * 220) {
      const at = Math.round(t / UNIT) * UNIT;
      const lane = rnd() > 0.5 ? UNIT * 1.5 : r.axis === "h" ? r.h - UNIT * 1.5 : r.w - UNIT * 1.5;
      if (r.axis === "h") manhole(ctx, r.x + at + UNIT / 2, r.y + lane);
      else manhole(ctx, r.x + lane, r.y + at + UNIT / 2);
      const edge = rnd() > 0.5 ? 0 : 1;
      const u = Math.round((t + 90 + rnd() * 80) / UNIT) * UNIT;
      if (r.axis === "h") stormDrain(ctx, r.x + u, edge ? r.y + r.h - 6 : r.y, true);
      else stormDrain(ctx, edge ? r.x + r.w - 6 : r.x, r.y + u, false);
    }
  }
  // lane markings
  ctx.fillStyle = "rgba(226,178,60,0.55)";
  for (const r of layout.roads.filter((r) => kindOf(r).marking)) {
    if (r.axis === "h") {
      for (let x = r.x; x < r.x + r.w; x += UNIT * 2) ctx.fillRect(x, r.y + r.h / 2 - 1, UNIT, 2);
    } else {
      for (let y = r.y; y < r.y + r.h; y += UNIT * 2) ctx.fillRect(r.x + r.w / 2 - 1, y, 2, UNIT);
    }
  }
  // crosswalks at each intersection
  ctx.fillStyle = "rgba(210,214,220,0.38)";
  // zebra stripes: half a unit wide, centred in each unit, two units deep, one
  // unit back from the junction; the tactile paving on the sidewalk matches
  const stripe = UNIT / 2;
  for (const { h, v, arms, crosswalk } of junctionsOf(layout.roads)) {
    if (!crosswalk) continue;
    for (let i = 0; i < v.w; i += UNIT) {
      if (arms.n) ctx.fillRect(v.x + i + stripe / 2, h.y - UNIT * 3, stripe, UNIT * 2);
      if (arms.s) ctx.fillRect(v.x + i + stripe / 2, h.y + h.h + UNIT, stripe, UNIT * 2);
    }
    for (let i = 0; i < h.h; i += UNIT) {
      if (arms.w) ctx.fillRect(v.x - UNIT * 3, h.y + i + stripe / 2, UNIT * 2, stripe);
      if (arms.e) ctx.fillRect(v.x + v.w + UNIT, h.y + i + stripe / 2, UNIT * 2, stripe);
    }
  }
  ctx.font = "14px Menlo, monospace";
  ctx.fillStyle = "rgba(210,214,220,0.16)";
  for (const r of layout.roads.filter((r) => kindOf(r).label)) {
    ctx.save();
    if (r.axis === "h") ctx.fillText(r.name.split("").join(" "), r.x + 300, r.y + r.h / 2 + 22);
    else {
      ctx.translate(r.x + r.w / 2 - 22, r.y + 300);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(r.name.split("").join(" "), 0, 0);
    }
    ctx.restore();
  }
}

// Every light in the city as data: gameplay numbers plus the visual glows (`pools`) that are drawn
// as sprites rather than baked, so a light can be switched off. Pure, so tests can call it.
// Each establishment's lights join a power group named after it; streetlights join "street".
export function lightsOf(layout, templates) {
  const out = [];
  const L = lighting;
  const pool = (x, y, radius, alpha, color, profile = "soft") => ({ x, y, radius, alpha, color, profile });
  layout.lamps.forEach((l, i) => {
    const at = lampPool(layout, l);
    const head = lampHead(layout, l);
    out.push({
      id: `lamp_${i}`,
      kind: "streetlamp",
      post: l,
      x: at.x,
      y: at.y,
      radius: L.streetlamp.radius,
      intensity: L.streetlamp.intensity,
      falloff: L.streetlamp.falloff,
      color: L.streetlamp.pool.color,
      groups: [L.groups.street],
      destructible: true,
      pools: [
        pool(at.x, at.y, L.streetlamp.pool.radius, L.streetlamp.pool.alpha, L.streetlamp.pool.color),
        pool(head.x, head.y, L.streetlamp.head.radius, L.streetlamp.head.alpha, L.streetlamp.head.color, "linear"),
      ],
    });
  });
  for (const inst of layout.establishments) {
    const tpl = templates[inst.template];
    const { x, y } = inst;
    const look = floorStyles[tpl.palette] ?? floorStyles.shop;
    const face = style.facade.height;
    const groups = [inst.id];
    // the room: one pool in the middle plus strip lights along the back wall
    const radius = Math.max(tpl.w, tpl.h) * L.interior.pool.scale;
    const fx = x + WALL;
    const fw = tpl.w - WALL * 2;
    const strips = Math.max(1, Math.floor(fw / L.interior.strip.spacing));
    const room = [pool(x + tpl.w / 2, y + tpl.h / 2, radius, L.interior.pool.alpha, look.light)];
    for (let i = 0; i < strips; i++) room.push(pool(fx + (fw / strips) * (i + 0.5), y + WALL + face + 6, L.interior.strip.radius, L.interior.strip.alpha, look.light, "linear"));
    out.push({
      id: `${inst.id}_interior`,
      kind: "interior",
      x: x + tpl.w / 2,
      y: y + tpl.h / 2,
      radius: radius * L.interior.reach,
      intensity: L.interior.intensity,
      falloff: L.interior.falloff,
      color: look.light,
      groups,
      pools: room,
    });
    doorRects(inst, tpl).forEach(({ exit }, i) => {
      const dx = exit.x - exit.nx * L.doorSpill.pool.offset;
      const dy = exit.y - exit.ny * L.doorSpill.pool.offset;
      out.push({
        id: `${inst.id}_door_${i}`,
        kind: "doorSpill",
        x: dx,
        y: dy,
        radius: L.doorSpill.radius,
        intensity: L.doorSpill.intensity,
        falloff: L.doorSpill.falloff,
        color: look.light,
        groups,
        pools: [pool(dx, dy, L.doorSpill.pool.radius, L.doorSpill.pool.alpha, look.light)],
      });
    });
    if (tpl.facade?.style === "shop") {
      const wx = x + tpl.w / 2;
      const wy = y + tpl.h + face + L.windowSpill.pool.drop;
      out.push({
        id: `${inst.id}_window`,
        kind: "windowSpill",
        x: wx,
        y: wy,
        radius: L.windowSpill.radius,
        intensity: L.windowSpill.intensity,
        falloff: L.windowSpill.falloff,
        color: look.light,
        groups,
        pools: [pool(wx, wy, tpl.w * L.windowSpill.pool.scale, L.windowSpill.pool.alpha, look.light)],
      });
    }
  }
  return out;
}

export function renderCity(layout, templates) {
  const c = document.createElement("canvas");
  c.width = layout.width;
  c.height = layout.height;
  const ctx = c.getContext("2d");
  // ground and sidewalks first, then the roads over them
  drawGround(ctx, layout);
  drawRoads(ctx, layout);
  for (const lot of layout.lots ?? []) drawLot(ctx, lot.x, lot.y, lot.w, lot.h);

  dimRect(ctx, 0, 0, c.width, c.height);
  // South faces first, then roofs, so overlapping buildings stack correctly
  const material = ["slate", "brick", "concrete", "dark"];
  layout.solids.forEach((s, i) => {
    const kind = s.kind === "precinct" ? "precinct" : "block";
    const doors = kind === "precinct" ? [{ x: s.x + s.w / 2, w: 44 }] : [];
    const def = { style: kind, material: s.material ?? (kind === "precinct" ? "slate" : material[i % material.length]) };
    drawFacade(ctx, { x: s.x, y: s.y + s.h, w: s.w, h: style.facade.tall.height }, def, doors, seeded(s.x + s.y));
  });
  for (const s of layout.solids) {
    paintRoof(ctx, s.x, s.y, s.w, s.h, s.x + s.y);
    if (s.sign && s.kind !== "precinct") drawRoofSign(ctx, { x: s.x, y: s.y, w: s.w, h: s.h }, { sign: s.sign, signColor: s.signColor ?? "#c9d2dc" });
    if (s.kind === "precinct") {
      ctx.fillStyle = "#1b2a4f";
      ctx.fillRect(s.x + 20, s.y + s.h - 30, 120, 12);
      dimRect(ctx, s.x + 20, s.y + s.h - 30, 120, 12);
      drawRoofSign(ctx, { x: s.x, y: s.y, w: s.w, h: s.h }, { sign: "POLICE", signColor: "#8fb4ff" });
    }
  }
  for (const inst of layout.establishments) drawEstablishment(ctx, inst, templates[inst.template]);
  for (const s of layout.searchables) {
    drawSearchable(ctx, s);
    dimRect(ctx, s.x - 20, s.y - 12, 40, 39);
  }
  for (const l of layout.lamps) drawLamp(ctx, layout, l);
  return c;
}

// --------------------------------------------------------------- spawning

function rollPersonality(role) {
  const roll = ([a, b]) => randRange(a, b);
  const p = role.personality;
  return {
    courage: roll(p.courage),
    aggression: roll(p.aggression),
    compliance: roll(p.compliance),
    civic: roll(p.civic),
    weights: role.weights,
  };
}

// `components` adds to or overrides what the NPC is spawned with (a trader's shelf and its interaction)
export function spawnNpc(roleId, x, y, { establishmentId = null, route = [], facing, uniqueId, components = {} } = {}) {
  const role = roles[roleId];
  const weapon = role.weapon ? weapons[role.weapon] : null;
  const alarmId =
    role.alarm === "button" && establishmentId ? svc("City").alarmIds[establishmentId]?.[0] ?? null : null;
  const entity = spawn(
    "npc",
    {
      Position: { x, y },
      SpriteComponent: { spriteKey: role.sprite, layer: "fg2" },
      ActorComponent: { role: roleId, faction: "civilian", name: role.label, staff: role.staff, phone: role.phone, radius: 9 },
      HealthComponent: { health: role.health },
      PersonalityComponent: rollPersonality(role),
      MindComponent: { home: { x, y }, routine: role.routine, route, noise: randRange(-0.12, 0.12) },
      AppearanceComponent: { tags: [...role.appearance] },
      WeaponHolderComponent: weapon ? { weaponId: role.weapon, mag: weapon.magSize, reserve: 14 } : { weaponId: null },
      AimComponent: { spreadMult: 2.2 },
      AlarmAccessComponent: { kind: role.alarm, alarmId, reach: 70 },
      ...(role.phone ? { HackableComponent: { hacks: ["overload_phone"] } } : {}), // a phone is something to hack
      MoveComponent: { speed: role.routine === "walk" ? 62 : 70, facing: facing ?? 0 },
      ...components,
    },
    uniqueId,
  );
  const mind = entity.getComponent("MindComponent");
  mind.establishmentId = establishmentId;
  mind.homeFacing = facing;
  return entity;
}

export function spawnEstablishment(inst, tpl, city) {
  const { id, x, y } = inst;
  const doors = doorRects(inst, tpl);
  const bounds = { x, y, w: tpl.w, h: tpl.h };
  const roofKey = `roof_${id}`;
  // a pitched roof's ridge stands above its eaves, so its sprite reaches north of the footprint
  const pitched = tpl.roof === "pitched";
  const roof = { key: roofKey, pitched, x, y: pitched ? y - PITCH_RISE : y, w: tpl.w, h: pitched ? tpl.h + PITCH_RISE : tpl.h };
  const est = spawn(
    "establishment",
    {
      Position: { x, y },
      EstablishmentComponent: { id, template: inst.template, kind: tpl.kind, name: tpl.name, bounds, exits: doors.map((d) => d.exit) },
      BuildingDamageComponent: {
        kind: "establishment",
        bounds,
        faceHeight: style.facade.height,
        roof,
        doors: doors.map(({ rect, exit }) => ({ rect, nx: exit.nx, ny: exit.ny, side: exit.side })),
      },
    },
    id,
  );
  const ec = est.getComponent("EstablishmentComponent");
  city.alarmIds[id] = [];

  (tpl.alarms ?? []).forEach((a, i) => {
    const alarmId = `${id}_alarm_${i}`;
    spawn("alarm", { Position: { x: x + a.at.x, y: y + a.at.y }, AlarmComponent: { establishmentId: id, silent: a.silent } }, alarmId);
    ec.alarmIds.push(alarmId);
    city.alarmIds[id].push(alarmId);
  });
  (tpl.cctv ?? []).forEach((c, i) => {
    const camId = `${id}_cctv_${i}`;
    spawn("cctv", { Position: { x: x + c.at.x, y: y + c.at.y }, CCTVComponent: { establishmentId: id, angle: c.angle } }, camId);
    ec.cctvIds.push(camId);
  });
  const box = transformerRect(inst, tpl, city.layout?.lamps);
  if (box) {
    const label = facadeOf(inst, tpl)?.sign ?? tpl.name;
    spawn(
      "transformer",
      {
        Position: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
        PowerSwitchComponent: { groupId: id, label },
        HackableComponent: { hacks: ["disable_power"], label: `TRANSFORMER · ${label}` },
        InteractableComponent: { action: "toggle_power", prompt: `CUT POWER · ${label}`, range: 48, holdTime: 1.2, data: { groupId: id } },
      },
      `${id}_transformer`,
    );
  }
  const recovery = est.getComponent("RecoveryComponent");
  (tpl.loot ?? []).forEach((l, i) => {
    const amount = randInt(l.amount[0], l.amount[1]);
    const prompt = l.kind === "cash" ? `TAKE CASH FROM ${l.name}` : `SMASH & GRAB ${l.name}`;
    const lootId = `${id}_loot_${i}`;
    spawn(
      "loot",
      {
        Position: { x: x + l.at.x, y: y + l.at.y },
        LootComponent: {
          kind: l.kind,
          name: l.name,
          amount: Math.round(amount / 10) * 10,
          renewable: l.renewable ?? defaultRenewable[l.kind],
          takeTime: l.takeTime,
          noise: l.noise ?? 0,
          guard: l.guard,
          establishmentId: id,
        },
        InteractableComponent: { action: "take_loot", prompt, range: 58, holdTime: l.takeTime },
      },
      lootId,
    );
    recovery.lootIds.push(lootId);
  });
  (tpl.searchables ?? []).forEach((s, i) => {
    const searchId = `${id}_search_${i}`;
    spawn(
      "searchable",
      {
        Position: { x: x + s.at.x, y: y + s.at.y },
        SearchableComponent: { table: s.table, name: s.name, establishmentId: id },
        InteractableComponent: { action: "search", prompt: `SEARCH ${s.name}`, range: 44, holdTime: 1.2 },
      },
      searchId,
    );
    recovery.searchableIds.push(searchId);
  });
  // The roof sits above everything inside and fades when you step in
  if (typeof game !== "undefined" && game.cache?.addImage) {
    const roofTexture = drawRoofTexture(tpl.w, tpl.h, x + y, tpl.roof);
    if (facadeOf(inst, tpl)?.sign) drawRoofSign(roofTexture.getContext("2d"), { x: 0, y: 0, w: tpl.w, h: tpl.h }, facadeOf(inst, tpl));
    game.cache.addImage(roofKey, "", roofTexture);
  }
  spawn("roof", { Position: { x, y: roof.y }, SpriteComponent: { spriteKey: roofKey, layer: "fg5" }, RoofComponent: { establishmentId: id } });

  for (const n of tpl.npcs ?? []) {
    const route = (n.route ?? []).map((p) => ({ x: x + p.x, y: y + p.y }));
    const slot = { role: n.role, at: { x: x + n.at.x, y: y + n.at.y }, route, facing: n.facing, npcId: null };
    recovery.slots.push(slot);
    const npc = spawnNpc(n.role, slot.at.x, slot.at.y, { establishmentId: id, route, facing: n.facing });
    slot.npcId = npc.id;
    if (roles[n.role].staff) ec.staffIds.push(npc.id);
  }
}

// Test caches just below the first stash locker (see data/heist/WeaponCrates.js)
function spawnItemCrates(locker) {
  if (!locker) return;
  for (const c of itemCrates) {
    spawn("item_crate", {
      Position: { x: locker.x + c.offset.x, y: locker.y + c.offset.y },
      ItemCrateComponent: { itemId: c.itemId },
      InteractableComponent: { action: "open_item_crate", prompt: `OPEN CRATE · ${items[c.itemId].name}`, range: 44, holdTime: 0.6 },
    });
  }
}

// A secluded spot for a trader: the nearest pedestrian gap between buildings that is at least `distance` px from
// the start (the narrowest ground the map keeps clear), failing that any such gap, failing that beside the second
// stash locker. Never beside the player's start, so the way to it is part of the game.
export function traderSpot(layout, distance) {
  const far = (p) => Math.hypot(p.x - layout.playerStart.x, p.y - layout.playerStart.y);
  const gaps = (layout.alleys ?? []).filter((a) => !a.vehicle).map((a) => ({ x: Math.round((a.x + a.w / 2) / 20) * 20, y: Math.round((a.y + a.h / 2) / 20) * 20, narrow: a.h >= a.w }));
  const pool = gaps.filter((p) => p.narrow && far(p) >= distance);
  const pick = (pool.length ? pool : gaps.filter((p) => far(p) >= distance)).sort((a, b) => far(a) - far(b))[0];
  if (pick) return { x: pick.x, y: pick.y };
  const locker = layout.deposits[1] ?? layout.deposits[0];
  return { x: locker.x + 120, y: locker.y };
}

const TRADER_SEED = 0x7ade; // a trader rolls on its own stream, so adding one leaves every other roll as it was

function spawnTraders(layout) {
  for (const site of traderSites) {
    const def = traders[site.trader];
    const at = site.at ?? traderSpot(layout, site.distance);
    spawn("trader_stall", { Position: { x: at.x + 24, y: at.y } });
    spawnTrader(site.trader, at, { uniqueId: `trader_${site.trader}` });
  }
}

// One trader on their spot. `shelf` carries a predecessor's stock and restock time to whoever replaces them.
export function spawnTrader(traderId, home, { uniqueId, shelf = {} } = {}) {
  const def = traders[traderId];
  return withSeed(TRADER_SEED, () =>
    spawnNpc(def.role, home.x, home.y, {
      facing: Math.PI / 2,
      uniqueId,
      components: {
        TraderComponent: { traderId, home: { ...home }, ...shelf },
        InteractableComponent: { action: "trade", prompt: `TRADE · ${def.name}`, range: 52 },
      },
    }),
  );
}

function spawnWeaponCrates(locker) {
  if (!locker) return;
  for (const c of weaponCrates) {
    const name = weapons[c.weaponId].name;
    spawn("weapon_crate", {
      Position: { x: locker.x + c.offset.x, y: locker.y + c.offset.y },
      WeaponCrateComponent: { weaponId: c.weaponId, ammo: c.ammo ?? null },
      InteractableComponent: { action: "open_crate", prompt: `OPEN CRATE · ${name}`, range: 44, holdTime: 0.6 },
    });
  }
}

export function spawnCity(layout, templates) {
  const city = svc("City");
  city.alarmIds = {};
  for (const inst of layout.establishments) spawnEstablishment(inst, templates[inst.template], city);
  layout.solids.forEach((s, i) => {
    const precinct = s.kind === "precinct";
    spawn(
      "building",
      {
        Position: { x: s.x, y: s.y },
        BuildingDamageComponent: {
          kind: precinct ? "precinct" : "block",
          bounds: { x: s.x, y: s.y, w: s.w, h: s.h },
          faceHeight: style.facade.tall.height,
          houses: precinct ? "police_station" : null,
        },
      },
      `block_${i}`,
    );
  });
  for (const p of layout.pedestrians) {
    spawnNpc("pedestrian", p.route[0].x, p.route[0].y, { route: p.route.map((r) => ({ ...r })) });
  }
  for (const v of layout.vehicles) {
    spawn("vehicle", {
      Position: { x: v.x, y: v.y },
      SpriteComponent: { spriteKey: `car_${v.color}`, layer: "fg1" },
      VehicleComponent: { kind: "civilian", model: v.model, angle: v.angle, locked: v.locked, color: v.color },
    });
  }
  for (const s of layout.searchables) {
    spawn("searchable", {
      Position: { x: s.x, y: s.y },
      SearchableComponent: { table: s.table, name: s.name },
      InteractableComponent: { action: "search", prompt: `SEARCH ${s.name}`, range: 44, holdTime: 1.2 },
    });
  }
  for (const d of layout.deposits) {
    spawn("deposit", { Position: { x: d.x, y: d.y }, InteractableComponent: { action: "deposit", prompt: `DEPOSIT CASH · ${d.name}`, range: 54, holdTime: 0.9 } });
  }
  for (const l of lightsOf(layout, templates)) {
    const { id, post, pools, destructible, ...light } = l;
    spawn(
      "light",
      {
        Position: { x: (post ?? l).x, y: (post ?? l).y },
        LightSourceComponent: { ...light, destructible, pools },
        ...(destructible ? { HittableComponent: { radius: lighting.streetlamp.hitRadius, kind: "light" } } : {}),
      },
      id,
    );
  }
  spawnTraders(layout);
  spawnWeaponCrates(layout.deposits[0]);
  spawnItemCrates(layout.deposits[0]);
  spawn("run_state", { RunStateComponent: {} }, "run");
  return spawn(
    "player",
    {
      Position: { ...layout.playerStart },
      BombCollarComponent: {},
    },
    "player",
  );
}
