export class BodyComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.damage = { head: 0, torso: 0, hands: 0, legs: 0 };
    this.armor = data.armor ?? 0;
    this.legsHurt = false;
    this.handsDisabled = false;
    this.dead = false;
    this.killerFaction = null; // who killed them, once dead (a faction in Law.js `lawfulFactions` makes the body not worth reporting)
    this.incapacitated = false;
    this.lastDamagedAt = -999;
    this.lastCombatAt = -999;
  }
}
