import { spawn, now, log, emit, getPlayer, entityManager } from "./world.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { crimeLabels } from "../../../data/heist/Crimes.js";
import { heatGain, wantedLevels } from "../../../data/heist/Wanted.js";
import { dist } from "./geometry.js";

export function allReports() {
  return entityManager().world.filter((e) => e.hasComponent("CrimeReportComponent"));
}

export function openReports() {
  return allReports().filter((e) => e.getComponent("CrimeReportComponent").status === "open");
}

export function levelForHeat(heat) {
  let level = 0;
  for (const row of wantedLevels) if (heat >= row.heat) level = row.level;
  return level;
}

export function addHeat(amount) {
  const player = getPlayer();
  const wanted = player?.getComponent("WantedComponent");
  if (!wanted) return;
  wanted.heat += amount;
  const level = levelForHeat(wanted.heat);
  if (level > wanted.level) log(`WANTED LEVEL ${level}`, "alert");
  wanted.level = level;
}

// Turns what an NPC (or a sensor) knows into a police report. Reports are the
// only way crime information reaches the police: location, what the caller
// could actually see, and the best guess at where the suspect went.
export function fileReport({ source, facts, establishmentId = null, location = null, reporterName = "CALLER" }) {
  const worst = facts.reduce((a, b) => (b.severity > a.severity ? b : a), facts[0]);
  const t = now();
  const where = location ?? { x: worst.x, y: worst.y };
  const tags = [...new Set(facts.flatMap((f) => f.tags))];
  const weaponId = facts.find((f) => f.weaponId)?.weaponId ?? null;
  const vehicleId = facts.find((f) => f.vehicleId)?.vehicleId ?? null;
  const sightings = facts.filter((f) => f.how === "saw" && f.perpId).sort((a, b) => b.t - a.t);
  const lastKnown = sightings[0] ? { x: sightings[0].x, y: sightings[0].y, t: sightings[0].t } : { ...where, t };

  const existing = openReports().find((e) => {
    const r = e.getComponent("CrimeReportComponent");
    return (
      (establishmentId && r.establishmentId === establishmentId) ||
      (r.location && dist(r.location.x, r.location.y, where.x, where.y) < 260)
    );
  });

  if (existing) {
    const r = existing.getComponent("CrimeReportComponent");
    for (const tag of tags) if (!r.suspectTags.includes(tag)) r.suspectTags.push(tag);
    r.weaponId = r.weaponId ?? weaponId;
    r.vehicleId = r.vehicleId ?? vehicleId;
    if (!r.lastKnown || lastKnown.t >= r.lastKnown.t) r.lastKnown = lastKnown;
    r.severity = Math.max(r.severity, worst.severity);
    r.updatedAt = t;
    log(`${reporterName} updates the report: ${crimeLabels[worst.type] ?? worst.type}`, "police");
    emit(HeistEvents.REPORT_UPDATED, { report: existing });
    addHeat(heatGain.perReinforcementReport);
    return existing;
  }

  const id = `report_${allReports().length}`;
  const entity = spawn(
    "crime_report",
    {
      CrimeReportComponent: {
        id,
        crimeType: worst.type,
        location: where,
        lastKnown,
        suspectTags: tags,
        weaponId,
        vehicleId,
        establishmentId,
        source,
        createdAt: t,
        severity: worst.severity,
        nextDispatchAt: t,
      },
    },
    id,
  );
  log(
    `POLICE REPORT: ${crimeLabels[worst.type] ?? worst.type} (${source}) ${
      tags.length ? "suspect: " + tags.join(", ") : "no suspect description"
    }`,
    "police",
  );
  emit(HeistEvents.REPORT_CREATED, { report: entity });
  addHeat(heatGain.report);
  return entity;
}
