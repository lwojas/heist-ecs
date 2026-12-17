import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { DispersalZones } from "../utils/heist/dispersal.js";
import { despawn } from "../utils/heist/world.js";

// Ages dispersal zones and ends them, and owns the "DispersalZones" query service the AI reads.
// Logic only; DispersalFxSystem draws them. An ended zone is gone, so nothing keeps a memory of it.
export class DispersalSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["DispersalZoneComponent", "Position"]);
    ServiceLocator.register("game", "DispersalZones", new DispersalZones(() => this.entities));
  }

  update(dt) {
    const ended = [];
    for (const e of this.entities) {
      const z = e.getComponent("DispersalZoneComponent");
      z.age += dt;
      if (z.age >= z.duration) {
        z.active = false;
        ended.push(e);
        continue;
      }
      z.density = Math.min(1, (z.duration - z.age) / z.fadeTime);
    }
    for (const e of ended) despawn(e);
  }
}
