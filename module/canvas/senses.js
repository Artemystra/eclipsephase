// What a figure sees and hears on the map: how far, how wide, what of it stays known, and the lamp
// it carries in the dark.

/**
 * How far and how wide a figure sees, in metres and degrees. Game values for maps, not the book's
 * table of kilometres.
 * - angle: the field of view, forward
 * - clear: seen sharp and kept on the map, where there is light
 * - far: seen blurred beyond that, and not kept
 * - awareness: noticed all round, heard where it is dark, walls stop it
 * - passage: how wide the passage from sharp to blurred is
 * - night: seen in the dark by a figure with night sight
 */
export const SIGHT = Object.freeze({ angle: 180, clear: 30, far: 100, awareness: 10, passage: 4, night: 30 });

export const AWARENESS = "awareness";

/**
 * The lamp a figure carries where there is no daylight: a cone forward, in degrees and metres.
 */
export const LAMP = Object.freeze({ angle: 60, bright: 15, dim: 30 });

const GLOBAL_LIGHT = "environment.globalLight.enabled";
const GLOBAL_LIGHT_ENDS = "environment.globalLight.darkness.max";

// The level of darkness above which daylight goes out by itself in a newly made scene.
export const DUSK = 0.4;

// Plain sight, as a sense a figure can be hidden from.
export const SIGHT_SENSE = "sight";

/**
 * The senses a figure can have beyond plain sight, by which it recognises others.
 * - kind: "passive" senses work all the time, of the "active" ones a figure uses one at a time
 * - range: how far it reaches, in metres
 * - walls: "block" stops at walls, "halve" loses half its reach per wall, "ignore" passes them
 * - forward: it works through the eyes, so it follows the field of view and fails when blinded
 * - findsInvisible: it recognises who is invisible
 * - needs: a sense the figure must have to use it
 * - picture: it shows the map as a sketch of its outlines, in place of what plain sight shows
 */
export const SENSES = Object.freeze({
  infrared: Object.freeze({ kind: "passive", range: 100, walls: "block", forward: true, findsInvisible: false }),
  lidar: Object.freeze({ kind: "passive", range: 100, walls: "block", forward: true, findsInvisible: false, picture: true }),
  tRay: Object.freeze({ kind: "active", range: 20, walls: "halve", forward: true, findsInvisible: false, needs: "enhancedVision" }),
  xRay: Object.freeze({ kind: "active", range: 20, walls: "halve", forward: true, findsInvisible: true, needs: "enhancedVision" }),
  radar: Object.freeze({ kind: "active", range: 100, walls: "halve", forward: false, findsInvisible: true }),
  sonar: Object.freeze({ kind: "active", range: 20, walls: "block", forward: false, findsInvisible: true }),
  electricalSense: Object.freeze({ kind: "active", range: 5, walls: "halve", forward: false, findsInvisible: true }),
  egoSense: Object.freeze({ kind: "active", range: 10, walls: "ignore", forward: false, findsInvisible: true })
});

// What changes plain sight itself: night sight sees in the dark as far as it reaches, all-round sight
// sees behind the figure as well.
export const NIGHT_SIGHT = "enhancedVision";
export const ALL_ROUND = "vision360";

// How night sight shows the dark: almost colourless, fading out towards its end. Its vision mode
// keeps that look however dark the scene is set.
export const NIGHT_MODE = "nightSight";
export const NIGHT_LOOK = Object.freeze({ visionMode: NIGHT_MODE, saturation: -0.75, attenuation: 0.25 });

// Senses that bring others along: who has the first has the second as well.
const CARRIED = Object.freeze({ [NIGHT_SIGHT]: "infrared" });

// Where an effect gives an actor a sense, and where it hides the actor from one.
export const SENSE_KEY = "system.additionalSystems.senses.";
export const HIDDEN_KEY = "system.additionalSystems.hiddenFrom.";

/**
 * Whether an effect's value switches something on.
 * @param {*} value - The value as the effect wrote it
 * @returns {Boolean} True unless it is empty, false or zero
 */
const given = value => !(value === undefined || value === null || value === false || value === "" || value === "false" || Number(value) === 0);

/**
 * How far something reaches that an effect switched on: as far as the effect says where it names a
 * range, the usual range otherwise.
 * @param {*} value - The value as the effect wrote it
 * @param {Number} usual - The usual range in metres
 * @returns {Number} Metres
 */
function ownRange(value, usual) {
  const own = typeof value === "boolean" ? NaN : Number(value);
  return Number.isFinite(own) && own > 0 ? own : usual;
}

