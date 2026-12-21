import { CYBERBRAIN_MARKER, targetKinds } from "../common/morp-functions.js";

// Sight and hearing on the map: reach, field of view, what the map keeps, and the carried lamp.

/**
 * Plain sight and hearing, in metres and degrees.
 * - angle: field of view, forward
 * - clear: sharp sight, kept on the map; needs light
 * - far: blurred sight beyond that, not kept
 * - awareness: hearing all round; walls stop it
 * - passage: width of the passage from sharp to blurred
 * - edge: degrees over which the field of view fades at either side
 * - band: least width of that fade, close to the figure
 * - rim: metres over which hearing fades before its end
 * - glow: part of a light's reach that shows warm to infrared
 * - beam: how far past its token a carried light shows warm
 */
export const SIGHT = Object.freeze({ angle: 180, clear: 30, far: 100, awareness: 10, passage: 4, edge: 8, band: 1, rim: 2, glow: 1 / 6, beam: 1 });

export const AWARENESS = "awareness";

// The detection mode for tokens that give themselves away to a state of the viewer.
export const EMISSIONS = "emissions";

// The lamp a figure carries without daylight: a cone forward, in degrees and metres.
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
 * Radar's sweep: a wiper turns clockwise round the figure. What it just passed is brightest and
 * fades until it comes round again.
 * - turn: seconds per turn
 * - from: start direction in radians
 * - lead: part of a turn over which a place lights up ahead of the wiper
 * - beam: the wiper's own light: fade speed and strength
 * - ground: the map behind the wiper: fade speed, least and most
 * - clear: map details behind the wiper: fade speed and outline strength
 * - walls, blips, faint: as ground, for walls, found tokens and faintly found tokens
 * - flash: a blip right behind the wiper: colour, spot and shine as in BLIP, steps to settle
 * - calm: part of the ground's light left in the calm state, so that the blips stand out
 */
export const SWEEP = Object.freeze({
  turn: 4, from: -Math.PI / 2, lead: 0.012, calm: 0.5,
  beam: Object.freeze({ fades: 18, most: 0.5 }),
  ground: Object.freeze({ fades: 6, least: 0.05, most: 1 }),
  clear: Object.freeze({ fades: 8, lines: 0.9 }),
  walls: Object.freeze({ fades: 3.5, least: 0.1, most: 1 }),
  blips: Object.freeze({ fades: 3.5, least: 0.3, most: 1 }),
  faint: Object.freeze({ fades: 3.5, least: 0.05, most: 0.6 }),
  flash: Object.freeze({ colour: Object.freeze([1, 0.1, 0.2]), spot: 0.75, shine: 0.9, steps: 8 })
});

/**
 * Sonar's pulse: a ring runs outward from the figure. What it just passed is brightest and
 * sharpest, then fades and blurs until the next pulse.
 * - every: seconds between pulses
 * - travel: part of that time a pulse takes to the end of the reach
 * - lead: part of that time over which a place lights up ahead of the pulse
 * - colour: colour of the map and of the pulse's light, RGB
 * - lines: colour of walls and outlines
 * - ring: the pulse's own light: fade speed and strength
 * - ground: the map behind the pulse: fade speed, least and most
 * - blur: outline sampling distance in view pixels, sharp and vague, and the part of the time it takes
 * - walls: how walls fade
 * - marks: how the outlines of found tokens fade
 */
export const PULSE = Object.freeze({
  every: 3, travel: 0.2, lead: 0.012, colour: Object.freeze([0.5, 0.9, 1]), lines: Object.freeze([0.85, 0.97, 1]),
  ring: Object.freeze({ fades: 30, most: 0.3 }),
  ground: Object.freeze({ fades: 3, least: 0.1, most: 1 }),
  blur: Object.freeze({ sharp: 1.5, vague: 7, over: 0.8 }),
  walls: Object.freeze({ fades: 1.6, least: 0.2, most: 1 }),
  marks: Object.freeze({ fades: 2, least: 0.18, most: 1 })
});

/**
 * A blip: a bright spot with a glow in place of a token, measured in token radii.
 * - spot: radius of the spot
 * - glow: reach of the glow
 * - shine: strength of the glow at the spot
 * - faint: strength of a faintly found body's blip
 * - full: size factor for a body found in full
 * - size: width of the blip picture in pixels
 */
export const BLIP = Object.freeze({ spot: 0.45, glow: 1.1, shine: 0.45, faint: 0.5, full: 1.5, size: 128 });

/**
 * How a blip flickers like static.
 * - every: seconds per jump
 * - least: least strength left
 * - grain: light the darkest speck loses
 * - speck: width of a speck in picture pixels
 * - frames: number of grain pictures
 */
export const FLICKER = Object.freeze({ every: 0.11, least: 0.6, grain: 0.35, speck: 2, frames: 4 });

/**
 * The aura of a token seen as it is that a sense finds as well, measured on the aura's picture
 * from its middle (0) to its rim (1).
 * - from: where the token's rim lies
 * - edge: how far inside the token's rim the aura comes in, as a part of `from`
 * - crown: how far out a crown reaches
 */
export const AURA = Object.freeze({ from: 0.5, edge: 0.25, crown: 0.9 });

/**
 * A blip made of rings that run outward from its middle and fade by its rim.
 * - rings: waves shown at a time
 * - every: seconds between waves
 * - sharp: how narrow a wave is; 1 is a plain swell
 * - frames: pictures per wave
 * - colours: inner and outer colour, RGB, by name: "heard" for hearing, "kin" for the aura of
 *   a highlighted token. `from` starts the waves that far out and leaves
 *   the middle empty; `rings` sets their own count.
 */
export const WAVES = Object.freeze({
  rings: 3.5, every: 1.6, sharp: 2, frames: 32,
  colours: Object.freeze({
    heard: Object.freeze({ inner: Object.freeze([1, 1, 1]), outer: Object.freeze([0.5, 0.5, 0.5]) }),
    kin: Object.freeze({ inner: Object.freeze([1, 1, 1]), outer: Object.freeze([1, 1, 1]), from: 0.6, rings: 2 })
  })
});

/**
 * A blip of mist that drifts and swirls around its middle.
 * - every: seconds until the mist is back where it started
 * - frames: pictures in that time
 * - scale: size of the swirls; a larger number makes smaller ones
 * - period: noise cells after which the swirls repeat
 * - colours: RGB from the rim inward: dark, violet, pink, core
 */
export const MIST = Object.freeze({
  every: 6, frames: 72, scale: 1.5, period: 4,
  colours: Object.freeze({ dark: Object.freeze([0.17, 0.02, 0.32]), violet: Object.freeze([0.46, 0.1, 0.78]), pink: Object.freeze([1, 0.28, 0.8]), core: Object.freeze([1, 0.62, 0.93]) })
});

// Enhanced vision is a state of its own: it gives no sight, and some sights need it. Its eyes
// see clearly as far as its effect says, this far unless it names a range.
export const ENHANCED_VISION = "enhancedVision";
export const ENHANCED_RANGE = 100;
const ENHANCED = Object.freeze([ENHANCED_VISION]);

/**
 * The system's sights and senses. A body is shown by the first that finds it. An effect can
 * configure one differently or describe one under its own name, see configured().
 * - kind: "sight" (one at a time, in place of plain sight) or "sense" (always on, only finds others)
 * - range: reach in metres
 * - extra: sights only: metres past the range, drawn blurred and not kept
 * - walls: "block", "halve" (half the reach left per wall) or "ignore"
 * - free: walls crossed before the first one halves
 * - echoes: works by sound: follows the room round corners; glass stops it
 * - targets: the bodies a sense finds, "living" or "electric"; cyberbrain carriers are dimmed
 * - forward: follows the field of view and fails when blinded
 * - findsInvisible: finds invisible tokens
 * - needs: sights, senses or states the figure must have as well
 * - look: how the map is drawn: lowLight, infrared, points, material, radiograph, sweep or pulse
 * - shadows: bodies stop it
 * - bodies: kinds of body that stop it; all where none is named
 * - highlightedBy: users of these sights, senses or states see an aura around its user
 * - plain: plain sight that needs no light
 * - outline: found tokens get an outline
 * - blips: found tokens show as a blip in place of the token
 * - faintly: bodies found with a weak blip only: "living"
 * - flickers: blips flicker like static
 * - waves: blips are waves, in the WAVES colours named
 * - mist: blips are a drifting mist, see MIST
 * - fades: marks weaken towards the end of the reach
 * - colour: colour of outline or blip, white by default
 * - names: found tokens within clear sight show name and bars
 * - states: what shows of a found token's conditions: "posture" or "none"; all of them otherwise
 * - hides: the sense to be hidden from to escape it, where not itself
 * - opposed: a sleight's sense that finds a body only once the body lost an opposed test against
 *   the async's roll; hiding from it costs that roll -30 instead of hiding the body. It shows
 *   only those bodies, without name or bars: with a superior success animals and bodies with a
 *   cyberbrain show smaller and the kind of body shows on hover, with two the morph's name
 */
export const SENSES = Object.freeze({
  lowLight: Object.freeze({ kind: "sight", range: 30, extra: 70, walls: "block", forward: true, findsInvisible: false, look: "lowLight", plain: true, hides: SIGHT_SENSE }),
  infrared: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "infrared", names: true }),
  lidar: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "points", shadows: true, highlightedBy: Object.freeze(["lidar", ENHANCED_VISION]), states: "posture" }),
  tRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", forward: true, findsInvisible: false, needs: ENHANCED, look: "material", shadows: true, highlightedBy: Object.freeze(["tRay", ENHANCED_VISION]), outline: true, colour: Object.freeze([0.75, 1, 0.97]), states: "posture" }),
  xRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", free: 1, forward: true, findsInvisible: true, needs: ENHANCED, look: "radiograph", highlightedBy: Object.freeze(["xRay"]), outline: true }),
  radar: Object.freeze({ kind: "sight", range: 100, walls: "halve", forward: false, findsInvisible: true, look: "sweep", highlightedBy: Object.freeze(["radar"]), blips: true, faintly: "living", colour: Object.freeze([0.85, 0.02, 0.18]), states: "none" }),
  sonar: Object.freeze({ kind: "sight", range: 20, walls: "block", echoes: true, forward: false, findsInvisible: true, look: "pulse", highlightedBy: Object.freeze(["sonar"]), outline: true, colour: PULSE.lines, states: "none" }),
  egoSense: Object.freeze({ kind: "sense", range: 10, walls: "ignore", forward: false, findsInvisible: true, blips: true, mist: true, fades: true, colour: MIST.colours.pink, targets: "living", opposed: true, states: "none" }),
  electricalSense: Object.freeze({ kind: "sense", range: 5, walls: "halve", forward: false, findsInvisible: true, blips: true, flickers: true, fades: true, colour: Object.freeze([1, 0.75, 0.2]), targets: "electric", states: "none" })
});

// All-round sight sees behind the figure as well, whatever sight it looks with.
export const ALL_ROUND = "vision360";

/**
 * Lidar's points: on rings round the figure, along evenly spaced rays, every other ring offset.
 * - rays: rays per ring; 314 put the points 2 m apart at 100 m
 * - dot: radius of a point in metres
 */
export const SCAN = Object.freeze({ rays: 314, dot: 0.15 });

/**
 * Whether a look is a sketch: it shows walls as lines, and the map keeps its ground only vaguely.
 * @param {String} look - The look
 * @returns {Boolean} True for pulse, points, material, radiograph and sweep
 */
const sketches = look => look === "pulse" || look === "points" || look === "material" || look === "radiograph" || look === "sweep";

// The kinds of body that live, and those that are machines.
const LIVING = Object.freeze(["biomorph", "animal"]);
const MACHINES = Object.freeze(["synthmorph", "bot", "vehicle"]);

// The kinds of body that can stand in the way of a sight.
export const BODY_KINDS = Object.freeze([...LIVING, ...MACHINES]);

// The wall flag that stops every sense that otherwise loses only half its reach at a wall.
export const SHIELDED_FLAG = "shielded";

// The flag on an effect that lists the bodies an opposed sense found, with superior successes.
export const SENSED_FLAG = "sensed";

// Walls closer together than this, in metres, count as one wall: its two faces, or a corner.
const WALL_DEPTH = 1;

// How far apart, in degrees, the lines lie along which a sense's reach through walls is worked out.
const FAN_STEP = 3;

// How many straight stretches stand for the far side of a body that stops a sight.
const BODY_STEPS = 8;

// Echoes round a corner: step past it in metres, least width of the way, most corners followed.
const ECHO_STEP = 0.5;
const ECHO_WAY = 0.25;
const ECHO_LIMIT = 12;

// How strongly the map keeps ground a sketching sight touched: weaker than ground seen.
const SENSED_FILL = 0x7F0000;

// Where an effect gives an actor a sense, and where it hides the actor from one.
export const SENSE_KEY = "system.additionalSystems.senses.";
export const HIDDEN_KEY = "system.additionalSystems.hiddenFrom.";

// Eases from 0 to 1, as the map's shaders do.
const smooth = part => {
  const within = Math.min(Math.max(part, 0), 1);
  return within * within * (3 - within * 2);
};

/**
 * Whether an effect's value switches something on.
 * @param {*} value - The value as the effect wrote it
 * @returns {Boolean} True unless it is empty, false or zero
 */
const given = value => !(value === undefined || value === null || value === false || value === "" || value === "false" || Number(value) === 0);

/**
 * The range an effect's value names, or the usual one.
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
 * How far an actor's enhanced vision sees clearly.
 * @param {Actor} actor - The actor
 * @returns {Number} Metres, 0 without enhanced vision
 */
export function enhancedRange(actor) {
  const value = actor?.system?.additionalSystems?.senses?.[ENHANCED_VISION];
  return given(value) ? ownRange(value, ENHANCED_RANGE) : 0;
}

/**
 * How far an actor sees clearly by plain sight.
 * @param {Actor} actor - The actor
 * @returns {Number} Metres
 */
const plainClear = actor => Math.max(SIGHT.clear, enhancedRange(actor));

/**
 * How far an actor's plain sight goes at all.
 * @param {Actor} actor - The actor
 * @returns {Number} Metres
 */
const plainFar = actor => Math.max(SIGHT.far, enhancedRange(actor));

/**
 * Whether an actor that is no character sees by what it has: a token of an NPC or goon with a
 * sight, a sense, a state or a tacnet has sight without being set up for it.
 * @param {Actor} actor - The actor
 * @returns {Boolean} True when it does
 */
export function seesByItself(actor) {
  if (!actor || actor.type === "character") return false;
  return Object.values(actor.system?.additionalSystems?.senses ?? {}).some(given);
}

// The fields a configuration may set beside effect, label, range, extra, needs, highlightedBy and bodies.
const CONFIGURED = Object.freeze(["forward", "walls", "free", "shadows", "echoes", "findsInvisible", "targets"]);

