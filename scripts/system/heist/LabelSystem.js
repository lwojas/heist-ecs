import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { svc, isAlive } from "../utils/heist/world.js";
import { coveredByRoof } from "./RoofSystem.js";

// Small floating status tags over NPCs and officers ("HANDS UP",
// "SEARCHING INTERIOR", ...). They're hidden under opaque roofs so labels
// never leak what's happening inside a building you haven't entered.
export class LabelSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["LabelComponent", "Position"]);
  }

  update() {
    const debug = svc("Debug").enabled;
    for (const entity of this.entities) {
      const label = entity.getComponent("LabelComponent");
      const pos = entity.getComponent("Position");
      let text = label.text;
      if (debug) {
        const mind = entity.getComponent("MindComponent");
        const task = entity.getComponent("PoliceTaskComponent");
        if (mind) text = `${mind.state}${text ? " · " + text : ""} (${mind.fear.toFixed(2)})`;
        else if (task) text = `${task.mode} id:${task.ident.toFixed(2)}${text ? " · " + text : ""}`;
      }
      let t = entity.labelText;
      if (!text) {
        if (t) t.visible = false;
        continue;
      }
      if (!t) {
        t = game.add.text(0, 0, "", { font: "bold 9px Menlo, 'IBM Plex Mono', monospace", fill: label.color, stroke: "#05070a", strokeThickness: 3 });
        t.anchor.setTo(0.5, 1);
        spriteLayers.debug.add(t);
        entity.labelText = t;
      }
      if (t.text !== text) t.setText(text);
      t.addColor(label.color, 0);
      t.position.setTo(pos.x, pos.y + label.offsetY);
      t.visible = isAlive(entity) && (debug || !coveredByRoof(pos.x, pos.y));
    }
  }
}
