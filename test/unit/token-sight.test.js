import { makeActor, setSetting } from "../setup/factories.js";
import { SIGHT, AWARENESS, EMISSIONS, ENHANCED_RANGE, LAMP, SENSES, WAVES, ICON_OUTLINE, blipMark, sightDisplayChanged } from "../../module/canvas/senses.js";

// module/canvas/EPtoken.js extends Foundry's token classes at import time. These stand-ins do what
// Foundry does as far as the system's own overrides lean on it.
foundry.canvas = {
  placeables: {
    Token: class Token {
      get hasSight() { return this.document.sight.enabled; }
      get hasLimitedSourceAngle() { return false; }
      get center() { return this.at; }
      getLightRadius(metres) { return metres * 10 + 5; }
      get isVisible() { this.detectionFilter = this.noticedWith ?? null; return this.inSight; }
      _isVisionSource() { return this.controlled; }
      _isLightSource() { return !!(this.document.light?.dim || this.document.light?.bright); }
      _getLightSourceData() { return { rotation: this.document.rotation, angle: 360, dim: this.document.light?.dim ?? 0, bright: this.document.light?.bright ?? 0 }; }
      _getVisionSourceData() { return { rotation: this.document.rotation, angle: 360, radius: 605, lightRadius: Infinity, visionMode: "basic" }; }
      _refreshVisibility() { this.visible = this.inSight; }
      _refreshState() { this.border.tint = this._getBorderColor(); this.nameplate.visible = this.bars.visible = true; this.tooltip.visible = !this.document.isSecret; if (this.mesh) this.mesh.alpha = 1; }
      _refreshTooltip() { this.tooltip.text = this.document.elevation ? `+${this.document.elevation} m` : ""; }
      _getBorderColor() { return 0x33bc4e; }
      _refreshMesh() { if (this.mesh) this.mesh.alpha = 1; }
      _refreshEffects() { this.laidOut = (this.laidOut ?? 0) + 1; }
    }
  }
};
foundry.documents.TokenDocument = class TokenDocument {
  _prepareDetectionModes() {
    if (this.sight.enabled) this.detectionModes = { lightPerception: { enabled: true, range: Infinity }, basicSight: { enabled: true, range: this.sight.range } };
  }
};

let EPtoken;
let EPtokenDocument;
let isAppleChip;
let registerDrawBuffers;

/**
 * A token on the stand-in canvas.
 * @param {Object} [changes] - What differs from a token with sight that the user controls
 * @returns {Object} The token
 */
function place(changes = {}) {
  const token = new EPtoken();
  Object.assign(token, {
    document: { sight: { enabled: true }, hidden: false, rotation: 90 }, controlled: true, inSight: true, at: { x: 0, y: 0 },
    nameplate: { visible: false }, bars: { visible: false }, tooltip: { visible: true, text: "" }, border: { alpha: 1, tint: 0 }, effects: { children: [] }, renderFlags: { set: jest.fn() }, layer: canvas.tokens, ...changes
  });
  canvas.tokens.placeables.push(token);
  return token;
}

/**
 * A character on the players' tacnet.
 * @param {String} name - Its name
 * @returns {Object} The actor
 */
const onTacnet = (name, senses = {}) => makeActor({ type: "character", name, system: { additionalSystems: { senses: { tacnet: true, ...senses } } } });

beforeAll(async () => {
  ({ default: EPtoken, EPtokenDocument, isAppleChip, registerDrawBuffers } = await import("../../module/canvas/EPtoken.js"));
});

beforeEach(() => {
  global.PIXI = { Filter: class Filter { constructor(vertex, fragment, uniforms) { this.uniforms = { ...uniforms }; } } };
  global.canvas = {
    visibility: { tokenVision: true }, effects: { visionSources: [], testInsideLight: point => point.x < 100 }, tokens: { placeables: [] }, dimensions: { distancePixels: 10 },
    environment: { globalLightSource: { active: false, data: { darkness: { min: 0, max: 1 } } }, darknessLevel: 0 }
  };
  setSetting("eclipsephase", "visionEffects", true);
});

