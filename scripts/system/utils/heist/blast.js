import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { blast } from "../../../data/heist/Blast.js";
import { emit, now, entityManager, nav, spawn, log } from "./world.js";
import { dist } from "./geometry.js";
import { applyDamage } from "./combat.js";
import { fileReport } from "./reports.js";
import { damageBuildingsNear } from "./buildings.js";

// How hard the blast hits something `distance` from the centre: full damage in the core, then a
// smooth fall to nothing at the edge of the radius.
export function blastDamage(distance, { radius = blast.radius, damage = blast.damage, core = blast.core, falloff = blast.falloff } = {}) {
  const inner = radius * core;
  if (distance <= inner) return damage;
  if (distance >= radius) return 0;
  return damage * (1 - (distance - inner) / (radius - inner)) ** falloff;
}

// A bomb going off. The explosion itself has no author: the police receive "explosion here" from callers
// and sensors, and only learn who did it if somebody actually saw them. `byId` is carried on the crime
// event so a witness who sees the perpetrator can describe them; it is never used as intel. It is also
// who the harm is charged to, like a shot.
export function detonate(x, y, { radius = blast.radius, damage = blast.damage, byId = null } = {}) {
  const t = now();
  const owner = byId ? entityManager().getEntityById(byId) : null;
  const params = { radius, damage };
  emit(HeistEvents.NOISE, { x, y, loudness: blast.loudness, kind: "explosion", sourceId: null });
  emit(HeistEvents.CRIME, { type: "explosion", x, y, perpetratorId: byId, victimId: null, establishmentId: null, severity: 1 });
  emit(HeistEvents.AUDIO, { sound: "explosion", x, y, sourceId: null });
  // Walls shield people and cars: only what can be seen from the centre is hit
  for (const e of [...entityManager().world]) {
    const pos = e.getComponent("Position");
    if (!pos) continue;
    const d = dist(x, y, pos.x, pos.y);
    if (d > radius || !nav().lineClear(x, y, pos.x, pos.y)) continue;
    const amount = blastDamage(d, params);
    if (amount <= 0) continue;
    if (e.hasComponent("HealthComponent") && e.hasComponent("BodyComponent")) {
      applyDamage(e, owner, "torso", amount, { x, y });
      const move = e.getComponent("MoveComponent");
      if (move && d > 0) {
        const push = (blast.knock * amount) / damage;
        move.knockX += ((pos.x - x) / d) * push;
        move.knockY += ((pos.y - y) / d) * push;
      }
    }
    const v = e.getComponent("VehicleComponent");
    if (v) v.health -= amount * blast.vehicleMult;
  }

  const until = t + blast.recovery.seconds;
  const hit = damageBuildingsNear(x, y, radius, until);
  spawn("aftermath", { Position: { x, y }, AftermathComponent: { radius, recoverAt: until } });
  emit(HeistEvents.EXPLOSION, { x, y, radius, byId });
  if (hit.length) log(`EXPLOSION: ${hit.length} ${hit.length === 1 ? "building" : "buildings"} damaged and closed off`, "alert");

  // Emergency services hear it across the district; no suspect, only a place
  fileReport({
    source: "emergency",
    facts: [{ type: "explosion", how: "heard", x, y, t, perpId: null, tags: [], severity: 1 }],
    location: { x, y },
    reporterName: "EMERGENCY LINE",
  });
}
