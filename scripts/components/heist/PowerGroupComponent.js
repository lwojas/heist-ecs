// The state of one electrical group (a shop's supply, the street grid). Lights name the groups they hang on
// (LightSourceComponent.groups); this is whether that supply is up. Only PowerSystem writes it, in answer to
// DISABLE_POWER / RESTORE_POWER events, so what cut the power (a shot, a tool, a hack) never reaches the lights.
export class PowerGroupComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.groupId = data.groupId ?? null;
    this.enabled = data.enabled ?? true;
    this.disabledUntil = data.disabledUntil ?? null; // clock.now at which power returns; Infinity until restored by hand
    this.reason = data.reason ?? null; // a PowerReason while disabled
    this.sourceId = data.sourceId ?? null; // entity that asked for the outage, if any
  }
}
