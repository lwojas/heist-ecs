import { InputComponent } from "../components/tags/InputComponent.js";
import { OverlapComponent } from "../components/tags/OverlapComponent.js";
import { TriggerComponent } from "../components/TriggerComponent.js";
import { PhysicsDynamicComponent } from "../components/PhysicsDynamicComponent.js";
import { PlayerComponent } from "../components/tags/PlayerComponent.js";
import { SpriteComponent } from "../components/SpriteComponent.js";
import { StateMovementComponent } from "../components/StateMovementComponent.js";
import { Position } from "../components/TestComponents.js";
import { MovementComponent } from "../components/MovementComponent.js";
import { MotionShipComponent } from "../components/MotionShipComponent.js";
import { ShipPhysicsComponent } from "../components/ShipPhysicsComponent.js";
import { ShipExhaustComponent } from "../components/ShipExhaustComponent.js";
import { WeaponComponent } from "../components/tags/WeaponComponent.js";
import { WeaponControllerComponent } from "../components/WeaponControllerComponent.js";
import { InventoryComponent } from "../components/InventoryComponent.js";
import { TrackerComponent } from "../components/tags/TrackerComponent.js";
import { CheckConditionComponent } from "../components/CheckConditionComponent.js";
import { CameraFollowComponent } from "../components/CameraFollowComponent.js";
import { ProjectileComponent } from "../components/tags/ProjectileComponent.js";
import { AmmoComponent } from "../components/tags/AmmoComponent.js";
import { AmmoItemComponent } from "../components/tags/AmmoItemComponent.js";
import { LightComponent } from "../components/LightComponent.js";
import { AIStateComponent } from "../components/AIStateComponent.js";
import { EmotionComponent } from "../components/EmotionComponent.js";
import { FactionComponent } from "../components/FactionComponent.js";
import { NotorietyComponent } from "../components/NotorietyComponent.js";
import { PerceptionComponent } from "../components/PerceptionComponent.js";
import { HealthComponent } from "../components/HealthComponent.js";
import { IntelligenceComponent } from "../components/IntelligenceComponent.js";
import { ShadowComponent } from "../components/tags/ShadowComponent.js";
import { CollideComponent } from "../components/tags/CollideComponent.js";
import { PhysicsStaticComponent } from "../components/PhysicsStaticComponent.js";
import { NPCMotionComponent } from "../components/NPCMotionComponent.js";
import { NPCComponent } from "../components/tags/NPCComponent.js";
import { TriggerSendComponent } from "../components/tags/TriggerSendComponent.js";
import { PendulumStateComponent } from "../components/PendulumStateComponent.js";
import { DamageComponent } from "../components/tags/DamageComponent.js";
import { PatrolComponent } from "../components/PatrolComponent.js";
import { GoalComponent } from "../components/GoalComponent.js";
import { TargetComponent } from "../components/TargetComponent.js";
import { ControlIntentComponent } from "../components/ControlIntentComponent.js";
import { ActorComponent } from "../components/heist/ActorComponent.js";
import { AimComponent } from "../components/heist/AimComponent.js";
import { AlarmAccessComponent } from "../components/heist/AlarmAccessComponent.js";
import { AlarmComponent } from "../components/heist/AlarmComponent.js";
import { AppearanceComponent } from "../components/heist/AppearanceComponent.js";
import { BodyComponent } from "../components/heist/BodyComponent.js";
import { BombCollarComponent } from "../components/heist/BombCollarComponent.js";
import { BombComponent } from "../components/heist/BombComponent.js";
import { BuildingDamageComponent } from "../components/heist/BuildingDamageComponent.js";
import { AftermathComponent } from "../components/heist/AftermathComponent.js";
import { ThrownComponent } from "../components/heist/ThrownComponent.js";
import { DispersalZoneComponent } from "../components/heist/DispersalZoneComponent.js";
import { StatusComponent } from "../components/heist/StatusComponent.js";
import { ChalkOutlineComponent } from "../components/heist/ChalkOutlineComponent.js";
import { RecoveryComponent } from "../components/heist/RecoveryComponent.js";
import { CCTVComponent } from "../components/heist/CCTVComponent.js";
import { VisibilityVolumeComponent } from "../components/heist/VisibilityVolumeComponent.js";
import { FlashlightComponent } from "../components/heist/FlashlightComponent.js";
import { HackableComponent } from "../components/heist/HackableComponent.js";
import { HackerComponent } from "../components/heist/HackerComponent.js";
import { TargetActionsComponent } from "../components/heist/TargetActionsComponent.js";
import { PowerGroupComponent } from "../components/heist/PowerGroupComponent.js";
import { PowerSwitchComponent } from "../components/heist/PowerSwitchComponent.js";
import { EquipmentComponent } from "../components/heist/EquipmentComponent.js";
import { ItemCrateComponent } from "../components/heist/ItemCrateComponent.js";
import { LightSourceComponent } from "../components/heist/LightSourceComponent.js";
import { OffenderComponent } from "../components/heist/OffenderComponent.js";
import { PoliceStationComponent } from "../components/heist/PoliceStationComponent.js";
import { PoliceCommandComponent } from "../components/heist/PoliceCommandComponent.js";
import { CaseFileComponent } from "../components/heist/CaseFileComponent.js";
import { CrimeReportComponent } from "../components/heist/CrimeReportComponent.js";
import { EstablishmentComponent } from "../components/heist/EstablishmentComponent.js";
import { HearingComponent } from "../components/heist/HearingComponent.js";
import { HittableComponent } from "../components/heist/HittableComponent.js";
import { InteractableComponent } from "../components/heist/InteractableComponent.js";
import { InteractorComponent } from "../components/heist/InteractorComponent.js";
import { KnowledgeComponent } from "../components/heist/KnowledgeComponent.js";
import { LabelComponent } from "../components/heist/LabelComponent.js";
import { LootComponent } from "../components/heist/LootComponent.js";
import { MindComponent } from "../components/heist/MindComponent.js";
import { MoveComponent } from "../components/heist/MoveComponent.js";
import { PathFollowComponent } from "../components/heist/PathFollowComponent.js";
import { PersonalityComponent } from "../components/heist/PersonalityComponent.js";
import { PickupItemComponent } from "../components/heist/PickupItemComponent.js";
import { PoliceTaskComponent } from "../components/heist/PoliceTaskComponent.js";
import { PrecisionComponent } from "../components/heist/PrecisionComponent.js";
import { RoofComponent } from "../components/heist/RoofComponent.js";
import { RunStateComponent } from "../components/heist/RunStateComponent.js";
import { SearchableComponent } from "../components/heist/SearchableComponent.js";
import { SightComponent } from "../components/heist/SightComponent.js";
import { VehicleComponent } from "../components/heist/VehicleComponent.js";
import { TraderComponent } from "../components/heist/TraderComponent.js";
import { WalletComponent } from "../components/heist/WalletComponent.js";
import { WantedComponent } from "../components/heist/WantedComponent.js";
import { LoadoutComponent } from "../components/heist/LoadoutComponent.js";
import { WeaponCrateComponent } from "../components/heist/WeaponCrateComponent.js";
import { WeaponHolderComponent } from "../components/heist/WeaponHolderComponent.js";

