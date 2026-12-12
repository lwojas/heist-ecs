import { System } from "../System.js";
import { ServiceLocator } from "../../services/ServiceLocator.js";
import { HeistEvents } from "../../data/heist/HeistEvents.js";
import { weapons } from "../../data/heist/Weapons.js";
import { crimeLabels } from "../../data/heist/Crimes.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getPlayer, entityManager, now, isAlive } from "../utils/heist/world.js";
import { openReports } from "../utils/heist/reports.js";
import { rectContains } from "../utils/heist/geometry.js";

const FONT = "Menlo, 'IBM Plex Mono', 'SF Mono', Consolas, monospace";
const COLORS = {
  info: "#9aa5b1",
  good: "#7ed99a",
  alert: "#ff6b6b",
  police: "#7fb2ff",
  witness: "#f2a33a",
  combat: "#ffb27a",
};
// What the police are doing about the player (WantedComponent.standing); "clear" is the only safe one
const STANDING = {
  clear: { text: "UNNOTICED", color: "#9aa5b1" },
  searched: { text: "UNIDENTIFIED", color: "#f2a33a" },
  identified: { text: "IDENTIFIED", color: "#ff6b6b" },
  hunted: { text: "HUNTED", color: "#ff6b6b" },
  pursued: { text: "PURSUED", color: "#ff3b3b" },
};
const W = 1280;
const H = 720;
const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const mmss = (s) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, "0")}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

// Camera-fixed HUD in the style of the concept art: sparse monospace readouts,
// weapon and ammo bottom-left, cash bottom-right, collar timer at the top.
export class HudSystem extends System {
  constructor() {
    super();
    this.log = [];
    this.gfx = game.add.graphics(0, 0);
    this.gfx.fixedToCamera = true;
    spriteLayers.debug.add(this.gfx);

    this.timer = this.text(W / 2, 18, "", 22, "#ff5a5a", 0.5, 0);
    this.target = this.text(W / 2, 46, "", 11, "#9aa5b1", 0.5, 0);
    this.logText = this.text(24, 20, "", 11, "#9aa5b1", 0, 0);
    this.logText.lineSpacing = 4;
    this.weapon = this.text(32, 664, "", 13, "#cfd6dd", 0, 0);
    this.location = this.text(32, 588, "", 11, "#9aa5b1", 0, 0);
    this.location.lineSpacing = 4;
    this.status = this.text(W - 32, 640, "", 11, "#9aa5b1", 1, 0);
    this.cash = this.text(W - 32, 660, "", 24, "#e8edf2", 1, 0);
    this.prompt = this.text(W / 2, 600, "", 13, "#e8edf2", 0.5, 0);
    this.reportText = this.text(W - 32, 20, "", 10, "#7fb2ff", 1, 0);
    this.precisionText = this.text(W / 2, 74, "", 11, "#8fd3ff", 0.5, 0);
    this.overTitle = this.text(W / 2, H / 2 - 60, "", 54, "#e8edf2", 0.5, 0.5);
    this.overBody = this.text(W / 2, H / 2 + 10, "", 15, "#cfd6dd", 0.5, 0);
    this.overBody.lineSpacing = 8;

    const events = ServiceLocator.resolve("game", "EventSystem");
    events.on(HeistEvents.LOG, ({ text, kind }) => this.log.push({ text, kind, t: now() }));
  }

  text(x, y, str, size, color, ax, ay) {
    const t = game.add.text(x, y, str, { font: `${size}px ${FONT}`, fill: color, stroke: "#05070a", strokeThickness: 3 });
    t.fixedToCamera = true;
    t.cameraOffset.setTo(x, y);
    t.anchor.setTo(ax, ay);
    spriteLayers.debug.add(t);
    return t;
  }

