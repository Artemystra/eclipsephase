import { CYBERBRAIN_MARKER, targetKinds } from "../common/morp-functions.js";

// What a figure sees and hears on the map: how far, how wide, what of it stays known, and the lamp
// it carries in the dark.

/**
 * How far and how wide a figure sees, in metres and degrees. Game values for maps, not the book's
 * table of kilometres.
 * - angle: the field of view, forward
 * - clear: seen sharp and kept on the map, where there is light
 * - far: seen blurred beyond that, and not kept
 * - awareness: how far a figure hears all round, walls stop it
 * - passage: how wide the passage from sharp to blurred is
 * - edge: over how many degrees the field of view fades out at either side
 * - band: how wide that fading is at least, close to the figure where the degrees span next to nothing
 * - rim: over how many metres awareness fades out before its end
 * - glow: over what part of a light's reach its warmth shows to a sight that sees warmth
 * - beam: how far past the token that carries it the warmth of such a light shows
 */
export const SIGHT = Object.freeze({ angle: 180, clear: 30, far: 100, awareness: 10, passage: 4, edge: 8, band: 1, rim: 2, glow: 1 / 6, beam: 1 });

export const AWARENESS = "awareness";

// The detection mode for who gives itself away to a state of the figure and to nothing else.
export const EMISSIONS = "emissions";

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
 * - extra: how much further a sight's picture goes on past that, in metres: there it shows the map
 *   blurred and keeps nothing of it, and it still recognises others
 * - walls: "block" stops at walls, "halve" loses half of what is left of its reach at every wall it
 *   crosses, "ignore" passes them; the picture of a sight that halves tells what lies behind walls
 *   from what lies before them: darker with every wall between
 * - free: how many walls a sense that halves crosses before the first one halves it
 * - echoes: it works by sound: what stops sound stops it, glass as well, and it follows the ground
 *   round corners as far as that is open to where the figure stands
 * - targets: whom a sense recognises at all: "living" finds living bodies and "electric" finds
 *   machines; a living body that runs a cyberbrain is dimmed for both
 * - forward: it works through the eyes, so it follows the field of view and fails when blinded
 * - findsInvisible: it recognises who is invisible
 * - needs: what the figure must have as well to use it, each a sight, a sense or a state such as
 *   enhanced vision
 * - look: how a sight draws the map as far as it reaches; "points" is a scan with points of light,
 *   "material" a scan of what things are made of, "radiograph" a picture of hard edges alone,
 *   "sweep" a vague picture a turning wiper lights up, "pulse" a sketch of outlines that a pulse
 *   running outward from the figure lights up
 * - shadows: bodies stop it: it recognises only whom it reaches past the bodies that stand before
 *   them, and shows nothing of what lies behind a body
 * - bodies: the kinds of body that stop it where bodies do; every body where none is named
 * - highlightedBy: who uses it gives itself away to everybody who uses one of the sights or senses
 *   named, or has one of the states named: they see an aura around it
 * - plain: the sight is plain sight that needs no light: clear as far as its range and far as far
 *   as its extra range, and what it sees clearly stays known on the map
 * - outline: whom it recognises is drawn as an outline over the map
 * - blips: whom it recognises is drawn as a blip in place of the token: a mark that something is
 *   there, not what
 * - faintly: the bodies it recognises only faintly, with a weak blip: "living"
 * - flickers: its blips flicker like static
 * - waves: its blips are waves that run outward from their middle, in the colours named
 * - fades: a sense shows whom it recognises more weakly towards the end of its reach
 * - colour: the colour of that outline or blip, white where none is named
 * - names: whom it recognises within the range of clear sight shows name and bars
 * - hides: the sense a figure must be hidden from to escape it, where that is not the sense itself
 *
 * These are the system's. An effect on a figure can configure one of them differently, or describe
 * a sight or sense under a name of its own, see configured.
 */
/**
 * How a sight that sweeps shows what it finds: a wiper turns round the figure at an even pace,
 * clockwise from straight up. What it has just passed shows at its brightest and clearest and
 * fades from then on, never to nothing, until the wiper comes round again.
 * - turn: how long the wiper takes all round, in seconds
 * - from: the direction it starts from, in radians
 * - lead: the part of a turn over which a place lights up before the wiper reaches it
 * - beam: the light of the wiper itself, a bright wedge right behind it whatever the map shows
 *   there: how fast it fades, and how strong it is at the wiper
 * - ground: how the map fades behind the wiper: how fast, the least that is left of it and the
 *   most it shows
 * - clear: how the map shows its details right behind the wiper: how fast it loses them, and how
 *   strongly its outlines show at the wiper
 * - walls: the same as ground for walls
 * - blips: the same for whom the sight recognises
 * - faint: the same for whom it recognises only faintly
 * - flash: how a blip looks right behind the wiper, before it settles into its usual look: its
 *   colour, the radius of its spot and the strength of its glow as BLIP has them, and in how many
 *   steps it settles
 */
export const SWEEP = Object.freeze({
  turn: 4, from: -Math.PI / 2, lead: 0.012,
  beam: Object.freeze({ fades: 18, most: 0.5 }),
  ground: Object.freeze({ fades: 6, least: 0.05, most: 1 }),
  clear: Object.freeze({ fades: 8, lines: 0.9 }),
  walls: Object.freeze({ fades: 3.5, least: 0.1, most: 1 }),
  blips: Object.freeze({ fades: 3.5, least: 0.3, most: 1 }),
  faint: Object.freeze({ fades: 3.5, least: 0.05, most: 0.6 }),
  flash: Object.freeze({ colour: Object.freeze([1, 0.14, 0.1]), spot: 0.75, shine: 0.9, steps: 8 })
});

/**
 * How a sight that pulses shows what it finds: again and again a pulse runs outward from the figure
 * to the end of the sight's reach. What it has just passed shows at its brightest and in every
 * detail; from then on it fades, never to nothing, and loses its details until the next pulse.
 * - every: how long it takes from one pulse to the next, in seconds
 * - travel: the part of that time a pulse takes to the end of the reach
 * - lead: the part of that time over which a place lights up before the pulse reaches it
 * - colour: the colour of the map in its picture and of the pulse's own light: red, green and blue
 * - lines: the colour of the walls and of the outline of whom the sight recognises, nearly white
 * - ring: the light of the pulse itself, a bright ring right behind it whatever the map shows
 *   there: how fast it fades, and how strong it is at the pulse
 * - ground: how the map fades behind the pulse: how fast, the least that is left of it and the
 *   most it shows
 * - blur: how the map loses its details behind the pulse: how far apart it is read for its
 *   outlines right behind the pulse and at the last, in pixels of the view, and over what part of
 *   the time between two pulses it gets there
 * - walls: how walls fade
 * - marks: how the outline of whom the sight recognises fades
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
 * How a blip looks, the mark of a token a sight or sense recognises without telling what it is: a
 * bright spot in the token's middle with a glow around it, measured in the radius of the token.
 * - spot: the radius of the spot
 * - glow: how far the glow around it reaches
 * - shine: how strong the glow is at the spot
 * - faint: how strong the blip of a body is that is recognised only faintly, where no wiper says so
 * - full: how many times larger the blip of a body is that is recognised in full
 * - size: how many pixels wide the picture of a blip is
 */
export const BLIP = Object.freeze({ spot: 0.45, glow: 1.1, shine: 0.45, faint: 0.5, full: 1.5, size: 128 });

/**
 * How a blip flickers like static: from one moment to the next its strength jumps, and the grain
 * of its picture changes.
 * - every: how long a moment lasts, in seconds
 * - least: the least that is left of the blip's strength in a moment
 * - grain: how much of its light the darkest speck of the grain loses
 * - speck: how many pixels of the blip's picture a speck is wide
 * - frames: how many pictures of the grain there are
 */
export const FLICKER = Object.freeze({ every: 0.11, least: 0.6, grain: 0.35, speck: 2, frames: 4 });

/**
 * How a blip looks that is made of waves: rings that start in its middle and run outward at an
 * even pace, bright in the one colour at first, then the other, fading out altogether by its rim.
 * - rings: how many waves show at a time
 * - every: how long it takes from one wave to the next, in seconds
 * - sharp: how narrow a wave is; 1 is a plain swell
 * - frames: how many pictures the way from one wave to the next is drawn in
 * - colours: by name, the colour of a wave where it starts and its colour further out, each red,
 *   green and blue: "ego" for whom ego sense recognises, "heard" for whom a figure only hears,
 *   "kin" for who uses the same kind of sight or sense as the one that recognises them. Waves
 *   with a `from` start that part of the way out from the middle and leave the middle empty: an
 *   aura around a figure, whose rim lies where they start; `rings` is how many of them show.
 */
