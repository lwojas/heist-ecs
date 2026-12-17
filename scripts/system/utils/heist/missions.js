import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { ServiceLocator } from "../../../services/ServiceLocator.js";
import { emit as busEmit } from "./world.js";

export const MissionStatus = { INACTIVE: "inactive", ACTIVE: "active", COMPLETED: "completed", FAILED: "failed", CANCELLED: "cancelled" };
const { INACTIVE, ACTIVE, COMPLETED, FAILED, CANCELLED } = MissionStatus;

const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const format = (o, v) => (o.type === "money" ? money(v) : String(v));
const defaultText = { money: "Steal {target}", reach: "Reach the marker" };

// Owns mission and objective state, and is the only thing that decides when they are done. Other systems
// report facts (`report`); presentation reads `view()`; progression listens to the events it emits.
// Not tied to any giver or objective type: a mission is data (see data/heist/Missions.js).
export class MissionManager {
  constructor(defs = {}, emit = busEmit) {
    this.emit = emit;
    this.missions = new Map();
    this.holds = new Set(); // reasons gameplay is paused (progression script, narrative card)
    this.lastMain = null;
    for (const def of Object.values(defs)) this.define(def);
  }

  define(def) {
    const mission = {
      id: def.id,
      title: def.title ?? def.id,
      description: def.description ?? "",
      type: def.type ?? "generic",
      category: def.category === "side" ? "side" : "main",
      giver: def.giver ?? null,
      status: INACTIVE,
      objectives: (def.objectives ?? []).map((o) => this.makeObjective(o)),
      presentation: structuredClone(def.presentation ?? {}),
      onStart: def.onStart ?? [],
      onComplete: def.onComplete ?? [],
      onFail: def.onFail ?? [],
    };
    this.missions.set(mission.id, mission);
    return mission;
  }

  makeObjective(o) {
    return { current: 0, optional: false, ...structuredClone(o), status: INACTIVE };
  }

  get(id) {
    return this.missions.get(id) ?? null;
  }

  // Gameplay is paused while anything holds it
  pause(reason) {
    this.holds.add(reason);
  }
  resume(reason) {
    this.holds.delete(reason);
  }
  get paused() {
    return this.holds.size > 0;
  }

  activeMain() {
    return [...this.missions.values()].find((m) => m.category === "main" && m.status === ACTIVE) ?? null;
  }
  activeSides() {
    return [...this.missions.values()].filter((m) => m.category === "side" && m.status === ACTIVE);
  }

  // Exactly one main mission may be active; a second is refused, never swapped in. `targets` overrides
  // objective targets for this run ({ objectiveId: n }).
  start(id, { targets = {} } = {}) {
    const m = this.get(id);
    if (!m || m.status === ACTIVE) return null;
    if (m.category === "main" && this.activeMain()) return null;
    m.status = ACTIVE;
    for (const o of m.objectives) {
      if (targets[o.id] != null) o.target = targets[o.id];
      o.status = ACTIVE;
    }
    this.emit(HeistEvents.MISSION_STARTED, this.ref(m));
    for (const o of m.objectives) this.emit(HeistEvents.OBJECTIVE_STARTED, { missionId: m.id, objectiveId: o.id });
    // an objective whose target is already met finishes straight away
    for (const o of [...m.objectives]) this.evaluate(m, o);
    return m;
  }

  // A running mission can be given a new objective ("Escape the police") without any new code
  addObjective(missionId, def) {
    const m = this.get(missionId);
    if (!m || m.status !== ACTIVE || m.objectives.some((o) => o.id === def.id)) return null;
    const o = this.makeObjective(def);
    o.status = ACTIVE;
    m.objectives.push(o);
    this.emit(HeistEvents.OBJECTIVE_STARTED, { missionId, objectiveId: o.id });
    this.evaluate(m, o);
    return o;
  }

