import { TACNET_KEY, seesThroughTacnet } from "../common/morp-functions.js";
import { LAMP_FLAG, SIGHT_FLAG, carriesLamp, clearSight, daylight, filtersToken, groundSeen, lampLight, lampOff, readyMark, ruleDetection, ruleSight, seeAnew, seesAllRound, seesPlainly, sightChoices, tokenSeenFromAfar } from "./senses.js";
// Physical/Mental bars are two-part (health zone + Death Rating/Insanity overflow), like the actor sheet, not a single-fill native bar.
const { Token } = foundry.canvas.placeables;

// A token with sight recognises others only as far as the rules let it see.
export class EPtokenDocument extends foundry.documents.TokenDocument {
  _prepareDetectionModes() {
    super._prepareDetectionModes();
    if (this.sight.enabled) ruleDetection(this.detectionModes);
  }
}

const OVERFLOW_BY_ATTRIBUTE = {
  "health.physical": { key: "death", colors: [0xa72727, 0x711616] },
  "health.mental": { key: "insanity", colors: [0x782dab, 0x48166c] }
};

const APPROXIMATION_SEGMENTS = 6;
const BAR_ANIMATION_STEP_MS = 7; // matches damage.js's barUp()/barDown() pacing on the actor sheet

// Coarse non-owner view: segment slots per zone are reserved by width share (same ratio as the exact
// bar), then each zone independently lights up its own slots by its own fill.
function drawApproximatedFill(bar, baseWidth, overflowWidth, baseFill, overflowFill, bh, s, colors) {
  const totalWidth = baseWidth + overflowWidth;
  const baseSlots = Math.round(baseWidth / totalWidth * APPROXIMATION_SEGMENTS);
  const overflowSlots = APPROXIMATION_SEGMENTS - baseSlots;

  const litBaseSegments = baseFill > 0 ? Math.max(1, Math.ceil(baseFill * baseSlots)) : 0;
  const litOverflowSegments = overflowFill > 0 ? Math.max(1, Math.ceil(overflowFill * overflowSlots)) : 0;

  const gap = 2 * s;
  const segmentWidth = (totalWidth - gap * (APPROXIMATION_SEGMENTS - 1)) / APPROXIMATION_SEGMENTS;
  for (let i = 0; i < litBaseSegments; i++) {
    bar.beginFill(colors[0], 1.0).drawRoundedRect(i * (segmentWidth + gap), 0, segmentWidth, bh, 1 * s);
  }
  for (let i = 0; i < litOverflowSegments; i++) {
    bar.beginFill(colors[1], 1.0).drawRoundedRect((baseSlots + i) * (segmentWidth + gap), 0, segmentWidth, bh, 1 * s);
  }
}

/**
 * Keeps what a user sees through tacnets current when someone joins or leaves one.
 * @returns {void}
 */
export function registerTacnetVision() {
  const refresh = foundry.utils.debounce(seeAnew, 50);
  const carriesTacnet = effect => Array.from(effect?.changes ?? effect?.system?.changes ?? []).some(change => change.key === TACNET_KEY);
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (carriesTacnet(effect)) refresh(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => { if (Array.from(item.effects ?? []).some(carriesTacnet)) refresh(); });
  Hooks.on("controlToken", refresh);
}

const SIGHT_PALETTE = "epSight";

// The icon each sight has on a token's controls.
const SIGHT_ICONS = Object.freeze({
  normal: "fa-solid fa-eye", lowLight: "fa-solid fa-moon", infrared: "fa-solid fa-temperature-high", lidar: "fa-solid fa-vector-polygon",
  tRay: "fa-solid fa-wave-square", xRay: "fa-solid fa-x-ray", radar: "fa-solid fa-radar", sonar: "fa-solid fa-waveform-lines"
});

/**
 * A control for a token's controls, as Foundry builds its own.
 * @param {String} icon - The icon's classes
 * @param {String} title - The key of the text shown on hovering
 * @returns {HTMLButtonElement} The control
 */
