export class InteractorComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.target = null;
    this.holding = false;
    this.progress = 0;
    this.blockedReason = null;
  }
}
