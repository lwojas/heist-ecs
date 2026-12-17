import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { lootTables } from "../../../data/heist/LootTables.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { now, emit, log, svc, isAlive, entityManager } from "./world.js";
import { pickWeighted } from "./rng.js";
import { canSeePoint } from "./perception.js";
import { grantWeapon, addAmmo } from "./loadout.js";
import { grantItem } from "./equipment.js";
import { items } from "../../../data/heist/Items.js";
import { PowerReason } from "../../../data/heist/Power.js";
import { disablePowerGroup, restorePowerGroup, isPowered, switchGroups } from "./power.js";

// Interaction handlers, keyed by InteractableComponent.action. A new kind of
// interaction is one more entry here plus a prefab that names it.
export const interactionActions = {
  take_loot: takeLoot,
  deposit,
  search,
  pickup,
  open_crate: openCrate,
  open_item_crate: openItemCrate,
  toggle_power: togglePower,
  trade: (player, target) => svc("TraderSystem").open(player, target),
  enter_vehicle: (player, target) => svc("VehicleSystem").enter(player, target),
};

// Can this interaction start right now? Returns a reason string when blocked.
export const interactionGuards = {
  take_loot(player, target) {
    const loot = target.getComponent("LootComponent");
    if (loot.taken) return "EMPTY";
    if (loot.guard === "none") return null;
    const watcher = attentiveStaff(player, loot.establishmentId);
    return watcher ? `${watcher.getComponent("ActorComponent").name} IS WATCHING` : null;
  },
  open_crate(player, target) {
    return target.getComponent("WeaponCrateComponent").taken ? "EMPTY" : null;
  },
  open_item_crate(player, target) {
    return target.getComponent("ItemCrateComponent").taken ? "EMPTY" : null;
  },
  deposit(player) {
    return player.getComponent("WalletComponent").cash > 0 ? null : "NO CASH TO DEPOSIT";
  },
  trade: (player, target) => (isAlive(target) ? null : "TRADER DOWN"),
  enter_vehicle(player, target) {
    return target.getComponent("VehicleComponent").disabled ? "WRECKED" : null;
  },
};

// Staff stop you taking money while they're free to act and can see you.
// Compliant, fleeing, frozen, dead or disarmed staff don't.
function attentiveStaff(player, establishmentId) {
  const pp = player.getComponent("Position");
  for (const e of entityManager().world) {
    const actor = e.getComponent("ActorComponent");
    if (!actor?.staff || !isAlive(e)) continue;
    const mind = e.getComponent("MindComponent");
    if (mind?.establishmentId !== establishmentId) continue;
    if (["comply", "flee", "hide", "freeze"].includes(mind.state)) continue;
    if (canSeePoint(e, pp.x, pp.y)) return e;
  }
  return null;
}

// Anyone can take loot: the player, or a civilian who steals. Only the crime is recorded; what police
// do about it depends on what they see.
function takeLoot(actor, target) {
  const loot = target.getComponent("LootComponent");
  const inter = target.getComponent("InteractableComponent");
  if (loot.taken) return;
  loot.taken = true;
  inter.enabled = false;
  gainCash(actor, loot.amount, "loot");
  const tp = target.getComponent("Position");
  log(`Took $${loot.amount.toLocaleString("en-US")} from ${loot.name}`, "good");
  if (loot.noise) emit(HeistEvents.NOISE, { x: tp.x, y: tp.y, loudness: loot.noise, kind: "glass", sourceId: actor.id });

  const staffPresent = loot.guard !== "none";
  emit(HeistEvents.CRIME, {
    type: staffPresent ? "robbery" : "burglary",
    x: tp.x,
    y: tp.y,
    perpetratorId: actor.id,
    victimId: null,
    establishmentId: loot.establishmentId,
    severity: staffPresent ? 1 : 0.7,
  });
  const sprite = target.getComponent("SpriteComponent")?.sprite;
  if (sprite) sprite.visible = false;
}

// Cash into an actor's hands. A fact for the mission system, which decides what it counts towards.
function gainCash(actor, amount, source) {
  const wallet = actor.getComponent("WalletComponent");
  if (wallet) wallet.cash += amount;
  emit(HeistEvents.MONEY_STOLEN, { actorId: actor.id, amount, source });
}

