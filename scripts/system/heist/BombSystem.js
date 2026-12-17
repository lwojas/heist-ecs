import { System } from "../System.js";
import { weapons } from "../../data/heist/Weapons.js";
import { isAlive, log } from "../utils/heist/world.js";
import { plantBomb, throwBomb, triggerBombs, plantedBombs } from "../utils/heist/bombs.js";

// The remote bomb and smoke bomb for whoever holds one (AimComponent.wantsFire, like a gun): a click plants it, and
// with a bomb planted a click on the bomb in hand sets it off. Each needs a fresh click, so planting
// never also detonates. It runs before FirearmSystem, which is what updates `aim.fireHeld`, so here
// `fireHeld` is still last tick's state and a click shows as `wantsFire && !fireHeld`.
export class BombSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["WeaponHolderComponent", "AimComponent", "Position", "ActorComponent"]);
  }

  update(dt = 0) {
    for (const owner of this.entities) {
      const holder = owner.getComponent("WeaponHolderComponent");
      const aim = owner.getComponent("AimComponent");
      if (holder.throwing) this.advanceThrow(owner, holder, dt);
      if (!weapons[holder.weaponId]?.placed || !aim.wantsFire || aim.fireHeld) continue;
      if (!isAlive(owner) || owner.getComponent("BodyComponent")?.handsDisabled || holder.cooldown > 0) continue;
      holder.cooldown = weapons[holder.weaponId].cooldown;
      if (weapons[holder.weaponId].thrown) {
        if (holder.throwing) continue;
        if (holder.mag > 0) holder.throwing = { t: 0, released: false };
        else log("Nothing left to throw", "info");
      } else if (plantedBombs(owner.id, holder.weaponId).length) triggerBombs(owner, holder.weaponId);
      else if (holder.mag > 0) plantBomb(owner);
      else log("No bombs left", "info");
    }
  }

  // A throw is a wind-up, the release, then the arm following through. Putting the canister away, or being put
  // out of action, cancels it before it leaves the hand.
  advanceThrow(owner, holder, dt) {
    const def = weapons[holder.weaponId]?.throwing;
    const th = holder.throwing;
    if (!def || (!th.released && (!isAlive(owner) || owner.getComponent("BodyComponent")?.handsDisabled))) {
      holder.throwing = null;
      return;
    }
    th.t += dt;
    if (!th.released && th.t >= def.windup) {
      th.released = true;
      throwBomb(owner);
    }
    if (th.t >= def.windup + def.followThrough) holder.throwing = null;
  }
}
