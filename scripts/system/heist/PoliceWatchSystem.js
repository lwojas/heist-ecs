import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { policeConfig } from "../../data/heist/Police.js";
import { now, isAlive, nav, log, entityManager } from "../utils/heist/world.js";
import { canSeePoint, isDodgy } from "../utils/heist/perception.js";
import { openReports, fileReport, addLead } from "../utils/heist/reports.js";
import { activeCaseFiles } from "../utils/heist/caseFiles.js";
import { trackSuspect, recognitionRate, closeIncident, lastLeadAt } from "../utils/heist/incidents.js";
import { carCanSee } from "../utils/heist/fleet.js";
import { statusOf } from "../utils/heist/status.js";
import { isBerserk } from "../utils/heist/berserk.js";
import { dist, clamp } from "../utils/heist/geometry.js";

const cfg = policeConfig;
const SCAN_SECONDS = 0.25;
const RADIO_TYPES = ["body", "officer_down", "explosion", "murder", "shooting", "violence", "unconscious"];

const comp = (entity) => entity.getComponent("CrimeReportComponent");

// All police perception, and the decision of who police are looking for.
//
// Everything here works on actors, never on "the player":
//   - a crime event names its perpetrator; police who could see it radio it in, and if they saw
//     who did it that person becomes the suspect of the incident (CrimeReportComponent.suspectId)
//   - every few ticks each officer and each patrol car looks at the actors worth looking at (anyone
//     who has offended or is armed in the open): a sighting of a suspect refreshes the shared track,
//     and anyone else is recognised, or not, according to what police know (recognitionRate)
//   - officers' own knowledge (bodies, shots heard) becomes reports
//
// It writes incidents' evidence and suspect, and marks units that witnessed something (`witnessOf`)
// or are in contact (`engagedUntil`). It never assigns units to anything: that is the director's.
export class PoliceWatchSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PoliceTaskComponent", "ActorComponent", "Position", "KnowledgeComponent"]);
    this.scanIn = 0;
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.CRIME, (ev) => this.onCrime(ev));
    events.on(HeistEvents.KILLED, (ev) => this.onOfficerAttacked(ev, "officer_down"));
    events.on(HeistEvents.KILLED, (ev) => this.onBerserkerDown(ev));
    events.on(HeistEvents.HIT, (ev) => this.onOfficerAttacked(ev, "officer_hit"));
  }

  // ---- who is looking ------------------------------------------------------------

  // Officers on foot and the crews of patrol cars. `sees` is plain sight; `noticed` also counts
  // anything close by with a clear line (a killing next to you is noticed even if you are not facing it).
  observers() {
    const near = cfg.witness.nearRadius;
    const out = [];
    for (const o of this.entities) {
      if (!isAlive(o) || isBerserk(o)) continue; // a berserk officer is not on the radio
      const p = o.getComponent("Position");
      const sees = (x, y) => canSeePoint(o, x, y);
      out.push({
        kind: "foot",
        entity: o,
        unit: o.getComponent("PoliceTaskComponent"),
        name: o.getComponent("ActorComponent").name,
        sees,
        noticed: (x, y) => sees(x, y) || (dist(p.x, p.y, x, y) < near && nav().lineClear(p.x, p.y, x, y)),
        isCrew: !!o.getComponent("PoliceTaskComponent").carId,
      });
    }
    for (const car of entityManager().world) {
      const v = car.getComponent("VehicleComponent");
      if (v?.kind !== "police" || v.disabled || !v.cargo.length) continue;
      const see = (x, y) => carCanSee(car, x, y);
      out.push({ kind: "car", entity: car, unit: v, name: `UNIT ${v.unit ?? ""}`, sees: see, noticed: see });
    }
    return out;
  }

  // Actors worth watching: anyone who has offended, anyone police are after, anyone armed in the open
  actorsOfInterest(reports) {
    const wanted = new Set([...reports.map((r) => r.suspectId), ...activeCaseFiles().map((c) => c.suspectId)].filter((id) => id !== null));
    return entityManager().world.filter((e) => {
      const actor = e.getComponent("ActorComponent");
      if (!actor || (actor.faction === "police" && !isBerserk(e)) || !isAlive(e) || e.getComponent("OffenderComponent")?.arrestedAt != null) return false;
      const off = e.getComponent("OffenderComponent");
      // Heat fades in seconds, but a report and a description do not: anyone who offended recently can be recognised
      return wanted.has(e.id) || (!!off && now() - off.lastOffenceAt < cfg.recognition.offenceMemorySeconds) || isDodgy(e);
    });
  }

  // ---- each tick -------------------------------------------------------------------

  update(dt) {
    const t = now();
    for (const o of this.entities) if (isAlive(o) && !isBerserk(o)) this.reportFromFacts(o, t);
    this.scanIn -= dt;
    if (this.scanIn > 0) return;
    this.scanIn = SCAN_SECONDS;
    const reports = openReports().map(comp);
    const watched = this.actorsOfInterest(reports);
    for (const observer of this.observers()) {
      let saw = false;
      for (const actor of watched) {
        const p = actor.getComponent("Position");
        if (observer.sees(p.x, p.y)) {
          saw = true;
          this.sighted(observer, actor, reports, t);
        }
      }
      if (!saw) observer.unit.ident = Math.max(0, (observer.unit.ident ?? 0) - 0.12 * SCAN_SECONDS);
    }
  }

  // An officer or crew sees an actor of interest
  sighted(observer, actor, reports, t) {
    const unit = observer.unit;
    const p = actor.getComponent("Position");
    const off = actor.getComponent("OffenderComponent");
    if (off) off.lastSeenByPoliceAt = t;
    const cases = reports.filter((r) => r.suspectId === actor.id);
    if (cases.length) {
      // A suspect police already have: every sighting refreshes the shared track, and the observer is in contact
      for (const r of cases) trackSuspect(r, { x: p.x, y: p.y, vehicleId: actor.getComponent("AppearanceComponent")?.vehicleId ?? null }, t);
      unit.engagedUntil = t + cfg.engage.seconds;
      return;
    }
    const { rate, report, caseFile } = recognitionRate(reports, actor, t, activeCaseFiles(t));
    if (rate <= 0) {
      unit.ident = Math.max(0, (unit.ident ?? 0) - 0.12 * SCAN_SECONDS);
      return;
    }
    if (unit.identTarget !== actor.id) {
      unit.identTarget = actor.id;
      unit.ident = 0;
    }
    const here = observer.entity.getComponent("Position");
    const closeness = clamp(1 - dist(here.x, here.y, p.x, p.y) / cfg.recognition.range, 0.35, 1);
    unit.ident = (unit.ident ?? 0) + rate * closeness * SCAN_SECONDS;
    if (unit.ident >= 1) {
      unit.ident = 0;
      const holder = actor.getComponent("WeaponHolderComponent");
      this.identify(actor, { report, caseFile, at: p, by: observer.name, dangerous: (!!holder?.raised && !!holder.weaponId) || !!caseFile?.dangerous });
    }
  }

  // ---- crimes ----------------------------------------------------------------------

  // Someone did something. Police who could have seen it radio it in. If they saw who, that person
  // is the suspect from now on; a killing in front of them also turns the witnesses hostile.
  onCrime(ev) {
    const perp = ev.perpetratorId ? entityManager().getEntityById(ev.perpetratorId) : null;
    if (!perp || !isAlive(perp) || !perp.hasComponent("OffenderComponent")) return;
    const witnesses = this.observers().filter((o) => o.noticed(ev.x, ev.y));
    if (!witnesses.length) return;
    const t = now();
    const at = perp.getComponent("Position");
    const appearance = perp.getComponent("AppearanceComponent");
    const sawPerp = ev.blast ? null : witnesses.find((w) => w.noticed(at.x, at.y));
    const deadly = ev.type === "murder" || ev.type === "violence" || ev.type === "shooting";
    const filed = fileReport({
      source: "radio",
      facts: [{ type: ev.type, how: "saw", x: ev.x, y: ev.y, t, perpId: sawPerp ? perp.id : null, tags: sawPerp ? [...(appearance?.tags ?? [])] : [], vehicleId: sawPerp ? appearance?.vehicleId ?? null : null, severity: ev.severity ?? 0.8 }],
      location: { x: ev.x, y: ev.y },
      reporterName: witnesses[0].name,
    });
    const report = comp(filed);
    if (deadly && sawPerp) report.dangerous = true;
    if (ev.type === "murder") report.hostileAt = t; // someone died in front of them
    // The ones who saw it stay on it (the director puts them on the incident); in a killing they are in a fight now
    for (const w of witnesses) {
      if (w.isCrew) continue;
      w.unit.witnessOf = report.id;
      if (deadly) w.unit.engagedUntil = t + cfg.engage.seconds;
    }
    if (sawPerp) this.identify(perp, { report, at, by: sawPerp.name, dangerous: deadly });
  }

  // A berserk suspect has died: whoever did it, the threat is over and so is the manhunt for them. There is nobody left
  // to search for or predict, so their incidents close instead of running down to a search at the last known position.
  onBerserkerDown(ev) {
    const victim = entityManager().getEntityById(ev.targetId);
    if (!victim || !statusOf(victim, "berserk")) return; // the status outlives death (isBerserk does not)
    const t = now();
    for (const e of openReports()) {
      const r = comp(e);
      if (r.suspectId === victim.id) closeIncident(r, t, "suspect down");
    }
  }

  // A colleague was shot or killed: that is a lead and a hostile contact on their incident
  onOfficerAttacked(ev, kind) {
    const victim = entityManager().getEntityById(ev.targetId);
    const car = victim?.getComponent("VehicleComponent");
    const isCar = car?.kind === "police" && !car.disabled && car.cargo.length > 0;
    if (!isCar && victim?.getComponent("ActorComponent")?.faction !== "police") return;
    const shooter = ev.shooterId ? entityManager().getEntityById(ev.shooterId) : null;
    if (!shooter || (shooter.getComponent("ActorComponent")?.faction === "police" && !isBerserk(shooter))) return; // colleagues do not shoot colleagues, a berserk one does
    const p = victim.getComponent("Position");
    const t = now();
    // A car's crew are its cargo, not entities: the car itself is the unit in contact
    const unit = isCar ? car : victim.getComponent("PoliceTaskComponent");
    if (unit) unit.engagedUntil = t + cfg.engage.seconds;
    // An officer killed: the car they rode in is evidence now if it ends up empty
    const home = !isCar && kind === "officer_down" && unit?.carId ? entityManager().getEntityById(unit.carId)?.getComponent("VehicleComponent") : null;
    if (home) {
      home.crewLost = true;
      home.crewBerserkId = isBerserk(shooter) ? shooter.id : home.crewBerserkId;
    }
    let report = unit?.reportId ? entityManager().getEntityById(unit.reportId)?.getComponent("CrimeReportComponent") : null;
    if (report?.mergedInto) report = null;
    // A patrol unit shot with no incident yet: the radio call opens one
    report ??= comp(
      fileReport({
        source: "radio",
        facts: [{ type: isCar ? "shooting" : "officer_down", how: "saw", x: p.x, y: p.y, t, perpId: null, tags: [], severity: 0.95 }],
        reporterName: isCar ? `UNIT ${car.unit ?? ""}` : victim.getComponent("ActorComponent").name,
      }),
    );
    addLead(report, p.x, p.y, t, kind);
    if (!isCar && !report.downedOfficerIds.includes(ev.targetId)) report.downedOfficerIds.push(ev.targetId);
    if (kind === "officer_down") report.homicide = true;
    report.dangerous = true; // they have shot at or killed police
    report.hostileAt = t;
    report.updatedAt = t;
    if (!isCar) return;
    // The crew stay on it (the director puts them on the incident), and if they can see who fired, that is the suspect
    unit.witnessOf = report.id;
    const at = shooter.getComponent("Position");
    if (at && carCanSee(victim, at.x, at.y)) this.identify(shooter, { report, at, by: `UNIT ${car.unit ?? ""}`, dangerous: true });
  }

  // What an officer knows becomes reports: bodies found, shots heard, what they saw. Hearing something
  // is a report to command; only an officer who saw it stays on it, as a witness.
  reportFromFacts(o, t) {
    const task = o.getComponent("PoliceTaskComponent");
    const knowledge = o.getComponent("KnowledgeComponent");
    const assigned = !!task.reportId;
    if (!assigned && task.mode !== "patrol") return;
    const colleaguesShot = knowledge.lastHeardShot?.byPolice ? knowledge.lastHeardShot.factId : null;
    const facts = knowledge.facts.filter((f) => !f.reported && f.id !== colleaguesShot && (!assigned || RADIO_TYPES.includes(f.type)));
    if (!facts.length) return;
    const report = comp(fileReport({ source: "radio", facts, reporterName: o.getComponent("ActorComponent").name }));
    facts.forEach((f) => (f.reported = true));
    if (!assigned && facts.some((f) => f.how === "saw")) task.witnessOf = report.id;
    void t;
  }

  // ---- who police are looking for ----------------------------------------------------------

  // Police now know who did it. Opens or confirms the suspect's incident, records what they look
  // like and where they are, and folds in other incidents that evidently belong to them.
  identify(actor, { report = null, caseFile = null, at, by = "An officer", dangerous = false }) {
    const t = now();
    const appearance = actor.getComponent("AppearanceComponent");
    const open = openReports().map(comp);
    const belongs = (r) => r && r.status === "open" && (r.suspectId === null || r.suspectId === actor.id);
    let r = belongs(report) ? report : null;
    r ??= open.find((x) => x.suspectId === actor.id);
    r ??= open.filter((x) => x.suspectId === null && this.fits(x, actor, at, t)).sort((a, b) => dist(a.lastKnown?.x ?? 0, a.lastKnown?.y ?? 0, at.x, at.y) - dist(b.lastKnown?.x ?? 0, b.lastKnown?.y ?? 0, at.x, at.y))[0];
    if (caseFile) caseFile.spent = true;
    if (!r && caseFile) {
      // Recognised from a photo on file: the manhunt is for the crime they were filmed committing
      r = comp(
        fileReport({
          source: "radio",
          facts: [{ type: caseFile.crimeType, how: "saw", x: at.x, y: at.y, t, perpId: actor.id, tags: [...caseFile.tags, ...(appearance?.tags ?? [])], weaponId: caseFile.weaponId, vehicleId: caseFile.vehicleId, severity: caseFile.severity }],
          location: caseFile.location,
          establishmentId: caseFile.establishmentId,
          reporterName: by,
        }),
      );
    }
    if (!r) {
      const last = actor.getComponent("OffenderComponent")?.offences.at(-1);
      r = comp(
        fileReport({
          source: "radio",
          facts: [{ type: last?.type ?? (dangerous ? "shooting" : "armed_person"), how: "saw", x: at.x, y: at.y, t, perpId: actor.id, tags: [...(appearance?.tags ?? [])], severity: dangerous ? 0.85 : 0.5 }],
          reporterName: by,
        }),
      );
    }
    const first = r.suspectId !== actor.id;
    r.suspectId = actor.id;
    r.dangerous ||= dangerous;
    r.hostileAt = t;
    for (const tag of appearance?.tags ?? []) if (!r.suspectTags.includes(tag)) r.suspectTags.push(tag);
    const vehicleId = appearance?.vehicleId ?? null;
    trackSuspect(r, { x: at.x, y: at.y, vehicleId }, t);
    if (vehicleId) r.vehicleId = vehicleId;
    if (first) {
      const you = actor.hasComponent("PlayerComponent");
      log(you ? `${by} identified you!` : `${by} identified ${actor.getComponent("ActorComponent")?.name ?? "a suspect"}`, you ? "alert" : "police");
    }
    this.mergeRelated(r, actor, t);
  }

  // Does an unidentified incident's evidence fit this actor: their vehicle, their description,
  // or close in place and time to where they were just seen?
  fits(r, actor, at, t) {
    const appearance = actor.getComponent("AppearanceComponent");
    const tags = appearance?.tags ?? [];
    const common = r.suspectTags.filter((tag) => tags.includes(tag)).length;
    if (appearance?.vehicleId && r.vehicleId === appearance.vehicleId) return true;
    if (common >= cfg.recognition.minDescriptionTags) return true;
    const last = r.lastKnown ?? r.location;
    return !!last && dist(last.x, last.y, at.x, at.y) < cfg.merge.radius && t - lastLeadAt(r) < cfg.merge.seconds;
  }

  // Other open incidents that belong to the same suspect become part of this one (the director
  // moves the units that were on them)
  mergeRelated(primary, actor, t) {
    const at = primary.lastKnown ?? primary.location;
    for (const entity of openReports()) {
      const other = comp(entity);
      if (other === primary || !(other.suspectId === actor.id || (other.suspectId === null && this.fits(other, actor, at, t)))) continue;
      for (const lead of other.leads) addLead(primary, lead.x, lead.y, lead.t, lead.kind);
      for (const b of other.knownBodies) if (!primary.knownBodies.some((c) => (b.id ? c.id === b.id : dist(c.x, c.y, b.x, b.y) < 40))) primary.knownBodies.push(b);
      for (const b of other.knownOfficersDown) if (!primary.knownOfficersDown.some((c) => (b.id ? c.id === b.id : dist(c.x, c.y, b.x, b.y) < 40))) primary.knownOfficersDown.push(b);
      for (const id of other.downedOfficerIds) if (!primary.downedOfficerIds.includes(id)) primary.downedOfficerIds.push(id);
      for (const tag of other.suspectTags) if (!primary.suspectTags.includes(tag)) primary.suspectTags.push(tag);
      primary.homicide ||= other.homicide;
      primary.dangerous ||= other.dangerous;
      primary.severity = Math.max(primary.severity, other.severity);
      primary.unitsSent += other.unitsSent;
      other.mergedInto = primary.id;
      closeIncident(other, t, `merged into ${primary.id}`, { silent: true });
    }
  }
}