describe("a token's sight on the canvas", () => {
  test("it sees by the rules whatever it was configured with, and keeps where it looks", () => {
    expect(place()._getVisionSourceData()).toEqual({ rotation: 90, angle: SIGHT.angle, radius: 0, lightRadius: SIGHT.clear * 10 + 5, visionMode: "basic" });
  });

  test("a token whose actor has all-round sight sees behind itself, and nothing more in the dark whatever else it has", () => {
    const gifted = makeActor({ type: "character", name: "Gifted", system: { additionalSystems: { senses: { lowLight: true, infrared: true, vision360: true } } } });

    expect(place({ actor: gifted })._getVisionSourceData()).toEqual({ rotation: 90, angle: 360, radius: 0, lightRadius: SIGHT.clear * 10 + 5, visionMode: "basic" });
  });

  test("a token whose actor has enhanced vision sees clearly as far as it says, with plain sight and with sight without light", () => {
    const eyes = enhancedVision => makeActor({ type: "character", name: "Gifted", system: { additionalSystems: { senses: { enhancedVision, lowLight: true } } } });
    const looking = (actor, sight) => place({ actor, document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight } } } })._getVisionSourceData().lightRadius;

    expect([looking(eyes(true), "normal"), looking(eyes(true), "lowLight")]).toEqual([ENHANCED_RANGE * 10 + 5, ENHANCED_RANGE * 10 + 5]);
    expect([looking(eyes(60), "normal"), looking(eyes("60"), "lowLight")]).toEqual([605, 605]);
    expect([looking(eyes(150), "normal"), looking(eyes(150), "lowLight")]).toEqual([1505, (SENSES.lowLight.range + SENSES.lowLight.extra) * 10 + 5]);
    expect([looking(eyes(10), "normal"), looking(eyes(10), "lowLight")]).toEqual([SIGHT.clear * 10 + 5, SIGHT.clear * 10 + 5]);
    expect([looking(eyes(false), "normal"), looking(eyes(false), "lowLight")]).toEqual([SIGHT.clear * 10 + 5, SIGHT.clear * 10 + 5]);
    expect(ENHANCED_RANGE).toBe(100);
  });

  test("the sight chosen on a token decides whether plain sight is on: with sight without light it is, with another sight it shows the token's own place only", () => {
    const gifted = makeActor({ type: "character", name: "Gifted", system: { additionalSystems: { senses: { lowLight: true, infrared: true } } } });
    const looking = sight => place({ actor: gifted, document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight } } } })._getVisionSourceData().lightRadius;

    expect([looking("normal"), looking("lowLight"), looking("infrared"), looking("radar")]).toEqual([SIGHT.clear * 10 + 5, SIGHT.clear * 10 + 5, 1, SIGHT.clear * 10 + 5]);
  });

  test("an elevation label without text is not drawn, and is drawn as soon as it has one unless the token is secret", () => {
    const token = place();
    const shown = () => { token._refreshState(); token._refreshTooltip(); return token.tooltip.visible; };

    expect(shown()).toBe(false);
    token._refreshState();
    expect(token.tooltip.visible).toBe(false);

    token.document.elevation = 5;
    expect([shown(), token.tooltip.text]).toEqual([true, "+5 m"]);
    token._refreshState();
    expect(token.tooltip.visible).toBe(true);

    token.document.isSecret = true;
    expect(shown()).toBe(false);

    token.document.isSecret = false;
    token.document.elevation = 0;
    expect(shown()).toBe(false);
  });

  test("turning a token with sight turns its sight", () => {
    expect(place().hasLimitedSourceAngle).toBe(true);
    expect(place({ document: { sight: { enabled: false } } }).hasLimitedSourceAngle).toBe(false);
  });

  test("sight shared through a tacnet sees by the same rules, and is marked as shared for the map", () => {
    const watcher = place({ actor: onTacnet("Watcher") });
    const sharing = place({ actor: onTacnet("Scout"), controlled: false });

    expect(sharing._isVisionSource()).toBe(true);
    expect(sharing._getVisionSourceData()).toEqual(watcher._getVisionSourceData());
    expect([watcher.sightIsShared, sharing.sightIsShared]).toEqual([false, true]);
  });

  test("a token that shares its sight sends plain sight, whichever sight it looks with itself", () => {
    const watcher = place({ actor: onTacnet("Watcher") });
    const scanning = { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight: "infrared" } } };
    const sharing = place({ actor: onTacnet("Scout", { enhancedVision: true, infrared: true }), document: scanning, controlled: false });
    const own = place({ actor: onTacnet("Scout", { enhancedVision: true, infrared: true }), document: scanning });

    expect(sharing._getVisionSourceData()).toEqual({ ...watcher._getVisionSourceData(), lightRadius: ENHANCED_RANGE * 10 + 5 });
    expect(own._getVisionSourceData().lightRadius).toBe(1);
  });

  test("a token of an NPC or goon with a sight, sense, state or tacnet has sight without being set up for it, and a character's does not", () => {
    const blind = { sight: { enabled: false }, hidden: false, rotation: 90 };
    const having = (type, senses) => place({ actor: makeActor({ type, name: "Guard", system: { additionalSystems: { senses } } }), document: blind, controlled: true });

    expect([having("npc", { radar: true }), having("goon", { egoSense: 20 }), having("npc", { enhancedVision: true }), having("goon", { tacnet: true })].map(token => token.hasSight)).toEqual([true, true, true, true]);
    expect([having("npc", {}), having("npc", { radar: false }), having("character", { radar: true }), place({ document: blind })].map(token => token.hasSight)).toEqual([false, false, false, false]);
    expect(place({ actor: makeActor({ type: "npc", name: "Guard" }) }).hasSight).toBe(true);

    const guard = having("npc", { radar: true });
    expect([guard._isVisionSource(), guard._isLightSource(), guard.hasLimitedSourceAngle]).toEqual([true, true, true]);
  });

  test("a token that stops sharing its sight is no longer marked", () => {
    const watcher = place({ actor: onTacnet("Watcher") });
    const sharing = place({ actor: onTacnet("Scout"), controlled: false });
    sharing._getVisionSourceData();

    watcher.controlled = false;
    sharing.controlled = true;
    sharing._getVisionSourceData();

    expect(sharing.sightIsShared).toBe(false);
  });

  test("a token recognises others as far as the rules let it see, and is ready for it without sight set up on it", () => {
    const seeing = Object.assign(new EPtokenDocument(), { sight: { enabled: true, range: 60 } });
    const blind = Object.assign(new EPtokenDocument(), { sight: { enabled: false, range: 60 }, detectionModes: {} });

    seeing._prepareDetectionModes();
    blind._prepareDetectionModes();

    const listed = Object.fromEntries(["lowLight", "infrared", "lidar", "tRay", "xRay", "radar", "sonar", "electricalSense", "egoSense"].map(id => [id, { enabled: true, range: 0 }]));
    expect(seeing.detectionModes).toEqual({ lightPerception: { enabled: true, range: SIGHT.far }, basicSight: { enabled: true, range: 0 }, ...listed, ownSenses: { enabled: true, range: 0 }, [AWARENESS]: { enabled: true, range: SIGHT.awareness }, [EMISSIONS]: { enabled: true, range: SIGHT.far } });
    expect(blind.detectionModes).toEqual(seeing.detectionModes);
  });
});

