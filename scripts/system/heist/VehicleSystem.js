import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, getPlayer, nav, spawn, despawn, log, emit, isAlive, entityManager } from "../utils/heist/world.js";
import { clamp, dist, angleDiff } from "../utils/heist/geometry.js";
import { applyDamage } from "../utils/heist/combat.js";
import { integrate, collideCars, collideWalls, circleVsCar, velocityAt } from "../utils/heist/carPhysics.js";
import { weapons } from "../../data/heist/Weapons.js";
import { policeConfig } from "../../data/heist/Police.js";
import { patrolLeg, receiveAtStation, policeSettings } from "../utils/heist/fleet.js";

const SUBSTEPS = 3; // physics steps per tick, so fast cars cannot tunnel through walls or each other
const CRASH_MIN = 40; // speed change (px/s) below which a bump does no damage
const CRASH_NOISE_GAP = 0.35; // seconds between crash sounds from one car
const PED_MASS = 80;
const STUCK_SECONDS = 2.5; // no progress toward the destination for this long = wedged
const REVERSE_SECONDS = 1.1;
const CORNER_RANGE = 190; // cars start braking this far from a sharp turn
const CORNER_SPEED = 55;
const MAX_K_TURNS = 2; // turn-arounds per route before the stuck logic takes over
const MAX_RECOVERIES = 2; // reverse attempts before the officers just get out

