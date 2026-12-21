import { TACNET_KEY, seesThroughTacnet } from "../common/morp-functions.js";
import { feedsOwner } from "../common/drones.js";
import { LAMP_FLAG, SIGHT_FLAG, carriesLamp, clearSight, daylight, filtersToken, groundSeen, iconOutline, lampLight, lampOff, markFromAfar, markLabel, perceiveAnew, readyMark, ruleDetection, ruleSight, seeAnew, seesAllRound, seesByItself, seesPlainly, sharedTokenShown, sightChoices, statesPerceived, tokenSeenFromAfar } from "./senses.js";
import { conditionEntry, conditionsPerceived } from "../common/conditions.js";
// Physical/Mental bars are two-part (health zone + Death Rating/Insanity overflow), like the actor sheet, not a single-fill native bar.
const { Token } = foundry.canvas.placeables;

// A token recognises others only as far as the rules let it see. Every token is ready for it:
// one of an NPC or goon may see by what its actor has, without sight being set up on it.
export class EPtokenDocument extends foundry.documents.TokenDocument {
  _prepareDetectionModes() {
    super._prepareDetectionModes();
    ruleDetection(this.detectionModes);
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

/**
 * Whether a graphics chip is one of Apple's.
 * @param {String} renderer - The chip as its driver names it
 * @returns {Boolean} True for an Apple chip
 */
export const isAppleChip = renderer => /apple/i.test(String(renderer ?? ""));

/**
 * Lets an Apple graphics chip draw every run of what is drawn together from a buffer of its own.
 * Such a chip stalls when one buffer is filled again and again within a frame, which costs most
 * of the frames in a scene with many tokens; PIXI knows this of phones and tablets only.
 * @returns {void}
 */
export function registerDrawBuffers() {
  Hooks.on("canvasReady", () => {
    const gl = canvas.app.renderer.gl;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    if (info && isAppleChip(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) PIXI.BatchRenderer.canUploadSameBuffer = false;
  });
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
 * The sight choice on a token's controls: one button showing the chosen sight, which opens a row
 * of buttons for the others to its left.
 * @param {Object} hud - The token's controls
 * @param {HTMLElement} column - The left column
 * @param {{id: String, label: String, active: Boolean, effect: String}[]} choices - The sights offered, as sightChoices gives them
 * @param {Function} choose - Called with the sight picked
 * @returns {void}
 */
function sightFlyout(hud, column, choices, choose) {
  const chosen = choices.find(choice => choice.active);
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
 * Puts the lamp switch and the sight choice on the controls of a token that sees.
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
   * Whether this token only shares its sight with the user: through a tacnet, or as a drone whose
   * owner the user looks through.
   * @returns {Boolean} True for shared sight
   */
  get #sharedSight() {
    if (!canvas.visibility.tokenVision || !this.hasSight || this.document.hidden || super._isVisionSource()) return false;
    return seesThroughTacnet(this, this.layer.placeables, game.user) || feedsOwner(this, this.layer.placeables);
  }

  _isVisionSource() {
    return super._isVisionSource() || this.#sharedSight;
  }

  // Whether this token's sight is shared, through a tacnet or by a drone with its owner, as of the
  // last time its sight was set up. The map filter draws such sight with its own look.
  sightIsShared = false;

  // Every token sees by the rules, shared sight too.
  _getVisionSourceData() {
    this.sightIsShared = this.#sharedSight;
    return ruleSight(super._getVisionSourceData(), metres => this.getLightRadius(metres), { allRound: seesAllRound(this.actor), plain: seesPlainly(this), clear: clearSight(this) });
  }

  // A token of an NPC or goon with a sight, sense, state or tacnet has sight by itself.
  get hasSight() {
    return super.hasSight || seesByItself(this.actor);
  }

  /**
   * Whether the GM hides this token and the user is a GM: such a token shows as it is, whatever
   * the token in use sees.
   * @returns {Boolean} True for a hidden token in front of a GM
   */
  get #hiddenForGM() {
    return this.document.hidden && game.user.isGM;
  }

  // A token that shares its sight is not simply shown: the user's own sight says how. In the
  // calm state a token seen only from afar gets its mark. A GM sees a hidden token always.
  get isVisible() {
    perceiveAnew(this);
    const visible = super.isVisible;
    if (this.#hiddenForGM) return visible || (this._preview?._previewType !== "config" && !(this.layer.active && this.document.visible && ui.placeables?.isEntryVisible(this) === false));
    const shown = visible && this.sightIsShared && !this.controlled && !this.isPreview && this.vision?.active ? sharedTokenShown(this) : visible;
    if (shown) markFromAfar(this);
    return shown;
  }

  /**
   * Whether this token lights its way with a lamp right now.
   * @returns {Boolean} True as carriesLamp says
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

  // Draws the token's mark as readyMark sets it up. A blip is a sprite of its own, no filter.
  _renderDetectionFilter(renderer) {
    const mark = this.detectionFilter;
    const filter = readyMark(this);
    if (!filter) return;
    this.detectionFilter = filter;
    super._renderDetectionFilter(renderer);
    this.detectionFilter = mark;
  }

  // Sight by the rules always has a limited angle, so turning the token turns its sight.
  get hasLimitedSourceAngle() {
    return this.hasSight || super.hasLimitedSourceAngle;
  }

  // The token shows neither name nor bars: seen only from afar, or only heard.
  #nameless = false;
  // Only the token's mark is drawn, not its picture: a blip, or an outline on ground nobody sees.
  #filterOnly = false;

  // The token shows as a blip; its frame takes the blip's colour and strength.
  #blipped = false;
  // The token shows an aura.
  #aura = false;
  // Found by an opposed sense: what its nameplate shows on hover, empty for nothing; otherwise undefined.
  #label = undefined;
  // What shows of the token's conditions: "all", "posture" or "none".
  #states = "all";
  // The token's condition icons are outlined.
  #outlined = false;

  // Each condition icon takes the outline the sight in view asks for; the plate behind them stays.
  _refreshEffects() {
    super._refreshEffects();
    const outline = iconOutline();
    for (const icon of this.effects.children) if (icon !== this.effects.bg) icon.filters = outline ? [outline] : null;
  }

  // Of a token not perceived in full only the conditions its posture gives away are drawn.
  async _drawEffects() {
    if (this.#states === "all") return super._drawEffects();
    this.effects.renderable = false;
    this.effects.removeChildren().forEach(child => child.destroy());
    this.effects.bg = this.effects.addChild(new PIXI.Graphics());
    this.effects.bg.zIndex = -1;
    this.effects.overlay = null;
    const drawn = conditionsPerceived(this.actor?.statuses, this.#states).map((id, index) => this._drawEffect(conditionEntry(id).img, null).then(icon => { if (icon) icon.zIndex = index; }));
    await Promise.allSettled(drawn);
    this.effects.sortChildren();
    this.effects.renderable = true;
    this.renderFlags.set({ refreshEffects: true });
  }

  _refreshVisibility() {
    super._refreshVisibility();
    const states = this.visible ? statesPerceived(this) : this.#states;
    if (states !== this.#states) {
      this.#states = states;
      this.renderFlags.set({ redrawEffects: true });
    }
    const outlined = !!iconOutline();
    if (outlined !== this.#outlined) {
      this.#outlined = outlined;
      this.renderFlags.set({ refreshEffects: true });
    }
    const nameless = this.visible && !this.#hiddenForGM && (!!this.detectionFilter?.nameless || tokenSeenFromAfar(this));
    const blipped = this.visible && !!this.detectionFilter?.alone;
    const aura = this.visible && !!this.detectionFilter?.aura;
    const filterOnly = this.visible && filtersToken(this.detectionFilter) && (blipped || !groundSeen({ ...this.center, elevation: this.document.elevation ?? 0 }));
    const label = blipped ? markLabel(this) : undefined;
    if (nameless === this.#nameless && filterOnly === this.#filterOnly && blipped === this.#blipped && aura === this.#aura && label === this.#label) return;
    const relabel = label !== this.#label;
    this.#nameless = nameless;
    this.#filterOnly = filterOnly;
    this.#blipped = blipped;
    this.#aura = aura;
    this.#label = label;
    if (relabel) this._refreshNameplate();
    this._refreshState();
    this.renderFlags.set({ refreshState: true });
  }

  _refreshState() {
    super._refreshState();
    if (this.#nameless) this.nameplate.visible = this.bars.visible = false;
    if (this.#label !== undefined) {
      this.bars.visible = false;
      this.nameplate.visible = !!this.#label && this.hover;
    }
    if (this.#filterOnly && this.mesh) this.mesh.alpha = 0;
    if (!this.#blipped) {
      this.border.alpha = 1;
      if (this.blip && !this.blip.destroyed) this.blip.visible = false;
    }
    if (!this.#aura && this.aura && !this.aura.destroyed) this.aura.visible = false;
    if (!this.tooltip.text) this.tooltip.visible = false;
  }

  // An elevation label without text is not drawn: drawn empty it still takes each token out of
  // the run the tokens are drawn in, which costs frames in a scene with many tokens.
  _refreshTooltip() {
    super._refreshTooltip();
    this.tooltip.visible = !!this.tooltip.text && !this.document.isSecret;
  }

  // A token an opposed sense found shows what the sense knows of it, not its name.
  _refreshNameplate() {
    super._refreshNameplate();
    if (this.#label) this.nameplate.text = this.#label;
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
