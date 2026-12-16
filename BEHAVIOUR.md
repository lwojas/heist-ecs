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

### Melee

Fists and the knife are `melee: true` entries in `Weapons.js`, swung by `MeleeSystem` for anyone who sets `AimComponent.wantsMelee` (bare hands swing `fists`). Fists do 10 damage. The knife does 40, or 20 against police, in a two-swing combo (a thrust, then a slash), so a civilian dies on the first swing and an officer on the second. How that reaches everyone else:

- **Nothing is heard.** Melee emits no `NOISE`, so there is no `lastHeardShot`, no gunshot lead for police, no investigating NPCs and no gunshot panic. It only emits `HeistEvents.AUDIO` cues for the audio layer, which the simulation never reads.
- **Only sight carries it.** Harm goes through `applyDamage`, so it is a `violence` or `murder` crime like any other, delivered to whoever can see it. A stabbing in an empty alley starts nothing until someone finds the body.
- **A raised knife is an armed weapon, fists are not.** "Armed" everywhere is `holder.raised && holder.weaponId`: a swing raises the knife, so witnesses record an `armed_person`, police recognise the wielder at the armed rate, and officers are allowed to shoot them. Fists have no `weaponId`, so a punch alone never makes anyone armed.
- **A knife only threatens at arm's length.** Being aimed at needs the wielder within the weapon's `range` (36px for the knife), so civilians are not scared by a blade across the street.
- **Only the controlled actor swings.** Nothing in the AI sets `wantsMelee` yet, so civilians and police never attack in melee.

### Non-lethal knock-outs

The dart gun and taser (`NonLethal.js`) put someone out cold instead of hurting them. Unconscious people are `isAlive() == false`, so they see, hear, think, move and call nothing, and a dart or taser never creates a `body`. How the rest of the world finds out:

- **Dart: nothing is heard.** No `NOISE`, no gunshot fact. Only someone who sees it happen files an `assault` (low severity, no panic).
- **Taser: crackle and sight.** A `taser` noise is heard within its radius (muffled by walls) and recorded as `lastHeardCommotion`, never `lastHeardShot`, so police do not treat it as gunfire and nobody panics from the sound alone; someone who hears it unseen may go and look (the `investigate` reaction). Anyone who *sees* it within the panic radius is alarmed like seeing violence and holds an `assault` fact. Seen by police, it is a crime they saw and the usual identification applies.
- **Finding a sleeper** is a scene like a body, but whether it is a find depends on where they lie: a home is nothing; a street, shop or restricted room is an `unconscious` fact (severity rises with how many are together, and two or more are suspicious anywhere). It is reported like any fact.
- **The response** is a local incident with no suspect: the nearest units come (after a short extra delay), an officer wakes the person, the team stays `lingerSeconds`, then the incident closes and they leave. Several bodies raise the threat so more units come. It never enters `hunt` or `pursue` by itself.

### Bombs

