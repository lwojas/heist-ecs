import { spawn, now, log, emit, getPlayer, entityManager } from "./world.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { crimeLabels } from "../../../data/heist/Crimes.js";
import { heatGain, wantedLevels, pressureConfig } from "../../../data/heist/Wanted.js";
import { dist } from "./geometry.js";
import { establishmentAt } from "./perception.js";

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

const LEAD_TYPES = ["violence", "murder", "shooting", "body", "officer_down", "gunshot"];

// Evidence of where the trouble moved. Police only learn it from radio (officer
// down) or from what witnesses report, never from the player's real position.
export function addLead(report, x, y, t, kind) {
  report.leads.push({ x, y, t, kind });
  report.leads.sort((a, b) => b.t - a.t);
  report.leads.length = Math.min(report.leads.length, pressureConfig.maxLeads);
  if (!report.lastKnown || t >= report.lastKnown.t) report.lastKnown = { x, y, t };
}

// The freshest place worth looking: newest of the last sighting and any lead
export function pressurePoint(report) {
  let best = report.lastKnown ?? { ...report.location, t: report.createdAt };
  for (const lead of report.leads) if (lead.t > best.t) best = lead;
  return best;
}

function addFactLeads(report, facts) {
  for (const f of facts) if (LEAD_TYPES.includes(f.type)) addLead(report, f.x, f.y, f.t, f.type);
  // A caller outside rarely knows the building, but a body or shot at its walls points to it
  report.establishmentId ??= establishmentAt(report.leads[0]?.x ?? report.location.x, report.leads[0]?.y ?? report.location.y, pressureConfig.buildingMargin)?.id ?? null;
}

// Does this call tell the police something they didn't already have? Several
// witnesses finding the same body are one incident, not an escalation.
function isNovel(report, facts, sightings) {
  const near = (a, b) => dist(a.x, a.y, b.x, b.y) < pressureConfig.noveltyDistance;
  if (sightings.some((s) => !report.lastKnown || (s.t > report.lastKnown.t && !near(s, report.lastKnown)))) return true;
  return facts.some((f) =>
    LEAD_TYPES.includes(f.type)
      ? !report.leads.some((l) => l.kind === f.type && near(l, f))
      : f.severity > report.severity + 0.05,
  );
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
    const novel = isNovel(r, facts, sightings);
    // Only a real sighting moves the suspect's last known position, not where the caller stood
    if (sightings[0] && (!r.lastKnown || lastKnown.t >= r.lastKnown.t)) r.lastKnown = lastKnown;
    r.severity = Math.max(r.severity, worst.severity);
    r.updatedAt = t;
    addFactLeads(r, facts);
    emit(HeistEvents.REPORT_UPDATED, { report: existing });
    // Dispatch decides what a repeat call means: new information escalates, corroboration
    // makes the units already working the incident more focused
    if (novel) {
      log(`${reporterName} updates the report: ${crimeLabels[worst.type] ?? worst.type}`, "police");
      addHeat(heatGain.perReinforcementReport);
    } else {
      r.corroborations++;
      r.urgency = Math.min(1, r.urgency + pressureConfig.urgencyPerCall);
      log(`${reporterName} confirms the report`, "police");
    }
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
  addFactLeads(entity.getComponent("CrimeReportComponent"), facts);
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
