import { System } from "../System.js";
import { policeConfig } from "../../data/heist/Police.js";
import { wantedLevels } from "../../data/heist/Wanted.js";
import { now, isAlive, log, trace, entityManager, svc } from "../utils/heist/world.js";
import { openReports, allReports, pressurePoint, levelForHeat } from "../utils/heist/reports.js";
import { incidentType, knowledgeState, incidentClass, planFor, threatOf, lastLeadAt, officersDown, trackConfidence, predictPosition, closeIncident } from "../utils/heist/incidents.js";
import { policeSettings, findStation, findCommand, routeCar, standDownCar, spawnPoliceCar, nextUnitNumber } from "../utils/heist/fleet.js";
import { assignOfficer, assignCar, releaseOfficer, releaseCar, focusOf } from "../utils/heist/dispatch.js";
import { dist, clamp } from "../utils/heist/geometry.js";

const cfg = policeConfig;
const THINK_INTERVAL = 0.4;
const HUNTING = ["hunt", "pursue"];

const ctxThreatLabel = (r) => incidentClass(r);

const STATE_LABELS = {
  PEACEFUL: "PEACEFUL",
  INVESTIGATING: "INVESTIGATING",
  ACTIVE_INCIDENT: "ACTIVE INCIDENT",
  ACTIVE_PURSUIT: "ACTIVE PURSUIT",
  HIGH_ALERT: "HIGH ALERT",
};

