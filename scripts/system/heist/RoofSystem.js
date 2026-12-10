import { System } from "../System.js";
import { getPlayer, svc, entityManager } from "../utils/heist/world.js";
import { rectContains } from "../utils/heist/geometry.js";

// Walking into an establishment lifts its roof so the interior is revealed.
export class RoofSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["RoofComponent", "Position"]);
  }

  update(dt) {
    const player = getPlayer();
    if (!player) return;
    const pp = player.getComponent("Position");
    const covers = [];
    for (const roofEntity of this.entities) {
      const roof = roofEntity.getComponent("RoofComponent");
      const est = entityManager().getEntityById(roof.establishmentId)?.getComponent("EstablishmentComponent");
      if (!est) continue;
      const b = est.bounds;
      // Inside the walls, or standing in a doorway, opens the roof
      const inside = rectContains(b, pp.x, pp.y);
      const atDoor = est.exits.some((x) => Math.hypot(x.x - pp.x, x.y - pp.y) < 26);
      est.playerInside = inside;
      const target = inside || atDoor ? 0 : 1;
      roof.alpha += (target - roof.alpha) * Math.min(1, dt * 9);
      const sprite = roofEntity.getComponent("SpriteComponent")?.sprite;
      if (sprite) {
        sprite.alpha = roof.alpha;
        sprite.visible = roof.alpha > 0.02;
      }
      covers.push({ bounds: b, roof });
    }
    svc("Roofs").covers = covers;
  }
}

// True if an opaque roof hides this point (used to hide labels and effects)
export function coveredByRoof(x, y) {
  const covers = svc("Roofs").covers ?? [];
  return covers.some((c) => c.roof.alpha > 0.5 && rectContains(c.bounds, x, y));
}
