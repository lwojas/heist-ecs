import { weapons } from "../../../data/heist/Weapons.js";
import { nav, svc, spawn } from "./world.js";
import { random, randRange, pick } from "./rng.js";
import { policeSettings, roadWaypoints, spawnPoliceCar, nextUnitNumber, patrolLeg } from "./fleet.js";

// Police exist before any crime. The station is a physical place with a pool of
// cars, and patrols are already out on the streets, so response time comes from
// where units happen to be rather than from a spawn point.
export function spawnPoliceBaseline() {
  const city = svc("City");
  const g = city.police.garage;
  const base = policeSettings();

  spawn("police_station", { Position: { x: g.x, y: g.y }, PoliceStationComponent: { capacity: base.stationCars } }, "police_station");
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

  // Foot patrols walk beats. A map with districts allocates them by district (busiest first,
  // so downtown gets the most officers); otherwise they take a pavement beside a random road.
  const beats = city.layout.beats ?? [];
  for (let i = 0; i < base.footPatrols; i++) {
    if (beats.length) {
      const beat = beats[i % beats.length];
      spawnOfficer(beat.x, beat.y, beat.radius ?? base.footRadius);
      continue;
    }
    const road = pick(city.layout.roads);
    const horizontal = road.axis === "h";
    const along = randRange(200, (horizontal ? road.w : road.h) - 200);
    const side = random() < 0.5 ? -34 : horizontal ? road.h + 34 : road.w + 34;
    // a ring road sits on the map edge, where the outside pavement does not exist
    const x = Math.min(city.layout.width - 30, Math.max(30, horizontal ? road.x + along : road.x + side));
    const y = Math.min(city.layout.height - 30, Math.max(30, horizontal ? road.y + side : road.y + along));
    spawnOfficer(x, y, base.footRadius);
  }
  for (let i = 0; i < base.stationOfficers; i++) spawnOfficer(g.x + (i - 0.5) * 40, g.y + 110, 60);
}

function spawnOfficer(x, y, radius) {
  const spot = nav().nearestFree(x, y) ?? { x, y };
  const def = weapons[policeSettings().weapon];
  return spawn("officer", {
    Position: { x: spot.x, y: spot.y },
    WeaponHolderComponent: { weaponId: policeSettings().weapon, mag: def.magSize, reserve: 99 },
    MoveComponent: { speed: 66, runMult: 1.45 },
    AimComponent: { spreadMult: 2.1 },
    PoliceTaskComponent: { mode: "patrol", home: { x: spot.x, y: spot.y, radius } },
  });
}
