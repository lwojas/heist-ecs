export class BombCollarComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.timeLeft = data.timeLeft ?? 720;
    this.detonated = false;
  }
}
