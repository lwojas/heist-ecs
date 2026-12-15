// A light that exists in the world. Gameplay state lives here and nowhere else: LightFxSystem draws
// it and Illumination (utils/heist/illumination.js) turns it into usable light, but neither owns it.
// Change it through the Illumination service so the lighting grid stays in step.
export class LightSourceComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "light";
    this.x = data.x ?? 0; // where the light is (the entity's Position may be its post, not its glow)
    this.y = data.y ?? 0;
    this.radius = data.radius ?? 200; // gameplay reach in px
    this.intensity = data.intensity ?? 1;
    this.falloff = data.falloff ?? 1;
    this.color = data.color ?? "255,255,255"; // "r,g,b"
    this.groups = [...(data.groups ?? [])]; // power groups: lit only while every one of them is on
    this.destructible = data.destructible ?? false;
    this.enabled = data.enabled ?? true; // this light's own switch
    this.destroyed = false;
    this.lit = false; // derived: enabled, not destroyed and every group on. Kept current by Illumination
    this.pools = structuredClone(data.pools ?? []); // visual glows: { x, y, radius, alpha, color, profile }
    // A light that moves (a torch) is not in the lighting grid: it is added at query time. Its owner updates x, y, angle.
    this.mobile = data.mobile ?? false;
    this.angle = data.angle ?? 0; // direction it points
    this.cone = data.cone ?? null; // full beam width in radians; null lights all around
    this.spill = data.spill ? { ...data.spill } : null; // a small omni light around a mobile light's owner: { radius, intensity, falloff }
    this.beam = data.beam ? { ...data.beam } : null; // visual: { reach, alpha, width } of a beam drawn for a mobile light
  }
}