/**
 * How far a sight or sense reaches at most: its range, and the extra range of its picture.
 * @param {Object} sense - What the sight or sense is like
 * @returns {Number} Metres
 */
const reachOf = sense => sense.range + (sense.extra ?? 0);

// The detection mode that stands for every sight and sense a figure has under a name of its own.
export const OWN = "ownSenses";

const described = new WeakMap();

/**
 * The sight or sense a configuration describes. It draws, marks and is hidden from like the
 * system's one named in `effect`; fields left out are as that one has them.
 * @param {Object} data - effect, label, range, extra, needs, highlightedBy, bodies and the CONFIGURED fields
 * @returns {Object|null} The sight or sense, null for a value that describes none
 */
export function configured(data) {
  if (!data || typeof data !== "object") return null;
  if (!described.has(data)) {
    const usual = SENSES[data.effect];
    const said = Object.fromEntries(CONFIGURED.filter(field => data[field] !== undefined && data[field] !== null).map(field => [field, data[field]]));
    const needs = Array.isArray(data.needs) ? Object.freeze([...data.needs]) : usual?.needs;
    const highlightedBy = Array.isArray(data.highlightedBy) ? Object.freeze([...data.highlightedBy]) : usual?.highlightedBy;
    const bodies = Array.isArray(data.bodies) ? Object.freeze(data.bodies.filter(kind => BODY_KINDS.includes(kind))) : usual?.bodies;
    const own = Number(data.extra);
    const extra = usual?.kind !== "sight" ? 0 : data.extra === undefined || data.extra === null || data.extra === "" || !Number.isFinite(own) ? usual.extra ?? 0 : Math.max(own, 0);
    described.set(data, usual ? Object.freeze({ ...usual, ...said, needs, highlightedBy, bodies, range: ownRange(data.range, usual.range), extra, hides: usual.hides ?? data.effect, effect: data.effect, label: String(data.label ?? "") }) : null);
  }
  return described.get(data);
}

/**
 * A sight or sense of an actor: as configured on the actor, the system's otherwise.
 * @param {Actor} actor - The actor
 * @param {String} id - The sight or sense
 * @returns {Object|null} The sight or sense, null where there is none by that name
 */
export function senseOf(actor, id) {
  return configured(actor?.system?.additionalSystems?.senses?.[id]) ?? SENSES[id] ?? null;
}

/**
 * The sights and senses an actor has: the system's first, then its own. One whose needs are
 * missing is left out.
 * @param {Actor} actor - The actor
 * @returns {Object} Reach in metres by id, extra range included
 */
export function actorSenses(actor) {
  const granted = actor?.system?.additionalSystems?.senses ?? {};
  const has = id => given(granted[id]);
  const senses = {};
  const take = id => {
    if (!has(id)) return;
    const own = configured(granted[id]);
    const sense = own ?? SENSES[id];
    if (!sense || sense.needs?.some(need => !has(need))) return;
    senses[id] = own ? reachOf(own) : ownRange(granted[id], reachOf(sense));
  };
  for (const id in SENSES) take(id);
  for (const id in granted) if (!SENSES[id]) take(id);
  return senses;
}

/**
 * The sights an actor can look with: plain sight, and every sight it has.
 * @param {Actor} actor - The actor
 * @returns {String[]} The sights, plain sight first
 */
export function actorSights(actor) {
  return [NORMAL, ...Object.keys(actorSenses(actor)).filter(id => senseOf(actor, id).kind === "sight")];
}

/**
 * The sight a token looks with: the one chosen on it, plain sight otherwise.
 * @param {Object} token - The token placeable
 * @returns {String} The sight
 */
export function tokenSight(token) {
  const chosen = token?.document?.flags?.eclipsephase?.[SIGHT_FLAG];
  return chosen && chosen !== NORMAL && actorSights(token?.actor).includes(chosen) ? chosen : NORMAL;
}

/**
 * The sight the user sees a token's view in. A token that shares its sight, through a tacnet or
 * as a drone with its owner, sends plain sight, whichever sight it looks with itself.
 * @param {Object} token - The token placeable
 * @returns {String} The sight
 */
export function viewedSight(token) {
  return token?.sightIsShared ? NORMAL : tokenSight(token);
}

/**
 * What the sight is like that the user sees a token's view in, in place of plain sight.
 * @param {Object} token - The token placeable
 * @returns {Object|null} The sight, null for plain sight
 */
function lookingWith(token) {
  return senseOf(token?.actor, viewedSight(token));
}

/**
 * Whether a token looks with plain sight, low light included.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True unless another sight has taken its place
 */
export function seesPlainly(token) {
  const sight = lookingWith(token);
  return !sight || !!sight.plain;
}

/**
 * Whether a token hears what is around it. Sonar takes up the hearing.
 * @param {Object} token - The token
 * @returns {Boolean} True when it hears
 */
export function hearsAround(token) {
  return !lookingWith(token)?.echoes;
}

/**
 * The sight a token looks with and the senses that work beside it.
 * @param {Object} senses - Reach in metres by id, as the actor has them
 * @param {String} [sight] - The sight the token looks with
 * @param {Actor} [actor] - The actor, for sights and senses of its own
 * @returns {Object} Reach in metres by id in use
 */
export function sensesInUse(senses, sight, actor) {
  return Object.fromEntries(Object.entries(senses).filter(([id]) => senseOf(actor, id).kind === "sense" || id === sight));
}

/**
 * How far a token finds others for the user with a sight or sense right now. A token that
 * shares its sight through a tacnet sends none of its senses.
 * @param {Object} token - The token placeable
 * @param {String} id - The sight or sense
 * @returns {Number} Metres, 0 while it does not use it
 */
export function senseRange(token, id) {
  const sight = viewedSight(token);
  if (token?.sightIsShared && id !== sight) return 0;
  return sensesInUse(actorSenses(token?.actor), sight, token?.actor)[id] ?? 0;
}

/**
 * How far a token's sight shows the map sharp: its range, without the extra range. Enhanced
 * vision makes a plain sight sharp as far as it sees clearly.
 * @param {Object} token - The token placeable
 * @param {String} id - The sight
 * @returns {Number} Metres, 0 while it does not use it
 */
export function sharpRange(token, id) {
  const reach = senseRange(token, id);
  const sense = senseOf(token?.actor, id);
  if (!(sense?.extra > 0)) return reach;
  return Math.min(reach, Math.max(sense.range, sense.plain ? enhancedRange(token?.actor) : 0));
}

/**
 * How far a token sees clearly by plain sight, low light included.
 * @param {Object} token - The token placeable
 * @returns {Number} Metres
 */
export function clearSight(token) {
  const id = viewedSight(token);
  return id === NORMAL ? plainClear(token?.actor) : sharpRange(token, id);
}

/**
 * Whether a token uses a sight or sense that one of these highlights.
 * @param {Object} token - The token placeable
 * @param {String[]} by - Sights, senses and states
 * @returns {Boolean} True when it does
 */
export function givesAway(token, by) {
  const actor = token?.actor;
  return Object.keys(sensesInUse(actorSenses(actor), tokenSight(token), actor)).some(id => senseOf(actor, id)?.highlightedBy?.some(entry => by.includes(entry)));
}

/**
 * The states of an actor that can highlight others.
 * @param {Actor} actor - The actor
 * @returns {String[]} The states
 */
const statesOf = actor => [ENHANCED_VISION, ALL_ROUND].filter(id => given(actor?.system?.additionalSystems?.senses?.[id]));

/**
 * Whether a figure's eyes see a token that one of the figure's states highlights: in its line of
 * sight, as far as far sight goes, in the dark too. A token the GM hides is not highlighted.
 * @param {Object} visionSource - The figure's vision source
 * @param {{object: Object, tests: {point: {x: Number, y: Number}}[]}} config - The token and its test points
 * @returns {Boolean} True when it does
 */
function seesEmitting(visionSource, config) {
  const viewer = visionSource.object;
  if (!(config?.object instanceof foundry.canvas.placeables.Token) || config.object.document?.hidden || viewer?.sightIsShared || visionSource.isBlinded || !visionSource.los) return false;
  const states = statesOf(viewer?.actor);
  if (!states.length || !givesAway(config.object, states)) return false;
  const reach = viewer.getLightRadius(plainFar(viewer.actor));
  return config.tests.some(({ point }) => Math.hypot(point.x - visionSource.x, point.y - visionSource.y) <= reach && visionSource.los.contains(point.x, point.y));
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
 * @param {Object} sense - What the sight or sense is like
 * @param {{blind: Boolean}} viewer - Who uses it
 * @param {{invisible: Boolean, hidden: Boolean}} target - Who it is used on, hidden meaning from this sense
 * @returns {Boolean} True when it does
 */
export function senseFinds(sense, viewer, target) {
  if (!sense || target.hidden) return false;
  if (sense.forward && viewer.blind) return false;
  return sense.findsInvisible || !target.invisible;
}

/**
 * How a sense shows a body of the given kinds: fully, dimmed, or not at all.
 * @param {Object} sense - What the sight or sense is like
 * @param {String[]} kinds - The kinds the body counts as, the body itself first
 * @returns {String|null} "full", "dimmed", or null when the sense does not find such a body
 */
export function senseShows(sense, kinds) {
  const { targets, faintly } = sense ?? {};
  if (!targets) return faintly === "living" && LIVING.includes(kinds[0]) ? "dimmed" : "full";
  if (LIVING.includes(kinds[0])) {
    if (targets === "living") return "full";
    return kinds.includes("cyberbrain") ? "dimmed" : null;
  }
  return targets === "electric" && MACHINES.includes(kinds[0]) ? "full" : null;
}

/**
 * The bodies an actor's opposed senses found, as its active effects list them.
 * @param {Actor} actor - The actor
 * @returns {Map<String, Number>} Per body's actor uuid the most superior successes against it
 */
export function sensedBy(actor) {
  const found = new Map();
  for (const effect of actor?.effects ?? []) {
    if (effect.disabled) continue;
    for (const entry of effect.getFlag?.("eclipsephase", SENSED_FLAG) ?? []) {
      found.set(entry.uuid, Math.max(found.get(entry.uuid) ?? 0, Number(entry.superior) || 0));
    }
  }
  return found;
}

/**
 * How an opposed sense shows a body it found: with a superior success animals and living bodies
 * with a cyberbrain smaller and the kind of body as a label, with two the morph's name.
 * @param {Actor} actor - The body
 * @param {Number} superior - The superior successes against it
 * @returns {{small: Boolean, label: String}} label is empty when nothing shows on hover
 */
export function sensedMark(actor, superior) {
  if (!(superior >= 1)) return { small: false, label: "" };
  const kinds = targetKinds(actor);
  const machine = MACHINES.includes(kinds[0]);
  const kind = kinds[0] === "animal" || machine ? kinds[0] : kinds.includes("cyberbrain") ? "cyberbrain" : "biomorph";
  const named = kindName => game.i18n.localize(`ep2e.senses.sensedKind.${kindName}`);
  const morph = superior >= 2 ? actor?.items?.get?.(actor.system?.activeMorph)?.name : "";
  return { small: kind !== "biomorph" && !machine, label: morph || named(kind) };
}

/**
 * Whether a token's body is a machine: it gives off less warmth than a living body.
 * @param {Object} token - The token
 * @returns {Boolean} True for a machine
 */
export function runsCool(token) {
  return MACHINES.includes(targetKinds(token?.actor)[0]);
}

/**
 * Where a line crosses walls, in the order it meets them.
 * @param {{x: Number, y: Number}} from - Where the line starts
 * @param {{x: Number, y: Number}} to - Where it ends
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @returns {{at: Number, shielded: Boolean}[]} Per wall crossed how far along the line it stands
 */
export function wallsCrossed(from, to, walls) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const crossed = [];
  for (const wall of walls) {
    const ex = wall.bx - wall.ax;
    const ey = wall.by - wall.ay;
    const across = dx * ey - dy * ex;
    if (!across) continue;
    const along = ((wall.ax - from.x) * ey - (wall.ay - from.y) * ex) / across;
    if (along <= 0 || along > 1) continue;
    const onWall = ((wall.ax - from.x) * dy - (wall.ay - from.y) * dx) / across;
    if (onWall < 0 || onWall > 1) continue;
    crossed.push({ at: along * length, shielded: !!wall.shielded });
  }
  return crossed.sort((a, b) => a.at - b.at);
}

/**
 * How a sense gets along a line that crosses walls: every wall halves what is left of its reach,
 * a shielded wall stops it. Walls no further apart than `depth` count as one.
 * @param {Number} range - Reach without walls
 * @param {{at: Number, shielded: Boolean}[]} crossed - The walls on the line, in order
 * @param {{free: Number, depth: Number}} [options] - Walls crossed before one halves, and a wall's depth
 * @returns {{reach: Number, passed: Number[]}} How far it gets, and where the walls it passes stand
 */
export function wayThroughWalls(range, crossed, { free = 0, depth = 0 } = {}) {
  let reach = range;
  let spared = free;
  const passed = [];
  for (const wall of crossed) {
    if (wall.at >= reach) break;
    if (wall.shielded) return { reach: wall.at, passed };
    if (passed.length && wall.at - passed.at(-1) <= depth) continue;
    passed.push(wall.at);
    if (spared > 0) spared -= 1;
    else reach = wall.at + (reach - wall.at) / 2;
  }
  return { reach, passed };
}

/**
 * How far a sense gets along a line that crosses walls.
 * @param {Number} range - Reach without walls
 * @param {{at: Number, shielded: Boolean}[]} crossed - The walls on the line, in order
 * @param {{free: Number, depth: Number}} [options] - As for wayThroughWalls
 * @returns {Number} How far it gets
 */
export function reachThroughWalls(range, crossed, options) {
  return wayThroughWalls(range, crossed, options).reach;
}

/**
 * The ground a sense covers that loses reach at walls: lines at even steps, plus one on either
 * side of every wall's end.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{radius: Number, angle: Number, rotation: Number}} field - Reach without walls, width in degrees, the token's facing
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for wayThroughWalls
 * @returns {Number[]} The outline, x and y in turn
 */
export function reachOutline(origin, field, walls, options) {
  return reachEnds(origin, field, walls, options).points;
}

/**
 * The same ground, with how each line ends.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{radius: Number, angle: Number, rotation: Number}} field - As for reachOutline
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for wayThroughWalls
 * @returns {{points: Number[], stopped: Boolean[], passed: Number[][]}} The outline; per point whether a shielded wall stops the sense there, and where the walls passed stand
 */
