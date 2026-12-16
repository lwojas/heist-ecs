import { System } from "../System.js";
import { power } from "../../data/heist/Power.js";
import { log } from "../utils/heist/world.js";
import { isPowered } from "../utils/heist/power.js";

// Keeps a power box in step with the power it feeds: its interaction prompt, and its repair. A wrecked box is
// put right once its groups have power again (the outage is over), so a destroyed transformer is a temporary
// loss, not a permanent hole in the map. It only reads power state and switches nothing.
export class PowerSwitchSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PowerSwitchComponent", "InteractableComponent"]);
  }

  update() {
    for (const e of this.entities) {
      const sw = e.getComponent("PowerSwitchComponent");
      const on = sw.groupIds.every(isPowered);
      if (sw.destroyed && on) this.repair(e, sw);
      e.getComponent("InteractableComponent").prompt = `${on ? "CUT" : "RESTORE"} POWER${sw.label ? ` · ${sw.label}` : ""}`;
    }
  }

  repair(box, sw) {
    sw.destroyed = false;
    box.getComponent("HealthComponent").health = power.transformer.health;
    box.getComponent("InteractableComponent").enabled = true;
    log("Transformer repaired", "info");
  }
}