function hudControl(icon, title) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-icon";
  button.dataset.tooltip = title;
  const glyph = button.appendChild(document.createElement("i"));
  glyph.className = icon;
  glyph.inert = true;
  return button;
}

/**
 * The choice of sight as one button in the controls' left column that shows the sight chosen. It opens
 * a row of buttons to its left, one for every other sight.
 * @param {Object} hud - The token's controls
 * @param {HTMLElement} column - The left column
 * @param {{id: String, label: String, active: Boolean, effect: String}[]} choices - The sights offered, one under a name of its own with its effect
 * @param {Function} choose - Called with the sight picked
 * @returns {void}
 */
function sightFlyout(hud, column, choices, choose) {
  const chosen = choices.find(choice => choice.active);
  // The button and its row share a holder, so the row keeps to the button wherever the column puts it.
  const holder = column.appendChild(document.createElement("div"));
  Object.assign(holder.style, { position: "relative", display: "flex", flex: "none" });
  const open = holder.appendChild(hudControl(SIGHT_ICONS[chosen.effect ?? chosen.id], chosen.label));
  open.dataset.action = "togglePalette";
  open.dataset.palette = SIGHT_PALETTE;
  open.dataset.epSightChosen = chosen.id;
  const row = holder.appendChild(document.createElement("div"));
  row.className = "palette";
  row.dataset.palette = SIGHT_PALETTE;
  Object.assign(row.style, { display: "flex", gap: "8px", padding: "8px", right: "calc(100% + 8px)", top: "50%", transform: "translateY(-50%)" });
  for (const choice of choices.filter(other => !other.active)) {
    const button = row.appendChild(hudControl(SIGHT_ICONS[choice.effect ?? choice.id], choice.label));
    button.style.height = "var(--control-size)";
    button.dataset.epSight = choice.id;
    button.addEventListener("click", () => {
      hud.togglePalette(SIGHT_PALETTE, false);
      choose(choice.id);
    });
  }
}

/**
 * Puts on the controls of a token that sees the switch of its lamp and, where its actor can look with
 * more than plain sight, the choice of the sight it looks with.
 * @returns {void}
 */
export function registerSightSwitch() {
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud.object;
    if (!token.hasSight) return;
    const column = html.querySelector(".col.left");

    const choices = sightChoices(token);
    if (choices.length > 1) sightFlyout(hud, column, choices, id => token.document.setFlag("eclipsephase", SIGHT_FLAG, id));

    const off = lampOff(token);
    const lamp = column.appendChild(hudControl("fa-solid fa-flashlight", off ? "ep2e.senses.hud.lampOff" : "ep2e.senses.hud.lampOn"));
    lamp.dataset.epControl = "lamp";
    lamp.classList.toggle("active", !off);
    lamp.addEventListener("click", () => token.document.setFlag("eclipsephase", LAMP_FLAG, off));
  });
}

