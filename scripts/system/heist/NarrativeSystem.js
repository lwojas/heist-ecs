import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { emit } from "../utils/heist/world.js";
import { getMissions } from "../utils/heist/missions.js";

const MIN_CARD_SECONDS = 0.4; // a held key from gameplay must not skip a card the moment it appears

// The state of what is being said or shown: one message at a time (queued), one card at a time (queued).
// It runs on real time so it keeps going while gameplay is paused. It only answers requests and reports
// dismissals; it never reads or changes a mission. NarrativeView draws it.
export class NarrativeSystem extends System {
  constructor() {
    super();
    this.message = null;
    this.card = null;
    this.messageQueue = [];
    this.cardQueue = [];
    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.NARRATIVE_MESSAGE, (cfg) => this.requestMessage(cfg));
    events.on(HeistEvents.NARRATIVE_CARD, (cfg) => this.cardQueue.push({ dismiss: "button", duration: 4000, ...cfg, age: 0 }));
  }

  requestMessage(cfg) {
    const duration = cfg.duration ?? 2500 + (cfg.text?.length ?? 0) * 40;
    const msg = { dismiss: "timeout", queue: true, ...cfg, duration, age: 0 };
    if (!msg.queue && this.message) this.dismiss("message", "replaced");
    if (this.message) this.messageQueue.push(msg);
    else this.message = msg;
  }

  // Dismiss the current message or card (the player pressed continue, or its time ran out)
  dismiss(kind, reason = "button") {
    if (kind === "card" && this.card) {
      const { id } = this.card;
      this.card = null;
      emit(HeistEvents.NARRATIVE_DISMISSED, { id, kind, reason });
    } else if (kind === "message" && this.message) {
      const { id } = this.message;
      this.message = this.messageQueue.shift() ?? null;
      emit(HeistEvents.NARRATIVE_DISMISSED, { id, kind, reason });
    }
  }

  // "Continue" from the player: the card first, otherwise a message that waits for a button
  continue() {
    if (this.card) {
      if (this.card.dismiss === "button" && this.card.age >= MIN_CARD_SECONDS) this.dismiss("card");
    } else if (this.message?.dismiss === "button") this.dismiss("message");
  }

  update(realDt) {
    const missions = getMissions();
    if (!this.card && this.cardQueue.length) this.card = this.cardQueue.shift();
    // a card is modal: gameplay waits behind it, and messages wait until it is gone
    if (this.card) missions.pause("card");
    else missions.resume("card");
    if (this.card) {
      this.card.age += realDt;
      if (this.card.dismiss === "timeout" && this.card.age * 1000 >= this.card.duration) this.dismiss("card", "timeout");
      return;
    }
    if (this.message) {
      this.message.age += realDt;
      if (this.message.dismiss === "timeout" && this.message.age * 1000 >= this.message.duration) this.dismiss("message", "timeout");
    }
  }
}
