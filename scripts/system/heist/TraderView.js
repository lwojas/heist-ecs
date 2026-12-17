import { System } from "../System.js";
import { spriteLayers } from "../utils/spriteLayers.js";

const FONT = "Menlo, 'IBM Plex Mono', 'SF Mono', Consolas, monospace";
const W = 1280;
const H = 720;
const PANEL_W = 640;
const ROW_H = 34;
const SECTION_H = 34;
const HEAD_H = 76;
const FOOT_H = 84;
const BUTTON = { w: 128, h: 24 };
const POOR = "CAN'T AFFORD";
const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const COLOR = { text: "#e8edf2", muted: "#7c8793", dim: "#56606c", accent: "#ff6b6b", good: "#7ed99a" };

// Draws the trading screen and passes the player's choices back to TraderSystem. It is a utility list in the
// HUD's own look: dark panel, hairline borders, monospace, the red accent. Click a button or use W/S + Enter;
// Escape or [CLOSE] leaves. Buttons act when released, so a click that closes the screen is over before play resumes.
export class TraderView extends System {
  constructor(trader) {
    super();
    this.trader = trader;
    const K = Phaser.KeyCode;
    this.keys = game.input.keyboard.addKeys({ up: K.W, down: K.S, upA: K.UP, downA: K.DOWN, enter: K.ENTER, cancel: K.ESC });
    this.gfx = game.add.graphics(0, 0);
    this.gfx.fixedToCamera = true;
    spriteLayers.debug.add(this.gfx);
    this.pool = [];
    this.used = 0;
    this.armed = false;
    this.prev = {};
    this.pressedOn = null;
    this.sel = 0;
    this.escArmed = false;
  }

  put(str, x, y, size, color, ax = 0, ay = 0, stroke = 3) {
    let t = this.pool[this.used++];
    if (!t) {
      t = game.add.text(0, 0, "", { font: `${size}px ${FONT}`, fill: color, stroke: "#05070a", strokeThickness: 3 });
      t.fixedToCamera = true;
      spriteLayers.debug.add(t);
      this.pool.push(t);
    }
    t.visible = true;
    if (t.text !== str) t.setText(str);
    t.fontSize = size;
    t.fill = color;
    if (t.strokeThickness !== stroke) t.strokeThickness = stroke;
    // aligned by hand to whole pixels: a fractional anchor offset blurs small text
    t.anchor.setTo(0, 0);
    t.cameraOffset.setTo(Math.round(x - t.width * ax), Math.round(y - t.height * ay));
  }

  edge(name) {
    const down = this.keys[name].isDown;
    const pressed = down && !this.prev[name];
    const released = !down && this.prev[name];
    this.prev[name] = down;
    return { pressed, released };
  }

  hideAll() {
    this.gfx.clear();
    for (const t of this.pool) t.visible = false;
    this.armed = false;
    this.pressedOn = null;
  }