/**
 * What an actor's plain sight can do beyond the usual.
 * @param {Actor} actor - The actor
 * @returns {{allRound: Boolean, night: Number}} Whether it sees all round, and how far it sees in the dark, in metres
 */
export function actorSight(actor) {
  const granted = actor?.system?.additionalSystems?.senses ?? {};
  return { allRound: given(granted[ALL_ROUND]), night: given(granted[NIGHT_SIGHT]) ? ownRange(granted[NIGHT_SIGHT], SIGHT.night) : 0 };
}

/**
 * The senses an actor has, with how far each reaches: its own range where an effect names one, the
 * usual range otherwise. A sense that needs another is left out without it.
 * @param {Actor} actor - The actor
 * @returns {Object} Metres by sense
 */
export function actorSenses(actor) {
  const granted = actor?.system?.additionalSystems?.senses ?? {};
  const has = id => given(granted[id]);
  const senses = {};
  for (const [id, sense] of Object.entries(SENSES)) {
    const carrier = Object.keys(CARRIED).find(key => CARRIED[key] === id && has(key));
    if (!has(id) && !carrier) continue;
    if (sense.needs && !has(sense.needs)) continue;
    senses[id] = has(id) ? ownRange(granted[id], sense.range) : sense.range;
  }
  return senses;
}

/**
 * The senses a token recognises others with right now: its passive ones, and the active one it has
 * switched on.
 * @param {Object} senses - Metres by sense, as the actor has them
 * @param {String} [active] - The active sense switched on
 * @returns {Object} Metres by sense in use
 */
export function sensesInUse(senses, active) {
  return Object.fromEntries(Object.entries(senses).filter(([id]) => SENSES[id].kind === "passive" || id === active));
}

/**
 * How far a token recognises others with a sense right now.
 * @param {Object} token - The token placeable
 * @param {String} id - The sense
 * @returns {Number} Metres, 0 while it does not use that sense
 */
export function senseRange(token, id) {
  const active = token?.document?.flags?.eclipsephase?.activeSense;
  return sensesInUse(actorSenses(token?.actor), active)[id] ?? 0;
}

/**
 * Whether an actor is hidden from a sense.
 * @param {Actor} actor - The actor
 * @param {String} id - The sense, or plain sight
 * @returns {Boolean} True when an effect hides it
 */
export function hiddenFrom(actor, id) {
  return given(actor?.system?.additionalSystems?.hiddenFrom?.[id]);
}

/**
 * Whether a sense recognises somebody, wherever the two stand.
 * @param {String} id - The sense
 * @param {{blind: Boolean}} viewer - Who uses it
 * @param {{invisible: Boolean, hidden: Boolean}} target - Who it is used on, hidden meaning from this sense
 * @returns {Boolean} True when it does
 */
export function senseFinds(id, viewer, target) {
  const sense = SENSES[id];
  if (!sense || target.hidden) return false;
  if (sense.forward && viewer.blind) return false;
  return sense.findsInvisible || !target.invisible;
}

/**
 * A token's sight by the rules: half a circle forward, clear as far as clear sight goes where there
 * is light, nothing in the dark. Whatever range and angle the token was configured with give way.
 * All-round sight opens the half circle to a whole one; night sight sees in the dark as far as it
 * reaches, with its own look.
 * @param {Object} data - The sight Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @param {{allRound: Boolean, night: Number}} [sight] - What the actor's sight can do beyond the usual
 * @returns {Object} The sight to use
 */
export function ruleSight(data, toPixels, sight = {}) {
  const lightRadius = data.lightRadius > 0 ? Math.min(data.lightRadius, toPixels(SIGHT.clear)) : 0;
  const seeing = { ...data, angle: sight.allRound ? 360 : SIGHT.angle, radius: 0, lightRadius };
  return sight.night > 0 ? { ...seeing, ...NIGHT_LOOK, radius: toPixels(sight.night) } : seeing;
}

/**
 * Whether the scene's global light shines at a level of darkness.
 * @param {Object} source - The scene's global light source
 * @param {Number} darkness - The scene's level of darkness
 * @returns {Boolean} True when it does
 */
export function shinesAt(source, darkness) {
  if (!source?.active) return false;
  const { min, max } = source.data?.darkness ?? { min: 0, max: 1 };
  return darkness >= min && darkness <= max;
}

/**
 * Whether the scene in view lies in daylight.
 * @returns {Boolean} True while its global light shines
 */