describe("drawing on an Apple graphics chip", () => {
  const RENDERER = 37446;

  /**
   * Draws a scene on a chip of this name and says how PIXI fills its buffers afterwards.
   * @param {String|null} chip - The chip as its driver names it, null when the driver names none
   * @returns {Boolean} Whether PIXI keeps filling the same buffer
   */
  function drawnOn(chip) {
    global.PIXI.BatchRenderer = { canUploadSameBuffer: true };
    canvas.app = { renderer: { gl: { getExtension: () => (chip === null ? null : { UNMASKED_RENDERER_WEBGL: RENDERER }), getParameter: id => (id === RENDERER ? chip : "") } } };
    registerDrawBuffers();
    global.__ep.hookHandlers.get("canvasReady").at(-1)();
    return PIXI.BatchRenderer.canUploadSameBuffer;
  }

  test("an Apple chip is known by the name its driver gives, whichever way the browser draws", () => {
    expect(["ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)", "ANGLE (Apple, Apple M1, OpenGL 4.1)", "Apple GPU", "Apple M1"].map(isAppleChip)).toEqual([true, true, true, true]);
    expect(["ANGLE (Intel Inc., ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)", "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)", "", undefined].map(isAppleChip)).toEqual([false, false, false, false]);
  });

  test("on an Apple chip every run is drawn from a buffer of its own, and elsewhere nothing changes", () => {
    expect(drawnOn("ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)")).toBe(false);
    expect(drawnOn("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe(true);
    expect(drawnOn(null)).toBe(true);
  });
});

describe("a token's lamp on the canvas", () => {
  test("where there is no daylight a seeing token lights a cone forward", () => {
    const token = place();

    expect(token._isLightSource()).toBe(true);
    expect(token._getLightSourceData()).toEqual({ rotation: 90, angle: LAMP.angle, dim: LAMP.dim * 10 + 5, bright: LAMP.bright * 10 + 5 });
  });

  test("switched off on the token it does not shine, and shines again once switched on", () => {
    const token = place({ document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { lamp: false } } } });

    expect(token._isLightSource()).toBe(false);
    expect(token._getLightSourceData()).toEqual({ rotation: 90, angle: 360, dim: 0, bright: 0 });

    token.document.flags.eclipsephase.lamp = true;
    expect(token._isLightSource()).toBe(true);
  });

  test("in daylight it carries none", () => {
    canvas.environment.globalLightSource.active = true;
    const token = place();

    expect(token._isLightSource()).toBe(false);
    expect(token._getLightSourceData()).toEqual({ rotation: 90, angle: 360, dim: 0, bright: 0 });
  });

  test("a token with a light of its own keeps that, and one without sight or hidden has no lamp", () => {
    const own = place({ document: { sight: { enabled: true }, hidden: false, rotation: 0, light: { dim: 80, bright: 40 } } });
    const blind = place({ document: { sight: { enabled: false }, hidden: false, rotation: 0 } });
    const hidden = place({ document: { sight: { enabled: true }, hidden: true, rotation: 0 } });

    expect(own._getLightSourceData()).toEqual({ rotation: 0, angle: 360, dim: 80, bright: 40 });
    expect([own, blind, hidden].map(token => token._isLightSource())).toEqual([true, false, false]);
  });
});

