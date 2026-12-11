// Global tuning knobs for all vehicles
export const vehicleTuning = {
  // Multiplies every vehicle's health, so crashes and gunfire both need that many times
  // more damage to wreck a car. 1 = the raw `health` of each model.
  durability: 4,
};

// Physical properties per vehicle model. Units are world pixels and seconds, and
// accelerations are per unit mass (a heavy van is not slower because of `mass`,
// that only matters in collisions: set `accel` for how it drives).
// Anything here can be overridden per vehicle with VehicleComponent { handling: {...} }.
//
// Dynamics (see utils/heist/carPhysics.js):
//   accel / brake   engine and brake acceleration (px/s^2); maxSpeed is the top speed
//   roll, drag      coast-down: constant rolling decel and speed-proportional drag
//   grip, rearGrip  max sideways acceleration the front / rear tyres can hold. Past it
//                   the tyres slide: a loose rear end fishtails, a grippy one sticks
//   cornering       how quickly tyres build sideways force with slip (stiffness)
//   steerLow/High   max wheel angle (rad) at standstill / top speed; steerRate rad/s
//   yaw             rotational inertia multiplier: >1 is slow to rotate and slow to stop
// Collisions:
//   mass            relative weight (the heavier car wins a shunt)
//   restitution     bounciness against other cars; wallRestitution against walls
//   friction        scrape between surfaces: higher spins cars more and sheds more speed
//   toughness       damage taken per unit of crash speed change (lower = sturdier)
const base = {
  length: 62,
  width: 30,
  health: 120,
  mass: 1200,
  accel: 340,
  brake: 460,
  maxSpeed: 300,
  reverseFrac: 0.45,
  roll: 110,
  drag: 0.03,
  grip: 430,
  rearGrip: 450,
  cornering: 14,
  steerLow: 0.6,
  steerHigh: 0.24,
  steerRate: 3.2,
  yaw: 1,
  restitution: 0.45,
  wallRestitution: 0.35,
  friction: 0.4,
  toughness: 0.1,
};

export const vehicleModels = {
  sedan: { ...base },
  // Light, quick and grippy; folds up in a crash
  sports: { mass: 900, accel: 470, brake: 580, maxSpeed: 360, grip: 560, rearGrip: 600, steerHigh: 0.3, yaw: 0.85, restitution: 0.35, toughness: 0.14, health: 100 },
  // Big 70s V8: heavy, powerful, tail-happy. Great for chases, hell to park
  muscle: { mass: 1750, accel: 430, brake: 400, maxSpeed: 330, grip: 420, rearGrip: 330, steerHigh: 0.2, yaw: 1.1, restitution: 0.5, friction: 0.45, toughness: 0.08, health: 140 },
  // Slow, wallowy and very hard to stop once it is moving
  van: { mass: 2700, accel: 220, brake: 330, maxSpeed: 235, grip: 320, rearGrip: 330, steerLow: 0.5, steerHigh: 0.16, steerRate: 2.2, yaw: 1.35, restitution: 0.25, toughness: 0.06, health: 160 },
  // Police interceptor: strong brakes and a bit more bulk than a sedan
  cruiser: { mass: 1500, accel: 365, brake: 540, maxSpeed: 310, grip: 450, rearGrip: 440, toughness: 0.08, health: 220 },
};

for (const [name, m] of Object.entries(vehicleModels)) {
  if (name !== "sedan") vehicleModels[name] = { ...base, ...m };
}
