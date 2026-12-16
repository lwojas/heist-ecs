// The hacking tool's state on whoever has it. Input writes the raw fields (cursor, button, requests); HackingSystem
// turns them into Hack Mode and writes the rest; the view only reads it.
export class HackerComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    // from input
    this.aimX = 0; // the cursor, in world px
    this.aimY = 0;
    this.pointerDown = false; // the primary button
    this.wantsToggle = false; // H pressed
    this.wantsCancel = false; // Escape, or the secondary button
    // Hack Mode
    this.active = false;
    this.prevDown = false; // the button last tick, so a click is a press and not a button already held
    this.fireLocked = false; // a click that ended the mode is still down: it must not fire the weapon
    this.candidates = []; // { id, options } for each hackable in range with something to offer
    this.targetId = null; // the one the cursor is on (or whose action list it is in)
    this.options = []; // that target's hacks: { id, name, description, available, reason, cooldownLeft }
    this.hoverOption = null; // the row the cursor is on, or the only one when a click on the target would use it
    this.feedback = null; // why the last click did nothing
    this.cooldowns = {}; // hack id -> clock.now at which it can be used again
  }
}
