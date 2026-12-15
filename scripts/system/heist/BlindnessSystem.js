import { System } from "../System.js";
import { visibility } from "../../data/heist/Visibility.js";
import { now, isAlive } from "../utils/heist/world.js";
import { stopMoving } from "../utils/heist/pathing.js";

const LABELS = { startled: "VISION LOST", blinded: "BLINDED" };

// What anyone does when they cannot see at all (SightComponent.blind, from VisionSystem):
//   normal -> startled (a brief reaction) -> blinded (stand still) -> normal, once they can see again
// for a moment. It applies to anyone with sight, civilians and police alike, and replaces whatever they were
// doing: they stop, stop shooting and stop heading anywhere, so there is no acting on stale perception.
// It runs after the decision systems and before movement and firing, so it has the last word. It does
// not touch what they know: memory of where the player was stays memory, and they act on it again when
// they can see. Nothing here reads the player.
export class BlindnessSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["SightComponent", "Position", "MoveComponent"]);
  }

  update() {
    const cfg = visibility.blindness;
    const t = now();
    for (const e of this.entities) {
      const sight = e.getComponent("SightComponent");
      // Whoever the player is driving is never frozen: darkness narrows their view (VisionMaskSystem), nothing more
      if (e.hasComponent("PlayerComponent") || e.hasComponent("InputComponent")) continue;
      if (!isAlive(e)) {
        sight.status = "normal";
        continue;
      }
      if (sight.blind) {
        sight.clearSince = null;
        if (sight.status === "normal") {
          sight.status = "startled";
          sight.statusSince = t;
        } else if (sight.status === "startled" && t - sight.statusSince >= cfg.startleTime) {
          sight.status = "blinded";
          sight.statusSince = t;
        }
      } else if (sight.status !== "normal") {
        sight.clearSince ??= t;
        if (t - sight.clearSince >= cfg.recoverDelay) {
          sight.status = "normal";
          sight.clearSince = null;
        }
      }
      if (sight.status === "normal") continue;

      stopMoving(e);
      const aim = e.getComponent("AimComponent");
      if (aim) {
        aim.wantsFire = false;
        aim.wantsMelee = false;
      }
      const holder = e.getComponent("WeaponHolderComponent");
      if (holder) holder.raised = false;
      const label = e.getComponent("LabelComponent");
      if (label) label.text = LABELS[sight.status];
    }
  }
}
