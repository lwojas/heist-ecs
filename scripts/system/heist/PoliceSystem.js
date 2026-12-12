import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { wantedLevels, wantedConfig, heatGain, pressureConfig } from "../../data/heist/Wanted.js";
import { policeConfig } from "../../data/heist/Police.js";
import { weapons } from "../../data/heist/Weapons.js";
import { now, getPlayer, isAlive, nav, log, despawn, entityManager, svc, trace } from "../utils/heist/world.js";
import { canSeePoint, isDodgy, addFact, describeAppearance } from "../utils/heist/perception.js";
import { setGoal, stopMoving, faceToward } from "../utils/heist/pathing.js";
import { addHeat, levelForHeat, openReports, allReports, addLead, pressurePoint, fileReport } from "../utils/heist/reports.js";
import { isAnonymous, trackSuspect, predictPosition } from "../utils/heist/incidents.js";
import { standDownCar } from "../utils/heist/fleet.js";
import { dist, angleTo, clamp, rectContains } from "../utils/heist/geometry.js";
import { random, randRange } from "../utils/heist/rng.js";

const WITNESS_CALL_RANGE = 220; // officers can call a witness to a halt from this far
const WITNESS_CHASE_SECONDS = 12; // give up on a witness who can't be reached

const RADIO_TYPES = ["body", "officer_down", "explosion", "murder", "shooting", "violence"];

const EDGE_MARGIN = 60; // search points keep this far from the map border
const CONTACT_MEMORY = 1.5; // seconds after the last sighting that the team still counts as in contact

