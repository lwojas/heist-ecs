import { System } from "../System.js";
import { weapons } from "../../data/heist/Weapons.js";
import { isAlive, log } from "../utils/heist/world.js";
import { plantBomb, triggerBombs, plantedBombs } from "../utils/heist/bombs.js";

// The remote bomb and smoke bomb for whoever holds one (AimComponent.wantsFire, like a gun): a click plants it, and
// with a bomb planted a click on the bomb in hand sets it off. Each needs a fresh click, so planting
// never also detonates. It runs before FirearmSystem, which is what updates `aim.fireHeld`, so here
// `fireHeld` is still last tick's state and a click shows as `wantsFire && !fireHeld`.
export class BombSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["WeaponHolderComponent", "AimComponent", "Position", "ActorComponent"]);
  }

  update() {
    for (const owner of this.entities) {
      const holder = owner.getComponent("WeaponHolderComponent");
      const aim = owner.getComponent("AimComponent");
      if (!weapons[holder.weaponId]?.placed || !aim.wantsFire || aim.fireHeld) continue;
      if (!isAlive(owner) || owner.getComponent("BodyComponent")?.handsDisabled || holder.cooldown > 0) continue;
      holder.cooldown = weapons[holder.weaponId].cooldown;
      if (plantedBombs(owner.id, holder.weaponId).length) triggerBombs(owner, holder.weaponId);
      else if (holder.mag > 0) plantBomb(owner);
      else log("No bombs left", "info");
    }
  }
}
