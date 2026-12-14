import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { Illumination } from "../utils/heist/illumination.js";
import { nav, entityManager } from "../utils/heist/world.js";

// Owns the gameplay lighting model (the "Illumination" service). Logic only, no Phaser, so tests and
// headless runs get the same answers as the game. LightFxSystem draws the same lights.
export class LightingSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["LightSourceComponent", "Position"]);
    const indoor = entityManager()
      .world.map((e) => e.getComponent("EstablishmentComponent")?.bounds)
      .filter(Boolean);
    this.illumination = new Illumination(nav(), { indoor });
    ServiceLocator.register("game", "Illumination", this.illumination);
    this.sync();
  }

  // Lights spawned after the world was built join here; lights whose entity has gone are dropped
  sync() {
    const { illumination } = this;
    for (const e of this.entities) if (!illumination.has(e)) illumination.add(e);
    if (illumination.lights.size === this.entities.length) return;
    const present = new Set(this.entities.map((e) => e.id));
    for (const id of [...illumination.lights.keys()]) if (!present.has(id)) illumination.remove(id);
  }

  update() {
    this.sync();
    this.illumination.flush();
  }
}
