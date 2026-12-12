import { cityLayout as prototype } from "../CityLayout.js";
import { buildMap } from "./MapBuilder.js";
import { mapSpecs } from "./MapSpecs.js";

// The maps the game can load. `prototype` is the original hand-placed block; the
// rest are built from specs (see MapSpecs.js). Pick one with ?map=name in the URL.
export const defaultMap = "downtown";
export const mapNames = ["prototype", ...Object.keys(mapSpecs)];

const cache = {};
export function resolveMap(name = defaultMap) {
  if (name === "prototype") return prototype;
  if (!mapSpecs[name]) throw new Error(`unknown map "${name}" (have ${mapNames.join(", ")})`);
  return (cache[name] ??= buildMap(mapSpecs[name]));
}
