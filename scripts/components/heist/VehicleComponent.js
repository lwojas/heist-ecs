import { vehicleModels, vehicleTuning } from "../../data/heist/VehicleModels.js";

export class VehicleComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "civilian"; // civilian | police
    this.model = data.model ?? (this.kind === "police" ? "cruiser" : "sedan");
    // Physical properties: the model's, with per-vehicle overrides (see VehicleModels.js)
    const h = { ...(vehicleModels[this.model] ?? vehicleModels.sedan), ...(data.handling ?? {}) };
    h.cgToFront = h.length * 0.3; // axle positions from the centre of mass
    h.cgToRear = h.length * 0.3;
    h.yawGyration2 = ((h.length * h.length + h.width * h.width) / 12) * h.yaw; // inertia per unit mass
    this.handling = h;
    this.health = (data.health ?? h.health) * vehicleTuning.durability;
    this.maxHealth = (data.maxHealth ?? data.health ?? h.health) * vehicleTuning.durability;
    this.radius = Math.max(h.length, h.width) / 2; // bounding circle for cheap distance checks
    // Rigid body state (Position holds x, y)
    this.angle = data.angle ?? 0;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0; // yaw rate, rad/s
    this.steerAngle = 0;
    this.speed = 0; // forward speed along the heading
    // Driver / autopilot input
    this.throttle = 0; // -1..1
    this.steer = 0; // -1..1
    this.handbrake = false;
    this.driverId = null;
    this.locked = data.locked ?? false;
    this.disabled = false;
    this.color = data.color ?? 0;
    this.abandonedAt = null;
    this.cargo = structuredClone(data.cargo ?? []); // officers riding along
    this.reportId = data.reportId ?? null;
    this.path = []; // autopilot route (police cars)
    this.arrived = false;
    this.leaving = false;
    this.stolenReported = false;
    this.stolen = false;
    this.unit = data.unit ?? null;
    this.speedMult = data.speedMult ?? 1;
    this.pathIndex = 0;
    // Police fleet state: patrol (cruising, free) | otherwise assigned by reportId
    this.patrol = data.patrol ?? false;
    this.origin = data.origin ?? "baseline"; // baseline | station
    this.aim = null; // the point the current path was aimed at
    this.retargetAt = 0;
    this.engagedUntil = -999; // as PoliceTaskComponent
    this.witnessOf = null;
    this.crewBerserkId = null; // set with crewLost when a berserk actor killed the crew (see incidents.js isAftermath)
    this.crewLost = false; // one of the officers who rode in it was killed: parked and empty, it is evidence
    this.boardedAt = null; // when the first officer got in while parked; it drives off once the others have arrived
    this.boardReportId = null; // the incident those who got in were hunting, if any
    this.keepChasing = false; // do not unload at the end of the path: the suspect is still driving
  }
}
