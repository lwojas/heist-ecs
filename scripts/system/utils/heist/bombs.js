import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { emit, spawn, despawn, nav, now, log, entityManager } from "./world.js";
import { detonate } from "./blast.js";
import { releaseSmoke } from "./smoke.js";
import { spawnDispersalZone, throwTarget } from "./dispersal.js";

// Remote devices: the remote bomb and the smoke bomb. Planting is a click, and so is setting it off: there is
// no separate mode to track. An actor is "in trigger mode" when they hold a device and one of that same kind
// of theirs is planted, and the device they hold then is the trigger. What setting one off does is its
// weapon's `payload`. They can put it away and carry something else meanwhile.

export const REMOTE_BOMB = "remote_bomb";
const PLANT_REACH = 14; // set down this far in front, if there is room

// What setting off a device does, by `payload` (see Weapons.js); a weapon without one blasts
const payloads = { blast: (x, y, opts) => detonate(x, y, opts), smoke: (x, y, opts) => releaseSmoke(x, y, opts),
  dispersal: (x, y, opts) => spawnDispersalZone(x, y, opts),
};

// An owner's planted devices; with `weaponId`, only that kind
export const plantedBombs = (ownerId, weaponId) =>
  entityManager().world.filter((e) => {
    const b = e.getComponent("BombComponent");
    return b?.ownerId === ownerId && (!weaponId || b.weaponId === weaponId);
  });

export const holdsBomb = (holder) => !!holder && !!weapons[holder.weaponId]?.placed;

export function inTriggerMode(entity) {
  const holder = entity.getComponent("WeaponHolderComponent");
  return holdsBomb(holder) && plantedBombs(entity.id, holder.weaponId).length > 0;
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
  useUp(holder);
  const bomb = spawn("bomb", { Position: { x, y }, BombComponent: { ownerId: owner.id, weaponId: holder.weaponId, plantedAt: now() } });
  emit(HeistEvents.BOMB_PLANTED, { bombId: bomb.id, ownerId: owner.id, x, y });
  log(`${weapons[holder.weaponId].name} planted. Keep it in hand and fire to set it off`, "info");
  return bomb;
}

function useUp(holder) {
  holder.mag--;
  if (holder.mag <= 0 && holder.reserve > 0) {
    holder.mag = Math.min(weapons[holder.weaponId].magSize, holder.reserve);
    holder.reserve -= holder.mag;
  }
}

// What a device does when it goes off, by the `payload` of its weapon
export const setOff = (weaponId, x, y, opts) => payloads[weapons[weaponId]?.payload ?? "blast"](x, y, opts);

// Sends a thrown device on its way: it flies up to the weapon's range along the aim (short of any wall) and goes
// off where it lands, which is ThrownSystem's job, not the thrower's
export function throwBomb(owner) {
  const holder = owner.getComponent("WeaponHolderComponent");
  const def = weapons[holder.weaponId];
  const pos = owner.getComponent("Position");
  const angle = owner.getComponent("AimComponent").angle;
  const to = throwTarget(pos.x, pos.y, angle, def.range);
  const from = { x: pos.x + Math.cos(angle) * 14, y: pos.y + Math.sin(angle) * 14 };
  const { speed, arc, minFlight } = def.throwing;
  useUp(holder);
  return spawn("thrown", {
    Position: { ...from },
    ThrownComponent: { weaponId: holder.weaponId, ownerId: owner.id, from, to, arc, flightTime: Math.max(minFlight, Math.hypot(to.x - from.x, to.y - from.y) / speed) },
  });
}

// Sets off everything this actor has planted (of one kind, if `weaponId` is given)
export function triggerBombs(owner, weaponId) {
  for (const bomb of plantedBombs(owner.id, weaponId)) {
    const { x, y } = bomb.getComponent("Position");
    const payload = weapons[bomb.getComponent("BombComponent").weaponId]?.payload ?? "blast";
    despawn(bomb);
    payloads[payload](x, y, { byId: owner.id });
  }
}