export const WAVES = Object.freeze({
  rings: 3.5, every: 1.6, sharp: 2, frames: 32,
  colours: Object.freeze({
    ego: Object.freeze({ inner: Object.freeze([1, 0.3, 0.85]), outer: Object.freeze([0.45, 0.2, 0.95]) }),
    heard: Object.freeze({ inner: Object.freeze([1, 1, 1]), outer: Object.freeze([0.5, 0.5, 0.5]) }),
    kin: Object.freeze({ inner: Object.freeze([1, 1, 1]), outer: Object.freeze([1, 1, 1]), from: 0.6, rings: 2 })
  })
});

// Enhanced vision is a state of its own: it gives no sight, and some sights need it.
export const ENHANCED_VISION = "enhancedVision";
const ENHANCED = Object.freeze([ENHANCED_VISION]);

// A body is shown by the first of these that recognises it: ego sense comes before electrical sense.
export const SENSES = Object.freeze({
  lowLight: Object.freeze({ kind: "sight", range: 30, extra: 70, walls: "block", forward: true, findsInvisible: false, look: "lowLight", plain: true, hides: SIGHT_SENSE }),
  infrared: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "infrared", names: true }),
  lidar: Object.freeze({ kind: "sight", range: 100, walls: "block", forward: true, findsInvisible: false, look: "points", shadows: true, highlightedBy: Object.freeze(["lidar", ENHANCED_VISION]) }),
  tRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", forward: true, findsInvisible: false, needs: ENHANCED, look: "material", shadows: true, highlightedBy: Object.freeze(["tRay", ENHANCED_VISION]), outline: true, colour: Object.freeze([0.75, 1, 0.97]) }),
  xRay: Object.freeze({ kind: "sight", range: 20, walls: "halve", free: 1, forward: true, findsInvisible: true, needs: ENHANCED, look: "radiograph", highlightedBy: Object.freeze(["xRay"]), outline: true }),
  radar: Object.freeze({ kind: "sight", range: 100, walls: "halve", forward: false, findsInvisible: true, look: "sweep", highlightedBy: Object.freeze(["radar"]), blips: true, faintly: "living", colour: Object.freeze([1, 0.5, 0.45]) }),
  sonar: Object.freeze({ kind: "sight", range: 20, walls: "block", echoes: true, forward: false, findsInvisible: true, look: "pulse", highlightedBy: Object.freeze(["sonar"]), outline: true, colour: PULSE.lines }),
  egoSense: Object.freeze({ kind: "sense", range: 10, walls: "ignore", forward: false, findsInvisible: true, blips: true, waves: "ego", fades: true, colour: WAVES.colours.ego.inner, targets: "living" }),
  electricalSense: Object.freeze({ kind: "sense", range: 5, walls: "halve", forward: false, findsInvisible: true, blips: true, flickers: true, fades: true, colour: Object.freeze([1, 0.75, 0.2]), targets: "electric" })
});

// All-round sight sees behind the figure as well, whatever sight it looks with.
export const ALL_ROUND = "vision360";

/**
 * How a sight that scans with points of light lays them out: on rings round the figure, along rays
 * that lie evenly apart, every other ring half a step aside. The further out, the further apart
 * the points of a ring lie, and the rings as well.
 * - rays: how many rays a ring has all round; 314 put its points 2 m apart at 100 m
 * - dot: the radius of a point, in metres
 */
export const SCAN = Object.freeze({ rays: 314, dot: 0.15 });

/**
 * Whether a look feels out what is there, as a sketch, as a scan with points of light, as a scan
 * of what things are made of, as a radiograph or as a sweep: such a sight shows walls as lines,
 * and the map keeps the ground it touches only vaguely.
 * @param {String} look - The look
 * @returns {Boolean} True when it does
 */
const sketches = look => look === "pulse" || look === "points" || look === "material" || look === "radiograph" || look === "sweep";

// The kinds of body that live, and those that are machines.
const LIVING = Object.freeze(["biomorph", "animal"]);
const MACHINES = Object.freeze(["synthmorph", "bot", "vehicle"]);

// The kinds of body that can stand in the way of a sight.
export const BODY_KINDS = Object.freeze([...LIVING, ...MACHINES]);

// The wall flag that stops every sense that otherwise loses only half its reach at a wall.
export const SHIELDED_FLAG = "shielded";

// Walls closer together than this, in metres, count as one wall: its two faces, or a corner.
const WALL_DEPTH = 1;

// How far apart, in degrees, the lines lie along which a sense's reach through walls is worked out.
const FAN_STEP = 3;

// How many straight stretches stand for the far side of a body that stops a sight.
const BODY_STEPS = 8;

// How far past a corner, in metres, an echo is taken to turn round it, how wide the way past the
// corner must be for it, and how many corners one sight follows at most.
const ECHO_STEP = 0.5;
const ECHO_WAY = 0.25;
const ECHO_LIMIT = 12;

// How strongly the map keeps ground that a sketching sight touched: less than ground seen, so it
// stays known only vaguely.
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

// What a configuration says of a sight or sense beside its effect. Whether it is a sight or a sense
// is not among it: that follows from the effect.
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
 * The sight or sense a configuration describes, as an effect on a figure wrote it. Its effect is
 * that of one of the system's: it draws the map and shows whom it recognises as that one does, and
 * who is hidden from that one escapes it. How far it reaches, what stops it, whom it finds and what
 * it needs are as the configuration says, and as the system's has it where it says nothing.
 * Only a sight has an extra range.
 * @param {*} data - The value as the effect wrote it: effect (one of the system's sights and senses), label, range, extra, needs, highlightedBy, bodies, and any of forward, walls, free, shadows, echoes, findsInvisible, targets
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
 * What a sight or sense of an actor is like: as its configuration on the actor describes it, one of
 * the system's otherwise.
 * @param {Actor} actor - The actor
 * @param {String} id - The sight or sense
 * @returns {Object|null} The sight or sense, null where there is none by that name
 */
export function senseOf(actor, id) {
  return configured(actor?.system?.additionalSystems?.senses?.[id]) ?? SENSES[id] ?? null;
}

/**
 * The sights and senses an actor has, with how far each reaches at most, any extra range included:
 * the system's first, then those under a name of their own. A configuration says how far; without
 * one a sight or sense reaches as far as the effect that switched it on names, as far as usual
 * otherwise. One that needs something else is left out without it.
 * @param {Actor} actor - The actor
 * @returns {Object} Metres by sight or sense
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
 * What the sight is like that a token looks with in place of plain sight.
 * @param {Object} token - The token placeable
 * @returns {Object|null} The sight, null while the token looks with plain sight
 */
function lookingWith(token) {
  return senseOf(token?.actor, tokenSight(token));
}

/**
 * Whether a token looks with plain sight, be it the usual one or one that needs no light.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True unless another sight has taken its place
 */
export function seesPlainly(token) {
  const sight = lookingWith(token);
  return !sight || !!sight.plain;
}

/**
 * Whether a token notices what is around it without looking at it: it hears it. A sight that works
 * by echoes takes up the hearing.
 * @param {Object} token - The token
 * @returns {Boolean} True when it hears what is around it
 */
export function hearsAround(token) {
  return !lookingWith(token)?.echoes;
}

/**
 * What a token perceives with right now beyond plain sight: the sight it looks with, and the senses
 * that work beside it.
 * @param {Object} senses - Metres by sight or sense, as the actor has them
 * @param {String} [sight] - The sight the token looks with
 * @param {Actor} [actor] - The actor, where it has sights or senses of its own
 * @returns {Object} Metres by sight or sense in use
 */
export function sensesInUse(senses, sight, actor) {
  return Object.fromEntries(Object.entries(senses).filter(([id]) => senseOf(actor, id).kind === "sense" || id === sight));
}

/**
 * How far a token recognises others with a sight or sense right now.
 * @param {Object} token - The token placeable
 * @param {String} id - The sight or sense
 * @returns {Number} Metres, 0 while it does not use it
 */
export function senseRange(token, id) {
  return sensesInUse(actorSenses(token?.actor), tokenSight(token), token?.actor)[id] ?? 0;
}

/**
 * How far a token's sight shows the map sharp right now: as far as it reaches, and where it has an
 * extra range, as far as its range.
 * @param {Object} token - The token placeable
 * @param {String} id - The sight
 * @returns {Number} Metres, 0 while it does not use it
 */
export function sharpRange(token, id) {
  const reach = senseRange(token, id);
  const sense = senseOf(token?.actor, id);
  return sense?.extra > 0 ? Math.min(sense.range, reach) : reach;
}

/**
 * How far a token sees clearly by plain sight, be it the usual one or one that needs no light.
 * @param {Object} token - The token placeable
 * @returns {Number} Metres
 */
export function clearSight(token) {
  const id = tokenSight(token);
  return id === NORMAL ? SIGHT.clear : sharpRange(token, id);
}

/**
 * Whether a token gives itself away: it uses a sight or sense right now that one of these highlights.
 * @param {Object} token - The token placeable
 * @param {String[]} by - Sights and senses of the system, and states
 * @returns {Boolean} True when it does
 */
export function givesAway(token, by) {
  const actor = token?.actor;
  return Object.keys(sensesInUse(actorSenses(actor), tokenSight(token), actor)).some(id => senseOf(actor, id)?.highlightedBy?.some(entry => by.includes(entry)));
}

/**
 * The states a figure has that can highlight who uses a sight or sense.
 * @param {Actor} actor - The actor
 * @returns {String[]} The states
 */
const statesOf = actor => [ENHANCED_VISION, ALL_ROUND].filter(id => given(actor?.system?.additionalSystems?.senses?.[id]));

/**
 * Whether a figure sees a token give itself away to one of the figure's states. It sees that with
 * its eyes: in its line of sight as far as far sight goes, in the dark as well.
 * @param {Object} visionSource - The figure's vision source
 * @param {{object: Object, tests: {point: {x: Number, y: Number}}[]}} config - The token tested, and at which points
 * @returns {Boolean} True when it does
 */
function seesEmitting(visionSource, config) {
  const viewer = visionSource.object;
  if (!(config?.object instanceof foundry.canvas.placeables.Token) || visionSource.isBlinded || !visionSource.los) return false;
  const states = statesOf(viewer?.actor);
  if (!states.length || !givesAway(config.object, states)) return false;
  const reach = viewer.getLightRadius(SIGHT.far);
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
    if (kinds.includes("cyberbrain")) return "dimmed";
    return targets === "living" ? "full" : null;
  }
  return targets === "electric" && MACHINES.includes(kinds[0]) ? "full" : null;
}

