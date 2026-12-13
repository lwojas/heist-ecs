import { policeConfig } from "../../../data/heist/Police.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { nav, svc, spawn, despawn, entityManager } from "./world.js";
import { dist, angleDiff, angleTo } from "./geometry.js";
import { random } from "./rng.js";
import { roadRoute, patrolPoints } from "./roadGraph.js";

// Police cars: routing, patrol legs and the trip to and from the station.
// The cars themselves are driven by VehicleSystem's autopilot.

// Police.js numbers with the current map's overrides (a bigger city has more patrols)
export function policeSettings() {
  const city = svc("City");
  return { ...policeConfig.baseline, ...(city.police?.baseline ?? {}), stationCars: city.police?.stationCars ?? policeConfig.station.cars };
}

export const findStation = () => entityManager().world.find((e) => e.hasComponent("PoliceStationComponent"));
export const findCommand = () => entityManager().world.find((e) => e.hasComponent("PoliceCommandComponent"));

// Places patrols cruise between: junctions and the middle of long stretches of through roads
export function roadWaypoints() {
  const city = svc("City");
  return (city.patrolPoints ??= patrolPoints(city.layout.roads));
}

// Aim a car at a point by road. Sets the path only; the autopilot does the driving.
export function routeCar(car, x, y) {
  const v = car.getComponent("VehicleComponent");
  const pos = car.getComponent("Position");
  const roads = svc("City").layout.roads;
  // A moving car carries on the way it is pointing rather than turning round to start
  const heading = Math.abs(v.speed) > 25 ? v.angle : null;
  // carry on to the junction it is already driving to rather than reconsider it
  const commit = heading !== null ? v.path[v.pathIndex] ?? null : null;
  let path = roadRoute(roads, pos, { x, y }, { heading, commit, ...policeConfig.routing });
  if (!path.length) {
    const road = nav().nearestFree(x, y, true) ?? { x, y };
    path = nav().findPath(pos.x, pos.y, road.x, road.y, { roadOnly: true, radius: 14 });
  }
  v.path = path;
  v.pathIndex = 0;
  // Re-aiming at roughly the same place must not reset the stuck detector
  if (!v.aim || dist(v.aim.x, v.aim.y, x, y) > 100) {
    v.progress = null;
    v.kTurns = 0;
  }
  v.aim = { x, y };
  v.arrived = false;
}

// Cruising: a random through-road junction somewhere ahead, routed along the centrelines
export function patrolLeg(car) {
  const v = car.getComponent("VehicleComponent");
  const pos = car.getComponent("Position");
  const roads = svc("City").layout.roads;
  const far = roadWaypoints().filter((p) => dist(pos.x, pos.y, p.x, p.y) > 300);
  const goals = [...(far.length ? far : roadWaypoints())];
  const moving = Math.abs(v.speed) > 25;
  let path = [];
  for (let tries = 0; tries < 6 && goals.length; tries++) {
    const goal = goals.splice(Math.floor(random() * goals.length), 1)[0];
    path = roadRoute(roads, pos, goal, { heading: moving ? v.angle : null, ...policeConfig.routing });
    if (path.length) break;
  }
  v.path = path;
  v.pathIndex = 0;
  v.aim = path[path.length - 1] ?? null;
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

// What the crew of a car can see: all round close up, and ahead and to the sides further out.
// Cars carry their officers as cargo, not as entities, so this stands in for their eyes.
export function carCanSee(car, x, y) {
  const v = car.getComponent("VehicleComponent");
  if (!v || v.kind !== "police" || v.disabled || !v.cargo.length) return false;
  const pos = car.getComponent("Position");
  const d = dist(pos.x, pos.y, x, y);
  const w = policeConfig.witness;
  if (d > w.carSightRange) return false;
  if (d > 120 && Math.abs(angleDiff(v.angle, angleTo(pos.x, pos.y, x, y))) > w.carFov / 2) return false;
  return nav().lineClear(pos.x, pos.y, x, y);
}

// ---- getting into cars -------------------------------------------------------------
// Cars carry their officers as cargo and belong to nobody: any officer may take any parked police car.

// A police car an officer could get into: parked and stopped, undamaged, with room
export function isBoardable(car) {
  const v = car?.getComponent("VehicleComponent");
  return !!v && v.kind === "police" && !v.disabled && v.arrived && !v.leaving && !v.driverId && Math.abs(v.speed) < 15 && v.cargo.length < policeConfig.mounting.capacity;
}

export const boardableCars = () => entityManager().world.filter(isBoardable);

// What an officer is when they ride as cargo, so they step out of the car as themselves
function specOf(officer) {
  const task = officer.getComponent("PoliceTaskComponent");
  if (task.spec) return task.spec;
  const weaponId = officer.getComponent("WeaponHolderComponent")?.weaponId ?? policeConfig.baseline.weapon;
  return { weaponId, speed: 1, magSize: weapons[weaponId].magSize };
}

export function boardCar(officer, car, t) {
  const v = car.getComponent("VehicleComponent");
  const task = officer.getComponent("PoliceTaskComponent");
  v.cargo.push(specOf(officer));
  v.boardedAt ??= t;
  if (task.reportId && (task.mode === "hunt" || task.mode === "pursue")) v.boardReportId = task.reportId;
  despawn(officer);
}

// Officers who are working a scene (not hunting) and count the car they came in as theirs: it waits for them
const SCENE_MODES = ["investigate", "search", "question", "stand_down"];

// Cars with such crew: someone else going back to a car must not take these
export function crewedCarIds() {
  const ids = new Set();
  for (const e of entityManager().world) {
    const task = e.getComponent("PoliceTaskComponent");
    if (task?.carId && SCENE_MODES.includes(task.mode) && e.getComponent("BodyComponent") && !e.getComponent("BodyComponent").dead) ids.add(task.carId);
  }
  return ids;
}

export const isSceneMode = (mode) => SCENE_MODES.includes(mode);

// Where an officer going back to a car should go: their own if it is still parked, else the nearest parked
// one that has nobody still working a scene who would expect it
export function carToReturnTo(task, pos) {
  const own = task.carId ? entityManager().getEntityById(task.carId) : null;
  if (isBoardable(own)) return own;
  let best = null;
  let bestD = policeConfig.mounting.standDownRange;
  const crewed = crewedCarIds();
  for (const car of boardableCars()) {
    if (crewed.has(car.id)) continue;
    const p = car.getComponent("Position");
    const d = dist(pos.x, pos.y, p.x, p.y);
    if (d < bestD) {
      best = car;
      bestD = d;
    }
  }
  return best;
}
