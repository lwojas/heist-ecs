import { policeConfig } from "../../../data/heist/Police.js";
import { nonLethal } from "../../../data/heist/NonLethal.js";
import { nav, log, trace, entityManager } from "./world.js";
import { isBerserk } from "./berserk.js";
import { dist } from "./geometry.js";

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

// Is this only the aftermath of a berserk spree? Every casualty known belongs to a berserk actor, and none of them is
// berserk (and so dangerous) any more: dead, out, arrested or back to normal. Then there is nobody to catch and the
// response is a disturbance's (a car and a foot unit), not a manhunt's. One casualty from anything else, or a
// berserker still at it, and it is an ordinary incident.
export function isAftermath(report) {
  const ids = Object.values(report.casualties);
  return ids.length > 0 && ids.every((id) => id && !(entityManager().getEntityById(id) && isBerserk(entityManager().getEntityById(id))));
}

// How dangerous an incident is, from what is known about it and (if police know who it is) about
// the suspect's record. It never depends on who the suspect is, only on what they have done.
export function threatOf(report, suspect = null) {
  const w = cfg.threat;
  if (!report.identified && isAftermath(report)) return w.base; // a disturbance to look into, not a spree
  const off = suspect?.getComponent("OffenderComponent");
  return (
    w.base +
    (report.homicide ? w.homicide : 0) +
    (report.identified ? w.identified : 0) +
    (report.dangerous ? w.dangerous : 0) +
    officersDown(report) * w.perOfficerDown +
    Math.max(0, report.knownUnconscious.length - 1) * nonLethal.police.perExtraBodyThreat + // several bodies together are a bigger deal than one

    (off ? off.kills * w.perKill + off.policeKills * w.perPoliceKill : 0)
  );
}

// The plan for a threat: how many cars and officers on foot ("rest" = every uncommitted unit)
export const tierFor = (threat) => cfg.tiers.find((t) => threat >= t.minThreat) ?? cfg.tiers[cfg.tiers.length - 1];
export const planFor = (report, suspect = null) => {
  const { cars, foot } = tierFor(threatOf(report, suspect));
  return { cars: cars === "rest" ? Infinity : cars, foot: foot === "rest" ? Infinity : foot };
};

// Does new evidence belong to an incident that already has a suspect? Yes if it names the same
// person, or is close to where they were last seen and recent enough to be the same spree.
export function foldsInto(report, facts, where, t) {
  if (report.status !== "open" || !report.identified) return false;
  if (facts.some((f) => f.perpId && f.perpId === report.suspectId)) return true;
  const last = report.lastKnown ?? report.location;
  return !!last && dist(last.x, last.y, where.x, where.y) < cfg.merge.radius && t - lastLeadAt(report) < cfg.merge.seconds;
}

// A word for logs and the command state; the response itself comes from the threat
export const incidentClass = (report) => (report.identified ? "manhunt" : report.homicide ? "homicide" : "disturbance");

const tagsInCommon = (a, b) => a.filter((tag) => b.includes(tag)).length;

// How quickly police recognise `actor` as the person they want, in identifications per second, and
// which incident that belongs to. It works on any actor: what matters is whether they are armed,
// in the vehicle police were told about, match the description, or are where a known suspect was last seen.
// Standing near a crime scene is not a reason.
export function recognitionRate(reports, actor, t, caseFiles = []) {
  const r = cfg.recognition;
  const appearance = actor.getComponent("AppearanceComponent");
  const at = actor.getComponent("Position");
  const holder = actor.getComponent("WeaponHolderComponent");
  const body = actor.getComponent("BodyComponent");
  const raised = !!holder?.raised && !!holder.weaponId;
  const recentlyShot = !!body && !!holder && t - body.lastCombatAt < 4 && holder.raisedUntil > t - 4;
  let best = { rate: 0, report: null, caseFile: null };
  const consider = (seconds, report, caseFile = null) => {
    if (1 / seconds > best.rate) best = { rate: 1 / seconds, report, caseFile };
  };
  const open = reports.filter((x) => x.status === "open");
  const newest = open.reduce((a, b) => (!a || b.updatedAt > a.updatedAt ? b : a), null);
  if (raised || recentlyShot) consider(r.armedSeconds, open.find((x) => x.suspectId === actor.id) ?? newest);
  // A photo on file recognises the person themselves, whatever they are wearing or driving now
  const filed = caseFiles.find((c) => c.suspectId === actor.id);
  if (filed) consider(cfg.caseFile.photoSeconds, null, filed);
  for (const rep of open) {
    if (appearance?.vehicleId && (rep.vehicleId === appearance.vehicleId || rep.track?.vehicleId === appearance.vehicleId)) consider(r.vehicleSeconds, rep);
    const common = tagsInCommon(rep.suspectTags, appearance?.tags ?? []);
    if (common >= r.minDescriptionTags) consider(r.descriptionSeconds / (common >= 3 ? 1.5 : 1), rep);
    if (rep.suspectId === actor.id && trackConfidence(rep, t) >= cfg.track.minConfidence) {
      const guess = predictPosition(rep, t);
      if (guess && Math.hypot(guess.x - at.x, guess.y - at.y) < r.trackRadius) consider(r.trackSeconds, rep);
    }
  }
  return best;
}

// The manhunt is over: police give up on the person, and with them everything that pointed at them
// (description, vehicle, track). The scene stays open; without this the next person to match the old
// description, or to drive the old car, is recognised and hunted for no reason.
export function forgetSuspect(report) {
  report.suspectId = null;
  report.suspectTags = [];
  report.vehicleId = null;
  report.track = null;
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

export function closeIncident(report, t, reason = "no leads on the suspect", { silent = false } = {}) {
  if (report.status === "closed") return;
  report.status = "closed";
  report.phase = "resolved";
  report.closedAt = t;
  trace(`${report.id}: resolved (${reason})`);
  if (!silent) log(`Police stand down: ${reason}`, "police");
}
