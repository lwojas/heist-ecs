import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { emit, now, entityManager, nav } from "./world.js";
import { dist } from "./geometry.js";
import { applyDamage } from "./combat.js";
import { fileReport } from "./reports.js";

// A bomb going off. It is an event at a place, not an act with an author: the
// police receive "explosion here" from callers and sensors, and only learn who
// did it if somebody actually saw them. `byId` is carried on the crime event so
// a witness who sees the perpetrator can describe them; it is never used as intel.
export function detonate(x, y, { radius = 150, damage = 90, byId = null } = {}) {
  const t = now();
  emit(HeistEvents.NOISE, { x, y, loudness: 1400, kind: "explosion", sourceId: null });
  emit(HeistEvents.CRIME, { type: "explosion", x, y, perpetratorId: byId, victimId: null, establishmentId: null, severity: 1 });
  for (const e of [...entityManager().world]) {
    const pos = e.getComponent("Position");
    if (!pos) continue;
    const d = dist(x, y, pos.x, pos.y);
    if (d > radius || !nav().lineClear(x, y, pos.x, pos.y)) continue;
    const amount = damage * (1 - (d / radius) * 0.6);
    if (e.hasComponent("HealthComponent") && e.hasComponent("BodyComponent")) applyDamage(e, null, "torso", amount);
    const v = e.getComponent("VehicleComponent");
    if (v) v.health -= amount * 2;
  }
  // Emergency services hear it across the district; no suspect, only a place
  fileReport({
    source: "emergency",
    facts: [{ type: "explosion", how: "heard", x, y, t, perpId: null, tags: [], severity: 1 }],
    location: { x, y },
    reporterName: "EMERGENCY LINE",
  });
}
