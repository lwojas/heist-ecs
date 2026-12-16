// Things an actor can carry and wear, apart from weapons (those are Weapons.js / the loadout).
// An item is data: `slot` is where it is worn (one item per slot), `vision` says how it changes what its
// wearer can see, `view` how the screen looks while it is on. Systems read the modifiers by name
// (utils/heist/equipment.js); a new item is an entry here and a way to find it, not new code.
export const items = {
  // The hacking tool (data/heist/Hacking.js, system/heist/HackingSystem.js). It changes nothing about what its
  // wearer sees; being worn is what lets HackingSystem look for targets.
  hacking_tool: { name: "HACKING TOOL", slot: "tool" },
  night_vision: {
    name: "NIGHT VISION GOGGLES",
    slot: "head",
    // How much of the way to "fully lit" the wearer's sight is helped, 0..1: light 0.1 with 0.8 is treated as
    // 0.1 + 0.8 * 0.9 = 0.82. It only helps the wearer, only against darkness, and smoke is not helped at all.
    vision: { darkness: 0.8, smoke: 0 },
    // The camera treatment, drawn over the world while worn. Kept restrained: a multiplied tint to cool and
    // green the picture, a little additive lift so the dark is readable, and darker edges.
    view: {
      tint: { color: "#a9d8b4", strength: 0.38 },
      lift: { color: "#10331a", strength: 0.55 },
      edge: 0.35, // extra vignette strength
      fade: 0.25, // seconds to switch
    },
  },
};
