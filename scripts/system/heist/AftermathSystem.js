import { System } from "../System.js";
import { corpses } from "../../data/heist/Blast.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, emit, log, despawn, entityManager, isAlive } from "../utils/heist/world.js";
import { allBuildings, recoverBuilding } from "../utils/heist/buildings.js";
import { dist } from "../utils/heist/geometry.js";

// The clean-up after a blast. Each damaged building has a timer, and each blast an area; when a timer
// runs out the building reopens (doors clear, a service in it comes back) and the area is cleared of
// the dead. A second blast on the same building pushes its timer back, so it reopens once, when
// the last one has been dealt with.
export class AftermathSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["AftermathComponent", "Position"]);
  }

  update() {
    const t = now();
    let reopened = 0;
    for (const e of allBuildings()) {
      const b = e.getComponent("BuildingDamageComponent");
      if (!b.damaged || t < b.recoverAt) continue;
      recoverBuilding(e);
      reopened++;
    }
    for (const zone of [...this.entities]) {
      const a = zone.getComponent("AftermathComponent");
      if (t < a.recoverAt) continue;
      const at = zone.getComponent("Position");
      this.clearBodies(at.x, at.y, a.radius);
      emit(HeistEvents.AFTERMATH_CLEARED, { x: at.x, y: at.y, radius: a.radius });
      despawn(zone);
    }
    this.sweepOldBodies(t);
    if (reopened) log(`Clean-up complete: ${reopened} ${reopened === 1 ? "building" : "buildings"} reopened`, "info");
  }

  // Anyone who died in the area. The player never counts: their death ends the run.
  clearBodies(x, y, radius) {
    const dead = entityManager().world.filter((e) => {
      const pos = e.getComponent("Position");
      return pos && e.hasComponent("ActorComponent") && !e.hasComponent("PlayerComponent") && !isAlive(e) && e.getComponent("BodyComponent")?.dead && dist(x, y, pos.x, pos.y) <= radius;
    });
    for (const body of dead) despawn(body);
  }

  // A body lying around for `corpses.offscreenSeconds` goes once it is off screen (never in front of the
  // player). Headless runs have no camera, so everything counts as off screen there.
  sweepOldBodies(t) {
    const view = game.camera?.view;
    const old = entityManager().world.filter((e) => {
      const body = e.getComponent("BodyComponent");
      if (!body?.dead || body.diedAt == null || e.hasComponent("PlayerComponent")) return false;
      if (t - body.diedAt < corpses.offscreenSeconds) return false;
      const pos = e.getComponent("Position");
      return !(view && pos && view.contains(pos.x, pos.y));
    });
    for (const body of old) despawn(body);
  }
}
