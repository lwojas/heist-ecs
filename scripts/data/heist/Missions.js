// Mission definitions and narrative speakers: pure data. The mission manager runs them; nothing here knows
// about the collar or any one character.
//
// A mission: { id, title, description, type, category: "main" | "side", giver, objectives, onStart, onComplete }
// An objective: { id, type, target?, current?, text?, optional?, targetId?, marker? }
//   text      shown in the HUD; {target} and {current} are filled in, so a changed target needs no new text
//   type      "money" counts MONEY_STOLEN; "reach" completes in the marker's radius; any other type is
//             completed by whatever reports a fact of that type (missions.report({ type, targetId, amount }))
//   marker    { type: "location", targetId | x, y, radius? } optional guide drawn by the HUD
// Scripts (onStart / onComplete) are lists of steps run in order by MissionSystem:
//   { message: {...} }  { card: {...} }  { delay: seconds }  { start: missionId, targets?: { objectiveId: n } }
//   { call: (missions) => {} }
// onComplete scripts pause gameplay until they finish: that is the deliberate progression point.

export const speakers = {
  tormentor: { name: "TORMENTOR", color: "#ff6b6b" },
  dealer: { name: "DEALER", color: "#f2a33a" },
};

export const missionDefs = {
  tormentor_intro: {
    id: "tormentor_intro",
    title: "Pay Your Debt",
    description: "The tormentor wants his money.",
    type: "heist",
    category: "main",
    giver: "tormentor",
    objectives: [{ id: "steal_money", type: "money", target: 2500 }],
    onStart: [{ message: { speaker: "tormentor", text: "You owe me. Bring me two and a half grand, tonight.", duration: 4500 } }],
    onComplete: [
      { message: { speaker: "tormentor", text: "You've got two grand. Don't make me wait.", duration: 3500 } },
      {
        card: {
          speaker: "tormentor",
          title: "The Tormentor",
          text: "You've proven you can make money.\nNow I want something bigger.",
          dismiss: "button",
        },
      },
      { start: "tormentor_raise" },
    ],
  },

  tormentor_raise: {
    id: "tormentor_raise",
    title: "Raise the Stakes",
    description: "A bigger payment, a harder night.",
    type: "heist",
    category: "main",
    giver: "tormentor",
    objectives: [{ id: "steal_money", type: "money", target: 5000 }],
    onStart: [
      { message: { speaker: "tormentor", text: "Five grand. The city is getting nervous. Be quicker.", duration: 4500 } },
      { delay: 6 },
      { start: "local_dealer" },
    ],
  },

  // A side quest from a different giver, on the same framework: it never touches the main mission.
  local_dealer: {
    id: "local_dealer",
    title: "Local Dealer",
    description: "A dealer wants a word.",
    type: "errand",
    category: "side",
    giver: "dealer",
    objectives: [
      {
        id: "meet_dealer",
        type: "reach",
        targetId: "jewellers",
        text: "Meet the dealer at the jeweller's",
        marker: { type: "location", targetId: "jewellers", radius: 90 },
      },
    ],
    onStart: [{ message: { speaker: "dealer", text: "Psst. Come by the jeweller's. I have work for you.", duration: 4000 } }],
    onComplete: [{ message: { speaker: "dealer", text: "Good. We'll talk again.", duration: 3000 } }],
  },
};
