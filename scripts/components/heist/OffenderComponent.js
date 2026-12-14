// What an actor has done wrong. Present on anyone who can offend (the player, civilians, staff)
// and filled in by OffenceSystem from crime events, whoever caused them. Police never ask
// "is this the player?": they ask what this actor has done and what police know of it.
export class OffenderComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.heat = 0; // how wanted they are; built by offences, fades while police have not seen them
    this.kills = 0; // people they have killed
    this.policeKills = 0;
    this.offences = []; // recent: { type, severity, t, x, y, victimId }
    this.lastOffenceAt = -999;
    this.lastSeenByPoliceAt = -999;
    this.arrestMeter = 0; // fills while an officer holds them (see ArrestSystem; the player's lives on WantedComponent)
    this.arrestedAt = null; // in custody since
  }
}
