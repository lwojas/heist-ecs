// A fixed cache of one weapon, taken once with the open_crate interaction
export class WeaponCrateComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.weaponId = data.weaponId ?? "pistol";
    this.ammo = data.ammo ?? null; // total rounds; null means a full magazine plus a reserve
    this.taken = false;
  }
}
