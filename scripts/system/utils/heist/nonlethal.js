import { nonLethal } from "../../../data/heist/NonLethal.js";
import { establishmentTemplates } from "../../../data/heist/Establishments.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { now, emit, log, entityManager } from "./world.js";
import { isLawfulHarm } from "./law.js";
import { dropWeapon } from "./combat.js";
import { stopMoving } from "./pathing.js";
import { establishmentAt } from "./perception.js";
import { openReports } from "./reports.js";
import { dist } from "./geometry.js";
import { randRange } from "./rng.js";
import { applyStatus } from "./status.js";

// Non-lethal harm and what it leaves behind. The state machine is
//   normal -> unconscious -> recovering -> normal
// `body.incapacitated` is the unconscious part (it is what makes isAlive() false, so perception, AI,
// movement and firing already treat them as out of it); `body.recoveringUntil` is the dazed moment after.
// Nothing here decides what police do: it only keeps the body and answers "is this find anomalous?".

export const phaseOf = (body, t = now()) => (body.incapacitated ? "unconscious" : t < body.recoveringUntil ? "recovering" : "normal");

// ---- context: where is someone lying? --------------------------------------------------------------

// private | public | commercial | restricted. The building's kind gives a default and a template may mark
// rooms (`zones`, relative to the building) that differ; open ground is public.
export function contextAt(x, y) {
  const est = establishmentAt(x, y);
  if (!est) return "public";
  const ec = est.getComponent("EstablishmentComponent");
  const rx = x - ec.bounds.x;
  const ry = y - ec.bounds.y;
  const zone = establishmentTemplates[ec.template]?.zones?.find((z) => rx >= z.x && rx <= z.x + z.w && ry >= z.y && ry <= z.y + z.h);
  return zone?.context ?? nonLethal.kindContext[ec.kind] ?? "commercial";
}

export function unconsciousNear(x, y, radius) {
  return entityManager().world.filter((e) => {
    const body = e.getComponent("BodyComponent");
    const p = e.getComponent("Position");
    return !!body?.unconscious && !body.dead && !!p && dist(p.x, p.y, x, y) <= radius;
  });
}

// Is finding this person like this a reason to call it in? Decided by where they lie, plus how many
// there are: one person asleep at home is nothing, two or three together is not.
export function assessFind(subject) {
  const p = subject.getComponent("Position");
  const context = contextAt(p.x, p.y);
  const near = unconsciousNear(p.x, p.y, nonLethal.multiple.radius).length;
  const policeVictim = subject.getComponent("ActorComponent")?.faction === "police";
  const suspicious = policeVictim || nonLethal.contexts[context].suspicious || near >= nonLethal.multiple.suspiciousAt;
  const severity = policeVictim ? nonLethal.policeVictimSeverity : Math.min(1, nonLethal.discoverySeverity + Math.max(0, near - 1) * nonLethal.multiple.extraSeverity);
  return { context, suspicious, severity, count: near };
}

// ---- the state machine -------------------------------------------------------------------------------

// Puts someone to sleep. `cause` names the entry in NonLethal.js (dart | taser); `region` is where it hit.
// An unlawful attack is an `assault` for anyone who sees it (an unconscious victim sees nothing, so they
// cannot name their attacker when they come round).
export function knockOut(target, shooter, cause, { region = "torso" } = {}) {
  const body = target.getComponent("BodyComponent");
  const cfg = nonLethal[cause];
  // The player is never put out of action (AGENTS.md balance rule), and nobody is hit twice
  if (!body || !cfg || body.dead || body.incapacitated || target.hasComponent("PlayerComponent") || target.hasComponent("InputComponent")) return false;
  const t = now();
  const [lo, hi] = cfg.seconds ?? nonLethal.recovery.seconds;
  const seconds = randRange(lo, hi) * (cfg.regionScale?.[region] ?? 1);
  body.incapacitated = true;
  body.recoveringUntil = -999;
  body.unconscious = { at: t, until: t + seconds, cause, byId: shooter?.id ?? null, attended: 0 };
  body.lastDamagedAt = t;

  const move = target.getComponent("MoveComponent");
  if (move) {
    move.vx = move.vy = 0;
    move.intentX = move.intentY = 0;
  }
  stopMoving(target);
  const holder = target.getComponent("WeaponHolderComponent");
  if (holder) holder.raised = false;
  // An officer who drops lets go of the gun: it lies there with its ammunition to be picked up
  if (nonLethal.dropWeaponFactions.includes(target.getComponent("ActorComponent")?.faction)) dropWeapon(target);
  const aim = target.getComponent("AimComponent");
  if (aim) aim.wantsFire = aim.wantsMelee = false;
  const mind = target.getComponent("MindComponent");
  if (mind) {
    // Whatever they were in the middle of is dropped; the knowledge they already hold stays
    mind.state = "unconscious";
    mind.reaction = "carryOn";
    mind.handsUp = false;
    mind.goal = null;
    mind.gawk = null;
    mind.investigation = null;
    mind.callTimer = 0;
  }
  const task = target.getComponent("PoliceTaskComponent");
  if (task) task.engagedUntil = -999;

  emit(HeistEvents.KNOCKED_OUT, { targetId: target.id, shooterId: shooter?.id ?? null, cause });
  reportAssault(target, shooter, cfg);
  return true;
}

