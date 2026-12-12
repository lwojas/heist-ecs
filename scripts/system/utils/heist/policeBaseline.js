import { policeConfig } from "../../../data/heist/Police.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { nav, svc, spawn } from "./world.js";
import { random, randRange, pick } from "./rng.js";
import { roadWaypoints, spawnPoliceCar, nextUnitNumber, patrolLeg } from "./fleet.js";

// Police exist before any crime. The station is a physical place with a pool of
// cars, and patrols are already out on the streets, so response time comes from
// where units happen to be rather than from a spawn point.
export function spawnPoliceBaseline() {
  const city = svc("City");
  const g = city.police.garage;
  const base = policeConfig.baseline;

  spawn("police_station", { Position: { x: g.x, y: g.y }, PoliceStationComponent: { capacity: policeConfig.station.cars } }, "police_station");
  spawn("police_command", {}, "police_command");

  const points = roadWaypoints();
  for (let i = 0; i < base.patrolCars; i++) {
    const at = points[Math.floor(random() * points.length)];
    const car = spawnPoliceCar({
      x: at.x,
      y: at.y,
      angle: at.heading,
      officers: base.officersPerCar,
      weapon: base.weapon,
      origin: "baseline",
      patrol: true,
      unit: nextUnitNumber(),
    });
    patrolLeg(car);
  }

  for (let i = 0; i < base.footPatrols; i++) {
    // Beats sit on the pavement beside a road
    const road = pick(city.layout.roads);
    const horizontal = road.axis === "h";
    const along = randRange(200, (horizontal ? road.w : road.h) - 200);
    const side = random() < 0.5 ? -34 : road.axis === "h" ? road.h + 34 : road.w + 34;
    spawnOfficer(horizontal ? road.x + along : road.x + side, horizontal ? road.y + side : road.y + along, base.footRadius);
  }
  for (let i = 0; i < base.stationOfficers; i++) spawnOfficer(g.x + (i - 0.5) * 40, g.y + 110, 60);
}

function spawnOfficer(x, y, radius) {
  const spot = nav().nearestFree(x, y) ?? { x, y };
  const def = weapons[policeConfig.baseline.weapon];
  return spawn("officer", {
    Position: { x: spot.x, y: spot.y },
    WeaponHolderComponent: { weaponId: policeConfig.baseline.weapon, mag: def.magSize, reserve: 99 },
    MoveComponent: { speed: 66, runMult: 1.45 },
    AimComponent: { spreadMult: 2.1 },
    PoliceTaskComponent: { mode: "patrol", home: { x: spot.x, y: spot.y, radius } },
  });
}
