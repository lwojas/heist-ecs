export class InteractorComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.target = null;
    this.holding = false;
    this.progress = 0;
    this.blockedReason = null;
    this.releaseFirst = false; // set by a screen that took over input: the interact key must be released before it counts again
  }
}
