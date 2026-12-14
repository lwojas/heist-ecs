import { System } from "../System.js";
import { now, getPlayer, isAlive, log, entityManager } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";
import { openReports } from "../utils/heist/reports.js";
import { closeIncident } from "../utils/heist/incidents.js";

const CUFF_RANGE = 34; // an officer this close is holding them
const RATE = 0.5; // arrest meter per second per officer, as for the player (RunSystem)
const MAX_OFFICERS = 3;
const DECAY = 0.6;

// Officers who have caught up with an identified suspect cuff them. The player's own arrest ends the run
// (RunSystem); this is everyone else: a guard, a customer, whoever police are after. An arrested actor stops
// where they are with their hands up, and the manhunt for them is over. Nothing here knows who the suspect
// is, only that police named them.
export class ArrestSystem extends System {
  constructor() {
    super();
    this.police = {};
    this.police.entities = this.entityManager.registerSystem(this.police, ["PoliceTaskComponent"]);
  }

  update(dt) {
    const hero = getPlayer();
    const t = now();
    for (const e of openReports()) {
      const report = e.getComponent("CrimeReportComponent");
      const suspect = report.suspectId ? entityManager().getEntityById(report.suspectId) : null;
      const off = suspect?.getComponent("OffenderComponent");
      if (!suspect || !off || suspect === hero || !isAlive(suspect) || off.arrestedAt != null) continue;
      const sp = suspect.getComponent("Position");
      let close = 0;
      let first = null;
      for (const o of this.police.entities) {
        const task = o.getComponent("PoliceTaskComponent");
        if (task.mode !== "pursue" || !isAlive(o)) continue;
        const op = o.getComponent("Position");
        if (dist(op.x, op.y, sp.x, sp.y) < CUFF_RANGE) {
          close++;
          first ??= o;
        }
      }
      off.arrestMeter = close ? off.arrestMeter + dt * RATE * Math.min(close, MAX_OFFICERS) : Math.max(0, off.arrestMeter - dt * DECAY);
      if (off.arrestMeter >= 1) this.arrest(suspect, off, first, t);
    }
  }

  arrest(suspect, off, officer, t) {
    off.arrestedAt = t;
    off.arrestMeter = 0;
    off.heat = 0;
    const mind = suspect.getComponent("MindComponent");
    if (mind) {
      mind.state = "custody";
      mind.reaction = "custody";
      mind.since = t;
      mind.handsUp = true;
      mind.heldBy = officer?.id ?? null;
    }
    const holder = suspect.getComponent("WeaponHolderComponent");
    if (holder) holder.raised = false;
    log(`${suspect.getComponent("ActorComponent")?.name ?? "A suspect"} arrested`, "police");
    for (const e of openReports()) {
      const r = e.getComponent("CrimeReportComponent");
      if (r.suspectId === suspect.id) closeIncident(r, t, "suspect arrested");
    }
  }
}