export default class EPtoken extends Token {
  /**
   * Whether this token is only a source of sight through a tacnet, not one of the user's own.
   * @returns {Boolean} True for a tacnet's shared sight
   */
  get #sharedSight() {
    if (!canvas.visibility.tokenVision || !this.hasSight || this.document.hidden || super._isVisionSource()) return false;
    return seesThroughTacnet(this, this.layer.placeables, game.user);
  }

  _isVisionSource() {
    return super._isVisionSource() || this.#sharedSight;
  }

  // Whether this token's sight reaches the user only through a tacnet, as of the last time its sight was set up. The map filter draws such sight with its own look.
  sightIsShared = false;

  // Every token sees by the rules, shared sight too: all round where its actor does, and with plain sight only while no other sight has taken its place.
  _getVisionSourceData() {
    this.sightIsShared = this.#sharedSight;
    return ruleSight(super._getVisionSourceData(), metres => this.getLightRadius(metres), { allRound: seesAllRound(this.actor), plain: seesPlainly(this), clear: clearSight(this) });
  }

  /**
   * Whether this token lights its way with a lamp right now.
   * @returns {Boolean} True for a seeing token without a light of its own, where there is no daylight, unless its lamp is switched off
   */
  get #lamp() {
    return carriesLamp({ sight: this.hasSight, hidden: this.document.hidden, light: this.document.light, daylight: daylight(), off: lampOff(this) });
  }

  _isLightSource() {
    return super._isLightSource() || this.#lamp;
  }

  _getLightSourceData() {
    const data = super._getLightSourceData();
    return this.#lamp ? lampLight(data, metres => this.getLightRadius(metres)) : data;
  }

  // An outline or blip is drawn as strongly as the sight that recognises the token shows its place. A blip is a picture of its own, no filter.
  _renderDetectionFilter(renderer) {
    const mark = this.detectionFilter;
    const filter = readyMark(this);
    if (!filter) return;
    // Foundry draws with the token's detection filter: for the moment that is the mark's own.
    this.detectionFilter = filter;
    super._renderDetectionFilter(renderer);
    this.detectionFilter = mark;
  }

  // Sight by the rules has a limited angle whatever the token is configured with, so turning the token turns its sight.
  get hasLimitedSourceAngle() {
    return this.hasSight || super.hasLimitedSourceAngle;
  }

  // Whom the user sees only from afar or only hears shows neither name nor bars, whatever they are set to show.
  #nameless = false;
  // A token drawn as an outline shows nothing but that where nobody sees the ground it stands on, and a blip always stands in place of its token.
  #filterOnly = false;

  // A token that shows as a blip: its frame has the blip's colour and strength, whoever the token belongs to.
  #blipped = false;
  // A token that shows an aura around it.
  #aura = false;

  _refreshVisibility() {
    super._refreshVisibility();
    const nameless = this.visible && (!!this.detectionFilter?.nameless || tokenSeenFromAfar(this));
    const blipped = this.visible && !!this.detectionFilter?.alone;
    const aura = this.visible && !!this.detectionFilter?.aura;
    const filterOnly = this.visible && filtersToken(this.detectionFilter) && (blipped || !groundSeen({ ...this.center, elevation: this.document.elevation ?? 0 }));
    if (nameless === this.#nameless && filterOnly === this.#filterOnly && blipped === this.#blipped && aura === this.#aura) return;
    this.#nameless = nameless;
    this.#filterOnly = filterOnly;
    this.#blipped = blipped;
    this.#aura = aura;
    // Foundry refreshes the state before the visibility, so the change shows right here; the flag follows for what depends on the state.
    this._refreshState();
    this.renderFlags.set({ refreshState: true });
  }

  _refreshState() {
    super._refreshState();
    if (this.#nameless) this.nameplate.visible = this.bars.visible = false;
    if (this.#filterOnly && this.mesh) this.mesh.alpha = 0;
    if (!this.#blipped) {
      this.border.alpha = 1;
      if (this.blip && !this.blip.destroyed) this.blip.visible = false;
    }
    if (!this.#aura && this.aura && !this.aura.destroyed) this.aura.visible = false;
  }

  _getBorderColor() {
    return this.detectionFilter?.alone ? this.detectionFilter.tint : super._getBorderColor();
  }

  _refreshMesh() {
    super._refreshMesh();
    if (this.#filterOnly && this.mesh) this.mesh.alpha = 0;
  }

  // Per bar index: displayed/target scalar (0..combinedMax) driving the fill animation.
  #barFill = {};
  #barAnimId = {};

  // Bar2 sits below the token (see _drawBar), so nameplate/tooltip are repositioned to avoid it.
  _refreshSize() {
    super._refreshSize();
    const { width, height } = this.document.getSize();
    const offset = CONFIG.Canvas.objectBorderThickness * 0.75 * canvas.dimensions.uiScale;
    this.nameplate.anchor.set(0.5, 1);
    this.nameplate.position.set(width / 2, -offset);
    this.tooltip.anchor.set(1, 0.5);
    this.tooltip.position.set(-offset, height / 2);
  }

  _drawBar(index, bar, data) {
    const split = OVERFLOW_BY_ATTRIBUTE[data.attribute];
    const overflow = split && this.actor?.system?.health?.[split.key];
    const { height } = this.document.getSize();
    const s = canvas.dimensions.uiScale;

    if (!split || !overflow?.max || !data.max) {
      super._drawBar(index, bar, data);
      // Move bar2 below the token instead of native's top-of-token spot (bar1 stays native, inside).
      if (index === 1) bar.position.set(0, height + 4 * s);
      return;
    }

    // Source the target from the actor's own persisted data, not `data`/`overflow` (the TokenDocument
    // bar mirror, which Foundry tweens through intermediate values on every redraw) - keeps our own
    // animation single-shot. death.value derives from physical.value, so animating physical.value
    // alone gives base-then-overflow fill for free.
    const rawValue = Number(foundry.utils.getProperty(this.actor.system, data.attribute)?.value ?? 0);
    const combinedMax = data.max + overflow.max;
    const target = Math.clamp(rawValue, 0, combinedMax);

    let state = this.#barFill[index];
    if (!state) state = this.#barFill[index] = { displayed: target, target };

    if (state.target !== target) {
      state.target = target;
      this.#animateBar(index, bar, data, overflow, split, state);
    } else if (this.#barAnimId[index] === undefined) {
      this.#renderBar(index, bar, data, overflow, split, state.displayed);
    }
  }

  #animateBar(index, bar, data, overflow, split, state) {
    if (this.#barAnimId[index] !== undefined) return; // already converging on the (possibly just-updated) target
    const animId = Symbol();
    this.#barAnimId[index] = animId;
    const combinedMax = data.max + overflow.max;
    const STEP = combinedMax * 0.01; // ~1% of the combined range per tick, matching damage.js's pacing

    (async () => {
      while (this.#barAnimId[index] === animId && !this.destroyed && state.displayed !== state.target) {
        const delta = state.target - state.displayed;
        state.displayed += Math.sign(delta) * Math.min(STEP, Math.abs(delta));
        this.#renderBar(index, bar, data, overflow, split, state.displayed);
        await new Promise(resolve => setTimeout(resolve, BAR_ANIMATION_STEP_MS));
      }
      if (this.#barAnimId[index] === animId) this.#barAnimId[index] = undefined;
    })();
  }

  #renderBar(index, bar, data, overflow, split, displayedValue) {
    const { width, height } = this.document.getSize();
    const s = canvas.dimensions.uiScale;
    const bw = width;
    const bh = 16 * (this.document.height >= 2 ? 1.5 : 1) * s; // twice the native bar height

    const baseWidth = bw * (data.max / (data.max + overflow.max));
    const overflowWidth = bw - baseWidth;

    const showApprox = this.document.getFlag("eclipsephase", "showApproximation") ?? true;
    const useApproximation = showApprox && !this.document.isOwner;

    // Fill fractions derive from the single animated scalar, mirroring EPactor.js's
    // _calculatePhysicalHealth (death stays 0 until physical crosses its max).
    const baseFill = Math.clamp(displayedValue, 0, data.max) / data.max;
    const overflowFill = Math.clamp(displayedValue - data.max, 0, overflow.max) / overflow.max;

    bar.clear();
    bar.lineStyle(s, 0x000000, 1.0);
    bar.beginFill(0x000000, 0.5).drawRoundedRect(0, 0, bw, bh, 3 * s);
    if (useApproximation) {
      drawApproximatedFill(bar, baseWidth, overflowWidth, baseFill, overflowFill, bh, s, split.colors);
    } else {
      bar.beginFill(split.colors[0], 1.0).drawRoundedRect(0, 0, baseFill * baseWidth, bh, 2 * s);
      bar.beginFill(split.colors[1], 1.0).drawRoundedRect(baseWidth, 0, overflowFill * overflowWidth, bh, 2 * s);
    }

    // Bar1 stays inside the token at the bottom edge (native spot); bar2 sits below, outside the token.
    bar.position.set(0, index === 0 ? height - bh : height + 4 * s);
  }
}
