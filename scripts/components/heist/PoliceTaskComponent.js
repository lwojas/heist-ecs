export class PoliceTaskComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    // Follows the report's team posture. scene: investigate | search | question. Otherwise hunt | pursue | stand_down
    this.mode = data.mode ?? "idle";
    this.reportId = data.reportId ?? null;
    this.queue = []; // search points still to visit
    this.target = null;
    this.timer = 0;
    this.ident = 0; // 0..1 how sure they are the player is the suspect
    this.identified = false;
    this.shootTimer = 0;
    this.carId = data.carId ?? null;
    this.label = "";
    this.searchRounds = 0;
    this.lastSeenPlayerAt = -999;
    this.arrivedAt = null;
    this.action = null; // witness | cctv while in question mode
    this.pursueStart = 0;
    this.lastShotReact = -999;
    this.lostAt = 0;
  }
}