// Police command. It decides *who is assigned to which incident*, and nothing else about units.
//
// Weighting: every incident has a `threat`, worked out from what is known about it and about its
// suspect's record (see threatOf), and the threat picks the plan (cars and officers on foot, `tiers`
// in Police.js). Heavier incidents are staffed first and may take units from lighter ones, with three
// limits so the city is neither emptied nor saturated:
//   - a unit in contact with a suspect (`engagedUntil`) is committed and is never taken or released
//   - a lighter incident always keeps its minimum (`reserve`)
//   - the force is finite: baseline units plus the station's cars, never more than `maxCars`
// None of this refers to a particular actor. A killing spree by the player, by a civilian, or by
// someone the player is controlling is the same incident with the same plan.
//
// Who owns what:
//   incident     CrimeReportComponent (evidence and suspect are written by PoliceWatchSystem)
//   assignment   reportId on an officer or car: this system only (units that witnessed something
//                ask for it by setting `witnessOf`)
//   unit state   PoliceTaskComponent.mode: PoliceSystem only
//   command      PoliceCommandComponent: derived every tick
export class PoliceDirectorSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["CrimeReportComponent"]);
    this.nextThink = 0;
    this.lastThink = 0;
  }

  update() {
    const t = now();
    const station = findStation()?.getComponent("PoliceStationComponent");
    const command = findCommand()?.getComponent("PoliceCommandComponent");
    if (!station || !command) return;
    if (t >= station.nextRestockAt) {
      if (station.cars < station.capacity) station.cars++;
      station.nextRestockAt = t + cfg.station.restockSeconds;
    }
    if (t < this.nextThink) return;
    this.nextThink = t + THINK_INTERVAL;

    const everything = allReports().map((e) => e.getComponent("CrimeReportComponent"));
    for (const r of everything) this.updateLifecycle(r, t);
    const ctx = this.gather(everything, t);
    const open = ctx.open;

    this.adopt(ctx, t);
    for (const r of open) {
      this.staff(r, ctx, t);
      this.release(r, ctx, t);
    }
    this.deploy(open, ctx, station, command, t);
    this.recall(open, ctx, station, command, t);
    this.serviceCars(ctx);
    this.runChase(ctx, t);
    this.updateOperationalState(command, station, open, ctx, t);
  }

  // ---- incidents ---------------------------------------------------------

  // fresh -> investigating -> stale -> resolved, measured from the last lead.
  effectiveAge(r, t) {
    const age = t - lastLeadAt(r);
    return r.searchedOut ? Math.max(age, cfg.incident.staleAfter + (t - r.searchedAt)) : age;
  }

  updateLifecycle(r, t) {
    if (r.status !== "open") return;
    const age = this.effectiveAge(r, t);
    if (age >= cfg.incident.resolveAfter && !HUNTING.includes(r.posture)) {
      closeIncident(r, t);
      return;
    }
    r.phase = age < cfg.incident.freshSeconds ? "fresh" : age < cfg.incident.staleAfter ? "investigating" : "stale";
  }

  // The plan for an incident's threat, shrinking as it goes cold (a manhunt never does while it is on)
  planNow(r, t, suspect) {
    const plan = planFor(r, suspect);
    if (plan.cars === Infinity || HUNTING.includes(r.posture)) return plan;
    const span = cfg.incident.resolveAfter - cfg.incident.staleAfter;
    const cooled = clamp((this.effectiveAge(r, t) - cfg.incident.staleAfter) / span, 0, 1);
    if (cooled === 0) return plan;
    const keep = 1 - (1 - cfg.incident.minDemandScale) * cooled;
    return { cars: Math.round(plan.cars * keep), foot: Math.round(plan.foot * keep) };
  }

  // ---- units -------------------------------------------------------------

  // Everything on the street. Cars (with or without their crew out) and officers on foot; a car's crew
  // belong to the car. Units whose incident was merged into another follow it, and each unit carries
  // whether it is free, mobile, and committed (in contact with a suspect).
  gather(everything, t) {
    const byId = new Map(everything.map((r) => [r.id, r]));
    const resolve = (id) => {
      let r = id ? byId.get(id) : null;
      while (r?.mergedInto) r = byId.get(r.mergedInto);
      return r && r.status === "open" ? r.id : null;
    };
    const open = everything.filter((r) => r.status === "open");
    const suspectOf = (r) => (r.suspectId ? entityManager().getEntityById(r.suspectId) : null);
    const threat = new Map(open.map((r) => [r.id, threatOf(r, suspectOf(r))]));
    open.sort((a, b) => threat.get(b.id) - threat.get(a.id) || a.createdAt - b.createdAt);
    const plan = new Map(open.map((r) => [r.id, this.planNow(r, t, suspectOf(r))]));

    const world = entityManager().world;
    const crewEngaged = new Map();
    // an officer whose incident has become part of another moves with it
    for (const e of world) {
      const task = e.getComponent("PoliceTaskComponent");
      if (!task?.reportId) continue;
      const to = resolve(task.reportId);
      if (to && to !== task.reportId) task.reportId = to;
      if (task.carId) crewEngaged.set(task.carId, Math.max(crewEngaged.get(task.carId) ?? -999, task.engagedUntil));
    }
    const cars = [];
    const carIds = new Set();
    for (const e of world) {
      const v = e.getComponent("VehicleComponent");
      if (v?.kind !== "police" || v.disabled) continue;
      carIds.add(e.id);
      if (v.reportId) {
        const to = resolve(v.reportId);
        v.reportId = to; // merged: follow it; closed: nobody to work for
        // Crew of a car whose incident has closed are not left driving at nothing
        if (!to && !v.arrived && !v.patrol && !v.leaving) standDownCar(e);
      }
      const incidentId = v.reportId;
      const mobile = !v.arrived && v.cargo.length > 0;
      const free = mobile && !incidentId && (v.patrol || v.leaving);
      cars.push({ kind: "car", entity: e, comp: v, pos: e.getComponent("Position"), incidentId, free, mobile, origin: v.origin, engagedUntil: Math.max(v.engagedUntil, crewEngaged.get(e.id) ?? -999) });
    }
    const foot = [];
    for (const e of world) {
      const task = e.getComponent("PoliceTaskComponent");
      if (!task || !isAlive(e) || task.mode === "dead") continue;
      if (task.carId && carIds.has(task.carId)) continue; // crew
      const incidentId = task.reportId && byId.get(task.reportId)?.status === "open" ? task.reportId : null;
      const free = !incidentId && (task.mode === "patrol" || task.mode === "stand_down");
      if (!incidentId && !free) continue;
      foot.push({ kind: "foot", entity: e, comp: task, pos: e.getComponent("Position"), incidentId, free, mobile: true, origin: task.origin, engagedUntil: task.engagedUntil });
    }
    return { byId, open, threat, plan, cars, foot, resolve };
  }

  eta(u, at) {
    const d = dist(u.pos.x, u.pos.y, at.x, at.y);
    return u.kind === "car" ? (d * cfg.response.pathFactor) / cfg.response.carSpeed + 2 : (d * 1.15) / cfg.response.footSpeed;
  }

  // Officers and crews that saw something happen go onto that incident, as long as that does not take
  // them from a heavier one or out of a fight
  adopt(ctx, t) {
    for (const u of [...ctx.cars, ...ctx.foot]) {
      const wanted = u.comp.witnessOf;
      if (!wanted) continue;
      u.comp.witnessOf = null;
      const id = ctx.resolve(wanted);
      const r = id ? ctx.byId.get(id) : null;
      if (!r || !u.mobile || u.incidentId === id) continue;
      const mine = u.incidentId ? ctx.byId.get(u.incidentId) : null;
      if (mine && (ctx.threat.get(mine.id) >= ctx.threat.get(id) || u.engagedUntil > t)) continue;
      this.assign(u, r, t);
    }
  }

  // Fill the plan: the nearest free units first, then units from lighter incidents. A unit that is in
  // contact with a suspect is never taken, and a lighter incident is never left below its reserve.
  staff(r, ctx, t) {
    if (t < r.createdAt + cfg.response.callHandlingSeconds + (incidentType(r).dispatchDelay ?? 0)) return;
    const plan = ctx.plan.get(r.id);
    const mine = ctx.threat.get(r.id);
    const at = focusOf(r, t);
    for (const kind of ["cars", "foot"]) {
      const units = kind === "cars" ? ctx.cars : ctx.foot;
      const keep = cfg.reserve[kind];
      let have = units.filter((u) => u.incidentId === r.id).length;
      const stealable = (u) => {
        const other = u.incidentId && ctx.byId.get(u.incidentId);
        if (!other || ctx.threat.get(other.id) >= mine || u.engagedUntil > t) return false;
        return units.filter((x) => x.incidentId === other.id).length > keep;
      };
      const candidates = units.filter((u) => u.mobile && u.incidentId !== r.id && (u.free || stealable(u))).sort((a, b) => this.eta(a, at) - this.eta(b, at));
      for (const u of candidates) {
        if (have >= plan[kind]) break;
        // taking from another incident re-checks that it can spare the unit
        if (!u.free && !stealable(u)) continue;
        this.assign(u, r, t);
        have++;
      }
    }
  }

  assign(u, r, t) {
    if (u.kind === "foot") assignOfficer(u.entity, r);
    else assignCar(u.entity, r, t);
    u.free = false;
    u.incidentId = r.id;
    trace(`${r.id}: ${u.kind} ${u.entity.id} assigned (threat ${ctxThreatLabel(r)})`);
  }

  // Let units go one at a time once an incident holds more than its (cooling) plan wants. Units in
  // contact with a suspect are not released.
  release(r, ctx, t) {
    if (HUNTING.includes(r.posture) || r.phase === "fresh" || t < r.nextReleaseAt) return;
    const plan = ctx.plan.get(r.id);
    const at = pressurePoint(r);
    for (const kind of ["cars", "foot"]) {
      const mine = (kind === "cars" ? ctx.cars : ctx.foot).filter((u) => u.incidentId === r.id);
      if (mine.length <= plan[kind]) continue;
      // station cars first, then whoever is furthest from the scene
      const pick = mine
        .filter((u) => u.engagedUntil <= t)
        .sort((a, b) => (b.origin === "station") - (a.origin === "station") || dist(b.pos.x, b.pos.y, at.x, at.y) - dist(a.pos.x, a.pos.y, at.x, at.y))[0];
      if (!pick) continue;
      r.nextReleaseAt = t + cfg.incident.releaseInterval;
      if (pick.kind === "foot") releaseOfficer(pick.entity);
      else releaseCar(pick.entity);
      pick.incidentId = null;
      pick.free = pick.mobile;
      trace(`${r.id}: released ${pick.kind} ${pick.entity.id}`);
      return;
    }
  }

  // ---- how many cars are out -------------------------------------------------

  // The first homicide brings one more patrol car once it has been investigated; every different
  // homicide brings two more at once; each officer killed in a manhunt brings one. Never more than maxCars.
  deploy(open, ctx, station, command, t) {
    const d = cfg.deployment;
    for (const r of open) {
      if (r.homicide && !command.homicideIds.includes(r.id)) {
        command.homicideIds.push(r.id);
        if (command.homicideIds.length >= 2) command.extraCars += d.perAdditionalHomicide;
        trace(`homicide #${command.homicideIds.length}: ${r.id}`);
      }
    }
    if (!command.firstInvestigated && command.homicideIds.length) {
      const first = allReports().map((e) => e.getComponent("CrimeReportComponent")).find((r) => r.id === command.homicideIds[0]);
      if (!first || first.status === "closed" || first.phase === "stale" || first.searchedOut) {
        command.firstInvestigated = true;
        command.extraCars += d.afterFirstHomicide;
      }
    }
    const down = open.reduce((n, r) => n + officersDown(r), 0);
    if (down > command.downCounted) {
      command.extraCars += (down - command.downCounted) * d.perOfficerDown;
      command.downCounted = down;
    }
    const target = Math.min(d.maxCars, policeSettings().patrolCars + command.extraCars);
    command.targetCars = target;
    const out = ctx.cars.filter((c) => !c.entity.getComponent("VehicleComponent").leaving).length;
    if (out >= target || station.offline || station.cars <= 0 || t < station.nextDispatchAt) return;
    // equipment follows the worst suspect's record: whoever that is
    const heat = Math.max(0, ...open.map((r) => (r.suspectId ? entityManager().getEntityById(r.suspectId)?.getComponent("OffenderComponent")?.heat ?? 0 : 0)));
    const level = wantedLevels[Math.min(Math.max(1, levelForHeat(heat)), wantedLevels.length - 1)];
    const car = this.sendStationCar(station, t, { officers: level.officers, weapon: level.weapon, speed: level.speed, patrol: true });
    // out of the garage and onto the road network; it is a free patrol car from here and will be assigned like any other
    const g = svc("City").police.garage;
    routeCar(car, g.x, g.y);
    ctx.cars.push({ kind: "car", entity: car, pos: car.getComponent("Position"), incidentId: null, free: true, mobile: true, origin: "station" });
    log(`DISPATCH: unit ${car.getComponent("VehicleComponent").unit} deployed on patrol`, "police");
  }

  sendStationCar(station, t, { officers, weapon, speed = 1, reportId = null, patrol = false }) {
    const city = svc("City");
    const g = city.police.garage;
    station.cars--;
    station.nextDispatchAt = t + cfg.station.dispatchInterval;
    return spawnPoliceCar({ x: g.x, y: g.y, angle: city.police.heading, officers, weapon, speed, origin: "station", reportId, patrol, unit: nextUnitNumber() });
  }

  // Calm for long enough: the extra cars go home, one at a time, and the count starts again
  recall(open, ctx, station, command, t) {
    if (open.length) {
      command.calmSince = null;
      return;
    }
    command.calmSince ??= t;
    if (t - command.calmSince < cfg.deployment.calmSeconds) return;
    command.extraCars = 0;
    command.homicideIds = [];
    command.firstInvestigated = false;
    command.downCounted = 0;
    if (t < station.nextRecallAt) return;
    const spare = ctx.cars.find((c) => c.free && c.origin === "station" && c.entity.getComponent("VehicleComponent").patrol);
    if (!spare) return;
    station.nextRecallAt = t + cfg.deployment.recallInterval;
    standDownCar(spare.entity);
  }

  // A cruiser that has taken a beating goes back to the station and a fresh one takes its place
  serviceCars(ctx) {
    for (const u of ctx.cars) {
      const v = u.entity.getComponent("VehicleComponent");
      if (!u.free || !v.patrol || v.health >= v.maxHealth * cfg.station.serviceBelow) continue;
      v.origin = "station";
      standDownCar(u.entity);
    }
  }

  // ---- cars on the road ---------------------------------------------------------

  runChase(ctx, t) {
    for (const u of ctx.cars) {
      if (!u.incidentId || !u.mobile) continue;
      const r = ctx.byId.get(u.incidentId);
      const car = u.entity;
      const v = car.getComponent("VehicleComponent");
      const tracking = r.identified && trackConfidence(r, t) >= cfg.track.minConfidence;
      // The second car aims ahead of the first, so two cars do not stack up behind the suspect
      const lead = (v.unit % 2) * cfg.track.interceptAhead;
      const want = tracking ? predictPosition(r, t, lead) : pressurePoint(r);
      // A suspect seen driving is chased on; one on foot is not worth staying in the car for
      v.keepChasing = tracking && r.track?.inVehicle && t - r.track.t < cfg.track.vehicleChaseSeconds;
      if (t < v.retargetAt) continue;
      if (v.keepChasing || !v.aim || dist(v.aim.x, v.aim.y, want.x, want.y) > 100) {
        routeCar(car, want.x, want.y);
        v.retargetAt = t + cfg.track.retargetSeconds;
      }
    }
  }

  // ---- command state -------------------------------------------------------

  // Derived each tick from the incidents, so it cannot drift out of step with them
  updateOperationalState(command, station, open, ctx, t) {
    let state = "PEACEFUL";
    let primary = null;
    for (const r of open) if (!primary || ctx.threat.get(r.id) > ctx.threat.get(primary.id)) primary = r;
    if (open.length) {
      const down = open.reduce((n, r) => n + officersDown(r), 0);
      if (down > 0 || command.homicideIds.length >= 2) state = "HIGH_ALERT";
      else if (open.some((r) => knowledgeState(r, t) === "located")) state = "ACTIVE_PURSUIT";
      else if (open.some((r) => r.identified || r.homicide)) state = "ACTIVE_INCIDENT";
      else state = "INVESTIGATING";
    }
    if (state !== command.state) {
      log(`POLICE COMMAND: ${STATE_LABELS[state]}`, "police");
      command.state = state;
      command.since = t;
    }
    command.primaryId = primary?.id ?? null;
    command.stats = {
      incidents: open.length,
      assigned: ctx.cars.filter((u) => u.incidentId).length + ctx.foot.filter((u) => u.incidentId).length,
      free: ctx.cars.filter((u) => u.free).length + ctx.foot.filter((u) => u.free).length,
      cars: ctx.cars.length,
      carsOnRoad: ctx.cars.filter((u) => u.origin === "station").length,
      stationCars: station.cars,
    };
  }
}
