import { visibility } from "../../../data/heist/Visibility.js";
import { HeistEvents } from "../../../data/heist/HeistEvents.js";
import { spawn, emit, log } from "./world.js";

// A smoke cloud at (x, y). It is just a visibility volume: nothing here knows who it will hinder.
// The pop is an AUDIO cue only; the simulation does not hear it.
export function releaseSmoke(x, y, { byId = null } = {}) {
  const cloud = spawn("smoke", { Position: { x, y }, VisibilityVolumeComponent: { ...visibility.volumes.smoke, kind: "smoke", ownerId: byId } });
  emit(HeistEvents.AUDIO, { sound: "smoke_pop", x, y, sourceId: byId });
  log("Smoke released", "info");
  return cloud;
}
