# Controls and interactive elements

How to play HEIST, and what in the map you can touch. For what police and civilians do in response, see [BEHAVIOUR.md](BEHAVIOUR.md). For adding new interactables, see [AGENTS.md](AGENTS.md).

The goal: raise **$2,500** in *deposited* cash before the bomb collar's **12:00** timer runs out (`RunConfig.js`). Cash you are carrying is lost if you die or are arrested; deposited cash is safe.

## Non-lethal tools

The **dart gun** and **taser** are fired with left click like a gun and each takes one weapon-wheel slot. A hit puts the target out cold (unconscious, not hurt). Neither counts as a drawn weapon: holding one does not frighten anyone or mark you as armed. Numbers are in `data/heist/NonLethal.js`.

- **Berserk dart gun**: the same silent dart, but a hit makes the target violently aggressive for 60 seconds (a second hit resets the clock). A civilian beats the nearest person with a blunt instrument; an officer shoots, going for real threats before bystanders. Then they carry on as normal. Numbers in `data/heist/Status.js`. One sits in the test crates.
- **Dart gun**: silent (no noise at all), long range, one kind of dart, limited ammunition. Out for about a minute and a half.
- **Taser**: short range, loud crackle (people nearby may come and look; it is not heard as a gunshot), alarms anyone who sees it, out for about half a minute.

Someone out cold is only a problem if they are found somewhere they should not be: a street, a shop floor, behind a till. A resident asleep at home is not. A find calls police out to wake them, and they stay in the area a while and leave. It never starts a manhunt on its own; being seen doing it still can.

## Black market trader

A dealer stands beside an open crate in a secluded gap between buildings. Press **E** next to him to open the trading screen; Click **BUY**, or use W/S and Enter; **Esc** or **CLOSE** leaves. Items you already own or are sold out of are greyed with the reason; ones you cannot afford show a greyed BUY. Ammo can be bought before the weapon and arrives with it. Stock is limited and comes back some minutes after the first sale. Purchases spend your carried cash, which also sets back progress on a money objective.

## Controls

Keyboard and mouse, twin-stick style (`HeistInputSystem`).

### On foot

