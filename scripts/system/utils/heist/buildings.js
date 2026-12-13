import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { style } from "../../../data/heist/VisualStyle.js";
import { blast } from "../../../data/heist/Blast.js";
import { emit, nav, entityManager } from "./world.js";
import { dist } from "./geometry.js";

// Damage to buildings, and what it means. A damaged building cannot be entered: its doors fill with
// rubble (NavGrid.addRubble) and a service that runs from it goes offline. Both are undone by
// recoverBuilding when the clean-up timer runs out. The look of the damage is BlastFxSystem's job.

export const allBuildings = () => entityManager().world.filter((e) => e.hasComponent("BuildingDamageComponent"));

// Distance from a point to the nearest part of a rectangle (0 when inside it)
export function distanceToRect(r, x, y) {
  const nx = Math.max(r.x, Math.min(x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(y, r.y + r.h));
  return dist(x, y, nx, ny);
}

// The rubble over a door: the doorway itself, plus the strip of south face in front of a south door
function rubbleRect(door, facing) {
  const r = door.rect;
  if (door.ny === -1) return { x: r.x, y: r.y, w: r.w, h: r.h + facing };
  return { ...r };
}

function setServiceOffline(id, offline) {
  const station = id ? entityManager().getEntityById(id)?.getComponent("PoliceStationComponent") : null;
  if (station) station.offline = offline;
}

export function damageBuilding(entity, { x, y, severity, until }) {
  const b = entity.getComponent("BuildingDamageComponent");
  const first = !b.damaged;
  b.damaged = true;
  if (severity >= b.severity) {
    b.severity = severity;
    b.fromX = x;
    b.fromY = y;
  }
  b.recoverAt = Math.max(b.recoverAt, until);
  if (first) {
    for (const d of b.doors) {
      const r = rubbleRect(d, style.facade.block);
      nav().addRubble(r.x, r.y, r.w, r.h, d.nx, d.ny);
    }
    setServiceOffline(b.houses, true);
  }
  emit(HeistEvents.BUILDING_DAMAGED, { id: entity.id, severity: b.severity, x: b.fromX, y: b.fromY, first });
}

export function recoverBuilding(entity) {
  const b = entity.getComponent("BuildingDamageComponent");
  if (!b.damaged) return;
  for (const d of b.doors) {
    const r = rubbleRect(d, style.facade.block);
    nav().clearRubble(r.x, r.y, r.w, r.h);
  }
  setServiceOffline(b.houses, false);
  b.damaged = false;
  b.severity = 0;
  b.recoverAt = 0;
  emit(HeistEvents.BUILDING_RECOVERED, { id: entity.id });
}

// Every building the blast reaches is damaged, more the nearer it is. Returns what was hit.
export function damageBuildingsNear(x, y, radius, until) {
  const hit = [];
  for (const e of allBuildings()) {
    const reach = 1 - distanceToRect(e.getComponent("BuildingDamageComponent").bounds, x, y) / radius;
    if (reach <= 0) continue;
    const severity = Math.max(blast.buildings.minSeverity, reach);
    damageBuilding(e, { x, y, severity, until });
    hit.push({ id: e.id, severity });
  }
  return hit;
}