function deposit(player, target) {
  const wallet = player.getComponent("WalletComponent");
  if (wallet.cash <= 0) return;
  wallet.banked += wallet.cash;
  log(`Deposited $${wallet.cash.toLocaleString("en-US")}. Secured: $${wallet.banked.toLocaleString("en-US")}`, "good");
  wallet.cash = 0;
}

function search(player, target) {
  const s = target.getComponent("SearchableComponent");
  if (s.searched) return;
  s.searched = true;
  target.getComponent("InteractableComponent").enabled = false;
  const roll = pickWeighted(lootTables[s.table] ?? [{ weight: 1, item: null }]);
  if (!roll.item) {
    log(`${s.name}: nothing useful`, "info");
    return;
  }
  applyItem(player, roll.item);
}

function openCrate(player, target) {
  const crate = target.getComponent("WeaponCrateComponent");
  if (crate.taken) return;
  crate.taken = true;
  target.getComponent("InteractableComponent").enabled = false;
  applyItem(player, { kind: "weapon", weaponId: crate.weaponId, ammo: crate.ammo });
  const sprite = target.getComponent("SpriteComponent")?.sprite;
  if (sprite) sprite.alpha = 0.45;
}

// The development power switch: a transformer used as a plain mechanism. It asks the power system for an
// open-ended outage (or its end) on every group the box feeds, like any other cause would, and never touches
// a light. The prompt follows the resulting state (PowerSwitchSystem).
function togglePower(player, target) {
  const groups = switchGroups(target);
  if (groups.every(isPowered)) {
    for (const g of groups) disablePowerGroup(g, undefined, PowerReason.DEV_SWITCH, target.id);
    log("Power cut", "info");
  } else {
    for (const g of groups) restorePowerGroup(g);
    log("Power restored", "info");
  }
}

function openItemCrate(player, target) {
  const crate = target.getComponent("ItemCrateComponent");
  if (crate.taken) return;
  crate.taken = true;
  target.getComponent("InteractableComponent").enabled = false;
  applyItem(player, { kind: "equipment", itemId: crate.itemId });
  const sprite = target.getComponent("SpriteComponent")?.sprite;
  if (sprite) sprite.alpha = 0.45;
}

function pickup(player, target) {
  const item = target.getComponent("PickupItemComponent").item;
  applyItem(player, item);
  target.getComponent("InteractableComponent").enabled = false;
  const sprite = target.getComponent("SpriteComponent")?.sprite;
  if (sprite) sprite.visible = false;
}

export function applyItem(player, item) {
  const holder = player.getComponent("WeaponHolderComponent");
  const body = player.getComponent("BodyComponent");
  const health = player.getComponent("HealthComponent");
  switch (item.kind) {
    case "ammo":
      addAmmo(player, item.weaponId, item.amount);
      log(`Found ammo (+${item.amount})`, "good");
      break;
    case "medkit":
      health.health = Math.min(health.maxHealth, health.health + item.amount);
      log(`Used medkit (+${item.amount} health)`, "good");
      break;
    case "armor":
      body.armor = Math.min(100, body.armor + item.amount);
      log("Found body armour", "good");
      break;
    case "silencer":
      holder.silenced = true;
      log("Fitted a silencer: shots are much quieter", "good");
      break;
    case "cash":
      gainCash(player, item.amount, "found");
      log(`Found $${item.amount}`, "good");
      break;
    case "equipment": {
      const def = items[item.itemId];
      if (!def) break;
      log(grantItem(player, item.itemId) ? `Picked up ${def.name}` : `Already carrying ${def.name.toLowerCase()}`, "good");
      break;
    }
    case "weapon": {
      const def = weapons[item.weaponId];
      if (!def) break;
      const equipped = grantWeapon(player, item.weaponId, item.ammo);
      log(equipped ? `Picked up ${def.name}` : def.melee ? `Already carrying a ${def.name.toLowerCase()}` : `Picked up ${def.name} ammo`, "good");
      break;
    }
  }
}
void now;
