export class PrecisionComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.active = false;
    this.energy = 1; // slow motion burns this, it refills when off
    this.targetId = null;
    this.region = null;
  }
}
