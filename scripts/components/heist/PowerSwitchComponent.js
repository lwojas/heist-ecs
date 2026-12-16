// A box that feeds one or more power groups: the transformer outside a shop. It holds no power state of its
// own: whether the power is on is the groups' (PowerGroupComponent), so it can never disagree with the lights.
export class PowerSwitchComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.groupIds = [...(data.groupIds ?? (data.groupId != null ? [data.groupId] : []))]; // the groups it feeds
    this.groupId = this.groupIds[0] ?? null; // the first of them: the single-group shorthand
    this.destroyed = false; // the box itself is wrecked. Separate from the power it feeds, which is the groups' state
    this.label = data.label ?? ""; // what the prompt calls the place it feeds
  }
}
