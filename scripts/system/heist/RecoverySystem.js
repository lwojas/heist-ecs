import { System } from "../System.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { recovery, renewableKinds, profileFor, recoveredFraction } from "../../data/heist/Recovery.js";
import { emit, getPlayer, entityManager, isAlive } from "../utils/heist/world.js";
import { distanceToRect } from "../utils/heist/buildings.js";
import { spawnNpc } from "../utils/heist/cityBuilder.js";

// Locations put themselves back in business. A location is depleted when the player took something from it
// or someone who works or lives there is gone (dead, out cold or removed). While the player is far away its
// `away` clock runs, and renewable cash and stock return along the kind's curve (data/heist/Recovery.js);
// when the time is up, replacements stand in the empty places and searched containers are restocked.
//
// This is the location recovering, not the dead returning: bodies, investigations, reports and wanted
// state are never touched, and nothing returns while the building is in view. A fresh theft or removal
// starts the clock again; the player coming back only pauses it.
export class RecoverySystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["RecoveryComponent", "EstablishmentComponent"]);
  }

  update(dt) {
    const player = getPlayer();
    const at = player?.getComponent("Position");
    if (!at) return;
    for (const est of this.entities) {
      const rc = est.getComponent("RecoveryComponent");
      const ec = est.getComponent("EstablishmentComponent");
      const d = distanceToRect(ec.bounds, at.x, at.y);
      rc.playerAway = rc.playerAway ? d >= recovery.returnDistance : d > recovery.abandonDistance;
      this.tick(est, rc, ec, dt);
    }
  }

  tick(est, rc, ec, dt) {
    const { depleted, fresh } = this.scan(rc);
    const wasOpen = rc.state === "available" || rc.state === "recovered";
    if (fresh) {
      rc.away = 0;
      rc.occupantsRestored = false;
      rc.containersRestored = false;
      if (wasOpen) emit(HeistEvents.LOCATION_DEPLETED, { id: est.id });
    }
    if (!depleted) {
      if (!wasOpen) {
        rc.state = "recovered";
        emit(HeistEvents.LOCATION_RECOVERED, { id: est.id });
      }
      return;
    }
    rc.state = rc.playerAway ? "recovering" : "depleted";
    if (rc.state !== "recovering") return;

    rc.away += dt;
    const profile = profileFor(ec.kind);
    this.restoreLoot(rc, recoveredFraction(profile.curve, rc.away));
    if (rc.away >= profile.containers) this.restoreContainers(rc);
    if (rc.away >= profile.occupants && !this.inView(ec.bounds)) this.repopulate(rc, ec);
    if (!this.scan(rc).depleted) {
      rc.state = "recovered";
      emit(HeistEvents.LOCATION_RECOVERED, { id: est.id });
    }
  }

  // What is missing now, and whether any of it went missing since the last look. `seen` remembers each
  // item's last state so a restored item taken again counts as new, but one still missing does not.
  scan(rc) {
    const em = entityManager();
    const seen = (rc.seen ??= {});
    let depleted = false;
    let fresh = false;
    const note = (key, missing, counts = true) => {
      if (missing && !seen[key]) fresh = true;
      seen[key] = missing;
      if (missing && counts) depleted = true;
    };
    for (const id of rc.lootIds) {
      const loot = em.getEntityById(id)?.getComponent("LootComponent");
      if (!loot) continue;
      // Unique loot is gone for good: it is no reason for the location to recover
      note(`loot:${id}`, loot.taken, renewableKinds[loot.renewable]);
      if (renewableKinds[loot.renewable] && !loot.taken && loot.amount < loot.capacity) depleted = true;
    }
    for (const id of rc.searchableIds) {
      const s = em.getEntityById(id)?.getComponent("SearchableComponent");
      if (s) note(`search:${id}`, s.searched);
    }
    rc.slots.forEach((slot, i) => note(`slot:${i}`, this.vacant(slot)));
    return { depleted, fresh };
  }

  vacant(slot) {
    const npc = slot.npcId ? entityManager().getEntityById(slot.npcId) : null;
    return !npc || !isAlive(npc);
  }

  // Renewable loot returns to `fraction` of its capacity, and never goes down because the curve restarted
  restoreLoot(rc, fraction) {
    const em = entityManager();
    for (const id of rc.lootIds) {
      const entity = em.getEntityById(id);
      const loot = entity?.getComponent("LootComponent");
      if (!loot || !renewableKinds[loot.renewable]) continue;
      const target = Math.min(loot.capacity, Math.floor((loot.capacity * fraction) / 10) * 10);
      if (loot.taken) {
        if (target <= 0) continue;
        loot.taken = false;
        loot.amount = target;
        entity.getComponent("InteractableComponent").enabled = true;
        const sprite = entity.getComponent("SpriteComponent")?.sprite;
        if (sprite) sprite.visible = true;
      } else if (target > loot.amount) {
        loot.amount = target;
      }
    }
  }

  restoreContainers(rc) {
    if (rc.containersRestored) return;
    rc.containersRestored = true;
    for (const id of rc.searchableIds) {
      const entity = entityManager().getEntityById(id);
      const s = entity?.getComponent("SearchableComponent");
      if (!s?.searched) continue;
      s.searched = false;
      entity.getComponent("InteractableComponent").enabled = true;
    }
  }

  // A new person takes each empty place. Whoever was there before is not brought back: a body stays a body,
  // and someone merely knocked out is released from the job so they don't turn up as a second employee.
  repopulate(rc, ec) {
    const em = entityManager();
    rc.slots.forEach((slot) => {
      if (!this.vacant(slot)) return;
      const old = slot.npcId ? em.getEntityById(slot.npcId) : null;
      const npc = spawnNpc(slot.role, slot.at.x, slot.at.y, {
        establishmentId: ec.id,
        route: slot.route.map((p) => ({ ...p })),
        facing: slot.facing,
      });
      if (old) {
        const mind = old.getComponent("MindComponent");
        if (mind) mind.establishmentId = null;
        ec.staffIds = ec.staffIds.filter((id) => id !== old.id);
      }
      if (npc.getComponent("ActorComponent").staff) ec.staffIds.push(npc.id);
      slot.npcId = npc.id;
    });
    rc.occupantsRestored = true;
  }

  // Never put anyone where the player can see it happen
  inView(b) {
    const v = game.camera?.view;
    return !!v && b.x < v.x + v.width && b.x + b.w > v.x && b.y < v.y + v.height && b.y + b.h > v.y;
  }
}
