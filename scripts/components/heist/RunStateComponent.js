export class RunStateComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.status = "playing"; // playing | won | dead | arrested | exploded (the last two are ended by scripts)
    this.clock = 0;
    this.reason = "";
  }
}
