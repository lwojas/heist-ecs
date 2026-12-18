export class BodyComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.damage = { head: 0, torso: 0, hands: 0, legs: 0 };
    this.armor = data.armor ?? 0;
    this.legsHurt = false;
    this.handsDisabled = false;
    this.dead = false;
    this.killerFaction = null; // who killed them, once dead (a faction in Law.js `lawfulFactions` makes the body not worth reporting)
    this.killedById = null; // who did it
    this.berserkId = null; // the berserk actor this death belongs to: the killer, or themselves if they were berserk when they died (see incidents.js isAftermath)
    this.attended = 0; // seconds an officer has stood at this body (BodyScenesSystem)
    this.diedAt = null; // clock time of death (AftermathSystem removes old bodies that are off screen)
    // Out cold, not dead (isAlive is false for both). While set, `unconscious` says how long and where they lie:
    // { at, until, cause, byId, context, suspicious, attended }. Cleared by wake() in utils/heist/nonlethal.js,
    // which leaves `recoveringUntil` for the dazed moment after.
    this.incapacitated = false;
    this.unconscious = null;
    this.recoveringUntil = -999;
    this.wokeAt = null; // clock time they last came round
    this.overloadUntil = null; // clock time a phone overload finishes them (utils/heist/overload.js); alive and cooked until then
    this.lastDamagedAt = -999;
    this.lastCombatAt = -999;
  }
}
