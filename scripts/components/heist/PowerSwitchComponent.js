// A box that controls a power group (see Illumination): the transformer outside a shop. It holds no state of
// its own: whether the power is on is the group's, so it can never disagree with the lights.
export class PowerSwitchComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.groupId = data.groupId ?? null;
    this.label = data.label ?? ""; // what the prompt calls the place it feeds
  }
}
