import { System } from "../System.js";
import { nav, svc, isAlive } from "../utils/heist/world.js";

const PED_KNOCK_DECAY = 6; // 1/s, how fast a shoved pedestrian recovers their own pace
const MAX_KNOCK = 260;
const PED_WALL_BOUNCE = 0;
const NEAR = 90; // pairs further apart than this can't touch

// Owns the Phaser Arcade world: every car and every actor on foot is a circle body.
// Per tick: copy Position in, integrate velocity, resolve car-vs-car and car-vs-
// pedestrian contacts (momentum is exchanged by Arcade), then slide the result
// against the NavGrid walls and write Position back.
// Pedestrians do not collide with each other, and a dead or driving actor has no body.
export class PhysicsSystem extends System {
  constructor(world) {
    super();
    this.world = world;
    // A system gets one live entity list, so take everything with a Position and sort it per tick
    this.entities = this.entityManager.registerSystem(this, ["Position"]);
  }

  // The Arcade body for a car (created on first use)
  bodyFor(car) {
    const v = car.getComponent("VehicleComponent");
    return this.world.bodyFor(car, { radius: v.radius, mass: v.mass, bounce: v.bounce });
  }

  walkerBody(e) {
    return this.world.bodyFor(e, { radius: e.getComponent("ActorComponent").radius, mass: 1, bounce: 0 });
  }

  update(dt) {
    const world = this.world;
    world.tick(dt);
    const active = new Set();
    const bodies = []; // [entity, body, kind]
    const cars = [];
    const walkers = [];
    for (const e of this.entities) {
      if (e.hasComponent("VehicleComponent")) cars.push(e);
      else if (e.hasComponent("ActorComponent") && e.hasComponent("MoveComponent")) walkers.push(e);
    }

    for (const car of cars) {
      const body = this.bodyFor(car);
      const pos = car.getComponent("Position");
      world.begin(body, pos.x, pos.y);
      body.pre = { x: body.velocity.x, y: body.velocity.y };
      bodies.push([car, body, "car"]);
      active.add(car);
    }

    for (const e of walkers) {
      const body = this.walkerBody(e);
      const driving = e.getComponent("AppearanceComponent")?.vehicleId;
      body.enable = isAlive(e) && !driving;
      active.add(e);
      if (!body.enable) continue;
      const move = e.getComponent("MoveComponent");
      const pos = e.getComponent("Position");
      // Own intended velocity plus whatever a car last threw at them
      body.velocity.set(move.vx + (move.knockX ?? 0), move.vy + (move.knockY ?? 0));
      world.begin(body, pos.x, pos.y);
      body.pre = { x: body.velocity.x, y: body.velocity.y };
      bodies.push([e, body, "walker"]);
    }

    const carBodies = bodies.filter((b) => b[2] === "car");
    const walkerBodies = bodies.filter((b) => b[2] === "walker");
    for (let i = 0; i < carBodies.length; i++) {
      for (let j = i + 1; j < carBodies.length; j++) this.contact(carBodies[i], carBodies[j]);
      for (const w of walkerBodies) this.contact(carBodies[i], w);
    }

    for (const [e, body, kind] of bodies) {
      const pos = e.getComponent("Position");
      const c = world.end(body);
      const radius = body.radius;
      const moved = nav().moveCircle(pos.x, pos.y, c.x - pos.x, c.y - pos.y, radius);
      if (moved.hitX || moved.hitY) this.hitWall(e, body, kind, moved);
      pos.x = moved.x;
      pos.y = moved.y;
      if (kind === "walker") this.settleWalker(e, dt);
    }

    // Entities that were despawned
    for (const e of [...world.proxies.keys()]) if (!active.has(e)) world.forget(e);
  }

  // One pair of bodies. Car vs car is plain Arcade: mass-weighted momentum exchange
  // with bounce. Car vs pedestrian only borrows Arcade's overlap separation (the car
  // is immovable for that call, so it pushes people aside rather than being stopped
  // by them); the shove a person receives is the car's velocity along the contact
  // normal, so they keep their own walking pace and never get pinned.
  contact([a, ba, ka], [b, bb, kb]) {
    if (Math.abs(ba.center.x - bb.center.x) > NEAR || Math.abs(ba.center.y - bb.center.y) > NEAR) return;
    const carVsWalker = ka === "car" && kb === "walker";
    ba.immovable = carVsWalker;
    this.world.collide(ba, bb, () => {
      const dx = bb.center.x - ba.center.x;
      const dy = bb.center.y - ba.center.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const impact = Math.max(0, (ba.pre.x - bb.pre.x) * nx + (ba.pre.y - bb.pre.y) * ny);
      const vehicles = svc("VehicleSystem");
      if (carVsWalker) {
        this.shove(b, nx, ny, ba.pre.x * nx + ba.pre.y * ny);
        vehicles.hitPedestrian(a, b, impact);
        return;
      }
      vehicles.onCarImpact(a, b, impact, nx, ny, ba.velocity.x - ba.pre.x, ba.velocity.y - ba.pre.y, true);
      vehicles.onCarImpact(b, a, impact, -nx, -ny, bb.velocity.x - bb.pre.x, bb.velocity.y - bb.pre.y, true);
    });
    ba.immovable = false;
  }

  // Raise a pedestrian's knock velocity along n up to the car's speed into them
  shove(walker, nx, ny, carSpeedAlongN) {
    const move = walker.getComponent("MoveComponent");
    const have = move.knockX * nx + move.knockY * ny;
    const add = Math.max(0, carSpeedAlongN - have);
    move.knockX += nx * add;
    move.knockY += ny * add;
  }

  // Static geometry: reflect the blocked velocity component
  hitWall(e, body, kind, moved) {
    const bounce = kind === "car" ? e.getComponent("VehicleComponent").bounce : PED_WALL_BOUNCE;
    const impact = Math.max(moved.hitX ? Math.abs(body.velocity.x) : 0, moved.hitY ? Math.abs(body.velocity.y) : 0);
    if (moved.hitX) body.velocity.x *= -bounce;
    if (moved.hitY) body.velocity.y *= -bounce;
    if (kind === "car") svc("VehicleSystem").onWallImpact(e, impact);
  }

  // Knock fades as the walker recovers their own pace
  settleWalker(e, dt) {
    const move = e.getComponent("MoveComponent");
    const fade = Math.exp(-PED_KNOCK_DECAY * dt);
    let kx = move.knockX * fade;
    let ky = move.knockY * fade;
    const k = Math.hypot(kx, ky);
    if (k > MAX_KNOCK) {
      kx *= MAX_KNOCK / k;
      ky *= MAX_KNOCK / k;
    }
    move.knockX = k < 1 ? 0 : kx;
    move.knockY = k < 1 ? 0 : ky;
  }
}