describe("a token that is noticed close by", () => {
  test("who is only heard shows as a blip in place of the token, without name or bars, by daylight and without, in light and in the dark", () => {
    foundry.utils.Color = { fromRGB: ([red, green, blue]) => (Math.round(red * 255) << 16) + (Math.round(green * 255) << 8) + Math.round(blue * 255) };
    const sound = blipMark(WAVES.colours.heard.inner, true);
    // Light falls on everything close to the watcher, and somebody sees that ground.
    canvas.effects.visionSources.push({ active: true, x: 0, y: 0, updateId: 1, isBlinded: false, object: place(), light: { contains: x => x < 100 }, los: { config: { radius: 100 }, contains: () => true } });
    const drawn = () => [{ x: 400, y: 0 }, { x: 50, y: 0 }].map(at => {
      const token = place({ controlled: false, at, noticedWith: sound, mesh: { alpha: 1 } });
      const noticed = token.isVisible;
      token._refreshVisibility();
      token._refreshState();
      token._refreshMesh();
      return [noticed, token.detectionFilter, token.mesh.alpha, token.border.tint, token.nameplate.visible, token.bars.visible];
    });
    const blip = [true, sound, 0, 0xffffff, false, false];

    expect(drawn()).toEqual([blip, blip]);
    canvas.environment.globalLightSource.active = true;
    expect(drawn()).toEqual([blip, blip]);
  });

  test("where nobody sees the ground it stands on, a token drawn with a filter of its own shows nothing but that", () => {
    // Nobody has a line of sight here, so no ground is seen.
    canvas.effects.visionSources.push({ active: true, object: place() });
    const outlined = place({ controlled: false, at: { x: 50, y: 0 }, detectionFilter: {}, mesh: { alpha: 1 } });
    const plain = place({ controlled: false, at: { x: 50, y: 0 }, mesh: { alpha: 1 } });
    for (const token of [outlined, plain]) {
      token._refreshVisibility();
      token._refreshState();
      token._refreshMesh();
    }

    expect([outlined.mesh.alpha, plain.mesh.alpha]).toEqual([0, 1]);
    expect(outlined.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });
  });

  test("on ground somebody sees, a token with a filter of its own keeps its picture under it", () => {
    global.PIXI.Circle = class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return { contains: () => false }; } };
    const gifted = makeActor({ type: "character", name: "Gifted", system: { additionalSystems: { senses: { enhancedVision: true, lowLight: true, infrared: true } } } });
    const watcher = place({ actor: gifted, externalRadius: 10, document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight: "infrared" } } } });
    // The heat picture is everything ahead of the watcher.
    canvas.effects.visionSources.push({ active: true, x: 0, y: 0, updateId: 1, isBlinded: false, object: watcher, light: { contains: () => false }, los: { config: { radius: 100 }, contains: x => x >= 0 } });
    const outlined = place({ controlled: false, at: { x: 200, y: 0 }, detectionFilter: {}, mesh: { alpha: 1 } });

    outlined._refreshVisibility();
    outlined._refreshState();

    expect(outlined.mesh.alpha).toBe(1);
  });

  test("a blip stands in place of its token on any ground, and the token's frame takes the blip's colour instead of telling whose it is", () => {
    foundry.utils.Color = { fromRGB: ([red, green, blue]) => (Math.round(red * 255) << 16) + (Math.round(green * 255) << 8) + Math.round(blue * 255) };
    global.PIXI.Circle = class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return { contains: () => false }; } };
    const gifted = makeActor({ type: "character", name: "Sweeping", system: { additionalSystems: { senses: { radar: true } } } });
    const watcher = place({ actor: gifted, externalRadius: 10, document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight: "infrared" } } } });
    // Somebody sees the ground everywhere ahead.
    canvas.effects.visionSources.push({ active: true, x: 0, y: 0, updateId: 1, isBlinded: false, object: watcher, light: { contains: () => false }, los: { config: { radius: 100 }, contains: x => x >= 0 } });
    const blip = blipMark(SENSES.radar.colour);
    const blipped = place({ controlled: false, at: { x: 200, y: 0 }, detectionFilter: blip, mesh: { alpha: 1 }, blip: { visible: true } });

    // Its picture is hidden and its frame coloured as soon as it is noticed, before Foundry refreshes its state.
    blipped._refreshVisibility();
    expect([blipped.mesh.alpha, blipped.border.tint]).toEqual([0, 0xd9052e]);
    blipped._refreshState();
    blipped._refreshMesh();

    expect(blipped.mesh.alpha).toBe(0);
    expect(blipped.border.tint).toBe(0xd9052e);
    expect(blipped.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });

    // Its frame fades with the blip; drawn as itself again, the token has its own frame back in full.
    blipped.border.alpha = 0.3;
    blipped._refreshState();
    expect([blipped.border.alpha, blipped.blip.visible]).toEqual([0.3, true]);
    blipped.detectionFilter = null;
    blipped.renderFlags.set.mockClear();
    blipped._refreshVisibility();
    // Its own picture and frame are back in the same step, and the blip is gone.
    expect([blipped.mesh.alpha, blipped.border.alpha, blipped.border.tint, blipped.blip.visible]).toEqual([1, 1, 0x33bc4e, false]);
    blipped._refreshState();
    expect(blipped.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });
    expect([blipped.mesh.alpha, blipped.border.alpha, blipped.border.tint, blipped.blip.visible]).toEqual([1, 1, 0x33bc4e, false]);
  });
});

