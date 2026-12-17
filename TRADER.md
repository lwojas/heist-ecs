# Black market trader

A utility screen for preparing before a job: a dealer in a secluded spot sells a small, limited selection of weapons, ammunition and supplies for carried cash. For the player-facing summary see [CONTROLS.md](CONTROLS.md); for conventions see [AGENTS.md](AGENTS.md).

## Player flow

Walk up to the dealer, press **E**, and the trading screen opens. Gameplay is paused while it is open. Click **BUY** (or W/S and Enter), then **CLOSE** (or Esc). You stay where you are and play resumes at once.

- Cash is `WalletComponent.cash` (carried, not banked). It is also progress towards a money objective: a purchase emits `MONEY_SPENT`, which sets the objective back by the price (never below zero).
- A button is greyed when you cannot buy: OWNED (weapon already carried), SOLD OUT, FITTED (silencer already on), or a plain greyed BUY when you cannot afford it (the price turns red).
- Ammo can be bought for a weapon you do not have yet. It waits in `LoadoutComponent.spare` and joins the weapon's reserve when you first get it. It never goes into the weapon in your hand.
- Buying a weapon goes through `grantWeapon`: it joins the weapon wheel and is equipped, like a pickup.

## Parts

| File | Role |
|---|---|
| `data/heist/Traders.js` | Trader definitions (`traders`), where they stand (`traderSites`) |
| `components/heist/TraderComponent.js` | One trader's shelf: `stock` by offer id, `restockAt`, `home`, `vacantFor` |
| `system/utils/heist/trading.js` | Pure rules: `offerRows`, `blockedReason`, `purchase`, `restockIfDue` |
| `system/heist/TraderSystem.js` | Screen state, the pause, restocking, replacement (logic, headless-testable) |
| `system/heist/TraderView.js` | The screen and its input (Phaser only) |
| `utils/heist/interactions.js` | `trade` action (opens the screen) and its guard (`TRADER DOWN`) |
| `utils/heist/cityBuilder.js` | `traderSpot`, `spawnTrader` |

## Data

An offer is `{ id, kind, price, stock }` plus what its kind needs:

| kind | extra fields | effect |
|---|---|---|
| `weapon` | `weaponId`, optional `ammo` | `grantWeapon`; refused if carried |
| `ammo` | `weaponId`, `amount`, optional `name` | `addAmmo(..., { stockpile: true })` |
| `supply` | `item` | `applyItem`, so anything it handles (a silencer, a medkit) works |

Per trader: `name`, `role` (an entry in `Roles.js`), `refreshSeconds`, `replaceSeconds`, `offers`. Only weapons that already exist in `Weapons.js` should be sold.

## Pause

Opening calls `MissionManager.pause("trader")`, the same hold a narrative card uses; `step()` then skips the gameplay systems. `TraderSystem.update` runs outside that gate, so it can lift the hold. It closes the visit if the player or the trader can no longer act (dead, out cold, in a vehicle). `close()` is idempotent, so the hold cannot get stuck. Opening sets `InteractorComponent.releaseFirst`, so a held E does not reopen the screen on resume. Buttons act on mouse *release*, so a click that closes the screen is over before play resumes.

## Stock and refresh

Stock is per shelf and persists. The first sale on a full shelf sets `restockAt = now + refreshSeconds` (game time, so it does not run while paused and does not need the player nearby); when it passes, every offer returns to its `stock`. A shelf never restocks while its screen is open, so nothing changes in front of the player.

## Placement

`traderSites` lists each trader with a `distance`. `traderSpot` picks the nearest pedestrian gap between buildings at least that far from the player's start (`layout.alleys`), falling back to beside the second stash locker on maps with no alleys. An open crate (`trader_stall` prefab) is set beside the dealer. The dealer rolls on its own RNG stream (`withSeed`), so adding a trader does not change seeded worlds.

## If the trader is killed

The prompt reads `TRADER DOWN`. After `replaceSeconds` of game time **counted only while the player is beyond the recovery `abandonDistance`**, the body is removed and a new dealer takes the spot with the same shelf, so killing him is not a way to restock. A trader who flees from his spot is not handled.

## Adding another trader

Add an entry to `traders` (and a role if it should look different, plus a `roleColors` entry) and a line in `traderSites`. No system changes are needed.
