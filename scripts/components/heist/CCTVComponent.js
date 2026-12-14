export class CCTVComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.establishmentId = data.establishmentId ?? null;
    this.angle = data.angle ?? 0;
    this.range = data.range ?? 380;
    this.fov = data.fov ?? 1.9;
    this.destroyed = false;
    this.seesPlayer = false; // the player is in view right now (drives the green LED)
    this.recorded = []; // { t, actorId, tags, weaponId, vehicleId, x, y }
  }
}