// Vehicles are ordinary entities. This system turns driver / autopilot input into
// car physics (utils/heist/carPhysics.js), applies crash damage, runs police
// autopilot and handles abandonment. Cars are rigid bodies; people on foot keep their
// own movement (MovementSystem) and are pushed out of cars here.
export class VehicleSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["VehicleComponent", "Position"]);
  }

  update(dt) {
    const bodies = [];
    for (const car of [...this.entities]) {
      const v = car.getComponent("VehicleComponent");
      const pos = car.getComponent("Position");
      if (v.health <= 0 && !v.disabled) this.disable(car, v);
      let throttle = v.throttle;
      let steer = v.steer;
      let maxSpeed = v.handling.maxSpeed * (0.45 + 0.55 * clamp(v.health / v.maxHealth, 0, 1));

      if (v.kind === "police" && !v.driverId) {
        const auto = this.autopilot(car, v, pos, dt);
        throttle = auto.throttle;
        steer = auto.steer;
        maxSpeed = Math.min(maxSpeed, v.patrol ? policeSettings().carPatrolSpeed : 215 * (v.speedMult ?? 1));
        if (auto.done) continue;
      } else if (!v.driverId) {
        throttle = 0;
        steer = 0;
        v.handbrake = false;
      }
      if (v.disabled) {
        throttle = 0;
        steer = 0;
        maxSpeed = 0;
      }
      bodies.push({ entity: car, x: pos.x, y: pos.y, v, input: { throttle, steer, maxSpeed } });
    }

    const h = dt / SUBSTEPS;
    const onCar = (a, b, dva, dvb) => {
      this.crash(a, dva, b.entity);
      this.crash(b, dvb, a.entity);
    };
    const onWall = (a, dv) => this.crash(a, dv, null);
    for (let i = 0; i < SUBSTEPS; i++) {
      for (const b of bodies) integrate(b, h, b.input);
      for (let a = 0; a < bodies.length; a++) {
        for (let c = a + 1; c < bodies.length; c++) {
          const A = bodies[a];
          const B = bodies[c];
          if (Math.hypot(A.x - B.x, A.y - B.y) < A.v.radius + B.v.radius) collideCars(A, B, onCar);
        }
        collideWalls(bodies[a], nav(), onWall);
      }
    }
    for (const b of bodies) {
      const pos = b.entity.getComponent("Position");
      pos.x = b.x;
      pos.y = b.y;
      if (!b.v.driverId) continue;
      this.carryDriver(b.v, pos);
    }
    this.shoveWalkers(bodies);
    for (const b of bodies) this.updateInteractable(b.entity, b.v);
  }

  stop(car) {
    const v = car.getComponent("VehicleComponent");
    v.vx = v.vy = v.spin = v.speed = 0;
  }

  // A crash felt by one car: `dv` is how much its velocity changed
  crash(body, dv, other) {
    const v = body.v;
    if (dv < CRASH_MIN) return;
    v.health -= dv * v.handling.toughness * (other ? 0.8 : 1.2);
    const t = now();
    if (t - (v.lastCrashAt ?? -9) < CRASH_NOISE_GAP) return;
    v.lastCrashAt = t;
    emit(HeistEvents.NOISE, { x: body.x, y: body.y, loudness: 260, kind: "crash", sourceId: v.driverId });
  }

  // People on foot are not rigid bodies: anyone inside a car is pushed out of it
  // (so nobody can stand on or get pinned by a car), and a moving car throws them
  // forward and hurts them if it is being driven.
  shoveWalkers(bodies) {
    if (!bodies.length) return;
    for (const e of entityManager().world) {
      if (!e.hasComponent("ActorComponent") || !e.hasComponent("MoveComponent") || !isAlive(e)) continue;
      if (e.getComponent("AppearanceComponent")?.vehicleId) continue;
      const ep = e.getComponent("Position");
      const r = e.getComponent("ActorComponent").radius;
      for (const b of bodies) {
        if (Math.hypot(ep.x - b.x, ep.y - b.y) > b.v.radius + r) continue;
        const hit = circleVsCar(b, ep.x, ep.y, r);
        if (!hit) continue;
        const nx = ep.x + hit.nx * (hit.depth + 0.5);
        const ny = ep.y + hit.ny * (hit.depth + 0.5);
        if (!nav().circleBlocked(nx, ny, r)) {
          ep.x = nx;
          ep.y = ny;
        }
        const car = velocityAt(b, hit.cx, hit.cy);
        const move = e.getComponent("MoveComponent");
        const carAlong = car.x * hit.nx + car.y * hit.ny; // how fast the car itself is moving into them
        const closing = carAlong - (move.vx * hit.nx + move.vy * hit.ny);
        if (carAlong <= 0 || closing <= 0) continue; // a person walking into a parked car does not move it
        // Momentum: the person takes the car's speed along the contact, the car loses a little
        const have = move.knockX * hit.nx + move.knockY * hit.ny;
        const add = Math.max(0, carAlong - have);
        move.knockX += hit.nx * add;
        move.knockY += hit.ny * add;
        const loss = (PED_MASS / b.v.handling.mass) * carAlong;
        b.v.vx -= hit.nx * loss;
        b.v.vy -= hit.ny * loss;
        this.hitPedestrian(b.entity, e, closing);
      }
    }
  }

  // A driven car hurts whoever it hits; police cars on autopilot never hurt officers
  hitPedestrian(car, ped, impact) {
    const v = car.getComponent("VehicleComponent");
    if (!v.driverId || impact < 70 || !ped.hasComponent("BodyComponent")) return;
    if (ped.id === v.driverId) return;
    const t = now();
    if (t - (ped.lastRunOverAt ?? -9) < 0.6) return;
    ped.lastRunOverAt = t;
    applyDamage(ped, entityManager().getEntityById(v.driverId), "torso", impact * 0.28);
  }

  nearOtherCar(car, x, y, r) {
    return this.entities.some((e) => {
      if (e === car) return false;
      const p = e.getComponent("Position");
      return dist(x, y, p.x, p.y) < r + e.getComponent("VehicleComponent").radius;
    });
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
    while (target && dist(pos.x, pos.y, target.x, target.y) < this.reach(v, pos, target)) {
      v.pathIndex++;
      target = v.path[v.pathIndex];
    }
    if (!target) {
      if (v.patrol) {
        patrolLeg(car);
        return { throttle: 0, steer: 0, done: false };
      }
      // The suspect is still driving: wait for command to aim the car at the next fix
      if (v.keepChasing) return { throttle: 0, steer: 0, done: false };
      if (v.leaving) {
        this.retire(car, v);
        return { throttle: 0, steer: 0, done: true };
      }
      v.arrived = true;
      this.stop(car);
      this.unload(car, v, pos);
      return { throttle: 0, steer: 0, done: false };
    }
    const t = now();
    const want = this.avoidCars(car, v, pos, Math.atan2(target.y - pos.y, target.x - pos.x));
    const diff = angleDiff(v.angle, want);
    // Wedged against a building: back out a couple of times, then give up and let
    // the officers walk the rest rather than sit in the car
    // Pointing the wrong way and nearly stopped: back out turning rather than creep round on the spot
    if (Math.abs(diff) > 2.2 && Math.abs(v.speed) < 40 && t >= (v.reverseUntil ?? 0) + 1 && (v.kTurns ?? 0) < MAX_K_TURNS) {
      v.kTurns = (v.kTurns ?? 0) + 1;
      v.reverseUntil = t + REVERSE_SECONDS;
    }
    if (t < (v.reverseUntil ?? 0)) return { throttle: -1, steer: -clamp(diff * 2.5, -1, 1), done: false };
    // Progress is the route left to drive, which falls as the car follows it round a corner
    // (the straight-line distance to the end does not: a route may head away before it turns back)
    let left = dist(pos.x, pos.y, target.x, target.y);
    for (let i = v.pathIndex; i + 1 < v.path.length; i++) left += dist(v.path[i].x, v.path[i].y, v.path[i + 1].x, v.path[i + 1].y);
    if (!v.progress || left < v.progress.best - 15) v.progress = { best: left, at: t };
    else if (t - v.progress.at > STUCK_SECONDS) {
      v.recoveries = (v.recoveries ?? 0) + 1;
      v.progress = { best: left, at: t };
      if (v.recoveries <= MAX_RECOVERIES || v.patrol) {
        v.reverseUntil = t + REVERSE_SECONDS * (v.patrol ? 2 : 1);
        // A patrol has nowhere it must be: after a couple of tries it picks another street
        if (v.patrol && v.recoveries > MAX_RECOVERIES) patrolLeg(car);
      } else if (v.leaving) {
        this.retire(car, v);
        return { throttle: 0, steer: 0, done: true };
      } else {
        v.arrived = true;
        this.stop(car);
        this.unload(car, v, pos);
        return { throttle: 0, steer: 0, done: false };
      }
    }
    // Heading error steers, the yaw rate damps it so the car does not weave
    const steer = clamp(diff * 2 - v.spin * 0.35, -1, 1);
    let throttle = Math.abs(diff) > 1.1 ? 0.25 : clamp(1.4 - Math.abs(diff), 0.4, 1);
    // Pointing well off the target at speed: slow down to turn instead of arcing wide
    if (Math.abs(diff) > 0.8 && v.speed > 60) throttle = -0.5;
    // Brake for a corner instead of putting the car into the kerb: the sharper, the slower
    const turn = this.turnAt(pos, target, v.path[v.pathIndex + 1]);
    if (turn > 0.5 && dist(pos.x, pos.y, target.x, target.y) < CORNER_RANGE) {
      const limit = turn > 1.2 ? CORNER_SPEED : CORNER_SPEED * 1.6;
      if (v.speed > limit) throttle = -0.6;
    }
    return { throttle, steer, done: false };
  }

  // How sharply the route turns at `target` (0 straight on, ~1.57 a right angle)
  turnAt(pos, target, next) {
    if (!next) return 0;
    return Math.abs(angleDiff(Math.atan2(target.y - pos.y, target.x - pos.x), Math.atan2(next.y - target.y, next.x - target.x)));
  }

  // How close counts as having reached a waypoint: a turn starts a little early so the car
  // swings round inside the junction instead of overshooting its far side
  reach(v, pos, target) {
    const next = v.path[v.pathIndex + 1];
    return clamp(36 + this.turnAt(pos, target, next) * 22, 36, 66);
  }

  // Steer wide of any other car sitting in the way, to the side it is not on
  avoidCars(car, v, pos, want) {
    let bias = 0;
    const look = v.patrol ? 170 : 120; // cruising patrols look further ahead for parked cars on the road
    for (const e of entityManager().world) {
      const ov = e !== car && e.getComponent("VehicleComponent");
      if (!ov) continue;
      const op = e.getComponent("Position");
      const d = dist(pos.x, pos.y, op.x, op.y);
      if (d > look) continue;
      const rel = angleDiff(want, Math.atan2(op.y - pos.y, op.x - pos.x));
      // clearance needed to the side shrinks with distance, so only react to what we would clip
      if (Math.abs(rel) < Math.asin(Math.min(1, (v.handling.width * 2 + 10) / Math.max(d, 1)))) {
        bias += (rel > 0 ? -1 : 1) * (1 - d / look);
      }
    }
    return want + clamp(bias, -1, 1) * 0.6;
  }

  // A car back at the station goes back into the pool
  retire(car, v) {
    receiveAtStation(v);
    despawn(car);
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
          PoliceTaskComponent: { reportId: v.reportId, carId: car.id, mode: "investigate", origin: v.origin, spec, home: { x: free.x, y: free.y, radius: 120 }, mountLockUntil: now() + policeConfig.mounting.lockSeconds },
        },
      );
    });
    v.cargo = [];
    if (rc) rc.unitsOnScene = (rc.unitsOnScene ?? 0) + 1;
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
    const sideReach = v.handling.width / 2 + 19;
    const rearReach = v.handling.length / 2 + 18;
    const side = [[Math.PI / 2, sideReach], [-Math.PI / 2, sideReach], [Math.PI, rearReach]];
    let spot = null;
    for (const [s, reach] of side) {
      const x = cp.x + Math.cos(v.angle + s) * reach;
      const y = cp.y + Math.sin(v.angle + s) * reach;
      if (!nav().circleBlocked(x, y, 9) && !this.nearOtherCar(car, x, y, 9)) {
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
