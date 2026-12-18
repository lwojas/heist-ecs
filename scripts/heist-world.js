import { ServiceLocator } from "./services/ServiceLocator.js";
import { EventBus } from "./services/EventBus.js";
import { EntityManager } from "./services/EntityManager.js";
import { PrefabFactory } from "./services/PrefabFactory.js";
import { heistDefaults, stripSprites } from "./data/heist/Prefabs.js";
import { resolveMap } from "./data/heist/maps/index.js";
import { establishmentTemplates } from "./data/heist/Establishments.js";
import { runConfig } from "./data/heist/RunConfig.js";
import { seedRandom } from "./system/utils/heist/rng.js";
import { buildNav, renderCity, spawnCity } from "./system/utils/heist/cityBuilder.js";
import { spawnPoliceBaseline } from "./system/utils/heist/policeBaseline.js";
import { lampLayer, registerLampTextures, spawnLamps } from "./system/utils/heist/streetArt.js";
import { generateTextures } from "./system/utils/heist/textures.js";
import { spriteLayers } from "./system/utils/spriteLayers.js";
import { HackViewSystem } from "./system/heist/HackViewSystem.js";
import { OverloadSystem } from "./system/heist/OverloadSystem.js";
import { HackingSystem } from "./system/heist/HackingSystem.js";
import { PowerSwitchSystem } from "./system/heist/PowerSwitchSystem.js";
import { PowerSystem } from "./system/heist/PowerSystem.js";
import { LightingSystem } from "./system/heist/LightingSystem.js";
import { LightFxSystem } from "./system/heist/LightFxSystem.js";
import { VisibilityVolumeSystem } from "./system/heist/VisibilityVolumeSystem.js";
import { VisionMaskSystem } from "./system/heist/VisionMaskSystem.js";
import { NightVisionFxSystem } from "./system/heist/NightVisionFxSystem.js";
import { BlackoutFxSystem } from "./system/heist/BlackoutFxSystem.js";
import { DispersalFxSystem } from "./system/heist/DispersalFxSystem.js";
import { SmokeFxSystem } from "./system/heist/SmokeFxSystem.js";
import { FlashlightSystem } from "./system/heist/FlashlightSystem.js";
import { BlindnessSystem } from "./system/heist/BlindnessSystem.js";
import { VisionSystem } from "./system/heist/VisionSystem.js";
import { InformationSystem } from "./system/heist/InformationSystem.js";
import { CCTVSystem } from "./system/heist/CCTVSystem.js";
import { ReactionSystem } from "./system/heist/ReactionSystem.js";
import { BehaviourSystem } from "./system/heist/BehaviourSystem.js";
import { OffenceSystem } from "./system/heist/OffenceSystem.js";
import { PoliceWatchSystem } from "./system/heist/PoliceWatchSystem.js";
import { PoliceSystem } from "./system/heist/PoliceSystem.js";
import { PoliceMountSystem } from "./system/heist/PoliceMountSystem.js";
import { PoliceDirectorSystem } from "./system/heist/PoliceDirectorSystem.js";
import { UnconsciousSystem } from "./system/heist/UnconsciousSystem.js";
import { PathFollowSystem } from "./system/heist/PathFollowSystem.js";
import { LoadoutSystem } from "./system/heist/LoadoutSystem.js";
import { BodyScenesSystem } from "./system/heist/BodyScenesSystem.js";
import { StatusSystem } from "./system/heist/StatusSystem.js";
import { BerserkSystem } from "./system/heist/BerserkSystem.js";
import { MeleeSystem } from "./system/heist/MeleeSystem.js";
import { BombSystem } from "./system/heist/BombSystem.js";
import { RecoverySystem } from "./system/heist/RecoverySystem.js";
import { AftermathSystem } from "./system/heist/AftermathSystem.js";
import { FirearmSystem } from "./system/heist/FirearmSystem.js";
import { MovementSystem } from "./system/heist/MovementSystem.js";
import { VehicleSystem } from "./system/heist/VehicleSystem.js";
import { InteractionSystem } from "./system/heist/InteractionSystem.js";
import { ThrownSystem } from "./system/heist/ThrownSystem.js";
import { ThrowFxSystem } from "./system/heist/ThrowFxSystem.js";
import { DispersalSystem } from "./system/heist/DispersalSystem.js";
import { DispersalAvoidanceSystem } from "./system/heist/DispersalAvoidanceSystem.js";
import { RoofSystem } from "./system/heist/RoofSystem.js";
import { RunSystem } from "./system/heist/RunSystem.js";
import { ArrestSystem } from "./system/heist/ArrestSystem.js";
import { ActorSpriteSystem } from "./system/heist/ActorSpriteSystem.js";
import { HeistInputSystem } from "./system/heist/HeistInputSystem.js";
import { PrecisionSystem } from "./system/heist/PrecisionSystem.js";
import { LabelSystem } from "./system/heist/LabelSystem.js";
import { FxSystem } from "./system/heist/FxSystem.js";
import { BlastFxSystem } from "./system/heist/BlastFxSystem.js";
import { CCTVFxSystem } from "./system/heist/CCTVFxSystem.js";
import { CollarLightSystem } from "./system/heist/CollarLightSystem.js";
import { MissionSystem } from "./system/heist/MissionSystem.js";
import { NarrativeSystem } from "./system/heist/NarrativeSystem.js";
import { TraderSystem } from "./system/heist/TraderSystem.js";
import { TraderView } from "./system/heist/TraderView.js";
import { NarrativeView } from "./system/heist/NarrativeView.js";
import { MissionManager } from "./system/utils/heist/missions.js";
import { missionDefs } from "./data/heist/Missions.js";
import { HudSystem } from "./system/heist/HudSystem.js";
import { HeistDebugSystem } from "./system/heist/HeistDebugSystem.js";

