// The clean-up after one blast: an area to clear of bodies once `recoverAt` passes
export class AftermathComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.radius = data.radius ?? 0;
    this.recoverAt = data.recoverAt ?? 0;
  }
}
