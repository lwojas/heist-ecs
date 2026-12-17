// The black market trader: placement, buying through the existing loadout and wallet, stock, restock and pause.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { interactionActions, interactionGuards } = await import("../scripts/system/utils/heist/interactions.js");
const { traders } = await import("../scripts/data/heist/Traders.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { ownsWeapon } = await import("../scripts/system/utils/heist/trading.js");

const DT = 1 / 30;
const MAPS = ["prototype", "downtown", "uptown", "docks"];

function boot(map = "prototype") {
  const world = createHeistWorld({ headless: true, seed: 7, map });
  const trader = world.entityManager.getEntityById("trader_black_market");
  const player = world.entityManager.getEntityById("player");
  const wallet = player.getComponent("WalletComponent");
  const sys = world.systems.trader;
  return { world, trader, player, wallet, sys, holder: player.getComponent("WeaponHolderComponent") };
}
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};

test("every map has one trader, standing on open ground away from the start", () => {
  for (const map of MAPS) {
    const { world, trader, player } = boot(map);
    assert.ok(trader, `${map}: trader exists`);
    const tp = trader.getComponent("Position");
    const pp = player.getComponent("Position");
    assert.ok(Math.hypot(tp.x - pp.x, tp.y - pp.y) > 300, `${map}: not at the start`);
    assert.equal(trader.getComponent("InteractableComponent").action, "trade");
  }
});

test("interacting pauses gameplay, closing resumes it, repeatedly", () => {
  const { world, trader, player, sys } = boot();
  const tp = trader.getComponent("Position");
  player.getComponent("Position").x = tp.x + 20;
  player.getComponent("Position").y = tp.y;
  for (let n = 0; n < 3; n++) {
    interactionActions.trade(player, trader);
    assert.ok(sys.isOpen);
    assert.ok(world.missions.paused);
    const t0 = world.clock.now;
    run(world, 1);
    assert.equal(world.clock.now, t0, "sim clock frozen while browsing");
    sys.close();
    assert.ok(!sys.isOpen);
    assert.ok(!world.missions.paused, "pause lifted");
    run(world, 0.5);
    assert.ok(world.clock.now > t0);
  }
  sys.close(); // closing twice is harmless
  assert.ok(!world.missions.paused);
});

test("buying a weapon spends cash, joins the loadout and uses stock", () => {
  const { world, trader, player, wallet, sys, holder } = boot();
  wallet.cash = 2000;
  sys.open(player, trader);
  const r = sys.buy("shotgun");
  assert.ok(r.ok);
  assert.equal(wallet.cash, 2000 - 800);
  assert.ok(ownsWeapon(player, "shotgun"));
  assert.equal(holder.weaponId, "shotgun", "equipped through the normal loadout");
  assert.equal(sys.buy("shotgun").reason, "OWNED");
  assert.equal(wallet.cash, 1200);
  void world;
});

test("an owned weapon is not bought twice; ammo needs the weapon and goes to its own reserve", () => {
  const { trader, player, wallet, sys, holder } = boot();
  wallet.cash = 1000;
  sys.open(player, trader);
  // ammo for a weapon not carried yet is kept for it, and does not go to the weapon in hand
  assert.ok(sys.buy("ammo_smg").ok);
  assert.equal(holder.reserve, 21);
  assert.equal(player.getComponent("LoadoutComponent").spare.smg, 50);
  wallet.cash = 1000;
  const reserve = holder.reserve;
  assert.ok(sys.buy("ammo_pistol").ok);
  assert.equal(holder.reserve, reserve + 14);
  assert.equal(wallet.cash, 950);
  // a stowed weapon's ammo goes to that weapon, not to whatever is in hand
  wallet.cash = 5000;
  sys.buy("shotgun");
  sys.buy("smg");
  assert.equal(player.getComponent("LoadoutComponent").slots.find((s) => s.weaponId === "smg").mag + player.getComponent("LoadoutComponent").slots.find((s) => s.weaponId === "smg").reserve, 75, "magazine + the 50 bought earlier");
  assert.equal(sys.buy("shotgun").reason, "OWNED");
  const loadout = player.getComponent("LoadoutComponent");
  const pistol = loadout.slots.find((s) => s.weaponId === "pistol");
  const before = pistol.reserve;
  assert.ok(sys.buy("ammo_pistol").ok);
  assert.equal(pistol.reserve, before + 14);
});

