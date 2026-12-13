// The neck bomb as narrative state. It has no timer and decides nothing: it exists so the story (and the
// collar light) can say the player is wearing one. Whether it ever goes off is up to scripted progression.
export class BombCollarComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.armed = data.armed ?? true;
    this.detonated = false;
  }
}
