export class WeaponHolderComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.weaponId = data.weaponId ?? null;
    this.mag = data.mag ?? 0;
    this.reserve = data.reserve ?? 0;
    this.cooldown = 0;
    this.reload = 0;
    this.raised = false; // weapon pointed at something: this is what intimidates
    this.raisedUntil = 0;
    this.melee = null; // the swing in progress: { weaponId, t, hit: [bool per swing] }
    this.throwing = null; // a throw in progress: { t } seconds since the click (BombSystem; the arm pose follows it)
    this.silenced = data.silenced ?? false;
  }
}
