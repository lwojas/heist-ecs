// What a blast has done to a building, whether people can enter it, and when it reopens. Every
// establishment and every solid block has one. `doors` are the openings that rubble fills while the
// building is damaged ({ rect, nx, ny }: nx, ny is the way in). `houses` is the id of a service that
// runs from the building (the police station) and goes offline with it.
export class BuildingDamageComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "establishment"; // establishment | block | precinct
    this.bounds = data.bounds ? { ...data.bounds } : { x: 0, y: 0, w: 0, h: 0 };
    this.faceHeight = data.faceHeight ?? 32; // the south wall shown below the footprint
    this.roof = data.roof ? { ...data.roof } : null; // the sprite's rect, when it has a roof entity
    this.doors = structuredClone(data.doors ?? []);
    this.houses = data.houses ?? null;
    this.damaged = false;
    this.severity = 0; // 0..1, how close the nearest blast was
    this.fromX = 0; // where the worst blast came from
    this.fromY = 0;
    this.recoverAt = 0;
  }
}
