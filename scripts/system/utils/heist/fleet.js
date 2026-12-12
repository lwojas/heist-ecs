import { policeConfig } from "../../../data/heist/Police.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { nav, svc, spawn, entityManager } from "./world.js";
import { dist, angleDiff, angleTo } from "./geometry.js";
import { pick } from "./rng.js";

// Police cars: routing, patrol legs and the trip to and from the station.
// The cars themselves are driven by VehicleSystem's autopilot.

export const findStation = () => entityManager().world.find((e) => e.hasComponent("PoliceStationComponent"));
export const findCommand = () => entityManager().world.find((e) => e.hasComponent("PoliceCommandComponent"));

// Points along the road centrelines that patrols cruise between
export function roadWaypoints() {
  const city = svc("City");
  if (city.patrolPoints) return city.patrolPoints;
  const points = [];
  for (const r of city.layout.roads) {
    const horizontal = r.axis === "h";
    const length = horizontal ? r.w : r.h;
    for (let s = 200; s < length - 100; s += 300) {
      const p = nav().nearestFree(horizontal ? r.x + s : r.x + r.w / 2, horizontal ? r.y + r.h / 2 : r.y + s, true);
      if (p) points.push({ ...p, heading: horizontal ? 0 : Math.PI / 2 });
    }
  }
  city.patrolPoints = points;
  return points;
}

// Aim a car at a point by road. Sets the path only; the autopilot does the driving.
export function routeCar(car, x, y) {
  const v = car.getComponent("VehicleComponent");
  const pos = car.getComponent("Position");
  const road = nav().nearestFree(x, y, true) ?? { x, y };
  v.path = nav().findPath(pos.x, pos.y, road.x, road.y, { roadOnly: true, radius: 14 });
  v.pathIndex = 0;
  // Re-aiming at roughly the same place must not reset the stuck detector
  if (!v.aim || dist(v.aim.x, v.aim.y, x, y) > 100) {
    v.progress = null;
    v.kTurns = 0;
  }
  v.aim = { x, y };
  v.arrived = false;
}

// Cruising stays on the road centrelines: out to the nearest one, along it, round the
// junction onto the next. Long diagonal paths cut corners into kerbs.
export function patrolLeg(car) {
  const city = svc("City");
  const v = car.getComponent("VehicleComponent");
  const pos = car.getComponent("Position");
  const roads = city.layout.roads.map((r) => ({ ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }));
  const roadOf = (p) =>
    roads.reduce((best, r) => {
      const d = r.axis === "h" ? Math.abs(p.y - r.cy) : Math.abs(p.x - r.cx);
      return d < best.d ? { r, d } : best;
    }, { r: roads[0], d: Infinity }).r;
  const here = roadOf(pos);
  // Prefer somewhere ahead: a U-turn at speed ends in a kerb
  const far = roadWaypoints().filter((p) => dist(pos.x, pos.y, p.x, p.y) > 300);
  const ahead = far.filter((p) => Math.abs(angleDiff(v.angle, angleTo(pos.x, pos.y, p.x, p.y))) < 1.2);
  const goal = pick(ahead.length ? ahead : far.length ? far : roadWaypoints());
  const there = roadOf(goal);
  const onRoad = (r, p) => (r.axis === "h" ? { x: p.x, y: r.cy } : { x: r.cx, y: p.y });
  const path = [];
  if (here === there) path.push(onRoad(here, goal));
  else if (here.axis !== there.axis) {
    const h = here.axis === "h" ? here : there;
    const vr = here.axis === "h" ? there : here;
    path.push(onRoad(here, { x: vr.cx, y: h.cy }), onRoad(there, goal));
  } else {
    // parallel roads: go across on the nearest cross street
    const cross = roads.find((r) => r.axis !== here.axis);
    const mid = here.axis === "h" ? { x: cross.cx, y: here.cy } : { x: here.cx, y: cross.cy };
    path.push(mid, here.axis === "h" ? { x: cross.cx, y: there.cy } : { x: there.cx, y: cross.cy }, onRoad(there, goal));
  }
  v.path = path;
  v.pathIndex = 0;
  v.aim = path[path.length - 1];
  v.progress = null;
  v.kTurns = 0;
  v.arrived = false;
}

// Back to cruising the streets with whoever is still aboard
export function resumePatrol(car) {
  const v = car.getComponent("VehicleComponent");
  v.reportId = null;
  v.patrol = true;
  v.leaving = false;
  v.keepChasing = false;
  patrolLeg(car);
}

export function sendCarHome(car) {
  const v = car.getComponent("VehicleComponent");
  const g = svc("City").police.garage;
  v.reportId = null;
  v.patrol = false;
  v.keepChasing = false;
  routeCar(car, g.x, g.y);
  v.leaving = true;
}

// Cars that belong to the station go back to it; baseline cars go back to the streets
export function standDownCar(car) {
  const v = car.getComponent("VehicleComponent");
  if (v.origin === "station") sendCarHome(car);
  else resumePatrol(car);
}

// Reaching the garage returns the car (and its officers) to the pool
export function receiveAtStation(v) {
  const station = findStation()?.getComponent("PoliceStationComponent");
  if (station && v.origin === "station") station.cars = Math.min(station.capacity, station.cars + 1);
}

// Builds a police car from nothing at the given spot. `cfg` supplies weapon/speed/officers.
export function spawnPoliceCar({ x, y, angle, officers, weapon, speed = 1, origin, reportId = null, patrol = false, unit }) {
  const cargo = [];
  for (let i = 0; i < officers; i++) cargo.push({ weaponId: weapon, speed, magSize: weapons[weapon].magSize });
  const id = `unit_${unit}`;
  spawn(
    "vehicle",
    {
      Position: { x, y },
      SpriteComponent: { spriteKey: "car_police", layer: "fg1" },
      VehicleComponent: { kind: "police", health: 220, angle, cargo, reportId, color: 0, unit, speedMult: speed, origin, patrol },
      InteractableComponent: { enabled: false },
    },
    id,
  );
  return entityManager().getEntityById(id);
}

let unitCounter = 0;
export const nextUnitNumber = () => ++unitCounter;