describe("a token the GM hides", () => {
  afterEach(() => { game.user.isGM = true; });

  test("a GM sees it wherever it stands, whatever the token in use sees; a player sees it no more than Foundry lets him", () => {
    const hid = () => place({ document: { sight: { enabled: true }, hidden: true, rotation: 90 }, controlled: false, inSight: false });
    const shown = place({ controlled: false, inSight: false });

    expect([hid().isVisible, shown.isVisible]).toEqual([true, false]);
    expect(place({ document: { sight: { enabled: true }, hidden: true, rotation: 90 }, controlled: false, inSight: false, _preview: { _previewType: "config" } }).isVisible).toBe(false);
    game.user.isGM = false;
    expect(hid().isVisible).toBe(false);
  });
});

describe("the condition icons on a token under X-rays", () => {
  test("each icon is outlined in black while a token in view looks with X-rays, the plate behind them is not, and the outline goes with the sight", () => {
    const create = jest.fn(options => ({ options }));
    foundry.canvas.rendering = { filters: { OutlineOverlayFilter: { create } } };
    const viewer = sight => ({ active: true, light: { contains: () => true }, object: { actor: { system: { additionalSystems: { senses: { enhancedVision: true, xRay: true } } } }, document: { flags: { eclipsephase: { sight } } } } });
    const [plate, icon] = [{}, {}];
    const other = place({ controlled: false, effects: { bg: plate, children: [plate, icon] } });

    canvas.effects.visionSources.push(viewer("xRay"));
    other._refreshVisibility();
    expect(other.renderFlags.set).toHaveBeenCalledWith({ refreshEffects: true });
    other._refreshEffects();
    expect(create).toHaveBeenCalledWith({ outlineColor: [0, 0, 0, 1], knockout: false, wave: false });
    expect([icon.filters[0].thickness, icon.filters[0].animated, plate.filters, other.laidOut]).toEqual([ICON_OUTLINE, false, undefined, 1]);

    canvas.effects.visionSources[0] = viewer(undefined);
    other.renderFlags.set.mockClear();
    other._refreshVisibility();
    expect(other.renderFlags.set).toHaveBeenCalledWith({ refreshEffects: true });
    other._refreshEffects();
    expect(icon.filters).toBeNull();
  });
});

