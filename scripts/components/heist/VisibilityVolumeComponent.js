// A patch of air that hampers sight for as long as it lasts: smoke now, gas, fog or dust later (`kind`
// is only a label for visuals; the numbers decide what it does). Perception reads it through the
// VisibilityVolumes service, never directly. VisibilityVolumeSystem ages it and fills the derived fields.
export class VisibilityVolumeComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "smoke";
    this.ownerId = data.ownerId ?? null;
    this.radius = data.radius ?? 130; // full size, px
    this.reduction = data.reduction ?? 1; // how much sight it removes at full density: 1 blinds, 0.5 halves
    this.core = data.core ?? 0.5; // fraction of the radius that is at full density; thinner out to the edge
    this.opacityPerPx = data.opacityPerPx ?? 1 / 160; // how fast it hides things seen *through* it
    this.bloomTime = data.bloomTime ?? 1.5; // seconds to spread to full size
    this.duration = data.duration ?? 20; // total life, seconds
    this.dissipateTime = data.dissipateTime ?? 8; // the last stretch of that life, thinning to nothing
    this.age = 0;
    this.currentRadius = 0; // derived
    this.density = 0; // derived, 0..1
  }
}
