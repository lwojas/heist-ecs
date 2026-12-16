// The hacking tool's state on whoever carries it. Input writes `aimX/aimY` and `use`; HackingSystem writes the
// rest, and the panel only reads it. `options` is what the current target offers right now.
export class HackerComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.aimX = 0; // the cursor, in world px
    this.aimY = 0;
    this.targetId = null;
    this.options = []; // { id, name, description, available, reason, cooldownLeft }
    this.cooldowns = {}; // hack id -> clock.now at which it can be used again
    this.use = null; // index into `options` the player asked to run this tick
  }
}