// An unlawful non-lethal attack is an `assault` for anyone who sees it
function reportAssault(target, shooter, cfg, verb = "knocked out") {
  const actor = target.getComponent("ActorComponent");
  const pos = target.getComponent("Position");
  if (shooter && actor && shooter !== target && !isLawfulHarm(shooter, target)) {
    emit(HeistEvents.CRIME, {
      type: "assault",
      x: pos.x,
      y: pos.y,
      perpetratorId: shooter.id,
      victimId: target.id,
      establishmentId: null,
      severity: cfg.witnessSeverity,
      alarmRadius: cfg.alarmRadius,
    });
  }
  if (shooter?.hasComponent("PlayerComponent") && actor) log(`${actor.name} ${verb}`, "combat");
}

// A dart that applies a timed status (Status.js) instead of putting the target out: the same silent, same assault
// to anyone who sees it. Returns whether it took (not the player, not someone dead or already out cold).
export function dartStatus(target, shooter, cause, status) {
  if (!applyStatus(target, status, shooter?.id ?? null)) return false;
  reportAssault(target, shooter, nonLethal[cause], status === "berserk" ? "went berserk" : `hit by ${status}`);
  return true;
}

// Brings someone round: unconscious -> recovering. `by` is whoever woke them (an officer), null when
// they came round on their own. Everything that was about them being out is forgotten.
export function wake(target, by = null) {
  const body = target.getComponent("BodyComponent");
  if (!body?.unconscious || body.dead) return false;
  const t = now();
  body.incapacitated = false;
  body.unconscious = null;
  body.recoveringUntil = t + nonLethal.recovery.recoveringSeconds;
  body.wokeAt = t;

  const mind = target.getComponent("MindComponent");
  if (mind) {
    // A dazed moment: they stand still, then carry on with their routine like anyone else (a fresh
    // "danger" stamp stops the panic reset from cutting the hold short)
    mind.state = "freeze";
    mind.reaction = "freeze";
    mind.since = t;
    mind.freezeUntil = t + nonLethal.recovery.recoveringSeconds;
    mind.lastDangerAt = t;
    mind.nextThink = t;
  }
  for (const e of entityManager().world) {
    const knowledge = e.getComponent("KnowledgeComponent");
    if (!knowledge) continue;
    knowledge.seenScenes?.delete(target.id); // knocked out again later, they are news again
    for (const f of knowledge.facts) {
      if (f.type === "unconscious" && f.subjectId === target.id) f.dismissed = true; // nobody calls in someone who is up
    }
  }
  for (const f of target.getComponent("KnowledgeComponent")?.facts ?? []) f.suspended = false;
  for (const e of openReports()) {
    const entry = e.getComponent("CrimeReportComponent").knownUnconscious.find((u) => u.id === target.id);
    if (entry) entry.wokenAt = t;
  }
  emit(HeistEvents.WOKE, { targetId: target.id, byId: by?.id ?? null });
  const name = target.getComponent("ActorComponent")?.name ?? "Someone";
  if (by) log(`${by.getComponent("ActorComponent")?.name ?? "Police"} woke ${name}`, "police");
  return true;
}
