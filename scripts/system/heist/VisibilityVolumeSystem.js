import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { VisibilityVolumes } from "../utils/heist/visibilityVolumes.js";
import { despawn } from "../utils/heist/world.js";

// Ages visibility volumes (they spread, hold, thin out and end) and owns the "VisibilityVolumes"
// query service perception uses. Logic only; SmokeFxSystem draws them.
export class VisibilityVolumeSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VisibilityVolumeComponent", "Position"]);
    ServiceLocator.register("game", "VisibilityVolumes", new VisibilityVolumes(() => this.entities));
  }

  update(dt) {
    const ended = [];
    for (const e of this.entities) {
      const v = e.getComponent("VisibilityVolumeComponent");
      v.age += dt;
      if (v.age >= v.duration) {
        ended.push(e);
        continue;
      }
      const bloom = Math.min(1, v.age / v.bloomTime);
      v.currentRadius = v.radius * (1 - (1 - bloom) ** 2);
      v.density = Math.min(1, (v.duration - v.age) / v.dissipateTime);
    }
    for (const e of ended) despawn(e);
  }
}
