export class AimComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.angle = data.angle ?? 0;
    this.wantsFire = false;
    this.wantsMelee = false; // swing the held melee weapon (or bare hands)
    this.forcedRegion = null; // set by precision mode
    this.forcedTargetId = null;
    this.targetId = null;
    this.spreadMult = data.spreadMult ?? 1; // NPC/police are worse shots
    this.fireHeld = false;
  }
}
