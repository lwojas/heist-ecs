import { clamp } from "./geometry.js";
import { panicConfig } from "../../../data/heist/Panic.js";

// Pure reaction scoring: no entities, no Phaser. The same function serves
// every civilian role; roles differ only in the numbers they pass in.
//
// ctx: {
//   courage, aggression, compliance, weights,   personality (+ role multipliers)
//   armed,            has a usable weapon (and working hands)
//   aimed,            the player's weapon is pointed at this NPC right now
//   dist,             distance to the player
//   seesArmed,        can currently see the player holding a weapon up
//   gunshot,          0..1 how recently/strongly they heard shooting
//   violence (0..1, fades), hurt (0..1), hasCover, surprise (0..1), noise
//   police (0..1) nearby officers calm people; canGawk/gawking: a body to hover around
//   unexplained,      0..1 a heard sound with no visible cause (see unexplainedSound)
//   canInvestigate,   idle and hasn't already looked into this sound, or already investigating it
// }
export const REACTIONS = ["carryOn", "comply", "flee", "freeze", "hide", "fight", "investigate", "gawk"];

const SOUND_MEMORY = 12; // seconds a heard sound stays relevant
const CLOSE_SOUND = 90; // closer than this is never "somewhere over there"

// Interpretation of a perceived sound: how much it reads as "something happened
// out of sight" rather than "I am in danger". Behind walls, not seen and not on
// top of the listener. Zero when the NPC has a direct threat to deal with.
export function unexplainedSound(sound, { now, threatened = false }) {
  if (!sound?.estimate || threatened) return 0;
  const age = now - sound.t;
  if (age > SOUND_MEMORY) return 0;
  // An `ambiguous` sound (a taser's crackle) is unexplained even in the open: nobody mistakes it for a threat
  if (sound.seen || (sound.walls < 1 && !sound.ambiguous) || sound.dist < CLOSE_SOUND) return 0;
  return 1 - age / SOUND_MEMORY;
}

// The sound an NPC is most likely to go and look into: the newer of a heard gunshot and a heard commotion
export function latestSound(knowledge) {
  const shot = knowledge.lastHeardShot;
  const odd = knowledge.lastHeardCommotion;
  return !odd || (shot && shot.t >= odd.t) ? shot : odd;
}

export function assessDanger(ctx) {
  const prox = clamp(1 - ctx.dist / 450, 0, 1);
  let danger = 0;
  if (ctx.aimed) danger += 0.55 + 0.45 * prox;
  else if (ctx.recentAim) danger += 0.5 * ctx.recentAim;
  if (ctx.seesArmed) danger += 0.55 * (0.4 + 0.6 * prox);
  // A muffled bang out of sight alarms less than shooting in the open
  danger += (ctx.gunshot ?? 0) * 0.5 * (1 - 0.6 * (ctx.unexplained ?? 0));
  danger += 0.35 * (ctx.violence ?? 0);
  danger += (ctx.hurt ?? 0) * 0.4;
  // Police nearby reassure, though much less with a gun pointed at you
  const calm = ctx.aimed ? panicConfig.policeCalmWhenAimed : panicConfig.policeCalm;
  return clamp(danger * (1 - calm * (ctx.police ?? 0)), 0, 1.5);
}

export function scoreReactions(ctx) {
  const prox = clamp(1 - ctx.dist / 450, 0, 1);
  const danger = assessDanger(ctx);
  const w = ctx.weights ?? {};
  const noise = ctx.noise ?? 0;

  const scores = {
    carryOn: Math.max(0, 0.55 - danger * 1.2),
    comply: 0,
    flee: 0,
    freeze: 0,
    hide: 0,
    fight: 0,
    investigate: 0,
    gawk: 0,
  };

  // Curiosity rides on courage: the brave go and look, the timid run
  scores.investigate = ctx.canInvestigate ? (ctx.unexplained ?? 0) * (0.35 + 0.9 * ctx.courage) : 0;

  // Curious about a body: drift over and hover at a distance, unless something is actually dangerous
  if (ctx.canGawk || ctx.gawking) {
    scores.gawk = (0.6 + panicConfig.gawkCourageWeight * ctx.courage) * (1 - clamp(danger * 2, 0, 1));
  }

  if (ctx.aimed) {
    scores.comply = ctx.compliance * 1.2 + 0.35 * prox + 0.2 - 0.1 * (ctx.violence ?? 0);
  } else if (ctx.recentAim) {
    // Still shaken after being held at gunpoint: they keep their hands where they are
    scores.comply = ctx.recentAim * (0.4 + 0.9 * ctx.compliance);
  } else if (ctx.seesArmed) {
    scores.comply = 0.15 * ctx.compliance * prox;
  }

  scores.flee =
    (1 - ctx.courage) * (0.55 + 0.5 * danger) +
    danger * 0.25 +
    (ctx.gunshot ?? 0) * 0.3 * (1 - 0.6 * (ctx.unexplained ?? 0)) -
    (ctx.aimed && ctx.dist < 160 ? 0.35 * ctx.compliance : 0) +
    noise;

  scores.freeze =
    0.25 * (1 - ctx.courage) * danger + (ctx.surprise ?? 0) * 0.4 + (ctx.aimed ? 0.1 * (1 - ctx.compliance) : 0);

  scores.hide =
    (1 - ctx.courage) * 0.45 * danger * (ctx.hasCover ? 1 : 0.3) +
    0.25 * (ctx.violence ?? 0) -
    (ctx.aimed ? 0.3 : 0);

  if (ctx.armed) {
    scores.fight = (ctx.aggression * 0.9 + ctx.courage * 0.55 + 0.3) * danger * (ctx.aimed ? 1 : 0.8);
  }

  // Danger below the threshold means they simply carry on with their routine
  if (danger < 0.12) {
    scores.flee = 0;
    scores.freeze = 0;
    scores.hide = 0;
    scores.fight = 0;
    scores.comply = 0;
  }

  for (const key of REACTIONS) {
    scores[key] = Math.max(0, scores[key] * (w[key] ?? 1));
  }
  scores.comply = Math.max(0, scores.comply - noise * 0.5);
  return { scores, danger };
}

// Pick the best reaction, with a bonus for what they're already doing so they
// don't flicker between states.
export function chooseReaction(scores, current, stickiness = 0.2) {
  let best = "carryOn";
  let bestScore = -1;
  for (const key of REACTIONS) {
    const bonus = key === current ? stickiness : 0;
    if (scores[key] + bonus > bestScore) {
      bestScore = scores[key] + bonus;
      best = key;
    }
  }
  return best;
}

// Would this NPC call the police given what they know?
export function callThreshold(civic) {
  return 1 - civic * 0.6;
}
