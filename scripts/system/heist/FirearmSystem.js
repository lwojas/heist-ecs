import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { weapons, freeAimRegionOdds, SILENCER_NOISE_FACTOR } from "../../data/heist/Weapons.js";
import { now, nav, emit, entityManager, isAlive, log, svc } from "../utils/heist/world.js";
import { policeConfig } from "../../data/heist/Police.js";
import { damageTransformer } from "../utils/heist/power.js";
import { applyDamage } from "../utils/heist/combat.js";
import { isActive } from "../utils/heist/status.js";
import { knockOut, dartStatus } from "../utils/heist/nonlethal.js";
import { pointSegment, dist } from "../utils/heist/geometry.js";
import { random, pickWeighted } from "../utils/heist/rng.js";

// One firearm implementation for everyone: the player, armed staff and police
// all drive it through AimComponent.wantsFire + WeaponHolderComponent.
export class FirearmSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "WeaponHolderComponent",
      "AimComponent",
      "Position",
      "ActorComponent",
    ]);
  }

  update(dt) {
    const t = now();
    for (const shooter of this.entities) {
      const holder = shooter.getComponent("WeaponHolderComponent");
      const aim = shooter.getComponent("AimComponent");
      holder.cooldown = Math.max(0, holder.cooldown - dt);
      if (holder.reload > 0) {
        holder.reload -= dt;
        if (holder.reload <= 0) this.finishReload(holder);
      }
      const def = weapons[holder.weaponId];
      // Only the player needs a fresh click per shot; AI fire is paced by cooldown
      const isPlayer = shooter.hasComponent("PlayerComponent");
      const wants = aim.wantsFire && (def?.auto || !isPlayer || !aim.fireHeld);
      aim.fireHeld = aim.wantsFire;
      if (!def || def.melee || def.placed || !wants || !isAlive(shooter)) continue;
      if (shooter.getComponent("BodyComponent")?.handsDisabled) continue;
      if (holder.reload > 0 || holder.cooldown > 0) continue;
      if (holder.mag <= 0) {
        this.startReload(holder);
        continue;
      }
      this.fire(shooter, holder, aim, def, t);
    }
  }

  startReload(holder) {
    const def = weapons[holder.weaponId];
    if (!def || def.melee || def.placed || holder.reload > 0 || holder.reserve <= 0 || holder.mag >= def.magSize) return;
    holder.reload = def.reload;
  }

  finishReload(holder) {
    const def = weapons[holder.weaponId];
    if (!def) return;
    const need = def.magSize - holder.mag;
    const take = Math.min(need, holder.reserve);
    holder.mag += take;
    holder.reserve -= take;
  }

  fire(shooter, holder, aim, def, t) {
    holder.mag--;
    holder.cooldown = def.cooldown;
    // A dart gun or taser is a tool, not a drawn weapon: it does not make the holder "armed" to anyone watching
    if (!def.nonlethal) {
      holder.raised = true;
      holder.raisedUntil = t + 1.6;
    }
    const pos = shooter.getComponent("Position");
    const actor = shooter.getComponent("ActorComponent");
    const body = shooter.getComponent("BodyComponent");
    if (body) body.lastCombatAt = t;

    const precision = aim.forcedTargetId ? 0.25 : 1;
    // The muzzle is ahead of the shooter, but never on the far side of a wall they are standing against
    // (a weapon held to one side, like the dart gun in the right hand, has a `muzzle` offset from the body)
    const m = def.muzzle ?? { forward: 14, side: 0 };
    const reachX = pos.x + Math.cos(aim.angle) * m.forward - Math.sin(aim.angle) * m.side;
    const reachY = pos.y + Math.sin(aim.angle) * m.forward + Math.cos(aim.angle) * m.side;
    const muzzleClear = nav().lineClear(pos.x, pos.y, reachX, reachY);
    const muzzleX = muzzleClear ? reachX : pos.x;
    const muzzleY = muzzleClear ? reachY : pos.y;
    this.landed = false;
    for (let i = 0; i < def.pellets; i++) {
      const angle = aim.angle + (random() - 0.5) * 2 * def.spread * aim.spreadMult * precision;
      this.trace(shooter, muzzleX, muzzleY, angle, def, aim);
    }
    if (def.spendOnHit && !this.landed) holder.mag++; // a miss keeps the cartridge
    const loudness = def.noise * (holder.silenced ? SILENCER_NOISE_FACTOR : 1);
    emit(HeistEvents.SHOT, { shooterId: shooter.id, x: muzzleX, y: muzzleY, angle: aim.angle, weaponId: holder.weaponId, silenced: holder.silenced || !!def.nonlethal });
    // A dart makes no sound at all; a taser crackles (its own kind of noise, never heard as a gunshot)
    if (loudness > 0) emit(HeistEvents.NOISE, { x: pos.x, y: pos.y, loudness, kind: def.noiseKind ?? "gunshot", sourceId: shooter.id });
    if (def.nonlethal) emit(HeistEvents.AUDIO, { sound: `${def.nonlethal}_fire`, x: pos.x, y: pos.y, sourceId: shooter.id });
    void actor;
  }

  // Hitscan: walk the ray in short steps, stopping at walls and the first body
  trace(shooter, x, y, angle, def, aim) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let endX = x + dx * def.range;
    let endY = y + dy * def.range;
    // The ray ends where it enters a wall, so a body is hit only if it is near the open part of the ray.
    // A muzzle already inside a wall (shooter against it) fires from the shooter's own position.
    if (nav().isBlockedAt(x, y)) {
      const at = shooter.getComponent("Position");
      x = at.x;
      y = at.y;
    }
    const reach = nav().rayHit(x, y, dx, dy, def.range);
    endX = x + dx * reach;
    endY = y + dy * reach;
    const shooterIsPolice = shooter.getComponent("ActorComponent")?.faction === "police" && !isActive(shooter, "berserk"); // a berserk officer hits colleagues too
    let best = null;
    let bestT = Infinity;
    for (const e of entityManager().world) {
      if (e === shooter) continue;
      const hit = e.getComponent("HittableComponent");
      const actor = e.getComponent("ActorComponent");
      if (!hit && !actor) continue;
      // Police never hit each other or their own cars: the shot passes through (unless the one hit is berserk)
      if (shooterIsPolice && ((actor?.faction === "police" && !isActive(e, "berserk")) || e.getComponent("VehicleComponent")?.kind === "police")) continue;
      if (actor && !isAlive(e)) continue;
      if (hit?.kind === "light" && e.getComponent("LightSourceComponent").destroyed) continue; // shot out already: the bullet passes
      if (hit?.kind === "transformer" && e.getComponent("PowerSwitchComponent").destroyed) continue; // already wrecked: the bullet passes
      const ep = e.getComponent("Position");
      if (!ep) continue;
      // A driver is shielded by the car around them
      if (e.hasComponent("PlayerComponent") && e.getComponent("PlayerComponent").inVehicle) continue;
      const radius = (hit?.radius ?? actor.radius) + 2;
      const seg = pointSegment(ep.x, ep.y, x, y, endX, endY);
      if (seg.dist <= radius && seg.t < bestT) {
        bestT = seg.t;
        best = e;
      }
    }
    if (best) {
      const bp = best.getComponent("Position");
      const at = dist(x, y, endX, endY) * bestT;
      endX = x + dx * at;
      endY = y + dy * at;
      this.applyHit(shooter, best, def, aim);
      void bp;
    }
    emit("G_TRACER", { x1: x, y1: y, x2: endX, y2: endY, hit: !!best, style: def.nonlethal ?? null });
  }

  applyHit(shooter, target, def, aim) {
    const damage = def.damage * this.firepower(shooter);
    const hittable = target.getComponent("HittableComponent");
    if (target.hasComponent("ActorComponent")) {
      let region;
      if (aim.forcedTargetId === target.id && aim.forcedRegion && random() < 0.9) region = aim.forcedRegion;
      else region = pickWeighted(freeAimRegionOdds).region;
      if (def.status) this.landed = dartStatus(target, shooter, def.nonlethal, def.status) || this.landed;
      else if (def.nonlethal) this.landed = knockOut(target, shooter, def.nonlethal, { region }) || this.landed;
      else applyDamage(target, shooter, region, damage);
    } else if (def.nonlethal) {
      // a tool that puts people to sleep does nothing to cars, lights or cameras
    } else if (hittable?.kind === "vehicle") {
      const v = target.getComponent("VehicleComponent");
      v.health -= damage * 0.6;
      emit(HeistEvents.HIT, { targetId: target.id, shooterId: shooter.id, region: "vehicle", damage });
    } else if (hittable?.kind === "light") {
      svc("Illumination").destroy(target);
      emit(HeistEvents.AUDIO, { sound: "glass", x: target.getComponent("Position").x, y: target.getComponent("Position").y, sourceId: shooter.id });
      log("Light shot out", "combat");
    } else if (hittable?.kind === "transformer") {
      damageTransformer(target, damage, shooter.id);
      emit(HeistEvents.AUDIO, { sound: "spark", x: target.getComponent("Position").x, y: target.getComponent("Position").y, sourceId: shooter.id });
    } else if (hittable?.kind === "cctv") {
      const health = target.getComponent("HealthComponent");
      health.health -= damage;
      if (health.health <= 0) {
        target.getComponent("CCTVComponent").destroyed = true;
        log("CCTV camera destroyed", "combat");
      }
    }
  }

  // Police fire some weapons at reduced damage (data/heist/Police.js `firepower`)
  firepower(shooter) {
    if (shooter.getComponent("ActorComponent")?.faction !== "police") return 1;
    return policeConfig.firepower[shooter.getComponent("WeaponHolderComponent")?.weaponId] ?? 1;
  }
}
