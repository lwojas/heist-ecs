// A temporary patch of ground people avoid (data/heist/Dispersal.js). It belongs to the world, not to
// whoever made it: AI reads it through the "DispersalZones" service, never directly. DispersalSystem
// ages it and ends it.
export class DispersalZoneComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "stink"; // a label for the visuals; the numbers decide what it does
    this.ownerId = data.ownerId ?? null; // who made it, for the record: nothing reacts to it
    this.radius = data.radius ?? 150;
    this.duration = data.duration ?? 16;
    this.fadeTime = data.fadeTime ?? 4; // the last stretch of its life, thinning out
    this.active = true; // false the moment it ends: the queries stop counting it
    this.age = 0;
    this.density = 1; // derived, 0..1: only the visuals read it
  }
}
