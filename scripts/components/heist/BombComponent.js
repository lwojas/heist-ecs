// A planted remote device (a blast bomb or a smoke bomb, by `weaponId`) waiting for its owner to set it off
export class BombComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.ownerId = data.ownerId ?? null;
    this.weaponId = data.weaponId ?? "remote_bomb";
    this.plantedAt = data.plantedAt ?? 0;
  }
}
