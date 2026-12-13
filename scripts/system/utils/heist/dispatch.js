import { policeConfig } from "../../../data/heist/Police.js";
import { entityManager } from "./world.js";
import { pressurePoint } from "./reports.js";
import { trackConfidence, predictPosition } from "./incidents.js";
import { routeCar, standDownCar } from "./fleet.js";

// Putting units on an incident and taking them off. This is the only code that changes
// `reportId` on an officer or a car (assignment), apart from the officers' own radio calls
// in PoliceSystem; what a unit then *does* about it is PoliceSystem's job.

// Where a response is aimed: where the suspect probably is, else the freshest evidence
export function focusOf(report, t) {
  if (report.identified && trackConfidence(report, t) >= policeConfig.track.minConfidence) return predictPosition(report, t) ?? pressurePoint(report);
  return pressurePoint(report);
}

export function assignOfficer(officer, report) {
  const task = officer.getComponent("PoliceTaskComponent");
  if (task.reportId === report.id) return;
  task.reportId = report.id;
  task.standSince = null;
  task.mode = "investigate"; // PoliceSystem.conform brings this in line with the team posture
  task.target = null;
  task.action = null;
  task.role = null;
  report.unitsSent++;
}

export function assignCar(car, report, t) {
  if (car.getComponent("VehicleComponent").reportId === report.id) return;
  dispatchCar(car, report, t);
  report.unitsSent++;
}

// Send a car (crewed by whoever is aboard) at an incident, from standing or from the road
export function dispatchCar(car, report, t) {
  const v = car.getComponent("VehicleComponent");
  v.reportId = report.id;
  v.patrol = false;
  v.leaving = false;
  v.arrived = false;
  const at = focusOf(report, t);
  routeCar(car, at.x, at.y);
  v.retargetAt = t + policeConfig.track.retargetSeconds;
}

export function releaseOfficer(officer) {
  const task = officer.getComponent("PoliceTaskComponent");
  task.reportId = null;
  task.mode = "stand_down";
  task.target = null;
  task.action = null;
  task.role = null;
}

// A car on the road goes back to patrol (or home); one parked at the scene has its crew walk back to it
export function releaseCar(car) {
  const v = car.getComponent("VehicleComponent");
  for (const e of entityManager().world) {
    const task = e.getComponent("PoliceTaskComponent");
    if (task?.carId === car.id && task.reportId === v.reportId) releaseOfficer(e);
  }
  if (!v.arrived) standDownCar(car);
  else v.reportId = null;
}