const MODE_LABELS = {
  patrol: "ON PATROL",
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
    const p = victim.getComponent("Position");
    const t = now();
    let report = entityManager().getEntityById(victim.getComponent("PoliceTaskComponent")?.reportId)?.getComponent("CrimeReportComponent");
    // A patrol officer shot with no incident yet: the radio call opens one
    if (!report) {
      const filed = fileReport({
        source: "radio",
        facts: [{ type: "officer_down", how: "saw", x: p.x, y: p.y, t, perpId: null, tags: [], severity: 0.95 }],
        reporterName: victim.getComponent("ActorComponent").name,
      });
      report = filed.getComponent("CrimeReportComponent");
    }
    addLead(report, p.x, p.y, t, kind);
    if (!report.downedOfficerIds.includes(victimId)) report.downedOfficerIds.push(victimId);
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
  }

  // Team posture: the only place that decides how a whole incident is being handled
  updatePostures(t) {
    const groups = new Map();
    for (const o of this.entities) {
      if (!isAlive(o)) continue;
      const id = o.getComponent("PoliceTaskComponent").reportId;
      if (id) (groups.get(id) ?? groups.set(id, []).get(id)).push(o);
    }
    // Every open incident has a posture, even with no officer on it yet (cars may be the only eyes)
    for (const e of allReports()) {
      const report = e.getComponent("CrimeReportComponent");
      const officers = groups.get(report.id) ?? [];
      if (report.status === "open" || officers.length) this.updatePosture(report, officers, t);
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
    // The director resolves incidents; the team stands down with them
    if (report.status === "closed") {
      this.setPosture(report, "stand_down", t);
      return;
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
        else if (t - Math.max(report.postureSince, report.hostileAt, report.lastContactAt) > this.huntSeconds(report)) {
          report.identified = false;
          this.setPosture(report, "scene", t);
        } else if (officers.length) this.assignRoles(report, officers, t);
        break;
      case "pursue":
        if (!contact) this.setPosture(report, "hunt", t);
        break;
    }
  }

  // A suspect last seen driving takes longer to give up on: they are further away than they look
  huntSeconds(report) {
    const h = policeConfig.hunt;
    return h.huntSeconds + (report.track?.inVehicle ? h.vehicleBonus : 0);
  }

  // Command's plan, imperfectly carried out: the nearest officer chases the last
  // known position, the next cuts off the way the suspect was heading, the rest search.
  assignRoles(report, officers, t) {
    if (t - (report.rolesAt ?? -99) < 1) return;
    report.rolesAt = t;
    const at = this.huntPoint(report, t);
    const sorted = [...officers].sort((a, b) => {
      const pa = a.getComponent("Position");
      const pb = b.getComponent("Position");
      return dist(pa.x, pa.y, at.x, at.y) - dist(pb.x, pb.y, at.x, at.y);
    });
    sorted.forEach((o, i) => {
      o.getComponent("PoliceTaskComponent").role = i === 0 ? "chase" : i === 1 ? "intercept" : "search";
    });
  }

  // Where the hunt is aimed: the suspect's last sighting, not wherever the player really is
  huntPoint(report, t) {
    return report.identified && report.track ? { x: report.track.x, y: report.track.y, t: report.track.t } : pressurePoint(report);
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
    if (task.mode === "patrol") return; // unassigned; only the director puts a unit on an incident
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

  updateOfficer(o, task, knowledge, player, wanted, dt, t) {
    const pos = o.getComponent("Position");
    const holder = o.getComponent("WeaponHolderComponent");
    const aim = o.getComponent("AimComponent");
    const reportEntity = task.reportId ? entityManager().getEntityById(task.reportId) : null;
    let report = reportEntity?.getComponent("CrimeReportComponent") ?? null;
    const pp = player.getComponent("Position");
    const pBody = player.getComponent("BodyComponent");
    const pHolder = player.getComponent("WeaponHolderComponent");
    const playerAlive = isAlive(player);
    aim.wantsFire = false;
    holder.raised = false;

    const sees = playerAlive && canSeePoint(o, pp.x, pp.y);
    const raised = pHolder.raised && !!pHolder.weaponId;
    const recentlyShot = t - pBody.lastCombatAt < 4 && pHolder.raisedUntil > t - 4;

    // A patrolling officer files what they see themselves, and takes the job
    if (!report && task.mode === "patrol") {
      report = this.patrolReport(o, task, knowledge, player, sees, raised, recentlyShot, pos, t);
    }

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
      // Radio update: once the suspect is identified, every sighting refreshes the shared track
      if (sees && report.identified) {
        trackSuspect(report, { x: pp.x, y: pp.y, vehicleId: player.getComponent("AppearanceComponent")?.vehicleId ?? null }, t);
      }
      this.conform(task, report, t);
      this.radioIn(o, knowledge, report, t);
    } else if (task.mode !== "stand_down" && task.mode !== "patrol") {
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
      case "patrol":
        this.patrol(o, task, pos, dt, t);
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
    else if (report && report.status === "open" && !isAnonymous(report)) {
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
    // Sprint when the scene is far: someone was assigned from across the city
    setGoal(o, loc.x, loc.y, dist(pos.x, pos.y, loc.x, loc.y) > 450);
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
          // Nothing left to check: the scene is held while the incident winds down
          if (!report.searchedOut) {
            report.searchedOut = true;
            report.searchedAt = t;
          }
          task.label = "SECURING SCENE";
          stopMoving(o);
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
      // The strip along the map edge is a dead end for officers on foot
      const edge = svc("City").layout;
      if (p && p.x > EDGE_MARGIN && p.y > EDGE_MARGIN && p.x < edge.width - EDGE_MARGIN && p.y < edge.height - EDGE_MARGIN) outdoor.push({ ...p, inside: false });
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
    report.searchedOut = false;
  }

  pursue(o, task, report, player, pos, holder, aim, wanted, sees, raised, recentlyShot, t) {
    // Without line of sight an officer works from the radio's last known position,
    // never the player's real one
    const pp = sees
      ? player.getComponent("Position")
      : (report?.track ? predictPosition(report, t) : report?.lastKnown) ?? o.getComponent("KnowledgeComponent").lastSeen.player;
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

  // Team is closing on the suspect. Each officer works from the shared track on
  // the report (read every frame, so radio updates move everyone) but by role:
  // chase the last known position and the way the suspect was heading, cut off
  // that route further ahead, or sweep the surrounding area.
  hunt(o, task, report, pos, holder, dt, t) {
    if (!report) return;
    const pf = o.getComponent("PathFollowComponent");
    const h = policeConfig.hunt;
    const tracked = report.identified && report.track;
    const anchor = tracked ? predictPosition(report, t) : pressurePoint(report);
    const heading = tracked ? report.track.heading : null;
    // Without a heading there is no route to cut off: the second officer just searches too
    const intercept = task.role === "intercept" && heading != null;
    const target = intercept ? this.along(anchor, heading, h.interceptDistance) : anchor;
    holder.raised = report.hostileAt > 0 || !!tracked;
    // A target that has really moved restarts the approach
    if (!task.huntFor || dist(task.huntFor.x, task.huntFor.y, target.x, target.y) > 80) {
      task.huntFor = { x: target.x, y: target.y };
      task.reached = false;
      task.huntIssued = false;
      task.sweepGoal = null;
      task.slotAngle ??= random() * Math.PI * 2;
    }
    const slot = task.role === "chase" ? 0 : 50;
    if (!task.reached) {
      task.label = intercept ? "CUTTING OFF ROUTE" : "CLOSING IN";
      // Each officer aims for their own spot around the target so the team fans out
      setGoal(o, target.x + Math.cos(task.slotAngle) * slot, target.y + Math.sin(task.slotAngle) * slot, true);
      if (dist(pos.x, pos.y, target.x, target.y) < 70 || (pf.arrived && task.huntIssued)) task.reached = true;
      task.huntIssued = true;
      return;
    }
    task.label = intercept ? "HOLDING ROUTE" : "SEARCHING LAST KNOWN POSITION";
    // Sweep outward, committing to each point until reached (or it takes too long)
    const sg = task.sweepGoal;
    const atGoal = !!sg && (dist(pos.x, pos.y, sg.x, sg.y) < 28 || pf.arrived);
    if (atGoal && !task.sweepWaitUntil) task.sweepWaitUntil = t + 1.5;
    const waiting = atGoal && t < task.sweepWaitUntil;
    if (!sg || t > task.sweepAt || (atGoal && !waiting)) {
      const level = getPlayer()?.getComponent("WantedComponent")?.level ?? 1;
      const cfg = wantedLevels[Math.min(Math.max(1, level), wantedLevels.length - 1)];
      const grown = tracked ? Math.min(pressureConfig.maxSearchGrowth, (t - report.track.t) * pressureConfig.searchGrowthPerSecond) : 0;
      const maxR = intercept ? 120 : Math.max(150, cfg.searchRadius * pressureConfig.sweepRadiusFactor) + grown;
      // Knowing the heading narrows the search to where the suspect was going
      const a = heading != null && !intercept ? heading + randRange(-h.coneHalfAngle, h.coneHalfAngle) : random() * Math.PI * 2;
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

  // A point `length` px from `from` along an angle, stopping short of walls
  along(from, angle, length) {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    let reach = 0;
    while (reach < length && !nav().isBlockedAt(from.x + ux * (reach + 20), from.y + uy * (reach + 20))) reach += 20;
    return { x: from.x + ux * reach, y: from.y + uy * reach };
  }

  // On patrol: wander a beat, stop to look around. Nothing to do with any incident.
  patrol(o, task, pos, dt, t) {
    const home = task.home ?? { x: pos.x, y: pos.y, radius: 120 };
    const pf = o.getComponent("PathFollowComponent");
    if (t < task.patrolWaitUntil) {
      stopMoving(o);
      o.getComponent("MoveComponent").facing += dt * 0.8;
      return;
    }
    if (task.target && (dist(pos.x, pos.y, task.target.x, task.target.y) < 28 || (pf.arrived && task.target.asked) || t > task.target.until)) {
      task.target = null;
      task.patrolWaitUntil = t + randRange(2, 6);
      return;
    }
    if (!task.target) {
      const a = random() * Math.PI * 2;
      const r = randRange(40, home.radius ?? 120);
      const p = nav().nearestFree(home.x + Math.cos(a) * r, home.y + Math.sin(a) * r);
      if (!p) return;
      task.target = { x: p.x, y: p.y, asked: false, until: t + 25 };
    }
    setGoal(o, task.target.x, task.target.y);
    task.target.asked = true;
  }

  // What a patrolling officer witnesses becomes a report of their own, and they take the job.
  // They can recognise an armed or shooting player on sight; that is all they know.
  patrolReport(o, task, knowledge, player, sees, raised, recentlyShot, pos, t) {
    const pp = player.getComponent("Position");
    if (sees && (raised || recentlyShot)) {
      addFact(knowledge, {
        type: raised ? "armed_person" : "shooting",
        how: "saw",
        x: pp.x,
        y: pp.y,
        t,
        perpId: player.id,
        tags: describeAppearance(player, dist(pos.x, pos.y, pp.x, pp.y)),
        weaponId: player.getComponent("WeaponHolderComponent").weaponId,
        vehicleId: player.getComponent("AppearanceComponent")?.vehicleId ?? null,
      });
    }
    const colleaguesShot = knowledge.lastHeardShot?.byPolice ? knowledge.lastHeardShot.factId : null;
    const facts = knowledge.facts.filter((f) => !f.reported && f.id !== colleaguesShot);
    if (!facts.length) return null;
    const entity = fileReport({ source: "radio", facts, reporterName: o.getComponent("ActorComponent").name });
    facts.forEach((f) => (f.reported = true));
    const report = entity.getComponent("CrimeReportComponent");
    task.reportId = report.id;
    task.mode = "investigate";
    task.target = null;
    report.unitsSent++;
    return report;
  }

  // Officers on an incident radio in what they find (bodies, downed colleagues, what they saw)
  radioIn(o, knowledge, report, t) {
    const facts = knowledge.facts.filter((f) => !f.reported && RADIO_TYPES.includes(f.type));
    if (!facts.length) return;
    fileReport({ source: "radio", facts, reporterName: o.getComponent("ActorComponent").name });
    facts.forEach((f) => (f.reported = true));
    void report;
    void t;
  }

  // Released or stood down: back into the car if there is one, else back to the beat
  standDown(o, task, pos) {
    task.label = "RETURNING TO VEHICLE";
    const car = task.carId ? entityManager().getEntityById(task.carId) : null;
    const v = car?.getComponent("VehicleComponent");
    if (car && v && !v.disabled) {
      const cp = car.getComponent("Position");
      setGoal(o, cp.x, cp.y);
      if (dist(pos.x, pos.y, cp.x, cp.y) < 52) this.board(o, task, car, v);
      return;
    }
    const home = task.home ?? svc("City").police.garage;
    task.label = "RETURNING TO BEAT";
    setGoal(o, home.x, home.y);
    if (dist(pos.x, pos.y, home.x, home.y) > 60) return;
    task.reportId = null;
    task.target = null;
    task.carId = null;
    task.mode = "patrol";
  }

  board(o, task, car, v) {
    if (task.spec) v.cargo.push(task.spec);
    despawn(o);
    const crewOut = this.entities.some((e) => e !== o && isAlive(e) && e.getComponent("PoliceTaskComponent").carId === car.id);
    if (crewOut) return;
    // Everyone is aboard: back on the road
    v.arrived = false;
    standDownCar(car);
  }
}
