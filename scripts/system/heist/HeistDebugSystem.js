import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { svc, entityManager, isAlive } from "../utils/heist/world.js";
import { openReports } from "../utils/heist/reports.js";
import { predictPosition, trackConfidence } from "../utils/heist/incidents.js";
import { now } from "../utils/heist/world.js";

// F2: draws what the simulation believes. Sight cones for NPCs and police,
// reported locations, last-known suspect positions, search points, the suspect
// track (last sighting -> predicted position, ring fades with confidence) and a
// line from each assigned officer or car to its incident.
export class HeistDebugSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["SightComponent", "Position", "MoveComponent"]);
    this.gfx = game.add.graphics(0, 0);
    spriteLayers.debug.add(this.gfx);
  }

  update() {
    const g = this.gfx;
    g.clear();
    if (!svc("Debug").enabled) return;
    for (const e of this.entities) {
      if (!isAlive(e)) continue;
      const sight = e.getComponent("SightComponent");
      const pos = e.getComponent("Position");
      const f = e.getComponent("MoveComponent").facing;
      const police = e.getComponent("ActorComponent").faction === "police";
      g.lineStyle(1, police ? 0x4aa3ff : 0xf2a33a, 0.35);
      const r = Math.min(sight.range * sight.multiplier, 200);
      g.moveTo(pos.x, pos.y);
      g.lineTo(pos.x + Math.cos(f - sight.fov / 2) * r, pos.y + Math.sin(f - sight.fov / 2) * r);
      g.moveTo(pos.x, pos.y);
      g.lineTo(pos.x + Math.cos(f + sight.fov / 2) * r, pos.y + Math.sin(f + sight.fov / 2) * r);
    }
    for (const entity of openReports()) {
      const r = entity.getComponent("CrimeReportComponent");
      g.lineStyle(2, 0x4aa3ff, 0.8);
      g.drawCircle(r.location.x, r.location.y, 30);
      if (r.lastKnown) {
        g.lineStyle(2, 0xff5a5a, 0.8);
        g.drawCircle(r.lastKnown.x, r.lastKnown.y, 18);
        g.lineStyle(1, 0xff5a5a, 0.3);
        g.drawCircle(r.lastKnown.x, r.lastKnown.y, r.searchRadius * 2);
      }
      if (r.track) {
        const guess = predictPosition(r, now());
        g.lineStyle(2, 0xffa23a, 0.4 + 0.5 * trackConfidence(r, now()));
        g.moveTo(r.track.x, r.track.y);
        g.lineTo(guess.x, guess.y);
        g.drawCircle(guess.x, guess.y, 14);
      }
      g.lineStyle(1, 0x4aa3ff, 0.6);
      for (let i = r.nextPoint; i < r.searchPoints.length; i++) g.drawCircle(r.searchPoints[i].x, r.searchPoints[i].y, 8);
    }
    // Assignment lines: who is on which incident
    const open = new Map(openReports().map((e) => [e.getComponent("CrimeReportComponent").id, e.getComponent("CrimeReportComponent")]));
    g.lineStyle(1, 0x4aa3ff, 0.25);
    for (const e of entityManager().world) {
      const id = e.getComponent("PoliceTaskComponent")?.reportId ?? e.getComponent("VehicleComponent")?.reportId;
      const r = id && open.get(id);
      if (!r || !isAlive(e)) continue;
      const pos = e.getComponent("Position");
      const at = r.lastKnown ?? r.location;
      g.moveTo(pos.x, pos.y);
      g.lineTo(at.x, at.y);
    }
  }
}
