# Contributing to HEIST (guide for agents and humans)

HEIST is a top-down systemic crime game built on this repo's 2D ECS engine (Phaser CE 2 + plain ES modules). Read [README.md](README.md) for what the game is and [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md) for the underlying engine. [BEHAVIOUR.md](BEHAVIOUR.md) documents how NPCs and police decide what to do (states, transitions, tuning). This file covers how to add features without breaking the design.

## Design rules (read these first)

1. **Systems and data, not scripts.** There are no bespoke missions or per-role code paths. A clerk is not special-cased: `Roles.js` gives numbers, shared systems do the rest. If you write `if (role === "clerk")` in a system, stop and put it in data or a component.
2. **No omniscience.** NPCs and police must never read the player's true position or crimes directly. Information reaches them only by:
   - sight (`canSeePoint`, with range, field of view and wall line-of-sight),
   - hearing (`hearing`, muffled by walls),
   - events delivered to those who perceived them (`InformationSystem`),
   - **reports** (`CrimeReportComponent`) filed by witnesses, alarms, CCTV or police statements.
   Police act on a report's location and last-known position, and must *see* the player to identify them. Never teleport police onto the player.
3. **A second establishment must not need new logic.** New locations are template entries in `data/heist/Establishments.js` plus a line in `CityLayout.js`.
4. **Player-friendly tuning.** The player is deliberately tougher and faster than enemies (see "Balance" below). Do not add effects that slow, disarm or one-shot the player.

## Layout

```
scripts/heist-world.js          Builds services, city, entities, systems; step() is the tick order
scripts/level-heist.js          Phaser state (create/update/shutdown) wrapping heist-world
scripts/data/heist/             Pure data: Roles, Establishments, CityLayout, Weapons, Blast, Wanted,
                                Crimes, LootTables, RunConfig, Prefabs, HeistEvents, VisualStyle
scripts/components/heist/       Data-only components (one class per file)
scripts/system/heist/           Systems (one class per file)
scripts/system/utils/heist/     Helpers: world.js (spawn/log/emit), perception.js, decision.js,
                                combat.js, reports.js, interactions.js, pathing.js, NavGrid.js,
                                cityBuilder.js, textures.js, rng.js, geometry.js, blast.js, bombs.js, buildings.js
                                Art: paint.js (shared canvas helpers), characterArt.js,
                                vehicleArt.js, facadeArt.js, propArt.js, roofArt.js, streetArt.js, groundArt.js,
                                blastArt.js (bomb, fireball, flames, rubble), damageArt.js (building damage)
test/heist.sim.test.js          Headless simulation tests
```

## Run and test

```
npm install
npm start            # serves the game (ES modules need http, not file://)
npm test             # node --test: engine tests + headless heist simulation
```

URL params: `?seed=123` changes the RNG seed, `?map=uptown` picks a map (see Maps). In the browser console `BasicGame.heist` exposes the world (`.entityManager`, `.systems`, `.player`, `.clock`). Press **F2** in game for the debug overlay (NPC states, police modes, sight cones, report markers).

**Always run `npm test` before committing.** Tests must be deterministic; see Gotchas.

## Maps

Maps live in `scripts/data/heist/maps/`. `index.js` lists them (`resolveMap(name)`, `?map=name` in the URL, `createHeistWorld({ map })`). `node tools/map-ascii.mjs [map]` prints one as text.

- **`downtown`** (default) is the designed city: roads, districts and landmarks are authored in `MapSpecs.js` (coordinates in cells of `CELL` px; change `MAP_SCALE` to resize); `DesignedMap.js` places the buildings from the space the roads leave.
- **`uptown`, `docks`** are pattern maps (`MapBuilder.js`): a road pattern plus a ring road, filled by simple lot rules.
- **`prototype`** is the original hand-placed block (`CityLayout.js`). Tests use it because they hard-code coordinates.

**Road hierarchy** (`RoadKit.js`): ring road (automatic, with a sidewalk outside it) > arterials (120px, long routes) > streets (100px, may stop at a T junction or, flagged `deadEnd`, end on purpose) > service lanes (80px+ vehicle lanes behind buildings, no sidewalk). A pedestrian-only alley is *not* a road: it is 40px of kept-clear ground (`layout.alleys`, `vehicle: false`), so car routing never enters it. Everything is on the 20px grid; `validateNetwork` rejects off-grid roads, accidental dead ends, roads too close together and disconnected pieces. To add a road, add a line to the spec (`at` centreline in cells, `from`/`to` as a cell number or `"@OTHER ROAD"` for a T junction).

