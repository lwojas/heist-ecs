export class KnowledgeComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.facts = [];
    this.lastSeen = {}; // actorId -> { x, y, t }
    this.lastSawArmed = -999;
    // Perceived gunshot: x/y are the true source (police use them); estimate is the
    // fuzzed guess civilians act on. { byPolice, x, y, t, dist, walls, clarity, seen, indoors, estimate, factId }
    this.lastHeardShot = null;
    this.seenViolenceAt = null; // when they last witnessed shooting or killing (fades; bodies don't count)
  }
}
