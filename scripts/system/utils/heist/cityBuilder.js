import { NavGrid } from "./NavGrid.js";
import { WALL } from "../../../data/heist/Establishments.js";
import { roles } from "../../../data/heist/Roles.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { runConfig } from "../../../data/heist/RunConfig.js";
import { spawn, svc } from "./world.js";
import { randRange, randInt } from "./rng.js";
import { palette, style } from "../../../data/heist/VisualStyle.js";
import { paintRoof, drawRoofTexture } from "./textures.js";
import { litBox, castShadow, seeded, shade } from "./paint.js";
import { drawFacade } from "./facadeArt.js";

// Everything about the world is built from data: CityLayout + establishment
// templates. buildNav() is pure and testable; renderCity() paints the
// background bitmap; spawnCity() creates the ECS entities.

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
    nav.blockRect(s.x, s.y + s.h, s.w, face);
  }
  for (const inst of layout.establishments) {
    const tpl = templates[inst.template];
    const { x, y } = inst;
    nav.blockRect(x, y, tpl.w, WALL);
    nav.blockRect(x, y + tpl.h - WALL, tpl.w, WALL);
    nav.blockRect(x, y, WALL, tpl.h);
    nav.blockRect(x + tpl.w - WALL, y, WALL, tpl.h);
    for (const w of tpl.walls ?? []) nav.blockRect(x + w.x, y + w.y, w.w, w.h);
    nav.blockRect(x, y + tpl.h, tpl.w, face);
    for (const { rect, exit } of doorRects(inst, tpl)) {
      nav.clearRect(rect.x, rect.y, rect.w, rect.h);
      if (exit.side === "s") nav.clearRect(rect.x, y + tpl.h, rect.w, face);
    }
    for (const p of tpl.props ?? []) nav.blockLow(x + p.x, y + p.y, p.w, p.h);
    for (const p of tpl.extras ?? []) nav.blockLow(x + p.x, y + p.y, p.w, p.h);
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
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, `rgba(${color},${alpha})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const floorStyles = {
  shop: { floor: "#7e8d96", line: "#66757e", light: "190,225,255" },
  luxe: { floor: "#3a3e47", line: "#2c3037", light: "255,225,190" },
  home: { floor: "#5e4630", line: "#4c3826", light: "255,200,140" },
};

// Furniture: soft shadow, ink outline, lit top-left edge (see paint.litBox)
function drawProp(ctx, kind, x, y, w, h) {
  castShadow(ctx, x, y, w, h, 5, 0.34);
  switch (kind) {
    case "counter": {
      litBox(ctx, x, y, w, h, "#5a616c");
      ctx.fillStyle = "#2b2f36";
      ctx.fillRect(x + 3, y + h - 5, w - 6, 2);
      // till, card reader and a few items on the top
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
      const goods = ["#c94a3a", "#d9b24a", "#4a8cc9", "#58a868", "#a8a8b0"];
      const long = w > h;
      for (let i = 0; i < (long ? w : h) / 7 - 1; i++) {
        ctx.fillStyle = goods[i % goods.length];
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
    case "pump":
      litBox(ctx, x - 6, y - 6, w + 12, h + 12, "#3a3f47");
      litBox(ctx, x, y, w, h, "#d8dde4");
      ctx.fillStyle = "#c0392b";
      ctx.fillRect(x + 1, y + 1, w - 2, 8);
      ctx.fillStyle = "#101418";
      ctx.fillRect(x + 4, y + 14, w - 8, 6);
      ctx.fillStyle = "#7fd0c4";
      ctx.fillRect(x + 5, y + 15, 6, 2);
      break;
    default:
      litBox(ctx, x, y, w, h, "#555");
  }
}

// Strip lights along the north wall, with their pool of light on the floor
function ceilingLights(ctx, x, y, w, light) {
  const count = Math.max(1, Math.floor(w / 190));
  for (let i = 0; i < count; i++) {
    const cx = x + (w / count) * (i + 0.5);
    ctx.fillStyle = palette.ink;
    ctx.fillRect(cx - 24, y - 1, 48, 6);
    ctx.fillStyle = "#e9f6ff";
    ctx.fillRect(cx - 22, y, 44, 3);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    radial(ctx, cx, y + 14, 70, light, 0.14);
    ctx.restore();
  }
}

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
    ctx.fillStyle = "#30353c";
    ctx.fillRect(x - 40, y + tpl.h, tpl.w + 80, 150);
    ctx.fillStyle = "#e0b34a";
    ctx.fillRect(x - 40, y + tpl.h + 148, tpl.w + 80, 3);
  }
  castShadow(ctx, x, y, tpl.w, tpl.h + face, 12, 0.5);
  // walls
  ctx.fillStyle = palette.wall;
  ctx.fillRect(x, y, tpl.w, tpl.h);
  ctx.strokeStyle = "#2a3039";
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 1, y - 1, tpl.w + 2, tpl.h + 2);
  if (tpl.facade) {
    const def = { ...tpl.facade, number: inst.number };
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
  // Walls throw shadow onto the floor to their south and east (light from the top-left)
  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, fy, fw, fh);
  ctx.clip();
  castShadow(ctx, x, y, tpl.w, WALL, 10, 0.55);
  castShadow(ctx, x, y, WALL, tpl.h, 10, 0.4);
  for (const w of tpl.walls ?? []) castShadow(ctx, x + w.x, y + w.y, w.w, w.h, 10, 0.5);
  // the back wall's face, running down into the room, with its strip lights
  const wallFace = ctx.createLinearGradient(0, fy, 0, fy + 14);
  wallFace.addColorStop(0, "rgba(0,0,0,0.5)");
  wallFace.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = wallFace;
  ctx.fillRect(fx, fy, fw, 14);
  ctx.restore();
  ceilingLights(ctx, fx, fy + 2, fw, look.light);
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
  for (const p of tpl.props ?? []) drawProp(ctx, p.kind, x + p.x, y + p.y, p.w, p.h);
  for (const p of tpl.extras ?? []) drawProp(ctx, p.kind, x + p.x, y + p.y, p.w, p.h);
  // interior lighting pool
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  radial(ctx, x + tpl.w / 2, y + tpl.h / 2, Math.max(tpl.w, tpl.h) * 0.62, look.light, 0.2);
  ctx.restore();
  // outside light spill at the doors
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const { exit } of doorRects(inst, tpl)) {
    radial(ctx, exit.x - exit.nx * 36, exit.y - exit.ny * 36, 70, look.light, 0.16);
  }
  // and through the shop window onto the pavement
  if (tpl.facade?.style === "shop") radial(ctx, x + tpl.w / 2, y + tpl.h + face + 14, tpl.w * 0.42, look.light, 0.1);
  ctx.restore();
}

function drawRoads(ctx, layout) {
  for (const r of layout.roads) {
    ctx.fillStyle = palette.asphalt;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    noise(ctx, r.x, r.y, r.w, r.h, Math.floor((r.w * r.h) / 120), 0.12);
    // curb
    ctx.fillStyle = "#3a4048";
    if (r.axis === "h") {
      ctx.fillRect(r.x, r.y - 3, r.w, 3);
      ctx.fillRect(r.x, r.y + r.h, r.w, 3);
    } else {
      ctx.fillRect(r.x - 3, r.y, 3, r.h);
      ctx.fillRect(r.x + r.w, r.y, 3, r.h);
    }
  }
  // lane markings
  ctx.fillStyle = "rgba(226,178,60,0.55)";
  for (const r of layout.roads) {
    if (r.axis === "h") {
      for (let x = r.x; x < r.x + r.w; x += 40) ctx.fillRect(x, r.y + r.h / 2 - 1, 24, 2);
    } else {
      for (let y = r.y; y < r.y + r.h; y += 40) ctx.fillRect(r.x + r.w / 2 - 1, y, 2, 24);
    }
  }
  // crosswalks at each intersection
  ctx.fillStyle = "rgba(210,214,220,0.38)";
  const hs = layout.roads.filter((r) => r.axis === "h");
  const vs = layout.roads.filter((r) => r.axis === "v");
  for (const h of hs) {
    for (const v of vs) {
      for (let i = 0; i < v.w; i += 12) {
        ctx.fillRect(v.x + i, h.y - 34, 7, 28);
        ctx.fillRect(v.x + i, h.y + h.h + 6, 7, 28);
      }
      for (let i = 0; i < h.h; i += 12) {
        ctx.fillRect(v.x - 34, h.y + i, 28, 7);
        ctx.fillRect(v.x + v.w + 6, h.y + i, 28, 7);
      }
    }
  }
  ctx.font = "14px Menlo, monospace";
  ctx.fillStyle = "rgba(210,214,220,0.16)";
  for (const r of layout.roads) {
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

export function renderCity(layout, templates) {
  const c = document.createElement("canvas");
  c.width = layout.width;
  c.height = layout.height;
  const ctx = c.getContext("2d");
  // pavement everywhere, roads over the top
  ctx.fillStyle = palette.pavement;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = palette.pavementLine;
  ctx.lineWidth = 1;
  for (let x = 0; x < c.width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, c.height);
    ctx.stroke();
  }
  for (let y = 0; y < c.height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(c.width, y + 0.5);
    ctx.stroke();
  }
  noise(ctx, 0, 0, c.width, c.height, 24000, 0.1);
  drawRoads(ctx, layout);

  // behind-the-store parking lot, as in the concept map
  ctx.fillStyle = "#1c2026";
  ctx.fillRect(170, 250, 540, 200);
  ctx.strokeStyle = "rgba(220,224,230,0.25)";
  for (let x = 190; x < 700; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 270);
    ctx.lineTo(x, 330);
    ctx.stroke();
  }

  // streetlight pools baked under everything else
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const l of layout.lamps) radial(ctx, l.x, l.y, 150, "255,170,80", 0.3);
  ctx.restore();

  // South faces first, then roofs, so overlapping buildings stack correctly
  const material = ["slate", "brick", "concrete", "dark"];
  layout.solids.forEach((s, i) => {
    const kind = s.kind === "precinct" ? "precinct" : "block";
    castShadow(ctx, s.x, s.y, s.w, s.h + style.facade.height, 14, 0.5);
    const doors = kind === "precinct" ? [{ x: s.x + s.w / 2, w: 44 }] : [];
    const def = { style: kind, material: kind === "precinct" ? "slate" : material[i % material.length] };
    drawFacade(ctx, { x: s.x, y: s.y + s.h, w: s.w }, def, doors, seeded(s.x + s.y));
  });
  for (const s of layout.solids) {
    paintRoof(ctx, s.x, s.y, s.w, s.h, s.x + s.y);
    if (s.kind === "precinct") {
      ctx.fillStyle = "#1b2a4f";
      ctx.fillRect(s.x + 20, s.y + s.h - 30, 120, 12);
      ctx.font = "bold 16px Menlo, monospace";
      ctx.fillStyle = "rgba(160,190,255,0.7)";
      ctx.fillText("P O L I C E", s.x + 190, s.y + 160);
    }
  }
  for (const inst of layout.establishments) drawEstablishment(ctx, inst, templates[inst.template]);
  for (const s of layout.searchables) {
    const dumpster = s.kind === "dumpster";
    castShadow(ctx, s.x - 20, s.y - 12, 40, 26, 6, 0.4);
    litBox(ctx, s.x - 20, s.y - 12, 40, 26, dumpster ? "#2f5a3d" : "#6a5232");
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    if (dumpster) ctx.fillRect(s.x - 18, s.y, 36, 1);
    else {
      ctx.fillRect(s.x - 18, s.y - 4, 36, 1);
      ctx.fillRect(s.x - 18, s.y + 5, 36, 1);
    }
  }
  // lamp posts: a long soft shadow away from the light, then the lamp head
  for (const l of layout.lamps) {
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(l.x + 8, l.y + 12, 3, 12, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.beginPath();
    ctx.arc(l.x, l.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a3f47";
    ctx.beginPath();
    ctx.arc(l.x - 0.6, l.y - 0.6, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd493";
    ctx.beginPath();
    ctx.arc(l.x, l.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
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

export function spawnNpc(roleId, x, y, { establishmentId = null, route = [], facing, uniqueId } = {}) {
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
      MoveComponent: { speed: role.routine === "walk" ? 62 : 70, facing: facing ?? 0 },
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
  const est = spawn(
    "establishment",
    {
      Position: { x, y },
      EstablishmentComponent: { id, template: inst.template, kind: tpl.kind, name: tpl.name, bounds, exits: doors.map((d) => d.exit) },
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
  for (const l of tpl.loot ?? []) {
    const amount = randInt(l.amount[0], l.amount[1]);
    const prompt = l.kind === "cash" ? `TAKE CASH FROM ${l.name}` : `SMASH & GRAB ${l.name}`;
    spawn("loot", {
      Position: { x: x + l.at.x, y: y + l.at.y },
      LootComponent: { kind: l.kind, name: l.name, amount: Math.round(amount / 10) * 10, takeTime: l.takeTime, noise: l.noise ?? 0, guard: l.guard, establishmentId: id },
      InteractableComponent: { action: "take_loot", prompt, range: 58, holdTime: l.takeTime },
    });
  }
  for (const s of tpl.searchables ?? []) {
    spawn("searchable", {
      Position: { x: x + s.at.x, y: y + s.at.y },
      SearchableComponent: { table: s.table, name: s.name, establishmentId: id },
      InteractableComponent: { action: "search", prompt: `SEARCH ${s.name}`, range: 44, holdTime: 1.2 },
    });
  }
  // The roof sits above everything inside and fades when you step in
  const roofKey = `roof_${id}`;
  if (typeof game !== "undefined" && game.cache?.addImage) {
    game.cache.addImage(roofKey, "", drawRoofTexture(tpl.w, tpl.h, x + y));
  }
  spawn("roof", { Position: { x, y }, SpriteComponent: { spriteKey: roofKey, layer: "fg5" }, RoofComponent: { establishmentId: id } });

  for (const n of tpl.npcs ?? []) {
    const route = (n.route ?? []).map((p) => ({ x: x + p.x, y: y + p.y }));
    const npc = spawnNpc(n.role, x + n.at.x, y + n.at.y, { establishmentId: id, route, facing: n.facing });
    if (roles[n.role].staff) ec.staffIds.push(npc.id);
  }
}

export function spawnCity(layout, templates) {
  const city = svc("City");
  city.alarmIds = {};
  for (const inst of layout.establishments) spawnEstablishment(inst, templates[inst.template], city);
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
  spawn("run_state", { RunStateComponent: { targetCash: runConfig.targetCash } }, "run");
  return spawn(
    "player",
    {
      Position: { ...layout.playerStart },
      BombCollarComponent: { timeLeft: runConfig.bombSeconds },
    },
    "player",
  );
}
