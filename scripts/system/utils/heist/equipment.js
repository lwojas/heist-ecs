import { items } from "../../../data/heist/Items.js";
import { emit, log } from "./world.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";

// Owning, wearing and asking about items. Anything that wants to know what an actor is wearing asks
// here (`modifier`, `viewOf`), so no system needs to know which item does what.

const equipmentOf = (entity) => entity.getComponent("EquipmentComponent");

export const owns = (entity, itemId) => !!equipmentOf(entity)?.owned.includes(itemId);
export const isWorn = (entity, itemId) => equipmentOf(entity)?.worn[items[itemId]?.slot] === itemId;

// Picks an item up. Returns false if the actor cannot carry items, or already has it
export function grantItem(entity, itemId) {
  const eq = equipmentOf(entity);
  if (!eq || !items[itemId] || eq.owned.includes(itemId)) return false;
  eq.owned.push(itemId);
  return true;
}

// Puts an item on, taking off whatever was in that slot
export function equip(entity, itemId) {
  const eq = equipmentOf(entity);
  const def = items[itemId];
  if (!eq || !def || !eq.owned.includes(itemId)) return false;
  const previous = eq.worn[def.slot];
  if (previous === itemId) return true;
  if (previous) emit(HeistEvents.EQUIPMENT_CHANGED, { entityId: entity.id, itemId: previous, worn: false });
  eq.worn[def.slot] = itemId;
  emit(HeistEvents.EQUIPMENT_CHANGED, { entityId: entity.id, itemId, worn: true });
  return true;
}

export function unequip(entity, itemId) {
  const eq = equipmentOf(entity);
  const slot = items[itemId]?.slot;
  if (!eq || !slot || eq.worn[slot] !== itemId) return false;
  delete eq.worn[slot];
  emit(HeistEvents.EQUIPMENT_CHANGED, { entityId: entity.id, itemId, worn: false });
  return true;
}

// Put it on, or take it off if it is on. Says why when it can't
export function toggleItem(entity, itemId) {
  if (!owns(entity, itemId)) {
    log(`You don't have ${items[itemId]?.name.toLowerCase() ?? "that"}`, "info");
    return false;
  }
  const on = isWorn(entity, itemId);
  if (on) unequip(entity, itemId);
  else equip(entity, itemId);
  log(`${items[itemId].name} ${on ? "off" : "on"}`, "info");
  return true;
}

export const wornItems = (entity) => Object.values(equipmentOf(entity)?.worn ?? {}).map((id) => items[id]);

// What the worn items together do about a kind of poor visibility ("darkness", "smoke"), 0..1.
// Several items add up without ever passing 1.
export function visionModifier(entity, kind) {
  let left = 1;
  for (const def of wornItems(entity)) left *= 1 - (def.vision?.[kind] ?? 0);
  return 1 - left;
}

// The screen treatment of whatever is worn (the first item that has one), or null
export const viewOf = (entity) => wornItems(entity).find((d) => d.view)?.view ?? null;
