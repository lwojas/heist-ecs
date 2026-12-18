import { System } from "../System.js";
import { policeConfig } from "../../data/heist/Police.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, isAlive, nav, log, spawn, despawn, emit, entityManager } from "../utils/heist/world.js";
import { allReports, pressurePoint } from "../utils/heist/reports.js";
import { closeIncident, isAftermath } from "../utils/heist/incidents.js";
import { isBerserk } from "../utils/heist/berserk.js";
import { dist } from "../utils/heist/geometry.js";

const cfg = policeConfig.bodyScene;
const SCENE_MODES = ["investigate", "search", "question"];

// Police dealing with the dead. An officer working a scene-phase incident that knows about a body, standing close
// enough with a clear line for `processSeconds`, has dealt with it: the body is replaced by a chalk outline. The
// outline is scenery (no BodyComponent, no ActorComponent), so nothing that looks for bodies, witnesses, gawkers or
// police, ever sees it again, and what anyone already knew of that body is marked as reported so nobody calls it in.
// Like UnconsciousSystem it only does the tidying; an incident that is just the aftermath of a berserk spree (and has
// nobody to catch) is closed a little after its last body is dealt with. Any other incident runs its own course.
export class BodyScenesSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["BodyComponent", "Position", "ActorComponent"]);
  }

  update(dt) {
    const t = now();
    for (const e of [...this.entities]) {
      const body = e.getComponent("BodyComponent");
      // a trader's body is TraderSystem's: it carries their shelf and is cleared when the replacement arrives
      if (!body.dead || e.hasComponent("PlayerComponent") || e.hasComponent("TraderComponent")) continue;
      const attending = this.attending(e);
      if (!attending) continue;
      body.attended += dt;
      if (body.attended >= cfg.processSeconds) this.process(e, attending.officer, attending.report, t);
    }
    this.resolveScenes(t);
  }

  // An officer on a scene-phase incident that knows of this body, close enough with a clear line
  attending(body) {
    const at = body.getComponent("Position");
    for (const o of entityManager().world) {
      const task = o.getComponent("PoliceTaskComponent");
      if (!task?.reportId || !isAlive(o) || isBerserk(o) || !SCENE_MODES.includes(task.mode)) continue;
      const report = entityManager().getEntityById(task.reportId)?.getComponent("CrimeReportComponent");
      if (!report || report.status !== "open" || report.mergedInto || !(body.id in report.casualties || dist(o.getComponent("Position").x, o.getComponent("Position").y, at.x, at.y) <= cfg.attendRange)) continue;
      const p = o.getComponent("Position");
      if (dist(p.x, p.y, at.x, at.y) <= cfg.attendRange && nav().lineClear(p.x, p.y, at.x, at.y)) return { officer: o, report };
    }
    return null;
  }

  process(body, officer, report, t) {
    const at = body.getComponent("Position");
    spawn("chalk_outline", { Position: { x: at.x, y: at.y }, ChalkOutlineComponent: { angle: body.getComponent("MoveComponent")?.facing ?? 0, forId: body.id } });
    // Whoever saw it already has nothing left to report; police who find it later find only the outline
    for (const e of entityManager().world) {
      // Nothing left to watch: onlookers drift off (ReactionSystem carries on from there)
      const gawk = e.getComponent("MindComponent")?.gawk;
      if (gawk && gawk.subjectId === body.id) gawk.done = true;
      for (const f of e.getComponent("KnowledgeComponent")?.facts ?? []) {
        if (f.subjectId === body.id && (f.type === "body" || f.type === "officer_down")) f.dismissed = f.reported = true;
      }
    }
    report.casualties[body.id] ??= body.getComponent("BodyComponent").berserkId;
    report.processed[body.id] = t;
    report.updatedAt = t; // police have just done something here: the scene is not stale
    log(`${officer.getComponent("ActorComponent").name} marks the scene`, "police");
    emit(HeistEvents.BODY_PROCESSED, { x: at.x, y: at.y });
    despawn(body);
  }

  // The last body dealt with and nobody to catch: police linger, then the incident closes and the units go home
  resolveScenes(t) {
    for (const e of allReports()) {
      const r = e.getComponent("CrimeReportComponent");
      const done = Object.values(r.processed);
      if (r.status !== "open" || !done.length || r.identified || r.posture !== "scene" || !isAftermath(r)) continue;
      // Nothing left lying near the scene, whether the incident knew of it or not
      const near = [pressurePoint(r), r.location].filter(Boolean);
      const pending = entityManager().world.some((b) => {
        if (!b.getComponent("BodyComponent")?.dead || !b.hasComponent("ActorComponent") || b.hasComponent("PlayerComponent") || b.hasComponent("TraderComponent")) return false;
        const p = b.getComponent("Position");
        return near.some((n) => dist(n.x, n.y, p.x, p.y) <= cfg.findRange);
      });
      if (!pending && t - Math.max(...done) >= cfg.lingerSeconds) closeIncident(r, t, "scene cleared");
    }
  }
}