export function daylight() {
  return shinesAt(canvas.environment?.globalLightSource, canvas.environment?.darknessLevel ?? 0);
}

/**
 * Whether a token lights its way with a lamp: one that sees, is not hidden and has no light of its
 * own, where there is no daylight.
 * @param {Object} token - What is known of the token
 * @param {Boolean} token.sight - Whether it has sight
 * @param {Boolean} token.hidden - Whether it is hidden
 * @param {Object} token.light - The light it is configured with
 * @param {Boolean} token.daylight - Whether the scene lies in daylight
 * @returns {Boolean} True when it carries a lit lamp
 */
export function carriesLamp({ sight, hidden, light, daylight }) {
  return !!sight && !hidden && !daylight && !(light?.dim || light?.bright);
}

/**
 * The light of a lamp, in place of the light Foundry worked out for a token without one.
 * @param {Object} data - The light Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @returns {Object} The light to use
 */
export function lampLight(data, toPixels) {
  return { ...data, angle: LAMP.angle, bright: toPixels(LAMP.bright), dim: toPixels(LAMP.dim) };
}

/**
 * Limits how far a token recognises others: in light as far as far sight goes, in the dark only as
 * far as night sight reaches, which is worked out when it is used, and all round as far as its
 * awareness goes.
 * @param {Object} modes - The token's prepared detection modes by id, changed in place
 * @returns {Object} The same modes
 */
export function ruleDetection(modes) {
  if (modes.lightPerception) modes.lightPerception.range = Math.min(modes.lightPerception.range ?? Infinity, SIGHT.far);
  if (modes.basicSight) modes.basicSight.range = 0;
  // Every sense is listed; how far it reaches is worked out when it is used.
  for (const id of Object.keys(SENSES)) modes[id] ??= { enabled: true, range: 0 };
  modes[AWARENESS] ??= { enabled: true, range: SIGHT.awareness };
  return modes;
}

/**
 * Whether a source sees a point clearly: within its clear sight, or on the rim of a raised surface
 * its clear sight reaches from below.
 * @param {Object} source - The sight source
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function seesClearly(source, point) {
  const clear = source.light;
  return !!(clear?.contains(point.x, point.y) || clear?.surfaceExposure?.testPoint(point));
}

/**
 * Whether a point is seen by nobody's clear sight, only from afar or out of the corner of an eye.
 * Without anyone looking, nothing is far.
 * @param {{x: Number, y: Number}} point - The point on the map
 * @param {Object[]} sources - The active sight sources
 * @returns {Boolean} True when no source sees it clearly
 */
export function seenOnlyFromAfar(point, sources) {
  return sources.length > 0 && !sources.some(source => seesClearly(source, point));
}

/**
 * Whether the user sees a token only from afar right now.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it lies outside everyone's clear sight
 */
export function tokenSeenFromAfar(token) {
  if (token.vision?.active) return false;
  return seenOnlyFromAfar(token.center, canvas.effects.visionSources.filter(source => source.active));
}

// A token that is only heard, drawn over the dark: blurred and almost colourless, as the far map is.
const HEARD_FRAGMENT = `
  precision highp float;
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform highp vec4 inputSize;

  vec4 tap(float x, float y) { return texture2D(uSampler, vTextureCoord + vec2(x, y) * inputSize.zw); }

  void main() {
    float s = 3.0;
    vec4 blur = (tap(-s, -s) + tap(0.0, -s) + tap(s, -s) + tap(-s, 0.0) + tap(0.0, 0.0) + tap(s, 0.0) + tap(-s, s) + tap(0.0, s) + tap(s, s)) / 9.0;
    float grey = dot(blur.rgb, vec3(0.299, 0.587, 0.114));
    gl_FragColor = vec4(mix(vec3(grey), blur.rgb, 0.2) * 0.75, blur.a);
  }`;

let heard = null;

/**
 * The filter a token is drawn with that is only heard.
 * @returns {Object} The filter
 */
export function heardFilter() {
  if (!heard) {
    heard = new PIXI.Filter(undefined, HEARD_FRAGMENT);
    heard.padding = 6;
  }
  return heard;
}

/**
 * Whether a token the user notices is only heard: nobody sees the ground it stands on.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it stands in the dark
 */
export function onlyHeard(token) {
  const { x, y } = token.center;
  return !canvas.effects.testInsideLight({ x, y, elevation: token.document.elevation ?? 0 });
}

