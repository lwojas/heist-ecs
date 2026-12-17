import { weapons } from "../../../data/heist/Weapons.js";

// Weapon slots for any actor. WeaponHolderComponent is the live view of the active slot (it is what
// the firearm and melee systems, sprites and perception already read); LoadoutComponent keeps the
// weapons that are stowed. Everything here works on the entity it is given, never on "the player", so a
// controlled NPC has a wheel exactly like anyone else's.

export const FISTS = 0; // slot 0 is always bare hands

const same = (slot, holder) => slot.weaponId === holder.weaponId;

// The holder is the truth for the active slot. Whatever changed it (a spawn, a disarm, a pickup that did
// not go through here) is folded into the slots, so nothing else has to know the loadout exists.
export function reconcile(entity) {
  const loadout = entity.getComponent("LoadoutComponent");
  const holder = entity.getComponent("WeaponHolderComponent");
  if (!loadout || !holder) return loadout ?? null;
  const slot = loadout.slots[loadout.active];
  if (slot && same(slot, holder)) {
    slot.mag = holder.mag;
    slot.reserve = holder.reserve;
    return loadout;
  }
  // The weapon in hand was lost (dropped, disarmed): its slot goes, unless it is the bare-hands slot
  if (slot && slot.weaponId && !holder.weaponId) {
    loadout.slots.splice(loadout.active, 1);
    loadout.active = FISTS;
  } else if (holder.weaponId) {
    let i = loadout.slots.findIndex((s) => s.weaponId === holder.weaponId);
    if (i < 0) {
      loadout.slots.push({ weaponId: holder.weaponId, mag: holder.mag, reserve: holder.reserve });
      i = loadout.slots.length - 1;
    }
    loadout.active = i;
    loadout.slots[i].mag = holder.mag;
    loadout.slots[i].reserve = holder.reserve;
  } else {
    loadout.active = FISTS;
  }
  return loadout;
}

// Makes `index` the weapon in hand, stowing the current one with its ammo
export function selectSlot(entity, index) {
  const loadout = reconcile(entity);
  const holder = entity.getComponent("WeaponHolderComponent");
  if (!loadout || !holder || !loadout.slots[index] || index === loadout.active) return false;
  const slot = loadout.slots[index];
  loadout.active = index;
  holder.weaponId = slot.weaponId;
  holder.mag = slot.mag;
  holder.reserve = slot.reserve;
  holder.reload = 0; // a reload does not carry over to the next weapon
  holder.melee = null;
  holder.cooldown = Math.max(holder.cooldown, 0.2); // drawing a weapon takes a moment
  holder.raised = false;
  return true;
}

// The next (dir 1) or previous (dir -1) slot, wrapping
export function cycleSlot(entity, dir) {
  const loadout = reconcile(entity);
  if (!loadout) return false;
  const n = loadout.slots.length;
  return selectSlot(entity, (loadout.active + dir + n) % n);
}

// Adds a weapon to the loadout. A weapon already carried takes the ammo; a new one goes in hand.
// Melee weapons carry no ammo, so a second knife changes nothing.
export function grantWeapon(entity, weaponId, ammo = null) {
  const def = weapons[weaponId];
  const holder = entity.getComponent("WeaponHolderComponent");
  const loadout = reconcile(entity);
  if (!def || !holder) return false;
  const spare = loadout?.spare[weaponId] ?? 0; // ammo bought before the weapon: it arrives with it
  const total = def.melee ? 0 : (ammo ?? def.magSize) + spare;
  const owned = loadout?.slots.findIndex((s) => s.weaponId === weaponId) ?? -1;
  if (owned >= 0) {
    if (owned === loadout.active) holder.reserve += total;
    else loadout.slots[owned].reserve += total;
    return false;
  }
  if (!loadout) {
    holder.weaponId = weaponId;
    holder.mag = Math.min(def.magSize ?? 0, total);
    holder.reserve = Math.max(0, total - holder.mag);
    holder.reload = 0;
    return true;
  }
  if (spare) delete loadout.spare[weaponId];
  const mag = def.melee ? 0 : Math.min(def.magSize, total);
  loadout.slots.push({ weaponId, mag, reserve: Math.max(0, total - mag) });
  selectSlot(entity, loadout.slots.length - 1);
  return true;
}

// Ammo for a particular weapon goes to that weapon even while it is stowed; with no weapon named, or
// one that is not carried, it goes to whatever is in hand
// `stockpile` keeps ammo for a weapon that is not carried yet (in LoadoutComponent.spare) instead of giving it to whatever is in hand.
export function addAmmo(entity, weaponId, amount, { stockpile = false } = {}) {
  const holder = entity.getComponent("WeaponHolderComponent");
  const loadout = reconcile(entity);
  const slot = weaponId ? loadout?.slots.find((s) => s.weaponId === weaponId) : null;
  if (stockpile && loadout && weaponId && !slot && holder.weaponId !== weaponId) {
    loadout.spare[weaponId] = (loadout.spare[weaponId] ?? 0) + amount;
    return;
  }
  if (slot && slot.weaponId !== holder.weaponId) slot.reserve += amount;
  else if (!weapons[holder.weaponId]?.melee) holder.reserve += amount;
}

// What the wheel and HUD show for each slot
export function slotViews(entity) {
  const loadout = reconcile(entity);
  if (!loadout) return [];
  return loadout.slots.map((s, i) => {
    const def = weapons[s.weaponId];
    return { index: i, weaponId: s.weaponId, name: def?.name ?? "FISTS", melee: !def || !!def.melee, placed: !!def?.placed, mag: s.mag, reserve: s.reserve, active: i === loadout.active };
  });
}

// The weapon definition a holder swings or fires: bare hands count as fists
export const heldDef = (holder) => weapons[holder.weaponId ?? "fists"] ?? null;

// Which slice of an n-slice wheel a pointer offset (from its centre) points at. Slice 0 is at the top and
// they run clockwise. Returns null inside the dead zone in the middle, where nothing is chosen.
export function slotAtOffset(n, dx, dy, deadZone = 40) {
  if (n < 1 || Math.hypot(dx, dy) < deadZone) return null;
  const turn = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
  return Math.round(turn / ((Math.PI * 2) / n)) % n;
}
