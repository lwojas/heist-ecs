export class RunStateComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.status = "playing"; // playing | won | dead | arrested | exploded
    this.targetCash = data.targetCash ?? 2500;
    this.clock = 0;
    this.reason = "";
  }
}
