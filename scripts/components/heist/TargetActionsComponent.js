// What can be done to this entity, by name (see TargetAction in utils/heist/targetActions.js). A target only
// declares the action; how the player gets to perform it (a tool, a hack, a button) is a mechanism's business.
export class TargetActionsComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.actions = [...(data.actions ?? [])];
  }
}