describe("the name and the bars of a token seen only from afar", () => {
  /**
   * Somebody looking, with clear sight on everything left of a line.
   * @param {Number} edge - Where clear sight ends
   * @returns {Object} The sight source
   */
  const looking = edge => {
    const source = { active: true, light: { contains: x => x < edge } };
    canvas.effects.visionSources.push(source);
    return source;
  };

  test("they are not shown, and shown again once the token is seen clearly", () => {
    const source = looking(100);
    const other = place({ controlled: false, at: { x: 400, y: 0 } });

    other._refreshVisibility();
    other._refreshState();
    expect(other.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });
    expect([other.nameplate.visible, other.bars.visible]).toEqual([false, false]);

    source.light = { contains: x => x < 500 };
    other._refreshVisibility();
    other._refreshState();
    expect(other.renderFlags.set).toHaveBeenCalledTimes(2);
    expect([other.nameplate.visible, other.bars.visible]).toEqual([true, true]);
  });

  test("in the calm state it is marked in the colour of its disposition, and still without name and bars", () => {
    foundry.canvas.rendering = { filters: { OutlineOverlayFilter: class { static defaultUniforms = {}; static _createFragmentShader() { return ""; } static create(options) { return { outline: options, uniforms: {} }; } } } };
    foundry.utils.Color = { ...foundry.utils.Color, from: number => ({ rgb: [(number >> 16) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255] }) };
    CONFIG.Canvas = { ...CONFIG.Canvas, dispositionColors: { HOSTILE: 0xE72124 } };
    looking(100);
    const other = place({ controlled: false, at: { x: 400, y: 0 }, mesh: { alpha: 1 }, document: { sight: { enabled: true }, hidden: false, rotation: 90, disposition: -1 } });
    const shown = [other.isVisible, other.detectionFilter];

    setSetting("eclipsephase", "sightDisplay", "calm");
    sightDisplayChanged();
    const calm = other.isVisible;
    other._refreshVisibility();
    other._refreshState();
    const outline = other.detectionFilter?.outline.outlineColor;
    setSetting("eclipsephase", "sightDisplay", "immersive");
    sightDisplayChanged();

    expect(shown).toEqual([true, null]);
    expect([calm, outline]).toEqual([true, [0xE7 / 255, 0x21 / 255, 0x24 / 255, 1]]);
    expect([other.mesh.alpha, other.nameplate.visible, other.bars.visible]).toEqual([1, false, false]);
  });

  test("nothing is redrawn while it stays as it is", () => {
    looking(100);
    const other = place({ controlled: false, at: { x: 400, y: 0 } });

    other._refreshVisibility();
    other._refreshVisibility();

    expect(other.renderFlags.set).toHaveBeenCalledTimes(1);
  });

  test("a token that lends its own sight, one inside clear sight and one nobody looks at keep theirs", () => {
    looking(100);
    const lending = place({ controlled: false, at: { x: 400, y: 0 }, vision: { active: true } });
    const near = place({ controlled: false, at: { x: 50, y: 0 } });
    const unwatched = place({ controlled: false, at: { x: 400, y: 0 } });
    const refresh = token => {
      token._refreshVisibility();
      token._refreshState();
    };

    refresh(lending);
    refresh(near);
    canvas.effects.visionSources.length = 0;
    refresh(unwatched);

    expect([lending, near, unwatched].map(token => [token.nameplate.visible, token.bars.visible])).toEqual([[true, true], [true, true], [true, true]]);
  });

  test("under infrared who stands in the heat picture within the range of clear sight keeps them, under a sketching sight nobody does", () => {
    global.PIXI.Circle = class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return { contains: () => true }; } };
    const gifted = makeActor({ type: "character", name: "Gifted", system: { additionalSystems: { senses: { enhancedVision: true, lowLight: true, infrared: true, lidar: true } } } });
    const watcher = place({ actor: gifted, externalRadius: 10, document: { sight: { enabled: true }, hidden: false, rotation: 90, flags: { eclipsephase: { sight: "infrared" } } } });
    // The picture is everything ahead of the watcher, who sees nothing clearly.
    canvas.effects.visionSources.push({ active: true, x: 0, y: 0, updateId: 1, isBlinded: false, object: watcher, light: { contains: () => false }, los: { config: { radius: 100 }, contains: x => x >= 0 } });
    const named = at => {
      const other = place({ controlled: false, at });
      other._refreshVisibility();
      other._refreshState();
      return other.nameplate.visible && other.bars.visible;
    };

    expect([named({ x: 200, y: 0 }), named({ x: 400, y: 0 }), named({ x: -100, y: 0 })]).toEqual([true, false, false]);

    const outlined = place({ controlled: false, at: { x: 200, y: 0 }, detectionFilter: {} });
    outlined._refreshVisibility();
    outlined._refreshState();
    expect(outlined.nameplate.visible).toBe(false);

    watcher.document.flags.eclipsephase.sight = "lidar";
    expect(named({ x: 200, y: 0 })).toBe(false);
  });

  test("a token the user does not see at all is left alone", () => {
    looking(100);
    const hidden = place({ controlled: false, inSight: false, at: { x: 400, y: 0 } });

    hidden._refreshVisibility();

    expect(hidden.renderFlags.set).not.toHaveBeenCalled();
  });
});