  update() {
    const sys = this.trader;
    if (!sys.isOpen) {
      this.hideAll();
      return;
    }
    const g = this.gfx;
    g.clear();
    this.used = 0;
    const pointer = game.input.activePointer;
    const down = pointer.leftButton.isDown;
    if (!this.armed) {
      // whatever is held as the screen opens (the interact key, a mouse button) is not a choice
      this.armed = true;
      this.prevDown = down;
      this.escArmed = false;
      this.sel = Math.max(0, sys.rows().findIndex((r) => !r.reason));
      for (const k of ["up", "down", "upA", "downA", "enter", "cancel"]) this.edge(k);
    }
    const rows = sys.rows();

    // ---- layout ---------------------------------------------------------------
    const sections = [];
    rows.forEach((r, i) => {
      if (sections[sections.length - 1]?.name !== r.section) sections.push({ name: r.section, rows: [] });
      sections[sections.length - 1].rows.push({ ...r, index: i });
    });
    const bodyH = sections.reduce((h, s) => h + SECTION_H + s.rows.length * ROW_H + 8, 0);
    const panelH = HEAD_H + bodyH + FOOT_H;
    const px = (W - PANEL_W) / 2;
    const py = Math.max(12, (H - panelH) / 2);
    const buttons = []; // { id, x, y, w, h, enabled, label }
    const rowButton = (r, y) => ({ id: r.id, x: px + PANEL_W - 24 - BUTTON.w, y: y + (ROW_H - BUTTON.h) / 2, ...BUTTON, enabled: !r.reason, label: r.reason === POOR ? "BUY" : r.reason ?? "BUY", row: r.index });
    let y = py + HEAD_H;
    const rowYs = [];
    for (const s of sections) {
      s.y = y;
      y += SECTION_H;
      for (const r of s.rows) {
        rowYs[r.index] = y;
        buttons.push(rowButton(r, y));
        y += ROW_H;
      }
      y += 8;
    }
    const close = { id: "close", x: px + PANEL_W - 24 - BUTTON.w, y: py + panelH - 54, ...BUTTON, enabled: true, label: "CLOSE" };
    buttons.push(close);

    // ---- input ----------------------------------------------------------------
    const over = buttons.find((b) => pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h);
    if (over?.row !== undefined) this.sel = over.row;
    const pressedNow = down && !this.prevDown;
    const releasedNow = !down && this.prevDown;
    this.prevDown = down;
    if (pressedNow) this.pressedOn = over?.id ?? null;
    if (releasedNow) {
      if (over && over.id === this.pressedOn) this.activate(over);
      this.pressedOn = null;
    }
    const [dn, dnA, upK, upA] = ["down", "downA", "up", "upA"].map((k) => this.edge(k).pressed);
    const step = (dn || dnA ? 1 : 0) - (upK || upA ? 1 : 0);
    if (step && rows.length) this.sel = (this.sel + step + rows.length) % rows.length;
    if (this.edge("enter").pressed && rows[this.sel] && !rows[this.sel].reason) sys.buy(rows[this.sel].id);
    const esc = this.edge("cancel");
    if (esc.pressed) this.escArmed = true;
    if (esc.released && this.escArmed) {
      sys.close();
    }
    if (!sys.isOpen) {
      this.hideAll();
      return;
    }

    // ---- draw -----------------------------------------------------------------
    g.beginFill(0x05070a, 0.55);
    g.drawRect(0, 0, W, H);
    g.endFill();
    g.beginFill(0x05070a, 0.94);
    g.lineStyle(1, 0x3a4350, 1);
    g.drawRect(px, py, PANEL_W, panelH);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xff6b6b, 0.9);
    g.drawRect(px, py, PANEL_W, 2);
    g.endFill();

    this.put(sys.title(), px + 24, py + 18, 22, COLOR.text);
    g.beginFill(0x3a4350, 1);
    g.drawRect(px + 24, py + HEAD_H - 14, PANEL_W - 48, 1);
    g.endFill();

    for (const s of sections) {
      this.put(s.name, px + 24, s.y + 12, 11, COLOR.dim);
      for (const r of s.rows) {
        const ry = rowYs[r.index];
        const selected = r.index === this.sel;
        if (selected) {
          g.beginFill(0xffffff, 0.06);
          g.drawRect(px + 12, ry, PANEL_W - 24, ROW_H);
          g.endFill();
        }
        const dim = !!r.reason && r.reason !== POOR;
        this.put(r.name, px + 24, ry + 9, 13, dim ? COLOR.muted : COLOR.text);
        if (r.detail) this.put(r.detail, px + 264, ry + 10, 11, COLOR.muted);
        this.put(`STOCK ${r.left}`, px + 330, ry + 10, 11, r.left ? COLOR.muted : COLOR.accent);
        this.put(money(r.price), px + 470, ry + 9, 13, r.reason === POOR ? COLOR.accent : dim ? COLOR.muted : COLOR.text, 1);
      }
    }

    for (const b of buttons) {
      const hot = b.enabled && over === b;
      const held = hot && this.pressedOn === b.id;
      g.beginFill(b.enabled ? (held ? 0x3a4350 : hot ? 0x252c35 : 0x161b22) : 0x0b0e12, 1);
      g.lineStyle(1, b.enabled ? 0x9aa5b1 : 0x2a313a, 1);
      g.drawRect(b.x, b.y, b.w, b.h);
      g.endFill();
      g.lineStyle(0);
      this.put(b.label, b.x + b.w / 2, b.y + b.h / 2, 11, b.enabled ? COLOR.text : COLOR.dim, 0.5, 0.5, 0);
    }

    g.beginFill(0x3a4350, 1);
    g.drawRect(px + 24, py + panelH - FOOT_H + 6, PANEL_W - 48, 1);
    g.endFill();
    this.put("CASH", px + 24, py + panelH - 62, 11, COLOR.dim);
    this.put(money(sys.cash()), px + 24, py + panelH - 48, 22, COLOR.text);
    const note = sys.notice;
    this.put(note ? note.text : "[W/S] SELECT   [ENTER] BUY   [ESC] CLOSE", px + 24, py + panelH - 18, 10, note ? (note.ok ? COLOR.good : COLOR.accent) : COLOR.dim);

    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
  }

  activate(button) {
    if (button.id === "close") this.trader.close();
    else if (button.enabled) this.trader.buy(button.id);
  }
}
