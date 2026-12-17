import { System } from "../System.js";
import { getPlayer, isAlive, svc, despawn } from "../utils/heist/world.js";
import { traders } from "../../data/heist/Traders.js";
import { recovery } from "../../data/heist/Recovery.js";
import { dist } from "../utils/heist/geometry.js";
import { spawnTrader } from "../utils/heist/cityBuilder.js";
import { getMissions } from "../utils/heist/missions.js";
import { offerRows, purchase, restockIfDue, traderDef } from "../utils/heist/trading.js";

const HOLD = "trader"; // the reason gameplay is paused while the screen is open
const NOTICE_SECONDS = 2.2;

// Owns the trading screen's state: whether it is open, with whom, and what the last purchase said. Opening it
// pauses gameplay through the mission manager's holds (the same pause a narrative card uses); closing, or
// anything that ends the visit, lifts exactly that hold. It also keeps each trader's shelf on the sim clock, so
// restocking happens wherever the player is. TraderView draws it; the maths is in utils/heist/trading.js.
// Runs on real time because it must keep running while gameplay is paused.
export class TraderSystem extends System {
  constructor() {
    super();
    this.entities = this.entityManager.registerSystem(this, ["TraderComponent"]);
    this.session = null; // { trader, buyer }
    this.notice = null; // { text, ok, age }
  }

  get isOpen() {
    return !!this.session;
  }

  title() {
    return this.session ? traderDef(this.session.trader).name : "";
  }

  rows() {
    return this.session ? offerRows(this.session.trader, this.session.buyer) : [];
  }

  cash() {
    return this.session?.buyer.getComponent("WalletComponent").cash ?? 0;
  }

  open(buyer, trader) {
    if (this.session) return false;
    restockIfDue(trader); // what is on the shelf when the player arrives is up to date
    this.session = { trader, buyer };
    this.notice = null;
    // the interact key that opened it must be let go of before it can open it again
    buyer.getComponent("InteractorComponent").releaseFirst = true;
    getMissions().pause(HOLD);
    return true;
  }

  close() {
    if (!this.session) return;
    this.session = null;
    this.notice = null;
    getMissions().resume(HOLD);
  }

  buy(offerId) {
    if (!this.session) return null;
    const result = purchase(this.session.trader, this.session.buyer, offerId);
    this.notice = { text: result.ok ? `BOUGHT ${result.name}` : result.reason, ok: result.ok, age: 0 };
    return result;
  }

  // A trader who is down is replaced on their spot once enough time has passed with the player far away, so
  // nobody sees it happen. The replacement keeps the shelf, so killing a trader is not a way to restock.
  replaceMissing() {
    const at = getPlayer()?.getComponent("Position");
    const dt = svc("Clock").dt;
    for (const e of [...this.entities]) {
      const tc = e.getComponent("TraderComponent");
      if (!tc.home) continue;
      if (isAlive(e)) {
        tc.vacantFor = 0;
        continue;
      }
      if (at && dist(at.x, at.y, tc.home.x, tc.home.y) > recovery.abandonDistance) tc.vacantFor += dt;
      if (tc.vacantFor < traders[tc.traderId].replaceSeconds) continue;
      // the body goes with them: a replacement must not arrive to find it
      const shelf = { stock: tc.stock, restockAt: tc.restockAt };
      despawn(e);
      spawnTrader(tc.traderId, tc.home, { shelf });
    }
  }

  update(realDt) {
    const open = this.session;
    for (const trader of this.entities) {
      if (trader !== open?.trader) restockIfDue(trader); // the shelf never changes under the player's eyes
    }
    this.replaceMissing();
    if (!open) return;
    const player = getPlayer();
    // a visit ends if whoever is trading, or whoever they trade with, can no longer do it
    if (!player || open.buyer !== player || !isAlive(open.buyer) || !isAlive(open.trader) || player.getComponent("PlayerComponent").inVehicle) {
      this.close();
      return;
    }
    if (this.notice && (this.notice.age += realDt) > NOTICE_SECONDS) this.notice = null;
  }
}
