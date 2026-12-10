# NPC and police behaviour

How civilians and police decide what to do, which states exist, and how they hand off to each other. Read [AGENTS.md](AGENTS.md) for the design rules this follows. The most important one: **nothing is omniscient**. NPCs and police only act on what they saw, heard, or were told through a report.

## The information pipeline

```
Something happens        FirearmSystem, VehicleSystem, interactions, combat
        |
Propagation              HeistEvents.NOISE / CRIME  ->  InformationSystem
        |                (who could see or hear it, and how well)
Perception (knowledge)   KnowledgeComponent: facts, lastHeardShot, lastSeen,
        |                seenViolenceAt, seenScenes
Interpretation           ReactionSystem + utils/heist/decision.js (pure scoring)
        |
Behaviour                BehaviourSystem (civilians) / PoliceSystem (officers)
        |
Reports                  utils/heist/reports.js -> CrimeReportComponent
                         (the only way crime information reaches the police)
```

Each stage is separate on purpose. A sound is information about an event, and it never directly triggers panic or a police call. The same gunshot gives different behaviour depending on who hears it and where.

### Sounds

`HeistEvents.NOISE` is `{ x, y, loudness, kind, sourceId }`. `loudness` is the propagation radius in world px. `hearing()` in `perception.js` cuts the radius by 0.45 for each wall crossed and scales it by the listener's `HearingComponent.sensitivity`.

Weapon radii live in `data/heist/Weapons.js` (`noise`, times `SILENCER_NOISE_FACTOR` when silenced). The player's gunshot ring in `FxSystem` draws exactly this radius, so it can't drift from the simulation.

For a gunshot, `InformationSystem.onNoise` records on each listener's `KnowledgeComponent.lastHeardShot`:

| Field | Meaning |
|---|---|
| `x, y` | True source (used by police when they saw it) |
| `estimate` | Fuzzed guess civilians act on (null if the shooter was seen) |
| `dist, walls, clarity` | How far and how muffled |
| `seen` | Listener could see the source |
| `indoors` | Source was inside an establishment |
| `byPolice` | Source was an officer |
| `factId` | The "heard gunshot" fact this created |

### Facts

NPCs store what they perceived as facts (`addFact` in `perception.js`): `type`, `how` (`saw` or `heard`), position, time, `severity`, description tags. Similar facts merge. Severity decides whether the NPC phones it in (`callThreshold(civic)`).

Witnessed `violence`, `murder` and `shooting` set `seenViolenceAt`. Bodies and downed officers do not. A body is evidence, not an ongoing threat.

## Civilian behaviour

### Decision loop

`ReactionSystem` runs every ~0.2-0.3s per NPC. It gathers a context (distance to the player, is a gun pointed at me, can I see a raised weapon, how recently did I hear gunfire, how much violence did I see, are police near, is there an unexplained sound or an unseen body), scores every reaction in `decision.js`, and picks the best one. The current reaction gets a stickiness bonus so NPCs don't flicker. The result is written to `MindComponent.state`; `BehaviourSystem` carries it out.

