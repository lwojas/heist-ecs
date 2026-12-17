import { bodyRegions } from "../../../data/heist/Weapons.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { now, emit, log, spawn, entityManager } from "./world.js";
import { isLawfulHarm } from "./law.js";
import { isBerserk } from "./berserk.js";
import { statusOf } from "./status.js";
import { runConfig } from "../../../data/heist/RunConfig.js";

export function getRun() {
  return entityManager().getEntityById("run");
}

export function endRun(status, reason) {
  const run = getRun()?.getComponent("RunStateComponent");
  if (!run || run.status !== "playing") return;
  run.status = status;
  run.reason = reason;
  emit(HeistEvents.GAME_OVER, { status, reason });
}

export function dropWeapon(entity) {
  const holder = entity.getComponent("WeaponHolderComponent");
  if (!holder || !holder.weaponId) return;
  const pos = entity.getComponent("Position");
  spawn("pickup", {
    Position: { x: pos.x + 8, y: pos.y + 8 },
    PickupItemComponent: { item: { kind: "weapon", weaponId: holder.weaponId, ammo: holder.mag + holder.reserve } },
    InteractableComponent: { action: "pickup", prompt: `PICK UP ${holder.weaponId.toUpperCase()}`, range: 38 },
  });
  holder.weaponId = null;
  holder.raised = false;
  holder.mag = 0;
  holder.reserve = 0;
}

// Applies one hit to a body region. Everything that can be shot (player, NPCs,
// police, and the CCTV/vehicle shells) goes through here. `from` is where the harm came from when that
// is not the shooter (a bomb), so blood flies away from it.
export function applyDamage(target, shooter, region, rawDamage, from = null) {
  const body = target.getComponent("BodyComponent");
  const health = target.getComponent("HealthComponent");
  if (!health || (body && body.dead)) return;
  const actor = target.getComponent("ActorComponent");
  const t = now();

  let amount = rawDamage * (bodyRegions[region]?.mult ?? 1);
  if (body) {
    if (region === "torso" && body.armor > 0) {
      const absorbed = Math.min(body.armor, amount * 0.7);
      body.armor -= absorbed;
      amount -= absorbed;
    }
    body.damage[region] = (body.damage[region] ?? 0) + amount;
    body.lastDamagedAt = t;
    body.lastCombatAt = t;
    const def = bodyRegions[region];
    // The player is never slowed or disarmed by hits; only health matters for them
    const isPlayer = target.hasComponent("PlayerComponent");
    if (!isPlayer && region === "legs" && body.damage.legs >= def.limpAt && !body.legsHurt) {
      body.legsHurt = true;
      const move = target.getComponent("MoveComponent");
      if (move) move.speedFactor = 0.5;
    }
    if (!isPlayer && region === "hands" && body.damage.hands >= def.disarmAt && !body.handsDisabled) {
      body.handsDisabled = true;
      dropWeapon(target);
      if (actor) log(`${actor.name} dropped their weapon`, "combat");
    }
  }
  if (target.hasComponent("PlayerComponent")) {
    amount = Math.min(amount * runConfig.playerDamageScale, health.maxHealth * runConfig.playerMaxHitFraction);
  }
  health.health -= amount;
  emit(HeistEvents.HIT, { targetId: target.id, shooterId: shooter?.id ?? null, region, damage: amount, from });

  // Any actor's unlawful harm is a crime, whoever they are (see law.js)
  if (shooter && actor && shooter !== target && !isLawfulHarm(shooter, target)) {
    const pos = target.getComponent("Position");
    emit(HeistEvents.CRIME, {
      type: health.health <= 0 ? "murder" : "violence",
      x: pos.x,
      y: pos.y,
      perpetratorId: shooter.id,
      victimId: target.id,
      establishmentId: null,
      severity: health.health <= 0 ? 1 : 0.85,
      // Hurt by a blast: it is still the shooter's offence, but nobody can tell from the harm who did it
      blast: !!from,
    });
  }
  if (health.health <= 0) kill(target, shooter, from);
}

// A death nobody caused: no shooter, so no crime, no blame and no `killerFaction`. The body, its discovery and
// the investigation that follows are the ordinary ones. Used by the phone overload hack. Returns false if there
// was nothing to kill.
export function killUnattributed(target) {
  const health = target.getComponent("HealthComponent");
  const body = target.getComponent("BodyComponent");
  if (!health || !body || body.dead || target.hasComponent("PlayerComponent")) return false;
  health.health = 0;
  kill(target, null);
  return true;
}

export function kill(target, shooter, from = null) {
  const berserkId = statusOf(target, "berserk") ? target.id : shooter && isBerserk(shooter) ? shooter.id : null;
  const body = target.getComponent("BodyComponent");
  const actor = target.getComponent("ActorComponent");
  if (body) {
    body.dead = true;
    body.diedAt = now();
    body.killerFaction = shooter?.getComponent("ActorComponent")?.faction ?? null;
    body.killedById = shooter?.id ?? null;
    body.berserkId = berserkId;
  }
  const move = target.getComponent("MoveComponent");
  if (move) {
    move.vx = 0;
    move.vy = 0;
    move.intentX = 0;
    move.intentY = 0;
  }
  const mind = target.getComponent("MindComponent");
  if (mind) {
    mind.state = "dead";
    mind.handsUp = false;
  }
  const task = target.getComponent("PoliceTaskComponent");
  if (task) task.mode = "dead";
  dropWeapon(target);
  emit(HeistEvents.KILLED, { targetId: target.id, shooterId: shooter?.id ?? null, from });

  if (target.hasComponent("PlayerComponent")) {
    endRun("dead", "SHOT DEAD");
    return;
  }
  if (shooter?.hasComponent("PlayerComponent") && actor) log(`${actor.name} killed`, "combat");
}