export const componentClasses = {
  InputComponent: InputComponent,
  OverlapComponent: OverlapComponent,
  PhysicsDynamicComponent: PhysicsDynamicComponent,
  PlayerComponent: PlayerComponent,
  SpriteComponent: SpriteComponent,
  StateMovementComponent: StateMovementComponent,
  Position: Position,
  PhysicsStaticComponent: PhysicsStaticComponent,
  TriggerComponent: TriggerComponent,
  MovementComponent: MovementComponent,
  MotionShipComponent: MotionShipComponent,
  ShipPhysicsComponent: ShipPhysicsComponent,
  ShipExhaustComponent: ShipExhaustComponent,
  WeaponComponent: WeaponComponent,
  WeaponControllerComponent: WeaponControllerComponent,
  InventoryComponent: InventoryComponent,
  TrackerComponent: TrackerComponent,
  CheckConditionComponent: CheckConditionComponent,
  CameraFollowComponent: CameraFollowComponent,
  ProjectileComponent: ProjectileComponent,
  AmmoComponent: AmmoComponent,
  AmmoItemComponent: AmmoItemComponent,
  LightComponent: LightComponent,
  AIStateComponent: AIStateComponent,
  EmotionComponent: EmotionComponent,
  FactionComponent: FactionComponent,
  NotorietyComponent: NotorietyComponent,
  PerceptionComponent: PerceptionComponent,
  HealthComponent: HealthComponent,
  IntelligenceComponent: IntelligenceComponent,
  ShadowComponent: ShadowComponent,
  CollideComponent: CollideComponent,
  NPCMotionComponent: NPCMotionComponent,
  NPCComponent: NPCComponent,
  TriggerSendComponent: TriggerSendComponent,
  PendulumStateComponent: PendulumStateComponent,
  DamageComponent: DamageComponent,
  PatrolComponent: PatrolComponent,
  GoalComponent: GoalComponent,
  TargetComponent: TargetComponent,
  ControlIntentComponent: ControlIntentComponent,
  ActorComponent: ActorComponent,
  AimComponent: AimComponent,
  AlarmAccessComponent: AlarmAccessComponent,
  AlarmComponent: AlarmComponent,
  AppearanceComponent: AppearanceComponent,
  BodyComponent: BodyComponent,
  BombCollarComponent: BombCollarComponent,
  BombComponent: BombComponent,
  BuildingDamageComponent: BuildingDamageComponent,
  AftermathComponent: AftermathComponent,
  RecoveryComponent: RecoveryComponent,
  ChalkOutlineComponent: ChalkOutlineComponent,
  StatusComponent: StatusComponent,
  DispersalZoneComponent: DispersalZoneComponent,
  ThrownComponent: ThrownComponent,
  CCTVComponent: CCTVComponent,
  LightSourceComponent: LightSourceComponent,
  EquipmentComponent: EquipmentComponent,
  HackableComponent: HackableComponent,
  HackerComponent: HackerComponent,
  TargetActionsComponent: TargetActionsComponent,
  PowerGroupComponent: PowerGroupComponent,
  PowerSwitchComponent: PowerSwitchComponent,
  ItemCrateComponent: ItemCrateComponent,
  FlashlightComponent: FlashlightComponent,
  VisibilityVolumeComponent: VisibilityVolumeComponent,
  CaseFileComponent: CaseFileComponent,
  CrimeReportComponent: CrimeReportComponent,
  OffenderComponent: OffenderComponent,
  PoliceStationComponent: PoliceStationComponent,
  PoliceCommandComponent: PoliceCommandComponent,
  EstablishmentComponent: EstablishmentComponent,
  HearingComponent: HearingComponent,
  HittableComponent: HittableComponent,
  InteractableComponent: InteractableComponent,
  InteractorComponent: InteractorComponent,
  KnowledgeComponent: KnowledgeComponent,
  LabelComponent: LabelComponent,
  LootComponent: LootComponent,
  MindComponent: MindComponent,
  MoveComponent: MoveComponent,
  PathFollowComponent: PathFollowComponent,
  PersonalityComponent: PersonalityComponent,
  PickupItemComponent: PickupItemComponent,
  PoliceTaskComponent: PoliceTaskComponent,
  PrecisionComponent: PrecisionComponent,
  RoofComponent: RoofComponent,
  RunStateComponent: RunStateComponent,
  SearchableComponent: SearchableComponent,
  SightComponent: SightComponent,
  VehicleComponent: VehicleComponent,
  TraderComponent: TraderComponent,
  WalletComponent: WalletComponent,
  WantedComponent: WantedComponent,
  LoadoutComponent: LoadoutComponent,
  WeaponCrateComponent: WeaponCrateComponent,
  WeaponHolderComponent: WeaponHolderComponent,
};
