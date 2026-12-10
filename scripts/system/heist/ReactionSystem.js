import { random } from "../utils/heist/rng.js";
import { System } from "../System.js";
import { now, getPlayer, isAlive, nav } from "../utils/heist/world.js";
import { canSeePoint } from "../utils/heist/perception.js";
import { dist, angleTo, angleDiff, clamp } from "../utils/heist/geometry.js";
import { scoreReactions, chooseReaction, callThreshold } from "../utils/heist/decision.js";
import { weapons } from "../../data/heist/Weapons.js";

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
    for (const npc of this.entities) {
      const mind = npc.getComponent("MindComponent");
      const body = npc.getComponent("BodyComponent");
      if (body.dead) {
        mind.state = "dead";
        continue;
      }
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
    const seesPlayer = playerAlive && (d < 40 || canSeePoint(npc, pp.x, pp.y));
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
      seenViolence: knowledge.seenViolence,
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

    mind.reaction = choice;
    const next = choice === "carryOn" ? "idle" : choice;
    if (next !== mind.state) this.enter(npc, next, t);
  }

  enter(npc, state, t) {
    const mind = npc.getComponent("MindComponent");
    mind.state = state;
    mind.since = t;
    mind.callTimer = 0;
    mind.goal = null;
    mind.handsUp = state === "comply";
    if (state === "freeze") mind.freezeUntil = t + 1.5 + random() * 1.5;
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
      .facts.some((f) => !f.reported && f.severity >= threshold);
  }
}
