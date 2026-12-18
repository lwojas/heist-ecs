import { spawn, now, log, emit, entityManager } from "./world.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { crimeLabels } from "../../../data/heist/Crimes.js";
import { wantedLevels, pressureConfig } from "../../../data/heist/Wanted.js";
import { dist } from "./geometry.js";
import { establishmentAt } from "./perception.js";
import { isAnonymous, foldsInto } from "./incidents.js";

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

const LEAD_TYPES = ["violence", "murder", "shooting", "body", "officer_down", "gunshot", "explosion", "unconscious"];
const SAME_SPOT = 40; // casualties this close are the same casualty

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

// Casualties are counted from what was actually found, one per spot. Returns whether this one was new.
function countCasualty(list, f) {
  const same = (c) => (f.subjectId ? c.id === f.subjectId : !c.id && dist(c.x, c.y, f.x, f.y) < SAME_SPOT);
  if (list.some(same)) return false;
  list.push({ id: f.subjectId, x: f.x, y: f.y });
  return true;
}

// Returns whether any of the facts was news (anything but a casualty already counted)
function addFactLeads(report, facts) {
  let news = false;
  for (const f of facts) {
    if (!LEAD_TYPES.includes(f.type)) {
      news = true;
      continue;
    }
    // Another witness finding a casualty police already know of is corroboration, not a new lead: it must not
    // re-date the incident, or a body that keeps being found keeps the incident fresh for ever
    const newCasualty = f.type === "body" ? countCasualty(report.knownBodies, f) : f.type === "officer_down" ? countCasualty(report.knownOfficersDown, f) : true;
    if (newCasualty) {
      news = true;
      addLead(report, f.x, f.y, f.t, f.type);
    }
    if (f.type === "body" || f.type === "officer_down") report.casualties[f.subjectId ?? `${Math.round(f.x)},${Math.round(f.y)}`] = f.berserkId ?? null;
    // Someone found out cold is a place to look and a body count for the threat, but not a death: no homicide
    if (f.type === "unconscious" && f.subjectId && !report.knownUnconscious.some((u) => u.id === f.subjectId)) {
      const stillOut = entityManager().getEntityById(f.subjectId)?.getComponent("BodyComponent")?.unconscious;
      report.knownUnconscious.push({ id: f.subjectId, x: f.x, y: f.y, wokenAt: stillOut ? null : now() });
    }
    // a death is known: this is a homicide from now on (the lead types above are the ones that mean one)
    if (["body", "murder", "officer_down"].includes(f.type)) report.homicide = true;
  }
  // A caller outside rarely knows the building, but a body or shot at its walls points to it
  report.establishmentId ??= establishmentAt(report.leads[0]?.x ?? report.location.x, report.leads[0]?.y ?? report.location.y, pressureConfig.buildingMargin)?.id ?? null;
  return news;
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

// The closed incident that already dealt with every casualty these facts are about, if there is one.
// Only a call made up entirely of such facts is dropped; anything else (a shot, a sighting) is new.
function handledCasualties(facts) {
  if (!facts.every((f) => (f.type === "body" || f.type === "officer_down") && f.subjectId)) return null;
  const closed = allReports()
    .filter((e) => e.getComponent("CrimeReportComponent").status === "closed")
    .map((e) => ({ e, r: e.getComponent("CrimeReportComponent") }));
  const knows = ({ r }, id) => r.downedOfficerIds.includes(id) || r.knownBodies.some((b) => b.id === id) || r.knownOfficersDown.some((b) => b.id === id);
  const owners = facts.map((f) => closed.find((c) => knows(c, f.subjectId)));
  return owners.every(Boolean) ? owners[0].e : null;
}

// Turns what an NPC (or a sensor) knows into a police report. Reports are the
// only way crime information reaches the police: location, what the caller
// could actually see, and the best guess at where the suspect went.
export function fileReport({ source, facts: allFacts, establishmentId = null, location = null, reporterName = "CALLER" }) {
  // A casualty police already have on a closed incident is not news: finding the same body again
  // must not open a second incident for it
  const handled = handledCasualties(allFacts);
  if (handled) return handled;
  const facts = allFacts;
  const radio = source === "radio"; // police talking to police: no corroboration or heat
  const worst = facts.reduce((a, b) => (b.severity > a.severity ? b : a), facts[0]);
  const t = now();
  const where = location ?? { x: worst.x, y: worst.y };
  const tags = [...new Set(facts.flatMap((f) => f.tags))];
  const weaponId = facts.find((f) => f.weaponId)?.weaponId ?? null;
  const vehicleId = facts.find((f) => f.vehicleId)?.vehicleId ?? null;
  const sightings = facts.filter((f) => f.how === "saw" && f.perpId).sort((a, b) => b.t - a.t);
  const lastKnown = sightings[0] ? { x: sightings[0].x, y: sightings[0].y, t: sightings[0].t } : { ...where, t };

  // New evidence that fits a suspect police already have (same person, or close in place and time)
  // joins their incident rather than opening another
  const manhunt = openReports().find((e) => foldsInto(e.getComponent("CrimeReportComponent"), facts, where, t));
  const existing = manhunt ?? openReports().find((e) => {
    const r = e.getComponent("CrimeReportComponent");
    // Evidence near the scene or near any known lead belongs to the same incident
    return (
      (establishmentId && r.establishmentId === establishmentId) ||
      (r.location && dist(r.location.x, r.location.y, where.x, where.y) < 260) ||
      r.leads.some((l) => dist(l.x, l.y, where.x, where.y) < 260)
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
    // A repeat finding of a known casualty does not make the incident any younger
    if (addFactLeads(r, facts)) r.updatedAt = t;
    emit(HeistEvents.REPORT_UPDATED, { report: existing });
    // Dispatch decides what a repeat call means: new information escalates, corroboration
    // makes the units already working the incident more focused
    if (novel) {
      if (!radio) log(`${reporterName} updates the report: ${crimeLabels[worst.type] ?? worst.type}`, "police");
    } else if (!radio) {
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
  return entity;
}
