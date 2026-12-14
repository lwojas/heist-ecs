import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { offenceHeat, wantedLevels, wantedConfig } from "../../data/heist/Wanted.js";
import { now, entityManager, log } from "../utils/heist/world.js";
import { levelForHeat, openReports } from "../utils/heist/reports.js";
import { caseFileFor } from "../utils/heist/caseFiles.js";

const MAX_OFFENCES = 20;

// Turns crimes into records on whoever committed them. A crime event names its perpetrator;
// this system writes what they did onto that actor's OffenderComponent and nothing else.
// It does not know or care whether the actor is the player: that is the point.
//
// It also owns how wanted an offender is: heat from offences, fading once police have not
// seen them for a while, and the level the HUD shows for the entity the player controls.
export class OffenceSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["OffenderComponent", "ActorComponent"]);
    ServiceLocator.resolve("game", "EventSystem").on(HeistEvents.CRIME, (ev) => this.onCrime(ev));
  }

  onCrime(ev) {
    const perp = ev.perpetratorId ? entityManager().getEntityById(ev.perpetratorId) : null;
    const off = perp?.getComponent("OffenderComponent");
    if (!off) return;
    const t = now();
    const victim = ev.victimId ? entityManager().getEntityById(ev.victimId) : null;
    const policeVictim = victim?.getComponent("ActorComponent")?.faction === "police";
    off.offences.push({ type: ev.type, severity: ev.severity ?? 0.5, t, x: ev.x, y: ev.y, victimId: ev.victimId ?? null });
    if (off.offences.length > MAX_OFFENCES) off.offences.shift();
    off.heat += (offenceHeat[ev.type] ?? (ev.severity ?? 0.5) * 10) + (policeVictim ? offenceHeat.policeVictim : 0);
    off.lastOffenceAt = t;
    if (ev.type === "murder") {
      off.kills++;
      if (policeVictim) off.policeKills++;
    }
  }

  update(dt) {
    const t = now();
    const reports = openReports().map((e) => e.getComponent("CrimeReportComponent"));
    const wanted = new Set(reports.map((r) => r.suspectId).filter((id) => id !== null));
    for (const e of this.entities) {
      const off = e.getComponent("OffenderComponent");
      // Fades while police have not seen them and they have not offended: unless police are still after them
      const floor = wanted.has(e.id) ? wantedLevels[1].heat : 0;
      if (t - Math.max(off.lastOffenceAt, off.lastSeenByPoliceAt) > wantedConfig.decayDelay && off.heat > floor) {
        off.heat = Math.max(floor, off.heat - wantedConfig.heatDecayPerSecond * dt);
      }
      const view = e.getComponent("WantedComponent");
      if (view) this.project(e, off, view, reports, t);
    }
  }

  // The HUD's view of the offender record belonging to whoever the player is controlling
  // `standing` follows the team posture of the incidents they are the suspect of, not heat: police can be
  // hunting someone whose heat is low, and the player must be able to tell when they are really clear
  project(e, off, view, reports, t) {
    const mine = reports.filter((r) => r.suspectId === e.id);
    const postures = mine.map((r) => r.posture);
    const standing = postures.includes("pursue") ? "pursued" : postures.includes("hunt") ? "hunted" : mine.length ? "identified" : off.heat > 0 ? "searched" : caseFileFor(e.id, t) ? "onfile" : "clear";
    const level = Math.max(levelForHeat(off.heat), mine.length ? 1 : 0);
    if (level > view.level) log(`WANTED LEVEL ${level}`, "alert");
    if (view.level > 0 && level === 0) log("You lost them. Wanted level cleared.", "good");
    view.heat = off.heat;
    view.level = level;
    view.identified = mine.length > 0;
    view.standing = standing;
    view.lastSeenAt = off.lastSeenByPoliceAt;
    view.unseenFor = Math.max(0, t - off.lastSeenByPoliceAt);
  }
}