export function reachEnds(origin, { radius, angle = 360, rotation = 0 }, walls, options) {
  const whole = angle >= 360;
  const circle = Math.PI * 2;
  const start = whole ? 0 : (rotation + 90 - angle / 2) * Math.PI / 180;
  const sweep = whole ? circle : angle * Math.PI / 180;
  const steps = Math.ceil((whole ? 360 : angle) / FAN_STEP);
  const turns = [];
  for (let step = whole ? 1 : 0; step <= steps; step++) turns.push(sweep * step / steps);
  const beside = 0.0005;
  for (const wall of walls) {
    for (const [x, y] of [[wall.ax, wall.ay], [wall.bx, wall.by]]) {
      if (Math.hypot(x - origin.x, y - origin.y) > radius) continue;
      const turn = (((Math.atan2(y - origin.y, x - origin.x) - start) % circle) + circle) % circle;
      for (const near of [turn - beside, turn + beside]) if (near > 0 && near < sweep) turns.push(near);
    }
  }
  turns.sort((a, b) => a - b);
  const points = whole ? [] : [origin.x, origin.y];
  const stopped = whole ? [] : [false];
  const passed = whole ? [] : [[]];
  for (const turn of turns) {
    const end = lineEnd(origin, start + turn, radius, walls, options);
    points.push(end.x, end.y);
    stopped.push(end.stopped);
    passed.push(end.passed);
  }
  return { points, stopped, passed };
}

/**
 * How a sense that loses reach at walls gets along one line.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {Number} turn - Direction of the line in radians
 * @param {Number} radius - Reach without walls
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for wayThroughWalls
 * @returns {{x: Number, y: Number, reach: Number, stopped: Boolean, passed: Number[]}} Where the line ends, how far out, whether a shielded wall stops it, and where the walls passed stand
 */
function lineEnd(origin, turn, radius, walls, options) {
  const x = Math.cos(turn);
  const y = Math.sin(turn);
  const crossed = wallsCrossed(origin, { x: origin.x + x * radius, y: origin.y + y * radius }, walls);
  const way = wayThroughWalls(radius, crossed, options);
  return { x: origin.x + x * way.reach, y: origin.y + y * way.reach, reach: way.reach, stopped: crossed.some(wall => wall.shielded && wall.at === way.reach), passed: way.passed };
}

/**
 * The far side of a body's round space seen from a point, as stretches that stop a sense like
 * shielded walls: the body itself is reached, what lies behind it is not.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{x: Number, y: Number, radius: Number}} body - The body's middle and radius
 * @returns {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} The stretches, none when the point lies in the body
 */
export function behindBody(origin, body) {
  const away = Math.hypot(body.x - origin.x, body.y - origin.y);
  if (!(away > body.radius)) return [];
  const turn = Math.atan2(body.y - origin.y, body.x - origin.x);
  const side = Math.PI / 2 + Math.asin(body.radius / away);
  const corner = step => {
    const at = turn - side + side * 2 * step / BODY_STEPS;
    return [body.x + Math.cos(at) * body.radius, body.y + Math.sin(at) * body.radius];
  };
  const walls = [];
  for (let step = 0; step < BODY_STEPS; step++) {
    const [[ax, ay], [bx, by]] = [corner(step), corner(step + 1)];
    walls.push({ ax, ay, bx, by, shielded: true });
  }
  return walls;
}

/**
 * How strongly a sight's picture shows a place on a line from its source: in full, fading out
 * before the end of its reach, and before the end of a line that nothing stops.
 * @param {Number} away - Distance of the place from the source
 * @param {{reach: Number, fade: Number, end: Number, stopped: Boolean}} line - Reach, length of the fade, where this line ends, and whether something stops it there
 * @returns {Number} From 0 to 1
 */
export function shownAlong(away, { reach, fade, end = reach, stopped = false }) {
  if (away > end) return 0;
  if (!(fade > 0)) return 1;
  const full = 1 - smooth((away - reach + fade) / fade);
  return stopped ? full : Math.min(full, smooth((end - away) / fade));
}

/**
 * How much of a place lies in a field of view: 1 inside, 0 outside, fading at either side as
 * the map draws it.
 * @param {{x: Number, y: Number}} to - The place, relative to the source
 * @param {{facing: Number, half: Number, own: Number}} field - Facing and half the width in radians, and the radius of the source's own space
 * @param {Number} edge - Angle of the fade in radians
 * @param {Number} band - Least width of the fade
 * @returns {Number} From 0 to 1
 */
export function inField(to, { facing, half, own }, edge, band) {
  const away = Math.hypot(to.x, to.y);
  if (half >= 3.14 || away <= own) return 1;
  const aside = Math.abs(Math.atan2(to.y, to.x) - facing) % (Math.PI * 2);
  const inside = half - (aside > Math.PI ? Math.PI * 2 - aside : aside);
  if (inside <= 0) return 0;
  if (inside >= Math.PI / 2) return 1;
  return smooth(away * Math.sin(inside) / Math.max(away * Math.sin(edge), band));
}

/**
 * Which way a sweep's wiper points at a time.
 * @param {Number} time - Milliseconds
 * @returns {Number} Direction in radians, clockwise
 */
export function sweepTurn(time) {
  return SWEEP.from + (time / 1000 / SWEEP.turn % 1) * Math.PI * 2;
}

/**
 * How far behind a sweep's wiper a direction lies.
 * @param {Number} turn - The direction in radians
 * @param {Number} wiper - The wiper's direction
 * @returns {Number} Part of a turn, from 0 to 1
 */
export function sweptAgo(turn, wiper) {
  const part = (wiper - turn) / (Math.PI * 2);
  return part - Math.floor(part);
}

/**
 * How long ago the last pulse left the figure.
 * @param {Number} time - Milliseconds
 * @returns {Number} Part of the time between two pulses, from 0 to 1
 */
export function pulsePhase(time) {
  return time / 1000 / PULSE.every % 1;
}

/**
 * How long ago a pulse passed a place.
 * @param {Number} share - Distance of the place as a part of the sight's reach
 * @param {Number} phase - How long ago the pulse left the figure
 * @returns {Number} Part of the time between two pulses, from 0 to 1
 */
export function pulsedAgo(share, phase) {
  const part = phase - Math.min(share, 1) * PULSE.travel;
  return part - Math.floor(part);
}

/**
 * How brightly something shows that a wiper or a pulse has passed: brightest right behind it,
 * then fading, and brightening again just before the next pass.
 * @param {Number} ago - How long ago it was passed, as a part of a turn or pulse
 * @param {{fades: Number, least: Number, most: Number}} kind - Fade speed, least and most
 * @param {Number} lead - Part over which it lights up before the next pass
 * @returns {Number} From least to most
 */
export function afterglow(ago, { fades, least, most }, lead) {
  return least + (most - least) * Math.max(Math.exp(-ago * fades), smooth((ago - 1 + lead) / lead));
}

/**
 * A pseudo-random number, the same for the same moment and seed.
 * @param {Number} moment - The moment, counted up
 * @param {Number} seed - Tells one thing from another
 * @returns {Number} From 0 to just below 1
 */
