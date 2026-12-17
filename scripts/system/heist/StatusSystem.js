import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, emit } from "../utils/heist/world.js";

// Removes timed statuses (StatusComponent) when their time is up. That is all it does: nothing recovers, nobody
// remembers, and the NPC's own systems pick up from wherever they are. It runs first, so no system acts on a
// status that has just run out.
export class StatusSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["StatusComponent"]);
  }

  update() {
    const t = now();
    for (const e of this.entities) {
      const effects = e.getComponent("StatusComponent").effects;
      for (const name of Object.keys(effects)) {
        if (effects[name].until > t) continue;
        delete effects[name];
        emit(HeistEvents.STATUS_ENDED, { targetId: e.id, status: name });
      }
    }
  }
}