The remote bomb (`remote_bomb`, run by `BombSystem`, see [CONTROLS.md](CONTROLS.md#remote-bomb)) is the clearest case of "an event at a place, and a separate question of who did it". Who finds out what:

- **Planting is not a crime.** It emits no `CRIME` and no `NOISE`, only `BOMB_PLANTED` for the visuals, and a bomb in hand is never `raised`. Nobody can witness it, and a witness to a planting learns nothing. The perpetrator is only ever recorded when it goes off.
- **The bang is heard by everyone nearby.** Detonation emits a loud `NOISE` (`explosion`, 1400px, muffled by walls) and an `explosion` `CRIME`. Emergency services also hear it across the district and file an anonymous report for the *place*: with no suspect and no description. That alone sends police to the scene and nothing more.
- **Seeing the blast is not seeing who set it off.** `InformationSystem.onCrime` gives a witness a *place* if they can see the blast, and names the perpetrator (with a description) only if they can also see the player at that moment (range, field of view, walls). A crowd that watched the explosion from the far side of a building has nothing to say about who did it.
- **How good the description is** depends on how far the witness is from *the person*, not from the explosion (`describeAppearance`). A bystander next to you gives several details; one watching the blast from 350px gives one, which is not enough for police to recognise anybody (two are needed).
- **Harm from the blast carries no identity.** Everyone it hurts or kills is still the bomber's offence (`OffenceSystem` records `violence` and `murder`, so heat and kill counts follow), but those crimes are flagged `blast`: a victim does *not* automatically know who hit them, and police who see the injured do not learn the bomber from it. Without this, anyone injured, however far and behind whatever, would have named the player.
- **Witnesses must live to phone it in.** The crime is delivered before damage is applied, so a witness who dies in the blast still holds the fact, but a dead civilian places no call. Anyone in the lethal core (about 280px) is unlikely to be one.
- **So the outcome is emergent, not scripted.** In an empty alley nobody can name anyone: the report stays anonymous and the player stays unnoticed. In a busy street, bystanders who saw both the blast and the player (at 2 to 3 details) phone it in, the police join the description to the report, and recognising the player by that description makes them the suspect and starts the manhunt. Out of sight, the same crowd gives the police nothing.
- **Closed buildings.** Police never plan interior search points for a building closed by blast damage, and an officer whose search target cannot be reached gives up on it (`target.stuck`) instead of retrying the same path.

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
- **Patrol car shot at:** a car's crew are its cargo, not entities, so the car itself is the victim. A hit on a crewed police car (`PoliceWatchSystem.onOfficerAttacked`) marks the car engaged, opens or joins an incident (`dangerous`, `hostileAt`, an `officer_hit` lead at the car) and sets the car's `witnessOf` so the director puts it on that incident instead of letting it patrol on. If the crew can see the shooter (`carCanSee`) the shooter is identified as the suspect and the team goes to `pursue`; if not, the team goes to `hunt` around the shot. No officer is counted as downed.
- **Gunfire:** a shot an officer heard that was not another officer's fire adds a `gunshot` lead (using the fuzzed estimate if unseen) and sets `hostileAt`. A colleague's shots never redirect the team.
- **Contact lost:** `pursue` falls back to `hunt`. After 32s with no contact, `hunt` returns to `scene` and the team gives up on the suspect: `forgetSuspect` (`incidents.js`) clears `suspectId`, `suspectTags`, `vehicleId` and `track`. The scene stays open with its leads, but nothing on it points at the old suspect any more, so walking back into the search unarmed is not a reason to be recognised. Being visibly armed still is.

### What the HUD shows (`WantedComponent.standing`)

The status line is a projection of what police are doing about the controlled entity, not of heat. Heat only comes from recorded crimes, so police can hunt someone whose heat is 0 (shooting a patrol car, for example). `OffenceSystem.project` reads the postures of the open incidents whose `suspectId` is that entity:

| `standing` | When | HUD |
|---|---|---|
| `pursued` | any such incident is in `pursue` | PURSUED |
| `hunted` | any is in `hunt` | HUNTED |
| `identified` | they are the suspect of an incident in any other posture | IDENTIFIED |
| `searched` | no incident names them, but heat is above 0 | UNIDENTIFIED |
| `clear` | no incident names them and heat is 0 | UNNOTICED |

Being a suspect also raises the wanted level to at least 1. `clear` is the only state in which the player is safe, so anything that leaves a suspect on an open incident keeps the HUD honest by itself.

### Arrest

Anyone police have identified can be arrested, not only the player. An officer in `pursue` mode within 34px of the suspect fills their arrest meter (0.5/s per officer, up to 3); it decays at 0.6/s when nobody is holding them. At 1 the suspect is in custody (`ArrestSystem`): they stop where they are with their hands up (`custody`), their heat is cleared and every incident naming them closes, so the team stands down. The player's arrest still ends the run (`RunSystem`). Officers who are allowed to shoot (a dangerous suspect) shoot instead.

### Scene-phase sub-modes

| Mode | What the officer does |
|---|---|
| `investigate` | Walk to the report's freshest point. At <90px (or arrived) switch to `search` |
| `search` | Visit queued search points. Interiors of the incident's building first, then outdoor points working outward from the scene. Look around at each one |
| `question` | Either interview a witness or review CCTV, then return to `search` |
| `stand_down` | Return to the car; the car drives off |

**Case files.** Cameras record anyone who is armed, wanted or has just offended, along with whose face it was. A review files a `CaseFileComponent` for each person on the footage. It outlives the incident (the incident's description is forgotten when it closes; the case file is not) and lapses `caseFile.expireSeconds` after the footage was last added to. Police do not go looking for someone on file: only an officer or car crew that *sees* them recognises them, after `caseFile.photoSeconds`, whatever they are wearing, and a manhunt for the filmed crime opens. The file is then spent: only new footage files another. The HUD shows `ON FILE` while a case file exists and nobody is hunting. Destroying a camera destroys its footage.

A CCTV review is only started when a working camera at that establishment actually recorded something. Witnesses can be fleeing, and an officer calls them to a halt from 220px (see `answer` above). A witness who can't be reached is dropped after 12s. An armed or fighting non-staff NPC is flagged as a suspect: a `suspect` lead is added and urgency rises.

### Pursue

Officers with line of sight fire in bursts from a standoff distance (about 45% of weapon range) and advance in short bounds. Officers without line of sight advance on the **radio's last known position**, never the player's real one. Only an officer with line of sight updates it, once the suspect is identified. Officers in `pursue` within 34px build the arrest meter in `RunSystem`.

### Hunt

`hunt` reads its target from `pressurePoint(report)` every frame, the freshest of the last sighting and any lead, so one radio update moves everyone. Each officer approaches their own spot around the target, then sweeps to random points (commit until reached, wait 1.5s, 10s timeout). Officers push apart gently (`PathFollowSystem.separatePolice`) so they don't stack.

### Offenders, suspects and identification

Police behaviour is about **offenders**, never about "the player". Four systems, one transition each, run in this order every tick:

```
CRIME events (any actor's unlawful harm, theft, robbery, vehicle theft)
  -> OffenceSystem        writes OffenderComponent on whoever did it; heat fades; the HUD's
                          WantedComponent is a projection of the offender the player controls
  -> PoliceWatchSystem    ALL police perception: who saw what, who is recognised, who the suspect is
  -> PoliceSystem         unit behaviour only (investigate, search, pursue, hunt, patrol)
  -> PoliceDirectorSystem ALL assignment: threat, plans, commitment, caps, deployment
```

**What is a crime** (`utils/heist/law.js`, `data/heist/Law.js`): any actor's harm to another is a crime unless the shooter's faction is lawful (police) or the victim offended in the last 60s (self-defence). Robbery, burglary and vehicle theft are crimes for whoever does them. So a civilian who steals, or one who shoots someone, is an offender exactly as the player is.

**The suspect** is an entity id on the incident (`CrimeReportComponent.suspectId`; `identified` is derived from it). Two things make someone the suspect, both in `PoliceWatchSystem.identify`:

1. **Police see them commit it.** Any officer or patrol car crew that could see the crime and the person doing it identifies them at once. "Could see" is line of sight, or anyone within 260px with a clear line. Being in a car makes no difference.
2. **Police recognise them** (`recognitionRate`) after a few seconds of looking, which needs a reason: a raised weapon or having just fired (0.8s), driving the vehicle the suspect was reported in (1.2s), being where an identified suspect was last seen (1.5s), or matching at least two details of a description (3s). Only actors worth watching are considered: anyone who has offended in the last 10 minutes, anyone police are after, anyone armed in the open. Standing near a crime scene is not a reason, and heat is not a reason.

Every sighting of a suspect refreshes the incident's shared track (position, heading, vehicle) and marks the observer **engaged**. Evidence that fits an existing suspect (the same person, or close in place and time) is folded into their incident; unrelated incidents stay separate, so the player and a civilian thief are two cases with two suspects.

**Shooting** is permitted when the suspect is `dangerous` (has killed, shot at police, or been seen armed). Officers otherwise close in to arrest.

### Reports, leads, and escalation

**Reports** are filed by witnesses, alarms and CCTV (`fileReport`). A call about the same incident (same building, or within 260px) updates the existing report instead of making a new one.

**Leads** are `{ x, y, t, kind }` points of evidence: bodies, shots, officers down, suspects. `pressurePoint(report)` is the freshest. A lead near a building's walls attaches the report to that building so units search it.

**Novel versus corroborating calls.** A repeat call that adds nothing new (the same evidence within 90px) does not add heat or send more units. It raises the report's `urgency` (0..1) by 0.34. At urgency 0.5+ units stop questioning witnesses and check search points up to twice as fast. Only a new lead, a more severe crime, or a real sighting escalates heat and the wanted level.

## Police command

`PoliceDirectorSystem` sits above the officers. It decides *who is assigned to what*; officers still decide how to move, look, drive, shoot and search from what they themselves know. Five things have one owner each:

| Concept | Where it lives | Written by |
|---|---|---|
| What someone has done | `OffenderComponent` (any actor) | OffenceSystem |
| Incident: evidence and suspect | `CrimeReportComponent` | reports.js (evidence), PoliceWatchSystem (suspect, leads) |
| Assignment (who is on it) | `reportId` on an officer or car | PoliceDirectorSystem only (units that witnessed something ask via `witnessOf`) |
| In contact with a suspect | `engagedUntil` on an officer or car | PoliceWatchSystem |
| Unit state | `PoliceTaskComponent.mode` | PoliceSystem only |
| Operational state | `PoliceCommandComponent.state` | director, derived every tick |

**Operational state** is derived from the open incidents, never set by hand: `PEACEFUL`, `INVESTIGATING` (a disturbance), `ACTIVE_INCIDENT` (a homicide, or the suspect identified), `ACTIVE_PURSUIT` (identified and located), `HIGH_ALERT` (an officer down, or a second homicide). Changes appear in the feed ("POLICE COMMAND: ...").

**What police know** is three separate things, derived by `knowledgeState()`: a *crime* happened here; a suspect is *described* or *identified* (an officer saw the player and judged them to be the suspect); the suspect is *located* (identified, and the intel is still fresh). An explosion is `crime` only. Nothing makes it `identified` except police seeing the player commit a crime or recognising them for a reason (see Identification).

**Persistent presence.** The force starts as 2 patrol cars and 4 officers on foot (`baseline` in `Police.js`, the same on every map). Response time is simply who is nearest (ETA by distance and speed). A patrol that is not assigned keeps wandering its beat (`mode: patrol`). A patrolling officer who *hears* something reports it and carries on (command sends the nearest units); one who *sees* it stays on it as a witness.

**Station = where the other cars are.** `PoliceStationComponent.cars` holds the 6 cars not yet out (8 in all). A station car physically drives out of the garage and, when recalled, drives back and returns to the pool. Cars never appear next to the player.

**Threat and plans** (`threatOf`, `tiers` in `Police.js`). Each incident has a threat, worked out from what is known about it and about its suspect's *record*: it is a homicide, the suspect is identified, dangerous, has killed (and killed police), officers are down. The threat picks a tier:

| Threat | Sends | Typically |
|---|---|---|
| under 3 | the nearest car and the nearest officer on foot | a disturbance, a petty thief |
| 3 or more | both cars' worth: 2 cars and 2 on foot | a homicide, an armed suspect |
| 9 or more | every uncommitted unit ("rest") | a killing spree, a dead officer |

So the same crime gets the same response whoever commits it, and an identified petty thief does not bring out the whole force.

**Weighting without thrashing** (director `staff`). Incidents are staffed heaviest first from the nearest free units, and may take units from lighter incidents, with three limits: a unit that is **engaged** (it can see its suspect, or has just been shot at) is never taken or released mid-fight; a lighter incident always keeps its **reserve** (1 car, 1 officer); and the force is finite (baseline units plus the station's cars, at most `maxCars`).

**How many cars are out** (`deploy`, `deployment` in `Police.js`). One more patrol car goes out once the first homicide has been investigated; every *different* homicide brings two more at once; each officer killed in a manhunt brings one. Never more than 8 cars. With nothing open for `calmSeconds` the extra cars go home one at a time.

**Lifecycle.** An incident ages from its last lead: `fresh` (full concentration) -> `investigating` -> `stale` (no leads: demand shrinks and units are released one at a time, station cars first) -> `resolved` (stand down, units return to patrol or the station). New evidence pulls it back to fresh. A fully searched scene starts going stale sooner. An incident with a hunt or pursuit in progress is never released or resolved.

**Pursuit intel.** Every sighting of an identified suspect goes through `trackSuspect()`: position, smoothed velocity, heading, vehicle. `trackConfidence()` decays with age (30s time constant). When contact is lost, the hunt does not search a random disc:
- the nearest officer **chases** the predicted position (last sighting pushed along its heading until a wall),
- the next **intercepts**, positioned ahead on the heading,
- the rest **search** a cone around the heading (or all round if no heading is known).

An officer who is out of sight still uses the track, not the player's real position. Roles are reassigned each second by distance, and every officer still takes their own route and can lose, get stuck or arrive late.

**Vehicle pursuit.** The manhunt takes every car, so a suspect last seen driving is chased by all of them. Cars en route are re-aimed every 1.2s at the predicted position (the second car aims further ahead) and do not unload at the end of the path while the suspect is still driving (`keepChasing`). Their crews can see through the windscreen, update the track, and recognise the suspect like an officer would. When the suspect stops or goes on foot, cars unload and officers take over. The hunt lasts 25s longer for a suspect last seen in a vehicle.

**Anonymous incidents** (`incidentTypes` in Police.js, currently `explosion`) are about the event, not the player: an explosion with no author does not heat anyone up. A bomb the player sets off is recorded on them as an offence like any other (`byId` on `detonate`), but police still need a witness description, or to see them do it, before the player is a suspect (see [Bombs](#bombs)). Seeing an armed player still identifies them.

**Cars.** A car that makes no progress for 2.5s reverses and retries up to twice, then the officers get out and walk the rest. A car pointing the wrong way at low speed reverses round (up to twice per route). Patrol cars never give up: they reverse and pick another street. Patrols brake for sharp corners and look further ahead for parked cars, and a badly damaged patrol car returns to the station and is replaced.

### Tuning

Response numbers are in `data/heist/Police.js` (baseline, station, coverage, demand, lifecycle, track, hunt). Squad equipment per wanted level is in `data/heist/Wanted.js` (`wantedLevels`, `heatGain`, `wantedConfig`, `pressureConfig`).

## Debugging

Press **F2** in game for the debug overlay (sight cones, report markers, the suspect track and predicted position, a line from each assigned unit to its incident). It also enables `trace()` console output for sounds, investigations, gawking and posture changes (`report_0: posture scene -> hunt`). Officer and NPC labels show their current sub-state.

The headless tests in `test/heist.sim.test.js` and `test/police.command.test.js` (one test per scenario: peaceful city, robbery, escape, identification, vehicle pursuit, officer casualties, bomb decoy with and without casualties, decay, two incidents) cover most of this. Use them as examples: `squadOnScene()` brings a unit to a scene, and `startHunt()` forces a hunt posture.
