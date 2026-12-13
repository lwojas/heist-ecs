// A planted remote bomb waiting for its owner to set it off
export class BombComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.ownerId = data.ownerId ?? null;
    this.plantedAt = data.plantedAt ?? 0;
  }
}
