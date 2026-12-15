import { System } from "../System.js";
import { lighting } from "../../data/heist/Lighting.js";
import { now, isAlive, svc } from "../utils/heist/world.js";

// Switches shoulder torches on and off and keeps each torch's light with its owner. An officer turns it
// on when the light at their feet, not counting their own torch, drops below the threshold, and off
// again once it is comfortably above it. The torch is just their LightSourceComponent: this system only
// moves it and flips it, through the Illumination service. What it lets them see is VisionSystem's job.
export class FlashlightSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["FlashlightComponent", "LightSourceComponent", "Position", "MoveComponent"]);
  }

  update() {
    const cfg = lighting.flashlight;
    const illumination = svc("Illumination");
    const t = now();
    for (const e of this.entities) {
      const torch = e.getComponent("FlashlightComponent");
      const light = e.getComponent("LightSourceComponent");
      const pos = e.getComponent("Position");
      const facing = e.getComponent("MoveComponent").facing;
      // ahead of the officer and to their right (the right of facing f is (-sin f, cos f) with y down)
      light.x = pos.x + Math.cos(facing) * cfg.forward - Math.sin(facing) * cfg.lateral;
      light.y = pos.y + Math.sin(facing) * cfg.forward + Math.cos(facing) * cfg.lateral;
      light.angle = facing;

      const ambient = illumination.levelAt(pos.x, pos.y, e.id);
      const wanted = isAlive(e) && torch.enabled && (torch.on ? ambient < cfg.threshold + cfg.hysteresis : ambient < cfg.threshold);
      if (wanted === torch.on) {
        torch.wantsSince = null;
        continue;
      }
      torch.wantsSince ??= t;
      if (t - torch.wantsSince < cfg.switchDelay && isAlive(e)) continue;
      torch.on = wanted;
      torch.wantsSince = null;
      illumination.setEnabled(e, wanted);
    }
  }
}
