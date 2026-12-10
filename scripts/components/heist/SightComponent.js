import { random } from "../../system/utils/heist/rng.js";

export class SightComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.range = data.range ?? 360;
    this.fov = data.fov ?? 2.3;
    this.enabled = data.enabled ?? true;
    this.scanTimer = random() * 0.3;
  }
}
