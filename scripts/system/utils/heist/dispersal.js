import { dispersal } from "../../../data/heist/Dispersal.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { spawn, emit, log, nav, svc } from "./world.js";
import { dist, pointSegment } from "./geometry.js";

// A dispersal zone at (x, y). It is only a patch of ground that people avoid: nothing here knows who will
// keep out of it, and nobody is told. The hiss is an AUDIO cue only; the simulation does not hear it.
export function spawnDispersalZone(x, y, { kind = "stink", byId = null } = {}) {
  const zone = spawn("dispersal_zone", { Position: { x, y }, DispersalZoneComponent: { ...dispersal.zones[kind], kind, ownerId: byId } });
  emit(HeistEvents.AUDIO, { sound: "canister_hiss", x, y, sourceId: byId });
  log("Stink released", "info");
  return zone;
}

// Where something thrown from (x, y) towards `angle` comes down: `range` away, or short of the first wall
export function throwTarget(x, y, angle, range) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const reach = Math.max(0, nav().rayHit(x, y, dx, dy, range) - 8);
  return { x: x + dx * reach, y: y + dy * reach };
}

// The query AI uses: is this spot in a zone? Overlapping zones simply add up (a spot is affected if any
// zone has it). `pad` widens every zone, to ask "near one" or "clear of one by this much".
export class DispersalZones {
  constructor(getEntities) {
    this.getEntities = getEntities;
  }

  active() {
    return this.getEntities().filter((e) => e.getComponent("DispersalZoneComponent").active);
  }

  containing(x, y, pad = 0) {
    return this.active().filter((e) => {
      const at = e.getComponent("Position");
      return dist(x, y, at.x, at.y) < e.getComponent("DispersalZoneComponent").radius + pad;
    });
  }

  isAffected(x, y, pad = 0) {
    return this.containing(x, y, pad).length > 0;
  }

  // Does a straight walk from a to b pass through any zone?
  crossedBy(ax, ay, bx, by) {
    return this.active().some((e) => {
      const at = e.getComponent("Position");
      return pointSegment(at.x, at.y, ax, ay, bx, by).dist < e.getComponent("DispersalZoneComponent").radius;
    });
  }
}

export const dispersalZones = () => svc("DispersalZones");