  setObjectiveTarget(missionId, objectiveId, target) {
    const { m, o } = this.find(missionId, objectiveId);
    if (!o || o.status === COMPLETED) return false;
    o.target = target;
    this.emit(HeistEvents.OBJECTIVE_PROGRESS, { missionId, objectiveId, current: o.current, target });
    this.evaluate(m, o);
    return true;
  }

  // A fact from any gameplay system: { type, amount?, targetId? }. Every active objective of that type that
  // accepts it (same targetId, if the objective names one) advances; the manager decides what is complete.
  report(fact) {
    for (const m of [...this.missions.values()]) {
      if (m.status !== ACTIVE) continue;
      for (const o of [...m.objectives]) {
        if (o.status !== ACTIVE || o.type !== fact.type) continue;
        if (o.targetId != null && o.targetId !== fact.targetId) continue;
        if (o.target != null) {
          o.current = Math.max(0, o.current + (fact.amount ?? 1));
          this.emit(HeistEvents.OBJECTIVE_PROGRESS, { missionId: m.id, objectiveId: o.id, current: o.current, target: o.target });
        }
        this.evaluate(m, o, o.target == null);
      }
    }
  }

  // Completes the objective when its target is met (or at once when `force`), then the mission if that
  // was the last required objective.
  evaluate(m, o, force = false) {
    if (m.status !== ACTIVE || o.status !== ACTIVE) return;
    if (!force && !(o.target != null && o.current >= o.target)) return;
    o.status = COMPLETED;
    this.emit(HeistEvents.OBJECTIVE_COMPLETED, { missionId: m.id, objectiveId: o.id });
    const required = m.objectives.filter((x) => !x.optional);
    if (required.every((x) => x.status === COMPLETED)) this.finish(m, COMPLETED);
  }

  completeObjective(missionId, objectiveId) {
    const { m, o } = this.find(missionId, objectiveId);
    if (o) this.evaluate(m, o, true);
  }

  completeMission(id) {
    this.finish(this.get(id), COMPLETED);
  }
  failMission(id) {
    this.finish(this.get(id), FAILED);
  }
  cancelMission(id) {
    this.finish(this.get(id), CANCELLED);
  }

  finish(m, status) {
    if (!m || m.status !== ACTIVE) return;
    m.status = status;
    for (const o of m.objectives) if (o.status === ACTIVE) o.status = status;
    if (m.category === "main") this.lastMain = m;
    const name = { [COMPLETED]: HeistEvents.MISSION_COMPLETED, [FAILED]: HeistEvents.MISSION_FAILED, [CANCELLED]: HeistEvents.MISSION_CANCELLED }[status];
    this.emit(name, this.ref(m));
  }

  find(missionId, objectiveId) {
    const m = this.get(missionId);
    return { m, o: m?.objectives.find((x) => x.id === objectiveId) };
  }

  ref(m) {
    return { id: m.id, category: m.category, giver: m.giver };
  }

  objectiveText(o) {
    const text = o.text ?? defaultText[o.type] ?? o.type;
    return text.replace("{target}", o.target != null ? format(o, o.target) : "").replace("{current}", format(o, o.current));
  }

  // Everything the HUD needs, so it never works out progress for itself
  view() {
    const toView = (m) => ({
      id: m.id,
      title: m.title,
      giver: m.giver,
      category: m.category,
      status: m.status,
      objectives: m.objectives.map((o) => ({
        id: o.id,
        type: o.type,
        status: o.status,
        text: this.objectiveText(o),
        current: o.current,
        target: o.target ?? null,
        currentText: format(o, o.current),
        targetText: o.target != null ? format(o, o.target) : "",
        progress: o.target != null ? Math.min(1, o.current / o.target) : o.status === COMPLETED ? 1 : 0,
        marker: o.marker ?? null,
      })),
    });
    const main = this.activeMain() ?? this.lastMain;
    return { main: main ? toView(main) : null, sides: this.activeSides().map(toView) };
  }
}

export const getMissions = () => ServiceLocator.resolve("game", "Missions");
