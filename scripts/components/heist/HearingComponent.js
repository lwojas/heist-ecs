export class HearingComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.sensitivity = data.sensitivity ?? 1;
  }
}
