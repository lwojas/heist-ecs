import { System } from "../System.js";
import { wantedLevels, wantedConfig, heatGain } from "../../data/heist/Wanted.js";
import { weapons } from "../../data/heist/Weapons.js";
import { now, getPlayer, isAlive, nav, log, despawn, entityManager, svc } from "../utils/heist/world.js";
import { canSeePoint } from "../utils/heist/perception.js";
import { setGoal, stopMoving, faceToward } from "../utils/heist/pathing.js";
import { addHeat, levelForHeat, openReports } from "../utils/heist/reports.js";
import { dist, angleTo, clamp, rectContains } from "../utils/heist/geometry.js";
import { random, randRange } from "../utils/heist/rng.js";

const MODE_LABELS = {
  investigate: "RESPONDING",
  question: "QUESTIONING WITNESS",
  pursue: "PURSUING",
  lose: "SEARCHING LAST KNOWN POSITION",
  stand_down: "RETURNING TO VEHICLE",
};

export function descriptionMatches(suspectTags, playerTags) {
  return suspectTags.some((tag) => playerTags.includes(tag));
}

// Police work from information, not omniscience. An officer:
//   1. goes to the reported location, interviews witnesses and reviews CCTV,
//   2. searches interiors and the surrounding area,
//   3. must SEE the player and judge them to be the suspect (identification)
//      before a direct pursuit starts,
//   4. radios sightings back to the report, which is how other units learn
//      where to look. Nothing here reads the player's true position unless
//      the officer has line of sight.
export class PoliceSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "PoliceTaskComponent",
      "ActorComponent",
      "Position",
      "PathFollowComponent",
      "KnowledgeComponent",
      "WeaponHolderComponent",
      "AimComponent",
    ]);
    this.witnessTimer = 0;
  }

  update(dt) {
    const player = getPlayer();
    if (!player) return;
    const wanted = player.getComponent("WantedComponent");
    const t = now();
    let seenByAny = false;
    let anyIdentified = false;

    for (const officer of [...this.entities]) {
      const task = officer.getComponent("PoliceTaskComponent");
      const knowledge = officer.getComponent("KnowledgeComponent");
      if (!isAlive(officer)) continue;
      const seen = this.updateOfficer(officer, task, knowledge, player, wanted, dt, t);
      if (seen) seenByAny = true;
      if (task.identified) anyIdentified = true;
      const label = officer.getComponent("LabelComponent");
      if (label) label.text = task.label;
    }

    wanted.unseenFor = seenByAny ? 0 : wanted.unseenFor + dt;
    if (!anyIdentified) wanted.identified = false;
    this.updateHeat(wanted, dt, t);
    this.closeStaleReports(t);
  }

  updateHeat(wanted, dt, t) {
    const reports = openReports();
    const floor = reports.length ? wantedLevels[1].heat : 0;
    if (wanted.unseenFor > wantedConfig.decayDelay && wanted.heat > floor) {
      wanted.heat = Math.max(floor, wanted.heat - wantedConfig.heatDecayPerSecond * dt);
    }
    const level = levelForHeat(wanted.heat);
    if (wanted.level > 0 && level === 0) log("You lost them. Wanted level cleared.", "good");
    wanted.level = level;
  }

  closeStaleReports(t) {
    for (const entity of openReports()) {
      const r = entity.getComponent("CrimeReportComponent");
      if (r.unitsSent === 0) continue;
      const active = this.entities.some((o) => {
        const task = o.getComponent("PoliceTaskComponent");
        return task.reportId === r.id && isAlive(o) && (task.mode === "pursue" || task.mode === "lose");
      });
      // Give up after a few minutes without a new lead or sighting, however far the search got
      const wanted = getPlayer()?.getComponent("WantedComponent");
      const lastLead = Math.max(r.createdAt, r.updatedAt, wanted?.lastSeenAt ?? 0);
      if (!active && t - lastLead > wantedConfig.searchTimeoutSeconds) this.closeReport(r, t);
    }
  }

  closeReport(r, t) {
    if (r.status === "closed") return;
    r.status = "closed";
    r.closedAt = t;
    log("Police stand down: no leads on the suspect", "police");
  }

  updateOfficer(o, task, knowledge, player, wanted, dt, t) {
    const pos = o.getComponent("Position");
    const holder = o.getComponent("WeaponHolderComponent");
    const aim = o.getComponent("AimComponent");
    const reportEntity = task.reportId ? entityManager().getEntityById(task.reportId) : null;
    const report = reportEntity?.getComponent("CrimeReportComponent") ?? null;
    const pp = player.getComponent("Position");
    const pBody = player.getComponent("BodyComponent");
    const pHolder = player.getComponent("WeaponHolderComponent");
    const playerAlive = isAlive(player);
    aim.wantsFire = false;
    const wasRaised = holder.raised;
    holder.raised = false;

    const sees = playerAlive && canSeePoint(o, pp.x, pp.y);
    const raised = pHolder.raised && !!pHolder.weaponId;
    const recentlyShot = t - pBody.lastCombatAt < 4 && pHolder.raisedUntil > t - 4;

    if (sees) {
      task.lastSeenPlayerAt = t;
      knowledge.lastSeen.player = { x: pp.x, y: pp.y, t };
      wanted.lastSeenAt = t;
      wanted.unseenFor = 0;
      this.identify(o, task, report, player, wanted, dt, dist(pos.x, pos.y, pp.x, pp.y), raised, recentlyShot, t);
    } else {
      task.ident = Math.max(0, task.ident - 0.12 * dt);
    }
    if (task.identified && report) {
      // Radio update: the report's last-known position follows the sighting
      if (sees) report.lastKnown = { x: pp.x, y: pp.y, t };
      report.identified = true;
    }

    // Anyone who heard a gunshot goes to look at it
    const shot = knowledge.lastHeardShot;
    if (shot && shot.t > task.lastShotReact && t - shot.t < 2 && !task.identified && task.mode !== "stand_down") {
      task.lastShotReact = shot.t;
      task.mode = "lose";
      task.target = { x: shot.x, y: shot.y };
      task.timer = 14;
      task.gunshot = true;
    }

    // The report is closed or gone: wrap up
    if (task.mode !== "stand_down" && (!report || report.status === "closed") && !task.identified && task.mode !== "lose") {
      task.mode = "stand_down";
    }
    if (task.mode === "stand_down" && task.identified && sees) task.mode = "pursue";

    // Mode transitions driven by identification and radio
    if (task.identified && sees && task.mode !== "pursue") {
      task.mode = "pursue";
      task.pursueStart = t;
    }
    if (task.mode === "pursue" && !sees && t - task.lastSeenPlayerAt > 1.5) {
      task.mode = "lose";
      task.target = report?.lastKnown ? { x: report.lastKnown.x, y: report.lastKnown.y } : { x: pos.x, y: pos.y };
      task.timer = wantedConfig.lostSearchSeconds;
      task.gunshot = false;
    }
    if (report?.identified && !task.identified && ["investigate", "search", "question"].includes(task.mode) && report.lastKnown && report.lastKnown.t > (task.lastBolo ?? -1)) {
      task.lastBolo = report.lastKnown.t;
      task.mode = "lose";
      task.target = { x: report.lastKnown.x, y: report.lastKnown.y };
      task.timer = wantedConfig.lostSearchSeconds;
      task.gunshot = false;
    }

    switch (task.mode) {
      case "investigate":
        this.investigate(o, task, report, pos);
        break;
      case "search":
        this.search(o, task, report, pos, dt, t);
        break;
      case "question":
        this.question(o, task, report, pos, dt, t);
        break;
      case "pursue":
        this.pursue(o, task, report, player, pos, holder, aim, wanted, sees, raised, recentlyShot, t);
        break;
      case "lose":
        this.lose(o, task, report, pos, dt, t);
        break;
      case "stand_down":
        this.standDown(o, task, pos);
        break;
    }
    if (task.mode === "pursue" && holder.raised === false && wasRaised) holder.raised = false;
    if (task.mode !== "pursue" && task.mode !== "lose") task.label = MODE_LABELS[task.mode] ?? task.label;
    return sees;
  }

  identify(o, task, report, player, wanted, dt, d, raised, recentlyShot, t) {
    const appearance = player.getComponent("AppearanceComponent");
    let suspicion = 0;
    const matches = report && descriptionMatches(report.suspectTags, appearance.tags);
    const vehicleMatch = report?.vehicleId && report.vehicleId === appearance.vehicleId;
    if (raised || recentlyShot) suspicion = 3;
    else if (vehicleMatch) suspicion = 1.5;
    else if (matches) suspicion = 1;
    else if (report && report.status === "open") {
      const near = report.lastKnown ?? report.location;
      if (near && dist(near.x, near.y, player.getComponent("Position").x, player.getComponent("Position").y) < report.searchRadius) suspicion = 0.35;
    }
    if (report?.identified) suspicion *= 2;
    const closeness = clamp(1 - d / wantedConfig.identifyRange, 0, 1);
    task.ident += (suspicion * closeness * dt) / wantedConfig.identifySeconds;
    if (!task.identified && task.ident >= 1) {
      task.identified = true;
      task.mode = "pursue";
      task.pursueStart = t;
      if (!wanted.identified) {
        wanted.identified = true;
        addHeat(heatGain.identified);
        log(`${o.getComponent("ActorComponent").name} identified you!`, "alert");
      }
      if (report) report.identified = true;
    }
  }

  investigate(o, task, report, pos) {
    if (!report) return;
    const loc = report.location;
    task.label = "RESPONDING";
    setGoal(o, loc.x, loc.y);
    const pf = o.getComponent("PathFollowComponent");
    if (dist(pos.x, pos.y, loc.x, loc.y) < 90 || pf.arrived) {
      task.mode = "search";
      task.target = null;
      if (!report.searchPoints.length) this.buildSearchPoints(report);
    }
  }

  search(o, task, report, pos, dt, t) {
    if (!report) return;
    if (!report.searchPoints.length) this.buildSearchPoints(report);
    const pf = o.getComponent("PathFollowComponent");

    this.witnessTimer -= dt;
    if (!task.target) {
      // Opportunities with higher value than walking a search point
      const est = report.establishmentId ? entityManager().getEntityById(report.establishmentId) : null;
      if (est && !report.cctvReviewed) {
        const b = est.getComponent("EstablishmentComponent").bounds;
        if (rectContains({ x: b.x - 120, y: b.y - 120, w: b.w + 240, h: b.h + 240 }, pos.x, pos.y) && est.getComponent("EstablishmentComponent").cctvIds.length) {
          task.mode = "question";
          task.action = "cctv";
          task.timer = 4;
          return;
        }
      }
      const witness = this.findWitness(o, report, pos);
      if (witness) {
        task.mode = "question";
        task.action = "witness";
        task.witnessId = witness.id;
        task.timer = 3;
        return;
      }
    }

    if (!task.target) {
      if (report.nextPoint >= report.searchPoints.length) {
        if (report.round < 2 && report.status === "open") {
          report.round++;
          report.searchRadius *= 1.5;
          this.buildSearchPoints(report);
        } else {
          this.closeReport(report, t);
          task.mode = "stand_down";
          return;
        }
      }
      const point = report.searchPoints[report.nextPoint++];
      if (!point) return;
      task.target = { x: point.x, y: point.y, inside: point.inside, wait: 0 };
    }
    const target = task.target;
    task.label = target.inside ? "SEARCHING INTERIOR" : "SEARCHING AREA";
    if (dist(pos.x, pos.y, target.x, target.y) > 28 && !target.stuck) {
      setGoal(o, target.x, target.y);
      // Arrived (or gave up: unreachable) while still far away
      if (pf.arrived && target.asked) target.stuck = true;
      target.asked = true;
    } else {
      stopMoving(o);
      target.wait += dt;
      // Look around while searching
      o.getComponent("MoveComponent").facing += dt * 1.6;
      if (target.wait > 2.2) task.target = null;
    }
  }

  findWitness(o, report, pos) {
    if (this.witnessTimer > 0) return null;
    this.witnessTimer = 0.5;
    let best = null;
    let bestD = 220;
    for (const e of entityManager().world) {
      const actor = e.getComponent("ActorComponent");
      if (!actor || actor.faction !== "civilian" || !isAlive(e) || report.questioned.includes(e.id)) continue;
      const knowledge = e.getComponent("KnowledgeComponent");
      if (!knowledge || !knowledge.facts.length) continue;
      const mind = e.getComponent("MindComponent");
      if (mind && (mind.state === "flee" || mind.state === "fight")) continue;
      const ep = e.getComponent("Position");
      const d = dist(pos.x, pos.y, ep.x, ep.y);
      if (d < bestD && nav().lineClear(pos.x, pos.y, ep.x, ep.y)) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  question(o, task, report, pos, dt, t) {
    if (!report) return;
    const pf = o.getComponent("PathFollowComponent");
    if (task.action === "witness") {
      const witness = entityManager().getEntityById(task.witnessId);
      if (!witness || !isAlive(witness)) {
        task.mode = "search";
        return;
      }
      const wp = witness.getComponent("Position");
      task.label = "QUESTIONING WITNESS";
      if (dist(pos.x, pos.y, wp.x, wp.y) > 48) {
        setGoal(o, wp.x, wp.y);
        return;
      }
      stopMoving(o);
      faceToward(o, wp.x, wp.y);
      task.timer -= dt;
      if (task.timer <= 0) {
        this.takeStatement(witness, report, t);
        report.questioned.push(witness.id);
        task.mode = "search";
        task.target = null;
      }
    } else if (task.action === "cctv") {
      task.label = "REVIEWING CCTV";
      stopMoving(o);
      task.timer -= dt;
      if (task.timer <= 0) {
        this.reviewCCTV(report, t);
        report.cctvReviewed = true;
        task.mode = "search";
        task.target = null;
      }
    } else {
      task.mode = "search";
    }
    void pf;
  }

  // Witnesses hand over only what they actually saw or heard
  takeStatement(witness, report, t) {
    const knowledge = witness.getComponent("KnowledgeComponent");
    for (const f of knowledge.facts) {
      for (const tag of f.tags) if (!report.suspectTags.includes(tag)) report.suspectTags.push(tag);
      report.weaponId = report.weaponId ?? f.weaponId;
      report.vehicleId = report.vehicleId ?? f.vehicleId;
      if (f.how === "saw" && f.perpId && (!report.lastKnown || f.t > report.lastKnown.t)) {
        report.lastKnown = { x: f.x, y: f.y, t: f.t };
      }
      f.reported = true;
    }
    const seen = knowledge.lastSeen.player;
    if (seen && (!report.lastKnown || seen.t > report.lastKnown.t)) report.lastKnown = { ...seen };
    report.updatedAt = t;
    const actor = witness.getComponent("ActorComponent");
    log(
      `${actor.name} statement: ${report.suspectTags.length ? report.suspectTags.join(", ") : "no description"}`,
      "police",
    );
  }

  reviewCCTV(report, t) {
    const est = entityManager().getEntityById(report.establishmentId);
    if (!est) return;
    let used = false;
    for (const id of est.getComponent("EstablishmentComponent").cctvIds) {
      const cam = entityManager().getEntityById(id)?.getComponent("CCTVComponent");
      if (!cam || cam.destroyed || !cam.recorded.length) continue;
      used = true;
      for (const rec of cam.recorded) {
        for (const tag of rec.tags) if (!report.suspectTags.includes(tag)) report.suspectTags.push(tag);
        report.weaponId = report.weaponId ?? rec.weaponId;
        report.vehicleId = report.vehicleId ?? rec.vehicleId;
      }
      const last = cam.recorded[cam.recorded.length - 1];
      if (!report.lastKnown || last.t > report.lastKnown.t) report.lastKnown = { x: last.x, y: last.y, t: last.t };
    }
    report.updatedAt = t;
    log(used ? "CCTV footage recovered: suspect description updated" : "CCTV: no usable footage", "police");
  }

  buildSearchPoints(report) {
    const points = [];
    const est = report.establishmentId ? entityManager().getEntityById(report.establishmentId) : null;
    if (est && report.round === 0) {
      const e = est.getComponent("EstablishmentComponent");
      const b = e.bounds;
      for (const exit of e.exits) {
        const p = nav().nearestFree(exit.x + exit.nx * 36, exit.y + exit.ny * 36);
        if (p) points.push({ ...p, inside: true });
      }
      for (let gy = b.y + 80; gy < b.y + b.h - 40; gy += 110) {
        for (let gx = b.x + 80; gx < b.x + b.w - 40; gx += 120) {
          const p = nav().nearestFree(gx, gy);
          if (p && rectContains(b, p.x, p.y)) points.push({ ...p, inside: true });
        }
      }
    }
    const centre = report.lastKnown ?? report.location;
    const r = report.searchRadius;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + random();
      const p = nav().nearestFree(centre.x + Math.cos(a) * r * (i % 2 ? 0.55 : 1), centre.y + Math.sin(a) * r * (i % 2 ? 0.55 : 1));
      if (p) points.push({ ...p, inside: false });
    }
    report.searchPoints = points;
    report.nextPoint = 0;
  }

  pursue(o, task, report, player, pos, holder, aim, wanted, sees, raised, recentlyShot, t) {
    const pp = player.getComponent("Position");
    const cfg = wantedLevels[Math.min(Math.max(1, wanted.level), wantedLevels.length - 1)];
    const shootAllowed = cfg.shoot || raised || recentlyShot;
    const d = dist(pos.x, pos.y, pp.x, pp.y);
    if (!holder.weaponId) shootAllowed && void 0;
    faceToward(o, pp.x, pp.y);
    if (shootAllowed && holder.weaponId) {
      task.label = "ENGAGING";
      holder.raised = true;
      aim.angle = angleTo(pos.x, pos.y, pp.x, pp.y);
      // Fire in bursts from a standoff distance instead of closing in
      const standoff = weapons[holder.weaponId].range * 0.45;
      const burst = (t + task.pursueStart * 7) % 3 < 1.0;
      if (sees && burst && t - task.pursueStart > 1.0 && d < weapons[holder.weaponId].range * 0.9) aim.wantsFire = true;
      const away = Math.atan2(pos.y - pp.y, pos.x - pp.x);
      const hold = { x: pp.x + Math.cos(away) * standoff, y: pp.y + Math.sin(away) * standoff };
      if (!sees || d > standoff + 50) {
        // Cautious advance: short bounds with pauses, only sprinting when far away
        const run = d > 450;
        task.stepPhase ??= t;
        const moving = run || !sees || (t - task.stepPhase) % 2.2 < 0.9;
        if (moving) setGoal(o, sees ? hold.x : pp.x, sees ? hold.y : pp.y, run);
        else stopMoving(o);
      } else if (d < standoff * 0.6) {
        const spot = nav().nearestFree(hold.x, hold.y);
        if (spot) setGoal(o, spot.x, spot.y);
      } else stopMoving(o);
    } else {
      task.label = d < 70 ? "ARREST" : "PURSUING";
      setGoal(o, pp.x, pp.y, d > 300);
    }
  }

  lose(o, task, report, pos, dt, t) {
    const pf = o.getComponent("PathFollowComponent");
    task.timer -= dt;
    task.label = task.gunshot ? "INVESTIGATING GUNSHOT" : "SEARCHING LAST KNOWN POSITION";
    const target = task.target;
    if (target) {
      if (pf.arrived || dist(pos.x, pos.y, target.x, target.y) < 40) {
        // Sweep the area around the last known position
        if (!task.sweepAt || t > task.sweepAt) {
          const a = random() * Math.PI * 2;
          const r = randRange(40, 150);
          const p = nav().nearestFree(target.x + Math.cos(a) * r, target.y + Math.sin(a) * r);
          if (p) setGoal(o, p.x, p.y);
          task.sweepAt = t + 2.5;
        }
      } else {
        setGoal(o, target.x, target.y, true);
      }
    }
    // Radio updates move the target for everyone searching
    if (report?.lastKnown && !task.gunshot && report.lastKnown.t > (task.targetTime ?? -1)) {
      task.targetTime = report.lastKnown.t;
      task.target = { x: report.lastKnown.x, y: report.lastKnown.y };
    }
    if (task.timer <= 0) {
      task.identified = false;
      task.ident = 0.2;
      task.mode = "search";
      task.target = null;
      task.gunshot = false;
    }
  }

  standDown(o, task, pos) {
    task.label = "RETURNING TO VEHICLE";
    const car = task.carId ? entityManager().getEntityById(task.carId) : null;
    if (!car) {
      despawn(o);
      return;
    }
    const cp = car.getComponent("Position");
    setGoal(o, cp.x, cp.y);
    if (dist(pos.x, pos.y, cp.x, cp.y) < 52) {
      despawn(o);
      const remaining = this.entities.filter((e) => e !== o && e.getComponent("PoliceTaskComponent").carId === car.id);
      if (!remaining.length) this.sendCarHome(car);
    }
  }

  sendCarHome(car) {
    const v = car.getComponent("VehicleComponent");
    const pos = car.getComponent("Position");
    const g = svc("City").police.garage;
    v.path = nav().findPath(pos.x, pos.y, g.x, g.y, { roadOnly: true, radius: 14 });
    v.pathIndex = 0;
    v.leaving = true;
    v.arrived = false;
  }
}
