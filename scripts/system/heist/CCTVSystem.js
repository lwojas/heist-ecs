import { System } from "../System.js";
import { now, getPlayer, nav } from "../utils/heist/world.js";
import { dist, angleTo, angleDiff } from "../utils/heist/geometry.js";

// Cameras are a second information source. They record the player in full
// detail, and the police can review the footage once they reach the scene.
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
    const player = getPlayer();
    if (!player) return;
    const pp = player.getComponent("Position");
    const holder = player.getComponent("WeaponHolderComponent");
    for (const cam of this.entities) {
      const cctv = cam.getComponent("CCTVComponent");
      const health = cam.getComponent("HealthComponent");
      if (health && health.health <= 0) cctv.destroyed = true;
      cctv.seesPlayer = false;
      if (cctv.destroyed) continue;
      const cp = cam.getComponent("Position");
      const d = dist(cp.x, cp.y, pp.x, pp.y);
      if (d > cctv.range) continue;
      if (Math.abs(angleDiff(cctv.angle, angleTo(cp.x, cp.y, pp.x, pp.y))) > cctv.fov / 2) continue;
      // The lens is mounted on the wall face, inside the solid strip along the north wall: look out from the floor in front of it
      let oy = cp.y;
      while (nav().isBlockedAt(cp.x, oy) && oy < cp.y + 40) oy += 10;
      if (!nav().lineClear(cp.x, oy, pp.x, pp.y)) continue;
      cctv.seesPlayer = true;
      const appearance = player.getComponent("AppearanceComponent");
      cctv.recorded.push({
        t: now(),
        x: pp.x,
        y: pp.y,
        tags: [...appearance.tags],
        weaponId: holder.raised ? holder.weaponId : null,
        vehicleId: appearance.vehicleId,
      });
      if (cctv.recorded.length > 12) cctv.recorded.shift();
    }
  }
}
