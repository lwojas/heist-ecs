# The hacking tool

How the hacking tool works, and how to add to it. For the keys see [CONTROLS.md](CONTROLS.md#hacking); for the rules every contribution follows see [AGENTS.md](AGENTS.md).

The tool is **contextual**: it has no single "hack" action. The player enters **Hack Mode**, the world marks what can be hacked, and each target offers the hacks that make sense for *it*. The tool itself never knows what a hack does.

```text
H ─► Hack Mode ─► targets in range ─► the one under the cursor lists its hacks ─► click one
                                                                                    │
                                                          hack.execute(target) ◄────┘
                                                                  │
                                                       an existing ECS operation
                                          (power: DisablePowerGroup, death: killUnattributed, ...)
```

## What the player sees

- **H** enters Hack Mode (needs the hacking tool, an owned item found in the locker crates; it is not on the weapon wheel). H again, **Escape** or the **right mouse button** leaves without doing anything.
- Time slows to `hacking.timeScale` (0.15). Movement still works, slowed with everything else.
- Everything hackable within `hacking.range` is ringed and named. The one nearest the cursor shows a panel beside it listing its hacks. Greyed hacks say why they cannot be used (`COOLDOWN 47s`, `NO LINE OF SIGHT`, `POWER DISABLED`).
- **Left click** a row to use it. A target with exactly one hack is used by clicking the target itself. A target with several waits for a row to be chosen. Using a hack ends the mode; clicking an unavailable one keeps it open.
- While the mode is on the left button belongs to it: the weapon does not fire, and the click that ends the mode cannot fire either.

The two hacks that exist:

| Hack | Target | Effect |
|---|---|---|
| **Disable Power** | a transformer | cuts the power groups it feeds for a while, through the power system |
| **Overload Phone** | an NPC whose role carries a phone, with a clear line to them | cooks them for `fryTime` (a "fried" frame), then kills them with no attribution |

## How it fits together

| Piece | File | Job |
|---|---|---|
| Tuning | `data/heist/Hacking.js` | range, pick radius, time scale, panel size, per-hack cooldowns and numbers |
| `HackableComponent` | `components/heist/` | on a target: the ids of the hacks it supports (and an optional display `label`) |
| `HackerComponent` | `components/heist/` | on the player: raw input, Hack Mode state, candidates, options, cooldowns |
| Registry | `utils/heist/hacks.js` | `registerHack`, `hackDef`, `hackCooldown` |
| The hacks | `utils/heist/hackActions.js` | the definitions themselves |
| `HackingSystem` | `system/heist/` | **logic**: the mode, targeting, availability, cooldowns, dispatch, weapon lock, time scale |
| Panel layout | `utils/heist/hackPanel.js` | one pure layout, used to hit-test the cursor *and* to draw |
| `HackViewSystem` | `system/heist/` | **Phaser only**: tint, rings, panel. Reads state, decides nothing |
| `HeistInputSystem` | `system/heist/` | only reports cursor, primary button, H, Escape and the secondary button into `HackerComponent` |

Because all behaviour is in `HackingSystem` and the input is plain fields, the whole mode is tested headless (`test/hacking.test.js`): tests press H by setting `wantsToggle`, move the cursor by setting `aimX/aimY`, and click by toggling `pointerDown`.

`HackingSystem` runs in `step()` after input and before the power system, firing and melee. That order matters: it clears the weapon intents the input system just wrote, before anything acts on them.

### The three states of a hack

For each hack id on a target, `HackingSystem.optionsFor` decides:

- **Not applicable**: the target does not list it, the id is not registered, or `appliesTo(target)` is false. Not shown at all (an NPC with no phone, or already cooking).
- **Unavailable**: shown greyed with a reason: on cooldown, no line of sight, or `isAvailable(target, ctx)` returned a reason string.
- **Available**: can be clicked.

Keep "this does not apply to you" (hide) separate from "applies but not now" (show with a reason).

## A hack definition

```js
registerHack({
  id: "disable_power",            // unique; what HackableComponent.hacks lists
  name: "Disable Power",          // the row title
  description: "Cut power to connected buildings",  // the row subtitle when available
  lineOfSight: false,             // true: needs a clear line from the hacker (default false)
  cooldown: 0,                    // default seconds; data/heist/Hacking.js overrides it
  appliesTo: (target) => boolean,           // optional. false hides the hack
  isAvailable: (target, ctx) => null | "REASON",  // optional. a string greys it out with that text
  execute: (target, ctx) => boolean,        // does the effect; false means nothing happened (no cooldown)
});
```

`ctx` is `{ hacker, now }`. The tool handles everything else: targeting, range, line of sight, cooldown, the panel, the click, the event (`HACK_PERFORMED`) and the log line.

## Adding a hack

Say a `disable_camera` hack for CCTV cameras. Four small steps, none in the tool:

1. **Give the effect somewhere to live as ECS state.** A hack changes state; it does not do the thing. For power that is `PowerGroupComponent`; a camera needs the same idea, e.g. a `CCTVComponent.disabledUntil` that `CCTVSystem` reads. The systems that care react to the state, so the hack never knows about them.
2. **Add the operation** the hack will call. If the effect is "something you can do to a target", put it in the target/action layer: a name in `TargetAction` and a handler in `utils/heist/targetActions.js` (this is how Disable Power reaches the power system), and list it in the target's `TargetActionsComponent`. If it is a one-off, a small function in a `utils/heist/` file (like `startOverload`) is fine.
3. **Register the hack** in `utils/heist/hackActions.js`: id, name, description, `appliesTo` / `isAvailable` for the cases above, and an `execute` that calls the operation from step 2.
4. **Make targets offer it**: add the id to a prefab's `HackableComponent` (`data/heist/Prefabs.js`) or, for spawned things, to the spawn code (see `spawnNpc` in `cityBuilder.js`, which adds `overload_phone` for phone-carrying roles).

Add its numbers (cooldown, duration) to `hacking.hacks[id]` in `data/heist/Hacking.js`, then a test. The panel, the click, the cooldown and the cursor all work without further changes.

A target can have several hacks: list several ids. The panel grows a row for each, and a click on the target waits for a choice.

## Adding a kind of target

A target is whatever carries a `HackableComponent` and a `Position`. Nothing else is needed for it to be ringed and clickable. Give it the hack ids it supports; if a hack's `appliesTo` needs something on it (a `PowerSwitchComponent`, a phone), the entity needs that too. `label` on the component names it in the panel; otherwise the panel uses `ActorComponent.name`.

## Rules for hacks

These are why the tool stays easy to extend. `hacking.test.js` enforces the ones that can be scanned.

- **A hack must not touch the world directly.** No lights, power groups or health from a hack or the tool. Call an operation that changes ECS state (`performTargetAction`, `startOverload`) and let the systems react.
- **Hacking is silent.** Nothing a hack does may emit `NOISE`, `CRIME` or `SHOT`, or carry the player's position. The *consequences* can be loud (lights out, a body); the player's action is not.
- **Do not bypass the normal pipelines.** A lethal hack goes through `killUnattributed` (`combat.js`): the ordinary death, body, discovery and investigation, just with no shooter, so no crime, no heat and no `killerFaction`. Never add a "remove NPC" path or suppress the body.
- **Cooldowns are per hack**, a `clock.now` deadline in `HackerComponent.cooldowns[id]`. A hack that fails (`execute` returns false) costs nothing.
- **The tool never switches on a target's type or a hack's id.** If you find yourself writing `if (target is a camera)` in `HackingSystem`, the hack or the target is missing a capability instead.

## Tuning

All in `data/heist/Hacking.js`:

| Value | What it does |
|---|---|
| `range` | how far from the player a target can be (px) |
| `pickRadius` | how close the cursor must be to a target to point at it (px) |
| `timeScale` | game speed in Hack Mode (1 = normal; precision mode uses 0.2) |
| `panel` | the action list's size. A longer hack description needs a wider `width`; a test checks the registered ones fit |
| `hacks[id].cooldown` | seconds before that hack can be used again |
| `hacks.disable_power.duration` | outage seconds; `null` uses `power.outageSeconds.HACKED` in `data/heist/Power.js` |
| `hacks.overload_phone.fryTime` | seconds the victim is cooked before they die |

Outage lengths per cause are in `data/heist/Power.js`, so a hack, a tool and a wrecked transformer can differ without the lighting knowing.

## Slow-motion pause or not

Hack Mode slows time rather than stopping it, so hacking still carries pressure. It is a tuning choice: `timeScale` near 0 is a pause, 1 is no slowdown. There is currently no limit on how long the mode can be held (unlike precision mode's energy meter); if it is abused as free slow motion, add a cap there.

## Gotchas

- **Entity lists are replaced, not mutated.** `registerSystem` swaps in a fresh list on the system object whenever entities change. A system that stores the array it was returned goes stale. Use `this.entities`, or for a second list keep the holder object and read `holder.entities` each time (see `HackingSystem.targetList`).
- **One system owns the clock at a time.** Hack Mode and precision mode both slow time, so they are exclusive: entering one cancels the other, and `PrecisionSystem` does not write `clock.scale` while Hack Mode is on.
- **The panel and the hit-test share one layout** (`hackPanel.js`). Change a size there (or in `hacking.panel`) and both follow; do not measure rows in the view.
- **Visuals for a new effect** are separate from the hack. The phone overload's "fried" frame is a pawn pose painted in `characterArt.js` and chosen by `ActorSpriteSystem` from `BodyComponent.overloadUntil`. A new visual follows the same pattern: state on a component, a system or sprite rule that reads it.
- **Tests that run the world while Hack Mode is on run slowly** (the scale is 0.15). Cancel the mode first, as the tests in `hacking.test.js` do.

## Ideas this is built for

Disable Camera, Loop Camera, Unlock Door, Disable Alarm, Open Garage, Trigger Diversion, Spoof Security System, Disable Radio. Each is a target that lists the hack, a hack that calls an operation, and ECS state the relevant systems already watch or that you add.