/**
 * Whether a token's body is a machine. A machine gives off less warmth than a living body.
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
 * How a sense gets along a line that crosses walls: every wall takes half of what is left of its
 * reach, a shielded wall stops it. Walls no further apart than a wall is deep count as one.
 * @param {Number} range - How far it reaches without walls
 * @param {{at: Number, shielded: Boolean}[]} crossed - The walls on the line, in order
 * @param {{free: Number, depth: Number}} [options] - How many walls it crosses before one halves it, and how deep a wall is
 * @returns {{reach: Number, passed: Number[]}} How far it gets, and how far along the line each wall stands that it passes on the way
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
 * @param {Number} range - How far it reaches without walls
 * @param {{at: Number, shielded: Boolean}[]} crossed - The walls on the line, in order
 * @param {{free: Number, depth: Number}} [options] - As for the way along the line
 * @returns {Number} How far it gets
 */
export function reachThroughWalls(range, crossed, options) {
  return wayThroughWalls(range, crossed, options).reach;
}

/**
 * The ground a sense covers that loses reach at walls: from a point, along every line of its field as
 * far as it gets. Besides lines at even steps, one passes on either side of every wall's end, where
 * the reach jumps.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{radius: Number, angle: Number, rotation: Number}} field - Its reach without walls, how wide it is in degrees and which way a token faces that looks along it
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for a single line
 * @returns {Number[]} The outline, x and y in turn
 */
export function reachOutline(origin, field, walls, options) {
  return reachEnds(origin, field, walls, options).points;
}

/**
 * The same ground, with how each line gets to its end: where its reach runs out, or at a shielded
 * wall, and which walls it passes on the way.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{radius: Number, angle: Number, rotation: Number}} field - As for the outline
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for a single line
 * @returns {{points: Number[], stopped: Boolean[], passed: Number[][]}} The outline, x and y in turn; per point whether a shielded wall stops the sense there, and how far from the origin each wall stands that the line to it passes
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
 * @param {Number} turn - The direction of the line, in radians
 * @param {Number} radius - How far the sense reaches without walls
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls
 * @param {{free: Number, depth: Number}} [options] - As for the way along a line
 * @returns {{x: Number, y: Number, reach: Number, stopped: Boolean, passed: Number[]}} Where the line ends and how far from the origin, whether a shielded wall stops the sense there, and how far along the line each wall stands that it passes
 */
function lineEnd(origin, turn, radius, walls, options) {
  const x = Math.cos(turn);
  const y = Math.sin(turn);
  const crossed = wallsCrossed(origin, { x: origin.x + x * radius, y: origin.y + y * radius }, walls);
  const way = wayThroughWalls(radius, crossed, options);
  return { x: origin.x + x * way.reach, y: origin.y + y * way.reach, reach: way.reach, stopped: crossed.some(wall => wall.shielded && wall.at === way.reach), passed: way.passed };
}

/**
 * The far side of a body's round space, seen from a point outside it, as stretches that stop a sense
 * the way shielded walls do: the body itself lies before them, what lies behind it does not.
 * @param {{x: Number, y: Number}} origin - Where the sense sits
 * @param {{x: Number, y: Number, radius: Number}} body - The body's middle and the radius of its space
 * @returns {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} The stretches, none for a body the point lies in
 */
