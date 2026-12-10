import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { wantedLevels, wantedConfig, heatGain, pressureConfig } from "../../data/heist/Wanted.js";
import { weapons } from "../../data/heist/Weapons.js";
import { now, getPlayer, isAlive, nav, log, despawn, entityManager, svc, trace } from "../utils/heist/world.js";
import { canSeePoint, isDodgy } from "../utils/heist/perception.js";
import { setGoal, stopMoving, faceToward } from "../utils/heist/pathing.js";
import { addHeat, levelForHeat, openReports, addLead, pressurePoint } from "../utils/heist/reports.js";
import { dist, angleTo, clamp, rectContains } from "../utils/heist/geometry.js";
import { random, randRange } from "../utils/heist/rng.js";

const WITNESS_CALL_RANGE = 220; // officers can call a witness to a halt from this far
const WITNESS_CHASE_SECONDS = 12; // give up on a witness who can't be reached

const CONTACT_MEMORY = 1.5; // seconds after the last sighting that the team still counts as in contact

const MODE_LABELS = {
  investigate: "RESPONDING",
  question: "QUESTIONING WITNESS",
  stand_down: "RETURNING TO VEHICLE",
};

export function descriptionMatches(suspectTags, playerTags) {
  return suspectTags.some((tag) => playerTags.includes(tag));
}

