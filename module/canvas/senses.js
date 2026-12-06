// What a figure sees on the map: how far, how wide, and what of it stays known.

/**
 * How far and how wide a figure sees, in metres and degrees. Game values for maps, not the book's
 * table of kilometres.
 * - angle: the field of view, forward
 * - clear: seen sharp and kept on the map, where there is light
 * - far: seen blurred beyond that, and not kept
 * - awareness: noticed all round, walls stop it
 * - passage: how wide the passage from sharp to blurred is
 */
export const SIGHT = Object.freeze({ angle: 180, clear: 30, far: 100, awareness: 10, passage: 4 });

export const AWARENESS = "awareness";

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
 * Whether a point is seen by nobody's clear sight, only from afar or out of the corner of an eye.
 * Without anyone looking, nothing is far.
 * @param {{x: Number, y: Number}} point - The point on the map
 * @param {Object[]} sources - The active sight sources
 * @returns {Boolean} True when no source sees it clearly
 */
export function seenOnlyFromAfar(point, sources) {
  return sources.length > 0 && !sources.some(source => !!source.light?.contains(point.x, point.y));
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

/**
 * The detection mode for what a figure notices around itself without looking at it: others close
 * by, also behind it, where there is light. Walls stop it.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The mode
 */
function awarenessMode(DetectionMode) {
  class AwarenessDetectionMode extends DetectionMode {
    _testPoint(visionSource, mode, target, test) {
      return super._testPoint(visionSource, mode, target, test) && canvas.effects.testInsideLight(test.point);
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
 * out of what the map keeps.
 * @param {Object} visibility - The canvas visibility group, its fills open
 * @returns {void}
 */
function drawFarSight(visibility) {
  const preview = visibility.vision?.light?.mask?.preview;
  if (!preview) return;
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer || source.isBlinded || !(source.lightRadius > 0) || !source.los || !source.object?.getLightRadius) continue;
    const { far, around } = farShapes(source);
    preview.drawShape(far);
    preview.drawShape(around);
  }
}

/**
 * Sets up sight by the rules: awareness of others close by, far sight and awareness on every
 * refresh, daylight in new scenes.
 * @returns {void}
 */
export function registerRuleSight() {
  const DetectionMode = foundry.canvas?.perception?.DetectionMode;
  if (DetectionMode) CONFIG.Canvas.detectionModes[AWARENESS] = awarenessMode(DetectionMode);
  Hooks.on("visibilityRefresh", drawFarSight);
  Hooks.on("preCreateScene", (scene, data) => {
    const defaults = sceneSightDefaults(data);
    if (defaults) scene.updateSource(defaults);
  });
}