export function behindBody(origin, body) {
  const away = Math.hypot(body.x - origin.x, body.y - origin.y);
  if (!(away > body.radius)) return [];
  const turn = Math.atan2(body.y - origin.y, body.x - origin.x);
  // Seen from the body's middle: how far to either side of the way on from the point the lines lie that just touch the body.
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
 * How strongly a sight's picture shows a place on a line from its source: in full, and less and less
 * over the stretch before the end of its reach and before the end of the line, where the line ends
 * short of that reach and nothing stops the sight there.
 * @param {Number} away - How far the place lies from the source
 * @param {{reach: Number, fade: Number, end: Number, stopped: Boolean}} line - How far the sight reaches, over what stretch before an end it fades out, how far it gets along this line, and whether something stops it there
 * @returns {Number} From 0, not shown, to 1
 */
export function shownAlong(away, { reach, fade, end = reach, stopped = false }) {
  if (away > end) return 0;
  if (!(fade > 0)) return 1;
  const full = 1 - smooth((away - reach + fade) / fade);
  return stopped ? full : Math.min(full, smooth((end - away) / fade));
}

/**
 * How much of a place lies in a field of view: all of it inside, none outside, and less and less
 * over the last stretch towards either side, as the map draws it.
 * @param {{x: Number, y: Number}} to - The place, counted from where the source stands
 * @param {{facing: Number, half: Number, own: Number}} field - The way the source looks and half the width of its field in radians, and the radius of its own space
 * @param {Number} edge - The angle that last stretch takes up, in radians
 * @param {Number} band - How wide it is at least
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
 * Which way the wiper of a sweep points at a time.
 * @param {Number} time - The time, in milliseconds
 * @returns {Number} The direction in radians, growing clockwise as the map lies
 */
export function sweepTurn(time) {
  return SWEEP.from + (time / 1000 / SWEEP.turn % 1) * Math.PI * 2;
}

/**
 * How far behind the wiper of a sweep a direction lies.
 * @param {Number} turn - The direction, in radians
 * @param {Number} wiper - Which way the wiper points
 * @returns {Number} The part of a turn between them, from 0 to 1
 */
export function sweptAgo(turn, wiper) {
  const part = (wiper - turn) / (Math.PI * 2);
  return part - Math.floor(part);
}

/**
 * How long ago the pulse of a sight that pulses left the figure.
 * @param {Number} time - The time, in milliseconds
 * @returns {Number} The part of the time between two pulses, from 0 to 1
 */
export function pulsePhase(time) {
  return time / 1000 / PULSE.every % 1;
}

/**
 * How long ago a pulse passed a place.
 * @param {Number} share - How far the place lies from the figure, as a part of the sight's reach
 * @param {Number} phase - How long ago the pulse left the figure
 * @returns {Number} The part of the time between two pulses, from 0 to 1
 */
export function pulsedAgo(share, phase) {
  const part = phase - Math.min(share, 1) * PULSE.travel;
  return part - Math.floor(part);
}

/**
 * How brightly something shows that the wiper of a sweep or the pulse of a sight has passed, as the
 * map draws it: at its brightest right behind it, then fading, and at its brightest again as the
 * next one comes up to it.
 * @param {Number} ago - How long ago it was passed, as a part of a turn or of the time between two pulses
 * @param {{fades: Number, least: Number, most: Number}} kind - How fast it fades, the least that is left of it and the most it shows
 * @param {Number} lead - The part over which it lights up before it is passed again
 * @returns {Number} From the least to the most
 */
export function afterglow(ago, { fades, least, most }, lead) {
  return least + (most - least) * Math.max(Math.exp(-ago * fades), smooth((ago - 1 + lead) / lead));
}

/**
 * A number that looks drawn by chance, the same one for the same moment and seed.
 * @param {Number} moment - The moment, counted up
 * @param {Number} seed - What tells one thing from another
 * @returns {Number} From 0 to just below 1
 */
function chance(moment, seed) {
  const value = Math.sin(moment * 12.9898 + seed * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * How a blip that flickers shows at a time: how strongly, and with which picture of the grain. Both
 * stay as they are for a moment and jump with the next, differently from place to place.
 * @param {Number} time - The time, in milliseconds
 * @param {{x: Number, y: Number}} place - Where the blip's token stands
 * @returns {{strength: Number, frame: Number}} The part of its strength that is left, and which picture of the grain, counted from 0
 */
export function flicker(time, place) {
  const moment = Math.floor(time / 1000 / FLICKER.every);
  const seed = place.x * 0.013 + place.y * 0.029;
  return { strength: FLICKER.least + (1 - FLICKER.least) * chance(moment, seed), frame: Math.floor(chance(moment + 0.5, seed) * FLICKER.frames) };
}

// The looks that show what they find for a time: how long ago their light passed a place seen from a source, and how the marks of whom they recognise fade.
const TIMED = Object.freeze({
  sweep: Object.freeze({ ago: (source, at, time) => sweptAgo(Math.atan2(at.y - source.y, at.x - source.x), sweepTurn(time)), lead: SWEEP.lead, marks: SWEEP.blips, faint: SWEEP.faint, flash: SWEEP.flash }),
  pulse: Object.freeze({ ago: (source, at, time, reach) => pulsedAgo(Math.hypot(at.x - source.x, at.y - source.y) / reach, pulsePhase(time)), lead: PULSE.lead, marks: PULSE.marks })
});

const walled = new WeakMap();

/**
 * The walls around a sight source that stand in the way of sight or of sound, as far as a sense could
 * reach: no open doors, nothing that lets it pass at all, and no wall that lets it pass from the
 * source's side. Kept until the source changes.
 * @param {Object} source - The token's vision source
 * @param {Number} radius - How far the sense reaches, in pixels
 * @param {String} [stops] - What the walls stand in the way of: "sight" or "sound"
 * @param {Boolean} [sided] - False to take every such wall, whichever side the source stands on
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
 * The walls a sketching sight shows as lines: every wall around the source that stops sight or
 * movement, so no open door. Any other sight shows none. Kept until the source changes.
 * @param {Object} source - The token's vision source
 * @returns {{ax: Number, ay: Number, bx: Number, by: Number}[]} The walls
 */
export function wallLines(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.level) return [];
  const id = tokenSight(token);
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
 * Where an echo turns round corners: a line of sight ends along a line straight away from its origin
 * wherever the end of a wall hides the ground behind it, and from a little way along that line the
 * hidden ground is open to view. A wall seen edge-on lies along that line and hides nothing: the corner
 * is where the walls along the line end, and the echo is taken from the open stretch behind them. A
 * corner of a shielded wall throws nothing back, and neither does a crack between two walls: the line
 * of sight must be wide enough beside the line it ends along. A line of sight is taken from a whole
 * pixel, so the echo is one, and no wall may part it from the ground seen beside it.
 * @param {{x: Number, y: Number}} origin - Where the line of sight was taken from
 * @param {Number[]} points - Its outline, x and y in turn
 * @param {{ax: Number, ay: Number, bx: Number, by: Number, shielded: Boolean}[]} walls - The walls around
 * @param {{step: Number, way: Number, slack: Number}} measures - In pixels: how far past the corner the echo is taken from, how wide the line of sight must be there, and how far off points may lie and still count as on a line or as the same point
 * @returns {{x: Number, y: Number, corner: String, hidden: Number}[]} Where to look from next, the corner each belongs to and how long the open line behind it is, the longest first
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
 * The ground a sight covers that works by sound: what lies open to the source all round, and what
 * lies open from behind every corner an echo turns round, none of it further from the source than the
 * sight reaches. Walls count by what they do to sound, however near the source stands to them.
 * @param {Object} source - The token's vision source
 * @param {Number} reach - How far the sight reaches, in pixels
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
 * An outline round a source, pulled in towards it along every line from the source: by a stretch
 * where the outline is the end of a sight's reach, not at all where a wall stops the sight.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number} by - How far the outline is pulled in, in pixels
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
 * An outline round a source, held within a distance from it: whatever lies further out is taken in
 * to that distance along the line from the source.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} centre - Where the source stands
 * @param {Number} radius - The distance, in pixels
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
 * A part of a sight's picture as far as the map keeps it: where it shows at full strength, short
 * of where it fades out, and no further than it shows the map sharp.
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
 * How far rays get from a point inside an outline, each to where it leaves the outline.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {{x: Number, y: Number}} origin - Where the rays start
 * @param {Number} count - How many rays there are all round, evenly apart, the first along the x axis
 * @returns {Float32Array} Per ray the distance, 0 where the outline lies nowhere along it
 */
export function rayEnds(points, origin, count) {
  const ends = new Float32Array(count);
  const step = Math.PI * 2 / count;
  const total = points.length / 2;
  for (let index = 0; index < total; index++) {
    const next = (index + 1) % total;
    const [ax, ay, bx, by] = [points[index * 2] - origin.x, points[index * 2 + 1] - origin.y, points[next * 2] - origin.x, points[next * 2 + 1] - origin.y];
    // A stretch that leads straight away from the origin lies along a ray and ends none.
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
 * Which bodies the rays of a scan reach. A body takes up a stretch of the directions round the
 * source, and a nearer body that is reached hides what lies behind it. A body is reached where a
 * stretch of it stays open that is at least as wide as two rays lie apart: a narrower one falls
 * between the rays. A body that does not stop the scan hides nothing.
 * @param {{away: Number, turn: Number, radius: Number, stops: Boolean}[]} bodies - Per body how far its middle lies from the source, in which direction in radians, the radius of its space, and false where it does not stop the scan
 * @param {Number} step - The angle between two rays, in radians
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
    // A body that stands on the source itself hides nothing.
    if (away > radius && bodies[index].stops !== false) hiding.push({ turn, half });
  }
  return reached;
}

/**
 * What the rays of a scan find from a point inside an outline: how far each gets, and what stops
 * it: the outline short of the scan's reach, which is a wall, or the round space of a body before
 * that. An outline that ends at the rim of the map ends at no wall, and neither does one that ends
 * within the scanning figure's own space: a sight that looks forward covers that space behind the
 * figure as well, and no further.
 * @param {Number[]} points - The outline the scan covers, x and y in turn
 * @param {{x: Number, y: Number}} origin - Where the rays start
 * @param {Object} scan - What the scan is like
 * @param {Number} scan.count - How many rays there are all round, the first along the x axis
 * @param {Number} scan.reach - How far the scan reaches, in pixels
 * @param {Number} [scan.own] - The radius of the scanning figure's own space, in pixels
 * @param {{x: Number, y: Number, radius: Number}[]} [scan.bodies] - The bodies its rays reach
 * @param {{x: Number, y: Number, width: Number, height: Number}[]} [scan.rims] - The rims of the map
 * @returns {{ends: Float32Array, hits: Uint8Array}} Per ray how far it gets, 0 where the outline lies nowhere along it, and what stops it: 0 for nothing, 1 for a wall, 2 for a body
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
 * What a sense that loses reach at walls needs to know of them, for a sight source.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight or sense
 * @returns {{radius: Number, walls: Object[], options: {free: Number, depth: Number}}} Its reach in pixels, the walls around, and how it passes them
 */
function throughWalls(source, id) {
  const token = source.object;
  const radius = token.getLightRadius(senseRange(token, id));
  return { radius, walls: wallsAround(source, radius), options: { free: senseOf(token.actor, id).free ?? 0, depth: WALL_DEPTH * canvas.dimensions.distancePixels } };
}

/**
 * The same, with the bodies that stand in the way of a sight they stop: the far side of each stops
 * the sight as a shielded wall does.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight or sense
 * @param {{x: Number, y: Number, radius: Number}[]} [bodies] - The bodies; left out, the ones the source reaches
 * @returns {{radius: Number, walls: Object[], options: {free: Number, depth: Number}}} As without bodies
 */
function inTheWay(source, id, bodies = sightBodies(source, id)?.bodies ?? []) {
  const way = throughWalls(source, id);
  return bodies.length ? { ...way, walls: [...way.walls, ...bodies.flatMap(body => behindBody(source, body))] } : way;
}

const grounds = new WeakMap();

/**
 * The ground a sight source covers with a sight that loses reach at walls, and how each line gets to
 * its end. Without bodies it is kept until the source or the sight changes.
 * @param {Object} source - The token's vision source
 * @param {String} id - The sight
 * @param {{x: Number, y: Number, radius: Number}[]} [bodies] - The bodies that stop the sight
 * @returns {{points: Number[], stopped: Boolean[], passed: Number[][]}} As reachEnds tells it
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
 * Whether a sense that loses reach at walls gets from a sight source to a point.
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
 * How a sight source's field of view lies on the map: which way it looks and how wide, the token's
 * own space, how far what it hears all round shows of the map, and how far plain sight shows the
 * map, be it the usual one or one that needs no light. A sight that does not work through the eyes
 * looks all round. A sight that draws a picture in place of plain sight shows the map as far as that
 * picture goes. What is only heard shows nothing of the map without daylight.
 * @param {Object} source - The token's vision source
 * @returns {{facing: Number, half: Number, own: Number, heard: Number, far: Number, drawn: Boolean}} The way it looks and half the width of its field in radians, half a turn when it looks all round; the radius of its own space, of its hearing and of far sight in pixels, none where it does not hear or does not look with plain sight; whether its sight draws a picture in place of plain sight
 */
export function fieldOfView(source) {
  const token = source.object;
  const id = tokenSight(token);
  const sense = lookingWith(token);
  const angle = sense && !sense.forward ? 360 : source.data.angle;
  return {
    facing: (source.data.rotation + 90) * Math.PI / 180,
    half: angle >= 360 ? Math.PI : angle * Math.PI / 360,
    own: token?.externalRadius ?? 0,
    heard: token?.getLightRadius && hearsAround(token) && daylight() ? token.getLightRadius(SIGHT.awareness) : 0,
    far: token?.getLightRadius && (!sense || sense.plain) ? token.getLightRadius(sense ? senseRange(token, id) : SIGHT.far) : 0,
    drawn: !!sense && !sense.plain
  };
}

/**
 * A token's sight by the rules: half a circle forward, clear as far as clear sight goes where there
 * is light, or as far as its plain sight without light says, nothing in the dark. Whatever range and angle the token was configured with give way.
 * All-round sight opens the half circle to a whole one. While another sight has taken the place of
 * plain sight, plain sight shows no more than the token's own place.
 * @param {Object} data - The sight Foundry worked out for the token
 * @param {Function} toPixels - Turns metres into the token's pixel radius
 * @param {{allRound: Boolean, plain: Boolean, clear: Number}} [sight] - Whether the actor sees all round, whether the token looks with plain sight, and how far that sees clearly in metres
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
 * of them it looks with right now. A sight goes by the label its configuration gives it, by its
 * name otherwise; one under a name of its own names its effect.
 * @param {Object} token - The token placeable
 * @returns {{id: String, label: String, active: Boolean, effect: String}[]} The sights, plain sight first
 */
export function sightChoices(token) {
  const chosen = tokenSight(token);
  return actorSights(token?.actor).map(id => {
    const { label, effect } = senseOf(token.actor, id) ?? {};
    return { id, label: label || `ep2e.senses.${effect ?? id}`, active: id === chosen, ...(effect && effect !== id ? { effect } : {}) };
  });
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
  modes[OWN] ??= { enabled: true, range: 0 };
  modes[AWARENESS] ??= { enabled: true, range: SIGHT.awareness };
  modes[EMISSIONS] ??= { enabled: true, range: SIGHT.far };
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
  if (!lookingWith(token)?.names) return false;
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
  if (!filtersToken(token.detectionFilter) && sources.some(source => namesAt(source, token.center))) return false;
  return seenOnlyFromAfar(token.center, sources);
}

/**
 * The detection mode for what a figure notices around itself without looking at it: others close
 * by, also behind it and also in the dark, where it hears them. Whatever stops sight or sound stops
 * it, a window for one, and so does being invisible; being blinded does not. A figure that looks
 * with a sight working by echoes notices nothing this way. Whom it only hears shows as a small
 * blip of waves in place of the token, weaker towards the end of how far it hears, without name
 * or bars.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The mode
 */
function awarenessMode(DetectionMode) {
  class AwarenessDetectionMode extends DetectionMode {
    static getDetectionFilter() {
      return blipMark(WAVES.colours.heard.inner, true);
    }

    testVisibility(visionSource, mode, config) {
      const found = super.testVisibility(visionSource, mode, config);
      if (found && config.object) {
        const shown = sensedAtBest(visionSource, openWay(visionSource.object.getLightRadius(SIGHT.awareness)), config.tests);
        marked.set(config.object, { shown, blip: true, small: true, waves: "heard" });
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
 * Whether no wall stands between a figure and a point, whichever way the figure looks. Foundry's own
 * test reuses the bounds of the cone the figure looks through and so finds no walls behind it.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @param {Object} visionSource - The figure's vision source
 * @param {Object} test - The point tested
 * @param {String} [stops] - What the walls stand in the way of: "sight" or "sound"
 * @returns {Boolean} True when the way is clear
 */
function clearAllRound(DetectionMode, visionSource, test, stops = "sight") {
  return !DetectionMode._testCollision(visionSource, test, { ...visionSource._getPolygonConfiguration(), angle: 360, type: stops });
}

const sensed = new Map();

/**
 * The filter a token is drawn with that only a sense recognises: its outline, over whatever the map
 * shows or hides there.
 * @param {Number[]} [colour] - The outline's red, green and blue
 * @returns {Object} The filter, the same one for the same colour
 */
export function sensedFilter(colour = [1, 1, 1]) {
  const key = colour.join();
  if (!sensed.has(key)) sensed.set(key, outlineFilter(colour));
  return sensed.get(key);
}

let Outline = null;

/**
 * Makes a filter that draws a token as its outline: Foundry's own, with a strength the whole outline
 * is drawn at, which the token sets each time it is drawn.
 * @param {Number[]} colour - The outline's red, green and blue
 * @returns {Object} The filter
 */
function outlineFilter(colour) {
  const Core = foundry.canvas.rendering.filters.OutlineOverlayFilter;
  Outline ??= class FadingOutlineFilter extends Core {
    static get defaultUniforms() {
      return { ...Core.defaultUniforms, strength: 1 };
    }

    // Foundry's class writes the shader itself: it reads what only it may read.
    static _createFragmentShader() {
      return Core._createFragmentShader().replace("uniform bool wave;", "uniform bool wave;\n    uniform float strength;").replace("gl_FragColor = texColor + oColor;", "gl_FragColor = (texColor + oColor) * strength;");
    }
  };
  return Outline.create({ outlineColor: [...colour, 1], knockout: true, wave: false });
}

/**
 * The picture of a blip: white, a spot in its middle with a glow around it that fades out towards
 * its rim. Every blip is drawn from it, in its own colour and strength. With a grain it is the
 * same picture broken up into specks, some of which have lost part of their light: static.
 * @param {Number} size - How many pixels wide and high the picture is
 * @param {Number} [grain] - Which picture of the grain, counted from 1; left out, the picture without grain
 * @param {{spot: Number, shine: Number}} [look] - The radius of its spot and the strength of its glow, where they are not the usual ones
 * @returns {Uint8Array} Red, green, blue and alpha of every pixel, the colours already taken down by the alpha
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
 * A picture of a blip made of waves: rings around its middle in their own colours, each as far out
 * as the waves have run since the last one started. Waves that start away from the middle leave
 * it empty.
 * @param {Number} size - How many pixels wide and high the picture is
 * @param {Number} phase - How far the waves have run, as a part of the way from one wave to the next
 * @param {{inner: Number[], outer: Number[], from: Number, rings: Number}} colours - The colour of a wave where it starts and its colour further out; where the waves start, as a part of the way out, and how many show, when they differ from a blip's
 * @returns {Uint8Array} Red, green, blue and alpha of every pixel, the colours already taken down by the alpha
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
 * Which picture of its waves a blip shows at a time. The waves of blips in different places are
 * not in step.
 * @param {Number} time - The time, in milliseconds
 * @param {{x: Number, y: Number}} place - Where the blip's token stands
 * @returns {Number} The picture, counted from 0
 */
export function waveFrame(time, place) {
  const run = time / 1000 / WAVES.every + place.x * 0.0013 + place.y * 0.0029;
  return Math.floor((run - Math.floor(run)) * WAVES.frames);
}

const blipPictures = new Map();

/**
 * The texture a blip is drawn from, made once: the one every plain blip shares, one of those with
 * a grain, one of the steps of a blip that a wiper has just passed, or one of the pictures of
 * waves in the colours of a name.
 * @param {String} [kind] - "grain", "flash", or the name of the colours of waves; left out, the plain picture
 * @param {Number} [which] - Which picture of the grain, counted from 1, which step of the flash, counted from 1 up to the brightest, or which picture of the waves, counted from 0
 * @returns {Object} The texture
 */
function blipPicture(kind = "plain", which = 0) {
  if (kind === "flash" && !which) kind = "plain";
  const key = `${kind}:${which}`;
  if (!blipPictures.has(key)) {
    const colours = WAVES.colours[kind];
    const part = which / SWEEP.flash.steps;
    const flash = { spot: BLIP.spot + (SWEEP.flash.spot - BLIP.spot) * part, shine: BLIP.shine + (SWEEP.flash.shine - BLIP.shine) * part };
    const bytes = colours ? wavePixels(BLIP.size, which / WAVES.frames, colours) : kind === "flash" ? blipPixels(BLIP.size, 0, flash) : blipPixels(BLIP.size, which);
    blipPictures.set(key, PIXI.Texture.fromBuffer(bytes, BLIP.size, BLIP.size, { scaleMode: PIXI.SCALE_MODES.LINEAR, alphaMode: PIXI.ALPHA_MODES.PMA }));
  }
  return blipPictures.get(key);
}
const blips = new Map();

/**
 * What a token is marked with that a sight or sense shows as a blip. It stands in place of the
 * token: neither the token's own picture nor a filter is drawn for it, only the blip. A nameless
 * blip tells nothing about whom it stands for: the token shows neither name nor bars.
 * @param {Number[]} [colour] - The blip's red, green and blue
 * @param {Boolean} [nameless] - Whether the token shows neither name nor bars under it
 * @param {Boolean} [aura] - Whether waves run outward around it
 * @returns {{alone: Boolean, colour: Number[], tint: Number, nameless: Boolean, aura: Boolean}} The mark, the same one for the same colour and kind
 */
export function blipMark(colour = [1, 1, 1], nameless = false, aura = false) {
  const key = `${colour.join()}|${nameless}|${aura}`;
  if (!blips.has(key)) blips.set(key, Object.freeze({ alone: true, colour: Object.freeze([...colour]), tint: Number(foundry.utils.Color.fromRGB(colour)), nameless, aura }));
  return blips.get(key);
}

const auras = new Map();

/**
 * What a token is marked with that uses a sight or sense of the same effect as the one that
 * recognises it, and that the sight shows as an outline or as it is: an aura of white waves that
 * run outward from its rim, around what the sight shows of it. Where the sight does not find it
 * the aura stands alone, in place of the token.
 * @param {Object|null} [filter] - The outline the sight draws it with, null where it draws the token as it is
 * @param {Boolean} [alone] - Whether nothing but the aura shows
 * @returns {{aura: Boolean, alone: Boolean, hollow: Boolean, tint: Number, filter: Object|null}} The mark, the same one for the same outline and kind
 */
export function kinMark(filter = null, alone = false) {
  const key = alone ? "alone" : filter;
  if (!auras.has(key)) auras.set(key, Object.freeze({ aura: true, alone, hollow: alone, tint: 0xffffff, filter: alone ? null : filter }));
  return auras.get(key);
}

/**
 * Whether a mark draws its token through a filter or in place of it, and not as the token is.
 * @param {Object|null|undefined} mark - The token's mark
 * @returns {Boolean} False for no mark and for an aura around a token drawn as it is
 */
export function filtersToken(mark) {
  return !!mark && !(mark.aura && !mark.alone && !mark.filter);
}

/**
 * The picture a mark puts on its token under a name, made when it is first needed.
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
 * How strongly the outline or blip of a token shows: as strongly as the picture of the sight that
 * recognises it shows the place where it does so best, so the mark fades out with the picture, and
 * in full for whom a sense recognises. A blip is weaker for a body recognised only faintly, and
 * the mark of a sight that sweeps or pulses brightens and fades with its wiper or pulse, a faint
 * one less brightly. A blip that flickers loses part of that strength from moment to moment.
 * @param {Object} token - The token placeable
 * @returns {Number} From 0 to 1
 */
export function markStrength(token) {
  const mark = marked.get(token);
  if (!mark) return 1;
  const timed = TIMED[mark.look];
  const time = canvas.app.ticker.lastTime;
  if (timed) return mark.shown * afterglow(timed.ago(mark.source, token.center, time, mark.reach), (mark.faint && timed.faint) || timed.marks, timed.lead);
  const steady = mark.blip && mark.faint ? mark.shown * BLIP.faint : mark.shown;
  return mark.flickers ? steady * flicker(time, token.center).strength : steady;
}

/**
 * How fresh the mark of a token is that a wiper or a pulse lights up: 1 right behind it, falling
 * towards 0 as the mark fades, and 1 again as the next one comes up to it.
 * @param {Object} token - The token placeable
 * @returns {Number} From 0 to 1; 0 for a mark that nothing lights up
 */
export function markFreshness(token) {
  const mark = marked.get(token);
  const timed = TIMED[mark?.look];
  if (!timed) return 0;
  const { fades } = (mark.faint && timed.faint) || timed.marks;
  return afterglow(timed.ago(mark.source, token.center, canvas.app.ticker.lastTime, mark.reach), { fades, least: 0, most: 1 }, timed.lead);
}

/**
 * Gets a token's mark ready right before the token is drawn: an outline is told how strongly it
 * shows; a blip is put on the token as a picture of its own, in the blip's colour and strength,
 * larger for a body recognised in full and small for one only heard, with the grain of the moment
 * where it flickers or as its waves stand right now, and the frame around the token is as strong
 * as the blip; a blip that a wiper has just passed flashes, larger, brighter and in a stronger
 * colour, and settles into its usual look as it fades, and so does the frame's colour; an aura is
 * put on the token as a picture of its own as well, its waves starting at the token's rim, as
 * strong as the rest of the mark.
 * @param {Object} token - The token placeable
 * @returns {Object|null} The filter the token is to be drawn with, null when there is none
 */
export function readyMark(token) {
  const mark = token.detectionFilter;
  const filter = mark.aura ? mark.filter ?? null : mark.alone ? null : mark;
  const strength = markStrength(token);
  if (filter) filter.uniforms.strength = strength;
  const time = canvas.app.ticker.lastTime;
  if (mark.aura) {
    const aura = markSprite(token, "aura", blipPicture("kin"));
    aura.texture = blipPicture("kin", waveFrame(time, token.center));
    aura.width = aura.height = token.externalRadius * 2 / WAVES.colours.kin.from;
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
  if (found?.waves) blip.texture = blipPicture(found.waves, waveFrame(time, token.center));
  else if (flash) blip.texture = blipPicture("flash", Math.round(fresh * flash.steps));
  else blip.texture = found?.flickers ? blipPicture("grain", 1 + flicker(time, token.center).frame) : blipPicture();
  blip.width = blip.height = token.externalRadius * 2 * BLIP.glow * (found?.faint || found?.small ? 1 : BLIP.full);
  // Waves have their own colours.
  blip.tint = found?.waves ? 0xffffff : mark.tint;
  if (flash) {
    const colour = mark.colour.map((part, index) => part + (flash.colour[index] - part) * fresh);
    // The frame takes the colour of the moment as well.
    blip.tint = token.border.tint = Number(foundry.utils.Color.fromRGB(colour));
  }
  blip.alpha = strength;
  return filter;
}

/**
 * How strongly a sight source's picture shows the points somebody is tested at, at its best.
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
 * How strongly something that loses reach at walls shows a place, along the line from its source.
 * @param {Object} source - The token's vision source
 * @param {{x: Number, y: Number}} to - The place, counted from where the source stands
 * @param {{radius: Number, walls: Object[], options: Object}} way - Its reach, the walls around, and how it passes them
 * @param {{reach: Number, fade: Number}} ends - How far it reaches, and over what stretch before an end it fades out
 * @returns {Number} From 0 to 1
 */
function shownOnLine(source, to, way, { reach, fade }) {
  const line = lineEnd(source, Math.atan2(to.y, to.x), way.radius, way.walls, way.options);
  return shownAlong(Math.hypot(to.x, to.y), { reach, fade, end: line.reach, stopped: line.stopped });
}

// The way of something that reaches so far, in pixels, and loses nothing at walls.
const openWay = radius => ({ radius, walls: [], options: {} });

/**
 * How strongly a sense, or what a figure hears, shows the points somebody is tested at, at its
 * best: in full, and less and less over the last quarter of its reach, the passage at most, and
 * where it loses reach at walls, before the end they leave it along a line.
 * @param {Object} source - The token's vision source
 * @param {{radius: Number, walls: Object[], options: Object}} way - Its reach, the walls it loses reach at, and how it passes them
 * @param {{point: {x: Number, y: Number}}[]} tests - The points
 * @returns {Number} From 0 to 1
 */
function sensedAtBest(source, way, tests) {
  if (!tests?.length) return 0;
  const ends = { reach: way.radius, fade: Math.min(SIGHT.passage * canvas.dimensions.distancePixels, way.radius / 4) };
  return Math.max(...tests.map(({ point }) => shownOnLine(source, { x: point.x - source.x, y: point.y - source.y }, way, ends)));
}

/**
 * How a sight or sense shows somebody to who uses it, wherever the two stand.
 * @param {String} id - The sight or sense
 * @param {Object} visionSource - The vision source of who uses it
 * @param {Object} target - The token it is used on
 * @returns {String|null} "full", "dimmed", or null when it does not find the token
 */
function shownTo(id, visionSource, target) {
  const sense = senseOf(visionSource.object?.actor, id);
  // Only a sense that tells bodies apart needs to know the body.
  const shows = sense.targets || sense.faintly ? senseShows(sense, targetKinds(target?.actor)) : "full";
  if (!shows) return null;
  const blind = !!visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND);
  const invisible = !!target?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.INVISIBLE);
  return senseFinds(sense, { blind }, { invisible, hidden: hiddenFrom(target?.actor, sense.hides ?? id) }) ? shows : null;
}

/**
 * The detection modes of the sights and senses beyond plain sight: each recognises others as far as
 * the figure's own reaches right now, by what it finds, through walls where it passes them. Whom a
 * sight recognises that draws the map in colours or scans it with points of light is drawn as that
 * picture shows them; the others show as an outline or as a blip, in the sense's own colour where
 * it has one, and a dim or weak one where the sense finds them only faintly. The mark of whom a
 * sight recognises is as strong as that sight's picture is where they stand. One more mode stands
 * for the sights and senses a figure has under names of their own, whichever recognises somebody
 * first.
 * @param {Function} DetectionMode - Foundry's detection mode class
 * @returns {Object} The modes by sight or sense
 */
function senseModes(DetectionMode) {
  class SenseDetectionMode extends DetectionMode {
    // The sight or sense a test runs with, and what it is like.
    using = null;

    // Whether a test asks only if somebody gives itself away to the sight or sense in use.
    kin = false;

    // Whether who was recognised last uses a sight or sense of the same effect: "found" by the sight as well, or only "given" away.
    static sameKind = false;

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
     * The sight or sense a test runs with: the one its test of somebody set, this mode's own otherwise.
     * @param {Object} visionSource - The figure's vision source
     * @returns {{id: String, sense: Object}} The sight or sense, and what it is like
     */
    inUse(visionSource) {
      return this.using ?? { id: this.id, sense: senseOf(visionSource.object?.actor, this.id) };
    }

    testVisibility(visionSource, mode, config) {
      try {
        for (const id of this.stands(visionSource)) {
          const range = senseRange(visionSource.object, id);
          if (!(range > 0)) continue;
          const sense = senseOf(visionSource.object.actor, id);
          this.using = { id, sense };
          // Walls and the field of view count as the sense in use says.
          this.walls = sense.walls !== "ignore";
          this.angle = !!sense.forward;
          const token = config.object instanceof foundry.canvas.placeables.Token ? config.object : null;
          // A sight that bodies stop recognises only whom it reaches past them.
          const scan = sense.shadows && token ? sightBodies(visionSource, id) : null;
          const reached = !(sense.shadows && token) || !!scan?.tokens.has(token);
          if (!reached && !scan?.given.has(token)) continue;
          // Who uses a sight or sense that this one highlights gives itself away.
          const kin = !!token && givesAway(token, [sense.effect ?? id]);
          this.constructor.sameKind = false;
          const found = reached && super.testVisibility(visionSource, { ...mode, range }, config);
          if (found) {
            const highlighted = kin || seesEmitting(visionSource, config);
            this.constructor.sameKind = highlighted && "found";
            if (config.object && (highlighted || sense.outline || sense.blips)) this.mark(visionSource, config);
            return found;
          }
          // It does so hidden from the sight or sense as well.
          if (!kin) continue;
          this.kin = true;
          const given = super.testVisibility(visionSource, { ...mode, range }, config);
          this.kin = false;
          if (!given) continue;
          // Nothing else shows of who only gives itself away.
          Object.assign(this.constructor, { sameKind: "given", marks: true, blips: true, faint: false });
          this.mark(visionSource, config, true);
          return given;
        }
        return false;
      } finally {
        this.using = null;
        this.kin = false;
      }
    }

    /**
     * Notes how the mark of somebody just recognised is to be drawn. The mark of who only gave
     * itself away fades towards the end of the reach, whatever the picture shows there.
     * @param {Object} visionSource - The figure's vision source
     * @param {{object: Object, tests: Object[]}} config - Who was recognised, and at which points
     * @param {Boolean} [given] - Whether they only gave themselves away
     * @returns {void}
     */
    mark(visionSource, config, given = false) {
      const { id, sense } = this.using;
      const token = visionSource.object;
      const sensed = () => sensedAtBest(visionSource, sense.walls === "halve" ? throughWalls(visionSource, id) : openWay(token.getLightRadius(senseRange(token, id))), config.tests);
      const shown = given ? sensed() : sense.kind === "sight" ? shownAtBest(visionSource, id, config.tests) : sense.fades ? sensed() : 1;
      const { blips, faint } = this.constructor;
      const reach = TIMED[sense.look] ? token.getLightRadius(senseRange(token, id)) : 0;
      marked.set(config.object, { shown, blip: blips, faint, flickers: !!sense.flickers, waves: sense.waves, look: sense.look, source: visionSource, reach });
    }

    _canDetect(visionSource, target) {
      const { id, sense } = this.inUse(visionSource);
      // Whoever gives itself away is found whatever it is; a sight through the eyes fails when blinded.
      if (this.kin) return !(sense.forward && visionSource.object?.document?.hasStatusEffect?.(CONFIG.specialStatusEffects.BLIND));
      const shows = shownTo(id, visionSource, target);
      // Foundry asks the class for the look right after a test, so the class keeps how the last one came out.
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
      // Who uses the same kind shows an aura around what the sight shows of it, and nothing but the aura where the sight does not find it.
      if (this.sameKind === "given") return kinMark(null, true);
      if (this.sameKind) return this.blips ? blipMark(this.colour, false, true) : kinMark(this.marks ? sensedFilter(this.colour) : null);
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
 * The detection mode of plain sight: it recognises nobody while another sight has taken its place,
 * and passes over who is hidden from sight.
 * @param {Object} mode - Foundry's mode of sight in light
 * @returns {Object} The mode in its place
 */
function plainSightMode(mode) {
  class PlainSightDetectionMode extends mode.constructor {
    testVisibility(visionSource, listed, config) {
      if (!seesPlainly(visionSource.object)) return shownBySight(visionSource, config);
      const seen = super.testVisibility(visionSource, listed, config);
      if (seen && seesEmitting(visionSource, config)) {
        marked.delete(config.object);
        config.object.detectionFilter = kinMark();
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
 * The detection mode for who gives itself away to a state of the figure, enhanced vision for one,
 * and whom nothing else recognises: an aura in place of the token.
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
 * Whether what is tested is no token and lies on ground a source shows by the sight it looks with in
 * place of plain sight, or by what it notices around itself where it does: a door's control, for one.
 * @param {Object} source - The token's vision source
 * @param {{object: Object, tests: {point: {x: Number, y: Number}}[]}} config - What is tested, and at which points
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
 * Sets up every token's sight anew, so that it follows what the tokens can see and who is hidden.
 * What is seen changes right here and not with the next frame: the map is drawn by a newly chosen
 * sight at once, and the tokens would show for some frames as the sight before recognised them.
 * @returns {void}
 */
export function seeAnew() {
  if (!canvas?.ready) return;
  for (const token of canvas.tokens.placeables) token.initializeVisionSource();
  canvas.perception.update({ initializeVisionModes: true, refreshVision: true, refreshLighting: true });
  canvas.perception.applyRenderFlags();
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
 * surroundings as far as its awareness goes, which ends at whatever stops sight or sound. Kept until
 * the source changes.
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
  const heard = CONFIG.Canvas.polygonBackends.sound.create(source.origin, { ...config, type: "sound" });
  const around = CONFIG.Canvas.polygonBackends.sight.create(source.origin, { ...config, boundaryShapes: [heard] });
  const entry = { stamp: source.updateId, far, around };
  shapes.set(source, entry);
  return entry;
}

const pictures = new WeakMap();

/**
 * Whether anyone looking sees the ground at a point right now: in light as far as plain sight shows
 * the map, by daylight around a figure that hears, or in the picture of a sight chosen in place of
 * plain sight.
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
    const ahead = tokenSight(source.object) === NORMAL && far.contains?.(point.x, point.y);
    const beside = hearsAround(source.object) && daylight() && around.contains?.(point.x, point.y);
    return !!(ahead || beside) && inLight();
  });
}

/**
 * What a sight source shows of the map by the sight it looks with in place of plain sight: its line
 * of sight as far as the sight reaches, all round where the sight does not work through the eyes, on
 * through walls where it passes them, and round corners where it follows them. Where bodies stop a
 * sight that passes walls, it ends behind each body it reaches. A
 * sight that looks forward shows the token's own space as well, so the token is whole in its look.
 * Plain sight has no picture. Kept until the source, the sight or those bodies change.
 * @param {Object} source - The token's vision source
 * @returns {{id: String, look: String, plain: Boolean, depth: Boolean, shape: Object, reach: Number, sharp: Number, fade: Number, stopped: Boolean[], passed: Number[][], bodies: String}[]} The parts of the picture, each with how far it reaches, how far it shows the map sharp and over what stretch before its end it fades out, in pixels; a part that passes walls names per point of its outline whether a shielded wall or a body stops it there, and how far from the source each wall stands that the line to it passes, and where bodies shape it, what tells their places apart
 */
export function sightPictures(source) {
  const token = source.object;
  if (!token?.getLightRadius || !source.los || source.isBlinded) return [];
  const id = tokenSight(token);
  if (id === NORMAL) return [];
  const metres = senseRange(token, id);
  const sense = lookingWith(token);
  // Where walls do not end the sight, the bodies it reaches shape its picture.
  const reached = sense.walls === "halve" ? sightBodies(source, id) : null;
  const clear = sharpRange(token, id);
  const stamp = `${source.updateId}|${id}:${metres}:${clear}${reached ? `|${reached.stamp}` : ""}`;
  const cached = pictures.get(source);
  if (cached?.stamp === stamp) return cached.parts;
  const passage = SIGHT.passage * canvas.dimensions.distancePixels;
  // Plain sight without light tells clear from far by itself.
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
 * The bodies a sight source reaches with a sight or sense that bodies stop: the one place where
 * bodies are found that stand in the way, for every sight and sense the registry marks so. A token
 * counts while the sense could recognise it and its middle lies on the ground the sense covers; one
 * hidden from the players stops nothing. A nearer body hides whoever stands behind it, and a body
 * too narrow at its distance is not reached. Kept for the frame being drawn, and beyond it until
 * the source, the sense or one of those tokens changes: then what the user sees is worked out anew.
 * Where the sense names the kinds of body that stop it, a body of another kind is reached like any
 * other, hides nobody and is not among the bodies.
 * @param {Object} source - The token's vision source
 * @param {String} [id] - The sight or sense; left out, the sight the token looks with
 * @returns {{stamp: String, frame: Number, update: Number, tokens: Set<Object>, bodies: {token: Object, x: Number, y: Number, radius: Number, away: Number, turn: Number}[]}|null} The tokens reached, and each as a body: its middle, the radius of its space, and how far and in which direction it lies from the source; null where no body stops the sense
 */
export function sightBodies(source, id = tokenSight(source.object)) {
  const token = source.object;
  const sense = senseOf(token?.actor, id);
  if (!sense?.shadows || !(senseRange(token, id) > 0) || !source.los || source.isBlinded) return null;
  const frame = canvas.app.ticker.lastTime;
  if (!reaching.has(source)) reaching.set(source, new Map());
  const cached = reaching.get(source).get(id);
  if (cached?.frame === frame) return cached;
  // Walls end the ground of a sight they stop; that of a sense that passes them is worked out here.
  const outline = sense.walls === "halve" ? groundThrough(source, id).points : null;
  const shape = outline ? null : sightPictures(source)[0].shape;
  const standing = [];
  const stops = other => !sense.bodies?.length || sense.bodies.includes(targetKinds(other.actor)[0]);
  for (const other of canvas.tokens.placeables) {
    if (other === token || other.document.hidden) continue;
    // Who the sight does not find stops no ray; who uses its kind gives itself away where a ray would reach it.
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
  // Whoever stood behind a body that moved may show now, and the other way round. A source that changed has what the user sees worked out anew by itself.
  if (cached?.update === source.updateId) canvas.perception.update({ refreshVision: true });
  return found;
}

const scans = new WeakMap();

/**
 * What a sight source finds that scans with points of light: the tokens its rays reach, and per ray
 * how far it gets and what stops it. Kept until the source, the sight or one of the tokens on its
 * ground changes.
 * @param {Object} source - The token's vision source
 * @returns {{stamp: String, reach: Number, tokens: Set<Object>, ends: Float32Array, hits: Uint8Array}|null} The tokens reached, the scan's reach in pixels, and per ray, twice as many as a ring has points, how far it gets and what stops it; null for a source that does not scan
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
 * Shows what lies beyond clear sight. Plain sight shows far sight and awareness the way Foundry shows
 * a preview: seen where there is light, and left out of what the map keeps. Another sight shows its
 * picture with or without light. Of that the map keeps nothing as seen: where the sight is plain sight
 * without light, its clear sight is seen without light as well and stays known, and what a sketching
 * sight touched stays known vaguely. Awareness stays as it is under every sight that leaves the hearing
 * free, and shows the map by daylight only: without it the light of a lamp shows nothing of what is
 * only heard. The rim of a raised surface seen from below is shown as far as all of this reaches.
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
    const looking = tokenSight(source.object);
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
 * Writes the ground a sketching sight touches into what the map keeps, weaker than ground seen and
 * never over it: the figure knows what is there without having seen it. Where the sight fades out
 * before its end it keeps nothing. Foundry saves it with the rest of what the map keeps right after
 * this.
 * @param {Object} source - The token's vision source
 * @returns {void}
 */
function keepSensed(source) {
  if (source.isPreview) return;
  const parts = sightPictures(source).filter(part => sketches(part.look));
  // The picture changes with the source, and with the bodies that shape it.
  const stamp = `${source.updateId}|${parts.map(part => part.bodies ?? "").join()}`;
  const fog = canvas.fog;
  if (kept.get(source) === stamp || !parts.length || !fog?.fogExploration || !fog.tokenVision) return;
  // The first time after loading, what the map keeps is a picture still; Foundry makes it writable with its own first write.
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
  // The form is drawn again in parts, and what was put into it survives that.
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
 * Sets up sight by the rules: awareness of others close by, the sights and senses beyond plain sight,
 * what each sight shows of the map on every refresh, lamps that follow daylight and their switch,
 * the switch for shielded walls, daylight in new scenes.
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
  const refresh = foundry.utils.debounce(seeAnew, 50);
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, effect => { if (touchesSenses(effect)) refresh(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => { if (Array.from(item.effects ?? []).some(touchesSenses)) refresh(); });
  Hooks.on("updateToken", (token, changes) => {
    const flags = changes.flags?.eclipsephase ?? {};
    // A chosen sight takes over without delay: the map is drawn by it from the next frame on.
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
