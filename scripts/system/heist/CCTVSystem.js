import { System } from "../System.js";
import { now, getControlled, nav, isAlive, entityManager } from "../utils/heist/world.js";
import { dist, angleTo, angleDiff } from "../utils/heist/geometry.js";

// Cameras are a second information source. They record anyone who is offending, armed or wanted
// in full detail (and whose face it is: `actorId`), and the police can review the footage once they
// reach the scene. `seesPlayer` is only for the LED: whoever the player is controlling is in view.
const INTEREST_SECONDS = 120; // how long after an offence someone is still worth recording
export class CCTVSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["CCTVComponent", "Position"]);
    this.timer = 0;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.3;
    const t = now();
    const hero = getControlled();
    // Anyone who has just offended, is armed or is wanted is worth keeping on tape; passers-by are not
    const subjects = entityManager().world.filter((e) => e.hasComponent("OffenderComponent") && e.hasComponent("AppearanceComponent") && isAlive(e));
    for (const cam of this.entities) {
      const cctv = cam.getComponent("CCTVComponent");
      const health = cam.getComponent("HealthComponent");
      if (health && health.health <= 0) cctv.destroyed = true;
      cctv.seesPlayer = false;
      if (cctv.destroyed) continue;
      const cp = cam.getComponent("Position");
      // The lens is mounted on the wall face, inside the solid strip along the north wall: look out from the floor in front of it
      let oy = cp.y;
      while (nav().isBlockedAt(cp.x, oy) && oy < cp.y + 40) oy += 10;
      const inView = (pp) => {
        if (dist(cp.x, cp.y, pp.x, pp.y) > cctv.range) return false;
        if (Math.abs(angleDiff(cctv.angle, angleTo(cp.x, cp.y, pp.x, pp.y))) > cctv.fov / 2) return false;
        return nav().lineClear(cp.x, oy, pp.x, pp.y);
      };
      if (hero && inView(hero.getComponent("Position"))) cctv.seesPlayer = true;
      for (const actor of subjects) {
        const off = actor.getComponent("OffenderComponent");
        const holder = actor.getComponent("WeaponHolderComponent");
        const armed = !!holder?.raised && !!holder.weaponId;
        if (!armed && off.heat <= 0 && t - off.lastOffenceAt > INTEREST_SECONDS) continue;
        const pp = actor.getComponent("Position");
        if (!inView(pp)) continue;
        const appearance = actor.getComponent("AppearanceComponent");
        cctv.recorded.push({
          t,
          actorId: actor.id,
          x: pp.x,
          y: pp.y,
          tags: [...appearance.tags],
          weaponId: armed ? holder.weaponId : null,
          vehicleId: appearance.vehicleId,
        });
        if (cctv.recorded.length > 12) cctv.recorded.shift();
      }
    }
  }
}
