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
const GLOBAL_LIGHT_ENDS = "environment.globalLight.darkness.max";

// The level of darkness above which daylight goes out by itself in a newly made scene.
export const DUSK = 0.4;

// Plain sight, as a sense a figure can be hidden from, and as the sight every token starts with.
export const SIGHT_SENSE = "sight";
export const NORMAL = "normal";

// The token flags that hold the sight a token looks with, and whether its lamp is switched off.
export const SIGHT_FLAG = "sight";
export const LAMP_FLAG = "lamp";

/**
 * What a figure can perceive others and the map with beyond plain sight.
 * - kind: of the "sight"s a token looks with one at a time, in place of plain sight; a "sense" works
 *   all the time beside whatever sight is chosen, and only recognises others
 * - range: how far it reaches, in metres
 * - walls: "block" stops at walls, "halve" loses half its reach per wall, "ignore" passes them
 * - forward: it works through the eyes, so it follows the field of view and fails when blinded
 * - findsInvisible: it recognises who is invisible
 * - needs: something the figure must have to use it
 * - look: how a sight draws the map as far as it reaches
 * - plain: the sight is plain sight that needs no light: clear and far as plain sight is, and what
 *   it sees clearly stays known on the map
 * - outline: whom it recognises is drawn as an outline over the map
 * - names: whom it recognises within the range of clear sight shows name and bars
 * - hides: the sense a figure must be hidden from to escape it, where that is not the sense itself
 */
export const SENSES = Object.freeze({
  lowLight: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "lowLight", plain: true, hides: SIGHT_SENSE }),
  infrared: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "infrared", names: true }),
  lidar: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "sketch", outline: true }),
  tRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", forward: true, findsInvisible: false, needs: "enhancedVision", look: "sketch", outline: true }),
  xRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", forward: true, findsInvisible: true, needs: "enhancedVision", look: "sketch", outline: true }),
  radar: Object.freeze({ kind: "sight", range: 100, walls: "halve", forward: false, findsInvisible: true, look: "sketch", outline: true }),
  sonar: Object.freeze({ kind: "sight", range: 20, walls: "block", forward: false, findsInvisible: true, look: "sketch", outline: true }),
  electricalSense: Object.freeze({ kind: "sense", range: 5, walls: "halve", forward: false, findsInvisible: true, outline: true }),
  egoSense: Object.freeze({ kind: "sense", range: 10, walls: "ignore", forward: false, findsInvisible: true, outline: true })
});

// All-round sight sees behind the figure as well, whatever sight it looks with.
export const ALL_ROUND = "vision360";

// What brings sights along: who has the first has the others as well.
const CARRIED = Object.freeze({ enhancedVision: Object.freeze(["lowLight", "infrared"]) });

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
 * Whether an actor sees all round.
 * @param {Actor} actor - The actor
 * @returns {Boolean} True with all-round sight
 */
export function seesAllRound(actor) {
  return given(actor?.system?.additionalSystems?.senses?.[ALL_ROUND]);
}

/**
 * The sights and senses an actor has, with how far each reaches: its own range where an effect names
 * one, the usual range otherwise. One that needs something else is left out without it.
 * @param {Actor} actor - The actor
 * @returns {Object} Metres by sight or sense
 */
export function actorSenses(actor) {
  const granted = actor?.system?.additionalSystems?.senses ?? {};
  const has = id => given(granted[id]);
  const senses = {};
  for (const [id, sense] of Object.entries(SENSES)) {
    const carried = Object.keys(CARRIED).some(key => CARRIED[key].includes(id) && has(key));
    if (!has(id) && !carried) continue;
    if (sense.needs && !has(sense.needs)) continue;
    senses[id] = has(id) ? ownRange(granted[id], sense.range) : sense.range;
  }
  return senses;
}

/**
 * The sights an actor can look with: plain sight, and every sight it has.
 * @param {Actor} actor - The actor
 * @returns {String[]} The sights, plain sight first
 */
export function actorSights(actor) {
  return [NORMAL, ...Object.keys(actorSenses(actor)).filter(id => SENSES[id].kind === "sight")];
}

/**
 * The sight a token looks with right now: the one chosen on it while its actor has that sight, plain
 * sight otherwise.
 * @param {Object} token - The token placeable
 * @returns {String} The sight
 */
