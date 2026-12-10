export class AppearanceComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.tags = [...(data.tags ?? [])];
    this.vehicleId = null;
  }
}
