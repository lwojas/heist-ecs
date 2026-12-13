import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { emit, spawn, despawn, nav, now, log, entityManager } from "./world.js";
import { detonate } from "./blast.js";

// The remote bomb. Planting is a click, and so is setting it off: there is no separate mode to track.
// An actor is "in trigger mode" when they hold the bomb and one of theirs is planted, and the bomb
// they hold then is the trigger. They can put it away and carry something else meanwhile.

export const REMOTE_BOMB = "remote_bomb";
const PLANT_REACH = 14; // set down this far in front, if there is room

export const plantedBombs = (ownerId) =>
  entityManager().world.filter((e) => e.getComponent("BombComponent")?.ownerId === ownerId);

export const holdsBomb = (holder) => !!holder && !!weapons[holder.weaponId]?.placed;

export function inTriggerMode(entity) {
  return holdsBomb(entity.getComponent("WeaponHolderComponent")) && plantedBombs(entity.id).length > 0;
}

export function plantBomb(owner) {
  const holder = owner.getComponent("WeaponHolderComponent");
  const pos = owner.getComponent("Position");
  const aim = owner.getComponent("AimComponent");
  let x = pos.x + Math.cos(aim.angle) * PLANT_REACH;
  let y = pos.y + Math.sin(aim.angle) * PLANT_REACH;
  if (nav().circleBlocked(x, y, 6)) {
    x = pos.x;
    y = pos.y;
  }
  holder.mag--;
  if (holder.mag <= 0 && holder.reserve > 0) {
    holder.mag = Math.min(weapons[holder.weaponId].magSize, holder.reserve);
    holder.reserve -= holder.mag;
  }
  const bomb = spawn("bomb", { Position: { x, y }, BombComponent: { ownerId: owner.id, plantedAt: now() } });
  emit(HeistEvents.BOMB_PLANTED, { bombId: bomb.id, ownerId: owner.id, x, y });
  log("Bomb planted. Keep it in hand and fire to detonate", "info");
  return bomb;
}

// Sets off everything this actor has planted
export function triggerBombs(owner) {
  for (const bomb of plantedBombs(owner.id)) {
    const { x, y } = bomb.getComponent("Position");
    despawn(bomb);
    detonate(x, y, { byId: owner.id });
  }
}