Personality (`PersonalityComponent`, rolled from the role's ranges in `data/heist/Roles.js`) feeds the scores: `courage`, `aggression`, `compliance`, `civic` (likelihood of calling police). Role `weights` multiply individual reaction scores.

### States

| State | Meaning | Entered when | Leaves when |
|---|---|---|---|
| `idle` | Routine: stand, browse, walk, patrol | Default; `carryOn` wins | Another reaction wins |
| `comply` | Hands up, facing the threat | Aimed at (compliance high) | Threat gone; stays a few seconds after |
| `flee` | Run to a reachable spot away from the threat | Danger high, courage low | See panic reset below |
| `freeze` | Stop and face the threat | Surprised, low courage | Short timer |
| `hide` | Run to cover out of the threat's sight | Danger, cover available | Danger drops, or panic reset |
| `fight` | Armed NPC engages | Armed, aggressive/brave, danger | Danger drops |
| `report` | Make a phone call, or press a silent alarm | Calm again and they hold a fact worth reporting | Call done (4s phone, 1.2s radio, 0.6s button) |
| `investigate` | Walk toward an unexplained sound, look around | See below | Done looking, or danger pre-empts |
| `gawk` | Hover near a body at a distance, "WATCHING" | See below | 45-90s elapse, or danger pre-empts |
| `answer` | Stopped talking to an officer, "TALKING TO POLICE" | Officer is questioning them | Hold expires |
| `dead` | Corpse | Killed | n/a |

### Danger and panic

`assessDanger` adds up: being aimed at, a recent aim, seeing a raised weapon (more when close), recent gunfire (fades over 12s), witnessed violence (fades over 30s), injury. Police nearby then scale the total down (60%, only 20% if a gun is pointed at you).

**Panic has a ceiling.** If there is no immediate danger for `resetAfter` (60s), or `resetAfterWithPolice` (12s) when police are close, a fleeing/hiding/frozen NPC resets to calm and forgets the violence. Immediate danger means gunfire heard in the last 12s, a brandished gun in view, being aimed at, a recent aim, or being hurt. Any of these restarts the clock. A fleeing NPC who loses sight of the player for 9s also stops running.

**Police reassure.** Officers within 280px with a clear line of sight lower danger and shorten the reset.

### Investigating unexplained sounds

`unexplainedSound` (pure, in `decision.js`) rates a heard gunshot as ambiguous when it was heard through at least one wall, was not seen, and came from more than 90px away, and the NPC has no direct threat. The `investigate` score is `0.35 + 0.9 x courage`, so brave NPCs go and look and timid ones flee. A shot in the open or very close still goes through the normal flee scoring.

An investigating NPC remembers only the fuzzy estimate, never the true source or the player's position. It walks there, looks around for 3.5s (gives up after 25s), then finishes. While investigating, the "heard gunshot" fact is held back from reporting. If nothing new turned up, that fact is dismissed, otherwise it is released with whatever they found. Seeing an armed player, a body or the robbery goes through the normal sight paths and pre-empts the investigation.

### Bodies

Seeing a body or downed officer (`noticeScenes`) names the finder in the feed ("X found a body") and shows a "FOUND BODY" label for 3s. The finder phones it in first if they normally would. Otherwise, when calm, they pick a vantage point 130-220px away with a clear line of sight and go to `gawk` there, shuffling now and then. They never return to the same body. Courage only slightly changes how keen they are, and real danger always wins.

### Being questioned

When an officer questions an NPC (and they're not dodgy), the NPC enters `answer` for 0.8s at a time, refreshed while the officer is within 220px and in sight, even if they were fleeing. "Dodgy" means a non-staff NPC who is fighting or holding a raised weapon. Staff, such as armed guards defending the shop, are not suspects.

### Tuning

Reaction numbers are in `utils/heist/decision.js` (pure and unit-testable). Panic timers, police reassurance and gawking are in `data/heist/Panic.js`. Personalities and role weights are in `data/heist/Roles.js`.

## Police behaviour

### One authority: team posture

Every incident is a `CrimeReportComponent`. Its `posture` is the only team-level state, and it is changed only by `PoliceSystem.setPosture()`. Each officer's `PoliceTaskComponent.mode` follows the posture through `conform()`. Only scene-phase officers choose their own sub-mode.

```
                 officer hit/killed, non-police gunfire heard
        scene  ------------------------------------------->  hunt
          ^  \                                                 |  ^
          |   \  suspect identified + line of sight           |  |
          |    \------------------>  pursue  <----------------/  |
          |                           |   identified + contact   |
          |                           | contact lost >1.5s       |
          |                           +------------------------->+
          +-------- 32s with no contact (identified flag cleared) ----+
          any posture --------- report closes ---------> stand_down
```

Don't assign `task.mode` to hunt, pursue or stand_down anywhere else. Raise a lead or `hostileAt` on the report instead.

| Posture | Officer mode | Behaviour |
|---|---|---|
| `scene` | `investigate`, `search`, `question` | Normal police work on and around the scene |
| `hunt` | `hunt` | Converge on the report's freshest point, weapons raised if hostile, then sweep around it |
| `pursue` | `pursue` | Engage the suspect as a team |
| `stand_down` | `stand_down` | Walk back to the car and leave |

### Triggers (in `updatePosture`)

- **Identified:** `report.identified` is set when any officer's identification meter fills. With line of sight on the player (contact within 1.5s), the whole team goes to `pursue`. Officers who didn't identify the suspect are told over the radio.
- **Officer hit or killed by the player:** adds an `officer_down` / `officer_hit` lead at the victim's position and sets `report.hostileAt`. The team goes to `hunt`.
- **Gunfire:** a shot an officer heard that was not another officer's fire adds a `gunshot` lead (using the fuzzed estimate if unseen) and sets `hostileAt`. A colleague's shots never redirect the team.
- **Contact lost:** `pursue` falls back to `hunt`. After 32s with no contact, `hunt` returns to `scene`.

### Scene-phase sub-modes

| Mode | What the officer does |
|---|---|
| `investigate` | Walk to the report's freshest point. At <90px (or arrived) switch to `search` |
| `search` | Visit queued search points. Interiors of the incident's building first, then outdoor points working outward from the scene. Look around at each one |
| `question` | Either interview a witness or review CCTV, then return to `search` |
| `stand_down` | Return to the car; the car drives off |

A CCTV review is only started when a working camera at that establishment actually recorded something. Witnesses can be fleeing, and an officer calls them to a halt from 220px (see `answer` above). A witness who can't be reached is dropped after 12s. An armed or fighting non-staff NPC is flagged as a suspect: a `suspect` lead is added and urgency rises.

### Pursue

Officers with line of sight fire in bursts from a standoff distance (about 45% of weapon range) and advance in short bounds. Officers without line of sight advance on the **radio's last known position**, never the player's real one. Only an officer with line of sight updates it, once the suspect is identified. Officers in `pursue` within 34px build the arrest meter in `RunSystem`.

### Hunt

`hunt` reads its target from `pressurePoint(report)` every frame, the freshest of the last sighting and any lead, so one radio update moves everyone. Each officer approaches their own spot around the target, then sweeps to random points (commit until reached, wait 1.5s, 10s timeout). Officers push apart gently (`PathFollowSystem.separatePolice`) so they don't stack.

### Identification

An officer who sees the player accumulates suspicion each tick:

| Condition | Suspicion |
|---|---|
| Weapon raised, or recently shot | 3 |
| Matches the report's vehicle | 1.5 |
| Matches a description tag | 1 |
| Within the search area of the scene | 0.35 + urgency x 1.2 |

It is doubled if the report is already identified, then scaled by closeness (within `identifyRange`). When the meter reaches 1 the officer is identified: heat is added, the report is marked identified, and the posture logic takes over.

### Reports, leads, and escalation

**Reports** are filed by witnesses, alarms and CCTV (`fileReport`). A call about the same incident (same building, or within 260px) updates the existing report instead of making a new one.

**Leads** are `{ x, y, t, kind }` points of evidence: bodies, shots, officers down, suspects. `pressurePoint(report)` is the freshest. A lead near a building's walls attaches the report to that building so units search it.

**Novel versus corroborating calls.** A repeat call that adds nothing new (the same evidence within 90px) does not add heat or send more units. It raises the report's `urgency` (0..1) by 0.34. At urgency 0.5+ units stop questioning witnesses, they check search points up to twice as fast, and officers identify the player faster near the scene. Only a new lead, a more severe crime, or a real sighting escalates heat and the wanted level.

**Dispatch** (`DispatchSystem`) sends cars to the report's freshest point by road. Count, speed and weapons come from the wanted level in `data/heist/Wanted.js`. If every responder is dead or gone, a replacement is sent after 7s. The search area grows slowly with the age of the lead, capped at +160px.

**Cars.** A car that makes no progress for 2.5s reverses and retries up to twice, then the officers get out and walk the rest.

### Tuning

Everything numeric is in `data/heist/Wanted.js` (`wantedLevels`, `heatGain`, `wantedConfig`, `pressureConfig`).

## Debugging

Press **F2** in game for the debug overlay (sight cones, report markers). It also enables `trace()` console output for sounds, investigations, gawking and posture changes (`report_0: posture scene -> hunt`). Officer and NPC labels show their current sub-state.

The headless tests in `test/heist.sim.test.js` cover most of this. Use them as examples: `squadOnScene()` brings a unit to a scene, and `startHunt()` forces a hunt posture.
