import { lighting } from "./Lighting.js";
import { power } from "./Power.js";
import { visibility } from "./Visibility.js";

// Entity types for the heist prototype. Same format as SharedData.js: each
// type maps component class names to constructor data. Roles layer their own
// numbers on top at spawn time (see Roles.js and the establishment spawner).
export const heistDefaults = {
  player: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "pawn_player", layer: "fg3" },
    PlayerComponent: "",
    InputComponent: "",
    CameraFollowComponent: "",
    ActorComponent: { role: "player", faction: "player", name: "YOU", radius: 9 },
    MoveComponent: { speed: 112, runMult: 1.65 },
    HealthComponent: { health: 100 },
    BodyComponent: {},
    WeaponHolderComponent: { weaponId: "pistol", mag: 7, reserve: 21 },
    AimComponent: {},
    LoadoutComponent: {},
    AppearanceComponent: { tags: ["dark_jacket", "jeans", "male"] },
    WalletComponent: {},
    WantedComponent: {}, // the HUD view of the player's OffenderComponent
    OffenderComponent: {},
    InteractorComponent: {},
    HackerComponent: {},
    PrecisionComponent: {},
    KnowledgeComponent: {},
    EquipmentComponent: {},
    SightComponent: { range: visibility.player.range, fov: Math.PI * 2, scanTimer: 0 }, // what the player sees: darkens the screen, never freezes them
  },

  npc: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "pawn_customer", layer: "fg2" },
    ActorComponent: { role: "customer", faction: "civilian", name: "NPC", radius: 9 },
    OffenderComponent: {},
    MoveComponent: { speed: 70, runMult: 1.9 },
    HealthComponent: { health: 40 },
    BodyComponent: {},
    StatusComponent: {},
    PersonalityComponent: {},
    MindComponent: {},
    SightComponent: { range: 360, fov: 2.3 },
    HearingComponent: {},
    KnowledgeComponent: {},
    WeaponHolderComponent: { weaponId: null },
    AimComponent: {},
    LoadoutComponent: {},
    AppearanceComponent: { tags: [] },
    PathFollowComponent: {},
    AlarmAccessComponent: {},
    LabelComponent: {},
  },

  officer: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "pawn_police", layer: "fg3" },
    ActorComponent: { role: "officer", faction: "police", name: "OFFICER", radius: 9 },
    MoveComponent: { speed: 66, runMult: 1.45 },
    // Deliberately fragile: one head shot or two body shots (the player is far tougher)
    HealthComponent: { health: 40 },
    BodyComponent: {},
    StatusComponent: {},
    SightComponent: { range: 420, fov: 2.2 },
    FlashlightComponent: {},
    LightSourceComponent: {
      kind: "flashlight",
      mobile: true,
      enabled: false,
      radius: lighting.flashlight.radius,
      intensity: lighting.flashlight.intensity,
      falloff: lighting.flashlight.falloff,
      cone: lighting.flashlight.cone,
      color: lighting.flashlight.color,
      beam: lighting.flashlight.beam,
      spill: lighting.flashlight.spill,
    },
    HearingComponent: { sensitivity: 1.2 },
    KnowledgeComponent: {},
    WeaponHolderComponent: { weaponId: "pistol", mag: 7, reserve: 99 },
    AimComponent: {},
    LoadoutComponent: {},
    AppearanceComponent: { tags: ["uniform"] },
    PathFollowComponent: {},
    PoliceTaskComponent: {},
    LabelComponent: { color: "#9fc4ff" },
  },

  vehicle: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "car_0", layer: "fg1" },
    VehicleComponent: {},
    HittableComponent: { radius: 22, kind: "vehicle" },
    InteractableComponent: { action: "enter_vehicle", prompt: "ENTER VEHICLE", range: 48 },
  },

  establishment: {
    Position: { x: 0, y: 0 },
    EstablishmentComponent: {},
    RecoveryComponent: {},
    BuildingDamageComponent: {},
  },

  // A building with no interior (a solid block, the precinct): it can still be damaged
  building: {
    Position: { x: 0, y: 0 },
    BuildingDamageComponent: {},
  },

  bomb: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "bomb", layer: "fg1" },
    BombComponent: {},
  },

  aftermath: {
    Position: { x: 0, y: 0 },
    AftermathComponent: {},
  },

  roof: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "roof", layer: "fg5" },
    RoofComponent: {},
  },

  loot: {
    Position: { x: 0, y: 0 },
    LootComponent: {},
    InteractableComponent: { action: "take_loot", prompt: "TAKE", range: 58 },
  },

  searchable: {
    Position: { x: 0, y: 0 },
    SearchableComponent: {},
    InteractableComponent: { action: "search", prompt: "SEARCH", range: 44, holdTime: 1.2 },
  },

  deposit: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "locker", layer: "fg1" },
    InteractableComponent: { action: "deposit", prompt: "DEPOSIT CASH", range: 54, holdTime: 0.9 },
  },

  weapon_crate: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "weapon_crate", layer: "fg1" },
    WeaponCrateComponent: {},
    InteractableComponent: { action: "open_crate", prompt: "OPEN CRATE", range: 44, holdTime: 0.6 },
  },

  // The state of one power group: no position, no sprite. PowerSystem creates one per group.
  // A trader's open crate of stock, set beside them: the thing that tells you where to look
  trader_stall: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "weapon_crate", layer: "fg1" },
  },

  power_group: {
    PowerGroupComponent: {},
  },

  // The power box outside a shop. Its texture is transformer_on / transformer_off, following the group's power
  transformer: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "transformer", layer: "fg1" },
    PowerSwitchComponent: {},
    TargetActionsComponent: { actions: ["DISABLE_POWER"] }, // what may be done to it
    HackableComponent: { hacks: ["disable_power"] }, // which hacks offer it
    HealthComponent: { health: power.transformer.health },
    HittableComponent: { radius: power.transformer.hitRadius, kind: "transformer" },
    InteractableComponent: { action: "toggle_power", prompt: "CUT POWER", range: 48, holdTime: 1.2 },
  },

  item_crate: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "weapon_crate", layer: "fg1" },
    ItemCrateComponent: {},
    InteractableComponent: { action: "open_item_crate", prompt: "OPEN CRATE", range: 44, holdTime: 0.6 },
  },

  pickup: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "pickup", layer: "fg1" },
    PickupItemComponent: {},
    InteractableComponent: { action: "pickup", prompt: "PICK UP", range: 38 },
  },

  // Where police dealt with a body (BodyScenesSystem): scenery on the ground, under everyone
  chalk_outline: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "chalk_outline", layer: "fg0" },
    ChalkOutlineComponent: {},
  },

  alarm: {
    Position: { x: 0, y: 0 },
    AlarmComponent: {},
  },

  smoke: {
    Position: { x: 0, y: 0 },
    VisibilityVolumeComponent: {},
  },

  thrown: {
    Position: { x: 0, y: 0 },
    ThrownComponent: {},
  },

  dispersal_zone: {
    Position: { x: 0, y: 0 },
    DispersalZoneComponent: {},
  },

  light: {
    Position: { x: 0, y: 0 },
    LightSourceComponent: {},
  },

  cctv: {
    Position: { x: 0, y: 0 },
    SpriteComponent: { spriteKey: "cctv_r", layer: "fg4" },
    CCTVComponent: {},
    HealthComponent: { health: 15 },
    HittableComponent: { radius: 9, kind: "cctv" },
  },

  crime_report: {
    CrimeReportComponent: {},
  },

  police_station: {
    Position: { x: 0, y: 0 },
    PoliceStationComponent: {},
  },

  case_file: {
    CaseFileComponent: {},
  },

  police_command: {
    PoliceCommandComponent: {},
  },

  run_state: {
    RunStateComponent: {},
  },
};

// Same prefabs without Phaser sprites, for headless simulation and tests
export function stripSprites(defaults) {
  const out = {};
  for (const [type, comps] of Object.entries(defaults)) {
    out[type] = { ...comps };
    delete out[type].SpriteComponent;
  }
  return out;
}
