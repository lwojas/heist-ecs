// Melee, the weapon loadout and the weapon crates:
//   fists            10 damage, a small box in front of the attacker
//   knife            one hit kills a civilian, officers need two; a click is a two-swing combo
//   melee sound      nothing propagates (no NOISE), only AUDIO cues for the audio layer
//   loadout          any actor keeps several weapons, each with its own ammo; the wheel picks by angle
//   weapon crates    knife, SMG and shotgun just below the first stash locker
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { interactionActions, interactionGuards } = await import("../scripts/system/utils/heist/interactions.js");
const { grantWeapon, selectSlot, cycleSlot, slotViews, slotAtOffset, addAmmo } = await import("../scripts/system/utils/heist/loadout.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { meleePose } = await import("../scripts/system/utils/heist/meleePose.js");
const { weaponCrates } = await import("../scripts/data/heist/WeaponCrates.js");

const DT = 1 / 30;
const boot = (seed = 5, map = "prototype") => createHeistWorld({ headless: true, seed, map });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const em = (world) => world.entityManager.world;
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};
const civilian = (world) => em(world).find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
const officer = (world) => em(world).find((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId);
const hp = (e) => e.getComponent("HealthComponent").health;
const bus = () => ServiceLocator.resolve("game", "EventSystem");

// A clear patch of ground for a duel: the player faces +x with the target `gap` px ahead
function duel(world, target, gap = 24) {
  const spot = { x: 900, y: 880 };
  at(world.player, spot.x, spot.y);
  at(target, spot.x + gap, spot.y);
  world.player.getComponent("AimComponent").angle = 0;
  target.getComponent("Position"); // stays where it is placed; AI may wander, so freeze it
  for (const e of [target, world.player]) {
    const move = e.getComponent("MoveComponent");
    if (move) move.frozen = true;
  }
  return spot;
}
// One click: the button is held long enough to cover drawing the weapon, then released and the swings play out
function click(world, seconds = 1) {
  const aim = world.player.getComponent("AimComponent");
  aim.wantsMelee = true;
  run(world, 0.3);
  aim.wantsMelee = false;
  run(world, seconds);
}

// ---- bare hands ----------------------------------------------------------------------------------

test("with nothing in hand a punch does 10 damage", () => {
  const world = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.weaponId = null;
  const target = civilian(world);
  duel(world, target);
  const before = hp(target);
  click(world);
  assert.equal(before - hp(target), 10);
});

test("the hitbox is small: behind, out of reach and well off to the side all miss", () => {
  const world = boot();
  world.player.getComponent("WeaponHolderComponent").weaponId = null;
  const target = civilian(world);
  const spot = duel(world, target);
  const before = hp(target);
  at(target, spot.x - 24, spot.y); // behind
  click(world);
  at(target, spot.x + 90, spot.y); // too far
  click(world);
  at(target, spot.x + 24, spot.y + 50); // far to the side
  click(world);
  assert.equal(hp(target), before);
});

test("a wall between attacker and target stops the blow", () => {
  const world = boot();
  world.player.getComponent("WeaponHolderComponent").weaponId = null;
  const target = civilian(world);
  duel(world, target);
  const before = hp(target);
  const lineClear = world.nav.lineClear;
  world.nav.lineClear = () => false; // a wall in the way
  click(world);
  world.nav.lineClear = lineClear;
  assert.equal(hp(target), before);
  click(world);
  assert.ok(hp(target) < before, "and with a clear line it lands");
});

// ---- knife ---------------------------------------------------------------------------------------

test("one knife attack kills a civilian outright", () => {
  const world = boot();
  grantWeapon(world.player, "knife");
  assert.equal(world.player.getComponent("WeaponHolderComponent").weaponId, "knife");
  const target = civilian(world);
  duel(world, target);
  click(world);
  assert.equal(target.getComponent("BodyComponent").dead, true);
});

test("an officer takes 20 a swing: two swings kill, and the attack is two swings", () => {
  const world = boot();
  grantWeapon(world.player, "knife");
  const cop = officer(world);
  duel(world, cop);
  const aim = world.player.getComponent("AimComponent");
  const def = weapons.knife;
  aim.wantsMelee = true;
  run(world, 0.25); // the knife is drawn and the first swing has begun
  aim.wantsMelee = false;
  run(world, def.swingTime * def.hitAt); // the first swing has landed, the second has not
  assert.equal(hp(cop), 20, "first swing: half their health");
  run(world, def.swingTime + DT);
  assert.equal(cop.getComponent("BodyComponent").dead, true, "second swing finishes them");
});

// The character frames shown, in order, while a click plays out
function poses(world, seconds = 1.2) {
  const holder = world.player.getComponent("WeaponHolderComponent");
  const aim = world.player.getComponent("AimComponent");
  const seen = [];
  aim.wantsMelee = true;
  for (let i = 0; i < seconds / DT; i++) {
    world.step(DT);
    if (i === Math.round(0.3 / DT)) aim.wantsMelee = false;
    const pose = meleePose(holder);
    if (pose && seen.at(-1) !== pose) seen.push(pose);
  }
  return seen;
}

test("a knife attack is a thrust then a slash, each wound up then struck; fists are a guard then a jab", () => {
  const world = boot();
  grantWeapon(world.player, "knife");
  const holder = world.player.getComponent("WeaponHolderComponent");
  assert.equal(meleePose(holder), "knifeready", "the knife is visible in hand while carried");
  duel(world, civilian(world), 200);
  assert.deepEqual(poses(world), ["knifeready", "stabwind", "stab", "slashwind", "slash", "knifeready"]);
  selectSlot(world.player, 0);
  run(world, 1);
  assert.equal(meleePose(holder), null, "bare hands show the normal stance at rest");
  assert.deepEqual(poses(world), ["jabwind", "jab"]);
});

test("every character has a frame for each melee pose and for the ready knife", async () => {
  const { MELEE_POSES } = await import("../scripts/system/utils/heist/characterArt.js");
  const named = Object.values(weapons).flatMap((w) => [...(w.poses?.flat() ?? []), w.heldPose].filter(Boolean));
  for (const pose of named) assert.ok([...MELEE_POSES, "knifeready"].includes(pose), `art exists for ${pose}`);
});

test("melee makes no noise for anyone to hear, only audio cues", () => {
  const world = boot();
  const noise = [];
  const audio = [];
  bus().on(HeistEvents.NOISE, (ev) => noise.push(ev));
  bus().on(HeistEvents.AUDIO, (ev) => audio.push(ev.sound));
  grantWeapon(world.player, "knife");
  const target = civilian(world);
  duel(world, target);
  click(world);
  assert.equal(noise.length, 0, "nothing propagates");
  assert.ok(audio.includes("knife_swing") && audio.includes("knife_hit"), `cues: ${audio}`);
});

test("hurting someone with a blade is a crime like any other", () => {
  const world = boot();
  grantWeapon(world.player, "knife");
  const target = civilian(world);
  duel(world, target);
  click(world);
  const off = world.player.getComponent("OffenderComponent");
  assert.equal(off.kills, 1);
  assert.ok(off.heat > 0);
});

test("a swing cannot start while the last one is still recovering", () => {
  const world = boot();
  const target = civilian(world);
  world.player.getComponent("WeaponHolderComponent").weaponId = null;
  duel(world, target);
  const aim = world.player.getComponent("AimComponent");
  aim.wantsMelee = true; // held down
  run(world, 0.5);
  const hits = Math.round((40 - hp(target)) / 10);
  assert.ok(hits >= 1 && hits <= 2, `held for half a second: ${hits} punches, not one per tick`);
});

// ---- loadout -------------------------------------------------------------------------------------

test("every actor has bare hands in slot 0, and what they carry after it", () => {
  const world = boot();
  const views = slotViews(world.player);
  assert.deepEqual(views.map((v) => v.weaponId), [null, "pistol"]);
  assert.equal(views[1].active, true);
  assert.equal(slotViews(civilian(world)).length, 1, "an unarmed civilian has just their hands");
});

test("stowed weapons keep their own ammo", () => {
  const world = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.mag = 3;
  holder.reserve = 10;
  grantWeapon(world.player, "smg");
  assert.equal(holder.weaponId, "smg");
  assert.equal(holder.mag, weapons.smg.magSize);
  holder.mag = 11;
  selectSlot(world.player, 1); // back to the pistol
  assert.deepEqual([holder.weaponId, holder.mag, holder.reserve], ["pistol", 3, 10]);
  selectSlot(world.player, 2);
  assert.equal(holder.mag, 11);
});

test("switching cancels a reload and takes a moment", () => {
  const world = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  grantWeapon(world.player, "smg");
  holder.reload = 1;
  selectSlot(world.player, 1);
  assert.equal(holder.reload, 0);
  assert.ok(holder.cooldown > 0);
});

test("a switch requested through the loadout is carried out by the system, and cycling wraps", () => {
  const world = boot();
  const loadout = world.player.getComponent("LoadoutComponent");
  grantWeapon(world.player, "knife");
  loadout.wantsSlot = 0;
  world.step(DT);
  assert.equal(world.player.getComponent("WeaponHolderComponent").weaponId, null);
  assert.equal(loadout.wantsSlot, null);
  cycleSlot(world.player, -1);
  assert.equal(world.player.getComponent("WeaponHolderComponent").weaponId, "knife", "back from fists wraps to the last slot");
});

test("a controlled NPC has the same wheel: any actor can carry and switch weapons", () => {
  const world = boot();
  const npc = civilian(world);
  assert.equal(grantWeapon(npc, "shotgun"), true);
  assert.equal(npc.getComponent("WeaponHolderComponent").weaponId, "shotgun");
  grantWeapon(npc, "knife");
  assert.deepEqual(slotViews(npc).map((v) => v.name), ["FISTS", "SHOTGUN", "KNIFE"]);
  selectSlot(npc, 1);
  assert.equal(npc.getComponent("WeaponHolderComponent").weaponId, "shotgun");
  const cop = officer(world);
  assert.deepEqual(slotViews(cop).map((v) => v.weaponId), [null, "pistol"]);
});

test("a disarmed or killed holder loses that weapon's slot but keeps the rest", () => {
  const world = boot();
  const npc = civilian(world);
  grantWeapon(npc, "smg");
  grantWeapon(npc, "knife");
  selectSlot(npc, 1); // SMG in hand
  applyDamage(npc, world.player, "torso", 100); // dead: drops what it holds
  world.step(DT);
  assert.deepEqual(slotViews(npc).map((v) => v.name), ["FISTS", "KNIFE"]);
});

test("ammo goes to the weapon it is for, even while that weapon is stowed", () => {
  const world = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  const before = holder.reserve;
  grantWeapon(world.player, "knife");
  addAmmo(world.player, "pistol", 14);
  assert.equal(holder.weaponId, "knife");
  assert.equal(holder.reserve, 0, "the knife takes no ammo");
  selectSlot(world.player, 1);
  assert.equal(holder.reserve, before + 14);
});

test("a second knife changes nothing, and a second SMG adds ammo", () => {
  const world = boot();
  grantWeapon(world.player, "knife");
  assert.equal(grantWeapon(world.player, "knife"), false);
  assert.equal(slotViews(world.player).length, 3);
  grantWeapon(world.player, "smg");
  const holder = world.player.getComponent("WeaponHolderComponent");
  const before = holder.reserve;
  assert.equal(grantWeapon(world.player, "smg", 25), false);
  assert.equal(holder.reserve, before + 25);
});

test("the wheel picks a slice by direction, with a dead zone in the middle", () => {
  assert.equal(slotAtOffset(4, 0, -100), 0, "straight up is the first slice");
  assert.equal(slotAtOffset(4, 100, 0), 1);
  assert.equal(slotAtOffset(4, 0, 100), 2);
  assert.equal(slotAtOffset(4, -100, 0), 3);
  assert.equal(slotAtOffset(3, 5, 5), null, "dead zone");
  assert.equal(slotAtOffset(1, 90, 90), 0, "one slice is every direction");
});

// ---- weapon crates -------------------------------------------------------------------------------

test("weapon crates sit just below the first stash locker and hold a knife, an SMG and a shotgun", () => {
  for (const map of ["prototype", "downtown"]) {
    const world = boot(5, map);
    const locker = em(world).find((e) => e.getComponent("InteractableComponent")?.action === "deposit").getComponent("Position");
    const crates = em(world).filter((e) => e.hasComponent("WeaponCrateComponent"));
    assert.deepEqual(crates.map((c) => c.getComponent("WeaponCrateComponent").weaponId).sort(), weaponCrates.map((c) => c.weaponId).sort(), map);
    for (const c of crates) {
      const p = c.getComponent("Position");
      assert.ok(p.y > locker.y && p.y - locker.y < 80 && Math.abs(p.x - locker.x) <= 60, `${map}: below the locker`);
      assert.equal(world.nav.isBlockedAt(p.x, p.y), false, `${map}: on open ground`);
    }
  }
});

test("opening a crate gives the weapon once", () => {
  const world = boot();
  const crates = em(world).filter((e) => e.hasComponent("WeaponCrateComponent"));
  const knife = crates.find((c) => c.getComponent("WeaponCrateComponent").weaponId === "knife");
  const smg = crates.find((c) => c.getComponent("WeaponCrateComponent").weaponId === "smg");
  assert.equal(interactionGuards.open_crate(world.player, knife), null);
  interactionActions.open_crate(world.player, knife);
  interactionActions.open_crate(world.player, smg);
  const names = slotViews(world.player).map((v) => v.name);
  assert.deepEqual(names, ["FISTS", "PISTOL", "KNIFE", "SMG"]);
  assert.equal(interactionGuards.open_crate(world.player, knife), "EMPTY");
  assert.equal(knife.getComponent("InteractableComponent").enabled, false);
  interactionActions.open_crate(world.player, knife);
  assert.equal(slotViews(world.player).length, 4, "taking it again does nothing");
});

test("an SMG taken from a fallen officer joins the loadout", () => {
  const world = boot();
  const cop = officer(world);
  cop.getComponent("WeaponHolderComponent").weaponId = "smg";
  cop.getComponent("WeaponHolderComponent").mag = 25;
  applyDamage(cop, world.player, "torso", 100);
  const drop = em(world).find((e) => e.getComponent("PickupItemComponent")?.item.weaponId === "smg");
  assert.ok(drop, "the officer dropped it");
  interactionActions.pickup(world.player, drop);
  assert.deepEqual(slotViews(world.player).map((v) => v.name), ["FISTS", "PISTOL", "SMG"]);
  assert.equal(world.player.getComponent("WeaponHolderComponent").weaponId, "smg");
});
