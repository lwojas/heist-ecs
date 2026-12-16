import { System } from "../System.js";
import { nonLethal } from "../../data/heist/NonLethal.js";
import { now, isAlive, nav, entityManager } from "../utils/heist/world.js";
import { allReports } from "../utils/heist/reports.js";
import { closeIncident, incidentType } from "../utils/heist/incidents.js";
import { wake } from "../utils/heist/nonlethal.js";
import { dist } from "../utils/heist/geometry.js";

const SCENE_MODES = ["investigate", "search", "question"];

// Keeps the people who are out cold. Each wakes on their own when their time runs out; police who are
// working an incident that knows about them wake them sooner, and once everyone on a "found unconscious"
// incident is up the police stay a little longer and then the incident is resolved. There is no medical
// anything: waking is the whole of the response, and it never makes a manhunt (the incident has no suspect).
export class UnconsciousSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["BodyComponent", "Position", "ActorComponent"]);
  }

  update(dt) {
    const t = now();
    for (const e of this.entities) {
      const body = e.getComponent("BodyComponent");
      const out = body.unconscious;
      if (!out) continue;
      if (body.dead) {
        body.unconscious = null; // killed while out: that is a body now, not a sleeper
        continue;
      }
      if (t >= out.until) {
        wake(e, null);
        continue;
      }
      const officer = this.officerAtBody(e);
      if (!officer) continue;
      out.attended += dt;
      if (out.attended >= nonLethal.police.investigateSeconds) {
        const report = this.incidentOf(officer);
        wake(e, officer);
        if (report) report.updatedAt = t; // police have just done something here: the scene is not stale
      }
    }
    this.resolveScenes(t);
  }

  incidentOf(officer) {
    const id = officer.getComponent("PoliceTaskComponent").reportId;
    const report = id ? entityManager().getEntityById(id)?.getComponent("CrimeReportComponent") : null;
    return report && report.status === "open" && !report.mergedInto ? report : null;
  }

  // An officer on a scene-phase incident that knows about this person, close enough with a clear line
  officerAtBody(body) {
    const at = body.getComponent("Position");
    for (const o of entityManager().world) {
      const task = o.getComponent("PoliceTaskComponent");
      if (!task || !task.reportId || !isAlive(o) || !SCENE_MODES.includes(task.mode)) continue;
      const report = this.incidentOf(o);
      if (!report?.knownUnconscious.some((u) => u.id === body.id)) continue;
      const p = o.getComponent("Position");
      if (dist(p.x, p.y, at.x, at.y) <= nonLethal.police.attendRange && nav().lineClear(p.x, p.y, at.x, at.y)) return o;
    }
    return null;
  }

  // Everyone found is up: police linger, then the incident closes and the units go home. Only for a local
  // incident (Police.js `local`) with no death and no suspect: anything heavier runs its own course.
  resolveScenes(t) {
    for (const e of allReports()) {
      const r = e.getComponent("CrimeReportComponent");
      if (r.status !== "open" || !incidentType(r).local || r.homicide || r.identified || r.posture !== "scene" || !r.knownUnconscious.length) continue;
      let latest = -Infinity;
      let allUp = true;
      for (const u of r.knownUnconscious) {
        const subject = entityManager().getEntityById(u.id);
        if (u.wokenAt === null && subject?.getComponent("BodyComponent")?.unconscious) allUp = false;
        else u.wokenAt ??= t;
        latest = Math.max(latest, u.wokenAt);
      }
      if (allUp && t - latest >= nonLethal.police.lingerSeconds) closeIncident(r, t, "scene cleared");
    }
  }
}
