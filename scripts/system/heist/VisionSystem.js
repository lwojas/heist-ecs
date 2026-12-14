import { System } from "../System.js";
import { visionOf } from "../utils/heist/visibility.js";

// Works out, once per tick, what limits each observer's sight and stores it on their SightComponent
// (level, multiplier, blind). canSeePoint then just applies it. Decides nothing about behaviour:
// what a blind NPC does about it belongs to the behaviour systems.
export class VisionSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["SightComponent", "Position"]);
  }

  update() {
    for (const e of this.entities) {
      const sight = e.getComponent("SightComponent");
      const v = visionOf(e);
      sight.level = v.level;
      sight.light = v.light;
      sight.smoke = v.smoke;
      sight.multiplier = v.multiplier;
      sight.beamRange = v.beamRange;
      sight.beamHalf = v.beamHalf;
      sight.blind = v.blind;
    }
  }
}
