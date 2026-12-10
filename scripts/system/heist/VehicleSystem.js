import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, getPlayer, nav, spawn, despawn, log, emit, isAlive, entityManager, svc } from "../utils/heist/world.js";
import { clamp, dist, angleDiff } from "../utils/heist/geometry.js";
import { applyDamage } from "../utils/heist/combat.js";
import { weapons } from "../../data/heist/Weapons.js";

const ACCEL = 300;
const BRAKE = 460;
const FRICTION = 130;
const STUCK_SECONDS = 2.5; // no progress toward the destination for this long = wedged
const REVERSE_SECONDS = 1.1;
const MAX_RECOVERIES = 2; // reverse attempts before the officers just get out

// Vehicles are ordinary entities. This system drives the player's car,
// runs police autopilot, applies damage effects and handles abandonment.
export class VehicleSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VehicleComponent", "Position"]);
  }

  update(dt) {
    const t = now();
    for (const car of [...this.entities]) {
      const v = car.getComponent("VehicleComponent");
      const pos = car.getComponent("Position");
      if (v.health <= 0 && !v.disabled) this.disable(car, v);
      let throttle = v.throttle;
      let steer = v.steer;
      let maxSpeed = 300 * (0.45 + 0.55 * clamp(v.health / v.maxHealth, 0, 1));

      if (v.kind === "police" && !v.driverId) {
        const auto = this.autopilot(car, v, pos, dt);
        throttle = auto.throttle;
        steer = auto.steer;
        maxSpeed = 215 * (v.speedMult ?? 1);
        if (auto.done) continue;
      } else if (!v.driverId) {
        throttle = 0;
        steer = 0;
      }
      if (v.disabled) {
        throttle = 0;
        maxSpeed = 0;
      }
      this.step(car, v, pos, dt, throttle, steer, maxSpeed);
      if (v.driverId) this.carryDriver(v, pos);
      this.updateInteractable(car, v);
      // Only a driven car hurts people (police cars never run over their own officers)
      if (Math.abs(v.speed) > 70 && v.driverId) this.runOver(car, v, pos, t);
    }
  }

  step(car, v, pos, dt, throttle, steer, maxSpeed) {
    if (throttle > 0) v.speed += (v.speed < 0 ? BRAKE : ACCEL) * throttle * dt;
    else if (throttle < 0) v.speed += (v.speed > 0 ? -BRAKE : -ACCEL * 0.6) * -throttle * dt;
    else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), FRICTION * dt);
    v.speed = clamp(v.speed, -maxSpeed * 0.45, maxSpeed);

    const grip = clamp(Math.abs(v.speed) / 110, 0, 1);
    v.angle += steer * 2.3 * grip * Math.sign(v.speed || 1) * dt;

    const dx = Math.cos(v.angle) * v.speed * dt;
    const dy = Math.sin(v.angle) * v.speed * dt;
    const moved = nav().moveCircle(pos.x, pos.y, dx, dy, v.radius);
    if (moved.hitX || moved.hitY) {
      const impact = Math.abs(v.speed);
      if (impact > 60) {
        v.health -= impact * 0.12;
        emit(HeistEvents.NOISE, { x: pos.x, y: pos.y, loudness: 260, kind: "crash", sourceId: v.driverId });
      }
      v.speed *= -0.25;
    }
    pos.x = moved.x;
    pos.y = moved.y;
  }

  carryDriver(v, pos) {
    const driver = entityManager().getEntityById(v.driverId);
    if (!driver) return;
    const dp = driver.getComponent("Position");
    dp.x = pos.x;
    dp.y = pos.y;
    if (v.disabled) this.exit(driver, entityManager().world.find((e) => e.getComponent("VehicleComponent") === v));
  }

  autopilot(car, v, pos, dt) {
    if (v.arrived && !v.leaving) return { throttle: 0, steer: 0, done: false };
    v.pathIndex ??= 0;
    let target = v.path[v.pathIndex];
    while (target && dist(pos.x, pos.y, target.x, target.y) < 36) {
      v.pathIndex++;
      target = v.path[v.pathIndex];
    }
    if (!target) {
      if (v.leaving) {
        despawn(car);
        return { throttle: 0, steer: 0, done: true };
      }
      v.arrived = true;
      v.speed = 0;
      this.unload(car, v, pos);
      return { throttle: 0, steer: 0, done: false };
    }
    const t = now();
    const want = Math.atan2(target.y - pos.y, target.x - pos.x);
    const diff = angleDiff(v.angle, want);
    // Wedged against a building: back out a couple of times, then give up and let
    // the officers walk the rest rather than sit in the car
    if (t < (v.reverseUntil ?? 0)) return { throttle: -1, steer: -clamp(diff * 2.5, -1, 1), done: false };
    const last = v.path[v.path.length - 1];
    const left = dist(pos.x, pos.y, last.x, last.y);
    if (!v.progress || left < v.progress.best - 15) v.progress = { best: left, at: t };
    else if (t - v.progress.at > STUCK_SECONDS) {
      v.recoveries = (v.recoveries ?? 0) + 1;
      v.progress = { best: left, at: t };
      if (v.recoveries <= MAX_RECOVERIES) v.reverseUntil = t + REVERSE_SECONDS;
      else if (v.leaving) {
        despawn(car);
        return { throttle: 0, steer: 0, done: true };
      } else {
        v.arrived = true;
        v.speed = 0;
        this.unload(car, v, pos);
        return { throttle: 0, steer: 0, done: false };
      }
    }
    return { throttle: Math.abs(diff) > 1.1 ? 0.25 : 1, steer: clamp(diff * 2.5, -1, 1), done: false };
  }

  // Officers step out of the car at the scene
  unload(car, v, pos) {
    const report = v.reportId ? entityManager().getEntityById(v.reportId) : null;
    const rc = report?.getComponent("CrimeReportComponent");
    log(`Unit ${v.unit ?? ""} on scene`, "police");
    v.cargo.forEach((spec, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const ox = Math.cos(v.angle + (Math.PI / 2) * side) * (30 + i * 8);
      const oy = Math.sin(v.angle + (Math.PI / 2) * side) * (30 + i * 8);
      const free = nav().nearestFree(pos.x + ox, pos.y + oy) ?? { x: pos.x, y: pos.y };
      const def = weapons[spec.weaponId];
      spawn(
        "officer",
        {
          Position: { x: free.x, y: free.y },
          ActorComponent: { role: "officer", faction: "police", name: `OFFICER ${v.unit ?? ""}-${i + 1}`, radius: 9 },
          WeaponHolderComponent: { weaponId: spec.weaponId, mag: def.magSize, reserve: 99 },
          // Deliberately slower than the player (walk 112, run 185) so you can outmanoeuvre them
          MoveComponent: { speed: 66 * (1 + (spec.speed - 1) * 0.4), runMult: 1.45 },
          AimComponent: { spreadMult: 2.1 },
          PoliceTaskComponent: { reportId: v.reportId, carId: car.id, mode: "investigate" },
        },
      );
    });
    v.cargo = [];
    if (rc) rc.unitsOnScene = (rc.unitsOnScene ?? 0) + 1;
  }

  runOver(car, v, pos, t) {
    const driver = v.driverId ? entityManager().getEntityById(v.driverId) : null;
    for (const e of entityManager().world) {
      if (!e.hasComponent("BodyComponent") || e.id === v.driverId || !isAlive(e)) continue;
      const ep = e.getComponent("Position");
      if (dist(ep.x, ep.y, pos.x, pos.y) > v.radius + 10) continue;
      if (t - (e.lastRunOverAt ?? -9) < 0.6) continue;
      e.lastRunOverAt = t;
      applyDamage(e, driver, "torso", Math.abs(v.speed) * 0.28);
    }
  }

  disable(car, v) {
    v.disabled = true;
    log("Vehicle disabled", "combat");
  }

  updateInteractable(car, v) {
    const inter = car.getComponent("InteractableComponent");
    if (!inter || v.kind === "police") return;
    inter.enabled = !v.driverId && !v.disabled;
    inter.prompt = v.locked ? "BREAK INTO VEHICLE" : "ENTER VEHICLE";
    inter.holdTime = v.locked ? 2 : 0;
  }

  enter(player, car) {
    const v = car.getComponent("VehicleComponent");
    if (v.driverId || v.disabled) return;
    const t = now();
    const pp = car.getComponent("Position");
    if (v.locked) {
      emit(HeistEvents.NOISE, { x: pp.x, y: pp.y, loudness: 240, kind: "glass", sourceId: player.id });
      v.locked = false;
    }
    if (!v.stolen) {
      v.stolen = true;
      emit(HeistEvents.CRIME, {
        type: "theft_vehicle",
        x: pp.x,
        y: pp.y,
        perpetratorId: player.id,
        victimId: null,
        vehicleId: car.id,
        severity: 0.6,
      });
    }
    v.driverId = player.id;
    v.abandonedAt = null;
    player.getComponent("MoveComponent").frozen = true;
    player.getComponent("AppearanceComponent").vehicleId = car.id;
    const sprite = player.getComponent("SpriteComponent").sprite;
    // alpha, not visible: Phaser stops updating transforms of invisible sprites,
    // which would freeze the camera's follow target
    if (sprite) sprite.alpha = 0;
    const carSprite = car.getComponent("SpriteComponent")?.sprite;
    if (carSprite) game.camera.follow(carSprite, Phaser.Camera.FOLLOW_LOCKON, 0.14, 0.14);
    const holder = player.getComponent("WeaponHolderComponent");
    holder.raised = false;
    player.getComponent("PlayerComponent").inVehicle = car.id;
    log("Entered vehicle", "info");
  }

  exit(player, car) {
    if (!car) return;
    const v = car.getComponent("VehicleComponent");
    const cp = car.getComponent("Position");
    const pp = player.getComponent("Position");
    const side = [Math.PI / 2, -Math.PI / 2, Math.PI];
    let spot = null;
    for (const s of side) {
      const x = cp.x + Math.cos(v.angle + s) * 34;
      const y = cp.y + Math.sin(v.angle + s) * 34;
      if (!nav().circleBlocked(x, y, 9)) {
        spot = { x, y };
        break;
      }
    }
    spot ??= nav().nearestFree(cp.x, cp.y) ?? cp;
    pp.x = spot.x;
    pp.y = spot.y;
    v.driverId = null;
    v.throttle = 0;
    v.steer = 0;
    v.abandonedAt = now();
    player.getComponent("MoveComponent").frozen = false;
    player.getComponent("AppearanceComponent").vehicleId = null;
    const sprite = player.getComponent("SpriteComponent").sprite;
    if (sprite) {
      sprite.alpha = 1;
      game.camera.follow(sprite, Phaser.Camera.FOLLOW_LOCKON, 0.14, 0.14);
    }
    player.getComponent("PlayerComponent").inVehicle = null;
    log("Left vehicle", "info");
  }
}