export function tokenSight(token) {
  const chosen = token?.document?.flags?.eclipsephase?.[SIGHT_FLAG];
  return chosen && chosen !== NORMAL && actorSights(token?.actor).includes(chosen) ? chosen : NORMAL;
}

/**
 * Whether a token looks with plain sight, be it the usual one or one that needs no light.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True unless another sight has taken its place
 */
export function seesPlainly(token) {
  const sight = tokenSight(token);
  return sight === NORMAL || !!SENSES[sight].plain;
}

/**
 * What a token perceives with right now beyond plain sight: the sight it looks with, and the senses
 * that work beside it.
 * @param {Object} senses - Metres by sight or sense, as the actor has them
 * @param {String} [sight] - The sight the token looks with
 * @returns {Object} Metres by sight or sense in use
 */
export function sensesInUse(senses, sight) {
  return Object.fromEntries(Object.entries(senses).filter(([id]) => SENSES[id].kind === "sense" || id === sight));
}

/**
 * How far a token recognises others with a sight or sense right now.
 * @param {Object} token - The token placeable
 * @param {String} id - The sight or sense
 * @returns {Number} Metres, 0 while it does not use it
 */
export function senseRange(token, id) {
  return sensesInUse(actorSenses(token?.actor), tokenSight(token))[id] ?? 0;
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
 * Whether a sight or sense recognises somebody, wherever the two stand.
 * @param {String} id - The sight or sense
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
 * All-round sight opens the half circle to a whole one. While another sight has taken the place of
 * plain sight, plain sight shows no more than the token's own place.
 * @param {Object} data - The sight Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @param {{allRound: Boolean, plain: Boolean}} [sight] - Whether the actor sees all round, and whether the token looks with plain sight
 * @returns {Object} The sight to use
 */
export function ruleSight(data, toPixels, sight = {}) {
  const reach = sight.plain === false ? 1 : toPixels(SIGHT.clear);
  const lightRadius = data.lightRadius > 0 ? Math.min(data.lightRadius, reach) : 0;
  return { ...data, angle: sight.allRound ? 360 : SIGHT.angle, radius: 0, lightRadius };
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
 * own, where there is no daylight, unless the lamp is switched off.
 * @param {Object} token - What is known of the token
 * @param {Boolean} token.sight - Whether it has sight
 * @param {Boolean} token.hidden - Whether it is hidden
 * @param {Object} token.light - The light it is configured with
 * @param {Boolean} token.daylight - Whether the scene lies in daylight
 * @param {Boolean} [token.off] - Whether its lamp is switched off
 * @returns {Boolean} True when it carries a lit lamp
 */
export function carriesLamp({ sight, hidden, light, daylight, off }) {
  return !!sight && !hidden && !daylight && !off && !(light?.dim || light?.bright);
}

/**
 * Whether a token's lamp is switched off.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it is
 */
export function lampOff(token) {
  return token?.document?.flags?.eclipsephase?.[LAMP_FLAG] === false;
}

/**
 * What a token offers to choose from on its controls: the sights its actor can look with, and which
 * of them it looks with right now.
 * @param {Object} token - The token placeable
 * @returns {{id: String, label: String, active: Boolean}[]} The sights, plain sight first
 */
export function sightChoices(token) {
  const chosen = tokenSight(token);
  return actorSights(token?.actor).map(id => ({ id, label: `ep2e.senses.${id}`, active: id === chosen }));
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
 * all, by its sights and senses as far as each reaches when it is used, and all round as far as its
 * awareness goes.
 * @param {Object} modes - The token's prepared detection modes by id, changed in place
 * @returns {Object} The same modes
 */
export function ruleDetection(modes) {
  if (modes.lightPerception) modes.lightPerception.range = Math.min(modes.lightPerception.range ?? Infinity, SIGHT.far);
  if (modes.basicSight) modes.basicSight.range = 0;
  // Every sight and sense is listed; how far it reaches is worked out when it is used.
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
 * Whether a source makes out who stands at a point by the sight it looks with in place of plain
 * sight: the sight tells figures apart, and the point lies in its picture within the range of clear
 * sight.
 * @param {Object} source - The sight source
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function namesAt(source, point) {
  const token = source.object;
  if (!SENSES[tokenSight(token)]?.names) return false;
  if (Math.hypot(point.x - source.x, point.y - source.y) > token.getLightRadius(SIGHT.clear)) return false;
  return !!sightPictures(source)[0]?.shape.contains(point.x, point.y);
}

/**
 * Whether the user sees a token only from afar right now.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it lies outside everyone's clear sight, and no sight that tells figures apart makes it out
 */
export function tokenSeenFromAfar(token) {
  if (token.vision?.active) return false;
  const sources = canvas.effects.visionSources.filter(source => source.active);
  if (!token.detectionFilter && sources.some(source => namesAt(source, token.center))) return false;
  return seenOnlyFromAfar(token.center, sources);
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
 * Whether a token the user notices is only heard: nobody sees the ground it stands on. What a figure
 * notices around itself is seen where there is light, whatever sight it looks with, and a sight that
 * needs no light sees it anyway.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when the ground it stands on is not seen
 */
export function onlyHeard(token) {
  if (canvas.effects.visionSources.some(source => source.active && SENSES[tokenSight(source.object)]?.plain)) return false;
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

/**
 * The detection modes of the sights and senses beyond plain sight: each recognises others as far as
 * the figure's own reaches right now, by what it finds. Whom a sight recognises that draws the map
 * in colours is drawn as the map shows them; the others show as an outline.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The modes by sight or sense
 */
function senseModes(DetectionMode) {
  class SenseDetectionMode extends DetectionMode {
    testVisibility(visionSource, mode, config) {
      const range = senseRange(visionSource.object, this.id);
      return range > 0 && super.testVisibility(visionSource, { ...mode, range }, config);
    }

    _canDetect(visionSource, target) {
      const blind = !!visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
      const invisible = !!target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE);
      return senseFinds(this.id, { blind }, { invisible, hidden: hiddenFrom(target?.actor, SENSES[this.id].hides ?? this.id) });
    }

    _testLOS(visionSource, mode, target, test) {
      if (this.walls && !this.angle) return clearAllRound(DetectionMode, visionSource, test);
      return super._testLOS(visionSource, mode, target, test);
    }
  }
  // Foundry asks a mode's class for the look, so the outline has a class of its own.
  class OutlineDetectionMode extends SenseDetectionMode {
    static getDetectionFilter() {
      return sensedFilter();
    }
  }
  const type = DetectionMode.DETECTION_TYPES?.OTHER;
  return Object.fromEntries(Object.entries(SENSES).map(([id, sense]) => {
    const Mode = sense.outline ? OutlineDetectionMode : SenseDetectionMode;
    return [id, new Mode({ id, label: `ep2e.senses.${id}`, tokenConfig: false, walls: sense.walls !== "ignore", angle: sense.forward, type })];
  }));
}

/**
 * The detection mode of plain sight: it recognises nobody while another sight has taken its place,
 * and passes over who is hidden from sight.
 * @param {Object} mode - Foundry's mode of sight in light
 * @returns {Object} The mode in its place
 */
function plainSightMode(mode) {
  class PlainSightDetectionMode extends mode.constructor {
    testVisibility(visionSource, listed, config) {
      return seesPlainly(visionSource.object) && super.testVisibility(visionSource, listed, config);
    }

    _canDetect(visionSource, target, level) {
      return super._canDetect(visionSource, target, level) && !hiddenFrom(target?.actor, SIGHT_SENSE);
    }
  }
  return new PlainSightDetectionMode(mode.toObject());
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
 * What a sight source shows of the map by the sight it looks with in place of plain sight: its line
 * of sight as far as the sight reaches, all round where the sight does not work through the eyes. A
 * sight that is plain sight without light shows what the source notices around itself as well; one
 * that looks forward in place of plain sight shows the token's own space, so the token is whole in
 * its look. Plain sight has no picture. Kept until the source or the sight changes.
 * @param {Object} source - The token's vision source
 * @returns {{id: String, look: String, plain: Boolean, shape: Object, reach: Number, hard: Boolean}[]} The parts of the picture, each with how far it reaches in pixels and whether it ends without fading out
 */
export function sightPictures(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.los || source.isBlinded) return [];
  const id = tokenSight(token);
  if (id === NORMAL) return [];
  const metres = senseRange(token, id);
  const stamp = `${source.updateId}|${id}:${metres}`;
  const cached = pictures.get(source);
  if (cached?.stamp === stamp) return cached.parts;
  const sense = SENSES[id];
  const part = (shape, reach, hard = false) => ({ id, look: sense.look, plain: !!sense.plain, shape, reach, hard });
  const allRound = radius => CONFIG.Canvas.polygonBackends.sight.create(source.origin, { ...source._getPolygonConfiguration(), angle: 360, radius });
  const reach = token.getLightRadius(metres);
  const los = source.los;
  const forward = () => (reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach)));
  const parts = [part(sense.forward ? forward() : allRound(reach), reach)];
  if (sense.plain) {
    const around = token.getLightRadius(SIGHT.awareness);
    parts.push(part(allRound(around), around));
  } else if (sense.forward) {
    const own = token.externalRadius;
    parts.push(part(new PIXI.Circle(source.x, source.y, own).toPolygon(), own, true));
  }
  pictures.set(source, { stamp, parts });
  return parts;
}

/**
 * Shows what lies beyond clear sight. Plain sight shows far sight and awareness the way Foundry shows
 * a preview: seen where there is light, and left out of what the map keeps. Another sight shows its
 * picture with or without light, and none of it is kept; where it is plain sight without light, its
 * clear sight is seen without light as well and stays known. Awareness stays as it is under every
 * sight. The rim of a raised surface seen from below is shown as far as all of this reaches.
 * @param {Object} visibility - The canvas visibility group, its fills open
 * @returns {void}
 */
function drawFarSight(visibility) {
  const mask = visibility.vision?.light?.mask;
  const sight = visibility.vision?.sight;
  if (!mask?.preview || !sight?.preview) return;
  let rim = false;
  const draw = (shape, onto, exposed) => {
    onto.drawShape(shape);
    if (!shape.surfaceExposure || !exposed) return;
    shape.surfaceExposure.drawShape(exposed);
    rim = true;
  };
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer || source.isBlinded || !(source.lightRadius > 0) || !source.los || !source.object?.getLightRadius) continue;
    const looking = tokenSight(source.object);
    if (looking === NORMAL) {
      const { far, around } = farShapes(source);
      for (const shape of [far, around]) draw(shape, mask.preview, mask.surfaceExposure);
      continue;
    }
    if (!SENSES[looking].plain) draw(farShapes(source).around, mask.preview, mask.surfaceExposure);
    else if (!source.isPreview) draw(source.light, sight, sight.surfaceExposure);
    for (const picture of sightPictures(source)) draw(picture.shape, sight.preview, sight.surfaceExposure);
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
 * Sets up sight by the rules: awareness of others close by, the sights and senses beyond plain sight,
 * what each sight shows of the map on every refresh, lamps that follow daylight and their switch,
 * daylight in new scenes.
 * @returns {void}
 */
export function registerRuleSight() {
  const DetectionMode = foundry.canvas?.perception?.DetectionMode;
  if (DetectionMode) {
    const modes = CONFIG.Canvas.detectionModes;
    modes[AWARENESS] = awarenessMode(DetectionMode);
    Object.assign(modes, senseModes(DetectionMode));
    if (modes.lightPerception) modes.lightPerception = plainSightMode(modes.lightPerception);
  }
  const refresh = foundry.utils.debounce(seeAnew, 50);
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (touchesSenses(effect)) refresh(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => { if (Array.from(item.effects ?? []).some(touchesSenses)) refresh(); });
  Hooks.on("updateToken", (token, changes) => {
    const flags = changes.flags?.eclipsephase ?? {};
    if (SIGHT_FLAG in flags) refresh();
    if (LAMP_FLAG in flags) token.object?.initializeLightSource();
  });
  Hooks.on("visibilityRefresh", drawFarSight);
  Hooks.on("lightingRefresh", followDaylight);
  Hooks.on("canvasTearDown", () => { lit = null; });
  Hooks.on("preCreateScene", (scene, data) => {
    const defaults = sceneSightDefaults(data);
    if (defaults) scene.updateSource(defaults);
  });
}
