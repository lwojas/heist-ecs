import { bodyRegions } from "../../../data/heist/Weapons.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { heatGain } from "../../../data/heist/Wanted.js";
import { now, emit, log, spawn, entityManager } from "./world.js";
import { addHeat } from "./reports.js";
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
// police, and the CCTV/vehicle shells) goes through here.
export function applyDamage(target, shooter, region, rawDamage) {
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
  emit(HeistEvents.HIT, { targetId: target.id, shooterId: shooter?.id ?? null, region, damage: amount });

  const shooterActor = shooter?.getComponent("ActorComponent");
  const playerShooter = shooterActor?.faction === "player";
  const police = actor?.faction === "police";
  if (playerShooter && police) {
    addHeat(heatGain.shotAtPolice);
    const task = target.getComponent("PoliceTaskComponent");
    if (task) {
      task.ident = 1;
      task.identified = true;
      task.lastSeenPlayerAt = t;
    }
  }
  if (playerShooter && actor && actor.faction !== "player") {
    const pos = target.getComponent("Position");
    emit(HeistEvents.CRIME, {
      type: health.health <= 0 ? "murder" : "violence",
      x: pos.x,
      y: pos.y,
      perpetratorId: shooter.id,
      victimId: target.id,
      establishmentId: null,
      severity: health.health <= 0 ? 1 : 0.85,
    });
  }
  if (health.health <= 0) kill(target, shooter);
}

export function kill(target, shooter) {
  const body = target.getComponent("BodyComponent");
  const actor = target.getComponent("ActorComponent");
  if (body) body.dead = true;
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
  emit(HeistEvents.KILLED, { targetId: target.id, shooterId: shooter?.id ?? null });

  if (target.hasComponent("PlayerComponent")) {
    endRun("dead", "SHOT DEAD");
    return;
  }
  const playerShooter = shooter?.getComponent("ActorComponent")?.faction === "player";
  if (playerShooter && actor) {
    log(`${actor.name} killed`, "combat");
    addHeat(actor.faction === "police" ? heatGain.killedPolice : heatGain.killedCivilian);
  }
}
