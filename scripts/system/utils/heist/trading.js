import { traders, sectionOf } from "../../../data/heist/Traders.js";
import { weapons } from "../../../data/heist/Weapons.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { now, emit, log } from "./world.js";
import { grantWeapon, addAmmo, reconcile } from "./loadout.js";
import { applyItem } from "./interactions.js";

// Buying and selling, on the entities as they are: cash is the wallet, weapons and ammunition go through the
// loadout, and what a trader still has is its TraderComponent. Nothing here knows about the screen.

const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

export const traderDef = (trader) => traders[trader.getComponent("TraderComponent").traderId];

const fullStock = (traderId) => Object.fromEntries(traders[traderId].offers.map((o) => [o.id, o.stock]));

export function ownsWeapon(entity, weaponId) {
  const loadout = reconcile(entity);
  return !!loadout?.slots.some((s) => s.weaponId === weaponId) || entity.getComponent("WeaponHolderComponent")?.weaponId === weaponId;
}

const nameOf = (o) => o.name ?? (o.kind === "ammo" ? `${weapons[o.weaponId].name} AMMO` : weapons[o.weaponId]?.name ?? o.id.toUpperCase());

// Why this offer cannot be bought right now, or null when it can. The reason is what the screen shows.
export function blockedReason(trader, buyer, offer) {
  const tc = trader.getComponent("TraderComponent");
  // what the player already has is the more useful thing to say than that the shelf is empty
  if (offer.kind === "weapon" && ownsWeapon(buyer, offer.weaponId)) return "OWNED";
  if (offer.item?.kind === "silencer" && buyer.getComponent("WeaponHolderComponent").silenced) return "FITTED";
  if ((tc.stock[offer.id] ?? 0) <= 0) return "SOLD OUT";
  if (buyer.getComponent("WalletComponent").cash < offer.price) return "CAN'T AFFORD";
  return null;
}

// What the screen lists, in the order the trader's data gives them
export function offerRows(trader, buyer) {
  const tc = trader.getComponent("TraderComponent");
  return traderDef(trader).offers.map((o) => ({
    id: o.id,
    section: sectionOf[o.kind],
    name: nameOf(o),
    detail: o.kind === "ammo" ? `×${o.amount}` : "",
    price: o.price,
    left: tc.stock[o.id] ?? 0,
    max: o.stock,
    reason: blockedReason(trader, buyer, o),
  }));
}

// Takes the cash and hands over the goods, or says why not. One purchase is one unit of stock.
export function purchase(trader, buyer, offerId) {
  const offer = traderDef(trader).offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: "NOT SOLD HERE" };
  const reason = blockedReason(trader, buyer, offer);
  if (reason) return { ok: false, reason };
  const tc = trader.getComponent("TraderComponent");
  const wallet = buyer.getComponent("WalletComponent");
  if (offer.kind === "weapon") grantWeapon(buyer, offer.weaponId, offer.ammo ?? null);
  else if (offer.kind === "ammo") addAmmo(buyer, offer.weaponId, offer.amount, { stockpile: true });
  else applyItem(buyer, offer.item);
  wallet.cash -= offer.price;
  tc.stock[offer.id] -= 1;
  tc.restockAt ??= now() + traderDef(trader).refreshSeconds;
  emit(HeistEvents.MONEY_SPENT, { actorId: buyer.id, amount: offer.price, source: "trader" });
  log(`Bought ${nameOf(offer)} for ${money(offer.price)}`, "good");
  return { ok: true, offer, name: nameOf(offer) };
}

// The shelf is full again once its time has come
export function restockIfDue(trader) {
  const tc = trader.getComponent("TraderComponent");
  if (tc.restockAt === null || now() < tc.restockAt) return false;
  tc.stock = fullStock(tc.traderId);
  tc.restockAt = null;
  return true;
}