/**
 * The detection mode for what a figure notices around itself without looking at it: others close
 * by, also behind it and also in the dark, where it hears them. Walls stop it, and so does being
 * invisible; being blinded does not.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The mode
 */
function awarenessMode(DetectionMode) {
  class AwarenessDetectionMode extends DetectionMode {
    static getDetectionFilter() {
      return heardFilter();
    }

    _canDetect(visionSource, target) {
      return !target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE) && !hiddenFrom(target?.actor, SIGHT_SENSE);
    }

    _testLOS(visionSource, mode, target, test) {
      return clearAllRound(DetectionMode, visionSource, test);
    }
  }
  return new AwarenessDetectionMode({ id: AWARENESS, label: "ep2e.targeting.awareness", tokenConfig: false, angle: false, walls: true });
}

/**
 * Whether no wall stands between a figure and a point, whichever way the figure looks. Foundry's own
 * test reuses the bounds of the cone the figure looks through and so finds no walls behind it.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @param {Object} visionSource - The figure's vision source
 * @param {Object} test - The point tested
 * @returns {Boolean} True when the way is clear
 */
function clearAllRound(DetectionMode, visionSource, test) {
  return !DetectionMode._testCollision(visionSource, test, { ...visionSource._getPolygonConfiguration(), angle: 360 });
}

let sensed = null;

/**
 * The filter a token is drawn with that only a sense recognises: its outline, over whatever the map
 * shows or hides there.
 * @returns {Object} The filter
 */
export function sensedFilter() {
  sensed ??= foundry.canvas.rendering.filters.OutlineOverlayFilter.create({ outlineColor: [1, 1, 1, 1], knockout: true, wave: false });
  return sensed;
}

// A token recognised by its warmth: its shape in the colours of a heat picture, the brighter the warmer.
const HEAT_FRAGMENT = `
  precision highp float;
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform highp vec4 inputSize;

  vec4 tap(float x, float y) { return texture2D(uSampler, vTextureCoord + vec2(x, y) * inputSize.zw); }

  void main() {
    float s = 2.0;
    vec4 blur = (tap(-s, -s) + tap(0.0, -s) + tap(s, -s) + tap(-s, 0.0) + tap(0.0, 0.0) + tap(s, 0.0) + tap(-s, s) + tap(0.0, s) + tap(s, s)) / 9.0;
    float warmth = 0.45 + 0.55 * dot(blur.rgb / max(blur.a, 0.001), vec3(0.299, 0.587, 0.114));
    vec3 cool = vec3(0.35, 0.0, 0.45);
    vec3 warm = vec3(1.0, 0.25, 0.0);
    vec3 hot = vec3(1.0, 0.95, 0.4);
    vec3 color = warmth < 0.5 ? mix(cool, warm, warmth * 2.0) : mix(warm, hot, warmth * 2.0 - 1.0);
    gl_FragColor = vec4(color * blur.a, blur.a);
  }`;

let heat = null;

/**
 * The filter a token is drawn with that is recognised by its warmth.
 * @returns {Object} The filter
 */
export function heatFilter() {
  if (!heat) {
    heat = new PIXI.Filter(undefined, HEAT_FRAGMENT);
    heat.padding = 4;
  }
  return heat;
}

// The senses that draw whom they recognise in a look of their own; the others draw an outline.
const LOOKS = Object.freeze({ infrared: heatFilter });

/**
 * The detection modes of the senses beyond plain sight: each recognises others as far as the figure's
 * own sense reaches right now, by what that sense finds.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The modes by sense
 */
function senseModes(DetectionMode) {
  class SenseDetectionMode extends DetectionMode {
    static getDetectionFilter() {
      return sensedFilter();
    }

    testVisibility(visionSource, mode, config) {
      const range = senseRange(visionSource.object, this.id);
      return range > 0 && super.testVisibility(visionSource, { ...mode, range }, config);
    }

    _canDetect(visionSource, target) {
      const blind = !!visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
      const invisible = !!target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE);
      return senseFinds(this.id, { blind }, { invisible, hidden: hiddenFrom(target?.actor, this.id) });
    }

    _testLOS(visionSource, mode, target, test) {
      if (this.walls && !this.angle) return clearAllRound(DetectionMode, visionSource, test);
      return super._testLOS(visionSource, mode, target, test);
    }
  }
  // Foundry asks a mode's class for the look, so a sense with a look of its own gets a class of its own.
  const withLook = id => (LOOKS[id] ? class extends SenseDetectionMode { static getDetectionFilter() { return LOOKS[id](); } } : SenseDetectionMode);
  const type = DetectionMode.DETECTION_TYPES?.OTHER;
  return Object.fromEntries(Object.entries(SENSES).map(([id, sense]) => {
    const Mode = withLook(id);
    return [id, new Mode({ id, label: `ep2e.senses.${id}`, tokenConfig: false, walls: sense.walls !== "ignore", angle: sense.forward, type })];
  }));
}

