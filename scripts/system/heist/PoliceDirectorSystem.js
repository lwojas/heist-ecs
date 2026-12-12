import { System } from "../System.js";
import { policeConfig } from "../../data/heist/Police.js";
import { wantedLevels } from "../../data/heist/Wanted.js";
import { crimeLabels } from "../../data/heist/Crimes.js";
import { now, getPlayer, isAlive, nav, log, trace, entityManager, svc } from "../utils/heist/world.js";
import { openReports, pressurePoint } from "../utils/heist/reports.js";
import {
  knowledgeState,
  escalationLevel,
  baseDemand,
  lastLeadAt,
  trackConfidence,
  trackSuspect,
  predictPosition,
  closeIncident,
} from "../utils/heist/incidents.js";
import { policeSettings, findStation, findCommand, routeCar, standDownCar, spawnPoliceCar, nextUnitNumber, roadWaypoints } from "../utils/heist/fleet.js";
import { dist, angleTo, angleDiff, clamp } from "../utils/heist/geometry.js";

const cfg = policeConfig;
const THINK_INTERVAL = 0.4;
const HUNTING = ["hunt", "pursue"];

const STATE_LABELS = {
  PEACEFUL: "PEACEFUL",
  INVESTIGATING: "INVESTIGATING",
  ACTIVE_INCIDENT: "ACTIVE INCIDENT",
  ACTIVE_PURSUIT: "ACTIVE PURSUIT",
  HIGH_ALERT: "HIGH ALERT",
};

