export class HittableComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.radius = data.radius ?? 10;
    this.kind = data.kind ?? "object";
  }
}