/**
 * A detection mode of plain sight that passes over who is hidden from sight.
 * @param {Object} mode - Foundry's mode
 * @returns {Object} The mode in its place
 */
function hidingFromSight(mode) {
  class HidingDetectionMode extends mode.constructor {
    _canDetect(visionSource, target, level) {
      return super._canDetect(visionSource, target, level) && !hiddenFrom(target?.actor, SIGHT_SENSE);
    }
  }
  return new HidingDetectionMode(mode.toObject());
}

/**
 * The detection mode of sight in the dark: a figure with night sight recognises others as far as
 * that reaches, nobody without it. Who is hidden from sight is passed over.
 * @param {Object} mode - Foundry's mode of sight in the dark
 * @returns {Object} The mode in its place
 */
function nightSightMode(mode) {
  const hiding = hidingFromSight(mode);
  class NightSightDetectionMode extends hiding.constructor {
    testVisibility(visionSource, listed, config) {
      const range = actorSight(visionSource.object?.actor).night;
      return range > 0 && super.testVisibility(visionSource, { ...listed, range }, config);
    }
  }
  return new NightSightDetectionMode(hiding.toObject());
}

/**
 * Whether an effect gives a sense or hides from one.
 * @param {Object} effect - The effect
 * @returns {Boolean} True when one of its changes does
 */
const touchesSenses = effect => Array.from(effect?.changes ?? effect?.system?.changes ?? []).some(change => change.key?.startsWith(SENSE_KEY) || change.key?.startsWith(HIDDEN_KEY));

/**
 * Sets up every token's sight anew, so that it follows what the tokens can see and who is hidden.
 * @returns {void}
 */
export function seeAnew() {
  if (!canvas?.ready) return;
  for (const token of canvas.tokens.placeables) token.initializeVisionSource();
  canvas.perception.update({ initializeVisionModes: true, refreshVision: true, refreshLighting: true });
}

/**
 * What a newly made scene gets so that sight works in it: daylight that goes out by itself once the
 * scene is set darker than dusk. Whatever its data already decides is left alone.
 * @param {Object} data - The data the scene is created from
 * @returns {Object|null} The changes to make, null when the data decides both
 */
export function sceneSightDefaults(data) {
  const decided = foundry.utils.expandObject(data ?? {});
  const defaults = {};
  if (!foundry.utils.hasProperty(decided, GLOBAL_LIGHT)) defaults[GLOBAL_LIGHT] = true;
  if (!foundry.utils.hasProperty(decided, GLOBAL_LIGHT_ENDS)) defaults[GLOBAL_LIGHT_ENDS] = DUSK;
  return Object.keys(defaults).length ? defaults : null;
}

/**
 * The vision mode of night sight: what it shows of the dark keeps its look at every level of
 * darkness, and whatever light falls on shows as light shows it.
 * @param {Function} VisionMode - Foundry's vision mode class
 * @returns {Object} The mode
 */
function nightVisionMode(VisionMode) {
  return new VisionMode({
    id: NIGHT_MODE, label: "ep2e.senses.nightSight", tokenConfig: false,
    lighting: { background: { visibility: VisionMode.LIGHTING_VISIBILITY.REQUIRED } },
    vision: { darkness: { adaptive: false }, defaults: { contrast: 0, brightness: 0, saturation: NIGHT_LOOK.saturation, attenuation: NIGHT_LOOK.attenuation } }
  });
}

const shapes = new WeakMap();

/**
 * What a sight source sees beyond clear sight: its line of sight as far as far sight goes, and its
 * surroundings as far as its awareness goes. Kept until the source changes.
 * @param {Object} source - The token's vision source
 * @returns {{far: Object, around: Object}} The two shapes
 */
function farShapes(source) {
  const cached = shapes.get(source);
  if (cached?.stamp === source.updateId) return cached;
  const token = source.object;
  const los = source.los;
  const reach = token.getLightRadius(SIGHT.far);
  const far = reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach));
  const config = { ...source._getPolygonConfiguration(), angle: 360, radius: token.getLightRadius(SIGHT.awareness) };
  const around = CONFIG.Canvas.polygonBackends.sight.create(source.origin, config);
  const entry = { stamp: source.updateId, far, around };
  shapes.set(source, entry);
  return entry;
}

