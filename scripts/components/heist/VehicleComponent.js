export class VehicleComponent {
  constructor(entity, data = {}) {
    this.entity = entity;
    this.kind = data.kind ?? "civilian"; // civilian | police
    this.health = data.health ?? 120;
    this.maxHealth = data.maxHealth ?? this.health;
    this.speed = 0; // forward speed along the heading (the Arcade body owns the velocity vector)
    this.throttle = 0; // -1..1 from the driver
    this.steer = 0;
    this.angle = data.angle ?? 0;
    this.radius = data.radius ?? 18; // circle body: walls and Arcade collisions
    this.mass = data.mass ?? 20; // pedestrians weigh 1, so cars barely notice them
    this.bounce = data.bounce ?? 0.35; // how lively shunts and wall hits are
    this.spin = 0; // rad/s, kicked by off-centre impacts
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
  }
}
