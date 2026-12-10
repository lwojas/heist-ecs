import { System } from "../System.js";
import { getPlayer, isAlive } from "../utils/heist/world.js";
import { dist } from "../utils/heist/geometry.js";
import { interactionActions, interactionGuards } from "../utils/heist/interactions.js";

// Finds the closest interactable to the player, runs hold-to-complete timers
// and dispatches to the handler named by InteractableComponent.action.
export class InteractionSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["InteractableComponent", "Position"]);
  }

  update(dt) {
    const player = getPlayer();
    if (!player) return;
    const interactor = player.getComponent("InteractorComponent");
    if (player.getComponent("PlayerComponent").inVehicle || !isAlive(player)) {
      interactor.target = null;
      interactor.progress = 0;
      return;
    }
    const pp = player.getComponent("Position");
    let best = null;
    let bestD = Infinity;
    for (const e of this.entities) {
      const inter = e.getComponent("InteractableComponent");
      if (!inter.enabled) continue;
      const ep = e.getComponent("Position");
      const d = dist(pp.x, pp.y, ep.x, ep.y);
      if (d <= inter.range && d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best !== interactor.target) {
      interactor.target = best;
      interactor.progress = 0;
    }
    interactor.blockedReason = null;
    if (!best) return;
    const inter = best.getComponent("InteractableComponent");
    const guard = interactionGuards[inter.action]?.(player, best);
    if (guard) {
      interactor.blockedReason = guard;
      interactor.progress = 0;
      return;
    }
    if (!interactor.holding) {
      interactor.progress = 0;
      return;
    }
    if (inter.holdTime > 0) {
      interactor.progress += dt / inter.holdTime;
      if (interactor.progress < 1) return;
    }
    interactor.progress = 0;
    interactor.holding = false;
    interactionActions[inter.action]?.(player, best);
  }
}
