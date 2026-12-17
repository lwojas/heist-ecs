import { System } from "../System.js";
import { law } from "../../data/heist/Law.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { now, getPlayer, isAlive, entityManager, trace, log } from "../utils/heist/world.js";
import { canSeePoint, hearing, describeAppearance, addFact, fuzzPosition, establishmentAt } from "../utils/heist/perception.js";
import { dist } from "../utils/heist/geometry.js";
import { assessFind } from "../utils/heist/nonlethal.js";

// Information propagation. Nothing in the world is globally known: crimes and
// noises are delivered only to NPCs who could see or hear them, and each of
// them stores what they personally perceived (KnowledgeComponent).
export class InformationSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, [
      "KnowledgeComponent",
      "Position",
      "ActorComponent",
    ]);
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.CRIME, (ev) => this.onCrime(ev));
    events.on(HeistEvents.NOISE, (ev) => this.onNoise(ev));
  }

  // Continuous observation: who can currently see the player (and their weapon)
  update(dt) {
    const player = getPlayer();
    if (!player) return;
    const pp = player.getComponent("Position");
    const holder = player.getComponent("WeaponHolderComponent");
    const t = now();
    const scenes = this.crimeScenes();
    for (const observer of this.entities) {
      if (observer === player || !isAlive(observer)) continue;
      const sight = observer.getComponent("SightComponent");
      if (!sight) continue;
      sight.scanTimer -= dt;
      if (sight.scanTimer > 0) continue;
      sight.scanTimer = 0.25;
      const knowledge = observer.getComponent("KnowledgeComponent");
      if (observer.getComponent("ActorComponent").faction !== "player") this.noticeScenes(observer, knowledge, scenes, t);
      if (!canSeePoint(observer, pp.x, pp.y)) continue;
      knowledge.lastSeen.player = { x: pp.x, y: pp.y, t };
      if (holder.raised && holder.weaponId) {
        knowledge.lastSawArmed = t;
        const op = observer.getComponent("Position");
        if (observer.getComponent("ActorComponent").faction === "civilian") {
          addFact(knowledge, {
            type: "armed_person",
            how: "saw",
            x: pp.x,
            y: pp.y,
            t,
            perpId: player.id,
            tags: describeAppearance(player, dist(op.x, op.y, pp.x, pp.y)),
            weaponId: holder.weaponId,
            vehicleId: player.getComponent("AppearanceComponent").vehicleId,
          });
        }
      }
    }
  }

  // Evidence left lying around: dead bodies, and police cars with nobody in them whose crew were killed
  // (an empty car on its own is nothing: its officers may have gone after someone in another)
  crimeScenes() {
    const scenes = [];
    const em = entityManager();
    const manned = new Set();
    for (const e of em.world) {
      const task = e.getComponent("PoliceTaskComponent");
      if (task?.carId && isAlive(e)) manned.add(task.carId);
    }
    for (const e of em.world) {
      const pos = e.getComponent("Position");
      const body = e.getComponent("BodyComponent");
      if (body?.unconscious && !body.dead && !e.hasComponent("PlayerComponent")) {
        // Out cold is only news where it is anomalous: assessFind decides that when somebody actually looks
        scenes.push({ id: e.id, type: "unconscious", x: pos.x, y: pos.y, subject: e });
        continue;
      }
      if (body?.dead && !e.hasComponent("PlayerComponent")) {
        const police = e.getComponent("ActorComponent")?.faction === "police";
        // a body that police left (a lawful killing, Law.js) is found and gawked at, but there is nothing to report
        const lawful = !police && law.lawfulFactions.includes(body.killerFaction);
        scenes.push({ id: e.id, type: police ? "officer_down" : "body", x: pos.x, y: pos.y, lawful, berserkId: body.berserkId });
        continue;
      }
      const v = e.getComponent("VehicleComponent");
      if (v?.kind === "police" && v.crewLost && v.arrived && !v.leaving && !v.driverId && !manned.has(e.id)) {
        scenes.push({ id: e.id, type: "officer_down", x: pos.x, y: pos.y, berserkId: v.crewBerserkId });
      }
    }
    return scenes;
  }

  noticeScenes(observer, knowledge, scenes, t) {
    knowledge.seenScenes ??= new Set();
    for (const s of scenes) {
      if (knowledge.seenScenes.has(s.id) || !canSeePoint(observer, s.x, s.y)) continue;
      knowledge.seenScenes.add(s.id);
      if (s.type === "unconscious") {
        this.noticeUnconscious(observer, knowledge, s, t);
        continue;
      }
      const fact = addFact(knowledge, { type: s.type, how: "saw", x: s.x, y: s.y, t, perpId: null, tags: [], subjectId: s.id, berserkId: s.berserkId });
      if (s.lawful) fact.reported = true; // already dealt with: nobody calls it in, and police who find it do not radio it
      // Make the discovery visible: a feed line and a short label over the finder
      const mind = observer.getComponent("MindComponent");
      if (mind) {
        mind.noticeText = s.type === "officer_down" ? "FOUND OFFICER" : "FOUND BODY";
        mind.noticeUntil = t + 3;
      }
      log(`${observer.getComponent("ActorComponent").name} found ${s.type === "officer_down" ? "a downed officer" : "a body"}`, "witness");
    }
  }

  // Someone lying out cold. Where they are decides whether that is a find (a report) or nothing at all:
  // a resident asleep at home is not an incident, a person on the pavement is.
  noticeUnconscious(observer, knowledge, scene, t) {
    const find = assessFind(scene.subject);
    const mind = observer.getComponent("MindComponent");
    const name = observer.getComponent("ActorComponent").name;
    if (!find.suspicious) {
      trace(`${name} sees someone asleep (${find.context}): nothing to report`);
      return;
    }
    addFact(knowledge, { type: "unconscious", how: "saw", x: scene.x, y: scene.y, t, perpId: null, tags: [], subjectId: scene.id, severity: find.severity });
    if (mind) {
      mind.noticeText = "FOUND UNCONSCIOUS";
      mind.noticeUntil = t + 3;
    }
    log(`${name} found someone unconscious (${find.context}${find.count > 1 ? `, ${find.count} down` : ""})`, "witness");
  }

  onCrime(ev) {
    const perp = ev.perpetratorId ? entityManager().getEntityById(ev.perpetratorId) : null;
    const t = now();
    for (const observer of this.entities) {
      if (observer.id === ev.perpetratorId || !isAlive(observer)) continue;
      if (observer.getComponent("ActorComponent").faction === "player") continue;
      const op = observer.getComponent("Position");
      const isVictim = observer.id === ev.victimId;
      const sees = isVictim || canSeePoint(observer, ev.x, ev.y);
      if (!sees) continue;
      // A victim knows who hit them, unless it was a blast: that does not say who set it off
      const perpVisible = !ev.blast && perp && (isVictim || canSeePoint(observer, perp.getComponent("Position").x, perp.getComponent("Position").y));
      const holder = perp?.getComponent("WeaponHolderComponent");
      addFact(observer.getComponent("KnowledgeComponent"), {
        type: ev.type,
        how: "saw",
        x: ev.x,
        y: ev.y,
        t,
        perpId: perpVisible ? ev.perpetratorId : null,
        // how much they can make out depends on how far they are from the person, not from the event
        tags: perpVisible ? describeAppearance(perp, dist(op.x, op.y, perp.getComponent("Position").x, perp.getComponent("Position").y)) : [],
        weaponId: perpVisible && holder?.raised ? holder.weaponId : null,
        vehicleId: ev.vehicleId ?? (perpVisible ? perp.getComponent("AppearanceComponent")?.vehicleId : null),
        establishmentId: ev.establishmentId ?? null,
        severity: ev.severity,
      });
      // Seeing someone dropped by a taser alarms people within its panic radius; a dart is too quiet to
      if (ev.alarmRadius && dist(op.x, op.y, ev.x, ev.y) <= ev.alarmRadius) observer.getComponent("KnowledgeComponent").seenViolenceAt = t;
    }
  }

  // Propagation only: works out who perceived the sound and what they learned.
  // Deciding what it means (investigate, flee, ignore) is ReactionSystem's job.
  onNoise(ev) {
    const source = ev.sourceId ? entityManager().getEntityById(ev.sourceId) : null;
    const t = now();
    const indoors = !!establishmentAt(ev.x, ev.y);
    const heardBy = [];
    for (const listener of this.entities) {
      if (listener === source) continue;
      if (listener.getComponent("ActorComponent").faction === "player") continue;
      const heard = hearing(listener, ev.x, ev.y, ev.loudness);
      if (!heard) continue;
      heardBy.push(listener.getComponent("ActorComponent").name);
      const knowledge = listener.getComponent("KnowledgeComponent");
      const lp = listener.getComponent("Position");
      if (ev.kind === "gunshot") {
        const sourceVisible = !!source && canSeePoint(listener, ev.x, ev.y);
        knowledge.lastHeardShot = { byPolice: source?.getComponent("ActorComponent")?.faction === "police", x: ev.x, y: ev.y, t, dist: heard.dist, walls: heard.walls, clarity: heard.clarity, seen: sourceVisible, indoors, estimate: null, factId: null };
        if (sourceVisible) {
          addFact(knowledge, {
            type: "shooting",
            how: "saw",
            x: ev.x,
            y: ev.y,
            t,
            perpId: source.id,
            tags: describeAppearance(source, dist(lp.x, lp.y, ev.x, ev.y)),
            weaponId: source.getComponent("WeaponHolderComponent")?.weaponId ?? null,
          });
        } else {
          // Heard but not seen: the position is only a rough guess
          const guess = fuzzPosition(ev.x, ev.y, heard.dist * 0.25 + heard.walls * 60);
          const fact = addFact(knowledge, { type: "gunshot", how: "heard", x: guess.x, y: guess.y, t });
          knowledge.lastHeardShot.estimate = guess;
          knowledge.lastHeardShot.factId = fact.id;
        }
      } else if (ev.kind === "taser") {
        // A crackle is not a gunshot: no shot record (police read those), and not a report. It is something
        // odd over there, which people nearby may go and look at (ReactionSystem: investigate).
        const seen = !!source && canSeePoint(listener, ev.x, ev.y);
        const guess = fuzzPosition(ev.x, ev.y, heard.dist * 0.25 + heard.walls * 60);
        knowledge.lastHeardCommotion = { x: ev.x, y: ev.y, t, dist: heard.dist, walls: heard.walls, clarity: heard.clarity, seen, estimate: seen ? null : guess, factId: null, ambiguous: true };
      } else if (ev.kind === "glass") {
        const guess = fuzzPosition(ev.x, ev.y, heard.dist * 0.2 + heard.walls * 40);
        addFact(knowledge, { type: "burglary", how: "heard", x: guess.x, y: guess.y, t });
      }
    }
    trace(`sound ${ev.kind} r=${Math.round(ev.loudness)} at (${Math.round(ev.x)},${Math.round(ev.y)}) ${indoors ? "indoors" : "outdoors"}; heard by ${heardBy.length}: ${heardBy.slice(0, 6).join(", ")}`);
  }
}