function chance(moment, seed) {
  const value = Math.sin(moment * 12.9898 + seed * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

// The sight display that draws every sight unmoving.
export const CALM = "calm";

let calm = null;

/**
 * Whether the sights are drawn calmly: unmoving and fully lit, with nothing blurred. The user's
 * sight display says so, and Foundry's Photosensitive Mode always does.
 * @returns {Boolean} True in the calm state
 */
export function sightIsCalm() {
  calm ??= game.settings.get("eclipsephase", "sightDisplay") === CALM || !!game.settings.get("core", "photosensitiveMode");
  return calm;
}

/**
 * Takes up a changed sight display and shows it at once.
 * @returns {void}
 */
export function sightDisplayChanged() {
  calm = null;
  seeAnew();
}

const STILL = Object.freeze({ strength: 1, frame: -1 });

/**
 * How a flickering blip shows at a time. Strength and grain jump from moment to moment,
 * differently from place to place; in the calm state it stays as it is, without grain.
 * @param {Number} time - Milliseconds
 * @param {{x: Number, y: Number}} place - Where the blip's token stands
 * @returns {{strength: Number, frame: Number}} Part of its strength left, and the grain picture; -1 for none
 */
export function flicker(time, place) {
  if (sightIsCalm()) return STILL;
  const moment = Math.floor(time / 1000 / FLICKER.every);
  const seed = place.x * 0.013 + place.y * 0.029;
  return { strength: FLICKER.least + (1 - FLICKER.least) * chance(moment, seed), frame: Math.floor(chance(moment + 0.5, seed) * FLICKER.frames) };
}

// The looks that are animated: how long ago their light passed a place, and how marks fade.
const TIMED = Object.freeze({
  sweep: Object.freeze({ ago: (source, at, time) => sweptAgo(Math.atan2(at.y - source.y, at.x - source.x), sweepTurn(time)), lead: SWEEP.lead, marks: SWEEP.blips, faint: SWEEP.faint, flash: SWEEP.flash }),
  pulse: Object.freeze({ ago: (source, at, time, reach) => pulsedAgo(Math.hypot(at.x - source.x, at.y - source.y) / reach, pulsePhase(time)), lead: PULSE.lead, marks: PULSE.marks })
});

const walled = new WeakMap();

/**
 * The walls around a source that stop sight or sound within a radius, open doors left out.
 * Cached until the source changes.
 * @param {Object} source - The token's vision source
 * @param {Number} radius - Reach in pixels
 * @param {String} [stops] - "sight" or "sound"
 * @param {Boolean} [sided] - False to take one-way walls from either side
 * @returns {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} The walls
 */
function wallsAround(source, radius, stops = "sight", sided = true) {
  const cached = walled.get(source);
  if (cached?.stamp === source.updateId && cached.stops === stops && cached.sided === sided && cached.radius >= radius) return cached.walls;
  const stands = edge => {
    if (edge.type !== "wall" || edge[stops] === CONST.EDGE_SENSE_TYPES.NONE) return false;
    if (!sided) return true;
    const side = edge.orientPoint(source.origin);
    return !!side && !(edge.direction && side === edge.direction);
  };
  const around = new PIXI.Rectangle(source.x - radius, source.y - radius, radius * 2, radius * 2);
  const edges = source.level.edges.getEdges(around, { includeOuterBounds: false, collisionTest: stands });
  const walls = Array.from(edges, edge => ({ ax: edge.a.x, ay: edge.a.y, bx: edge.b.x, by: edge.b.y, shielded: !!edge.object?.flags?.eclipsephase?.[SHIELDED_FLAG] }));
  walled.set(source, { stamp: source.updateId, stops, sided, radius, walls });
  return walls;
}

const lined = new WeakMap();

/**
 * The walls a sketching sight shows as lines: those around the source that stop sight or
 * movement. Cached until the source changes.
 * @param {Object} source - The token's vision source
 * @returns {{ax: Number, ay: Number, bx: Number, by: Number}[]} The walls, none for other sights
 */
export function wallLines(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.level) return [];
  const id = viewedSight(token);
  if (!sketches(lookingWith(token)?.look)) return [];
  const radius = token.getLightRadius(senseRange(token, id));
  const stamp = `${source.updateId}|${id}:${radius}`;
  const cached = lined.get(source);
  if (cached?.stamp === stamp) return cached.walls;
  const none = CONST.EDGE_SENSE_TYPES.NONE;
  const stands = edge => edge.type === "wall" && (edge.sight !== none || edge.move !== none);
  const around = new PIXI.Rectangle(source.x - radius, source.y - radius, radius * 2, radius * 2);
  const edges = source.level.edges.getEdges(around, { includeOuterBounds: false, collisionTest: stands });
  const walls = Array.from(edges, edge => ({ ax: edge.a.x, ay: edge.a.y, bx: edge.b.x, by: edge.b.y }));
  lined.set(source, { stamp, walls });
  return walls;
}

/**
 * Whether an outline holds a point.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {Number} x - The point
 * @param {Number} y - The point
 * @returns {Boolean} True when the point lies inside
 */
function outlineHolds(points, x, y) {
  let inside = false;
  for (let index = 0, before = points.length - 2; index < points.length; before = index, index += 2) {
    const [ax, ay, bx, by] = [points[index], points[index + 1], points[before], points[before + 1]];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/**
 * Where an echo turns round corners: the points a little past each wall end that hides ground
 * from a line of sight. Shielded corners and cracks narrower than `way` give none.
 * @param {{x: Number, y: Number}} origin - Where the line of sight was taken from
 * @param {Number[]} points - Its outline, x and y in turn
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls around
 * @param {{step: Number, way: Number, slack: Number}} measures - In pixels: distance past the corner, least width of the way, tolerance for points on a line
 * @returns {{x: Number, y: Number, corner: String, hidden: Number}[]} Where to look from next, its corner, and the length of the open line behind it; longest first
 */
export function echoPoints(origin, points, walls, { step, way = 0, slack = 1.5 }) {
  const found = [];
  const count = (points?.length ?? 0) / 2;
  for (let index = 0; index < count; index++) {
    const next = (index + 1) % count;
    const [ax, ay, bx, by] = [points[index * 2], points[index * 2 + 1], points[next * 2], points[next * 2 + 1]];
    const length = Math.hypot(bx - ax, by - ay);
    if (length <= slack * 2) continue;
    if (Math.abs((bx - ax) * (origin.y - ay) - (by - ay) * (origin.x - ax)) / length > slack) continue;
    if ((ax - origin.x) * (bx - origin.x) + (ay - origin.y) * (by - origin.y) <= 0) continue;
    const nearer = Math.hypot(ax - origin.x, ay - origin.y) < Math.hypot(bx - origin.x, by - origin.y);
    const [nx, ny, fx, fy] = nearer ? [ax, ay, bx, by] : [bx, by, ax, ay];
    if (Math.hypot(nx - origin.x, ny - origin.y) <= slack) continue;
    const [ux, uy] = [(fx - nx) / length, (fy - ny) / length];
    const place = (x, y) => ({ along: (x - nx) * ux + (y - ny) * uy, off: Math.abs((x - nx) * uy - (y - ny) * ux) });
    const lined = walls.map(wall => [place(wall.ax, wall.ay), place(wall.bx, wall.by)])
      .filter(ends => ends.every(end => end.off <= slack))
      .map(ends => ends.map(end => end.along).sort((a, b) => a - b))
      .filter(([from, to]) => to > 0 && from < length)
      .sort((a, b) => a[0] - b[0]);
    let [start, end] = [0, length];
    for (const [from, to] of lined) {
      if (from - start > slack * 2) { end = from; break; }
      start = Math.max(start, to);
    }
    const hidden = end - start;
    if (hidden <= slack * 2) continue;
    const [cx, cy] = [nx + ux * start, ny + uy * start];
    const ends = (x, y) => Math.hypot(x - cx, y - cy) <= slack;
    if (walls.some(wall => wall.shielded && (ends(wall.ax, wall.ay) || ends(wall.bx, wall.by)))) continue;
    const along = Math.min(step, hidden / 2);
    const [x, y] = [Math.round(cx + ux * along), Math.round(cy + uy * along)];
    const seen = [1, -1].map(side => ({ x: x - uy * way * side, y: y + ux * way * side })).find(beside => outlineHolds(points, beside.x, beside.y));
    if (way && (!seen || wallsCrossed(seen, { x, y }, walls).length)) continue;
    found.push({ x, y, corner: `${Math.round(cx)}:${Math.round(cy)}`, hidden });
  }
  return found.sort((a, b) => b.hidden - a.hidden);
}

/**
 * The ground a sight covers that works by sound: what lies open to the source, and what lies
 * open from behind every corner an echo turns round, within its reach.
 * @param {Object} source - The token's vision source
 * @param {Number} reach - Reach in pixels
 * @returns {Object[]} The shapes
 */
function roomShapes(source, reach) {
  const sweep = CONFIG.Canvas.polygonBackends.sound;
  const config = () => ({ ...source._getPolygonConfiguration(), type: "sound", useThreshold: false, angle: 360 });
  const walls = wallsAround(source, reach, "sound", false);
  const metre = canvas.dimensions.distancePixels;
  const measures = { step: ECHO_STEP * metre, way: ECHO_WAY * metre };
  const shapes = [sweep.create(source.origin, { ...config(), radius: reach })];
  const turned = new Set();
  let echoes = echoPoints(source.origin, shapes[0].points, walls, measures);
  while (echoes.length && shapes.length <= ECHO_LIMIT) {
    const further = [];
    for (const echo of echoes) {
      if (shapes.length > ECHO_LIMIT) break;
      if (turned.has(echo.corner)) continue;
      turned.add(echo.corner);
      const from = { ...source.origin, x: echo.x, y: echo.y };
      const shape = sweep.create(from, { ...config(), boundaryShapes: [new PIXI.Circle(source.x, source.y, reach)] });
      shapes.push(shape);
      further.push(...echoPoints(from, shape.points, walls, measures));
    }
    echoes = further.sort((a, b) => b.hidden - a.hidden);
  }
  return shapes;
}

/**
 * An outline pulled in towards its source, except where a wall stops the sight.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number} by - Pixels to pull in
 * @param {Boolean[]} [stopped] - Per point whether a wall stops the sight there
 * @returns {Number[]} The outline pulled in
 */
export function pulledIn(points, centre, by, stopped = []) {
  const pulled = [];
  for (let index = 0; index < points.length / 2; index++) {
    const dx = points[index * 2] - centre.x;
    const dy = points[index * 2 + 1] - centre.y;
    const length = Math.hypot(dx, dy);
    const left = stopped[index] || !length ? 1 : Math.max(length - by, 0) / length;
    pulled.push(centre.x + dx * left, centre.y + dy * left);
  }
  return pulled;
}

/**
 * An outline held within a distance from its source.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number} radius - The distance in pixels
 * @returns {Number[]} The outline held within it
 */
export function heldWithin(points, centre, radius) {
  const held = [];
  for (let index = 0; index < points.length / 2; index++) {
    const dx = points[index * 2] - centre.x;
    const dy = points[index * 2 + 1] - centre.y;
    const length = Math.hypot(dx, dy);
    const left = length > radius ? radius / length : 1;
    held.push(centre.x + dx * left, centre.y + dy * left);
  }
  return held;
}

/**
 * The part of a sight's picture the map keeps: where it shows sharp and at full strength.
 * @param {Object} source - The token's vision source
 * @param {{shape: Object, reach: Number, sharp: Number, fade: Number, stopped: Boolean[]}} part - The part
 * @returns {Object} The shape
 */
function fullShape(source, part) {
  if (!part.fade) return part.shape;
  if (part.stopped) return new PIXI.Polygon(heldWithin(pulledIn(part.shape.points, source, part.fade, part.stopped), source, part.sharp));
  return part.shape.applyConstraint(new PIXI.Circle(source.x, source.y, Math.min(part.reach - part.fade, part.sharp)));
}

/**
 * How far rays get from a point inside an outline.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} origin - Where the rays start
 * @param {Number} count - Rays all round, evenly apart, the first along the x axis
 * @returns {Float32Array} Distance per ray, 0 where the outline lies nowhere along it
 */
export function rayEnds(points, origin, count) {
  const ends = new Float32Array(count);
  const step = Math.PI * 2 / count;
  const total = points.length / 2;
  for (let index = 0; index < total; index++) {
    const next = (index + 1) % total;
    const [ax, ay, bx, by] = [points[index * 2] - origin.x, points[index * 2 + 1] - origin.y, points[next * 2] - origin.x, points[next * 2 + 1] - origin.y];
    if (Math.abs(ax * by - ay * bx) < 1e-6) continue;
    const from = Math.atan2(ay, ax);
    let sweep = Math.atan2(by, bx) - from;
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    else if (sweep <= -Math.PI) sweep += Math.PI * 2;
    const [low, high] = sweep > 0 ? [from, from + sweep] : [from + sweep, from];
    const [ex, ey] = [bx - ax, by - ay];
    for (let ray = Math.ceil(low / step); ray <= Math.floor(high / step); ray++) {
      const across = Math.cos(ray * step) * ey - Math.sin(ray * step) * ex;
      if (!across) continue;
      const away = (ax * ey - ay * ex) / across;
      const slot = ((ray % count) + count) % count;
      if (away > 0 && (!ends[slot] || away < ends[slot])) ends[slot] = away;
    }
  }
  return ends;
}

/**
 * Which bodies the rays of a scan reach. A nearer body hides what lies behind it; a body is
 * reached where an open stretch of it is at least two rays wide.
 * @param {{away: Number, turn: Number, radius: Number, stops: Boolean}[]} bodies - Per body: distance, direction in radians, radius, and false where it does not stop the scan
 * @param {Number} step - Angle between two rays in radians
 * @returns {Boolean[]} Per body whether it is reached
 */
export function reachedByRays(bodies, step) {
  const reached = bodies.map(() => false);
  const hiding = [];
  const nearestFirst = bodies.map((body, index) => index).sort((a, b) => bodies[a].away - bodies[b].away);
  for (const index of nearestFirst) {
    const { away, turn, radius } = bodies[index];
    const half = away > radius ? Math.asin(radius / away) : Math.PI / 2;
    const hidden = [];
    for (const other of hiding) {
      let aside = (other.turn - turn) % (Math.PI * 2);
      if (aside > Math.PI) aside -= Math.PI * 2;
      else if (aside <= -Math.PI) aside += Math.PI * 2;
      const [low, high] = [Math.max(aside - other.half, -half), Math.min(aside + other.half, half)];
      if (high > low) hidden.push([low, high]);
    }
    hidden.sort((a, b) => a[0] - b[0]);
    let open = -half;
    let widest = 0;
    for (const [low, high] of hidden) {
      widest = Math.max(widest, low - open);
      open = Math.max(open, high);
    }
    if (Math.max(widest, half - open) < step) continue;
    reached[index] = true;
    if (away > radius && bodies[index].stops !== false) hiding.push({ turn, half });
  }
  return reached;
}

/**
 * What the rays of a scan find from a point inside an outline: how far each gets and what stops
 * it. The rim of the map and the scanning figure's own space count as nothing.
 * @param {Number[]} points - The outline the scan covers, x and y in turn
 * @param {{x: Number, y: Number}} origin - Where the rays start
 * @param {Object} scan - The scan
 * @param {Number} scan.count - Rays all round, the first along the x axis
 * @param {Number} scan.reach - Reach in pixels
 * @param {Number} [scan.own] - Radius of the scanning figure's own space in pixels
 * @param {{x: Number, y: Number, radius: Number}[]} [scan.bodies] - The bodies its rays reach
 * @param {{x: Number, y: Number, width: Number, height: Number}[]} [scan.rims] - The rims of the map
 * @returns {{ends: Float32Array, hits: Uint8Array}} Per ray the distance, and what stops it: 0 nothing, 1 a wall, 2 a body
 */
export function scanRays(points, origin, { count, reach, own = 0, bodies = [], rims = [] }) {
  const ends = rayEnds(points, origin, count);
  const hits = new Uint8Array(count);
  const step = Math.PI * 2 / count;
  const onRim = (x, y) => rims.some(rim => {
    const inside = x > rim.x - 2 && x < rim.x + rim.width + 2 && y > rim.y - 2 && y < rim.y + rim.height + 2;
    return inside && (Math.abs(x - rim.x) < 2 || Math.abs(x - rim.x - rim.width) < 2 || Math.abs(y - rim.y) < 2 || Math.abs(y - rim.y - rim.height) < 2);
  });
  for (let ray = 0; ray < count; ray++) {
    const away = ends[ray];
    if (away <= own || away >= reach * 0.99) continue;
    if (!onRim(origin.x + Math.cos(ray * step) * away, origin.y + Math.sin(ray * step) * away)) hits[ray] = 1;
  }
  for (const body of bodies) {
    const [cx, cy] = [body.x - origin.x, body.y - origin.y];
    const away = Math.hypot(cx, cy);
    if (away <= body.radius) continue;
    const turn = Math.atan2(cy, cx);
    const half = Math.asin(body.radius / away);
    for (let ray = Math.ceil((turn - half) / step); ray <= Math.floor((turn + half) / step); ray++) {
      const along = cx * Math.cos(ray * step) + cy * Math.sin(ray * step);
      const front = along - Math.sqrt(Math.max(body.radius ** 2 - (away ** 2 - along ** 2), 0));
      const slot = ((ray % count) + count) % count;
      if (front > 0 && front < ends[slot]) {
        ends[slot] = front;
        hits[slot] = 2;
      }
    }
  }
  return { ends, hits };
}

/**
 * What a sense that loses reach at walls needs to know of them.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight or sense
 * @returns {{radius: Number, walls: Object[], options: {free: Number, depth: Number}}} Reach in pixels, the walls around, and how it passes them
 */
function throughWalls(source, id) {
  const token = source.object;
  const radius = token.getLightRadius(senseRange(token, id));
  return { radius, walls: wallsAround(source, radius), options: { free: senseOf(token.actor, id).free ?? 0, depth: WALL_DEPTH * canvas.dimensions.distancePixels } };
}

/**
 * The same, with the far sides of the bodies that stop the sight added as shielded walls.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight or sense
 * @param {{x: Number, y: Number, radius: Number}[]} [bodies] - The bodies; by default those the source reaches
 * @returns {{radius: Number, walls: Object[], options: {free: Number, depth: Number}}} As throughWalls
 */
function inTheWay(source, id, bodies = sightBodies(source, id)?.bodies ?? []) {
  const way = throughWalls(source, id);
  return bodies.length ? { ...way, walls: [...way.walls, ...bodies.flatMap(body => behindBody(source, body))] } : way;
}

const grounds = new WeakMap();

/**
 * The ground a source covers with a sight that loses reach at walls. Cached without bodies.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight
 * @param {{x: Number, y: Number, radius: Number}[]} [bodies] - The bodies that stop the sight
 * @returns {{points: Number[], stopped: Boolean[], passed: Number[][]}} As reachEnds
 */
function groundThrough(source, id, bodies = []) {
  const { radius, walls, options } = inTheWay(source, id, bodies);
  const field = senseOf(source.object.actor, id).forward ? { radius, angle: source.data.angle, rotation: source.data.rotation } : { radius };
  if (bodies.length) return reachEnds(source, field, walls, options);
  const stamp = `${source.updateId}|${id}:${radius}`;
  const cached = grounds.get(source);
  if (cached?.stamp === stamp) return cached.ends;
  const ends = reachEnds(source, field, walls, options);
  grounds.set(source, { stamp, ends });
  return ends;
}

/**
 * Whether a sense that loses reach at walls gets from a source to a point.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight or sense
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function reachesThrough(source, id, point) {
  const { radius, walls, options } = throughWalls(source, id);
  const distance = Math.hypot(point.x - source.x, point.y - source.y);
  return distance <= radius && distance <= reachThroughWalls(radius, wallsCrossed(source, point, walls), options);
}

/**
 * How a source's field of view lies on the map.
 * @param {Object} source - The token's vision source
 * @returns {{facing: Number, half: Number, own: Number, heard: Number, far: Number, drawn: Boolean}} Facing and half the width in radians (half a turn all round); radius in pixels of its own space, its hearing and far sight (0 where it has none); whether its sight draws a picture in place of plain sight
 */
export function fieldOfView(source) {
  const token = source.object;
  const id = viewedSight(token);
  const sense = lookingWith(token);
  const angle = sense && !sense.forward ? 360 : source.data.angle;
  return {
    facing: (source.data.rotation + 90) * Math.PI / 180,
    half: angle >= 360 ? Math.PI : angle * Math.PI / 360,
    own: token?.externalRadius ?? 0,
    heard: token?.getLightRadius && hearsAround(token) && daylight() ? token.getLightRadius(SIGHT.awareness) : 0,
    far: token?.getLightRadius && (!sense || sense.plain) ? token.getLightRadius(sense ? senseRange(token, id) : plainFar(token.actor)) : 0,
    drawn: !!sense && !sense.plain
  };
}

/**
 * A token's plain sight by the rules: half a circle forward, a whole one with all-round sight,
 * clear range where there is light. Shrinks to the token's own place while another sight looks.
 * @param {Object} data - The sight Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @param {{allRound: Boolean, plain: Boolean, clear: Number}} [sight] - All-round sight, whether the token looks with plain sight, and its clear range in metres
 * @returns {Object} The sight to use
 */
export function ruleSight(data, toPixels, sight = {}) {
  const reach = sight.plain === false ? 1 : toPixels(sight.clear ?? SIGHT.clear);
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
 * Whether a token lights its way with a lamp: it sees, is not hidden, has no light of its own,
 * there is no daylight and the lamp is not switched off.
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
 * The sights a token offers on its controls, and which one it looks with.
 * @param {Object} token - The token placeable
 * @returns {{id: String, label: String, active: Boolean, effect: String}[]} The sights, plain sight first; a sight of its own names its effect
 */
export function sightChoices(token) {
  const chosen = tokenSight(token);
  return actorSights(token?.actor).map(id => {
    const { label, effect } = senseOf(token.actor, id) ?? {};
    return { id, label: label || `ep2e.senses.${effect ?? id}`, active: id === chosen, ...(effect && effect !== id ? { effect } : {}) };
  });
}

/**
 * The light of a carried lamp.
 * @param {Object} data - The light Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @returns {Object} The light to use
 */
export function lampLight(data, toPixels) {
  return { ...data, angle: LAMP.angle, bright: toPixels(LAMP.bright), dim: toPixels(LAMP.dim) };
}

/**
 * Sets how far a token finds others: far sight in light, nothing in the dark, each sight and
 * sense as far as it reaches while used, hearing all round.
 * @param {Object} modes - The token's prepared detection modes by id, changed in place
 * @returns {Object} The same modes
 */
export function ruleDetection(modes) {
  modes.lightPerception ??= { enabled: true, range: Infinity };
  modes.basicSight ??= { enabled: true, range: 0 };
  modes.lightPerception.range = Math.min(modes.lightPerception.range ?? Infinity, SIGHT.far);
  modes.basicSight.range = 0;
  for (const id of Object.keys(SENSES)) modes[id] ??= { enabled: true, range: 0 };
  modes[OWN] ??= { enabled: true, range: 0 };
  modes[AWARENESS] ??= { enabled: true, range: SIGHT.awareness };
  modes[EMISSIONS] ??= { enabled: true, range: SIGHT.far };
  return modes;
}

/**
 * Whether a source sees a point clearly: within its clear sight, or on the rim of a raised
 * surface its clear sight reaches from below.
 * @param {Object} source - The sight source
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function seesClearly(source, point) {
  const clear = source.light;
  return !!(clear?.contains(point.x, point.y) || clear?.surfaceExposure?.testPoint(point));
}

/**
 * Whether no source sees a point clearly.
 * @param {{x: Number, y: Number}} point - The point on the map
 * @param {Object[]} sources - The active sight sources
 * @returns {Boolean} True when none does; false without sources
 */
export function seenOnlyFromAfar(point, sources) {
  return sources.length > 0 && !sources.some(source => seesClearly(source, point));
}

/**
 * Whether a source's sight shows name and bars of who stands at a point: the sight has `names`
 * and the point lies in its picture within clear range.
 * @param {Object} source - The sight source
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function namesAt(source, point) {
  const token = source.object;
  if (!lookingWith(token)?.names) return false;
  if (Math.hypot(point.x - source.x, point.y - source.y) > token.getLightRadius(SIGHT.clear)) return false;
  return !!sightPictures(source)[0]?.shape.contains(point.x, point.y);
}

/**
 * Whether the user sees a token only from afar right now.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when nobody sees it clearly and no sight shows its name
 */
export function tokenSeenFromAfar(token) {
  if (token.vision?.active) return false;
  const sources = canvas.effects.visionSources.filter(source => source.active);
  if (!filtersToken(token.detectionFilter) && sources.some(source => namesAt(source, token.center))) return false;
  return seenOnlyFromAfar(token.center, sources);
}

const perceived = new WeakMap();

/**
 * What a sight or sense perceives of the conditions of a token it finds. An opposed sense
 * perceives all of them with two superior successes against the body.
 * @param {Object} sense - What the sight or sense is like
 * @param {Object} viewer - The token that uses it
 * @param {Object} token - The token found
 * @returns {String} "all", "posture" or "none"
 */
function statesThrough(sense, viewer, token) {
  if (sense.opposed && sensedBy(viewer?.actor).get(token.actor?.uuid) >= 2) return "all";
  return sense.states ?? "all";
}

/**
 * Forgets how a token was found, before its visibility is tested anew.
 * @param {Object} token - The token placeable
 * @returns {void}
 */
export function perceiveAnew(token) {
  perceived.delete(token);
}

/**
 * What the user perceives of a token's conditions, by the sight or sense that found it last:
 * plain sight, a sight that shows the body, a token of the user's own and one simply shown give
 * all of them; a sight that shows an outline the posture; a blip, a sense and hearing none. An
 * opposed sense that learned the body's morph gives all of them.
 * @param {Object} token - The token placeable
 * @returns {String} "all", "posture" or "none"
 */
export function statesPerceived(token) {
  if (!game.user.isGM && token.isOwner) return "all";
  return perceived.get(token) ?? "all";
}

/**
 * The detection mode for hearing: others close by, all round and in the dark. Walls that stop
 * sight or sound stop it, and so does invisibility; being blinded does not. Sonar replaces it.
 * Who is only heard shows as a small nameless blip of waves, without conditions. A token the GM
 * hides is not heard.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The mode
 */
function awarenessMode(DetectionMode) {
  class AwarenessDetectionMode extends DetectionMode {
    static getDetectionFilter() {
      return blipMark(WAVES.colours.heard.inner, true);
    }

    testVisibility(visionSource, mode, config) {
      if (config.object?.document?.hidden || yieldsToOwnSight(visionSource, config)) return false;
      const found = super.testVisibility(visionSource, mode, config);
      if (found && config.object) {
        const shown = sensedAtBest(visionSource, openWay(visionSource.object.getLightRadius(SIGHT.awareness)), config.tests);
        marked.set(config.object, { shown, blip: true, small: true, waves: "heard" });
        perceived.set(config.object, "none");
      }
      return found;
    }

    _canDetect(visionSource, target) {
      return hearsAround(visionSource.object) && !target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE) && !hiddenFrom(target?.actor, SIGHT_SENSE);
    }

    _testLOS(visionSource, mode, target, test) {
      return clearAllRound(DetectionMode, visionSource, test) && clearAllRound(DetectionMode, visionSource, test, "sound");
    }
  }
  return new AwarenessDetectionMode({ id: AWARENESS, label: "ep2e.targeting.awareness", tokenConfig: false, angle: false, walls: true });
}

/**
 * Whether no wall stands between a figure and a point, whichever way the figure looks.
 * Foundry's own test finds no walls behind the figure.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @param {Object} visionSource - The figure's vision source
 * @param {Object} test - The point tested
 * @param {String} [stops] - "sight" or "sound"
 * @returns {Boolean} True when the way is clear
 */
function clearAllRound(DetectionMode, visionSource, test, stops = "sight") {
  return !DetectionMode._testCollision(visionSource, test, { ...visionSource._getPolygonConfiguration(), angle: 360, type: stops });
}

const sensed = new Map();

/**
 * The outline filter for a token a sight or sense finds.
 * @param {Number[]} [colour] - RGB
 * @returns {Object} The filter, one per colour
 */
export function sensedFilter(colour = [1, 1, 1]) {
  const key = colour.join();
  if (!sensed.has(key)) sensed.set(key, outlineFilter(colour));
  return sensed.get(key);
}

let Outline = null;

/**
 * Makes an outline filter: Foundry's own, with a strength the token sets each time it is drawn.
 * It can fill the token with the outline's colour.
 * @param {Number[]} colour - RGB
 * @param {Boolean} [fill] - Whether the token is covered by a plain area in that colour
 * @returns {Object} The filter
 */
function outlineFilter(colour, fill = false) {
  const Core = foundry.canvas.rendering.filters.OutlineOverlayFilter;
  Outline ??= class FadingOutlineFilter extends Core {
    static get defaultUniforms() {
      return { ...Core.defaultUniforms, strength: 1, fill: 0 };
    }

    // Foundry's class writes the shader itself: it reads what only it may read.
    static _createFragmentShader() {
      return Core._createFragmentShader().replace("uniform bool wave;", "uniform bool wave;\n    uniform float strength;\n    uniform float fill;").replace("gl_FragColor = texColor + oColor;", "gl_FragColor = (mix(texColor, outlineColor * texAlpha, fill) + oColor) * strength;");
    }
  };
  return Outline.create({ outlineColor: [...colour, 1], knockout: true, wave: false, fill: fill ? 1 : 0 });
}

/**
 * The picture of a blip: a white spot with a glow that fades towards the rim. With a grain,
 * some specks have lost part of their light.
 * @param {Number} size - Width and height in pixels
 * @param {Number} [grain] - Which grain picture, from 1; 0 for none
 * @param {{spot: Number, shine: Number}} [look] - Spot radius and glow strength, where not BLIP's
 * @returns {Uint8Array} RGBA per pixel, premultiplied
 */
export function blipPixels(size, grain = 0, { spot: reach = BLIP.spot, shine = BLIP.shine } = {}) {
  const bytes = new Uint8Array(size * size * 4);
  const inner = reach * 0.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const away = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2) * BLIP.glow;
      const spot = 1 - smooth((away - inner) / (reach - inner));
      const glow = (1 - smooth((away - inner) / (BLIP.glow - inner))) * shine;
      const speck = grain ? 1 - FLICKER.grain * chance(Math.floor(y / FLICKER.speck) * size + Math.floor(x / FLICKER.speck), grain) : 1;
      bytes.fill(Math.round(Math.max(spot, glow) * speck * 255), (y * size + x) * 4, (y * size + x) * 4 + 4);
    }
  }
  return bytes;
}

