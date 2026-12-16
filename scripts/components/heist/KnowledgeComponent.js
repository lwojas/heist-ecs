export class KnowledgeComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.facts = [];
    this.lastSeen = {}; // actorId -> { x, y, t }
    this.lastSawArmed = -999;
    // Perceived gunshot: x/y are the true source (police use them); estimate is the
    // fuzzed guess civilians act on. { byPolice, x, y, t, dist, walls, clarity, seen, indoors, estimate, factId }
    this.lastHeardShot = null;
    // Something odd heard that is not a gunshot (a taser's crackle): a place to go and look, never a shot record.
    // Same shape as lastHeardShot, plus `ambiguous`: it always reads as "somewhere over there".
    this.lastHeardCommotion = null;
    this.seenViolenceAt = null; // when they last witnessed shooting or killing (fades; bodies don't count)
  }
}
