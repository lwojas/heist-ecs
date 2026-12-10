import { System } from "../System.js";
import { runConfig } from "../../data/heist/RunConfig.js";
import { now, getPlayer, isAlive, entityManager, log, clock } from "../utils/heist/world.js";
import { endRun } from "../utils/heist/combat.js";
import { dist } from "../utils/heist/geometry.js";

// Owns the night: collar countdown, win/lose, health regeneration and arrest.
export class RunSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["RunStateComponent"]);
    // Second, passive list: every officer, kept fresh by the EntityManager
    this.policeList = {};
    this.policeList.entities = this.entityManager.registerSystem(this.policeList, ["PoliceTaskComponent"]);
    this.warned = new Set();
  }

  update(dt, realDt) {
    const run = this.entities[0]?.getComponent("RunStateComponent");
    const player = getPlayer();
    if (!run || !player || run.status !== "playing") return;
    run.clock += realDt;
    const t = now();

    const collar = player.getComponent("BombCollarComponent");
    collar.timeLeft -= realDt;
    for (const mark of [300, 120, 60, 30, 10]) {
      if (collar.timeLeft <= mark && !this.warned.has(mark)) {
        this.warned.add(mark);
        log(`COLLAR: ${mark >= 60 ? mark / 60 + " MIN" : mark + " SEC"} REMAINING`, "alert");
      }
    }
    if (collar.timeLeft <= 0) {
      collar.detonated = true;
      endRun("exploded", "THE COLLAR DETONATED");
      return;
    }

    // Health regenerates once you've been out of combat for a while
    const body = player.getComponent("BodyComponent");
    const health = player.getComponent("HealthComponent");
    if (isAlive(player) && health.health < health.maxHealth && t - Math.max(body.lastDamagedAt, body.lastCombatAt) > runConfig.regenDelay) {
      health.health = Math.min(health.maxHealth, health.health + runConfig.regenPerSecond * dt);
    }

    this.arrest(player, run, dt);
  }

  // Officers who've identified you and get close enough will cuff you
  arrest(player, run, dt) {
    const wanted = player.getComponent("WantedComponent");
    const pp = player.getComponent("Position");
    const inCar = player.getComponent("PlayerComponent").inVehicle;
    let close = 0;
    for (const e of this.policeList.entities) {
      const task = e.getComponent("PoliceTaskComponent");
      if (task.mode !== "pursue" || !isAlive(e)) continue;
      const ep = e.getComponent("Position");
      if (dist(ep.x, ep.y, pp.x, pp.y) < 34) close++;
    }
    const car = inCar ? entityManager().getEntityById(inCar)?.getComponent("VehicleComponent") : null;
    const escaping = car && Math.abs(car.speed) > 110;
    if (close && !escaping) wanted.arrestMeter += dt * 0.5 * Math.min(close, 3);
    else wanted.arrestMeter = Math.max(0, wanted.arrestMeter - dt * 0.6);
    if (wanted.arrestMeter >= 1) endRun("arrested", "ARRESTED");
    void clock;
  }
}