/**
 * Takes the middle out of a blip's picture, so that it lies around a token as an aura: nothing
 * shows inside the token's rim, and the picture comes in across it.
 * @param {Uint8Array} bytes - RGBA per pixel, premultiplied; changed in place
 * @param {Number} size - Width and height in pixels
 * @returns {Uint8Array} The same bytes
 */
export function hollowed(bytes, size) {
  const { from, edge } = AURA;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const left = smooth((out - from * (1 - edge)) / (from * edge));
      if (left >= 1) continue;
      const at = (y * size + x) * 4;
      for (let part = 0; part < 4; part++) bytes[at + part] = Math.round(bytes[at + part] * left);
    }
  }
  return bytes;
}

/**
 * The picture of a crown: a white glow around a token's rim that fades outward. With a grain,
 * some specks have lost part of their light.
 * @param {Number} size - Width and height in pixels
 * @param {Number} [grain] - Which grain picture, from 1; 0 for none
 * @returns {Uint8Array} RGBA per pixel, premultiplied
 */
export function crownPixels(size, grain = 0) {
  const { from, crown } = AURA;
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const glow = 1 - smooth((out - from) / (crown - from));
      const speck = grain ? 1 - FLICKER.grain * chance(Math.floor(y / FLICKER.speck) * size + Math.floor(x / FLICKER.speck), grain) : 1;
      bytes.fill(Math.round(glow * speck * 255), (y * size + x) * 4, (y * size + x) * 4 + 4);
    }
  }
  return hollowed(bytes, size);
}

/**
 * A picture of a blip made of waves: rings around its middle, as far out as they have run.
 * @param {Number} size - Width and height in pixels
 * @param {Number} phase - How far the waves have run, as a part of the way between two waves
 * @param {{inner: Number[], outer: Number[], from: Number, rings: Number}} colours - As in WAVES.colours
 * @returns {Uint8Array} RGBA per pixel, premultiplied
 */
export function wavePixels(size, phase, { inner, outer, from = 0, rings = WAVES.rings }) {
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      if (out >= 1 || out < from) continue;
      const away = (out - from) / (1 - from);
      const wave = (0.5 + 0.5 * Math.cos((away * rings - phase) * Math.PI * 2)) ** WAVES.sharp;
      const alpha = wave * (1 - away * away);
      const turned = smooth(away * 1.5);
      const at = (y * size + x) * 4;
      for (let part = 0; part < 3; part++) bytes[at + part] = Math.round((inner[part] + (outer[part] - inner[part]) * turned) * alpha * 255);
      bytes[at + 3] = Math.round(alpha * 255);
    }
  }
  return bytes;
}

/**
 * Value noise on a lattice that repeats every `across` cells to the right and `down` cells down.
 * @param {Number} x - Across, in cells
 * @param {Number} y - Down, in cells
 * @param {Number} across - Cells before it repeats across
 * @param {Number} down - Cells before it repeats down
 * @returns {Number} From 0 to 1
 */