// Builds the whole heist simulation: services, city, entities and systems.
// With { headless: true } nothing touches Phaser, so tests can run the full
// robbery -> witness -> report -> police loop in Node. The presentation
// systems (input, HUD, fx) only touch Phaser when constructed.
export function createHeistWorld({ headless = false, seed = runConfig.seed, map } = {}) {
  const cityLayout = typeof map === "object" && map ? map : resolveMap(map);
  seedRandom(seed);
  new EventBus("game");
  const entityManager = new EntityManager();
  const clock = { now: 0, dt: 0, realDt: 0, scale: 1, headless };
  const reg = (name, value) => ServiceLocator.register("game", name, value);
  reg("Clock", clock);
  reg("City", { layout: cityLayout, police: cityLayout.police, alarmIds: {} });
  reg("Roofs", { covers: [] });
  reg("Debug", { enabled: false });
  const missions = new MissionManager(missionDefs);
  reg("Missions", missions);
  reg("NavGrid", buildNav(cityLayout, establishmentTemplates));
  reg("Prefabs", new PrefabFactory(entityManager, headless ? stripSprites(heistDefaults) : heistDefaults, { entities: [] }));

  if (!headless) {
    generateTextures(game.width, game.height);
    game.cache.addImage("city", "", renderCity(cityLayout, establishmentTemplates));
    const bg = game.add.sprite(0, 0, "city");
    spriteLayers.bg0.add(bg);
    registerLampTextures();
    spawnLamps(cityLayout, spriteLayers[lampLayer]);
  }

  const player = spawnCity(cityLayout, establishmentTemplates);
  spawnPoliceBaseline();

  const systems = {
    lighting: new LightingSystem(),
    hacking: new HackingSystem(),
    power: new PowerSystem(), // after lighting: it drives the Illumination service that registers
    powerSwitch: new PowerSwitchSystem(),
    volumes: new VisibilityVolumeSystem(),
    dispersal: new DispersalSystem(),
    avoidance: new DispersalAvoidanceSystem(),
    flashlight: new FlashlightSystem(),
    vision: new VisionSystem(),
    information: new InformationSystem(),
    cctv: new CCTVSystem(),
    status: new StatusSystem(),
    reaction: new ReactionSystem(),
    behaviour: new BehaviourSystem(),
    offence: new OffenceSystem(),
    watch: new PoliceWatchSystem(),
    police: new PoliceSystem(),
    director: new PoliceDirectorSystem(),
    unconscious: new UnconsciousSystem(),
    berserk: new BerserkSystem(),
    bodyScenes: new BodyScenesSystem(),
    mount: new PoliceMountSystem(),
    pathFollow: new PathFollowSystem(),
    blindness: new BlindnessSystem(),
    overload: new OverloadSystem(),
    loadout: new LoadoutSystem(),
    melee: new MeleeSystem(),
    bomb: new BombSystem(),
    thrown: new ThrownSystem(),
    firearm: new FirearmSystem(),
    movement: new MovementSystem(),
    vehicle: new VehicleSystem(),
    interaction: new InteractionSystem(),
    roof: new RoofSystem(),
    aftermath: new AftermathSystem(),
    recovery: new RecoverySystem(),
    run: new RunSystem(),
    arrest: new ArrestSystem(),
    actorSprite: new ActorSpriteSystem(),
    mission: new MissionSystem(missions),
    narrative: new NarrativeSystem(),
    trader: new TraderSystem(),
  };
  reg("FirearmSystem", systems.firearm);
  reg("VehicleSystem", systems.vehicle);
  reg("TraderSystem", systems.trader);

  if (!headless) {
    systems.input = new HeistInputSystem();
    systems.precision = new PrecisionSystem();
    systems.label = new LabelSystem();
    systems.lightFx = new LightFxSystem();
    systems.smokeFx = new SmokeFxSystem();
    systems.dispersalFx = new DispersalFxSystem();
    systems.throwFx = new ThrowFxSystem();
    systems.blackoutFx = new BlackoutFxSystem();
    systems.nightVisionFx = new NightVisionFxSystem();
    systems.visionMask = new VisionMaskSystem();
    systems.fx = new FxSystem();
    systems.blastFx = new BlastFxSystem();
    systems.cctvFx = new CCTVFxSystem();
    systems.collar = new CollarLightSystem();
    systems.hackView = new HackViewSystem();
    systems.hud = new HudSystem();
    systems.narrativeView = new NarrativeView(systems.narrative);
    systems.traderView = new TraderView(systems.trader);
    systems.debug = new HeistDebugSystem();

    const vignette = game.add.sprite(0, 0, "vignette");
    vignette.fixedToCamera = true;
    spriteLayers.lighting.add(vignette);
  }

  // The opening scenario: the tormentor's main mission is active from the first frame
  systems.mission.begin("tormentor_intro");

  const run = () => entityManager.getEntityById("run").getComponent("RunStateComponent");

  // One simulation tick. System order is execution order (see README).
  function step(realDt) {
    clock.realDt = realDt;
    // A deliberate progression pause (a card, a completed objective's script) stops the simulation clock
    const paused = missions.paused;
    clock.dt = paused ? 0 : realDt * clock.scale;
    clock.now += clock.dt;
    const dt = clock.dt;
    const s = systems;
    if (!headless) game.physics.arcade.isPaused = paused;
    s.trader.update(realDt); // before the gate: it is what lifts the pause, and restocks on the sim clock
    if (run().status === "playing") {
      s.mission.update(realDt);
      s.narrative.update(realDt);
    }
    if (run().status === "playing" && !paused) {
      s.input?.update();
      s.precision?.update(realDt);
      s.loadout.update();
      s.hacking.update();
      s.power.update();
      s.powerSwitch.update();
      s.lighting.update();
      s.volumes.update(dt);
      s.dispersal.update(dt);
      s.flashlight.update();
      s.vision.update();
      s.information.update(dt);
      s.cctv.update(dt);
      s.avoidance.release(); // actors get their own routes back before anything decides
      s.status.update(); // expired statuses go before anyone decides
      s.reaction.update();
      s.behaviour.update(dt);
      s.offence.update(dt);
      s.watch.update(dt);
      s.police.update(dt);
      s.arrest.update(dt);
      s.director.update(dt);
      s.unconscious.update(dt);
      s.bodyScenes.update(dt);
      s.berserk.update(); // the last word on anyone berserk, before their goals are walked
      s.mount.update();
      s.avoidance.apply(); // then keep out of dispersal zones, just before PathFollowSystem steers
      s.pathFollow.update();
      s.blindness.update();
      s.overload.update();
      s.melee.update(dt);
      s.bomb.update(dt);
      s.thrown.update(dt);
      s.firearm.update(dt);
      s.movement.update(dt);
      s.vehicle.update(dt);
      s.interaction.update(dt);
      s.roof.update(realDt);
      s.aftermath.update();
      s.recovery.update(dt);
      s.run.update(dt, realDt);
    }
    s.actorSprite.update();
    s.label?.update();
    s.lightFx?.update(dt);
    s.smokeFx?.update(dt);
    s.dispersalFx?.update(dt);
    s.throwFx?.update();
    s.blackoutFx?.update(realDt);
    s.nightVisionFx?.update(realDt);
    s.visionMask?.update(realDt);
    s.fx?.update(dt);
    s.blastFx?.update(dt);
    s.cctvFx?.update(dt);
    s.collar?.update(realDt);
    s.hackView?.update();
    s.hud?.update();
    s.narrativeView?.update();
    s.traderView?.update();
    s.debug?.update();
  }

  return { entityManager, systems, clock, player, missions, step, layout: cityLayout, nav: ServiceLocator.resolve("game", "NavGrid"), run };
}
