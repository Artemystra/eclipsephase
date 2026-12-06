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
 */
export const SIGHT = Object.freeze({ angle: 180, clear: 30, far: 100, awareness: 10, passage: 4 });

export const AWARENESS = "awareness";

/**
 * The lamp a figure carries where there is no daylight: a cone forward, in degrees and metres.
 */
export const LAMP = Object.freeze({ angle: 60, bright: 15, dim: 30 });

const GLOBAL_LIGHT = "environment.globalLight.enabled";

/**
 * A token's sight by the rules: half a circle forward, clear as far as clear sight goes where there
 * is light, nothing in the dark. Whatever range and angle the token was configured with give way.
 * @param {Object} data - The sight Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @returns {Object} The sight to use
 */
export function ruleSight(data, toPixels) {
  const lightRadius = data.lightRadius > 0 ? Math.min(data.lightRadius, toPixels(SIGHT.clear)) : 0;
  return { ...data, angle: SIGHT.angle, radius: 0, lightRadius };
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
 * Limits how far a token recognises others: in light as far as far sight goes, in the dark not at
 * all, and all round as far as its awareness goes.
 * @param {Object} modes - The token's prepared detection modes by id, changed in place
 * @returns {Object} The same modes
 */
export function ruleDetection(modes) {
  if (modes.lightPerception) modes.lightPerception.range = Math.min(modes.lightPerception.range ?? Infinity, SIGHT.far);
  if (modes.basicSight) modes.basicSight.range = 0;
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
      return !target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE);
    }

    // Foundry's own test reuses the bounds of the cone the figure looks through and so finds no walls behind it.
    _testLOS(visionSource, mode, target, test) {
      return !DetectionMode._testCollision(visionSource, test, { ...visionSource._getPolygonConfiguration(), angle: 360 });
    }
  }
  return new AwarenessDetectionMode({ id: AWARENESS, label: "ep2e.targeting.awareness", tokenConfig: false, angle: false, walls: true });
}

/**
 * What a newly made scene gets so that sight works in it: daylight, unless its data says otherwise.
 * @param {Object} data - The data the scene is created from
 * @returns {Object|null} The change to make, null when the data already decides it
 */
export function sceneSightDefaults(data) {
  if (foundry.utils.hasProperty(foundry.utils.expandObject(data ?? {}), GLOBAL_LIGHT)) return null;
  return { [GLOBAL_LIGHT]: true };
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

/**
 * Shows far sight and awareness the way Foundry shows a preview: seen where there is light, and left
 * out of what the map keeps. The rim of a raised surface seen from below is shown as far as they
 * reach, the way Foundry shows it within clear sight.
 * @param {Object} visibility - The canvas visibility group, its fills open
 * @returns {void}
 */
function drawFarSight(visibility) {
  const mask = visibility.vision?.light?.mask;
  const preview = mask?.preview;
  if (!preview) return;
  let rim = false;
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer || source.isBlinded || !(source.lightRadius > 0) || !source.los || !source.object?.getLightRadius) continue;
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
 * Sets up sight by the rules: awareness of others close by, far sight and awareness on every
 * refresh, lamps that follow daylight, daylight in new scenes.
 * @returns {void}
 */
export function registerRuleSight() {
  const DetectionMode = foundry.canvas?.perception?.DetectionMode;
  if (DetectionMode) CONFIG.Canvas.detectionModes[AWARENESS] = awarenessMode(DetectionMode);
  Hooks.on("visibilityRefresh", drawFarSight);
  Hooks.on("lightingRefresh", followDaylight);
  Hooks.on("canvasTearDown", () => { lit = null; });
  Hooks.on("preCreateScene", (scene, data) => {
    const defaults = sceneSightDefaults(data);
    if (defaults) scene.updateSource(defaults);
  });
}
