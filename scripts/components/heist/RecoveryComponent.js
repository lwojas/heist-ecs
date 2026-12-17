// A location's recovery state (see data/heist/Recovery.js and RecoverySystem). It sits on the establishment
// beside EstablishmentComponent and remembers what the location should hold, so it can be put back.
//
//   available -> depleted -> recovering -> recovered -> (depleted again)
//   depleted:   something was taken or someone removed, and the player is still around
//   recovering: the player is away and `away` is counting
//   recovered:  everything is back; stays so until the next time the location is depleted
export class RecoveryComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.state = "available"; // available | depleted | recovering | recovered
    this.away = 0; // seconds the player has been away since the last depletion (pauses while they are back)
    this.playerAway = false;
    this.lootIds = [...(data.lootIds ?? [])];
    this.searchableIds = [...(data.searchableIds ?? [])];
    // Who works or lives here: { role, at, route, facing, npcId }. A replacement fills the slot, not the person.
    this.slots = structuredClone(data.slots ?? []);
    this.seen = {}; // last look at each item (missing or not): only a new loss restarts the clock
    this.occupantsRestored = false;
    this.containersRestored = false;
  }
}
