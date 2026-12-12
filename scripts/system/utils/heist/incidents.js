import { policeConfig } from "../../../data/heist/Police.js";
import { nav, log, trace } from "./world.js";
import { clamp } from "./geometry.js";

// An incident is a CrimeReportComponent. These helpers answer the questions
// police command asks of it. Nothing here reads the player: intel arrives only
// through trackSuspect(), called when an officer or car actually sees them.

const cfg = policeConfig;

export const incidentType = (report) => cfg.incidentTypes[report.crimeType] ?? {};
export const isAnonymous = (report) => !!incidentType(report).anonymous;

// Three different things police can know, derived so they can never contradict:
//   crime      - something happened here
//   described  - and there is a suspect description
//   identified - an officer saw the player and judged them to be the suspect
//   located    - identified, and the intel on where they are is still fresh
export function knowledgeState(report, t) {
  if (report.identified) return trackConfidence(report, t) >= cfg.track.locatedConfidence ? "located" : "identified";
  return report.suspectTags.length ? "described" : "crime";
}

export const officersDown = (report) => Math.max(report.downedOfficerIds.length, report.knownOfficersDown.length);

// A report about a body is already about that body: only further casualties escalate it
export const casualties = (report) => Math.max(0, report.knownBodies.length - (report.crimeType === "body" || report.crimeType === "murder" ? 1 : 0));

export function incidentScore(report) {
  const d = cfg.demand;
  return (
    report.severity +
    d.casualtyWeight * Math.min(casualties(report), d.casualtyCap) +
    d.officerDownWeight * officersDown(report) +
    (report.identified ? d.identifiedWeight : 0) +
    d.urgencyWeight * report.urgency +
    (incidentType(report).scoreBonus ?? 0)
  );
}

// 0 routine, 1 significant, 2 major
export function escalationLevel(report) {
  const score = incidentScore(report);
  return score >= cfg.demand.highAlertScore ? 2 : score >= cfg.demand.activeScore ? 1 : 0;
}

export function baseDemand(report) {
  const d = cfg.demand;
  return clamp(Math.round(incidentScore(report) * d.perScore), d.min, d.max);
}

// The freshest moment police learned anything about this incident
export function lastLeadAt(report) {
  let last = Math.max(report.createdAt, report.updatedAt, report.hostileAt, report.lastKnown?.t ?? 0);
  for (const lead of report.leads) last = Math.max(last, lead.t);
  return last;
}

export function trackConfidence(report, t) {
  return report.track ? Math.exp(-(t - report.track.t) / cfg.track.tau) : 0;
}

// Records a sighting of the suspect. Velocity is smoothed from successive
// sightings so a heading survives losing sight; confidence then decays with age.
export function trackSuspect(report, { x, y, vehicleId = null }, t) {
  const prev = report.track;
  let vx = 0;
  let vy = 0;
  if (prev) {
    const dt = t - prev.t;
    vx = prev.vx;
    vy = prev.vy;
    if (dt > 0.001 && dt < 4) {
      // the first measured velocity is taken as is; later ones are blended in
      const k = prev.samples < 2 ? 1 : Math.min(1, dt * 3);
      vx += ((x - prev.x) / dt - vx) * k;
      vy += ((y - prev.y) / dt - vy) * k;
    } else if (dt >= 4) {
      vx = 0;
      vy = 0;
    }
  }
  const speed = Math.hypot(vx, vy);
  report.track = {
    x,
    y,
    t,
    vx,
    vy,
    speed,
    heading: speed > cfg.track.minHeadingSpeed ? Math.atan2(vy, vx) : prev?.heading ?? null,
    vehicleId,
    inVehicle: !!vehicleId,
    samples: (prev?.samples ?? 0) + (prev && t - prev.t > 0.001 ? 1 : 0),
  };
  report.lastKnown = { x, y, t };
  report.lastContactAt = Math.max(report.lastContactAt, t);
  report.updatedAt = t;
}

// Where the suspect probably is now: the last sighting pushed along its heading
// until it would hit a wall. `extraSeconds` aims further ahead (interceptors).
export function predictPosition(report, t, extraSeconds = 0) {
  const tr = report.track;
  if (!tr) return report.lastKnown ? { x: report.lastKnown.x, y: report.lastKnown.y } : null;
  const age = Math.min(t - tr.t + extraSeconds, cfg.track.maxProjectSeconds);
  if (tr.heading == null || tr.speed < cfg.track.minHeadingSpeed || age <= 0) return { x: tr.x, y: tr.y };
  const length = tr.speed * age;
  const ux = Math.cos(tr.heading);
  const uy = Math.sin(tr.heading);
  let reach = 0;
  while (reach < length && !nav().isBlockedAt(tr.x + ux * (reach + 20), tr.y + uy * (reach + 20))) reach += 20;
  return { x: tr.x + ux * reach, y: tr.y + uy * reach };
}

export function closeIncident(report, t, reason = "no leads on the suspect") {
  if (report.status === "closed") return;
  report.status = "closed";
  report.phase = "resolved";
  report.closedAt = t;
  trace(`${report.id}: resolved (${reason})`);
  log(`Police stand down: ${reason}`, "police");
}
