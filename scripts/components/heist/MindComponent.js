export class MindComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.state = "idle";
    this.since = 0;
    this.fear = 0;
    this.handsUp = false;
    this.nextThink = 0;
    this.home = data.home ? { ...data.home } : null;
    this.routine = data.routine ?? "stand"; // stand | browse | patrol | walk
    this.route = structuredClone(data.route ?? []);
    this.routeIndex = 0;
    this.waitUntil = 0;
    this.callTimer = 0;
    this.freezeUntil = 0;
    this.goal = null;
    this.aimedAt = false;
    this.lastAimedAt = -999;
    this.scores = {};
    this.noise = data.noise ?? 0; // per-NPC temperament jitter
    this.lostSightAt = 0;
    this.recentAimAt = -999;
    this.fleeGoalAt = -999;
    this.reaction = "carryOn";
    this.heldUntil = 0; // an officer is talking to them: stop and answer until then
    this.heldBy = null;
    this.noticeText = ""; // brief label after discovering something (a body)
    this.noticeUntil = 0;
    this.lastDangerAt = -999; // last time something immediately dangerous was present
    this.gawk = null; // { x, y, spot, until, done } hovering around a body
    this.gawked = new Set(); // body fact ids already looked at
    this.investigation = null; // { x, y, startedAt, arrivedAt, done, factId, known }
    this.investigatedShotT = -1; // newest sound already investigated
  }
}
