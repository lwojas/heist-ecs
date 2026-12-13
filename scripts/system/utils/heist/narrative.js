import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { emit } from "./world.js";

let counter = 0;

// Ask for a message from a speaker, heard from the player's collar:
// { speaker, text, icon?, duration? (ms), dismiss?: "timeout" | "button", queue?: true }
export function showMessage(cfg) {
  const id = cfg.id ?? `msg${++counter}`;
  emit(HeistEvents.NARRATIVE_MESSAGE, { ...cfg, id });
  return id;
}

// Ask for a full-screen card: { image?, title, text, speaker?, dismiss: "button" | "timeout", duration? (ms) }
export function showCard(cfg) {
  const id = cfg.id ?? `card${++counter}`;
  emit(HeistEvents.NARRATIVE_CARD, { ...cfg, id });
  return id;
}