// One authority for state: the *team posture* on the crime report
// (scene | hunt | pursue | stand_down). Only setPosture() changes it, driven by
// radio-level facts: an officer identified the suspect, an officer was shot or
// killed, shots were heard, contact was lost. Each officer's mode then follows
// the posture (conform), and only scene-phase officers choose their own
// sub-mode (investigate, search, question) so nothing fights over state.
//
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
    // Officers radio in when a colleague is shot or killed: that is a lead and a hostile contact
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.KILLED, (ev) => this.onOfficerAttacked(ev.targetId, ev.shooterId, "officer_down"));
    events.on(HeistEvents.HIT, (ev) => this.onOfficerAttacked(ev.targetId, ev.shooterId, "officer_hit"));
  }

  onOfficerAttacked(victimId, shooterId, kind) {
    const victim = entityManager().getEntityById(victimId);
    if (victim?.getComponent("ActorComponent")?.faction !== "police") return;
    const shooter = shooterId ? entityManager().getEntityById(shooterId) : null;
    if (shooter?.getComponent("ActorComponent")?.faction !== "player") return;
    const report = entityManager().getEntityById(victim.getComponent("PoliceTaskComponent")?.reportId)?.getComponent("CrimeReportComponent");
    if (!report) return;
    const p = victim.getComponent("Position");
    const t = now();
    addLead(report, p.x, p.y, t, kind);
    report.hostileAt = t;
    report.updatedAt = t;
  }

  update(dt) {
    const player = getPlayer();
    if (!player) return;
    const wanted = player.getComponent("WantedComponent");
    const t = now();
    let seenByAny = false;
    let anyIdentified = false;

    this.updatePostures(t);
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

  // Team posture: the only place that decides how a whole incident is being handled
  updatePostures(t) {
    const groups = new Map();
    for (const o of this.entities) {
      if (!isAlive(o)) continue;
      const id = o.getComponent("PoliceTaskComponent").reportId;
      if (id) (groups.get(id) ?? groups.set(id, []).get(id)).push(o);
    }
    for (const [id, officers] of groups) {
      const report = entityManager().getEntityById(id)?.getComponent("CrimeReportComponent");
      if (report) this.updatePosture(report, officers, t);
    }
  }

  updatePosture(report, officers, t) {
    // Gunfire any officer heard that wasn't a colleague's: shots fired, with a place to look
    for (const o of officers) {
      const task = o.getComponent("PoliceTaskComponent");
      const shot = o.getComponent("KnowledgeComponent").lastHeardShot;
      if (!shot || shot.byPolice || shot.t <= task.lastShotReact || t - shot.t > 2) continue;
      task.lastShotReact = shot.t;
      const at = shot.estimate ?? shot;
      addLead(report, at.x, at.y, t, "gunshot");
      report.hostileAt = t;
    }
    const contact = t - report.lastContactAt < CONTACT_MEMORY;
    const knownSuspect = report.identified && contact;
    switch (report.posture) {
      case "scene":
      case "stand_down":
        if (knownSuspect) this.setPosture(report, "pursue", t);
        else if (report.hostileAt > report.postureSince) this.setPosture(report, "hunt", t);
        break;
      case "hunt":
        if (knownSuspect) this.setPosture(report, "pursue", t);
        else if (t - Math.max(report.postureSince, report.hostileAt, report.lastContactAt) > wantedConfig.lostSearchSeconds) {
          report.identified = false;
          this.setPosture(report, "scene", t);
        }
        break;
      case "pursue":
        if (!contact) this.setPosture(report, "hunt", t);
        break;
    }
  }

  setPosture(report, posture, t) {
    if (report.posture === posture) return;
    trace(`${report.id}: posture ${report.posture} -> ${posture}`);
    report.posture = posture;
    report.postureSince = t;
    for (const o of this.entities) {
      const task = o.getComponent("PoliceTaskComponent");
      if (task.reportId === report.id && isAlive(o)) this.conform(task, report, t);
    }
  }

  // Bring an officer's mode in line with the team posture. Scene-phase officers
  // keep their own sub-mode (investigate/search/question); every other posture is uniform.
  conform(task, report, t) {
    switch (report.posture) {
      case "scene":
        if (task.mode === "hunt" || task.mode === "pursue" || task.mode === "stand_down") {
          task.mode = "search";
          task.target = null;
          task.identified = false;
          task.ident = Math.min(task.ident, 0.2);
        }
        break;
      case "hunt":
      case "pursue":
      case "stand_down":
        if (task.mode !== report.posture) {
          task.mode = report.posture;
          task.target = null;
          task.action = null;
          if (report.posture === "pursue") {
            task.identified = true; // the radio call identifies the suspect for the whole team
            task.pursueStart = t;
          }
        }
        break;
    }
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
      const active = r.posture === "pursue" || r.posture === "hunt";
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
    this.setPosture(r, "stand_down", t);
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
    if (report) {
      if (sees) report.lastContactAt = t;
      // Radio update: once the suspect is identified, every sighting moves the report's last known position
      if (sees && report.identified) report.lastKnown = { x: pp.x, y: pp.y, t };
      this.conform(task, report, t);
    } else if (task.mode !== "stand_down") {
      task.mode = "stand_down"; // the report is gone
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
      case "hunt":
        this.hunt(o, task, report, pos, holder, dt, t);
        break;
      case "stand_down":
        this.standDown(o, task, pos);
        break;
    }
    // Question, hunt and pursue set their own labels
    if (MODE_LABELS[task.mode] && task.mode !== "question") task.label = MODE_LABELS[task.mode];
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
      const near = pressurePoint(report);
      // Several callers about the same scene mean the suspect is likely still around it
      const reach = report.searchRadius * (1 + report.urgency);
      if (near && dist(near.x, near.y, player.getComponent("Position").x, player.getComponent("Position").y) < reach) {
        suspicion = 0.35 + report.urgency * pressureConfig.urgentSuspicion;
      }
    }
    if (report?.identified) suspicion *= 2;
    const closeness = clamp(1 - d / wantedConfig.identifyRange, 0, 1);
    task.ident += (suspicion * closeness * dt) / wantedConfig.identifySeconds;
    if (!task.identified && task.ident >= 1) {
      task.identified = true;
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
    const loc = pressurePoint(report);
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
    if (!report.searchPoints.length || pressurePoint(report).t > report.pointsFor + 1) this.buildSearchPoints(report);
    const pf = o.getComponent("PathFollowComponent");

    this.witnessTimer -= dt;
    if (!task.target) {
      // Opportunities with higher value than walking a search point
      const est = report.establishmentId ? entityManager().getEntityById(report.establishmentId) : null;
      if (est && !report.cctvReviewed) {
        const b = est.getComponent("EstablishmentComponent").bounds;
        if (rectContains({ x: b.x - 120, y: b.y - 120, w: b.w + 240, h: b.h + 240 }, pos.x, pos.y) && this.hasFootage(est)) {
          task.mode = "question";
          task.action = "cctv";
          task.timer = 4;
          return;
        }
      }
      const witness = report.urgency >= pressureConfig.urgentSkipQuestioningAt ? null : this.findWitness(o, report, pos);
      if (witness) {
        task.mode = "question";
        task.action = "witness";
        task.witnessId = witness.id;
        task.questionStart = t;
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
    task.label = `${report.urgency >= pressureConfig.urgentSkipQuestioningAt ? "URGENT: " : ""}${target.inside ? "SEARCHING INTERIOR" : "SEARCHING AREA"}`;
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
      if (target.wait > 2.2 * (1 - (1 - pressureConfig.urgentWaitScale) * report.urgency)) task.target = null;
    }
  }

  // Only announce a CCTV review when a working camera actually recorded something
  hasFootage(est) {
    return est.getComponent("EstablishmentComponent").cctvIds.some((id) => {
      const cam = entityManager().getEntityById(id)?.getComponent("CCTVComponent");
      return cam && !cam.destroyed && cam.recorded.length > 0;
    });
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
      // Fleeing civilians are still fair game: they stop once addressed. Armed ones are another matter
      if (mind && mind.state === "fight") continue;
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
      // Someone armed or fighting when police approach is a suspect, not a witness
      if (isDodgy(witness)) {
        addLead(report, wp.x, wp.y, t, "suspect");
        report.urgency = Math.min(1, report.urgency + pressureConfig.urgencyPerCall);
        report.questioned.push(witness.id);
        log(`${o.getComponent("ActorComponent").name} flags ${witness.getComponent("ActorComponent").name} as a suspect`, "police");
        task.mode = "search";
        task.target = null;
        return;
      }
      const d = dist(pos.x, pos.y, wp.x, wp.y);
      // Called out within earshot, a witness stops and waits, even if they were running
      if (d < WITNESS_CALL_RANGE && nav().lineClear(pos.x, pos.y, wp.x, wp.y)) {
        const mind = witness.getComponent("MindComponent");
        mind.heldUntil = t + 0.8;
        mind.heldBy = o.id;
      }
      if (t - (task.questionStart ?? t) > WITNESS_CHASE_SECONDS) {
        report.questioned.push(witness.id);
        task.mode = "search";
        task.target = null;
        return;
      }
      if (d > 48) {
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
    if (est && !report.searchedInteriors.includes(est.id)) {
      report.searchedInteriors.push(est.id);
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
    const t = now();
    const centre = pressurePoint(report);
    // The suspect could have moved on since the lead, so the area grows with its age
    const r = report.searchRadius + Math.min(pressureConfig.maxSearchGrowth, Math.max(0, t - centre.t) * pressureConfig.searchGrowthPerSecond);
    const outdoor = [];
    const add = (x, y) => {
      const p = nav().nearestFree(x, y);
      if (p) outdoor.push({ ...p, inside: false });
    };
    // Follow the carnage: project ahead of the trail from older leads to the newest
    const trail = report.leads.filter((l) => t - l.t < pressureConfig.leadMemory && dist(l.x, l.y, centre.x, centre.y) > 40);
    if (trail.length) {
      const prev = trail[0];
      const heading = Math.atan2(centre.y - prev.y, centre.x - prev.x);
      for (const k of pressureConfig.trailAhead) add(centre.x + Math.cos(heading) * r * k, centre.y + Math.sin(heading) * r * k);
      for (const lead of trail.slice(0, 3)) {
        for (let i = 0; i < 3; i++) {
          const a = random() * Math.PI * 2;
          add(lead.x + Math.cos(a) * r * 0.4, lead.y + Math.sin(a) * r * 0.4);
        }
      }
    }
    // Rings at several distances so a squad doesn't just circle the last known spot
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + random();
      const ring = [1, 0.55, 1.4][i % 3];
      add(centre.x + Math.cos(a) * r * ring, centre.y + Math.sin(a) * r * ring);
    }
    // Work outward from the scene: the suspect is most likely still close to the evidence
    outdoor.sort((a, b) => dist(a.x, a.y, centre.x, centre.y) - dist(b.x, b.y, centre.x, centre.y));
    report.searchPoints = points.concat(outdoor);
    report.nextPoint = 0;
    report.pointsFor = centre.t;
  }

  pursue(o, task, report, player, pos, holder, aim, wanted, sees, raised, recentlyShot, t) {
    // Without line of sight an officer works from the radio's last known position,
    // never the player's real one
    const pp = sees ? player.getComponent("Position") : report?.lastKnown ?? o.getComponent("KnowledgeComponent").lastSeen.player;
    if (!pp) {
      stopMoving(o);
      return;
    }
    const cfg = wantedLevels[Math.min(Math.max(1, wanted.level), wantedLevels.length - 1)];
    const shootAllowed = cfg.shoot || raised || recentlyShot;
    const d = dist(pos.x, pos.y, pp.x, pp.y);
    faceToward(o, pp.x, pp.y);
    if (shootAllowed && holder.weaponId) {
      task.label = sees ? "ENGAGING" : "ADVANCING ON LAST KNOWN POSITION";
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

  // Team is closing on the suspect's last known position (a sighting, a downed
  // officer or heard shots). The target is read from the report each frame, so
  // radio updates move everyone and there is no per-officer copy to go stale.
  hunt(o, task, report, pos, holder, dt, t) {
    if (!report) return;
    const pf = o.getComponent("PathFollowComponent");
    const target = pressurePoint(report);
    holder.raised = report.hostileAt > 0;
    // A new target restarts the approach
    if (task.huntFor?.x !== target.x || task.huntFor?.y !== target.y) {
      task.huntFor = { x: target.x, y: target.y };
      task.reached = false;
      task.huntIssued = false;
      task.sweepGoal = null;
      task.slotAngle ??= random() * Math.PI * 2;
    }
    if (!task.reached) {
      task.label = "CLOSING IN";
      // Each officer aims for their own spot around the target so the team fans out
      setGoal(o, target.x + Math.cos(task.slotAngle) * 50, target.y + Math.sin(task.slotAngle) * 50, true);
      if (dist(pos.x, pos.y, target.x, target.y) < 70 || (pf.arrived && task.huntIssued)) task.reached = true;
      task.huntIssued = true;
      return;
    }
    task.label = "SEARCHING LAST KNOWN POSITION";
    // Sweep outward, committing to each point until reached (or it takes too long)
    const sg = task.sweepGoal;
    const atGoal = !!sg && (dist(pos.x, pos.y, sg.x, sg.y) < 28 || pf.arrived);
    if (atGoal && !task.sweepWaitUntil) task.sweepWaitUntil = t + 1.5;
    const waiting = atGoal && t < task.sweepWaitUntil;
    if (!sg || t > task.sweepAt || (atGoal && !waiting)) {
      const level = getPlayer()?.getComponent("WantedComponent")?.level ?? 1;
      const cfg = wantedLevels[Math.min(Math.max(1, level), wantedLevels.length - 1)];
      const maxR = Math.max(150, cfg.searchRadius * pressureConfig.sweepRadiusFactor);
      const a = random() * Math.PI * 2;
      const r = randRange(60, maxR);
      task.sweepGoal = nav().nearestFree(target.x + Math.cos(a) * r, target.y + Math.sin(a) * r);
      task.sweepAt = t + 10;
      task.sweepWaitUntil = 0;
    }
    if (waiting || !task.sweepGoal) {
      stopMoving(o);
      o.getComponent("MoveComponent").facing += dt * 1.6;
    } else setGoal(o, task.sweepGoal.x, task.sweepGoal.y);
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
