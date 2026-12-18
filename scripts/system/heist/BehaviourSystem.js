import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { weapons } from "../../data/heist/Weapons.js";
import { panicConfig } from "../../data/heist/Panic.js";
import { now, getPlayer, isAlive, nav, log, entityManager, emit } from "../utils/heist/world.js";
import { isBerserk } from "../utils/heist/berserk.js";
import { canSeePoint } from "../utils/heist/perception.js";
import { setGoal, stopMoving, faceToward } from "../utils/heist/pathing.js";
import { fileReport } from "../utils/heist/reports.js";
import { dist, angleTo } from "../utils/heist/geometry.js";
import { random, randRange } from "../utils/heist/rng.js";

const INVESTIGATE_TIMEOUT = 25; // give up reaching the spot
const INVESTIGATE_LOOK_SECONDS = 3.5; // time spent looking around on arrival

const LABELS = {
  comply: "HANDS UP",
  flee: "FLEEING",
  freeze: "FROZEN",
  hide: "HIDING",
  fight: "ENGAGING",
  investigate: "INVESTIGATING",
  answer: "TALKING TO POLICE",
  custody: "ARRESTED",
  gawk: "WATCHING",
};

// Carries out whatever ReactionSystem chose. Every civilian role runs the same
// code here; differences come from personality, weapons and alarm access.
export class BehaviourSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "MindComponent",
      "PathFollowComponent",
      "MoveComponent",
      "Position",
      "ActorComponent",
      "KnowledgeComponent",
    ]);
  }

  update(dt) {
    const player = getPlayer();
    const t = now();
    for (const npc of this.entities) {
      if (!isAlive(npc)) {
        this.setLabel(npc, "");
        continue;
      }
      if (isBerserk(npc)) continue; // BerserkSystem has them
      const mind = npc.getComponent("MindComponent");
      const holder = npc.getComponent("WeaponHolderComponent");
      const aim = npc.getComponent("AimComponent");
      if (aim) aim.wantsFire = false;
      const move = npc.getComponent("MoveComponent");
      const body = npc.getComponent("BodyComponent");
      move.run = false;

      switch (mind.state) {
        case "comply":
          this.comply(npc, player, holder);
          break;
        case "freeze":
          stopMoving(npc);
          if (holder) holder.raised = false;
          mind.handsUp = false;
          if (player) faceToward(npc, ...this.xy(player));
          break;
        case "flee":
          this.flee(npc, player, t);
          break;
        case "hide":
          this.hide(npc, player);
          break;
        case "fight":
          this.fight(npc, player, t, holder, aim, body);
          break;
        case "report":
          this.report(npc, t, dt);
          break;
        case "investigate":
          this.investigate(npc, t);
          break;
        case "gawk":
          this.gawk(npc, t);
          break;
        case "custody":
          stopMoving(npc);
          if (holder) holder.raised = false;
          mind.handsUp = true;
          this.faceHeldBy(npc, mind);
          break;
        case "answer":
          stopMoving(npc);
          if (holder) holder.raised = false;
          mind.handsUp = false;
          this.faceHeldBy(npc, mind);
          break;
        default:
          if (holder) holder.raised = false;
          this.routine(npc, t);
      }
      this.setLabel(npc, this.labelFor(npc));
    }
  }

  faceHeldBy(npc, mind) {
    const officer = mind.heldBy ? entityManager().getEntityById(mind.heldBy) : null;
    if (officer) faceToward(npc, ...this.xy(officer));
  }

  xy(entity) {
    const p = entity.getComponent("Position");
    return [p.x, p.y];
  }

  comply(npc, player, holder) {
    stopMoving(npc);
    if (holder) holder.raised = false;
    if (player) faceToward(npc, ...this.xy(player));
  }

  flee(npc, player, t) {
    const mind = npc.getComponent("MindComponent");
    const holder = npc.getComponent("WeaponHolderComponent");
    if (holder) holder.raised = false;
    if (!player) return;
    if (!mind.goal || t - mind.fleeGoalAt > 3.5) {
      mind.goal = this.fleeGoal(npc, player.getComponent("Position"));
      mind.fleeGoalAt = t;
    }
    if (mind.goal) setGoal(npc, mind.goal.x, mind.goal.y, true);
    else stopMoving(npc);
  }

  // Run to a reachable spot far from the threat. Indoors this naturally means
  // heading out through whichever door is closer to safety.
  fleeGoal(npc, threat) {
    const pos = npc.getComponent("Position");
    let best = null;
    let bestScore = -Infinity;
    const base = Math.atan2(pos.y - threat.y, pos.x - threat.x);
    for (let i = 0; i < 9; i++) {
      const a = base + ((i - 4) / 4) * 1.5;
      const r = randRange(260, 420);
      const free = nav().nearestFree(pos.x + Math.cos(a) * r, pos.y + Math.sin(a) * r);
      if (!free) continue;
      const path = nav().findPath(pos.x, pos.y, free.x, free.y, { radius: 8, maxNodes: 2500 });
      if (!path.length) continue;
      let length = 0;
      let px = pos.x;
      let py = pos.y;
      for (const p of path) {
        length += dist(px, py, p.x, p.y);
        px = p.x;
        py = p.y;
      }
      // Don't run past the threat to get away from it
      const score = dist(free.x, free.y, threat.x, threat.y) - length * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = free;
      }
    }
    return best;
  }

  hide(npc, player) {
    const mind = npc.getComponent("MindComponent");
    if (mind.hideSpot) setGoal(npc, mind.hideSpot.x, mind.hideSpot.y, true);
    else this.flee(npc, player, now());
  }

  fight(npc, player, t, holder, aim, body) {
    const mind = npc.getComponent("MindComponent");
    if (!player || !holder?.weaponId || body.handsDisabled) {
      stopMoving(npc);
      return;
    }
    holder.raised = true;
    const pp = player.getComponent("Position");
    const pos = npc.getComponent("Position");
    const d = dist(pos.x, pos.y, pp.x, pp.y);
    const sees = isAlive(player) && canSeePoint(npc, pp.x, pp.y);
    if (sees) {
      aim.angle = angleTo(pos.x, pos.y, pp.x, pp.y);
      faceToward(npc, pp.x, pp.y);
      // A short reaction delay makes armed staff beatable
      if (t - mind.since > 0.7 && d < weapons[holder.weaponId].range * 0.85) aim.wantsFire = true;
      if (d > 230) setGoal(npc, pp.x, pp.y);
      else stopMoving(npc);
    } else {
      const seen = npc.getComponent("KnowledgeComponent").lastSeen.player;
      if (seen) setGoal(npc, seen.x, seen.y);
    }
  }

  // Drift to a vantage point and hover there watching the body, shifting about now and then
  gawk(npc, t) {
    const mind = npc.getComponent("MindComponent");
    const g = mind.gawk;
    const holder = npc.getComponent("WeaponHolderComponent");
    if (holder) holder.raised = false;
    if (!g || g.done) return;
    // A body that is no longer there (police replaced it with a chalk outline, or it was cleared) is nothing to watch
    const subject = g.subjectId ? entityManager().getEntityById(g.subjectId) : null;
    if (g.subjectId && (!subject || (subject.hasComponent("BodyComponent") && !subject.getComponent("BodyComponent").dead))) {
      g.done = true;
      return;
    }
    const pos = npc.getComponent("Position");
    if (t > g.until) {
      g.done = true;
      return;
    }
    if (dist(pos.x, pos.y, g.spot.x, g.spot.y) > 12 && !g.settled) {
      const pf = npc.getComponent("PathFollowComponent");
      setGoal(npc, g.spot.x, g.spot.y);
      if (pf.arrived && g.issued) g.settled = true; // unreachable or there
      g.issued = true;
      return;
    }
    g.settled = true;
    stopMoving(npc);
    faceToward(npc, g.x, g.y);
    // Hovering: a small shuffle every so often so they don't stand like statues
    g.nextShuffle ??= t + randRange(4, 9);
    if (t > g.nextShuffle) {
      g.nextShuffle = t + randRange(4, 9);
      const a = random() * Math.PI * 2;
      const p = nav().nearestFree(g.spot.x + Math.cos(a) * 30, g.spot.y + Math.sin(a) * 30);
      if (p && dist(p.x, p.y, g.x, g.y) >= panicConfig.gawkRange[0] * 0.9 && nav().lineClear(p.x, p.y, g.x, g.y)) g.spot = p;
      g.settled = false;
      g.issued = false;
    }
  }

  // Walk to where the sound seemed to come from, then look around. What they see
  // while doing so is handled by InformationSystem/ReactionSystem like anything else.
  investigate(npc, t) {
    const mind = npc.getComponent("MindComponent");
    const inv = mind.investigation;
    const holder = npc.getComponent("WeaponHolderComponent");
    if (holder) holder.raised = false;
    if (!inv) return;
    const pos = npc.getComponent("Position");
    if (inv.arrivedAt === null) {
      setGoal(npc, inv.x, inv.y);
      const pf = npc.getComponent("PathFollowComponent");
      const there = dist(pos.x, pos.y, inv.x, inv.y) < 40 || pf.arrived;
      if (there || t - inv.startedAt > INVESTIGATE_TIMEOUT) {
        inv.arrivedAt = t;
        inv.lookFrom = npc.getComponent("MoveComponent").facing;
        stopMoving(npc);
      }
      return;
    }
    stopMoving(npc);
    const k = t - inv.arrivedAt;
    const a = inv.lookFrom + Math.sin(k * 1.8) * 1.4;
    faceToward(npc, pos.x + Math.cos(a) * 50, pos.y + Math.sin(a) * 50);
    if (k > INVESTIGATE_LOOK_SECONDS) inv.done = true;
  }

  routine(npc, t) {
    const mind = npc.getComponent("MindComponent");
    const pf = npc.getComponent("PathFollowComponent");
    const pos = npc.getComponent("Position");
    mind.handsUp = false;
    if (mind.routine === "stand" || !mind.home) {
      if (mind.home && dist(pos.x, pos.y, mind.home.x, mind.home.y) > 24) setGoal(npc, mind.home.x, mind.home.y);
      else if (pf.arrived && mind.homeFacing !== undefined) {
        npc.getComponent("MoveComponent").facing = mind.homeFacing;
      }
      return;
    }
    if (!pf.arrived) return;
    if (mind.waitUntil === 0 || t < mind.waitUntil) {
      if (mind.waitUntil === 0) mind.waitUntil = t + (mind.routine === "walk" ? 0.2 : randRange(1.5, 4.5));
      return;
    }
    mind.waitUntil = 0;
    if (mind.route.length > 1) {
      mind.routeIndex = (mind.routeIndex + 1) % mind.route.length;
      const p = mind.route[mind.routeIndex];
      setGoal(npc, p.x, p.y);
    } else {
      // Wander a little around home
      const a = random() * Math.PI * 2;
      const r = randRange(30, 90);
      const x = mind.home.x + Math.cos(a) * r;
      const y = mind.home.y + Math.sin(a) * r;
      if (!nav().circleBlocked(x, y, 10) && nav().lineClear(pos.x, pos.y, x, y)) setGoal(npc, x, y);
    }
  }

  report(npc, t, dt) {
    const mind = npc.getComponent("MindComponent");
    const knowledge = npc.getComponent("KnowledgeComponent");
    const actor = npc.getComponent("ActorComponent");
    const access = npc.getComponent("AlarmAccessComponent");
    const holder = npc.getComponent("WeaponHolderComponent");
    if (holder) holder.raised = false;
    const facts = knowledge.facts.filter((f) => !f.reported);
    if (!facts.length) {
      mind.state = "idle";
      return;
    }
    const watched = t - mind.lostSightAt < 1;
    const alarm = access?.alarmId ? entityManager().getEntityById(access.alarmId) : null;
    const alarmComp = alarm?.getComponent("AlarmComponent");
    const useButton = access?.kind === "button" && alarm && !alarmComp.disabled && watched;

    if (useButton) {
      const ap = alarm.getComponent("Position");
      const pos = npc.getComponent("Position");
      if (dist(pos.x, pos.y, ap.x, ap.y) > access.reach) {
        setGoal(npc, ap.x, ap.y, true);
        return;
      }
      stopMoving(npc);
      mind.callTimer += dt;
      if (mind.callTimer > 0.6) {
        alarmComp.triggered = true;
        log(`${actor.name} pressed the silent alarm`, "alert");
        const est = entityManager().getEntityById(alarmComp.establishmentId);
        const bounds = est?.getComponent("EstablishmentComponent").bounds;
        const centre = bounds ? { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 } : { x: ap.x, y: ap.y };
        fileReport({
          source: "alarm",
          facts: [{ type: "alarm", how: "heard", x: centre.x, y: centre.y, t, perpId: null, tags: [], severity: 0.8 }],
          establishmentId: alarmComp.establishmentId,
          location: centre,
          reporterName: actor.name,
        });
        facts.forEach((f) => (f.reported = true));
        mind.state = "idle";
      }
      return;
    }

    stopMoving(npc);
    const duration = access?.kind === "radio" ? 1.2 : 4;
    if (mind.callTimer === 0) log(`${actor.name} is calling the police...`, "witness");
    mind.callTimer += dt;
    if (mind.callTimer >= duration) {
      fileReport({
        source: "witness",
        facts,
        establishmentId: facts.find((f) => f.establishmentId)?.establishmentId ?? mind.establishmentId ?? null,
        reporterName: actor.name,
      });
      facts.forEach((f) => (f.reported = true));
      mind.state = "idle";
    }
  }

  labelFor(npc) {
    const mind = npc.getComponent("MindComponent");
    if (mind.state === "report") return mind.callTimer < 0.01 ? "" : "CALLING POLICE";
    if (now() < mind.noticeUntil) return mind.noticeText;
    return LABELS[mind.state] ?? "";
  }

  setLabel(npc, text) {
    const label = npc.getComponent("LabelComponent");
    if (label) label.text = text;
  }
}