function latticeNoise(x, y, across, down) {
  const corner = (cx, cy) => {
    let h = Math.imul(((cx % across) + across) % across, 374761393) + Math.imul(((cy % down) + down) % down, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const top = corner(ix, iy) + (corner(ix + 1, iy) - corner(ix, iy)) * fx;
  const bottom = corner(ix, iy + 1) + (corner(ix + 1, iy + 1) - corner(ix, iy + 1)) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Layers of noise, each finer and fainter, repeating on the same lattice: moved by whole periods
 * it comes back to itself.
 * @param {Number} x - Across, in cells
 * @param {Number} y - Down, in cells
 * @param {Number} across - Cells before it repeats across
 * @param {Number} down - Cells before it repeats down
 * @param {Number} layers - Number of layers
 * @returns {Number} From 0 to 1
 */
function layeredNoise(x, y, across, down, layers) {
  let sum = 0;
  let weight = 0;
  let strength = 1;
  let fine = 1;
  for (let layer = 0; layer < layers; layer++) {
    sum += strength * latticeNoise(x * fine + layer * 17, y * fine + layer * 31, across * fine, down * fine);
    weight += strength;
    strength /= 2;
    fine *= 2;
  }
  return sum / weight;
}

/**
 * The colour of the mist by how far in it lies: dark violet at the rim, then violet, pink and a
 * pale core.
 * @param {Number} heat - From 0 at the rim to 1 in the core
 * @returns {Number[]} RGB
 */
function mistColour(heat) {
  const { dark, violet, pink, core } = MIST.colours;
  const stops = [[0, dark], [0.38, violet], [0.72, pink], [1, core]];
  const next = stops.findIndex(([at]) => heat <= at);
  if (next <= 0) return [...(next === 0 ? dark : core)];
  const [[was, from], [at, to]] = [stops[next - 1], stops[next]];
  const part = smooth((heat - was) / (at - was));
  return from.map((value, index) => value + (to[index] - value) * part);
}

/**
 * A picture of a blip made of mist: swirls that drift around the middle, pink inside and dark
 * violet towards the rim, thinning out before it. The picture at phase 1 is the one at phase 0.
 * As an aura the mist lies around a token: pink at the token's rim, nothing inside it.
 * @param {Number} size - Width and height in pixels
 * @param {Number} phase - How far the mist has drifted, as a part of its way round
 * @param {Boolean} [aura] - Whether it lies around a token, as AURA says
 * @returns {Uint8Array} RGBA per pixel, premultiplied
 */
export function mistPixels(size, phase, aura = false) {
  const { scale, period } = MIST;
  const bytes = new Uint8Array(size * size * 4);
  const turn = phase * Math.PI * 2;
  const wide = period * 16;
  const inside = aura ? AURA.from * (1 - AURA.edge) : 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 2 - 1;
      const v = (y + 0.5) / size * 2 - 1;
      const out = Math.hypot(u, v);
      if (out >= 1 || out < inside) continue;
      const rim = (out - inside) / (1 - inside);
      const px = (u + 4) * scale;
      const py = (v + 4) * scale;
      const driftX = layeredNoise(px + phase * period, py, period, wide, 3);
      const driftY = layeredNoise(px, py - phase * period, wide, period, 3);
      const swirl = layeredNoise(px + 1.1 * driftX + 0.3 * Math.cos(turn), py + 1.1 * driftY + 0.3 * Math.sin(turn), period, period, 4);
      const fall = 1 - smooth((rim - 0.15) / 0.83);
      const alpha = Math.min(fall * (0.45 + 0.55 * smooth((swirl - 0.3) / 0.45)) * 1.05, 1);
      if (alpha <= 0) continue;
      const colour = mistColour(Math.min(Math.max(0.95 - rim * 1.15 + (swirl - 0.5) * 0.45, 0), 0.8));
      const at = (y * size + x) * 4;
      for (let part = 0; part < 3; part++) bytes[at + part] = Math.round(colour[part] * alpha * 255);
      bytes[at + 3] = Math.round(alpha * 255);
    }
  }
  return aura ? hollowed(bytes, size) : bytes;
}

/**
 * Which picture a running blip shows at a time. Blips in different places are out of step; in
 * the calm state all show the first picture.
 * @param {Number} time - Milliseconds
 * @param {{x: Number, y: Number}} place - Where the blip's token stands
 * @param {{every: Number, frames: Number}} [timing] - Seconds per round and pictures in it: WAVES or MIST
 * @returns {Number} The picture, from 0
 */
export function waveFrame(time, place, { every, frames } = WAVES) {
  if (sightIsCalm()) return 0;
  const run = time / 1000 / every + place.x * 0.0013 + place.y * 0.0029;
  return Math.floor((run - Math.floor(run)) * frames);
}

const blipPictures = new Map();

/**
 * The texture a blip is drawn from, made once.
 * @param {String} [kind] - "plain", "grain", "flash", "mist", "mistAura", "crown", or a WAVES colour name
 * @param {Number} [which] - Grain picture from 1 (a crown's too, 0 for none), flash step from 1 up to the brightest, or wave or mist picture from 0
 * @returns {Object} The texture
 */
function blipPicture(kind = "plain", which = 0) {
  if ((kind === "flash" || kind === "grain") && !which) kind = "plain";
  const key = `${kind}:${which}`;
  if (!blipPictures.has(key)) {
    const colours = WAVES.colours[kind];
    const part = which / SWEEP.flash.steps;
    const flash = { spot: BLIP.spot + (SWEEP.flash.spot - BLIP.spot) * part, shine: BLIP.shine + (SWEEP.flash.shine - BLIP.shine) * part };
    const bytes = kind === "mist" ? mistPixels(BLIP.size, which / MIST.frames) : kind === "mistAura" ? mistPixels(BLIP.size, which / MIST.frames, true) : kind === "crown" ? crownPixels(BLIP.size, which) : colours ? wavePixels(BLIP.size, which / WAVES.frames, colours) : kind === "flash" ? blipPixels(BLIP.size, 0, flash) : blipPixels(BLIP.size, which);
    blipPictures.set(key, PIXI.Texture.fromBuffer(bytes, BLIP.size, BLIP.size, { scaleMode: PIXI.SCALE_MODES.LINEAR, alphaMode: PIXI.ALPHA_MODES.PMA }));
  }
  return blipPictures.get(key);
}
const blips = new Map();

/**
 * The mark of a token shown as a blip in place of the token.
 * @param {Number[]} [colour] - RGB
 * @param {Boolean} [nameless] - Whether the token shows neither name nor bars
 * @param {Boolean} [aura] - Whether waves run outward around it
 * @returns {{alone: Boolean, colour: Number[], tint: Number, nameless: Boolean, aura: Boolean}} The mark, one per colour and kind
 */
export function blipMark(colour = [1, 1, 1], nameless = false, aura = false) {
  const key = `${colour.join()}|${nameless}|${aura}`;
  if (!blips.has(key)) blips.set(key, Object.freeze({ alone: true, colour: Object.freeze([...colour]), tint: Number(foundry.utils.Color.fromRGB(colour)), nameless, aura }));
  return blips.get(key);
}

const auras = new Map();

/**
 * The mark of a highlighted token: an aura of white waves from its rim, around what the sight
 * shows of it, or alone in place of the token.
 * @param {Object|null} [filter] - The outline the sight draws it with, null for the token as it is
 * @param {Boolean} [alone] - Whether nothing but the aura shows
 * @returns {{aura: Boolean, alone: Boolean, hollow: Boolean, tint: Number, filter: Object|null}} The mark, one per outline and kind
 */
export function kinMark(filter = null, alone = false) {
  const key = alone ? "alone" : filter;
  if (!auras.has(key)) auras.set(key, Object.freeze({ aura: true, alone, hollow: alone, tint: 0xffffff, filter: alone ? null : filter }));
  return auras.get(key);
}

const felt = new Map();

/**
 * The mark of a token seen as it is that a sense finds as well: an aura in the sense's look
 * around the token, or around what the sight shows of it.
 * @param {Number[]} [colour] - RGB
 * @param {Object|null} [filter] - The outline the sight draws it with, null for the token as it is
 * @returns {{aura: Boolean, alone: Boolean, felt: Boolean, filter: Object|null, tint: Number}} The mark, one per colour and outline
 */
export function feltMark(colour = [1, 1, 1], filter = null) {
  if (!felt.has(filter)) felt.set(filter, new Map());
  const marks = felt.get(filter);
  const key = colour.join();
  if (!marks.has(key)) marks.set(key, Object.freeze({ aura: true, alone: false, felt: true, filter, tint: Number(foundry.utils.Color.fromRGB(colour)) }));
  return marks.get(key);
}

/**
 * Whether a mark replaces or filters its token.
 * @param {Object|null|undefined} mark - The token's mark
 * @returns {Boolean} False for no mark, for an aura around a token drawn as it is, and for the mark of a token seen from afar
 */
export function filtersToken(mark) {
  return !!mark && !mark.far && !(mark.aura && !mark.alone && !mark.filter);
}

const farMarks = new Map();

/**
 * In the calm state, marks a token seen only from afar in the colour of its disposition: a plain
 * area in place of its picture, so that nobody tells who it is. In the picture a sight draws in
 * place of plain sight the token stays as that sight draws it, with an outline.
 * @param {Object} token - The token placeable, with the mark its visibility test left it
 * @returns {void}
 */
export function markFromAfar(token) {
  if (!sightIsCalm() || token.detectionFilter || !tokenSeenFromAfar(token)) return;
  const { x, y } = token.center;
  const drawn = canvas.effects.visionSources.some(source => source.active && sightPictures(source).some(part => !part.plain && part.shape.contains?.(x, y)));
  const side = Object.keys(CONST.TOKEN_DISPOSITIONS).find(key => CONST.TOKEN_DISPOSITIONS[key] === token.document.disposition);
  const key = `${side}:${drawn}`;
  if (!farMarks.has(key)) farMarks.set(key, Object.assign(outlineFilter(foundry.utils.Color.from(CONFIG.Canvas.dispositionColors[side]).rgb, !drawn), { far: true }));
  marked.delete(token);
  token.detectionFilter = farMarks.get(key);
}

/**
 * The sprite a mark puts on its token, made when first needed.
 * @param {Object} token - The token placeable
 * @param {String} name - "blip" or "aura"
 * @param {Object} texture - The texture it starts with
 * @returns {Object} The sprite
 */
function markSprite(token, name, texture) {
  if (!token[name] || token[name].destroyed) {
    token[name] = token.addChild(new PIXI.Sprite(texture));
    token[name].anchor.set(0.5);
    token[name].eventMode = "none";
  }
  token[name].position.set(token.w / 2, token.h / 2);
  token[name].visible = true;
  return token[name];
}

const marked = new WeakMap();

/**
 * What shows on hover over a token an opposed sense found.
 * @param {Object} token - The token placeable
 * @returns {String|undefined} The label, empty for none; undefined when no such sense found it
 */
export function markLabel(token) {
  return marked.get(token)?.label;
}

/**
 * How strongly a token's outline or blip shows: it fades with the sight's picture, with a
 * wiper or pulse, for a faintly found body and with a flicker. In the calm state it shows in full.
 * @param {Object} token - The token placeable
 * @returns {Number} From 0 to 1
 */
export function markStrength(token) {
  const mark = marked.get(token);
  if (!mark || sightIsCalm()) return 1;
  const timed = TIMED[mark.look];
  const time = canvas.app.ticker.lastTime;
  if (timed) return mark.shown * afterglow(timed.ago(mark.source, token.center, time, mark.reach), (mark.faint && timed.faint) || timed.marks, timed.lead);
  const steady = mark.blip && mark.faint ? mark.shown * BLIP.faint : mark.shown;
  return mark.flickers ? steady * flicker(time, token.center).strength : steady;
}

/**
 * How fresh a mark is that a wiper or pulse lights up: 1 right behind it, falling as it fades.
 * @param {Object} token - The token placeable
 * @returns {Number} From 0 to 1; 0 for a mark that nothing lights up, and in the calm state
 */
export function markFreshness(token) {
  const mark = marked.get(token);
  const timed = TIMED[mark?.look];
  if (!timed || sightIsCalm()) return 0;
  const { fades } = (mark.faint && timed.faint) || timed.marks;
  return afterglow(timed.ago(mark.source, token.center, canvas.app.ticker.lastTime, mark.reach), { fades, least: 0, most: 1 }, timed.lead);
}

/**
 * Gets a token's mark ready right before the token is drawn: sets the outline's strength, and
 * places, sizes and tints the blip and aura sprites. The aura of a token a sense finds as well
 * is that sense's blip with the middle taken out, or a crown in its colour. The token's frame takes the blip's colour.
 * In the calm state an outline does not pulse.
 * @param {Object} token - The token placeable
 * @returns {Object|null} The filter to draw the token with, null when there is none
 */
export function readyMark(token) {
  const mark = token.detectionFilter;
  const filter = mark.aura ? mark.filter ?? null : mark.alone ? null : mark;
  const strength = markStrength(token);
  if (filter) {
    filter.uniforms.strength = strength;
    filter.animated = !sightIsCalm();
  }
  const time = canvas.app.ticker.lastTime;
  if (mark.aura) {
    const aura = markSprite(token, "aura", blipPicture("kin"));
    const sensed = mark.felt ? marked.get(token)?.felt ?? marked.get(token) : null;
    if (sensed?.mist) aura.texture = blipPicture("mistAura", waveFrame(time, token.center, MIST));
    else if (mark.felt) aura.texture = blipPicture("crown", sensed?.flickers ? 1 + flicker(time, token.center).frame : 0);
    else aura.texture = blipPicture("kin", waveFrame(time, token.center));
    aura.width = aura.height = token.externalRadius * 2 / (mark.felt ? AURA.from : WAVES.colours.kin.from);
    aura.tint = mark.felt && !sensed?.mist ? mark.tint : 0xffffff;
    aura.alpha = strength;
  }
  if (!mark.alone) return filter;
  token.border.alpha = strength;
  if (mark.hollow) {
    if (token.blip && !token.blip.destroyed) token.blip.visible = false;
    return filter;
  }
  const blip = markSprite(token, "blip", blipPicture());
  const found = marked.get(token);
  const flash = TIMED[found?.look]?.flash;
  const fresh = flash ? markFreshness(token) : 0;
  if (found?.mist) blip.texture = blipPicture("mist", waveFrame(time, token.center, MIST));
  else if (found?.waves) blip.texture = blipPicture(found.waves, waveFrame(time, token.center));
  else if (flash) blip.texture = blipPicture("flash", Math.round(fresh * flash.steps));
  else blip.texture = found?.flickers ? blipPicture("grain", 1 + flicker(time, token.center).frame) : blipPicture();
  blip.width = blip.height = token.externalRadius * 2 * BLIP.glow * (found?.faint || found?.small ? 1 : BLIP.full);
  blip.tint = found?.waves || found?.mist ? 0xffffff : mark.tint;
  if (flash) {
    const colour = mark.colour.map((part, index) => part + (flash.colour[index] - part) * fresh);
    blip.tint = token.border.tint = Number(foundry.utils.Color.fromRGB(colour));
  }
  blip.alpha = strength;
  return filter;
}

/**
 * How strongly a source's picture shows somebody's test points, at its best.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight
 * @param {{point: {x: Number, y: Number}}[]} tests - The points
 * @returns {Number} From 0 to 1
 */
function shownAtBest(source, id, tests) {
  if (!tests?.length) return 0;
  const parts = sightPictures(source);
  const field = fieldOfView(source);
  const metre = canvas.dimensions.distancePixels;
  const way = parts.some(part => part.stopped) ? inTheWay(source, id) : null;
  let best = 0;
  for (const { point } of tests) {
    const to = { x: point.x - source.x, y: point.y - source.y };
    const away = Math.hypot(to.x, to.y);
    let shown = 0;
    for (const part of parts) {
      if (part.stopped) shown = Math.max(shown, shownOnLine(source, to, way, part));
      else if (part.shape.contains(point.x, point.y)) shown = Math.max(shown, shownAlong(away, part));
    }
    best = Math.max(best, shown * inField(to, field, SIGHT.edge * Math.PI / 180, SIGHT.band * metre));
  }
  return best;
}

/**
 * How strongly something that loses reach at walls shows a place.
 * @param {Object} source - The token's vision source
 * @param {{x: Number, y: Number}} to - The place, relative to the source
 * @param {{radius: Number, walls: Object[], options: Object}} way - As throughWalls
 * @param {{reach: Number, fade: Number}} ends - Reach, and the length of the fade before an end
 * @returns {Number} From 0 to 1
 */
function shownOnLine(source, to, way, { reach, fade }) {
  const line = lineEnd(source, Math.atan2(to.y, to.x), way.radius, way.walls, way.options);
  return shownAlong(Math.hypot(to.x, to.y), { reach, fade, end: line.reach, stopped: line.stopped });
}

// The way of something that reaches that far in pixels and passes walls freely.
const openWay = radius => ({ radius, walls: [], options: {} });

/**
 * How strongly a sense or hearing shows somebody's test points, at its best: in full, fading
 * over the last quarter of its reach.
 * @param {Object} source - The token's vision source
 * @param {{radius: Number, walls: Object[], options: Object}} way - As throughWalls
 * @param {{point: {x: Number, y: Number}}[]} tests - The points
 * @returns {Number} From 0 to 1
 */
function sensedAtBest(source, way, tests) {
  if (!tests?.length) return 0;
  const ends = { reach: way.radius, fade: Math.min(SIGHT.passage * canvas.dimensions.distancePixels, way.radius / 4) };
  return Math.max(...tests.map(({ point }) => shownOnLine(source, { x: point.x - source.x, y: point.y - source.y }, way, ends)));
}

/**
 * How a sight or sense shows a token to its user.
 * @param {String} id - The sight or sense
 * @param {Object} visionSource - The user's vision source
 * @param {Object} target - The token
 * @returns {String|null} "full", "dimmed", or null when it does not find the token
 */
function shownTo(id, visionSource, target) {
  const sense = senseOf(visionSource.object?.actor, id);
  const shows = sense.targets || sense.faintly ? senseShows(sense, targetKinds(target?.actor)) : "full";
  if (!shows) return null;
  if (sense.opposed) return sensedBy(visionSource.object?.actor).has(target?.actor?.uuid) ? shows : null;
  const blind = !!visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
  const invisible = !!target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE);
  return senseFinds(sense, { blind }, { invisible, hidden: hiddenFrom(target?.actor, sense.hides ?? id) }) ? shows : null;
}