// Police command. It owns *who is assigned to what*: it staffs incidents from the
// units nearest to them, asks the station for more when patrols run short,
// keeps some police free for the rest of the city, retargets cars chasing a
// moving suspect, and releases units as an incident goes cold. It does not drive,
// shoot or search: units do that, from what they themselves know. The one piece of
// intel it handles directly is what a car's crew sees through the windscreen.
//
// Three clearly separated things:
//   incident   - the CrimeReportComponent: what is known, how bad, how old
//   assignment - PoliceTaskComponent.reportId / VehicleComponent.reportId: who is on it
//   unit state - PoliceTaskComponent.mode: what that officer is doing about it
// Team posture (hunt / pursue) stays with PoliceSystem.setPosture.
export class PoliceDirectorSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["CrimeReportComponent"]);
    this.nextThink = 0;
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

    const incidents = openReports().map((e) => e.getComponent("CrimeReportComponent"));
    for (const r of incidents) this.updateLifecycle(r, t);
    const open = incidents.filter((r) => r.status === "open");
    const ctx = this.gather(open, t);

    for (const r of open.sort((a, b) => this.priority(b, t) - this.priority(a, t))) {
      this.staff(r, ctx, station, t);
      this.staffChase(r, ctx, station, t);
      this.release(r, ctx, t);
    }
    this.serviceCars(ctx);
    this.holdCoverage(ctx, station, t);
    this.recallSurplus(ctx, station, t);
    this.runChase(ctx, t);
    this.updateOperationalState(command, station, open, ctx, t);
  }

  // ---- incidents ---------------------------------------------------------

  // fresh -> investigating -> stale -> resolved, measured from the last lead.
  // A hunt in progress never goes stale: contact keeps feeding the lead time.
  effectiveAge(r, t) {
    const age = t - lastLeadAt(r);
    return r.searchedOut ? Math.max(age, cfg.incident.staleAfter + (t - r.searchedAt)) : age;
  }

  updateLifecycle(r, t) {
    if (r.status !== "open") return;
    const age = this.effectiveAge(r, t);
    const active = HUNTING.includes(r.posture);
    if (age >= cfg.incident.resolveAfter && !active) {
      closeIncident(r, t);
      return;
    }
    r.phase = age < cfg.incident.freshSeconds ? "fresh" : age < cfg.incident.staleAfter ? "investigating" : "stale";
  }

  // Officers the incident wants now: its seriousness, shrinking as it goes cold
  demandNow(r, t) {
    const base = baseDemand(r);
    if (HUNTING.includes(r.posture)) return base;
    const span = cfg.incident.resolveAfter - cfg.incident.staleAfter;
    const cooled = clamp((this.effectiveAge(r, t) - cfg.incident.staleAfter) / span, 0, 1);
    if (cooled === 0) return base;
    return Math.round(base * (1 - (1 - cfg.incident.minDemandScale) * cooled));
  }

  priority(r, t) {
    return escalationLevel(r) * 10 + (r.identified ? 6 : 0) + (HUNTING.includes(r.posture) ? 4 : 0) + r.severity;
  }

  // The point the response is aimed at: where the suspect probably is, else the freshest evidence
  focus(r, t) {
    if (r.identified && trackConfidence(r, t) >= cfg.track.minConfidence) return predictPosition(r, t) ?? pressurePoint(r);
    return pressurePoint(r);
  }

  // ---- units -------------------------------------------------------------

  // Everything on the street, as {kind, entity, pos, officers, incidentId, free, origin}
  gather(open, t) {
    const byId = new Map(open.map((r) => [r.id, r]));
    const units = [];
    for (const e of entityManager().world) {
      const task = e.getComponent("PoliceTaskComponent");
      if (task) {
        if (!isAlive(e) || task.mode === "dead") continue;
        const incidentId = task.reportId && byId.has(task.reportId) ? task.reportId : null;
        const free = !incidentId && (task.mode === "patrol" || task.mode === "stand_down");
        if (!incidentId && !free) continue;
        units.push({ kind: "foot", entity: e, pos: e.getComponent("Position"), officers: 1, incidentId, free, origin: task.origin });
        continue;
      }
      const v = e.getComponent("VehicleComponent");
      if (v?.kind !== "police" || v.disabled || v.arrived || !v.cargo.length) continue;
      // Crew of a car whose incident has closed are not left driving at nothing
      if (v.reportId && !byId.has(v.reportId)) standDownCar(e);
      const incidentId = v.reportId && byId.has(v.reportId) ? v.reportId : null;
      const free = !incidentId && (v.patrol || v.leaving);
      if (!incidentId && !free) continue;
      units.push({ kind: "car", entity: e, pos: e.getComponent("Position"), officers: v.cargo.length, incidentId, free, origin: v.origin });
    }
    const carsOnRoad = entityManager().world.filter((e) => {
      const v = e.getComponent("VehicleComponent");
      return v?.kind === "police" && v.origin === "station" && !v.disabled && !v.arrived;
    }).length;
    return {
      byId,
      units,
      carsOnRoad,
      patrolCars: units.filter((u) => u.kind === "car" && u.free && u.entity.getComponent("VehicleComponent").patrol).length,
      freeOfficers: units.filter((u) => u.free).reduce((n, u) => n + u.officers, 0),
    };
  }

  eta(u, at) {
    const d = dist(u.pos.x, u.pos.y, at.x, at.y);
    return u.kind === "car" ? (d * cfg.response.pathFactor) / cfg.response.carSpeed + 2 : (d * 1.15) / cfg.response.footSpeed;
  }

  // Put units on an incident until it has what it wants: nearest first, from the
  // patrols already out there, keeping some free for the rest of the city. The
  // station only supplies what the street cannot.
  staff(r, ctx, station, t) {
    const demand = this.demandNow(r, t);
    r.demand = demand;
    let have = ctx.units.filter((u) => u.incidentId === r.id).reduce((n, u) => n + u.officers, 0);
    if (have >= demand || t < r.createdAt + cfg.response.callHandlingSeconds) return;

    const at = this.focus(r, t);
    const floor = escalationLevel(r) >= 2 ? cfg.coverage.emergencyMinFree : cfg.coverage.minFreeOfficers;
    const pull = this.pursuitCandidates(r, ctx, at, t);
    const free = ctx.units.filter((u) => u.free && this.eta(u, at) <= cfg.response.maxEtaSeconds);
    for (const u of [...pull, ...free].sort((a, b) => this.eta(a, at) - this.eta(b, at))) {
      if (have >= demand) break;
      if (u.free && ctx.freeOfficers - u.officers < floor) continue;
      this.assign(u, r, t);
      if (u.free) ctx.freeOfficers -= u.officers;
      u.free = false;
      u.incidentId = r.id;
      have += u.officers;
    }
    if (have < demand) this.requestFromStation(r, station, ctx, t);
  }

  // A suspect last seen driving can only be followed by cars. Officers already on foot at the
  // scene do not count: command wants mobile units on the chase whatever the headcount.
  staffChase(r, ctx, station, t) {
    if (!r.identified || !r.track?.inVehicle || trackConfidence(r, t) < cfg.track.locatedConfidence) return;
    const at = predictPosition(r, t);
    let need = cfg.track.pursuitCars - ctx.units.filter((u) => u.kind === "car" && u.incidentId === r.id).length;
    if (need <= 0) return;
    const mine = this.priority(r, t);
    const candidates = ctx.units
      .filter((u) => {
        if (u.kind !== "car" || u.incidentId === r.id || dist(u.pos.x, u.pos.y, at.x, at.y) > cfg.response.pursuitJoinRange) return false;
        const other = ctx.byId.get(u.incidentId);
        return u.free || (other && !HUNTING.includes(other.posture) && mine - this.priority(other, t) >= cfg.response.stealMargin);
      })
      .sort((a, b) => this.eta(a, at) - this.eta(b, at));
    for (const u of candidates) {
      if (need <= 0) break;
      if (u.free && ctx.freeOfficers - u.officers < cfg.coverage.emergencyMinFree) continue;
      this.assign(u, r, t);
      if (u.free) ctx.freeOfficers -= u.officers;
      u.free = false;
      u.incidentId = r.id;
      need--;
    }
    if (need > 0) this.requestFromStation(r, station, ctx, t);
  }

  // An active pursuit overrides local independence: units on lesser incidents
  // within range are pulled onto it. Everyone else carries on.
  pursuitCandidates(r, ctx, at, t) {
    if (!r.identified || !HUNTING.includes(r.posture)) return [];
    const mine = this.priority(r, t);
    return ctx.units.filter((u) => {
      if (u.free || u.incidentId === r.id) return false;
      const other = ctx.byId.get(u.incidentId);
      if (!other || HUNTING.includes(other.posture) || mine - this.priority(other, t) < cfg.response.stealMargin) return false;
      return dist(u.pos.x, u.pos.y, at.x, at.y) <= cfg.response.pursuitJoinRange;
    });
  }

  assign(u, r, t) {
    r.unitsSent++;
    if (u.kind === "foot") {
      const task = u.entity.getComponent("PoliceTaskComponent");
      task.reportId = r.id;
      task.mode = "investigate";
      task.target = null;
      task.action = null;
      task.role = null;
    } else {
      const v = u.entity.getComponent("VehicleComponent");
      v.reportId = r.id;
      v.patrol = false;
      v.leaving = false;
      const at = this.focus(r, t);
      routeCar(u.entity, at.x, at.y);
      v.retargetAt = t + cfg.track.retargetSeconds;
    }
    trace(`${r.id}: ${u.kind} ${u.entity.id} assigned (${u.officers} officer${u.officers > 1 ? "s" : ""})`);
  }

  requestFromStation(r, station, ctx, t) {
    const gate = cfg.station;
    if (station.cars <= 0 || t < station.nextDispatchAt || ctx.carsOnRoad >= Math.max(gate.maxCarsOnRoad, policeSettings().stationCars)) return;
    if (r.lastDispatchAt && t - r.lastDispatchAt < gate.incidentCooldown) return;
    const at = this.focus(r, t);
    const wanted = getPlayer()?.getComponent("WantedComponent");
    const level = wantedLevels[Math.min(Math.max(1, wanted?.level ?? 1), wantedLevels.length - 1)];
    const car = this.sendStationCar(station, t, { officers: level.officers, weapon: level.weapon, speed: level.speed, reportId: r.id });
    routeCar(car, at.x, at.y);
    car.getComponent("VehicleComponent").retargetAt = t + cfg.track.retargetSeconds;
    r.unitsSent++;
    r.lastDispatchAt = t;
    ctx.carsOnRoad++;
    ctx.units.push({ kind: "car", entity: car, pos: car.getComponent("Position"), officers: level.officers, incidentId: r.id, free: false, origin: "station" });
    log(`DISPATCH: unit ${car.getComponent("VehicleComponent").unit} responding - ${crimeLabels[r.crimeType] ?? r.crimeType}`, "police");
  }

  sendStationCar(station, t, { officers, weapon, speed = 1, reportId = null, patrol = false }) {
    const city = svc("City");
    const g = city.police.garage;
    station.cars--;
    station.nextDispatchAt = t + cfg.station.dispatchInterval;
    return spawnPoliceCar({ x: g.x, y: g.y, angle: city.police.heading, officers, weapon, speed, origin: "station", reportId, patrol, unit: nextUnitNumber() });
  }

  // Release units one at a time while an incident holds more than it needs.
  // Station cars go first so baseline patrols stay where the city expects them.
  release(r, ctx, t) {
    // A fresh incident keeps its concentration; units are only let go once it has had time to go cold
    if (HUNTING.includes(r.posture) || r.phase === "fresh" || t < r.nextReleaseAt) return;
    const mine = ctx.units.filter((u) => u.incidentId === r.id);
    const have = mine.reduce((n, u) => n + u.officers, 0);
    const demand = r.demand;
    if (have <= demand) return;
    const pool = mine.filter((u) => have - u.officers >= demand);
    const at = pressurePoint(r);
    const pick = (pool.length ? pool : r.phase === "stale" ? mine : []).sort(
      (a, b) => (b.origin === "station") - (a.origin === "station") || dist(b.pos.x, b.pos.y, at.x, at.y) - dist(a.pos.x, a.pos.y, at.x, at.y),
    )[0];
    if (!pick) return;
    r.nextReleaseAt = t + cfg.incident.releaseInterval;
    this.free(pick);
    ctx.freeOfficers += pick.officers;
    pick.free = true;
    pick.incidentId = null;
    trace(`${r.id}: released ${pick.kind} ${pick.entity.id}`);
  }

  free(u) {
    if (u.kind === "foot") {
      const task = u.entity.getComponent("PoliceTaskComponent");
      task.reportId = null;
      task.mode = "stand_down";
      task.target = null;
      task.action = null;
      task.role = null;
    } else standDownCar(u.entity);
  }

  // A cruiser that has taken a beating goes back to the station and a fresh one takes its place
  serviceCars(ctx) {
    for (const u of ctx.units) {
      if (u.kind !== "car" || !u.free) continue;
      const v = u.entity.getComponent("VehicleComponent");
      if (!v.patrol || v.health >= v.maxHealth * cfg.station.serviceBelow) continue;
      v.origin = "station";
      standDownCar(u.entity);
      ctx.patrolCars--;
      ctx.freeOfficers -= u.officers;
    }
  }

  // Keep enough police free for the rest of the city, and the patrol cars on the
  // streets: if an incident has soaked them up, the station covers what they left.
  holdCoverage(ctx, station, t) {
    const short = ctx.freeOfficers < cfg.coverage.minFreeOfficers || ctx.patrolCars < policeSettings().patrolCars;
    if (!short || station.cars <= 0) return;
    if (t < station.nextDispatchAt || ctx.carsOnRoad >= Math.max(cfg.station.maxCarsOnRoad, policeSettings().stationCars)) return;
    const c = policeSettings();
    const car = this.sendStationCar(station, t, { officers: c.officersPerCar, weapon: c.weapon, patrol: true });
    const stops = roadWaypoints();
    const stop = stops[Math.floor(stops.length / 2)];
    routeCar(car, stop.x, stop.y);
    ctx.carsOnRoad++;
    ctx.patrolCars++;
    ctx.freeOfficers += c.officersPerCar;
    trace(`coverage car sent: ${ctx.freeOfficers} free`);
  }

  recallSurplus(ctx, station, t) {
    if (t < station.nextRecallAt) return;
    const spare = ctx.units.find(
      (u) =>
        u.free &&
        u.kind === "car" &&
        u.origin === "station" &&
        u.entity.getComponent("VehicleComponent").patrol &&
        ctx.patrolCars > policeSettings().patrolCars &&
        ctx.freeOfficers - u.officers >= cfg.coverage.minFreeOfficers,
    );
    if (!spare) return;
    station.nextRecallAt = t + cfg.coverage.recallInterval;
    standDownCar(spare.entity);
    ctx.patrolCars--;
    ctx.freeOfficers -= spare.officers;
  }

  // ---- cars chasing a moving suspect ----------------------------------------

  runChase(ctx, t) {
    for (const u of ctx.units) {
      if (u.kind !== "car" || !u.incidentId) continue;
      const r = ctx.byId.get(u.incidentId);
      const car = u.entity;
      const v = car.getComponent("VehicleComponent");
      this.observe(car, v, r, t);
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

  // What a car's crew sees ahead of them. They only update intel on a suspect an
  // officer has already identified; they cannot decide who the suspect is.
  observe(car, v, r, t) {
    if (!r.identified) return;
    const player = getPlayer();
    if (!player || !isAlive(player)) return;
    const pos = car.getComponent("Position");
    const pp = player.getComponent("Position");
    if (dist(pos.x, pos.y, pp.x, pp.y) > cfg.track.carSightRange) return;
    if (Math.abs(angleDiff(v.angle, angleTo(pos.x, pos.y, pp.x, pp.y))) > cfg.track.carFov / 2) return;
    if (!nav().lineClear(pos.x, pos.y, pp.x, pp.y)) return;
    trackSuspect(r, { x: pp.x, y: pp.y, vehicleId: player.getComponent("AppearanceComponent")?.vehicleId ?? null }, t);
    const wanted = player.getComponent("WantedComponent");
    wanted.lastSeenAt = t;
    wanted.unseenFor = 0;
  }

  // ---- command state -------------------------------------------------------

  // Derived each tick from the incidents, so it cannot drift out of step with them
  updateOperationalState(command, station, open, ctx, t) {
    let state = "PEACEFUL";
    let primary = null;
    let best = -Infinity;
    for (const r of open) {
      const p = this.priority(r, t);
      if (p > best) {
        best = p;
        primary = r;
      }
    }
    if (open.length) {
      const level = Math.max(...open.map(escalationLevel));
      if (level >= 2) state = "HIGH_ALERT";
      else if (open.some((r) => knowledgeState(r, t) === "located")) state = "ACTIVE_PURSUIT";
      else if (level >= 1 || open.some((r) => r.identified)) state = "ACTIVE_INCIDENT";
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
      assigned: ctx.units.filter((u) => u.incidentId).reduce((n, u) => n + u.officers, 0),
      free: ctx.freeOfficers,
      carsOnRoad: ctx.carsOnRoad,
      stationCars: station.cars,
    };
  }
}