  update() {
    const player = getPlayer();
    const run = entityManager().getEntityById("run")?.getComponent("RunStateComponent");
    if (!player || !run) return;
    const g = this.gfx;
    g.clear();
    const t = now();

    const wallet = player.getComponent("WalletComponent");
    const collar = player.getComponent("BombCollarComponent");
    const holder = player.getComponent("WeaponHolderComponent");
    const health = player.getComponent("HealthComponent");
    const body = player.getComponent("BodyComponent");
    const wanted = player.getComponent("WantedComponent");
    const prec = player.getComponent("PrecisionComponent");
    const interactor = player.getComponent("InteractorComponent");

    // Collar
    const low = collar.timeLeft < 60;
    this.timer.setText(`COLLAR  ${mmss(collar.timeLeft)}`);
    this.timer.addColor(low && Math.floor(t * 2) % 2 ? "#ffffff" : "#ff5a5a", 0);
    this.target.setText(`SECURED ${money(wallet.banked)}  /  TARGET ${money(run.targetCash)}`);

    // Weapon + bars (bottom-left)
    const def = weapons[holder.weaponId];
    this.weapon.setText(
      def
        ? `${def.name}${holder.silenced ? " (SUPPRESSED)" : ""}  ${holder.reload > 0 ? "RELOADING" : holder.mag} / ${holder.reserve}`
        : "UNARMED",
    );
    const barW = 124;
    g.beginFill(0x2b323b, 0.8);
    g.drawRect(32, 688, barW, 3);
    g.drawRect(32, 696, barW, 3);
    g.endFill();
    if (def) {
      g.beginFill(0xe8edf2, 0.9);
      g.drawRect(32, 688, barW * (holder.mag / def.magSize), 3);
      g.endFill();
    }
    g.beginFill(0xc9423f, 0.95);
    g.drawRect(32, 696, barW * Math.max(0, health.health / health.maxHealth), 3);
    g.endFill();
    if (body.armor > 0) {
      g.beginFill(0x4aa3ff, 0.95);
      g.drawRect(32, 702, barW * (body.armor / 100), 2);
      g.endFill();
    }

    // Cash + wanted status (bottom-right)
    this.cash.setText(money(wallet.cash));
    const level = wanted.level;
    const stars = `${"■".repeat(level)}${"□".repeat(4 - level)}`;
    const standing = STANDING[wanted.standing] ?? STANDING.clear;
    this.status.setText(wanted.standing === "clear" ? standing.text : `${standing.text}  ·  ${stars}`);
    this.status.addColor(standing.color, 0);
    if (wanted.arrestMeter > 0) {
      g.beginFill(0x4aa3ff, 0.9);
      g.drawRect(W - 32 - 160, 640 - 8, 160 * Math.min(1, wanted.arrestMeter), 3);
      g.endFill();
    }

    // Open police reports: show only what the police themselves know
    const lines = openReports().slice(0, 3).map((e) => {
      const r = e.getComponent("CrimeReportComponent");
      const who = r.suspectTags.length ? r.suspectTags.join("/").toUpperCase() : "NO DESCRIPTION";
      return `${crimeLabels[r.crimeType] ?? r.crimeType} · ${who}`;
    });
    this.reportText.setText(lines.length ? "POLICE REPORTS\n" + lines.join("\n") : "");

    // Message log
    const recent = this.log.filter((l) => t - l.t < 14).slice(-7);
    this.logText.setText(recent.map((l) => `› ${l.text}`).join("\n"));
    this.logText.alpha = 0.95;

    // Location readout
    this.location.setText(this.locationInfo(player));

    // Prompt
    let prompt = "";
    if (player.getComponent("PlayerComponent").inVehicle) prompt = "[E] EXIT VEHICLE    [W/S] DRIVE   [A/D] STEER";
    else if (interactor.target) {
      const inter = interactor.target.getComponent("InteractableComponent");
      prompt = interactor.blockedReason ? `✕ ${interactor.blockedReason}` : `[E] ${inter.prompt}${inter.holdTime ? " (HOLD)" : ""}`;
      if (inter.action === "take_loot") {
        const loot = interactor.target.getComponent("LootComponent");
        if (!interactor.blockedReason) prompt += `  ${money(loot.amount)}`;
      }
      if (interactor.progress > 0) {
        g.beginFill(0x2b323b, 0.9);
        g.drawRect(W / 2 - 80, 626, 160, 4);
        g.endFill();
        g.beginFill(0xf2a33a, 1);
        g.drawRect(W / 2 - 80, 626, 160 * Math.min(1, interactor.progress), 4);
        g.endFill();
      }
    }
    this.prompt.setText(prompt);
    this.prompt.addColor(interactor.blockedReason ? "#ff6b6b" : "#e8edf2", 0);

    // Precision readout
    if (prec.active) {
      this.precisionText.setText("PRECISION  ·  HOVER A BODY REGION  ·  CLICK TO SHOOT  ·  [Q] EXIT");
      g.beginFill(0x8fd3ff, 0.8);
      g.drawRect(W / 2 - 80, 92, 160 * prec.energy, 2);
      g.endFill();
    } else {
      this.precisionText.setText(prec.energy < 1 ? "" : "");
    }

    this.gameOver(run, wallet, g);
  }

  locationInfo(player) {
    const pp = player.getComponent("Position");
    for (const e of entityManager().world) {
      const est = e.getComponent("EstablishmentComponent");
      if (!est) continue;
      const b = est.bounds;
      if (!rectContains({ x: b.x - 50, y: b.y - 50, w: b.w + 100, h: b.h + 100 }, pp.x, pp.y)) continue;
      const staff = est.staffIds.filter((id) => {
        const s = entityManager().getEntityById(id);
        return s && isAlive(s);
      }).length;
      const alarms = est.alarmIds.length;
      const cams = est.cctvIds.filter((id) => !entityManager().getEntityById(id)?.getComponent("CCTVComponent").destroyed).length;
      const exits = est.exits.map((x) => x.label).join(" / ");
      return `${est.name}\n${est.exits.length} EXITS (${exits}) · ${staff} STAFF · ${alarms ? "SILENT ALARM" : "NO ALARM"} · ${cams ? cams + " CCTV" : "NO CCTV"}`;
    }
    return "";
  }

  gameOver(run, wallet, g) {
    if (run.status === "playing") {
      this.overTitle.setText("");
      this.overBody.setText("");
      return;
    }
    g.beginFill(0x05070a, 0.72);
    g.drawRect(0, 0, W, H);
    g.endFill();
    const titles = { won: "NIGHT COMPLETE", dead: "YOU DIED", arrested: "BUSTED", exploded: "DETONATED" };
    this.overTitle.setText(titles[run.status] ?? "GAME OVER");
    this.overTitle.addColor(run.status === "won" ? "#7ed99a" : "#ff5a5a", 0);
    const lost = wallet.cash;
    this.overBody.setText(
      run.status === "won"
        ? `COLLAR DISARMED\nSECURED ${money(wallet.banked)}\n\nPRESS R TO PLAY AGAIN`
        : `${run.reason}\nSECURED ${money(wallet.banked)} / TARGET ${money(run.targetCash)}\nUNSECURED ${money(lost)} LOST\n\nPRESS R TO RESTART`,
    );
  }
}