/**
 * The detection modes of the sights and senses: one each, and one (OWN) for those a figure has
 * under names of its own. Foundry asks the class for the detection filter right after a test, so
 * the class keeps how the last test came out. No mode finds a token the GM hides. A token a sight
 * shows as it is and a sense finds as well gets that sense's aura.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The modes by id
 */
function senseModes(DetectionMode) {
  class SenseDetectionMode extends DetectionMode {
    // The sight or sense the running test uses.
    using = null;

    // Whether the running test only asks if a token gives itself away.
    kin = false;

    // Whether the token found last is highlighted: "found" by the sight as well, or only "given" away.
    static sameKind = false;

    // The colour of the sense that finds the token found last as well, null when none does.
    static felt = null;

    /**
     * The sights and senses this mode stands for with a figure.
     * @param {Object} visionSource - The figure's vision source
     * @returns {String[]} This mode's own, or every one the figure has under a name of its own
     */
    stands(visionSource) {
      if (this.id !== OWN) return [this.id];
      const actor = visionSource.object?.actor;
      return Object.keys(actorSenses(actor)).filter(id => !SENSES[id]);
    }

    /**
     * The sight or sense a test runs with.
     * @param {Object} visionSource - The figure's vision source
     * @returns {{id: String, sense: Object}} The one the running test set, this mode's own otherwise
     */
    inUse(visionSource) {
      return this.using ?? { id: this.id, sense: senseOf(visionSource.object?.actor, this.id) };
    }

    testVisibility(visionSource, mode, config) {
      const token = config.object instanceof foundry.canvas.placeables.Token ? config.object : null;
      if (token?.document?.hidden) return false;
      try {
        for (const id of this.stands(visionSource)) {
          const range = senseRange(visionSource.object, id);
          if (!(range > 0)) continue;
          const sense = senseOf(visionSource.object.actor, id);
          if (feeling && sense.kind === "sight") continue;
          this.using = { id, sense };
          this.walls = sense.walls !== "ignore";
          this.angle = !!sense.forward;
          const scan = sense.shadows && token ? sightBodies(visionSource, id) : null;
          const reached = !(sense.shadows && token) || !!scan?.tokens.has(token);
          if (!reached && !scan?.given.has(token)) continue;
          const kin = !!token && givesAway(token, [sense.effect ?? id]);
          this.constructor.sameKind = false;
          this.constructor.felt = null;
          const found = reached && super.testVisibility(visionSource, { ...mode, range }, config);
          if (found) {
            const highlighted = kin || seesEmitting(visionSource, config);
            this.constructor.sameKind = highlighted && "found";
            if (config.object && (highlighted || sense.outline || sense.blips)) this.mark(visionSource, config);
            if (token) perceived.set(token, statesThrough(sense, visionSource.object, token));
            if (token && sense.kind === "sight" && !sense.blips && !highlighted && !feeling) this.constructor.felt = feltColour(visionSource, config, !!sense.outline);
            return found;
          }
          if (!kin) continue;
          this.kin = true;
          const given = super.testVisibility(visionSource, { ...mode, range }, config);
          this.kin = false;
          if (!given) continue;
          Object.assign(this.constructor, { sameKind: "given", marks: true, blips: true, faint: false });
          this.mark(visionSource, config, true);
          perceived.set(token, "none");
          return given;
        }
        return false;
      } finally {
        this.using = null;
        this.kin = false;
      }
    }

    /**
     * Notes how the mark of the token just found is to be drawn.
     * @param {Object} visionSource - The figure's vision source
     * @param {{object: Object, tests: Object[]}} config - The token and its test points
     * @param {Boolean} [given] - Whether it only gave itself away
     * @returns {void}
     */
    mark(visionSource, config, given = false) {
      const { id, sense } = this.using;
      const token = visionSource.object;
      const sensed = () => sensedAtBest(visionSource, sense.walls === "halve" ? throughWalls(visionSource, id) : openWay(token.getLightRadius(senseRange(token, id))), config.tests);
      const shown = given ? sensed() : sense.kind === "sight" ? shownAtBest(visionSource, id, config.tests) : sense.fades ? sensed() : 1;
      const { blips, faint } = this.constructor;
      const reach = TIMED[sense.look] ? token.getLightRadius(senseRange(token, id)) : 0;
      const known = sense.opposed && !given ? sensedMark(config.object.actor, sensedBy(token.actor).get(config.object.actor?.uuid)) : {};
      marked.set(config.object, { shown, blip: blips, faint, flickers: !!sense.flickers, waves: sense.waves, mist: !!sense.mist, look: sense.look, source: visionSource, reach, ...known });
    }

    _canDetect(visionSource, target) {
      const { id, sense } = this.inUse(visionSource);
      if (this.kin) return !(sense.forward && visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND));
      const shows = shownTo(id, visionSource, target);
      this.constructor.marks = !!(sense.outline || sense.blips);
      this.constructor.faint = shows === "dimmed";
      this.constructor.colour = sense.colour;
      this.constructor.blips = !!sense.blips;
      return !!shows;
    }

    _testPoint(visionSource, mode, target, test) {
      const { id, sense } = this.inUse(visionSource);
      if (sense.echoes) {
        if (!this._testRange(visionSource, mode, target, test)) return false;
        return sightPictures(visionSource).some(part => part.shape.contains(test.point.x, test.point.y));
      }
      if (sense.walls !== "halve") return super._testPoint(visionSource, mode, target, test);
      if (!this._testRange(visionSource, mode, target, test) || !this._testAngle(visionSource, mode, target, test)) return false;
      return reachesThrough(visionSource, id, test.point);
    }

    _testLOS(visionSource, mode, target, test) {
      if (this.walls && !this.angle) return clearAllRound(DetectionMode, visionSource, test);
      return super._testLOS(visionSource, mode, target, test);
    }

    static getDetectionFilter() {
      if (this.sameKind === "given") return kinMark(null, true);
      if (this.sameKind) return this.blips ? blipMark(this.colour, false, true) : kinMark(this.marks ? sensedFilter(this.colour) : null);
      if (this.felt) return feltMark(this.felt, this.marks ? sensedFilter(this.colour) : null);
      if (!this.marks) return undefined;
      if (this.blips) return blipMark(this.colour);
      return sensedFilter(this.colour);
    }
  }
  const type = DetectionMode.DETECTION_TYPES?.OTHER;
  const mode = (id, label, sense) => new SenseDetectionMode({ id, label, tokenConfig: false, walls: sense.walls !== "ignore", angle: !!sense.forward, type });
  const modes = Object.fromEntries(Object.entries(SENSES).map(([id, sense]) => [id, mode(id, `ep2e.senses.${id}`, sense)]));
  modes[OWN] = mode(OWN, "ep2e.senses.custom", { walls: "block", forward: true });
  return modes;
}

/**
 * Whether a point lies in the picture of a sight a token of the user's own looks with.
 * @param {{x: Number, y: Number}} point - The point on the map
 * @returns {Boolean} True when it does
 */
function inOwnPicture(point) {
  return canvas.effects.visionSources.some(source => source.active && !source.object?.sightIsShared && sightPictures(source).some(part => part.shape.contains?.(point.x, point.y)));
}

/**
 * Whether sight shared through a tacnet leaves what it tests to the user's own sight: its own
 * token, and what has its middle in the picture of a sight of the user's own.
 * @param {Object} visionSource - The figure's vision source
 * @param {{object: Object, tests: {point: {x: Number, y: Number}}[]}} config - What is tested, and its test points
 * @returns {Boolean} True when the user's own sight decides
 */
export function yieldsToOwnSight(visionSource, config) {
  const token = visionSource.object;
  if (!token?.sightIsShared) return false;
  if (config?.object === token) return true;
  const point = config?.object?.center ?? config?.tests?.[0]?.point;
  return !!point && inOwnPicture(point);
}

/**
 * Whether a token that shares its sight through a tacnet shows to the user, and with which
 * mark. In the picture of a sight of the user's own that sight decides. Elsewhere the token
 * shows as it is, with an aura where the user's sight highlights it, however else it is found.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it shows
 */
export function sharedTokenShown(token) {
  const points = token.document.getVisibilityTestPoints();
  const found = canvas.visibility.testVisibility(points, { tolerance: 0, object: token });
  if (inOwnPicture(token.center)) return found;
  const config = { object: token, tests: points.map(point => ({ point })) };
  const highlighted = (found && token.detectionFilter?.aura && !token.detectionFilter.felt) || canvas.effects.visionSources.some(source => source.active && seesEmitting(source, config));
  marked.delete(token);
  perceived.delete(token);
  token.detectionFilter = highlighted ? kinMark() : null;
  return true;
}

// How wide the outline of a token's condition icons is, in pixels of the map.
export const ICON_OUTLINE = 2;

let iconFilter = null;

/**
 * The filter that outlines a token's condition icons in black while the user looks with a sight
 * whose picture is too light to tell them on: X-rays.
 * @returns {Object|null} The filter, null while no such sight is in view
 */
export function iconOutline() {
  if (!canvas.effects.visionSources.some(source => source.active && lookingWith(source.object)?.look === "radiograph")) return null;
  if (!iconFilter) {
    iconFilter = foundry.canvas.rendering.filters.OutlineOverlayFilter.create({ outlineColor: [0, 0, 0, 1], knockout: false, wave: false });
    iconFilter.thickness = ICON_OUTLINE;
    iconFilter.animated = false;
  }
  return iconFilter;
}

let feeling = false;

/**
 * The colour of a sense of a figure's that finds a token one of its sights shows as it is. The
 * token's mark then knows how the sense's aura is drawn; everything else the sight's test left
 * stays as it was.
 * @param {Object} visionSource - The figure's vision source
 * @param {{object: Object, tests: Object[]}} config - The token and its test points
 * @param {Boolean} [outlined] - Whether the sight's test has just marked the token
 * @returns {Number[]|null} RGB, null when no sense finds it
 */
function feltColour(visionSource, config, outlined = false) {
  const token = config?.object;
  if (!(token instanceof foundry.canvas.placeables.Token)) return null;
  const actor = visionSource.object?.actor;
  if (!outlined) marked.delete(token);
  const [mark, level] = [marked.get(token), perceived.get(token)];
  const asked = new Set();
  let colour = null;
  feeling = true;
  try {
    for (const id of Object.keys(sensesInUse(actorSenses(actor), null, actor))) {
      const mode = CONFIG.Canvas.detectionModes[SENSES[id] ? id : OWN];
      if (!mode || asked.has(mode) || colour) continue;
      asked.add(mode);
      const kept = { sameKind: mode.constructor.sameKind, marks: mode.constructor.marks, blips: mode.constructor.blips, faint: mode.constructor.faint, colour: mode.constructor.colour };
      if (mode.testVisibility(visionSource, { enabled: true, range: 0 }, config) && mode.constructor.blips && !mode.constructor.sameKind) colour = mode.constructor.colour;
      Object.assign(mode.constructor, kept);
    }
  } finally {
    feeling = false;
  }
  const sensed = marked.get(token);
  if (mark) marked.set(token, colour ? { ...mark, felt: { mist: !!sensed?.mist, flickers: !!sensed?.flickers } } : mark);
  else if (!colour) marked.delete(token);
  if (level === undefined) perceived.delete(token);
  else perceived.set(token, level);
  return colour;
}

/**
 * The detection mode of plain sight: off while another sight looks, and blind to who is hidden
 * from sight. Who it sees and a sense finds as well gets that sense's aura.
 * @param {Object} mode - Foundry's light perception mode
 * @returns {Object} The mode in its place
 */
function plainSightMode(mode) {
  class PlainSightDetectionMode extends mode.constructor {
    testVisibility(visionSource, listed, config) {
      if (yieldsToOwnSight(visionSource, config)) return false;
      if (!seesPlainly(visionSource.object)) return shownBySight(visionSource, config);
      const reach = enhancedRange(visionSource.object?.actor);
      const seen = super.testVisibility(visionSource, reach > SIGHT.far ? { ...listed, range: reach } : listed, config);
      if (seen && seesEmitting(visionSource, config)) {
        marked.delete(config.object);
        config.object.detectionFilter = kinMark();
      } else if (seen) {
        const colour = feltColour(visionSource, config);
        if (colour) config.object.detectionFilter = feltMark(colour);
      }
      return seen;
    }

    _canDetect(visionSource, target, level) {
      return super._canDetect(visionSource, target, level) && !hiddenFrom(target?.actor, SIGHT_SENSE);
    }
  }
  return new PlainSightDetectionMode(mode.toObject());
}

/**
 * The detection mode for tokens a state of the viewer highlights and nothing else finds: an
 * aura in place of the token.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The mode
 */
function emissionsMode(DetectionMode) {
  class EmissionsDetectionMode extends DetectionMode {
    static getDetectionFilter() {
      return kinMark(null, true);
    }

    testVisibility(visionSource, mode, config) {
      if (!seesEmitting(visionSource, config)) return false;
      marked.set(config.object, { shown: 1 });
      return true;
    }
  }
  return new EmissionsDetectionMode({ id: EMISSIONS, label: "ep2e.senses.emissions", tokenConfig: false, angle: true, walls: true });
}

/**
 * Whether something that is no token, a door control for one, lies on ground the source's
 * sight or hearing shows.
 * @param {Object} source - The token's vision source
 * @param {{object: Object, tests: {point: {x: Number, y: Number}}[]}} config - What is tested, and its test points
 * @returns {Boolean} True when one of the points lies on such ground
 */
function shownBySight(source, config) {
  const Token = foundry.canvas.placeables?.Token;
  if (!config?.tests?.length || !source.los || (Token && config.object instanceof Token)) return false;
  const shapes = sightPictures(source).map(part => part.shape);
  if (hearsAround(source.object)) shapes.push(farShapes(source).around);
  return config.tests.some(test => shapes.some(shape => shape.contains?.(test.point.x, test.point.y)));
}

/**
 * Whether an effect gives a sense, hides from one, or makes a body run a cyberbrain.
 * @param {Object} effect - The effect
 * @returns {Boolean} True when one of its changes does
 */
const touchesSenses = effect => Array.from(effect?.changes ?? effect?.system?.changes ?? []).some(change => change.key?.startsWith(SENSE_KEY) || change.key?.startsWith(HIDDEN_KEY) || change.key === CYBERBRAIN_MARKER);

