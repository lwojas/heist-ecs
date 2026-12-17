import { System } from "../System.js";
import { despawn } from "../utils/heist/world.js";
import { setOff } from "../utils/heist/bombs.js";

// Flies thrown devices along their arc and sets them off where they land. Logic only; ThrowFxSystem draws them.
export class ThrownSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["ThrownComponent", "Position"]);
  }

  update(dt) {
    for (const e of [...this.entities]) {
      const th = e.getComponent("ThrownComponent");
      const at = e.getComponent("Position");
      th.age += dt;
      const t = Math.min(1, th.age / th.flightTime);
      at.x = th.from.x + (th.to.x - th.from.x) * t;
      at.y = th.from.y + (th.to.y - th.from.y) * t;
      th.height = th.arc * 4 * t * (1 - t);
      if (t < 1) continue;
      despawn(e);
      setOff(th.weaponId, th.to.x, th.to.y, { byId: th.ownerId });
    }
  }
}
