export class KnowledgeComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.facts = [];
    this.lastSeen = {}; // actorId -> { x, y, t }
    this.lastSawArmed = -999;
    this.lastHeardShot = null; // { x, y, t, dist }
    this.seenViolence = false;
  }
}