/**
 * Sets up every token's sight anew, at once and not with the next frame.
 * @param {Boolean} [lamps] - Whether the lamps are set up anew as well: who has sight may have changed
 * @returns {void}
 */
export function seeAnew(lamps = false) {
  if (!canvas?.ready) return;
  for (const token of canvas.tokens.placeables) {
    if (lamps === true) token.initializeLightSource();
    token.initializeVisionSource();
  }
  canvas.perception.update({ initializeVisionModes: true, refreshVision: true, refreshLighting: true });
  canvas.perception.applyRenderFlags();
}

/**
 * What a new scene gets so that sight works in it: daylight that goes out once the scene is set
 * darker than dusk. What its data already decides stays.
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
 * What an existing scene with token vision still needs so that sight works in it as in a new one:
 * daylight that goes out once the scene is set darker than dusk.
 * @param {Scene} scene - The scene
 * @returns {Object|null} The changes to make, null when it needs none
 */
export function sceneSightChanges(scene) {
  if (!scene?.tokenVision) return null;
  const light = scene.environment?.globalLight ?? {};
  const changes = {};
  if (light.enabled !== true) changes[GLOBAL_LIGHT] = true;
  if (light.darkness?.max !== DUSK) changes[GLOBAL_LIGHT_ENDS] = DUSK;
  return Object.keys(changes).length ? changes : null;
}

const shapes = new WeakMap();

/**
 * What a source sees beyond clear sight: its line of sight up to far sight, and its hearing all
 * round. Cached until the source changes.
 * @param {Object} source - The token's vision source
 * @returns {{far: Object, around: Object}} The two shapes
 */
export function farShapes(source) {
  const cached = shapes.get(source);
  if (cached?.stamp === source.updateId) return cached;
  const token = source.object;
  const los = source.los;
  const reach = token.getLightRadius(plainFar(token.actor));
  const far = reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach));
  const config = { ...source._getPolygonConfiguration(), angle: 360, radius: token.getLightRadius(SIGHT.awareness) };
  const heard = CONFIG.Canvas.polygonBackends.sound.create(source.origin, { ...config, type: "sound" });
  const around = CONFIG.Canvas.polygonBackends.sight.create(source.origin, { ...config, boundaryShapes: [heard] });
  const entry = { stamp: source.updateId, far, around };
  shapes.set(source, entry);
  return entry;
}

const pictures = new WeakMap();

/**
 * Whether anyone looking sees the ground at a point right now.
 * @param {{x: Number, y: Number, elevation: Number}} point - The point on the map
 * @returns {Boolean} True when the map shows that ground as seen
 */
export function groundSeen(point) {
  let lit;
  const inLight = () => (lit ??= !!canvas.effects.testInsideLight(point));
  return canvas.effects.visionSources.some(source => {
    if (!source.active || !source.los || !source.object?.getLightRadius) return false;
    if (sightPictures(source).some(part => part.shape.contains?.(point.x, point.y))) return true;
    const { far, around } = farShapes(source);
    const ahead = viewedSight(source.object) === NORMAL && far.contains?.(point.x, point.y);
    const beside = hearsAround(source.object) && daylight() && around.contains?.(point.x, point.y);
    return !!(ahead || beside) && inLight();
  });
}

/**
 * What a source shows of the map by the sight it looks with in place of plain sight. Plain
 * sight has no picture. Cached until the source, the sight or the bodies in its way change.
 * @param {Object} source - The token's vision source
 * @returns {{id: String, look: String, plain: Boolean, depth: Boolean, shape: Object, reach: Number, sharp: Number, fade: Number, stopped: Boolean[], passed: Number[][], bodies: String}[]} The parts of the picture. reach, sharp and fade in pixels; stopped and passed per outline point as reachEnds; bodies tells the places of the bodies that shape it
 */
export function sightPictures(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.los || source.isBlinded) return [];
  const id = viewedSight(token);
  if (id === NORMAL) return [];
  const metres = senseRange(token, id);
  const sense = lookingWith(token);
  const reached = sense.walls === "halve" ? sightBodies(source, id) : null;
  const clear = sharpRange(token, id);
  const stamp = `${source.updateId}|${id}:${metres}:${clear}${reached ? `|${reached.stamp}` : ""}`;
  const cached = pictures.get(source);
  if (cached?.stamp === stamp) return cached.parts;
  const passage = SIGHT.passage * canvas.dimensions.distancePixels;
  const sharp = sense.plain ? Infinity : token.getLightRadius(clear);
  const part = (shape, reach, hard = false) => ({ id, look: sense.look, plain: !!sense.plain, depth: sense.walls === "halve", shape, reach, sharp: Math.min(sharp, reach), fade: hard ? 0 : Math.min(passage, reach / 2) });
  const allRound = radius => CONFIG.Canvas.polygonBackends.sight.create(source.origin, { ...source._getPolygonConfiguration(), angle: 360, radius });
  const reach = token.getLightRadius(metres);
  const los = source.los;
  const forward = () => (reach >= los.config.radius ? los : los.applyConstraint(new PIXI.Circle(source.x, source.y, reach)));
  const through = () => {
    const { points, stopped, passed } = groundThrough(source, id, reached?.bodies);
    return { ...part(new PIXI.Polygon(points), reach), stopped, passed, bodies: reached?.stamp };
  };
  const shapes = () => (sense.echoes ? roomShapes(source, reach) : [sense.forward ? forward() : allRound(reach)]);
  const parts = sense.walls === "halve" ? [through()] : shapes().map(shape => part(shape, reach));
  if (sense.forward) {
    const own = token.externalRadius;
    parts.push(part(new PIXI.Circle(source.x, source.y, own).toPolygon(), own, true));
  }
  pictures.set(source, { stamp, parts });
  return parts;
}

const reaching = new WeakMap();

/**
 * The bodies a source reaches with a sight or sense that bodies stop. A nearer body hides who
 * stands behind it; a token hidden from the players stops nothing. Cached until the source, the
 * sense or one of the tokens changes.
 * @param {Object} source - The token's vision source
 * @param {String} [id] - The sight or sense; by default the sight the token looks with
 * @returns {{stamp: String, frame: Number, update: Number, tokens: Set<Object>, given: Set<Object>, bodies: {token: Object, x: Number, y: Number, radius: Number, away: Number, turn: Number}[]}|null} The tokens reached, those that only give themselves away, and each body with its place; null where no body stops the sense
 */
export function sightBodies(source, id = viewedSight(source.object)) {
  const token = source.object;
  const sense = senseOf(token?.actor, id);
  if (!sense?.shadows || !(senseRange(token, id) > 0) || !source.los || source.isBlinded) return null;
  const frame = canvas.app.ticker.lastTime;
  if (!reaching.has(source)) reaching.set(source, new Map());
  const cached = reaching.get(source).get(id);
  if (cached?.frame === frame) return cached;
  const outline = sense.walls === "halve" ? groundThrough(source, id).points : null;
  const shape = outline ? null : sightPictures(source)[0].shape;
  const standing = [];
  const stops = other => !sense.bodies?.length || sense.bodies.includes(targetKinds(other.actor)[0]);
  for (const other of canvas.tokens.placeables) {
    if (other === token || other.document.hidden) continue;
    const given = !shownTo(id, source, other);
    if (given && !givesAway(other, [sense.effect ?? id])) continue;
    const { x, y } = other.center;
    if (!(outline ? outlineHolds(outline, x, y) : shape.contains(x, y))) continue;
    standing.push({ token: other, x, y, radius: other.externalRadius, away: Math.hypot(x - source.x, y - source.y), turn: Math.atan2(y - source.y, x - source.x), stops: !given && stops(other), given });
  }
  const stamp = `${source.updateId}|${id}:${senseRange(token, id)}|${standing.map(body => `${body.token.id}:${body.x}:${body.y}:${body.radius}:${body.given ? 2 : body.stops ? 1 : 0}`).join("|")}`;
  if (cached?.stamp === stamp) {
    cached.frame = frame;
    return cached;
  }
  const reached = reachedByRays(standing, Math.PI * 2 / SCAN.rays);
  const within = standing.filter((body, index) => reached[index]);
  const reachedAs = given => new Set(within.filter(body => body.given === given).map(body => body.token));
  const found = { stamp, frame, update: source.updateId, tokens: reachedAs(false), given: reachedAs(true), bodies: within.filter(body => body.stops) };
  reaching.get(source).set(id, found);
  if (cached?.update === source.updateId) canvas.perception.update({ refreshVision: true });
  return found;
}

const scans = new WeakMap();

/**
 * What a source finds that scans with points of light. Cached until the source, the sight or a
 * token on its ground changes.
 * @param {Object} source - The token's vision source
 * @returns {{stamp: String, reach: Number, tokens: Set<Object>, ends: Float32Array, hits: Uint8Array}|null} The tokens reached, the reach in pixels, and per ray (two per point of a ring) how far it gets and what stops it; null for a source that does not scan
 */
export function sightScan(source) {
  const token = source.object;
  if (lookingWith(token)?.look !== "points") return null;
  const reached = sightBodies(source);
  if (!reached) return null;
  const cached = scans.get(source);
  if (cached?.stamp === reached.stamp) return cached;
  const picture = sightPictures(source)[0];
  const { rect, sceneRect } = canvas.dimensions;
  const rays = scanRays(picture.shape.points, source, { count: SCAN.rays * 2, reach: picture.reach, own: token.externalRadius, bodies: reached.bodies, rims: [rect, sceneRect] });
  const scan = { stamp: reached.stamp, reach: picture.reach, tokens: reached.tokens, ...rays };
  scans.set(source, scan);
  return scan;
}

/**
 * Draws what lies beyond clear sight into the visibility masks: far sight and hearing for plain
 * sight, the picture for another sight. None of it is kept as seen, except the clear range of
 * low light.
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
  const day = daylight();
  for (const source of canvas.effects.visionSources) {
    if (!source.hasActiveLayer || source.isBlinded || !(source.lightRadius > 0) || !source.los || !source.object?.getLightRadius) continue;
    const looking = viewedSight(source.object);
    if (looking === NORMAL) draw(farShapes(source).far, mask.preview, mask.surfaceExposure);
    if (day && hearsAround(source.object)) draw(farShapes(source).around, mask.preview, mask.surfaceExposure);
    if (looking === NORMAL) continue;
    if (lookingWith(source.object).plain && !source.isPreview) draw(source.light, sight, sight.surfaceExposure);
    for (const picture of sightPictures(source)) draw(picture.shape, sight.preview, sight.surfaceExposure);
    keepSensed(source);
  }
  if (rim && visibility.surfaceExposure) visibility.surfaceExposure.visible = true;
}

const kept = new WeakMap();
let touched = null;

/**
 * Writes the ground a sketching sight touches into what the map keeps: weaker than ground seen
 * and never over it.
 * @param {Object} source - The token's vision source
 * @returns {void}
 */
function keepSensed(source) {
  if (source.isPreview) return;
  const parts = sightPictures(source).filter(part => sketches(part.look));
  const stamp = `${source.updateId}|${parts.map(part => part.bodies ?? "").join()}`;
  const fog = canvas.fog;
  if (kept.get(source) === stamp || !parts.length || !fog?.fogExploration || !fog.tokenVision) return;
  const texture = fog.sprite?.texture;
  if (!(texture instanceof PIXI.RenderTexture) || !texture.valid) return;
  kept.set(source, stamp);
  if (!touched || touched.destroyed) {
    touched = new PIXI.Graphics();
    touched.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
  }
  touched.clear().beginFill(SENSED_FILL);
  for (const part of parts) touched.drawShape(fullShape(source, part));
  touched.endFill();
  const { sceneX, sceneY } = canvas.dimensions;
  canvas.app.renderer.render(touched, { renderTexture: texture, clear: false, transform: new PIXI.Matrix(1, 0, 0, 1, -sceneX, -sceneY) });
}

/**
 * Puts the switch for a shielded wall into a wall's configuration.
 * @param {Object} app - The wall configuration
 * @param {HTMLElement} html - Its element
 * @returns {void}
 */
function shieldSwitch(app, html) {
  const name = `flags.eclipsephase.${SHIELDED_FLAG}`;
  if (html.querySelector(`input[name="${name}"]`)) return;
  const group = document.createElement("div");
  group.className = "form-group";
  const label = group.appendChild(document.createElement("label"));
  label.textContent = game.i18n.localize("ep2e.senses.shielded.label");
  const fields = group.appendChild(document.createElement("div"));
  fields.className = "form-fields";
  const input = fields.appendChild(document.createElement("input"));
  Object.assign(input, { type: "checkbox", name, id: `${app.id}-ep-shielded`, checked: !!app.document.flags?.eclipsephase?.[SHIELDED_FLAG] });
  label.htmlFor = input.id;
  const hint = group.appendChild(document.createElement("p"));
  hint.className = "hint";
  hint.textContent = game.i18n.localize("ep2e.senses.shielded.hint");
  html.querySelector("fieldset").appendChild(group);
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
 * Registers sight by the rules: the detection modes, the drawing of far sight and pictures,
 * lamps that follow daylight, the switch for shielded walls, daylight in new scenes.
 * @returns {void}
 */
export function registerRuleSight() {
  const DetectionMode = foundry.canvas?.perception?.DetectionMode;
  if (DetectionMode) {
    const modes = CONFIG.Canvas.detectionModes;
    modes[AWARENESS] = awarenessMode(DetectionMode);
    Object.assign(modes, senseModes(DetectionMode));
    if (modes.lightPerception) modes.lightPerception = plainSightMode(modes.lightPerception);
    modes[EMISSIONS] = emissionsMode(DetectionMode);
  }
  const refresh = foundry.utils.debounce(() => seeAnew(true), 50);
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (touchesSenses(effect)) refresh(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => { if (Array.from(item.effects ?? []).some(touchesSenses)) refresh(); });
  Hooks.on("updateToken", (token, changes) => {
    const flags = changes.flags?.eclipsephase ?? {};
    if (SIGHT_FLAG in flags) seeAnew();
    if (LAMP_FLAG in flags) token.object?.initializeLightSource();
  });
  Hooks.on("updateWall", (wall, changes) => { if (SHIELDED_FLAG in (changes.flags?.eclipsephase ?? {})) refresh(); });
  Hooks.on("updateActor", (actor, changes) => { if (changes.system && "activeMorph" in changes.system) refresh(); });
  Hooks.on("renderWallConfig", shieldSwitch);
  Hooks.on("visibilityRefresh", drawFarSight);
  Hooks.on("lightingRefresh", followDaylight);
  Hooks.on("canvasTearDown", () => { lit = null; });
  Hooks.on("preCreateScene", (scene, data) => {
    const defaults = sceneSightDefaults(data);
    if (defaults) scene.updateSource(defaults);
  });
}
