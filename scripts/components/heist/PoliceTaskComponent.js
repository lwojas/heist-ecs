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
    // Assignment is reportId (null = unassigned). patrol | stand_down units are free for the director.
    this.home = data.home ?? null; // { x, y } beat or station spot to return to
    this.origin = data.origin ?? "baseline"; // baseline | station (reinforcement, returns to be restocked)
    this.spec = data.spec ?? null; // the cargo entry this officer came from, so they can board again
    this.role = null;
    this.engagedUntil = -999; // in contact with a suspect until this time: not to be reassigned mid-fight
    this.witnessOf = null; // the incident this officer saw happen (the director puts them on it)
    this.standSince = null; // when this officer started walking back after being released // chase | intercept | search while the team hunts
    this.patrolWaitUntil = 0;
    this.boarding = null; // id of the car this officer is walking to
    this.mountLockUntil = data.mountLockUntil ?? -999; // no mounting before this time (just got out)
    this.cordon = null; // { spot, base, at }: where they hold while the suspect outpaces them
  }
}