test("cannot buy beyond cash, and the cash never goes below zero", () => {
  const { trader, player, wallet, sys } = boot();
  wallet.cash = 799;
  sys.open(player, trader);
  assert.equal(sys.rows().find((r) => r.id === "shotgun").reason, "CAN'T AFFORD");
  assert.equal(sys.buy("shotgun").reason, "CAN'T AFFORD");
  assert.equal(wallet.cash, 799);
  assert.ok(!ownsWeapon(player, "shotgun"));
});

test("stock is limited, persists, and refreshes on the sim clock wherever the player is", () => {
  const { world, trader, player, wallet, sys } = boot();
  wallet.cash = 1000;
  const total = traders.black_market.offers.find((o) => o.id === "ammo_pistol").stock;
  sys.open(player, trader);
  for (let i = 0; i < total; i++) assert.ok(sys.buy("ammo_pistol").ok);
  assert.equal(sys.buy("ammo_pistol").reason, "SOLD OUT");
  sys.close();
  // the player leaves; time passes; stock stays out until the period is up
  player.getComponent("Position").x += 2000;
  run(world, traders.black_market.refreshSeconds - 30);
  sys.open(player, trader);
  assert.equal(sys.buy("ammo_pistol").reason, "SOLD OUT");
  sys.close();
  run(world, 60);
  sys.open(player, trader);
  assert.ok(sys.buy("ammo_pistol").ok, "restocked");
});

test("the trader being down, or the buyer dying, ends the visit and lifts the pause", () => {
  const { world, trader, player, sys } = boot();
  trader.getComponent("BodyComponent").dead = true;
  assert.equal(interactionGuards.trade(player, trader), "TRADER DOWN");
  trader.getComponent("BodyComponent").dead = false;
  sys.open(player, trader);
  player.getComponent("BodyComponent").dead = true;
  world.step(DT);
  assert.ok(!sys.isOpen);
  assert.ok(!world.missions.paused);
});

test("a trader who is killed is replaced, with the same shelf, once the player has been away long enough", () => {
  const { world, trader, player, wallet, sys } = boot();
  const home = trader.getComponent("TraderComponent").home;
  wallet.cash = 5000;
  sys.open(player, trader);
  sys.buy("ammo_pistol");
  sys.close();
  trader.getComponent("BodyComponent").dead = true;
  const all = () => world.entityManager.world.filter((e) => e.getComponent("TraderComponent"));
  // near the spot: nothing comes
  player.getComponent("Position").x = home.x + 30;
  player.getComponent("Position").y = home.y;
  run(world, traders.black_market.replaceSeconds + 30);
  assert.equal(all().length, 1);
  assert.ok(!isAliveE(all()[0]));
  // far away: the clock runs
  player.getComponent("Position").x = home.x + 2500;
  run(world, traders.black_market.replaceSeconds + 5);
  const [fresh] = all();
  assert.equal(all().length, 1);
  assert.ok(isAliveE(fresh));
  assert.notEqual(fresh, trader);
  assert.deepEqual(fresh.getComponent("TraderComponent").stock, trader.getComponent("TraderComponent").stock, "the shelf is handed over");
  assert.deepEqual({ x: fresh.getComponent("Position").x, y: fresh.getComponent("Position").y }, home);
  assert.ok(!world.entityManager.world.includes(trader), "the body is gone");
});
const isAliveE = (e) => !e.getComponent("BodyComponent").dead;

test("spending cash sets back a money objective, never below zero", () => {
  const { world, trader, player, wallet, sys } = boot();
  const objective = () => world.missions.activeMain().objectives[0];
  const emit = (name, payload) => ServiceLocator.resolve("game", "EventSystem").emit(name, payload);
  wallet.cash = 1000;
  emit("G_MONEY_STOLEN", { actorId: "player", amount: 1000, source: "loot" });
  assert.equal(objective().current, 1000);
  sys.open(player, trader);
  sys.buy("silencer");
  assert.equal(objective().current, 100);
  assert.equal(wallet.cash, 100);
  assert.equal(sys.buy("silencer").reason, "FITTED");
});
