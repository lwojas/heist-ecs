// A device in the air: thrown from `from`, it lands at `to` after `flightTime` and then does what its weapon's
// `payload` says (see utils/heist/bombs.js). ThrownSystem flies it; ThrowFxSystem draws it. `height` is only
// how high it looks, for the visuals.
export class ThrownComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.weaponId = data.weaponId ?? null;
    this.ownerId = data.ownerId ?? null;
    this.from = { ...(data.from ?? { x: 0, y: 0 }) };
    this.to = { ...(data.to ?? { x: 0, y: 0 }) };
    this.flightTime = data.flightTime ?? 0.5;
    this.arc = data.arc ?? 36;
    this.age = 0;
    this.height = 0; // derived
  }
}
