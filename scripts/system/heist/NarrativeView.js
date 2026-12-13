import { System } from "../System.js";
import { speakers } from "../../data/heist/Missions.js";
import { spriteLayers } from "../utils/spriteLayers.js";
import { getPlayer, now } from "../utils/heist/world.js";

const FONT = "Menlo, 'IBM Plex Mono', 'SF Mono', Consolas, monospace";
const W = 1280;
const H = 720;
const BUBBLE_W = 300;

// Draws what NarrativeSystem holds, and passes the player's "continue" key (Enter) back to it.
// A message is a bubble beside the player, as if from the speaker in the collar; a card covers the
// screen. Presentation only: it never touches missions.
export class NarrativeView extends System {
  constructor(narrative) {
    super();
    this.narrative = narrative;
    this.enter = game.input.keyboard.addKey(Phaser.KeyCode.ENTER);
    this.gfx = game.add.graphics(0, 0);
    this.gfx.fixedToCamera = true;
    spriteLayers.debug.add(this.gfx);
    this.images = {};
    this.speaker = this.text(0, 0, 11, "#ff6b6b", 0, 0);
    this.body = this.text(0, 0, 13, "#e8edf2", 0, 0);
    this.body.wordWrap = true;
    this.body.wordWrapWidth = BUBBLE_W - 24;
    this.hint = this.text(0, 0, 10, "#56606c", 0, 0);
    this.cardSpeaker = this.text(W / 2, 0, 12, "#ff6b6b", 0.5, 0);
    this.cardTitle = this.text(W / 2, 0, 30, "#e8edf2", 0.5, 0);
    this.cardBody = this.text(W / 2, 0, 16, "#cfd6dd", 0.5, 0);
    this.cardBody.align = "center";
    this.cardBody.lineSpacing = 8;
    this.cardHint = this.text(W / 2, 0, 11, "#9aa5b1", 0.5, 0);
  }

  text(x, y, size, color, ax, ay) {
    const t = game.add.text(x, y, "", { font: `${size}px ${FONT}`, fill: color, stroke: "#05070a", strokeThickness: 3 });
    t.fixedToCamera = true;
    t.cameraOffset.setTo(x, y);
    t.anchor.setTo(ax, ay);
    spriteLayers.debug.add(t);
    return t;
  }

  place(t, x, y) {
    t.cameraOffset.setTo(x, y);
  }

  update() {
    if (this.enter.justDown) this.narrative.continue();
    const g = this.gfx;
    g.clear();
    const { card, message } = this.narrative;
    this.drawCard(g, card);
    this.drawMessage(g, card ? null : message);
  }

  drawMessage(g, msg) {
    const shown = !!msg;
    for (const t of [this.speaker, this.body, this.hint]) t.visible = shown;
    if (!shown) return;
    const player = getPlayer();
    const pp = player.getComponent("Position");
    const who = speakers[msg.speaker] ?? { name: String(msg.speaker ?? "").toUpperCase(), color: "#9aa5b1" };
    this.speaker.setText(who.name);
    this.speaker.addColor(who.color, 0);
    this.body.setText(msg.text);
    this.hint.setText(msg.dismiss === "button" ? "[ENTER]" : "");
    const h = 18 + 16 + this.body.height + (msg.dismiss === "button" ? 16 : 6);
    const sx = pp.x - game.camera.x;
    const sy = pp.y - game.camera.y;
    const x = Math.max(12, Math.min(W - BUBBLE_W - 12, sx + 28));
    const y = Math.max(12, Math.min(H - h - 12, sy - 40 - h));
    const fade = Math.min(1, msg.age / 0.2) * (msg.dismiss === "timeout" ? Math.min(1, (msg.duration / 1000 - msg.age) / 0.3) : 1);
    // a thin line from the collar to the bubble
    g.lineStyle(1, 0xff6b6b, 0.5 * fade);
    g.moveTo(sx - 6, sy);
    g.lineTo(x + 12, y + h);
    g.lineStyle(0);
    g.beginFill(0x05070a, 0.82 * fade);
    g.lineStyle(1, 0x3a2326, fade);
    g.drawRect(x, y, BUBBLE_W, h);
    g.endFill();
    g.lineStyle(0);
    const blink = Math.floor(now() * 6) % 2 ? 1 : 0.35; // the speaker's light
    g.beginFill(0xff4b4b, blink * fade);
    g.drawCircle(x + 12, y + 14, 5);
    g.endFill();
    this.place(this.speaker, x + 22, y + 8);
    this.place(this.body, x + 12, y + 28);
    this.place(this.hint, x + BUBBLE_W - 60, y + h - 16);
    for (const t of [this.speaker, this.body, this.hint]) t.alpha = fade;
  }

  drawCard(g, card) {
    const shown = !!card;
    for (const t of [this.cardSpeaker, this.cardTitle, this.cardBody, this.cardHint]) t.visible = shown;
    for (const s of Object.values(this.images)) s.visible = false;
    if (!shown) return;
    g.beginFill(0x05070a, 0.9);
    g.drawRect(0, 0, W, H);
    g.endFill();
    const imgW = 420;
    const imgH = 190;
    const top = 90;
    const left = W / 2 - imgW / 2;
    const sprite = this.imageFor(card.image);
    if (sprite) {
      sprite.visible = true;
      sprite.cameraOffset.setTo(W / 2, top + imgH / 2);
      sprite.scale.setTo(Math.min(imgW / sprite.texture.width, imgH / sprite.texture.height));
    } else {
      g.beginFill(0x10151b, 1);
      g.lineStyle(1, 0x3a4350, 1);
      g.drawRect(left, top, imgW, imgH);
      g.endFill();
      g.lineStyle(0);
    }
    const who = speakers[card.speaker];
    this.cardSpeaker.setText(who ? who.name : (card.speaker ?? "").toUpperCase());
    this.cardSpeaker.addColor(who?.color ?? "#9aa5b1", 0);
    this.cardTitle.setText((card.title ?? "").toUpperCase());
    this.cardBody.setText(card.text ?? "");
    this.place(this.cardSpeaker, W / 2, top + imgH + 24);
    this.place(this.cardTitle, W / 2, top + imgH + 44);
    this.place(this.cardBody, W / 2, top + imgH + 96);
    if (card.dismiss === "button") {
      this.cardHint.setText("[ENTER]  CONTINUE");
      this.cardHint.alpha = Math.floor(now() * 2) % 2 ? 1 : 0.5;
    } else {
      this.cardHint.setText("");
      g.beginFill(0x9aa5b1, 0.8);
      g.drawRect(W / 2 - 80, H - 90, 160 * Math.min(1, (card.age * 1000) / card.duration), 2);
      g.endFill();
    }
    this.place(this.cardHint, W / 2, H - 120);
  }

  // The card's graphic is a texture key already in the cache; without one a plain frame stands in
  imageFor(key) {
    if (!key || !game.cache.checkImageKey(key)) return null;
    if (!this.images[key]) {
      const s = game.add.sprite(0, 0, key);
      s.fixedToCamera = true;
      s.anchor.setTo(0.5);
      spriteLayers.debug.add(s);
      this.images[key] = s;
    }
    return this.images[key];
  }
}
