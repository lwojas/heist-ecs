import { System } from "../System.js";
import { wantedLevels, pressureConfig } from "../../data/heist/Wanted.js";
import { weapons } from "../../data/heist/Weapons.js";
import { now, getPlayer, nav, spawn, log, svc } from "../utils/heist/world.js";
import { crimeLabels } from "../../data/heist/Crimes.js";
import { pressurePoint } from "../utils/heist/reports.js";

// Turns open crime reports into police response. Cars leave the station and
// drive to the *reported* location (or the best known suspect position), never
// to the player's real position. Wanted level decides how many, how fast and
// how well armed.
export class DispatchSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["CrimeReportComponent"]);
    this.unitCounter = 0;
  }

  update() {
    const player = getPlayer();
    if (!player) return;
    const wanted = player.getComponent("WantedComponent");
    const cfg = wantedLevels[Math.min(Math.max(1, wanted.level), wantedLevels.length - 1)];
    const t = now();
    for (const entity of this.entities) {
      const report = entity.getComponent("CrimeReportComponent");
      if (report.status !== "open") continue;
      const first = report.unitsSent === 0 && t >= report.createdAt + cfg.dispatchDelay;
      const more =
        report.unitsSent > 0 &&
        report.unitsSent < cfg.units &&
        cfg.reinforce > 0 &&
        t >= report.lastDispatchAt + cfg.reinforce;
      // Every unit sent to this report is dead or gone and none is on the way: send more
      const depleted = report.unitsSent > 0 && !this.hasResponders(report) && t >= report.lastDispatchAt + pressureConfig.redispatchDelay;
      if (first || more || depleted) this.dispatch(report, cfg, t);
    }
  }

  hasResponders(report) {
    return this.entityManager.world.some((e) => {
      const task = e.getComponent("PoliceTaskComponent");
      if (task) return task.reportId === report.id && !e.getComponent("BodyComponent")?.dead;
      const v = e.getComponent("VehicleComponent");
      return v?.kind === "police" && v.reportId === report.id && !v.arrived && !v.leaving && !v.disabled;
    });
  }

  dispatch(report, cfg, t) {
    const city = svc("City");
    const garage = city.police.garage;
    const dest = pressurePoint(report);
    const road = nav().nearestFree(dest.x, dest.y, true);
    const path = nav().findPath(garage.x, garage.y, road.x, road.y, { roadOnly: true, radius: 14 });
    const unit = ++this.unitCounter;
    const cargo = [];
    for (let i = 0; i < cfg.officers; i++) {
      cargo.push({ weaponId: cfg.weapon, speed: cfg.speed, magSize: weapons[cfg.weapon].magSize });
    }
    spawn(
      "vehicle",
      {
        Position: { x: garage.x, y: garage.y },
        SpriteComponent: { spriteKey: "car_police", layer: "fg1" },
        VehicleComponent: {
          kind: "police",
          health: 220,
          angle: city.police.heading,
          cargo,
          reportId: report.id,
          color: 0,
          unit,
          speedMult: cfg.speed,
        },
        InteractableComponent: { enabled: false },
      },
      `unit_${unit}`,
    );
    const car = this.entityManager.getEntityById(`unit_${unit}`);
    car.getComponent("VehicleComponent").path = path;
    report.unitsSent++;
    report.lastDispatchAt = t;
    log(`DISPATCH: unit ${unit} responding - ${crimeLabels[report.crimeType] ?? report.crimeType}`, "police");
  }
}