| Input | Action |
|---|---|
| W A S D / arrow keys | Move |
| Shift (hold) | Run |
| Mouse | Aim. The character always faces the cursor |
| Left click (hold) | Shoot, or swing if you hold a melee weapon or nothing. Automatic weapons keep firing while held. With the remote bomb: plant it, then set it off (see [Remote bomb](#remote-bomb)) |
| Right click (hold) | Raise your weapon without firing. Raised weapons intimidate people (see [Intimidation](#intimidation)) |
| Tab (hold) | Weapon wheel: move the mouse to a slice and release to switch |
| Mouse wheel | Step through your weapons |
| E (hold) | Interact with the nearest highlighted object |
| R | Reload. Also restarts the run after game over |
| Q | Toggle precision mode |
| 1 / 2 / 3 / 4 | In precision mode: select head / torso / hands / legs |
| F2 | Toggle the debug overlay (NPC states, police modes, sight cones, report markers) |
| N | Put on / take off night vision goggles (once you have them) |
| H | Enter Hack Mode (needs the hacking tool, from the locker crates). H again, Escape or right click leaves it. See [Hacking](#hacking) |
| F3 | Toggle the limit on your own view: the screen darkens beyond how far you can see in the dark or smoke. Off by default; start with it on using `?playerVision=on`, or change `visibility.player.enabled` in `Visibility.js` |

Shooting keeps your weapon raised for about 1.2 seconds afterwards, so police and civilians treat you as armed for that long even after you stop firing.

### In a vehicle

| Input | Action |
|---|---|
| W / Up | Throttle |
| S / Down | Brake, then reverse |
| A D / Left Right | Steer |
| Space | Handbrake |
| E | Exit the vehicle |

You cannot shoot or reload from a car, and a driver is shielded from bullets by the car around them. Cars are rigid bodies: heavy models are slower to turn, and the grip limit is easy to overshoot, so brake before corners. Only a car you are driving injures people, including police.

### Weapon wheel

Everyone carries **bare hands** in slot 0 plus any weapons they pick up. Hold **Tab**, point at a slice and release to draw it; the mouse wheel steps through the same list. Each weapon keeps its own magazine and reserve while stowed, switching cancels a reload, and drawing takes a moment. The wheel belongs to whoever is controlled, so a controlled NPC has their own.

### Melee

With the fists or a knife equipped, **left click** swings. The hit is a small box in front of you (about arm's length, a little wider than a person) that lands partway through the swing, and a wall in the way stops it. Melee makes no noise that anyone can hear, though anyone who sees you do it still reacts, and hurting someone is a crime like any other.

| Weapon | Damage | Notes |
|---|---|---|
| Fists | 10 | One punch per click |
| Knife | 40 (20 against police) | A click is a two-swing combo: a thrust, then a slash. A civilian dies on the first swing; an officer needs both |

### Weapons

| Weapon | Damage | Magazine | Fire | Range |
|---|---|---|---|---|
| Pistol (start) | 22 | 7 | Semi-auto | 560 |
| Shotgun | 13 × 6 pellets | 5 | Semi-auto, wide spread | 340 |
| SMG | 11 | 25 | Automatic | 480 |

A silencer makes your shots much quieter (noise ×0.25). Loud shots carry further than quiet ones, and walls muffle them.

### Remote bomb

Carried in the weapon wheel like any weapon (three per crate). **Left click** plants it where you stand (a little in front, if there is room). With one planted, the bomb in your hand is the **trigger**: click again to detonate it from anywhere. Each needs a fresh click, so planting never sets it off. You can put it away and carry something else; select the bomb again to get the trigger back. One bomb is planted at a time, and detonating uses none of the ones you carry.

Trigger mode is shown quietly: the planted bomb's light blinks faster while you hold the trigger, the weapon line reads `● TRIGGER`, and so does the bomb's slice on the wheel. A bomb in hand never counts as a drawn weapon.

| Effect | Detail |
|---|---|
| Blast radius | 504px (70% of the 720px screen height), fixed, tuned in `data/heist/Blast.js` |
| Damage | 120 in the core, falling smoothly to 0 at the edge. Walls shield people and cars; survivors are knocked back. The player takes the usual halved, capped damage |
| Buildings | Every building in the radius is damaged (worse the nearer) and closed: its doors fill with rubble. Anyone already inside can still walk out; nobody can get in. A damaged police station sends out no cars |
| Clean-up | After 90 s buildings reopen and the dead within the blast radius are removed. A second blast pushes the timer back |
| Fire | Pockets of fire burn for a while around the blast and in the holes a bad hit leaves in roofs. They are scenery and hurt nobody |
| Crime | An explosion is a crime of whoever set it off, and what it kills is charged to them. Police only learn who from witnesses |

### Precision mode

Press **Q** to slow time to 20%. Every visible target within 560px and in line of sight gets a faint outline, and hovering one shows four hotspots on its body. Pick a region by hovering its hotspot or pressing 1 to 4, then click to shoot it.

| Region | Effect |
|---|---|
| Head | ×5 damage, usually lethal |
| Torso | Normal damage |
| Hands | ×0.4 damage; enough hits make an armed target drop their weapon (disarm) |
| Legs | ×0.7 damage; enough hits make the target limp (slow) |

Precision mode runs on an energy meter: it drains while active (about 6 seconds from full) and refills slowly (about 14 seconds). You need at least 15% to start it. Disarm and limp apply to NPCs and police only; the player is never slowed or disarmed by hits.

## Interacting

Walk up to something and hold **E**. The closest enabled interactable in range is the target, and the prompt at the bottom of the screen names it: `[E] TAKE (HOLD)`. If the action is blocked, the prompt turns into `✕ reason` instead. Releasing E resets the progress bar. You cannot interact while driving or dead.

| Object | Range | Hold | What it does |
|---|---|---|---|
| Vehicle | 48 | none (unlocked) / 2 s (locked) | Gets you in. Locked cars are broken into, which makes a glass-breaking noise audible to 240px |
| Cash (till) | 58 | 1.6 s | Takes cash. Blocked while staff are watching |
| Valuable (smash and grab) | 58 | 1.5 to 5 s | Takes a valuable. Some are blocked while staff are watching |
| Searchable | 44 | 1.2 s | Rolls its loot table once, then is empty |
| Stash locker | 54 | 0.9 s | Banks all the cash you carry |
| Dropped weapon | 38 | none | Picks up the weapon and its ammo |
| Weapon crate | 44 | 0.6 s | Gives the weapon inside once (knife, SMG, shotgun, dart gun, taser, remote bomb) |
| Transformer | 48 | 1.2 s | The power box outside each jewellery store (Carat & Co and the others on its template). Hold E to cut the store's power, again to restore it. Interior and door lights go out, so people inside lose sight (see below) |

### Vehicles

Parked and driving cars are all enterable. The first time you take a car it is recorded as a vehicle theft (`theft_vehicle`), and witnesses can report the car you are in. A wrecked car shows `WRECKED` and cannot be entered. Police cruisers carry their officers and cannot be taken.

### Cash and valuables

Each establishment has its own take, with amounts rolled per run:

| Type | Examples |
|---|---|
| Cash tills | Every shop, the petrol station, the workshop and the bank. $200 to $1,200 each, depending on the shop |
| Valuables | Diamond, watch and gold cases, drug cabinet, laptop rack, camera case, tool chest, warehouse pallets, house jewellery boxes, the bank's vault box ($1,500 to $2,600, 5 s hold) |

A staffed loot point has a **guard** rule. With `guard: "staff"` you cannot take anything while a member of staff can see you and is free to act. Staff who are complying (hands up), fleeing, hiding or frozen do not stop you, and neither do dead or disarmed staff. Intimidate or neutralise the staff first. Loot with `guard: "none"` (house jewellery boxes, the workshop's tool chest) can be taken at any time.

Taking loot is always a crime: **robbery** if staff were present, **burglary** if not. Smash-and-grab items with a `noise` value also make a noise when taken, and louder ones are more likely to be heard.

### Searchables

Dumpsters, crates and drawers have a loot table. You get one roll each:

| Table | Possible finds |
|---|---|
| Dumpster | Pistol ammo (+7), medkit (+35 health), $40, or nothing (40% of the time) |
| Crate | Silencer, pistol ammo (+14), body armour (+40), shotgun (5 rounds), SMG (25 rounds), medkit |
| Drawer | $120 (60%), pistol ammo (+7), or nothing |

A weapon you already hold adds ammo instead of replacing it. Armour is capped at 100.

### Stash lockers

Hold E to bank everything you are carrying. Depositing is the only way to make cash count toward the target; reaching $2,500 banked wins the run. It is blocked with `NO CASH TO DEPOSIT` when your wallet is empty.

### Weapon crates

For testing, four crates sit just below the first stash locker, holding a knife, an SMG, a shotgun, a dart gun, a taser and three remote bombs. They are set out in `data/heist/WeaponCrates.js`. A new weapon goes straight into your hand and joins the wheel.

### Dropped weapons

Anyone who is disarmed or killed drops their weapon as a pickup next to them. Taking it is instant.

## Elements of the map

These are not interacted with by pressing E but they shape what you can do.

| Element | How it works |
|---|---|
| **Roofs** | A building's roof fades out when you step inside or into a doorway, revealing the interior. Roofs hide what is going on inside from the player and from labels and effects |
| **Walls** | Block movement, sight and sound. Sound passing through them is muffled |
| **Doors and gaps** | Openings in walls that you can walk through. Most buildings have a street door and a back or service door onto a lane |
| **Low furniture** | Counters, shelves and fences block movement but not sight or sound. A yard fence stops people but not bullets or line of sight, except at the gate |
| **Alarms** | Silent alarms, usually behind the till. A member of staff with button access who has just seen trouble runs to the button and presses it (about 0.6 s once there), which files an alarm report with the police for the whole building. Staff without a button use a radio or phone instead, which takes longer |
| **CCTV cameras** | Record anyone in their field of view, including your description, weapon and car. Police review the footage when they reach the scene. Cameras have 15 health, so you can shoot them out |
| **Roads and sidewalks** | Police cars follow the road network. Sidewalks and alleys are for people on foot; alleys are not driveable |
| **Police station** | Where police cars start from and return to |

### Establishments

Places you can rob or visit, with how they differ:

| Establishment | Loot | Notes |
|---|---|---|
| Convenience store | Till ($300 to $700) | A clerk, two customers, a silent alarm and a camera |
| Petrol station | Till ($500 to $1,000) | Silent alarm and a camera |
| Jewellery store | Till ($400 to $900), diamond, watch and gold cases (3 s each, noise 260) | A clerk and a patrolling guard, a silent alarm and two cameras |
| Pharmacy | Till ($200 to $500), drug cabinet (3 s) | The cabinet is guarded by staff |
| Electronics | Till, laptop rack and camera case (3 s each, noise 200) | Breaking the cases is heard from 200px |
| Bank | Two tills ($700 to $1,200), vault box ($1,500 to $2,600, 5 s, noise 300) | The biggest take and the longest hold |
| Warehouse | Pallets (3 s each), crates to search | Large and open, with staff |
| Auto workshop | Till, tool chest (2 s, no guard), crates | The tool chest can be taken at any time |
| Liquor store, diner, clothing shop | Till | Smaller shops with a clerk |
| House | Jewellery box ($150 to $400, 1.5 s, no guard), a drawer to search | A resident, a pitched roof and a fenced back garden. The back door opens onto the garden and its gate |

Which establishments appear, and where, depends on the map (`?map=downtown|uptown|docks|prototype`, see AGENTS.md).

## Intimidation

Hold **right click** to raise your weapon in front of someone who can see you. Each person weighs up whether to comply, flee, hide, freeze or fight (personality, whether they are armed, and how threatened they feel). A person who complies shows `HANDS UP` over their head, and staff who are complying no longer stop you taking loot. Others may flee or hide, and anyone who has seen a crime may call the police, so intimidate the staff first and leave before anyone gets a call out. A raised weapon is read as a threat by everyone who sees it, so lower it when you do not need it.

## The HUD

| Area | What it shows |
|---|---|
| Top centre | Collar timer, and `SECURED $x / TARGET $y` |
| Top left | Message log (recent events, about 14 seconds) |
| Top right | Open police reports, as far as police know them |
| Bottom left | Location readout (a damaged building shows `DAMAGED · CLOSED · REOPENS IN`), weapon, magazine and reserve ammo (melee shows just its name); red bar is health, blue is armour |
| Bottom centre | The interaction prompt, or the reason it is blocked |
| Bottom right | Cash carried, and the police status line |

The police status line follows what police are actually doing about you:

| Status | Meaning |
|---|---|
| UNNOTICED | No open incident names you and you have no heat. The only safe state |
| UNIDENTIFIED | You have heat but police have not identified you |
| IDENTIFIED | Police know who you are but are not tracking you right now |
| HUNTED | Police are hunting for you |
| PURSUED | Police can see you and are chasing |

The squares after the status are your wanted level (1 to 4). A blue bar above the status fills while officers who are pursuing you are within reach; it drains when they are not, or when you drive away faster than they can follow. When it fills, you are arrested.

## Tips

- Check for staff in sight before you hold E on a till. The prompt tells you who is watching.
- Cash on you is always at risk; bank it often.
- A raised weapon is noticed from far away. Lower it, or stay out of sight, between jobs.
- Break line of sight and stay away to lose the police. When the status returns to UNNOTICED they have given up on you.
- Loud shots bring responses from further away. Use a silencer from a crate when you can.

## Hacking

Press **H** with the hacking tool to enter **Hack Mode**. Time slows right down (but you can still move), everything you can hack within range is ringed, and the one under your cursor shows a short list of what you can do to it. Unavailable hacks are greyed with the reason (cooldown, no line of sight, already done).

- **Left click** a hack in the list to use it. If a target only has one hack, clicking the target is enough.
- **H, Escape or right click** leaves without doing anything.
- Using a hack ends the mode. While it is on, left click never fires your weapon, and the click that ends it will not fire either.

Nothing a hack does makes a sound or leaves anything that points at you.

- **Transformer: Disable Power.** Cuts power to the buildings it feeds for a while, then it comes back by itself.
- **Someone with a phone: Overload Phone.** Kills them remotely, and needs a clear line to them. The phone cooks them for a moment first: they convulse where they stand, hair on end and a bolt of lightning off their head, and then die. Long cooldown. It is not a crime that anyone can pin on you, but the body is still a body: people who find it react as they would to any other, and the police still investigate.

Numbers are in `data/heist/Hacking.js` (and `data/heist/Power.js` for outage lengths). How it works and how to add hacks: [HACKING.md](HACKING.md).
