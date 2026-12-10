export class RoofComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.establishmentId = data.establishmentId ?? null;
    this.alpha = 1;
  }
}
