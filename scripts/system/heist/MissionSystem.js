import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { entityManager, getPlayer, isAlive } from "../utils/heist/world.js";
import { showMessage, showCard } from "../utils/heist/narrative.js";
import { dist } from "../utils/heist/geometry.js";

// Where a marker points: a fixed x, y, or a placed establishment / entity by id. null if it can't be found.
export function markerPosition(marker) {
  if (!marker) return null;
  if (marker.x != null && marker.y != null) return { x: marker.x, y: marker.y };
  for (const e of entityManager().world) {
    const est = e.getComponent("EstablishmentComponent");
    if (est?.id === marker.targetId) return { x: est.bounds.x + est.bounds.w / 2, y: est.bounds.y + est.bounds.h / 2 };
  }
  return entityManager().getEntityById(marker.targetId)?.getComponent("Position") ?? null;
}

// Connects the game to the mission manager and runs progression:
//  - reports facts from other systems (money stolen, reaching a marker) to the manager, which decides
//  - when a mission starts, completes or fails, runs its script (messages, cards, the next mission)
// A script waits for each card, and an onComplete script holds gameplay paused until it is finished, so
// the next objective starts as a deliberate step, never in the frame the last one completed.
export class MissionSystem extends System {
  constructor(missions) {
    super();
    this.missions = missions;
    this.queue = [];
    this.script = null;
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.MONEY_STOLEN, ({ actorId, amount }) => {
      if (actorId === "player") missions.report({ type: "money", amount });
    });
    // Cash is both the currency and the progress towards a money objective, so spending it sets progress back
    events.on(HeistEvents.MONEY_SPENT, ({ actorId, amount }) => {
      if (actorId === "player") missions.report({ type: "money", amount: -amount });
    });
    const scripted = (key, pause) => ({ id }) => this.enqueue(missions.get(id)[key], pause, id);
    events.on(HeistEvents.MISSION_STARTED, scripted("onStart", false));
    events.on(HeistEvents.MISSION_COMPLETED, scripted("onComplete", true));
    events.on(HeistEvents.MISSION_FAILED, scripted("onFail", true));
    events.on(HeistEvents.NARRATIVE_DISMISSED, ({ id }) => {
      if (this.script?.waitingFor === id) this.script.waitingFor = null;
    });
  }

  begin(id, options) {
    return this.missions.start(id, options);
  }

  enqueue(steps, pause, source) {
    if (!steps?.length) return;
    this.queue.push({ steps, pause, source, i: 0, waitingFor: null, delay: 0 });
    // gameplay stops now; the script itself starts on the next update
    if (pause) this.missions.pause(`script:${source}`);
  }

  update(realDt) {
    this.pollMarkers();
    for (let guard = 0; guard < 50; guard++) {
      if (!this.script) {
        this.script = this.queue.shift() ?? null;
        if (!this.script) return;
        continue;
      }
      const s = this.script;
      if (s.waitingFor) return;
      if (s.delay > 0) {
        s.delay -= realDt;
        realDt = 0;
        if (s.delay > 0) return;
      }
      const step = s.steps[s.i++];
      if (!step) {
        if (s.pause) this.missions.resume(`script:${s.source}`);
        this.script = null;
        continue;
      }
      this.run(step, s);
    }
  }

  run(step, s) {
    if (step.message) {
      const id = showMessage(step.message);
      if (step.wait ?? s.pause) s.waitingFor = id;
    } else if (step.card) {
      s.waitingFor = showCard(step.card);
    } else if (step.delay) {
      s.delay = step.delay;
    } else if (step.start) {
      this.missions.start(step.start, { targets: step.targets });
    } else if (step.call) {
      step.call(this.missions);
    }
  }

  // "Reach" objectives report themselves once the player is inside their marker's radius
  pollMarkers() {
    const player = getPlayer();
    if (!player || !isAlive(player)) return;
    const pp = player.getComponent("Position");
    for (const m of [this.missions.activeMain(), ...this.missions.activeSides()]) {
      for (const o of m?.objectives ?? []) {
        if (o.status !== "active" || o.type !== "reach" || !o.marker) continue;
        const at = markerPosition(o.marker);
        if (at && dist(pp.x, pp.y, at.x, at.y) <= (o.marker.radius ?? 60)) this.missions.report({ type: "reach", targetId: o.targetId });
      }
    }
  }
}
