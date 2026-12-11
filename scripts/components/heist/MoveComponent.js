export class MoveComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.speed = data.speed ?? 80;
    this.runMult = data.runMult ?? 1.7;
    this.knockX = 0; // velocity thrown at us by collisions (PhysicsSystem), fades out
    this.knockY = 0;
    this.vx = 0;
    this.vy = 0;
    this.intentX = 0; // unit-ish direction wanted this frame
    this.intentY = 0;
    this.run = false;
    this.facing = data.facing ?? 0;
    this.speedFactor = 1; // limp, carrying weight, etc.
    this.frozen = false;
    this.moving = false;
  }
}
