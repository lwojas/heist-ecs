import { System } from "../System.js";
import { policeConfig } from "../../data/heist/Police.js";
import { now, isAlive, entityManager } from "../utils/heist/world.js";
import { isBoardable, boardableCars, standDownCar, isSceneMode } from "../utils/heist/fleet.js";
import { focusOf, dispatchCar } from "../utils/heist/dispatch.js";
import { dist } from "../utils/heist/geometry.js";

const cfg = policeConfig.mounting;
const THINK_INTERVAL = 0.4;
const BOARD_SECONDS = 1; // getting in and settling, counted against the car trip
const PATH_ON_FOOT = 1.15;

// Cars and officers are not bound to each other. In a hunt or pursuit an officer on foot takes a parked,
// empty police car if that is the quicker way to the suspect; the car drives off once the others heading
// for it have got in, and whoever is aboard steps out where it stops.
//
// This system only decides: it sets `boarding` on an officer (PoliceSystem does the walking and getting
// in) and sends a loaded car on its way. It never looks at the suspect itself, only where the incident
// says they are, and nothing here knows whether that suspect is in a vehicle or on foot: the same
// time comparison covers both. An officer who has just got out is locked out of mounting for a few
// seconds, so a suspect swapping between car and foot cannot make a squad flip between them.
export class PoliceMountSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["PoliceTaskComponent", "ActorComponent", "Position"]);
    this.nextThink = 0;
  }

  update() {
    const t = now();
    if (t < this.nextThink) return;
    this.nextThink = t + THINK_INTERVAL;
    const cars = boardableCars();
    for (const o of this.entities) {
      if (!isAlive(o)) continue;
      const task = o.getComponent("PoliceTaskComponent");
      if (task.boarding) {
        if (!isBoardable(entityManager().getEntityById(task.boarding))) task.boarding = null;
        continue;
      }
      if (cars.length && (task.mode === "hunt" || task.mode === "pursue") && t >= task.mountLockUntil) this.consider(o, task, cars, t);
    }
    this.departures(t);
  }

  // Is driving there quicker than running? Time on foot straight to the suspect, against the walk to the
  // car, getting in, and the drive from the car to where the suspect is.
  consider(o, task, cars, t) {
    const report = entityManager().getEntityById(task.reportId)?.getComponent("CrimeReportComponent");
    if (!report || report.status !== "open") return;
    const at = focusOf(report, t);
    const pos = o.getComponent("Position");
    const onFoot = dist(pos.x, pos.y, at.x, at.y);
    if (onFoot < cfg.minSuspectDistance) return;
    const r = policeConfig.response;
    const foot = (onFoot * r.pathFactor) / r.footSpeed;
    let best = null;
    let bestTime = foot * cfg.advantage;
    for (const car of cars) {
      const cp = car.getComponent("Position");
      const walk = dist(pos.x, pos.y, cp.x, cp.y);
      if (walk > cfg.maxWalk) continue;
      const time = (walk * PATH_ON_FOOT) / r.footSpeed + BOARD_SECONDS + (dist(cp.x, cp.y, at.x, at.y) * r.pathFactor) / r.carSpeed;
      if (time < bestTime) {
        best = car;
        bestTime = time;
      }
    }
    if (best) task.boarding = best.id;
  }

  // A car with someone in it drives off when nobody else is heading for it (or it has waited long enough)
  departures(t) {
    for (const car of entityManager().world) {
      const v = car.getComponent("VehicleComponent");
      if (v?.kind !== "police" || v.boardedAt === null || !v.arrived || !v.cargo.length) continue;
      // Others heading for it, or its own crew still at the scene. Crew who have gone off hunting do not hold it.
      const claimed = this.entities.some((o) => {
        const task = o.getComponent("PoliceTaskComponent");
        return isAlive(o) && (task.boarding === car.id || (task.carId === car.id && isSceneMode(task.mode)));
      });
      if (claimed && t - v.boardedAt < (v.boardReportId ? cfg.boardWait : cfg.returnWait)) continue;
      // officers left outside are on foot now, not crew of a car that has gone
      for (const o of this.entities) {
        const task = o.getComponent("PoliceTaskComponent");
        if (task.carId === car.id) task.carId = null;
        if (task.boarding === car.id) task.boarding = null;
      }
      let report = v.boardReportId ? entityManager().getEntityById(v.boardReportId)?.getComponent("CrimeReportComponent") : null;
      while (report?.mergedInto) report = entityManager().getEntityById(report.mergedInto)?.getComponent("CrimeReportComponent") ?? null;
      v.boardedAt = null;
      v.boardReportId = null;
      if (report?.status === "open") dispatchCar(car, report, t);
      else standDownCar(car);
    }
  }
}
