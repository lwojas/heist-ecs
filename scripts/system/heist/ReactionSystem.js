import { random, randRange } from "../utils/heist/rng.js";
import { System } from "../System.js";
import { now, getPlayer, isAlive, nav, trace, entityManager } from "../utils/heist/world.js";
import { canSeePoint, isDodgy } from "../utils/heist/perception.js";
import { dist, angleTo, angleDiff, clamp } from "../utils/heist/geometry.js";
import { scoreReactions, chooseReaction, callThreshold, unexplainedSound, latestSound } from "../utils/heist/decision.js";
import { isBerserk } from "../utils/heist/berserk.js";
import { weapons } from "../../data/heist/Weapons.js";
import { panicConfig } from "../../data/heist/Panic.js";

const PANIC_STATES = ["flee", "hide", "freeze"];

// The intimidation / decision layer. Each NPC periodically gathers what it
// knows (is a gun pointed at me? did I hear shooting? what am I carrying?),
// scores every reaction from its personality and chooses one. The result is
// written to MindComponent.state; BehaviourSystem carries it out.
export class ReactionSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "MindComponent",
      "PersonalityComponent",
      "KnowledgeComponent",
      "WeaponHolderComponent",
      "BodyComponent",
      "Position",
      "ActorComponent",
    ]);
  }

  update() {
    const player = getPlayer();
    if (!player) return;
    const t = now();
    this.officers = entityManager().world.filter((e) => e.getComponent("ActorComponent")?.faction === "police" && isAlive(e));
    for (const npc of this.entities) {
      const mind = npc.getComponent("MindComponent");
      const body = npc.getComponent("BodyComponent");
      if (body.dead) {
        mind.state = "dead";
        continue;
      }
      if (body.incapacitated) {
        mind.state = "unconscious"; // out cold: no reactions, no calls (nonlethal.js wakes them)
        continue;
      }
      if (isBerserk(npc)) continue; // BerserkSystem has them: no panic, no calls, and their state is left as it was
      if (t < mind.nextThink) continue;
      mind.nextThink = t + 0.2 + random() * 0.1;
      this.think(npc, player, t);
    }
  }

  think(npc, player, t) {
    const mind = npc.getComponent("MindComponent");
    const pers = npc.getComponent("PersonalityComponent");
    const knowledge = npc.getComponent("KnowledgeComponent");
    const holder = npc.getComponent("WeaponHolderComponent");
    const body = npc.getComponent("BodyComponent");
    const health = npc.getComponent("HealthComponent");
    const pos = npc.getComponent("Position");
    const pp = player.getComponent("Position");
    const pHolder = player.getComponent("WeaponHolderComponent");
    const pAim = player.getComponent("AimComponent");
    const playerAlive = isAlive(player);

    const d = dist(pos.x, pos.y, pp.x, pp.y);
    const seesPlayer = playerAlive && ((d < 40 && !npc.getComponent("SightComponent")?.blind) || canSeePoint(npc, pp.x, pp.y));
    if (seesPlayer) mind.lostSightAt = t;

    const raised = playerAlive && pHolder.raised && !!pHolder.weaponId;
    // Aimed at: the player's weapon is up and the muzzle points at this NPC
    const tolerance = Math.atan2(npc.getComponent("ActorComponent").radius * 2.4, Math.max(d, 30)) + 0.08;
    const aimed =
      seesPlayer &&
      raised &&
      d < (weapons[pHolder.weaponId]?.range ?? 500) &&
      Math.abs(angleDiff(pAim.angle, angleTo(pp.x, pp.y, pos.x, pos.y))) < tolerance;
    if (aimed) {
      mind.lastAimedAt = t;
      mind.recentAimAt = t;
    }
    const recentAim = !aimed && t - mind.recentAimAt < 6 ? 1 - (t - mind.recentAimAt) / 6 : 0;

    let gunshot = 0;
    const shot = knowledge.lastHeardShot;
    if (shot && t - shot.t < 12) {
      gunshot = (1 - (t - shot.t) / 12) * clamp(1 - shot.dist / 700, 0.3, 1);
    }

    const armed = !!holder.weaponId && holder.mag > 0 && !body.handsDisabled;
    const hurt = health.health < health.maxHealth && t - body.lastDamagedAt < 20 ? 1 - health.health / health.maxHealth : 0;

    // Interpretation: a sound with no visible cause is "something happened over
    // there", unless this NPC is already busy or has a direct threat to deal with.
    const violence = knowledge.seenViolenceAt === null ? 0 : clamp(1 - (t - knowledge.seenViolenceAt) / panicConfig.violenceMemory, 0, 1);
    const police = this.policeReassurance(pos);
    // Immediate danger: gunfire just heard, a gun on show, being aimed at or hurt
    if (gunshot > 0 || (seesPlayer && raised) || aimed || recentAim > 0 || hurt > 0) mind.lastDangerAt = t;
    const directThreat = aimed || recentAim > 0 || (seesPlayer && raised) || violence > 0 || hurt > 0;
    const bodyFact = this.unseenBody(knowledge, mind);
    // Gunfire alarms (above); a gunshot or a taser's crackle heard out of sight can also be gone and looked at
    const heard = latestSound(knowledge);
    const unexplained = unexplainedSound(heard, { now: t, threatened: directThreat });
    const canInvestigate = mind.state === "investigate" || (mind.state === "idle" && !!heard && heard.t > mind.investigatedShotT);

    const hide = this.hidingSpot(npc, pp);
    const ctx = {
      courage: pers.courage,
      aggression: pers.aggression,
      compliance: pers.compliance,
      weights: pers.weights,
      armed,
      aimed,
      recentAim,
      dist: d,
      seesArmed: seesPlayer && raised,
      gunshot,
      unexplained,
      canInvestigate,
      violence,
      police,
      canGawk: mind.state === "idle" && !!bodyFact && !directThreat && t - mind.lastDangerAt > 3,
      gawking: mind.state === "gawk",
      hurt,
      hasCover: !!hide,
      surprise: clamp(mind.fear * -1 + (raised && seesPlayer ? 0.6 : 0) + (aimed ? 0.4 : 0), 0, 1) * (mind.state === "idle" ? 1 : 0.2),
      noise: mind.noise,
    };
    const { scores, danger } = scoreReactions(ctx);
    mind.scores = scores;
    mind.fear = mind.fear * 0.8 + danger * 0.2;
    mind.aimedAt = aimed;
    mind.hideSpot = hide;

    // Panic states hold for a moment so NPCs don't flicker between reactions
    const holding = (mind.state === "freeze" && t < mind.freezeUntil) || t - mind.since < 1.2;
    let choice = holding && mind.state !== "idle" ? mind.reaction : chooseReaction(scores, mind.reaction, 0.2);
    if (mind.state === "report" && danger < 0.5 && !aimed) choice = "report";
    // Panic has a ceiling: with nothing immediately dangerous for a while (sooner with
    // police around) the fear resets, whatever else is on their mind
    const resetAfter = police > 0.3 ? panicConfig.resetAfterWithPolice : panicConfig.resetAfter;
    if (PANIC_STATES.includes(mind.state) && t - mind.lastDangerAt > resetAfter) {
      choice = "carryOn";
      mind.fear = 0;
      knowledge.seenViolenceAt = null;
    }
    // An investigation runs until BehaviourSystem has looked around; danger can still pre-empt it
    if (mind.state === "investigate" && (choice === "carryOn" || choice === "investigate")) {
      choice = mind.investigation && !mind.investigation.done ? "investigate" : "carryOn";
    }

    // Calm again: stop being afraid, maybe go and call the police
    if (choice === "carryOn") {
      const hasButton = npc.getComponent("AlarmAccessComponent")?.kind === "button";
      if (this.wantsToReport(npc, aimed) && (!seesPlayer || hasButton)) choice = "report";
      else if (mind.state === "report") choice = "report";
    }
    // Having fled out of sight, a witness stops to make the call
    if ((mind.state === "flee" || mind.state === "hide") && !seesPlayer && t - mind.lostSightAt > 2.5 && this.wantsToReport(npc, aimed)) {
      choice = "report";
    }
    if (mind.state === "flee" && !seesPlayer && t - mind.lostSightAt > 9 && choice === "flee") choice = "carryOn";

    // Looking at a body runs its course; danger can still pre-empt it
    if (mind.state === "gawk" && (choice === "carryOn" || choice === "gawk")) {
      choice = mind.gawk && !mind.gawk.done ? "gawk" : "carryOn";
    }
    // Phone it in before hanging around
    if (choice === "gawk" && this.wantsToReport(npc, aimed) && !seesPlayer) choice = "report";

    // Addressed by an officer: stop and answer, unless aimed at or up to something themselves
    if (t < mind.heldUntil && !aimed && !isDodgy(npc)) choice = "answer";

    // In custody: nothing else matters
    if (npc.getComponent("OffenderComponent")?.arrestedAt != null) choice = "custody";

    mind.reaction = choice;
    const next = choice === "carryOn" ? "idle" : choice;
    if (next !== mind.state) this.enter(npc, next, t);
  }

  enter(npc, state, t) {
    const mind = npc.getComponent("MindComponent");
    if (mind.state === "investigate") this.concludeInvestigation(npc, state);
    mind.state = state;
    mind.since = t;
    mind.callTimer = 0;
    mind.goal = null;
    mind.handsUp = state === "comply";
    if (state === "freeze") mind.freezeUntil = t + 1.5 + random() * 1.5;
    if (state === "investigate") this.beginInvestigation(npc, t);
    if (state === "gawk") this.beginGawk(npc, t);
  }

  // The nearest body or downed officer this NPC has seen but not yet gone to look at
  unseenBody(knowledge, mind) {
    return knowledge.facts.find((f) => (f.type === "body" || f.type === "officer_down") && f.how === "saw" && !mind.gawked.has(f.id));
  }

  // Police close by (and in view) calm civilians: 0 none .. 1 right next to them
  policeReassurance(pos) {
    let best = 0;
    for (const o of this.officers) {
      const op = o.getComponent("Position");
      const d = dist(pos.x, pos.y, op.x, op.y);
      if (d < panicConfig.policeRange && nav().lineClear(pos.x, pos.y, op.x, op.y)) best = Math.max(best, 1 - d / panicConfig.policeRange);
    }
    return Math.min(1, best * 1.5);
  }

  // Pick a vantage point at a distance from the body and hover there for a while
  beginGawk(npc, t) {
    const mind = npc.getComponent("MindComponent");
    const knowledge = npc.getComponent("KnowledgeComponent");
    const fact = this.unseenBody(knowledge, mind);
    if (!fact) {
      mind.gawk = { done: true };
      return;
    }
    mind.gawked.add(fact.id);
    let spot = null;
    for (let i = 0; i < 8 && !spot; i++) {
      const a = random() * Math.PI * 2;
      const r = randRange(panicConfig.gawkRange[0], panicConfig.gawkRange[1]);
      const p = nav().nearestFree(fact.x + Math.cos(a) * r, fact.y + Math.sin(a) * r);
      if (p && dist(p.x, p.y, fact.x, fact.y) > panicConfig.gawkRange[0] * 0.9 && nav().lineClear(p.x, p.y, fact.x, fact.y)) spot = p;
    }
    mind.gawk = {
      subjectId: fact.subjectId ?? null, // what they are watching: when it is gone (police cleared the body) so is the interest
      x: fact.x,
      y: fact.y,
      spot,
      until: t + randRange(panicConfig.gawkSeconds[0], panicConfig.gawkSeconds[1]),
      done: !spot,
    };
    trace(`${npc.getComponent("ActorComponent").name} goes to look at a body from ${spot ? Math.round(dist(spot.x, spot.y, fact.x, fact.y)) + "px" : "nowhere reachable"}`);
  }

  // Remember where the sound seemed to come from. The NPC knows only the fuzzy
  // estimate it perceived, never the true source or the player's position.
  beginInvestigation(npc, t) {
    const mind = npc.getComponent("MindComponent");
    const knowledge = npc.getComponent("KnowledgeComponent");
    const shot = latestSound(knowledge);
    const spot = nav().nearestFree(shot.estimate.x, shot.estimate.y) ?? shot.estimate;
    mind.investigatedShotT = shot.t;
    mind.investigation = {
      x: spot.x,
      y: spot.y,
      startedAt: t,
      arrivedAt: null,
      done: false,
      factId: shot.factId,
      known: new Set(knowledge.facts.map((f) => f.id)),
    };
    // Don't phone it in until they have looked; the heard-shot fact waits
    const origin = knowledge.facts.find((f) => f.id === shot.factId);
    if (origin) origin.suspended = true;
    trace(`${npc.getComponent("ActorComponent").name} investigates ${Math.round(spot.x)},${Math.round(spot.y)} (heard ${Math.round(shot.dist)}px away through ${shot.walls} wall(s))`);
  }

  // Whatever they learned on the way is already in KnowledgeComponent (via sight).
  // If nothing new turned up, the unexplained sound is written off.
  concludeInvestigation(npc, nextState) {
    const mind = npc.getComponent("MindComponent");
    const knowledge = npc.getComponent("KnowledgeComponent");
    const inv = mind.investigation;
    if (!inv) return;
    // More muffled bangs don't explain the first one; only new evidence counts
    const found = knowledge.facts.some((f) => !inv.known.has(f.id) && !(f.type === "gunshot" && f.how === "heard"));
    const origin = knowledge.facts.find((f) => f.id === inv.factId);
    if (origin) {
      origin.suspended = false;
      if (!found) origin.dismissed = true;
    }
    mind.investigation = null;
    trace(`${npc.getComponent("ActorComponent").name} investigation over: ${found ? "found something" : "nothing"} -> ${nextState}`);
  }

  // Cover = a spot the threat can't see, reachable within a short walk
  hidingSpot(npc, threat) {
    const mind = npc.getComponent("MindComponent");
    const t = now();
    if (mind.hideSpot && t - (mind.hideSpotAt ?? -99) < 3) return mind.hideSpot;
    mind.hideSpotAt = t;
    const pos = npc.getComponent("Position");
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 60 + (i % 3) * 50;
      const cx = pos.x + Math.cos(a) * r;
      const cy = pos.y + Math.sin(a) * r;
      if (nav().isBlockedAt(cx, cy) || nav().circleBlocked(cx, cy, 9)) continue;
      if (nav().lineClear(cx, cy, threat.x, threat.y)) continue;
      if (!nav().lineClear(pos.x, pos.y, cx, cy)) continue;
      if (r < bestD) {
        bestD = r;
        best = { x: cx, y: cy };
      }
    }
    return best;
  }

  // Do they know something worth a phone call, and can they make it?
  wantsToReport(npc, aimed) {
    if (aimed) return false;
    const actor = npc.getComponent("ActorComponent");
    const body = npc.getComponent("BodyComponent");
    const access = npc.getComponent("AlarmAccessComponent");
    const canCall = (actor.phone && !body.handsDisabled) || access?.kind === "radio";
    if (!canCall && !(access?.kind === "button" && !body.handsDisabled)) return false;
    const threshold = callThreshold(npc.getComponent("PersonalityComponent").civic);
    return npc
      .getComponent("KnowledgeComponent")
      .facts.some((f) => !f.reported && !f.suspended && !f.dismissed && f.severity >= threshold);
  }
}