**Districts** (`Districts.js`): `downtown`, `mixed`, `residential`, `industrial`. A district kind is data: row depth, how often the rear lane is a vehicle road, building mix on each side of the street (`south`/`north` pools), plain-building looks, and the density numbers the simulation reads (pedestrians, parked cars, patrol weight, lamp spacing). Add a kind there and a rect in the spec's `districts`.

**Frontage rows**: a block becomes street > row > rear lane > row > street. Templates have a `front` (the wall with the street door): south-front businesses go in the south row, north-front ones (jewellery, bank, electronics) in the north row, and both get their back or service door on the lane. `mustHave` lists buildings scenarios depend on (`corner_store`, `jewellers`, `petrol`).

**Businesses** (`Establishments.js` + `EstablishmentVariants.js`): variants are resized, re-branded copies of existing templates plus warehouse and workshop. Brand names and colours for repeated types are in `Brands.js` and applied per placed instance (`inst.facade`), so two corner shops look different.

**Car routing** (`system/utils/heist/roadGraph.js`): police cars route along road centrelines over a junction graph (`roadRoute`), not through `NavGrid.findPath`, so they take corners at junctions. Pedestrians still use the nav grid. A map change that breaks routing shows up in `test/city.layout.test.js` (cars driving service lanes and the dead-end court).

- **Per-map police**: a spec's `police: { baseline, stationCars }` overrides `Police.js` (read it through `policeSettings()`); `layout.beats` allocates foot patrols to districts.

- **Houses** (`residential`, `terrace`, `townhouse`) have a pitched roof (`roof: "pitched"`, painted by `paintPitchedRoof`) and a fenced back garden (`yard`: depth, gate). The garden is reserved ground behind the house (`apronOf(tpl).north`, `northOf` in `MapUtil`): map builders must leave it clear, and `yardOf(inst, tpl)` gives its rectangle and the gate, which is centred on the back door. The chainlink fence (`yardArt.js`) follows the perspective rule (rail on top, mesh as a tapered south face), and is low nav furniture: it stops movement, not sight, except at the gate.

## How to add a component

1. Create `scripts/components/heist/FooComponent.js`, data only:
   ```js
   export class FooComponent {
     constructor(entity, data = {}) {
       this.entity = entity;
       this.amount = data.amount ?? 1;
       this.list = structuredClone(data.list ?? []); // copy arrays/objects!
     }
   }
   ```
2. Import it and add `FooComponent: FooComponent` to `scripts/services/ComponentClasses.js`. The key **must equal the class name**; a missing registration is silently ignored.
3. Use it from a prefab in `data/heist/Prefabs.js` or in a `spawn()` call's component overrides.

Keep components free of logic. Tag components can take `""` as data.

## How to add a system

1. Create `scripts/system/heist/FooSystem.js` extending `System`:
   ```js
   import { System } from "../System.js";
   export class FooSystem extends System {
     constructor() {
       super();
       this.entities = this.entityManager.registerSystem(this, ["FooComponent", "Position"]);
     }
     update(dt) {
       for (const e of this.entities) { /* read this.entities fresh each frame */ }
     }
   }
   ```
2. Construct it in `heist-world.js` and call `update` from `step()`. **Call order is execution order.** Current order: input, precision, loadout, power, powerSwitch, lighting, volumes, flashlight, vision, information, cctv, reaction, behaviour, offence, watch, police, director, pathFollow, blindness, bomb, firearm, movement, vehicle (input -> car physics, collisions, then shoves pedestrians out of cars), interaction, roof, aftermath, run; then sprites, labels, fx, blast fx, collar light, hud, debug. Decisions come before movement, and movement before things that read positions.
3. If it needs Phaser (sprites, graphics, text, input), put it with the presentation systems (`input`, `precision`, `label`, `fx`, `collar`, `hud`, `debug`), which are only constructed when not headless. Logic systems must stay Phaser-free so tests can run them.
4. Cross-system communication: prefer components plus the helpers in `utils/heist`. For decoupled notifications use events (names in `HeistEvents.js`) via the `emit()` helper in `world.js`.

## How to add other things

