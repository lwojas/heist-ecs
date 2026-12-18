// The chalk outline police leave where they have dealt with a body (BodyScenesSystem). Scenery only: no body, no
// actor, so nothing that looks for the dead sees it. `angle` is how the body lay.
export class ChalkOutlineComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.angle = data.angle ?? 0;
    this.forId = data.forId ?? null;
  }
}
