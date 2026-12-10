export class AlarmComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.establishmentId = data.establishmentId ?? null;
    this.silent = data.silent ?? true;
    this.triggered = false;
    this.disabled = false;
  }
}
