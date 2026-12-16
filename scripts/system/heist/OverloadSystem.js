import { System } from "../System.js";
import { now } from "../utils/heist/world.js";
import { stopMoving } from "../utils/heist/pathing.js";
import { killUnattributed } from "../utils/heist/combat.js";

// Finishes the phone overload (utils/heist/overload.js). Someone being cooked stops where they are, stops
// shooting and puts any weapon down, and when their time is up they die the ordinary unattributed way: no
// shooter, no crime, no sound. It runs after the decision systems, like BlindnessSystem, so it has the last word.
// If something else got them first (a shot, a blast) the overload just ends.
export class OverloadSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["BodyComponent", "ActorComponent", "Position", "MoveComponent"]);
  }

  update() {
    const t = now();
    for (const e of this.entities) {
      const body = e.getComponent("BodyComponent");
      if (body.overloadUntil == null) continue;
      if (body.dead) {
        body.overloadUntil = null;
        continue;
      }
      stopMoving(e);
      const aim = e.getComponent("AimComponent");
      if (aim) {
        aim.wantsFire = false;
        aim.wantsMelee = false;
      }
      const holder = e.getComponent("WeaponHolderComponent");
      if (holder) holder.raised = false;
      if (t < body.overloadUntil) continue;
      body.overloadUntil = null;
      killUnattributed(e);
    }
  }
}