- **Entity type**: add to `data/heist/Prefabs.js`; spawn at runtime with `spawn(type, overrides, uniqueId)` from `utils/heist/world.js` (never `new Entity` directly; `spawn` batches list rebuilds and strips sprites when headless).
- **NPC role**: add to `data/heist/Roles.js` (personality ranges, weapon, alarm access, reaction `weights`, routine). Place it in an establishment template's `npcs`.
- **Establishment**: add to `Establishments.js` (walls, doors, props, loot, alarms, cctv, npcs, searchables) and to `CityLayout.js`. Keep coordinates multiples of 20 (nav grid cell); walls are 20px thick (`WALL`).
- **Sound**: emit `HeistEvents.NOISE` with `{ x, y, loudness, kind, sourceId }`; `loudness` is the propagation radius in px (walls cut it, see `hearing`). `InformationSystem` only records what each listener perceived (`knowledge.lastHeardShot`, heard facts). Meaning is decided in `decision.js` (`unexplainedSound`, `investigate` score) and carried out by `BehaviourSystem`; never trigger panic or calls from the sound code. Player gunshot rings in `FxSystem` read the same event radius. F2 also enables `trace()` console output for sounds and investigations.
- **Police are about offenders, not the player.** Nothing in the police domain may reference the player (`getPlayer`, `faction === "player"`, an entity id). Who offended is `OffenderComponent`, written only by `OffenceSystem` from crime events; who police are after is `CrimeReportComponent.suspectId`, written only by `PoliceWatchSystem`; who is assigned where is `reportId`, written only by `PoliceDirectorSystem` (units that witnessed something request it with `witnessOf`); what a unit is doing is `PoliceTaskComponent.mode`, written only by `PoliceSystem`. New behaviour is a new rule over component state in the system that owns it, not a flag or a special case for a kind of actor. Perception (officers and patrol car crews) lives in `PoliceWatchSystem`; a new way of seeing or recognising a suspect goes there and must handle both.
- **A new crime**: emit `HeistEvents.CRIME` with `perpetratorId` set to whoever did it (any actor), and add its heat to `offenceHeat` in `Wanted.js`. Whether harm is lawful is `utils/heist/law.js` and `data/heist/Law.js`. A body killed by a lawful faction (`BodyComponent.killerFaction` in `lawfulFactions`) is still found and gawked at, but its fact is created already `reported`, so nobody calls it in and police who find it do not radio it. A civilian, a guard or something the player controls offends exactly as the player does.
- **Response size** comes from threat (`threatOf`, `tiers`, `reserve`, `engage` in `Police.js`), never from who the suspect is. Units in contact with a suspect are `engagedUntil` and are not reassigned. `PoliceCommandComponent.state` is derived from the incidents each tick; do not add an operational-state flag. The HUD's `WantedComponent` is only a projection of the controlled entity's offender record.
- **A new incident type**: add severity/label in `Crimes.js`, emit `HeistEvents.CRIME`, optionally add a `Police.js` `incidentTypes` entry (`anonymous`, `scoreBonus`). `utils/heist/blast.js` `detonate(x, y, opts)` is the example for an event with no author unless `byId` is given (see the remote bomb below).
- **Police state**: one authority. The *team posture* on the `CrimeReportComponent` (`scene | hunt | pursue | stand_down`) is changed only by `PoliceSystem.setPosture`, from radio-level facts (identification, officer hit/killed, non-police gunfire, lost contact). Officer `task.mode` follows it via `conform`; only scene-phase officers pick their own sub-mode (investigate/search/question). Never assign `task.mode` to hunt/pursue/stand_down elsewhere; raise a lead or `hostileAt` on the report instead.
- **Weapon loadout and melee**: any actor can carry several weapons. `LoadoutComponent` holds the slots (slot 0 is always bare hands) and the wheel state; `WeaponHolderComponent` stays the live view of the active slot, so firearm, sprite and perception code is unchanged. Change what an actor holds through `utils/heist/loadout.js` (`grantWeapon`, `selectSlot`, `addAmmo`); `reconcile` folds in anything that changed the holder directly (a drop, a disarm). Whoever controls an actor asks for a switch with `loadout.wantsSlot`, and the HUD wheel reads `getControlled()`, never the player. Melee is `AimComponent.wantsMelee` handled by `MeleeSystem`; bare hands swing `fists`. A melee weapon is a `Weapons.js` entry with `melee: true` (reach, halfWidth, swings, damage, `damageVs` by faction) and must never emit NOISE: only `HeistEvents.AUDIO` cues (for the audio layer). The swing is drawn as character frames, not an overlay: a weapon's `poses` (wind-up, strike per swing) and `heldPose` name frames painted in `characterArt.js`, chosen by `meleePose.js` and shown by `ActorSpriteSystem`, so a new melee weapon is data plus its frames.
- **Non-lethal play** (dart gun, taser, unconscious people): all numbers are in `data/heist/NonLethal.js`. `Weapons.js` entries with `nonlethal: "dart" | "taser"` are fired by `FirearmSystem` like any gun, but a hit calls `knockOut` (`utils/heist/nonlethal.js`) instead of `applyDamage`, they are never `raised` (not an armed person), and a dart makes no NOISE at all while the taser emits `kind: "taser"` (never a gunshot: no `lastHeardShot`, so police do not read it as gunfire; listeners get `lastHeardCommotion`, which can send them to look). Unconscious is `body.incapacitated` + `body.unconscious`, so `isAlive()` already keeps them out of perception, AI, movement and firing; `wake()` ends it (normal -> unconscious -> recovering -> normal, `phaseOf`). An unlawful knock-out is an `assault` CRIME emitted *after* they drop, so the victim learns nothing. Finding a sleeper goes through the same scene mechanism as bodies (`InformationSystem.crimeScenes`/`noticeScenes`): `assessFind` decides from where they lie (`contextAt`: building kind via `kindContext`, template `zones`, or open ground) and how many there are whether it is a find at all; a private home is nothing, anywhere else (or two or more together) is an `unconscious` fact that is reported like any other. The incident is local (`incidentTypes.unconscious/assault` `local`), has no suspect and no death, and `UnconsciousSystem` has an assigned officer wake the person after `police.investigateSeconds`, then closes the incident `lingerSeconds` after the last one is up. Several bodies add `perExtraBodyThreat` each to `threatOf`. A new non-lethal tool is a `Weapons.js` entry plus a block in `NonLethal.js`; a new context is a `contexts` entry.
- **Remote bomb and blasts**: `remote_bomb` in `Weapons.js` is `placed: true` (never fired: `FirearmSystem` skips it, input never raises it). `BombSystem` (before `FirearmSystem`, which updates `aim.fireHeld`) turns a fresh `wantsFire` into plant or detonate; there is no trigger-mode flag, it is derived (`inTriggerMode` in `utils/heist/bombs.js`: holds the bomb and has one planted). `detonate` applies `blastDamage` falloff, charges harm and the explosion crime to `byId`, damages buildings and spawns an `AftermathComponent`. All numbers (radius 504 = 70% of the 720px height, damage, falloff, recovery seconds) live in `data/heist/Blast.js`. **Buildings**: every establishment and solid block has a `BuildingDamageComponent` (`kind: "precinct"` houses `police_station`, which goes `offline`, so `PoliceDirectorSystem` dispatches nothing). Damage fills doors with `NavGrid.addRubble`: solid to anyone coming in but passable going out (`inwardX/Y`), so nobody is walled in; `AftermathSystem` reopens them and removes corpses in the blast zone when `recoverAt` passes. A second blast only pushes the timer back. Use `damageBuilding`/`recoverBuilding` in `utils/heist/buildings.js`, never touch the nav rubble directly. `BlastFxSystem` (presentation only) reads `EXPLOSION`, `BUILDING_DAMAGED/RECOVERED`, `AFTERMATH_CLEARED`, `BOMB_PLANTED`; fires and scorch are scenery nothing reads. Tests: `test/bomb.test.js` (jump the clock with `world.clock.now += n; systems.aftermath.update()` instead of simulating 90 s of police).
- **Lighting and visibility**: a light is an entity with `LightSourceComponent` (spawned from `lightsOf` in `cityBuilder.js`, tuned in `data/heist/Lighting.js`). Its gameplay state (`enabled`, `destroyed`, `groups`, derived `lit`) is changed only through the `Illumination` service (`setEnabled`, `destroy`; `setGroupPower` belongs to `PowerSystem`, see Power) so the grid stays current; a light is lit while enabled, intact and every group in `groups` is on (street lamps are in `street`, each establishment's lights in its own id). Gameplay asks `Illumination.levelAt(x, y)` (0..1); it never reads rendered pixels, and `LightFxSystem` only draws the same state (the `pools`, as additive sprites; nothing light-related is baked into the city bitmap). Sight is `SightComponent.range` (base) times `multiplier`, written each tick by `VisionSystem` from `visionOf` in `utils/heist/visibility.js`; every cause of poor sight (lighting now, smoke and equipment next) is one factor multiplied there, tuned in `data/heist/Visibility.js`. `canSeePoint` applies it, so new perception code should call that, not compare against `range`. A shootable light is a `HittableComponent` of kind `light`.
- **Smoke and other visibility volumes**: a `VisibilityVolumeComponent` (spawned by `releaseSmoke`, numbers in `data/heist/Visibility.js` `volumes`) is a patch of bad air that spreads, holds and thins. `VisibilityVolumeSystem` ages it and owns the `VisibilityVolumes` service: `multiplierAt(x, y)` is the factor for someone standing in it (multiplied into `visionOf`, separate from lighting) and `opacityAlong` is what `canSeePoint` uses to refuse a line of sight through thick air. Neither reaches through walls. Gas, fog or dust is another volume with its own numbers, not new perception code. The smoke bomb is `smoke_bomb` in `Weapons.js`: a `placed` weapon like the remote bomb whose `payload` is `smoke`; `bombs.js` picks what triggering does from `payload` and only triggers the kind in hand.
- **Blindness and torches**: `BlindnessSystem` (after `pathFollow`, before melee and firing, so it has the last word) takes anyone whose `SightComponent.blind` is set through `status` normal -> startled -> blinded -> normal (`data/heist/Visibility.js` `blindness`). While not normal they stop, stop firing and lower their weapon; their memory is untouched, they just cannot act on or add to it. It applies to civilians and police alike and never reads the player. Police carry a shoulder torch: `FlashlightSystem` switches it on when the light at the officer, *excluding their own torch* (`levelAt(x, y, excludeId)`), falls below the threshold, with hysteresis and a delay. The torch is the officer's own mobile `LightSourceComponent` (not in the grid; added at query time, in a cone), and `visionOf` lets a lit torch give sight along its beam out to `sightRange`, never through smoke and never normal range. Tuning is `lighting.flashlight` in `data/heist/Lighting.js`.
- **Power** (read this before adding anything that cuts the lights): *mechanisms produce actions, actions change ECS state, lighting reacts to ECS state.* The state is a `PowerGroupComponent` per group (`enabled`, `disabledUntil`, `reason`, `sourceId`; entity `power_<groupId>`), written only by `PowerSystem`, which is also the only caller of `Illumination.setGroupPower` (a test scans the sources for this). Anything that wants an outage calls `disablePowerGroup(groupId, seconds, PowerReason.X, sourceId)` from `utils/heist/power.js` (it emits `HeistEvents.DISABLE_POWER`; `restorePowerGroup` ends it early). Omit the duration for an outage that lasts until restored. Outages end on their own when `clock.now` passes `disabledUntil`; overlapping ones keep the latest deadline and the newest reason. A mechanism must never call `setEnabled`, `destroy` or `setGroupPower`, read a light, or have a blackout of its own: a hack, a tool, a shot transformer and a script all produce the same world, and `power.chain.test.js` checks it. Power is separate from light state: `enabled` and `destroyed` on a light are never changed by an outage, so a shot-out lamp stays out when power returns. Lengths are per reason in `power.outageSeconds` (`data/heist/Power.js`); a new cause is a `PowerReason` entry plus its length.
- **Targets, actions, mechanisms**: an entity lists what can be done to it in `TargetActionsComponent.actions` (a transformer: `DISABLE_POWER`). `performTargetAction(target, action, { reason, duration, sourceId })` in `utils/heist/targetActions.js` turns the action into its ECS request (`DISABLE_POWER` becomes `disablePowerGroup` on every group the box feeds) and refuses targets that do not offer it. An electrical tool or a hacking tool is a mechanism: find a target in range that `canPerform` the action, do whatever the mechanism involves (hold time, a minigame), then call `performTargetAction` with its own `PowerReason`. It needs no change to power or lighting code. A new action (camera `DISABLE_CAMERA`, door `UNLOCK`) is a name in `TargetAction`, a handler beside it, and an entry on the targets that offer it. This is not a general interaction framework and should not grow into one before a second action exists.
- **Power boxes**: a template's `transformer: { x, y, w, h }` (outside the building, a clear row between it and the wall; see `Establishments.js`) becomes a `transformer` entity with a `PowerSwitchComponent` (`groupIds`: the groups it feeds, by default the establishment id; `destroyed`: the box is wrecked), a `TargetActionsComponent`, health, and a `toggle_power` interaction. The interaction is only the development switch: it is a mechanism (reason `DEV_SWITCH`, no duration) like any other. The box holds no power state, so the sprite (`transformer_on/_off`, picked in `ActorSpriteSystem`) and the prompt (`PowerSwitchSystem`) cannot disagree with the lights. Shooting it (`HittableComponent` kind `transformer`) to zero health sets `destroyed`, disables its interaction and requests a `TRANSFORMER_DESTROYED` outage; `PowerSwitchSystem` repairs the box (health back, interaction on) once its groups have power again. `transformerRect` moves the box to the mirror position if a street lamp is in the way. It follows the perspective rule: the footprint is the top, the south face hangs below as a tapered trapezoid, and the nav footprint is the top only. A new building type gets one by adding the field.
- **Dark rooms**: `BlackoutFxSystem` paints a black wash (`lighting.blackout`: `alpha`, `litAt`, `fade`) over each establishment in proportion to how little light is at its centre (`blackoutAlpha`), above people and furniture and under the roof. It is how a room with its power cut *looks* dark for the player even when the player-view mask is off; night vision's darkness compensation thins it for the wearer only. Presentation: it reads `Illumination` and never feeds back.
- **Equipment and the player's view**: items other than weapons are entries in `data/heist/Items.js` (a `slot`, a `vision` modifier by cause such as `darkness`/`smoke`, and a screen `view`). An actor wears them through `EquipmentComponent` and `utils/heist/equipment.js` (`grantItem`, `equip`, `toggleItem`, `visionModifier`, `viewOf`); `visionOf` reads the wearer's modifiers, so goggles help only the wearer and a new item needs no perception code. Items are found with `applyItem` kind `equipment` or an `ItemCrateComponent` (`itemCrates` in `WeaponCrates.js`). The player has a `SightComponent` (a plain one: give it `scanTimer` so it does not consume the seeded random sequence) so the same `VisionSystem` works for them; `BlindnessSystem` never freezes the player or whoever is controlled, and `VisionMaskSystem` darkens the screen beyond their effective range while `visibility.player.enabled` (off by default; F3 or `?playerVision=on`). `NightVisionFxSystem` is the goggles' camera overlay. Both are presentation only.
- **Weapon / equipment**: `Weapons.js` for weapons; item kinds are handled in `applyItem` in `utils/heist/interactions.js`; add world drops to `LootTables.js`.
- **Interaction**: add an `action` handler to `interactionActions` (and optionally `interactionGuards`) in `utils/heist/interactions.js`, then reference the action name from an `InteractableComponent`.
- **Crime type**: add severity and label in `data/heist/Crimes.js`, emit `HeistEvents.CRIME` where it happens. `InformationSystem` delivers it to witnesses; `ReactionSystem` decides who calls.
- **Wanted escalation / squad equipment**: `data/heist/Wanted.js` (levels, weapons, speed, officers per car, search radius, heat gains). How many units respond is `data/heist/Police.js`.
- **NPC reactions**: tune `utils/heist/decision.js` (pure scoring functions, easy to unit test) rather than adding states to systems.

## Style

- Plain ES modules, 2-space indent, double quotes, semicolons, trailing commas in multi-line literals. Match the surrounding code.
- One class per file, file name = class name. Components end in `Component`, systems in `System`.
- Comments explain *why* or the design intent in a line or two. Do not narrate what the code does. No commented-out code.
- Small composable systems and pure helper functions over large classes.
- Tunable numbers belong in `data/heist/`, not buried in systems. If you must hardcode one in a system, keep it a named constant at the top of the file.
- Use `log(text, kind)` from `world.js` for player-visible messages (kinds: info, good, alert, police, witness, combat).

## Visual style

All art is procedural canvas, painted from the tokens in `data/heist/VisualStyle.js`. That file is the baseline: new art must read as part of the same world as the police car, the people and the building faces. Rules:

1. **Ink outline on everything** (`style.outline`, `palette.ink`). Use `inked`, `limb`, `litBox` from `utils/heist/paint.js`; never a bare unoutlined fill.
2. **Three tones per surface**: lit edge, base, shade (`shade(hex, amount)`, `style.tone`). Static things (buildings, props, roofs) are lit from the top-left, so highlights sit on north/west edges and shadows fall south/east (`castShadow`).
3. **Anything that rotates shades symmetrically.** People and cars are baked once and rotated by the sprite, so give them a crowned or radial gradient about their own axis, not a directional highlight.
4. **Tall things show their south face** (`style.facade`): a trapezoid, wide at the roof and `inset` px narrower at the ground. Paint details flat, then `drawFacade` warps them onto the trapezoid (`facadeArt.js`), so windows and signs taper with the wall. Interior north walls use the same height and taper (`drawBackWall`). No drop shadows under buildings. Doors fill almost the full wall height. Buildings with no interior use the taller `style.facade.tall` wall (same angle) with windows near the top. Props, bins, pumps, pickups and the stash locker follow the same rule at small scale: footprint on top, tapered south face below (`perspectiveFace` in `paint.js`, items in `propArt.js`; add a depth and a face painter for a new kind). Rooftop plant (`roofArt.js`) follows the same rule. The ground (`groundArt.js`) is one of three surface variants per block (slabs, pavers, aggregate) with a 2-unit sidewalk along every kerb (kerb inside it), tactile paving at crossings, gutters and wear; roads are painted over it, so junctions never cut anything off. **Ground art lives on the 20px `UNIT` grid** (same as the nav grid): sidewalks, crosswalks, tactile paving, lane dashes, drains, lots and forecourts start and end on unit lines, and every surface pattern puts a joint on each unit line, so any surface meets any other cleanly. Keep new ground art, and layout coordinates, on multiples of `UNIT`. Curbs stop at junctions and corners stay square, so they don't fight the perspective (`drawRoads`); light pools use an eased falloff (`radial`) so they blend. Ambient light is dimmed by `style.ambientDim` as things are painted (`dimRect`, `dim`, and `register`, which dims textures); lights (`registerLight`, lamp pools, window and interior glow, beams) are added afterwards at full strength. Paint ambient surfaces first, lights last. The collar's status light (`CollarLightSystem`) flashes faster as `BombCollarComponent.timeLeft` falls; tune it in `runConfig.collarBlink`. Cars have a lit graphic (driven, or police en route) and a `_off` graphic (nobody driving, lenses dull); only the player's car throws beams and tail glows (`FxSystem.headlights`, tuned in `headlights` in `VisualStyle.js`). Lamps are one asset mirrored per side (`streetArt.js`), in two parts: the foot is baked into the city, the upright (tapered stem, branch, head showing its top and a short south face) is a static sprite per lamp in `fg4`, above cars and people, so nothing needs sorting per frame. Store signs are boards perched on the roof's south edge (`drawRoofSign`, painted into the roof so they fade with it). The first `block` px of an outer south wall is solid for navigation (`buildNav`); keep doors in sync via `doorRects`.
5. **Blood is restrained and data-driven**: `bloodFx` in `VisualStyle.js` (droplet counts by body region, speeds, lifetimes, stain and pool sizes, the red flinch). `FxSystem` throws a short Phaser emitter of droplets along the shot on `HIT`, adds a burst, a growing pool and a floor stain on `KILLED`, and tints the person red for a moment. The maths is in `utils/heist/bloodFx.js` (no Phaser, tested in `test/bloodFx.test.js`). Keep it to droplets and stains: no gibs.
5. **Muted world, colour only where it is light or a sign**: amber lamps, cold interior white, police red/blue, shop signs and awnings.
6. **Characters** face +x on a 40px canvas. Frames are `pawn_<role>[_gun|_up][_a|_b]` plus `pawn_<role>_dead`; `ActorSpriteSystem` picks the frame, and the walk cycle advances by distance travelled (`walk` in `VisualStyle.js`). A new role needs a `roleColors` entry only.
7. **Stores**: give an establishment template a `facade` block (`style`, `material`, `sign`, `signColor`, `awning`, `light`, `goods`) in `Establishments.js`. Houses take a `number` on their `CityLayout` entry. No code changes.
8. **The police cruiser is the reference car.** Civilian cars share its silhouette and add shading; do not restyle the cruiser without being asked.

## Gotchas

- **Time**: use the `dt` passed to `update`. It is scaled by precision mode's slow motion. Use `realDt` (second argument to `RunSystem`, first to presentation systems) for the collar timer and UI. `now()` is simulation time.
- **Randomness**: use `random`, `randRange`, `pick` from `utils/heist/rng.js`. Never `Math.random()` in game logic; the world is seeded so tests are reproducible.
- **Never hide a followed sprite with `sprite.visible = false`.** Phaser stops updating its transform and the camera follows a stale position. Use `alpha = 0` (the vehicle code does this).
- **Prefab data is shared by reference** across entities of a type. Component constructors must copy arrays and objects (`structuredClone`) or entities will mutate each other.
- **Component not working?** Check it is registered in `ComponentClasses.js`, and that the entity has every component a system requires.
- **Lists refresh on component add/remove.** Changing `entity.isEnabled` requires `entityManager.updateEntityLists(entity)`. Do not add/remove components in hot loops. Wrap bulk spawns in `spawnMany(fn)`.
- **EventBus warns** if you `emit` an event nobody listens to. Use the `emit()` helper in `world.js`, which skips events with no listeners.
- **Car physics**: cars are rigid bodies (`utils/heist/carPhysics.js`, pure maths): a bicycle tyre model for driving, oriented-box impulse collisions (mass, inertia, restitution, friction) for car-vs-car and car-vs-wall (NavGrid cells as static boxes), run in 3 substeps per tick by `VehicleSystem`. Weight and handling come from `data/heist/VehicleModels.js` (`model` on a vehicle, overridable with `handling: {...}`); the cliff between grip and slide is easy to overshoot, so retune with a headless run (see `test/heist.sim.test.js`, "vehicle models differ"). People on foot are *not* bodies: `MovementSystem` moves them as before, and `VehicleSystem.shoveWalkers` pushes anyone overlapping a car out of it each tick (stateless, so nobody can get pinned) and adds a fading `MoveComponent.knockX/Y` shove plus damage from a driven car. Space is the handbrake.
- **Nav grid**: `blocked` value 1 is a wall (blocks movement and sight), 2 is low furniture (blocks movement only). Sight and sound use walls only. Pathfinding (`findPath`) is A* on 20px cells with `roadOnly` for vehicles.
- **Key presses**: the input system polls keys for edges instead of using Phaser signals, because signals stack up on level restart. Keep it that way. When a key both ends one action and could start another (E exits a car and would re-enter it), ignore it until release.
- **Dead entities** stay in the world as corpses (`BodyComponent.dead`). Anything iterating actors must check `isAlive()`.
- **Roofs hide interiors**: labels and effects must check `coveredByRoof()` so they don't leak what is happening inside a building.
- **Police cars**: only a driven car (the player's) injures people; keep it that way or officers die stepping out.
- Position is authoritative. `ActorSpriteSystem` copies it to sprites; never move a sprite directly.

## Balance (deliberate, keep in mind)

- Player: 100 health, takes half damage, no single hit over 25% of max health, never slowed or disarmed by hits (`RunConfig.js`, `combat.js`). Walks 112, runs 185.
- Cops and all NPCs: 40 health (head shot or two body shots). Police walk about 66, sprint only when far, advance in short bounds, stop at about 45% of weapon range and fire in bursts.
- Cash is risk/reward: only deposited cash survives death or arrest.

## Testing guidance

`test/heist.sim.test.js` runs the whole world headless: `createHeistWorld({ headless: true, seed })`, then `world.step(1/30)`. Useful patterns: teleport the player, hold the weapon raised and aimed at an NPC to intimidate, call `interactionActions.take_loot(...)`, then step the world and assert on reports, police modes and wanted state. When fixing a behaviour bug, add a test that reproduces it. Tests that depend on NPC facing or timing should set that up explicitly.

## Known gaps / ideas

Ambulances and a real clean-up service, fire that hurts, chain-reacting bombs, cover-taking and flanking police, a real nav mesh for vehicles, vehicle-vs-vehicle collisions, more roles and establishments (office, warehouse), disguises that change the player's description, and audio. Browser rendering, vehicle driving, the arrest meter and precision mode have had little automated coverage; test them by playing.