const pictures = new WeakMap();

/**
 * The parts of the map a sight source shows by a sense: its line of sight as far as each sense
 * reaches that draws a picture, by day as in the dark.
 * @param {Object} source - The token's vision source
 * @returns {{id: String, shape: Object, reach: Number}[]} Per sense the shape and how far it reaches, in pixels
 */
export function sensePictures(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.los || source.isBlinded) return [];
  const inUse = sensesInUse(actorSenses(token.actor), token.document?.flags?.eclipsephase?.activeSense);
  const drawing = Object.entries(inUse).filter(([id]) => SENSES[id].picture);
  const stamp = `${source.updateId}|${drawing.map(([id, metres]) => `${id}:${metres}`).join(",")}`;
  const cached = pictures.get(source);
  if (cached?.stamp === stamp) return cached.shapes;
  const los = source.los;
  const shapes = drawing.map(([id, metres]) => {
    const reach = token.getLightRadius(metres);
    return { id, reach, shape: reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach)) };
  });
  pictures.set(source, { stamp, shapes });
  return shapes;
}

/**
 * Shows far sight and awareness the way Foundry shows a preview: seen where there is light, and left
 * out of what the map keeps. The rim of a raised surface seen from below is shown as far as they
 * reach, the way Foundry shows it within clear sight. What a sense draws a picture of is seen the
 * same way, with or without light.
 * @param {Object} visibility - The canvas visibility group, its fills open
 * @returns {void}
 */
function drawFarSight(visibility) {
  const mask = visibility.vision?.light?.mask;
  const preview = mask?.preview;
  if (!preview) return;
  const sensed = visibility.vision.sight?.preview;
  let rim = false;
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer || source.isBlinded || !(source.lightRadius > 0) || !source.los || !source.object?.getLightRadius) continue;
    if (sensed) for (const picture of sensePictures(source)) sensed.drawShape(picture.shape);
    const { far, around } = farShapes(source);
    for (const shape of [far, around]) {
      preview.drawShape(shape);
      if (!shape.surfaceExposure || !mask.surfaceExposure) continue;
      shape.surfaceExposure.drawShape(mask.surfaceExposure);
      rim = true;
    }
  }
  if (rim && visibility.surfaceExposure) visibility.surfaceExposure.visible = true;
}

let lit = null;

/**
 * Lights or puts out every token's lamp when daylight comes or goes.
 * @returns {void}
 */
function followDaylight() {
  const now = daylight();
  if (now === lit) return;
  lit = now;
  for (const token of canvas.tokens?.placeables ?? []) token.initializeLightSource();
}

/**
 * Sets up sight by the rules: awareness of others close by, the senses beyond plain sight, the look
 * of night sight, far sight and awareness on every refresh, lamps that follow daylight, daylight in
 * new scenes.
 * @returns {void}
 */
export function registerRuleSight() {
  const DetectionMode = foundry.canvas?.perception?.DetectionMode;
  if (DetectionMode) {
    const modes = CONFIG.Canvas.detectionModes;
    modes[AWARENESS] = awarenessMode(DetectionMode);
    Object.assign(modes, senseModes(DetectionMode));
    if (modes.basicSight) modes.basicSight = nightSightMode(modes.basicSight);
    if (modes.lightPerception) modes.lightPerception = hidingFromSight(modes.lightPerception);
  }
  const VisionMode = foundry.canvas?.perception?.VisionMode;
  if (VisionMode) CONFIG.Canvas.visionModes[NIGHT_MODE] = nightVisionMode(VisionMode);
  const refresh = foundry.utils.debounce(seeAnew, 50);
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (touchesSenses(effect)) refresh(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => { if (Array.from(item.effects ?? []).some(touchesSenses)) refresh(); });
  Hooks.on("updateToken", (token, changes) => { if (changes.flags?.eclipsephase && "activeSense" in changes.flags.eclipsephase) refresh(); });
  Hooks.on("visibilityRefresh", drawFarSight);
  Hooks.on("lightingRefresh", followDaylight);
  Hooks.on("canvasTearDown", () => { lit = null; });
  Hooks.on("preCreateScene", (scene, data) => {
    const defaults = sceneSightDefaults(data);
    if (defaults) scene.updateSource(defaults);
  });
}
