import { SIGHT, AWARENESS, EMISSIONS, LAMP, SENSES, OWN, configured, senseOf, SENSE_KEY, HIDDEN_KEY, ruleSight, ruleDetection, seenOnlyFromAfar, sceneSightDefaults, sceneSightChanges, registerRuleSight, shinesAt, carriesLamp, lampLight, actorSenses, actorSights, tokenSight, seesPlainly, seesAllRound, sightChoices, sensesInUse, senseRange, hiddenFrom, senseFinds, sensedFilter, sightPictures, hearsAround, groundSeen, viewedSight, yieldsToOwnSight, sharedTokenShown, lampOff, senseShows, wallsCrossed, reachThroughWalls, wayThroughWalls, reachOutline, reachEnds, pulledIn, runsCool, fieldOfView, echoPoints, wallLines, rayEnds, reachedByRays, scanRays, sightScan, sightBodies, behindBody, heldWithin, sharpRange, clearSight, givesAway, BODY_KINDS, shownAlong, inField, markStrength, markFreshness, readyMark, blipMark, kinMark, filtersToken, blipPixels, sweepTurn, sweptAgo, afterglow, flicker, wavePixels, waveFrame, mistPixels, MIST, statesPerceived, perceiveAnew, feltMark, hollowed, crownPixels, AURA, sightIsCalm, sightDisplayChanged, markFromAfar, WAVES, FLICKER, pulsePhase, pulsedAgo, PULSE, SWEEP, BLIP, SCAN, SHIELDED_FLAG, SENSED_FLAG, sensedBy, sensedMark, markLabel, NORMAL, DUSK } from "../../module/canvas/senses.js";
import { switchOnSight } from "../../module/common/migration.js";
import { CYBERBRAIN_MARKER } from "../../module/common/morp-functions.js";
import { maskStamp, pictureStamp, lightStamp, sightTriangles, fanTriangles, sharesBefore, fieldStamp, packScan, glowReach, wallQuads, packTimed, packSharp } from "../../module/canvas/sight-filter.js";

/**
 * Turns metres into a token's pixel radius the way a token on a 10 pixel grid with a 5 pixel body does.
 * @param {Number} metres - The range
 * @returns {Number} The radius in pixels
 */
const toPixels = metres => metres * 10 + 5;

// The scene's light as the canvas keeps it, by day and without daylight.
const DAY = { globalLightSource: { active: true, data: { darkness: { min: 0, max: 1 } } }, darknessLevel: 0 };
const NIGHT = { globalLightSource: { active: false }, darknessLevel: 1 };

// The shapes the reach through walls is worked out with: each keeps what it was made from.
const SHAPES = {
  Circle: class Circle {
    constructor(x, y, radius) { Object.assign(this, { x, y, radius }); }
    toPolygon() { return { contains: (x, y) => Math.hypot(x - this.x, y - this.y) <= this.radius }; }
  },
  Rectangle: class Rectangle { constructor(x, y, width, height) { Object.assign(this, { x, y, width, height }); } },
  Polygon: class Polygon { constructor(points) { this.points = points; } }
};

/**
 * A wall as a level keeps it: an edge between two points that stops sight and movement from both sides.
 * @param {Number} ax - Where it starts
 * @param {Number} ay - Where it starts
 * @param {Number} bx - Where it ends
 * @param {Number} by - Where it ends
 * @param {Object} [changes] - What differs from such a wall
 * @returns {Object} The edge
 */
const edge = (ax, ay, bx, by, changes = {}) => ({
  type: "wall", sight: 20, sound: 20, move: 20, direction: 0, a: { x: ax, y: ay }, b: { x: bx, y: by },
  orientPoint(point) {
    const side = (ay - point.y) * (bx - point.x) - (ax - point.x) * (by - point.y);
    return side === 0 ? 0 : side < 0 ? 1 : 2;
  },
  ...changes
});

/**
 * A level stand-in: it hands out those of its edges the asker lets through, and keeps what was asked.
 * @param {Object[]} edges - Its edges
 * @returns {Object} The level
 */
const levelOf = edges => {
  const asked = [];
  return { asked, edges: { getEdges: (rect, options) => { asked.push({ rect, options }); return new Set(edges.filter(options.collisionTest)); } } };
};

/**
 * How far an outline reaches from its origin in one direction, to a millionth of a pixel.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {Number} degrees - The direction, 0 along x and 90 along y
 * @param {Number} [within] - How far off, in degrees, a point may lie; without it the nearest point counts
 * @param {{x: Number, y: Number}} [origin] - Where the outline is measured from
 * @returns {Number|Number[]} The reach of the nearest point, or the reaches of all points within, shortest first
 */
const reachAt = (points, degrees, within, origin = { x: 0, y: 0 }) => {
  const lines = [];
  for (let i = 0; i < points.length; i += 2) {
    const dx = points[i] - origin.x;
    const dy = points[i + 1] - origin.y;
    if (!dx && !dy) continue;
    lines.push({ off: Math.abs(((Math.atan2(dy, dx) * 180 / Math.PI - degrees + 540) % 360) - 180), reach: Math.round(Math.hypot(dx, dy) * 1e6) / 1e6 });
  }
  if (within !== undefined) return lines.filter(line => line.off <= within).map(line => line.reach).sort((a, b) => a - b);
  return lines.sort((a, b) => a.off - b.off)[0].reach;
};

/**
 * How the line of an outline round the origin ends that points nearest to a direction.
 * @param {Number[]} points - The outline, x and y in turn
 * @param {Boolean[]} stopped - Per point whether a shielded wall stops the sense there
 * @param {Number} degrees - The direction
 * @returns {Boolean} True when a shielded wall stops it
 */
const stoppedAt = (points, stopped, degrees) => {
  const off = index => Math.abs(((Math.atan2(points[index * 2 + 1], points[index * 2]) * 180 / Math.PI - degrees + 540) % 360) - 180);
  return stopped[stopped.map((end, index) => index).sort((a, b) => off(a) - off(b))[0]];
};

describe("a token's sight by the rules", () => {
  test("it sees half a circle forward, clear as far as clear sight goes, and nothing in the dark", () => {
    const configured = { x: 100, y: 200, rotation: 90, angle: 360, radius: 600, lightRadius: Infinity, visionMode: "basic" };

    const sight = ruleSight(configured, toPixels);

    expect(sight).toEqual({ x: 100, y: 200, rotation: 90, angle: SIGHT.angle, radius: 0, lightRadius: toPixels(SIGHT.clear), visionMode: "basic" });
    expect(configured.radius).toBe(600);
  });

  test("plain sight that says how far it sees clearly is clear that far", () => {
    expect(ruleSight({ radius: 0, lightRadius: Infinity }, toPixels, { plain: true, clear: 50 }).lightRadius).toBe(toPixels(50));
    expect(ruleSight({ radius: 0, lightRadius: Infinity }, toPixels, { plain: false, clear: 50 }).lightRadius).toBe(1);
  });

  test("a token that perceives no light, or less far than clear sight, keeps that", () => {
    expect(ruleSight({ radius: 0, lightRadius: 0 }, toPixels).lightRadius).toBe(0);
    expect(ruleSight({ radius: 0, lightRadius: 105 }, toPixels).lightRadius).toBe(105);
  });

  test("it recognises others in light as far as far sight goes, and nobody in the dark", () => {
    const modes = { lightPerception: { enabled: true, range: Infinity }, basicSight: { enabled: true, range: 60 }, feelTremor: { enabled: true, range: 20 } };

    ruleDetection(modes);

    expect(modes.lightPerception).toEqual({ enabled: true, range: SIGHT.far });
    expect(modes.basicSight).toEqual({ enabled: true, range: 0 });
    expect(modes.feelTremor).toEqual({ enabled: true, range: 20 });
  });

  test("it notices others close by all round, unless the token is set up otherwise", () => {
    expect(ruleDetection({})[AWARENESS]).toEqual({ enabled: true, range: SIGHT.awareness });
    // Who only gives itself away is asked last, after everything that shows more of it.
    expect(ruleDetection({})[EMISSIONS]).toEqual({ enabled: true, range: SIGHT.far });
    expect(Object.keys(ruleDetection({})).at(-1)).toBe(EMISSIONS);
    expect(ruleDetection({ [AWARENESS]: { enabled: false, range: 3 } })[AWARENESS]).toEqual({ enabled: false, range: 3 });
  });

  test("light perception set shorter than far sight stays as short", () => {
    expect(ruleDetection({ lightPerception: { enabled: true, range: 12 } }).lightPerception.range).toBe(12);
  });

  test("all-round sight opens the half circle to a whole one, and changes nothing else", () => {
    const configured = { rotation: 90, angle: 90, radius: 600, lightRadius: Infinity };

    expect(ruleSight(configured, toPixels, { allRound: true })).toEqual({ rotation: 90, angle: 360, radius: 0, lightRadius: toPixels(SIGHT.clear) });
    expect(ruleSight(configured, toPixels, { allRound: false }).angle).toBe(SIGHT.angle);
  });

  test("while another sight has taken its place, plain sight shows no more than the token's own place", () => {
    const configured = { rotation: 90, angle: 360, radius: 600, lightRadius: Infinity };

    expect(ruleSight(configured, toPixels, { plain: false })).toEqual({ rotation: 90, angle: SIGHT.angle, radius: 0, lightRadius: 1 });
    expect(ruleSight(configured, toPixels, { plain: true }).lightRadius).toBe(toPixels(SIGHT.clear));
    expect(ruleSight({ radius: 0, lightRadius: 0 }, toPixels, { plain: false }).lightRadius).toBe(0);
  });
});

describe("the sight a token looks with", () => {
  /**
   * An actor stand-in with the senses effects wrote on it.
   * @param {Object} [senses] - The senses given, by id
   * @returns {Object} The actor
   */
  const actor = senses => ({ system: { additionalSystems: { senses } } });
  /**
   * A token stand-in with the sight chosen on it.
   * @param {Object} [senses] - Its actor's senses, by id
   * @param {String} [chosen] - The sight chosen on the token
   * @returns {Object} The token
   */
  const token = (senses, chosen) => ({ actor: actor(senses), document: { flags: { eclipsephase: { sight: chosen } } } });

  test("360 vision sees all round, and nothing else does", () => {
    expect([seesAllRound(actor({ vision360: true })), seesAllRound(actor({ vision360: false, enhancedVision: true, lowLight: true, infrared: true })), seesAllRound(actor()), seesAllRound(undefined)]).toEqual([true, false, false, false]);
  });

  test("an actor can look with plain sight, and with every sight it has; senses that only recognise others are no sight", () => {
    expect(actorSights(actor())).toEqual([NORMAL]);
    expect(actorSights(undefined)).toEqual([NORMAL]);
    expect(actorSights(actor({ enhancedVision: true, lowLight: true, infrared: true }))).toEqual([NORMAL, "lowLight", "infrared"]);
    expect(actorSights(actor({ radar: true, lidar: true, electricalSense: true, egoSense: true }))).toEqual([NORMAL, "lidar", "radar"]);
  });

  test("a token looks with the sight chosen on it, and with plain sight while nothing is chosen", () => {
    const gifted = { enhancedVision: true, lowLight: true, infrared: true, radar: true };

    expect([tokenSight(token(gifted)), tokenSight(token(gifted, NORMAL)), tokenSight(token(gifted, "infrared")), tokenSight(token(gifted, "radar"))]).toEqual([NORMAL, NORMAL, "infrared", "radar"]);
    expect(tokenSight({ actor: actor(gifted), document: {} })).toBe(NORMAL);
    expect(tokenSight(undefined)).toBe(NORMAL);
  });

  test("a sight its actor does not have, or has lost, gives way to plain sight", () => {
    expect([tokenSight(token({}, "radar")), tokenSight(token({ radar: false }, "radar")), tokenSight(token({ electricalSense: true }, "electricalSense")), tokenSight(token({ radar: true }, "tremor"))]).toEqual([NORMAL, NORMAL, NORMAL, NORMAL]);
  });

  test("plain sight is on with plain sight and with sight that needs no light, and off with every other sight", () => {
    const all = { enhancedVision: true, lowLight: true, infrared: true, lidar: true, tRay: true, xRay: true, radar: true, sonar: true };
    const plainly = Object.fromEntries(actorSights(actor(all)).map(id => [id, seesPlainly(token(all, id))]));

    expect(plainly).toEqual({ [NORMAL]: true, lowLight: true, infrared: false, lidar: false, tRay: false, xRay: false, radar: false, sonar: false });
  });

  test("its controls offer the sights its actor has, the one it looks with marked", () => {
    expect(sightChoices(token({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight"))).toEqual([
      { id: NORMAL, label: "ep2e.senses.normal", active: false },
      { id: "lowLight", label: "ep2e.senses.lowLight", active: true },
      { id: "infrared", label: "ep2e.senses.infrared", active: false }
    ]);
    expect(sightChoices(token())).toEqual([{ id: NORMAL, label: "ep2e.senses.normal", active: true }]);
  });
});

describe("what the map keeps under a sight", () => {
  test("no sight shows only what is perceived right now: under every one the map keeps what it remembers", () => {
    expect(Object.values(SENSES).filter(sense => "alone" in sense)).toEqual([]);
    expect(SENSES.sonar.look).toBe("pulse");
  });
});

describe("what is seen only from afar", () => {
  /**
   * A sight source stand-in whose clear sight is everything left of a line.
   * @param {Number} edge - Where its clear sight ends
   * @returns {Object} The source
   */
  const clearLeftOf = edge => ({ light: { contains: x => x < edge } });

  test("a point inside somebody's clear sight is not far, a point outside everyone's is", () => {
    const sources = [clearLeftOf(100), clearLeftOf(300)];

    expect(seenOnlyFromAfar({ x: 250, y: 0 }, sources)).toBe(false);
    expect(seenOnlyFromAfar({ x: 350, y: 0 }, sources)).toBe(true);
  });

  test("a source that perceives nothing sees nothing clearly", () => {
    expect(seenOnlyFromAfar({ x: 50, y: 0 }, [{ light: null }])).toBe(true);
  });

  test("while nobody looks, nothing is far", () => {
    expect(seenOnlyFromAfar({ x: 350, y: 0 }, [])).toBe(false);
  });

  test("the rim of a raised surface within clear sight is not far, the rest of the surface is", () => {
    const asked = [];
    const rim = { testPoint: point => { asked.push(point); return point.x < 400; } };
    const sources = [{ light: { contains: x => x < 100, surfaceExposure: rim } }];

    expect(seenOnlyFromAfar({ x: 350, y: 7 }, sources)).toBe(false);
    expect(seenOnlyFromAfar({ x: 450, y: 7 }, sources)).toBe(true);
    expect(asked).toEqual([{ x: 350, y: 7 }, { x: 450, y: 7 }]);
  });
});

describe("what far sight shows of the map", () => {
  /**
   * A drawing surface stand-in that keeps what was drawn into it.
   * @returns {Object} The surface
   */
  const surface = () => ({ drawn: [], drawShape(shape) { this.drawn.push(shape); } });
  /**
   * The visibility group stand-in, its fills open.
   * @returns {Object} The group
   */
  const visibility = () => ({
    surfaceExposure: { visible: false },
    vision: { light: { mask: { preview: surface(), surfaceExposure: surface() } }, sight: { ...surface(), preview: surface(), surfaceExposure: surface() } }
  });
  /**
   * The rim of a raised surface stand-in: it draws itself into a surface.
   * @param {String} name - What it is called in what was drawn
   * @returns {Object} The rim
   */
  const rimOf = name => ({ drawShape: into => into.drawn.push(name) });
  /**
   * A sight source stand-in looking over open ground, 10 pixels to the metre.
   * @param {Object} [changes] - What differs from the default source
   * @returns {Object} The source
   */
  /**
   * A line of sight cut to a radius, which can be cut again.
   * @param {Number} radius - The radius
   * @param {Object} [rim] - The rim of a raised surface it shows
   * @returns {Object} The shape
   */
  const cut = (radius, rim) => Object.defineProperty({ name: "far", radius, surfaceExposure: rim }, "applyConstraint", { value: circle => cut(circle.radius, rim) });
  const source = (changes = {}) => ({
    hasActiveLayer: true, isBlinded: false, lightRadius: 300, updateId: 1, x: 0, y: 0, origin: { x: 0, y: 0 },
    data: { angle: 180, rotation: 0 }, level: levelOf([]),
    object: { getLightRadius: metres => metres * 10 },
    los: { config: { radius: 5000 }, applyConstraint: circle => cut(circle.radius, changes.farRim) },
    _getPolygonConfiguration: () => ({ type: "sight", angle: 180 }),
    ...changes
  });
  let draw;

  beforeAll(() => {
    global.PIXI = { ...global.PIXI, ...SHAPES, Circle: class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return { name: "own", radius: this.radius }; } } };
    const create = (origin, config) => ({ name: "around", config, surfaceExposure: config.source?.aroundRim });
    global.CONFIG.Canvas = { ...global.CONFIG.Canvas, polygonBackends: { sight: { create }, sound: { create } } };
    registerRuleSight();
    draw = global.__ep.hookHandlers.get("visibilityRefresh").at(-1);
  });

  test("the line of sight as far as far sight goes and the surroundings are seen, and not kept", () => {
    const group = visibility();
    global.canvas = { environment: DAY, effects: { visionSources: [source()] } };

    draw(group);

    const [far, around] = group.vision.light.mask.preview.drawn;
    expect(far).toMatchObject({ name: "far", radius: SIGHT.far * 10 });
    expect(around.config).toMatchObject({ type: "sight", angle: 360, radius: SIGHT.awareness * 10 });
    // What stops sound bounds the surroundings: a window, for one.
    expect(around.config.boundaryShapes).toEqual([expect.objectContaining({ config: expect.objectContaining({ type: "sound", angle: 360, radius: SIGHT.awareness * 10 }) })]);
    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual([]);
    expect([group.vision.sight.drawn, group.vision.sight.preview.drawn]).toEqual([[], []]);
    expect(group.surfaceExposure.visible).toBe(false);
  });

  test("the rim of a raised surface is shown as far as far sight and the surroundings reach", () => {
    const group = visibility();
    const seeing = source({ farRim: rimOf("far rim") });
    seeing._getPolygonConfiguration = () => ({ type: "sight", angle: 180, source: { aroundRim: rimOf("rim around") } });
    global.canvas = { environment: DAY, effects: { visionSources: [seeing] } };

    draw(group);

    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual(["far rim", "rim around"]);
    expect(group.vision.light.mask.preview.drawn).toHaveLength(2);
    expect(group.surfaceExposure.visible).toBe(true);
  });

  test("without daylight the surroundings show nothing of the map, whatever light falls there: they are only heard", () => {
    const group = visibility();
    const seeing = source({ farRim: rimOf("far rim") });
    seeing._getPolygonConfiguration = () => ({ type: "sight", angle: 180, source: { aroundRim: rimOf("rim around") } });
    global.canvas = { environment: NIGHT, effects: { visionSources: [seeing] } };

    draw(group);

    expect(group.vision.light.mask.preview.drawn).toEqual([expect.objectContaining({ name: "far", radius: SIGHT.far * 10 })]);
    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual(["far rim"]);
  });

  test("who is blinded, perceives no light or has no sight on the map shows nothing, rim or not", () => {
    const group = visibility();
    const farRim = rimOf("far rim");
    global.canvas = { environment: DAY, effects: { visionSources: [source({ isBlinded: true, farRim }), source({ lightRadius: 0, farRim }), source({ hasActiveLayer: false, farRim })] } };

    draw(group);

    expect(group.vision.light.mask.preview.drawn).toEqual([]);
    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual([]);
    expect(group.surfaceExposure.visible).toBe(false);
  });

  describe("and what another sight shows of it", () => {
    /**
     * The token of a sight source, with the senses effects wrote on its actor and the sight chosen on it.
     * @param {Object} [senses] - The senses given, by id
     * @param {String} [chosen] - The sight chosen on the token
     * @returns {Object} The token
     */
    const looking = (senses, chosen) => ({ getLightRadius: metres => metres * 10, externalRadius: 10, actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } });
    let frame = 0;
    /**
     * The canvas stand-in with the sources looking, in a new frame.
     * @param {Object[]} sources - The sight sources
     * @param {Object[]} [placeables] - The tokens on the map
     * @returns {void}
     */
    const look = (sources, placeables = []) => {
      global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, effects: { visionSources: sources }, app: { ticker: { lastTime: ++frame } }, tokens: { placeables }, perception: { update: jest.fn() } };
    };
    const farOf = radius => ({ name: "far", radius, surfaceExposure: undefined });
    const own = { name: "own", radius: 10 };

    beforeEach(() => look([]));

    test("lidar shows its line of sight as far as it reaches and the token's own space, seen without light and not kept", () => {
      const group = visibility();
      look([source({ object: looking({ lidar: true }, "lidar") })]);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([farOf(1000), own]);
      expect(group.vision.sight.drawn).toEqual([]);
    });

    test("beside the picture of another sight the surroundings stay as plain sight shows them, and far sight is gone", () => {
      const group = visibility();
      look([source({ object: looking({ lidar: true, radar: true }, "lidar") }), source({ object: looking({ lidar: true, radar: true }, "radar") })]);

      draw(group);

      const around = group.vision.light.mask.preview.drawn;
      expect(around).toHaveLength(2);
      expect(around.map(shape => shape.config)).toEqual([expect.objectContaining({ angle: 360, radius: SIGHT.awareness * 10 }), expect.objectContaining({ angle: 360, radius: SIGHT.awareness * 10 })]);
    });

    test("a sight the token has but does not look with shows nothing, and plain sight shows as ever", () => {
      const group = visibility();
      const seeing = source({ object: looking({ lidar: true, enhancedVision: true, lowLight: true, infrared: true }) });
      look([seeing]);

      draw(group);

      expect(sightPictures(seeing)).toEqual([]);
      expect(group.vision.sight.preview.drawn).toEqual([]);
      expect(group.vision.light.mask.preview.drawn).toHaveLength(2);
    });

    test("each sight has its look, and only sight without light leaves plain sight on", () => {
      const all = { enhancedVision: true, lowLight: true, infrared: true, lidar: true, tRay: true, xRay: true, radar: true, sonar: true };
      const looks = Object.fromEntries(["lowLight", "infrared", "lidar", "tRay", "xRay", "radar", "sonar"].map(id => {
        const [picture] = sightPictures(source({ object: looking(all, id) }));
        return [id, [picture.id, picture.look, picture.plain, picture.reach, picture.depth]];
      }));

      // The picture of a sight that loses reach at walls tells what lies behind them.
      expect(looks).toEqual({
        lowLight: ["lowLight", "lowLight", true, 1000, false], infrared: ["infrared", "infrared", false, 1000, false], lidar: ["lidar", "points", false, 1000, false],
        tRay: ["tRay", "material", false, 200, true], xRay: ["xRay", "radiograph", false, 200, true], radar: ["radar", "sweep", false, 1000, true], sonar: ["sonar", "pulse", false, 200, false]
      });
    });

    test("radar and sonar show their picture all round, whichever way the token looks", () => {
      const radar = sightPictures(source({ object: looking({ radar: 60 }, "radar") }));
      const sonar = sightPictures(source({ object: looking({ sonar: true }, "sonar") }));

      expect([radar, sonar].map(parts => parts.length)).toEqual([1, 1]);
      expect(radar[0].shape).toBeInstanceOf(PIXI.Polygon);
      expect(radar[0].shape.points).toHaveLength(240);
      expect([0, 90, 180, 270].map(degrees => reachAt(radar[0].shape.points, degrees))).toEqual([600, 600, 600, 600]);
      expect(sonar[0].shape.config).toMatchObject({ angle: 360, radius: 200 });
    });

    test("radar shows the ground on through walls, half as far behind each and no further than a shielded one; windows, walls open from its side and other edges do not count", () => {
      const level = levelOf([
        edge(50, -20, 50, 20),
        edge(-20, 50, 20, 50, { sight: CONST.EDGE_SENSE_TYPES.NONE }),
        edge(-50, -20, -50, 20, { object: { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } } }),
        edge(-20, -50, 20, -50, { direction: 1 }),
        edge(50, 20, 20, 50, { type: "darkness" }),
        edge(-50, 20, -20, 50, { direction: 1 })
      ]);
      const seeing = source({ object: looking({ radar: 10 }, "radar"), level });

      const [picture] = sightPictures(seeing);
      const reach = degrees => reachAt(picture.shape.points, degrees);

      expect([reach(0), reach(90), reach(180), reach(270), reach(45)]).toEqual([75, 100, 50, 100, 100]);
      expect(reach(135)).toBeCloseTo((Math.hypot(35, 35) + 100) / 2, 5);
      expect(picture).toMatchObject({ id: "radar", look: "sweep", plain: false, reach: 100, fade: 40 });
      expect(picture.stopped).toHaveLength(picture.shape.points.length / 2);
      expect([0, 90, 180].map(degrees => stoppedAt(picture.shape.points, picture.stopped, degrees))).toEqual([false, false, true]);
      expect(level.asked).toHaveLength(1);
      expect(level.asked[0].rect).toEqual(new PIXI.Rectangle(-100, -100, 200, 200));
      expect(level.asked[0].options.includeOuterBounds).toBe(false);
    });

    test("t-rays and x-rays show the ground through walls along the field of view, x-rays past their first wall untouched", () => {
      const level = levelOf([edge(-200, 40, 200, 40), edge(-200, 60, 200, 60)]);
      const all = { enhancedVision: true, lowLight: true, infrared: true, tRay: 10, xRay: 10 };
      const shown = id => sightPictures(source({ object: looking(all, id), level }));

      const [tRay, own] = shown("tRay");
      const [xRay] = shown("xRay");

      expect(tRay.shape.points.slice(0, 2)).toEqual([0, 0]);
      expect([reachAt(tRay.shape.points, 90), reachAt(xRay.shape.points, 90)]).toEqual([65, 80]);
      expect([reachAt(tRay.shape.points, 0), reachAt(tRay.shape.points, 180)]).toEqual([100, 100]);
      expect(tRay.shape.points.filter((y, index) => index % 2 && y < -1e-9)).toEqual([]);
      expect([stoppedAt(tRay.shape.points, tRay.passed, 90), stoppedAt(tRay.shape.points, tRay.passed, 0)]).toEqual([[40, 60], []]);
      expect(tRay.passed).toHaveLength(tRay.shape.points.length / 2);
      expect([own.fade, own.reach, own.passed]).toEqual([0, 10, undefined]);
    });

    test("t-rays end behind a body they reach, x-rays pass it, and the picture follows the body when it moves", () => {
      global.CONFIG.specialStatusEffects = { INVISIBLE: "invisible", BLIND: "blind" };
      const all = { enhancedVision: true, lowLight: true, infrared: true, tRay: 10, xRay: 10 };
      const standing = (id, x, y) => ({ id, center: { x, y }, externalRadius: 10, document: { hidden: false, hasStatusEffect: () => false }, actor: {} });
      // Whether an outline holds a point.
      const holds = (points, x, y) => {
        let inside = false;
        for (let index = 0, before = points.length - 2; index < points.length; before = index, index += 2) {
          const [ax, ay, bx, by] = [points[index], points[index + 1], points[before], points[before + 1]];
          if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
        }
        return inside;
      };
      const body = standing("a", 0, 50);
      const behind = standing("b", 0, 80);
      const from = source({ object: looking(all, "tRay") });
      look([from], [body, behind, from.object]);

      const [tRay] = sightPictures(from);
      // The body's own space lies in the picture, the ground behind it does not, the ground beside it does.
      expect([reachAt(tRay.shape.points, 90), reachAt(tRay.shape.points, 60), reachAt(tRay.shape.points, 0)].map(Math.round)).toEqual([60, 100, 100]);
      expect([holds(tRay.shape.points, 0, 55), holds(tRay.shape.points, 0, 70), holds(tRay.shape.points, 40, 70)]).toEqual([true, false, true]);
      expect(Array.from(sightBodies(from).tokens)).toEqual([body]);
      expect(sightPictures(from)).toBe(sightPictures(from));
      expect(canvas.perception.update).not.toHaveBeenCalled();

      const [xRay] = sightPictures(source({ object: looking(all, "xRay") }));
      expect(Math.round(reachAt(xRay.shape.points, 90))).toBe(100);
      expect(xRay.bodies).toBeUndefined();

      body.center = { x: 50, y: 0.001 };
      look([from], [body, behind, from.object]);
      const [moved] = sightPictures(from);
      expect(moved.bodies).not.toBe(tRay.bodies);
      expect([holds(moved.shape.points, 0, 70), holds(moved.shape.points, 70, 0.001)]).toEqual([true, false]);
      expect(sightBodies(from).tokens.has(behind)).toBe(true);
      expect(canvas.perception.update).toHaveBeenCalledWith({ refreshVision: true });
    });

    test("the walls around a source are asked for once, until the source is set up anew", () => {
      const level = levelOf([edge(50, -20, 50, 20)]);
      const seeing = source({ object: looking({ radar: 10 }, "radar"), level });

      sightPictures(seeing);
      sightPictures(seeing);
      expect(level.asked).toHaveLength(1);

      seeing.updateId = 2;
      sightPictures(seeing);
      expect(level.asked).toHaveLength(2);
    });

    test("a sketching sight shows every wall around it that stops sight or movement, and any other sight shows none", () => {
      const level = levelOf([
        edge(50, -20, 50, 20),
        edge(-20, 50, 20, 50, { sight: CONST.EDGE_SENSE_TYPES.NONE }),
        edge(0, -50, 20, -50, { sight: CONST.EDGE_SENSE_TYPES.NONE, move: CONST.EDGE_SENSE_TYPES.NONE }),
        edge(50, 20, 20, 50, { type: "darkness" })
      ]);
      const radar = source({ object: looking({ radar: 10 }, "radar"), level });

      expect(wallLines(radar)).toEqual([{ ax: 50, ay: -20, bx: 50, by: 20 }, { ax: -20, ay: 50, bx: 20, by: 50 }]);
      expect(wallLines(radar)).toBe(wallLines(radar));
      expect(level.asked).toHaveLength(1);
      expect(level.asked[0].rect).toEqual(new PIXI.Rectangle(-100, -100, 200, 200));

      const all = { enhancedVision: true, lowLight: true, infrared: true, lidar: 10, tRay: 10, xRay: 10, sonar: 10 };
      expect(["lidar", "tRay", "xRay", "sonar"].map(id => wallLines(source({ object: looking(all, id), level })).length)).toEqual([2, 2, 2, 2]);
      expect(["lowLight", "infrared"].map(id => wallLines(source({ object: looking(all, id), level })))).toEqual([[], []]);
      expect(wallLines(source({ object: looking({ radar: 10 }), level }))).toEqual([]);
      expect(wallLines({ object: null })).toEqual([]);
    });

    describe("and round corners", () => {
      const corner = [50, -50, 50, 0, 100, 0, 100, 100, -50, 100, -50, -50];
      let backend;
      let create;
      let created;

      beforeAll(() => {
        backend = CONFIG.Canvas.polygonBackends.sound;
        create = backend.create;
      });
      beforeEach(() => { created = []; });
      afterEach(() => { backend.create = create; });

      /**
       * Lets every line of sight taken come out with an outline of its own.
       * @param {Function} outline - Returns the outline for the origin given and how many were taken before
       * @returns {void}
       */
      const sweeping = outline => {
        backend.create = (origin, config) => {
          created.push({ origin, config });
          return { name: `from ${origin.x}:${origin.y}`, points: outline(origin, created.length - 1) };
        };
      };

      test("sonar shows the ground behind a corner from a little way past it, no further from the figure than it reaches, and turns round a corner once", () => {
        sweeping((origin, before) => (before ? [50, 0, 20, 0, 20, 50, 80, 50] : corner));
        const seeing = source({ object: looking({ sonar: true }, "sonar") });

        const parts = sightPictures(seeing);

        expect(parts.map(part => [part.shape.name, part.look, part.reach, part.fade])).toEqual([["from 0:0", "pulse", 200, 40], ["from 55:0", "pulse", 200, 40]]);
        expect(created[0].config).toMatchObject({ type: "sound", useThreshold: false, angle: 360, radius: 200 });
        expect(created[1].config).toMatchObject({ type: "sound", useThreshold: false, angle: 360, boundaryShapes: [{ x: 0, y: 0, radius: 200 }] });
        expect(created[1].config.radius).toBeUndefined();
      });

      test("a corner of a shielded wall throws nothing back, glass that stops sound counts as a wall and a wall that lets sound pass does not", () => {
        sweeping(() => corner);
        const shield = { object: { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } } };
        const none = CONST.EDGE_SENSE_TYPES.NONE;
        const parts = edges => sightPictures(source({ object: looking({ sonar: true }, "sonar"), level: levelOf(edges) })).length;

        expect(parts([edge(50, -50, 50, 0, shield)])).toBe(1);
        expect(parts([edge(50, -50, 50, 0, { ...shield, sight: none })])).toBe(1);
        expect(parts([edge(50, -50, 50, 0)])).toBeGreaterThan(1);
        expect(parts([edge(50, -50, 50, 0, { ...shield, sound: none })])).toBeGreaterThan(1);
      });

      test("sonar follows a dozen corners and no more", () => {
        sweeping(origin => corner.map((value, index) => value + (index % 2 ? origin.y : origin.x)));

        expect(sightPictures(source({ object: looking({ sonar: true }, "sonar") }))).toHaveLength(13);
        expect(created).toHaveLength(13);
      });
    });

    describe("and what the map keeps of it", () => {
      class RenderTexture { constructor() { this.valid = true; } }
      class Graphics {
        clear() { this.drawn = []; return this; }
        beginFill(colour) { this.fill = colour; return this; }
        drawShape(shape) { this.drawn.push(shape); return this; }
        endFill() { return this; }
      }
      class Matrix { constructor(a, b, c, d, tx, ty) { Object.assign(this, { a, b, c, d, tx, ty }); } }
      const texture = new RenderTexture();
      let rendered;

      beforeAll(() => { global.PIXI = { ...global.PIXI, RenderTexture, Graphics, Matrix, BLEND_MODES: { MAX_COLOR: "max" } }; });
      beforeEach(() => { rendered = []; });

      /**
       * The canvas stand-in with the sources looking and a map that keeps what was seen.
       * @param {Object[]} sources - The sight sources
       * @param {Object} [fog] - What differs about what the map keeps
       * @returns {void}
       */
      const keeping = (sources, fog = {}) => {
        look(sources);
        Object.assign(canvas, {
          dimensions: { distancePixels: 10, sceneX: 300, sceneY: 200 },
          app: { renderer: { render: (object, options) => rendered.push({ drawn: [...object.drawn], fill: object.fill, blend: object.blendMode, options }) } },
          fog: { fogExploration: true, tokenVision: true, sprite: { texture }, ...fog }
        });
      };
      const lidar = changes => source({ object: looking({ lidar: true }, "lidar"), ...changes });

      test("what a sketching sight touches is written into it weakly and never over what was seen, once for every time the source is set up", () => {
        const seeing = lidar();
        keeping([seeing]);

        draw(visibility());
        draw(visibility());

        expect(rendered).toHaveLength(1);
        // Lidar reaches 1000 pixels and fades out over the last 40 of them.
        expect(rendered[0]).toMatchObject({ drawn: [farOf(960), own], blend: "max", options: { renderTexture: texture, clear: false, transform: { a: 1, d: 1, tx: -300, ty: -200 } } });
        expect(rendered[0].fill & 0xFFFF).toBe(0);
        expect(rendered[0].fill >> 16).toBeGreaterThan(0x3F);
        expect(rendered[0].fill >> 16).toBeLessThan(0x80);

        seeing.updateId = 2;
        draw(visibility());
        expect(rendered).toHaveLength(2);
      });

      test("a sight that passes walls keeps what it touches short of where it fades out, up to a shielded wall whole", () => {
        const radar = source({ object: looking({ radar: 10 }, "radar"), level: levelOf([edge(-200, 30, 200, 30, { object: { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } } })]) });
        keeping([radar]);

        draw(visibility());

        const [kept] = rendered[0].drawn;
        expect([reachAt(kept.points, 0), reachAt(kept.points, 270), reachAt(kept.points, 90)]).toEqual([60, 60, 30]);
      });

      test("nothing is written for plain sight, a sight in colours or a token being moved", () => {
        keeping([source(), source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "infrared") }), source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight"), light: { name: "clear" } }), lidar({ isPreview: true })]);

        draw(visibility());

        expect(rendered).toEqual([]);
      });

      test("nothing is written while the map keeps nothing, has no token vision, or its picture cannot be written to yet", () => {
        for (const fog of [{ fogExploration: false }, { tokenVision: false }, { sprite: { texture: { valid: true } } }, { sprite: { texture: Object.assign(new RenderTexture(), { valid: false }) } }]) {
          keeping([lidar()], fog);
          draw(visibility());
        }

        expect(rendered).toEqual([]);
      });
    });

    test("a sight that looks forward in place of plain sight shows the token's own space whole, without fading out", () => {
      const parts = sightPictures(source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "infrared"), x: 30, y: 40 }));

      expect(parts.map(part => [part.look, part.plain, part.reach, part.fade])).toEqual([["infrared", false, 1000, 40], ["infrared", false, 10, 0]]);
      expect(parts[1].shape).toEqual(own);
    });

    test("a sight that reaches beyond the whole line of sight shows all of it", () => {
      const seeing = source({ object: looking({ lidar: 600 }, "lidar") });

      expect(sightPictures(seeing)[0]).toEqual({ id: "lidar", look: "points", plain: false, depth: false, reach: 6000, sharp: 6000, shape: seeing.los, fade: 40 });
    });

    test("a picture that goes on past its sight's range says how far it is sharp, and plain sight without light is sharp all through", () => {
      const further = source({ object: looking({ lidar: { effect: "lidar", range: 30, extra: 20 } }, "lidar") });
      const short = source({ object: looking({ lidar: 20 }, "lidar") });
      const night = source({ object: looking({ lowLight: true }, "lowLight") });

      expect(sightPictures(further).map(part => [part.reach, part.sharp])).toEqual([[500, 300], [10, 10]]);
      expect(sightPictures(short)[0]).toMatchObject({ reach: 200, sharp: 200 });
      expect(sightPictures(night)[0]).toMatchObject({ plain: true, reach: 1000, sharp: 1000 });
    });

    test("sight without light shows far sight without light and keeps its clear sight known, and the surroundings stay as plain sight shows them", () => {
      const group = visibility();
      const seeing = source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight"), light: { name: "clear" } });
      look([seeing]);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([farOf(SIGHT.far * 10), own]);
      expect(group.vision.sight.drawn).toEqual([{ name: "clear" }]);
      const around = group.vision.light.mask.preview.drawn;
      expect(around).toHaveLength(1);
      expect(around[0].config).toMatchObject({ angle: 360, radius: SIGHT.awareness * 10 });
      expect(sightPictures(seeing).map(part => [part.look, part.plain, part.reach, part.fade])).toEqual([["lowLight", true, 1000, 40], ["lowLight", true, 10, 0]]);
    });

    test("a sight that works by echoes takes up the hearing: beside its picture the surroundings are not shown", () => {
      const group = visibility();
      const seeing = source({ object: looking({ sonar: true }, "sonar") });
      look([seeing]);

      draw(group);

      expect(group.vision.light.mask.preview.drawn).toEqual([]);
      expect(group.vision.sight.preview.drawn.length).toBeGreaterThan(0);
      expect([hearsAround(seeing.object), hearsAround(looking({ radar: true }, "radar")), hearsAround(looking({ sonar: true })), hearsAround(looking())]).toEqual([false, true, true, true]);
    });

    test("a token being moved keeps nothing known while it is only a preview", () => {
      const group = visibility();
      look([source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight"), light: { name: "clear" }, isPreview: true })]);

      draw(group);

      expect(group.vision.sight.drawn).toEqual([]);
      expect(group.vision.sight.preview.drawn).toHaveLength(2);
    });

    test("the rim of a raised surface is shown as far as the sight reaches, with or without light", () => {
      const group = visibility();
      look([source({ object: looking({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight"), light: { name: "clear", surfaceExposure: rimOf("clear rim") }, farRim: rimOf("far rim") })]);

      draw(group);

      expect(group.vision.sight.surfaceExposure.drawn).toEqual(["clear rim", "far rim"]);
      expect(group.vision.light.mask.surfaceExposure.drawn).toEqual([]);
      expect(group.surfaceExposure.visible).toBe(true);
    });

    test("blinded or without a token on the map, nothing is drawn", () => {
      const group = visibility();
      const blinded = source({ object: looking({ lidar: true }, "lidar"), isBlinded: true });
      look([blinded]);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([]);
      expect(sightPictures(blinded)).toEqual([]);
      expect(sightPictures({ los: {}, object: null })).toEqual([]);
      expect(sightPictures({ object: looking({ lidar: true }, "lidar") })).toEqual([]);
    });

    test("a picture is kept until the source moves, the sight reaches differently or another sight is chosen", () => {
      const token = looking({ lidar: true, radar: true }, "lidar");
      const seeing = source({ object: token });

      const first = sightPictures(seeing);
      expect(sightPictures(seeing)).toBe(first);

      seeing.updateId = 2;
      const moved = sightPictures(seeing);
      expect(moved).not.toBe(first);
      expect(moved).toEqual(first);

      token.actor.system.additionalSystems.senses.lidar = 50;
      expect(sightPictures(seeing)[0]).toEqual({ id: "lidar", look: "points", plain: false, depth: false, reach: 500, sharp: 500, shape: farOf(500), fade: 40 });

      token.document.flags.eclipsephase.sight = "radar";
      expect(sightPictures(seeing)[0]).toMatchObject({ id: "radar", reach: 1000 });

      token.actor.system.additionalSystems.senses.radar = false;
      expect(sightPictures(seeing)).toEqual([]);
    });
  });
});

describe("the lamp a figure carries in the dark", () => {
  const seeing = { sight: true, hidden: false, light: { dim: 0, bright: 0 }, daylight: false };

  test("a seeing token without a light of its own carries it where there is no daylight", () => {
    expect(carriesLamp(seeing)).toBe(true);
  });

  test("not in daylight, not hidden, not without sight, and not beside a light of its own", () => {
    const without = [{ daylight: true }, { hidden: true }, { sight: false }, { light: { dim: 5, bright: 0 } }, { light: { dim: 0, bright: 5 } }];

    expect(without.map(change => carriesLamp({ ...seeing, ...change }))).toEqual([false, false, false, false, false]);
  });

  test("a lamp switched off on the token does not shine, and it is on until then", () => {
    const flagged = lamp => ({ document: { flags: { eclipsephase: { lamp } } } });

    expect([carriesLamp({ ...seeing, off: true }), carriesLamp({ ...seeing, off: false })]).toEqual([false, true]);
    expect([lampOff(flagged(false)), lampOff(flagged(true)), lampOff(flagged(undefined)), lampOff({ document: {} }), lampOff(undefined)]).toEqual([true, false, false, false, false]);
  });

  test("switching a token's lamp sets up that token's light anew, and nobody's sight", () => {
    registerRuleSight();
    const update = global.__ep.hookHandlers.get("updateToken").at(-1);
    const object = { initializeLightSource: jest.fn() };
    const perception = jest.fn();
    global.canvas = { ready: true, perception: { update: perception }, tokens: { placeables: [] } };

    update({ object }, { flags: { eclipsephase: { lamp: false } } });
    update({ object }, { flags: { eclipsephase: { lamp: true } } });
    update({ object: null }, { flags: { eclipsephase: { lamp: false } } });
    update({ object }, { x: 5 });

    expect(object.initializeLightSource).toHaveBeenCalledTimes(2);
    expect(perception).not.toHaveBeenCalled();
  });

  test("it is a cone forward, and leaves the rest of the token's light as it is", () => {
    const worked = { x: 100, y: 200, rotation: 90, angle: 360, dim: 0, bright: 0, color: null };

    expect(lampLight(worked, toPixels)).toEqual({ x: 100, y: 200, rotation: 90, angle: LAMP.angle, dim: toPixels(LAMP.dim), bright: toPixels(LAMP.bright), color: null });
    expect(worked.angle).toBe(360);
  });

  test("the global light shines only while it is on and the darkness is one it covers", () => {
    const upToDusk = { active: true, data: { darkness: { min: 0, max: 0.5 } } };

    expect([shinesAt(upToDusk, 0), shinesAt(upToDusk, 0.5), shinesAt(upToDusk, 0.6)]).toEqual([true, true, false]);
    expect(shinesAt({ active: false, data: { darkness: { min: 0, max: 1 } } }, 0)).toBe(false);
    expect(shinesAt(undefined, 0)).toBe(false);
  });

  test("the lamps are lit or put out once when daylight goes or comes, not on every refresh", () => {
    registerRuleSight();
    const refresh = global.__ep.hookHandlers.get("lightingRefresh").at(-1);
    const token = { initializeLightSource: jest.fn() };
    global.canvas = { environment: { globalLightSource: { active: true, data: { darkness: { min: 0, max: 1 } } }, darknessLevel: 0 }, tokens: { placeables: [token] } };

    refresh();
    refresh();
    expect(token.initializeLightSource).toHaveBeenCalledTimes(1);

    canvas.environment.globalLightSource.active = false;
    refresh();
    refresh();
    expect(token.initializeLightSource).toHaveBeenCalledTimes(2);

    global.__ep.hookHandlers.get("canvasTearDown").at(-1)();
    refresh();
    expect(token.initializeLightSource).toHaveBeenCalledTimes(3);
  });
});

describe("what a figure hears close by", () => {
  let mode;

  beforeAll(() => {
    global.PIXI = { Filter: class Filter { constructor(vertex, fragment) { this.fragment = fragment; } } };
    foundry.canvas = {
      perception: {
        DetectionMode: class DetectionMode {
          constructor(data) { Object.assign(this, data); }
          static getDetectionFilter() { return undefined; }
          static _testCollision = jest.fn();
          _canDetect() { return false; }
          _testLOS() { return "cone"; }
        }
      }
    };
    global.CONFIG.Canvas = { detectionModes: {} };
    global.CONFIG.specialStatusEffects = { INVISIBLE: "invisible" };
    registerRuleSight();
    mode = CONFIG.Canvas.detectionModes[AWARENESS];
  });

  /**
   * A token stand-in under some conditions.
   * @param {String[]} statuses - The conditions on it
   * @returns {Object} The token
   */
  const under = (...statuses) => ({ document: { hasStatusEffect: id => statuses.includes(id) } });

  test("it reaches all round and stops at walls", () => {
    expect(mode).toMatchObject({ id: AWARENESS, angle: false, walls: true, tokenConfig: false });
  });

  test("it hears whoever is not invisible, whatever the listener's own eyes do", () => {
    expect([mode._canDetect({}, under()), mode._canDetect({}, under("blind")), mode._canDetect({}, under("invisible"))]).toEqual([true, true, false]);
  });

  test("a listener that looks with a sight working by echoes hears nobody beside it", () => {
    const listener = (senses, chosen) => ({ object: { actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } } });

    expect([mode._canDetect(listener({ sonar: true }, "sonar"), under()), mode._canDetect(listener({ radar: true }, "radar"), under()), mode._canDetect(listener({ sonar: true }), under())]).toEqual([false, true, true]);
  });

  test("what stops sound stops it as a wall does: a window, for one", () => {
    const collides = foundry.canvas.perception.DetectionMode._testCollision;
    const listener = { _getPolygonConfiguration: () => ({ type: "sight", radius: 5000, angle: 180, rotation: 90 }) };
    const test = { point: { x: 10, y: 20 } };
    collides.mockClear();

    collides.mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect(mode._testLOS(listener, {}, null, test)).toBe(false);
    collides.mockReturnValueOnce(false).mockReturnValueOnce(false);
    expect(mode._testLOS(listener, {}, null, test)).toBe(true);

    expect(collides.mock.calls.map(call => call[2])).toEqual([
      { type: "sight", radius: 5000, angle: 360, rotation: 90 }, { type: "sound", radius: 5000, angle: 360, rotation: 90 },
      { type: "sight", radius: 5000, angle: 360, rotation: 90 }, { type: "sound", radius: 5000, angle: 360, rotation: 90 }
    ]);
  });

  test("a wall stops it on every side, whichever way the listener looks", () => {
    const collides = foundry.canvas.perception.DetectionMode._testCollision;
    const listener = {
      los: { config: { type: "sight", radius: 5000, angle: 180, rotation: 90, boundaryShapes: [{ cone: true }], boundingBox: { x: 0, y: 0, width: 10, height: 10 } } },
      _getPolygonConfiguration: () => ({ type: "sight", radius: 5000, angle: 180, rotation: 90 })
    };
    const test = { point: { x: 10, y: 20 } };
    collides.mockClear();

    collides.mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect([mode._testLOS(listener, {}, null, test), mode._testLOS(listener, {}, null, test)]).toEqual([false, true]);

    const [source, tested, config] = collides.mock.calls[0];
    expect([source, tested]).toEqual([listener, test]);
    expect(config).toEqual({ type: "sight", radius: 5000, angle: 360, rotation: 90 });
  });
});

describe("the senses a figure has beyond plain sight", () => {
  /**
   * An actor stand-in with what effects wrote on it.
   * @param {Object} [senses] - The senses given, by id
   * @param {Object} [hidden] - The senses it is hidden from, by id
   * @returns {Object} The actor
   */
  const actor = (senses, hidden) => ({ system: { additionalSystems: { senses, hiddenFrom: hidden } } });

  test("an actor without any has none", () => {
    expect(actorSenses(actor())).toEqual({});
    expect(actorSenses(undefined)).toEqual({});
  });

  test("a sense reaches its usual range, or the range its effect names", () => {
    expect(actorSenses(actor({ infrared: true, radar: "true", sonar: 35, lidar: "250" }))).toEqual({ infrared: 100, lidar: 250, radar: 100, sonar: 35 });
  });

  test("a sense switched off, emptied or unknown is not there", () => {
    expect(actorSenses(actor({ infrared: false, lidar: "false", radar: 0, sonar: "", egoSense: null, tremor: true }))).toEqual({});
  });

  test("enhanced vision is a state of its own: it brings no sight along, and each sight reaches as far as it has of its own", () => {
    expect(actorSenses(actor({ enhancedVision: true }))).toEqual({});
    expect(actorSenses(actor({ enhancedVision: true, infrared: 40, lowLight: 60 }))).toEqual({ lowLight: 60, infrared: 40 });
    expect(actorSenses(actor({ lowLight: true }))).toEqual({ lowLight: 100 });
  });

  test("t-rays and x-rays need enhanced vision to be seen with", () => {
    expect(actorSenses(actor({ tRay: true, xRay: true }))).toEqual({});
    expect(actorSenses(actor({ tRay: true, xRay: 8, enhancedVision: true }))).toEqual({ tRay: 20, xRay: 8 });
    expect([SENSES.tRay.needs, SENSES.xRay.needs, SENSES.radar.needs]).toEqual([["enhancedVision"], ["enhancedVision"], undefined]);
  });

  test("a configuration describes a sight or sense by its effect, and what it leaves out is as the system's has it", () => {
    const short = configured({ effect: "radar", label: "Short Radar", range: 10, forward: true, walls: "block", needs: ["enhancedVision"] });
    const quiet = { effect: "sonar", kind: "sense" };
    const sensing = { effect: "egoSense", kind: "sight" };

    expect(short).toMatchObject({ kind: "sight", look: "sweep", blips: true, colour: SENSES.radar.colour, range: 10, forward: true, walls: "block", findsInvisible: true, needs: ["enhancedVision"], hides: "radar", effect: "radar", label: "Short Radar" });
    expect(configured({ effect: "lowLight" })).toMatchObject({ range: 30, extra: 70, plain: true, hides: "sight", effect: "lowLight", label: "" });
    expect([configured({ effect: "tRay" }).needs, configured({ effect: "tRay", needs: [] }).needs]).toEqual([["enhancedVision"], []]);
    // Whether it is a sight or a sense follows from its effect, whatever the configuration says.
    expect([configured(quiet).kind, configured(sensing).kind, configured(quiet) === configured(quiet)]).toEqual(["sight", "sense", true]);
    expect([{ effect: "tremor" }, {}, true, 40, "radar", null, undefined].map(configured)).toEqual([null, null, null, null, null, null, null]);
  });

  test("a sight's picture can go on past its range, and a figure reaches as far as both together", () => {
    const extra = data => configured({ effect: "radar", ...data }).extra;

    expect([extra({}), extra({ extra: 30 }), extra({ extra: "15" }), extra({ extra: -5 }), extra({ extra: "" }), extra({ extra: null })]).toEqual([0, 30, 15, 0, 0, 0]);
    expect([configured({ effect: "lowLight", extra: 0 }).extra, configured({ effect: "lowLight", extra: "" }).extra]).toEqual([0, 70]);
    expect(configured({ effect: "egoSense", extra: 30 }).extra).toBe(0);
    expect(actorSenses(actor({ lowLight: true, lidar: 60, radar: { effect: "radar", range: 20, extra: 30 }, ownEyes: { effect: "lowLight", range: 50, extra: 0 } }))).toEqual({ lowLight: 100, lidar: 60, radar: 50, ownEyes: 50 });
  });

  test("a sight is sharp as far as its range, and plain sight without light is clear that far", () => {
    const gifted = actor({ lowLight: true, lidar: 20, radar: { effect: "radar", range: 20, extra: 30 }, ownEyes: { effect: "lowLight", range: 50, extra: 0 } });
    const looking = chosen => ({ actor: gifted, document: { flags: { eclipsephase: { sight: chosen } } } });

    expect(["lowLight", "lidar", "radar", "ownEyes"].map(id => [senseRange(looking(id), id), sharpRange(looking(id), id)])).toEqual([[100, 30], [20, 20], [50, 20], [50, 50]]);
    // A range an effect names for a sight without an extra range is sharp all through, however far.
    expect(sharpRange({ actor: actor({ lidar: 600 }), document: { flags: { eclipsephase: { sight: "lidar" } } } }, "lidar")).toBe(600);
    expect(sharpRange(looking("lidar"), "radar")).toBe(0);
    expect([undefined, "lowLight", "ownEyes", "radar"].map(id => clearSight(looking(id)))).toEqual([SIGHT.clear, 30, 50, 20]);
  });

  test("a configuration names the kinds of body that stop a sight, and what highlights its user", () => {
    expect(BODY_KINDS).toEqual(["biomorph", "animal", "synthmorph", "bot", "vehicle"]);
    expect([configured({ effect: "lidar" }).bodies, configured({ effect: "lidar", bodies: ["synthmorph", "ghost", "bot"] }).bodies, configured({ effect: "lidar", bodies: [] }).bodies]).toEqual([undefined, ["synthmorph", "bot"], []]);
    expect(Object.fromEntries(Object.keys(SENSES).filter(id => SENSES[id].highlightedBy).map(id => [id, SENSES[id].highlightedBy]))).toEqual({
      lidar: ["lidar", "enhancedVision"], tRay: ["tRay", "enhancedVision"], xRay: ["xRay"], radar: ["radar"], sonar: ["sonar"]
    });
    expect([configured({ effect: "radar" }).highlightedBy, configured({ effect: "radar", highlightedBy: [] }).highlightedBy, configured({ effect: "infrared", highlightedBy: ["radar"] }).highlightedBy]).toEqual([["radar"], [], ["radar"]]);
  });

  test("a token gives itself away while it uses a sight or sense that one of the things named highlights", () => {
    const using = (senses, chosen) => ({ actor: actor(senses), document: { flags: { eclipsephase: { sight: chosen } } } });

    expect([givesAway(using({ radar: true }, "radar"), ["radar"]), givesAway(using({ radar: true }), ["radar"]), givesAway(using({ radar: true }, "radar"), ["sonar"])]).toEqual([true, false, false]);
    expect(givesAway(using({ pinger: { effect: "radar", label: "Pinger" } }, "pinger"), ["radar"])).toBe(true);
    expect(givesAway(using({ radar: { effect: "radar", highlightedBy: [] } }, "radar"), ["radar"])).toBe(false);
    expect(givesAway(using({ infrared: true }, "infrared"), ["infrared"])).toBe(false);
    // Lidar is highlighted by enhanced vision as well, radar is not; any one of those named is enough.
    expect([givesAway(using({ lidar: true }, "lidar"), ["enhancedVision"]), givesAway(using({ radar: true }, "radar"), ["enhancedVision"]), givesAway(using({ lidar: true }, "lidar"), ["sonar", "enhancedVision"])]).toEqual([true, false, true]);
    expect(givesAway(using({ radar: { effect: "radar", highlightedBy: ["infrared"] } }, "radar"), ["infrared"])).toBe(true);
    // A sense works beside any sight.
    expect([givesAway(using({ egoSense: { effect: "egoSense", highlightedBy: ["egoSense"] } }), ["egoSense"]), givesAway(using({ egoSense: true }), ["egoSense"])]).toEqual([true, false]);
    expect([givesAway(undefined, ["radar"]), givesAway(using({ radar: true }, "radar"), [])]).toEqual([false, false]);
  });

  test("an actor's sight is as its configuration says, under the system's name or under one of its own", () => {
    const scanner = { effect: "tRay", label: "Scanner", range: 15, needs: [] };
    const gifted = actor({ scanner, radar: { effect: "radar", range: 10 }, feeler: { effect: "electricalSense", range: 8 }, infrared: true, broken: { effect: "tremor" } });
    const looking = chosen => ({ actor: gifted, document: { flags: { eclipsephase: { sight: chosen } } } });

    expect(Object.entries(actorSenses(gifted))).toEqual([["infrared", 100], ["radar", 10], ["scanner", 15], ["feeler", 8]]);
    expect(actorSights(gifted)).toEqual([NORMAL, "infrared", "radar", "scanner"]);
    expect([senseOf(gifted, "radar").range, senseOf(gifted, "infrared"), senseOf(gifted, "scanner").look, senseOf(gifted, "tremor"), senseOf(undefined, "radar")]).toEqual([10, SENSES.infrared, "material", null, SENSES.radar]);
    expect([tokenSight(looking("scanner")), senseRange(looking("scanner"), "scanner"), senseRange(looking("radar"), "scanner"), senseRange(looking("radar"), "feeler"), seesPlainly(looking("scanner"))]).toEqual(["scanner", 15, 0, 8, false]);
    expect(sightChoices(looking("scanner"))).toEqual([
      { id: NORMAL, label: "ep2e.senses.normal", active: false },
      { id: "infrared", label: "ep2e.senses.infrared", active: false },
      { id: "radar", label: "ep2e.senses.radar", active: false },
      { id: "scanner", label: "Scanner", active: true, effect: "tRay" }
    ]);
    expect(actorSenses(actor({ scanner: { effect: "tRay", range: 15 } }))).toEqual({});
    expect(actorSenses(actor({ scanner: { effect: "tRay", range: 15, needs: ["infrared"] }, infrared: true }))).toEqual({ infrared: 100, scanner: 15 });
  });

  test("of the sights only the one the token looks with is in use, the senses beside it always", () => {
    const senses = { infrared: 100, lidar: 100, radar: 100, sonar: 20, electricalSense: 5, egoSense: 10 };

    expect(sensesInUse(senses)).toEqual({ electricalSense: 5, egoSense: 10 });
    expect(sensesInUse(senses, NORMAL)).toEqual({ electricalSense: 5, egoSense: 10 });
    expect(sensesInUse(senses, "sonar")).toEqual({ sonar: 20, electricalSense: 5, egoSense: 10 });
    expect(sensesInUse({ infrared: 100 }, "lidar")).toEqual({});
  });

  test("a token's range with a sight follows its actor and the sight chosen on it", () => {
    const token = chosen => ({ actor: actor({ infrared: true, radar: 60, egoSense: true }), document: { flags: { eclipsephase: { sight: chosen } } } });

    expect([senseRange(token(), "infrared"), senseRange(token("infrared"), "infrared"), senseRange(token("radar"), "radar"), senseRange(token("radar"), "infrared"), senseRange(token("sonar"), "sonar")]).toEqual([0, 100, 60, 0, 0]);
    expect([senseRange(token(), "egoSense"), senseRange(token("radar"), "egoSense")]).toEqual([10, 10]);
    expect(senseRange({ actor: null, document: {} }, "infrared")).toBe(0);
  });

  test("an effect hides an actor from single senses", () => {
    const cloaked = actor({}, { sight: true, infrared: "true", radar: false });

    expect(["sight", "infrared", "radar", "lidar"].map(id => hiddenFrom(cloaked, id))).toEqual([true, true, false, false]);
    expect(hiddenFrom(undefined, "sight")).toBe(false);
  });

  test("who each sense finds: nobody hidden from it, the invisible only by some, and through the eyes only while they see", () => {
    // Columns: a plain target, an invisible one, one hidden from this sense, a plain one for a blinded viewer.
    const expected = {
      lowLight: [true, false, false, false],
      infrared: [true, false, false, false],
      lidar: [true, false, false, false],
      tRay: [true, false, false, false],
      xRay: [true, true, false, false],
      radar: [true, true, false, true],
      sonar: [true, true, false, true],
      electricalSense: [true, true, false, true],
      egoSense: [true, true, false, true]
    };
    const found = Object.fromEntries(Object.keys(expected).map(id => [id, [
      senseFinds(SENSES[id], { blind: false }, { invisible: false, hidden: false }),
      senseFinds(SENSES[id], { blind: false }, { invisible: true, hidden: false }),
      senseFinds(SENSES[id], { blind: false }, { invisible: false, hidden: true }),
      senseFinds(SENSES[id], { blind: true }, { invisible: false, hidden: false })
    ]]));

    expect(found).toEqual(expected);
    expect(Object.keys(SENSES).sort()).toEqual(Object.keys(expected).sort());
    expect(senseFinds(SENSES.tremor, { blind: false }, { invisible: false, hidden: false })).toBe(false);
  });

  test("a token lists every sense, its reach worked out only when it is used", () => {
    const modes = ruleDetection({ radar: { enabled: false, range: 7 } });

    expect(modes.infrared).toEqual({ enabled: true, range: 0 });
    expect(modes.egoSense).toEqual({ enabled: true, range: 0 });
    expect(modes.radar).toEqual({ enabled: false, range: 7 });
    expect(modes[OWN]).toEqual({ enabled: true, range: 0 });
  });
});

describe("a sense that passes walls", () => {
  /**
   * A wall as the reach through walls takes it.
   * @param {Number} ax - Where it starts
   * @param {Number} ay - Where it starts
   * @param {Number} bx - Where it ends
   * @param {Number} by - Where it ends
   * @param {Boolean} [shielded] - Whether it is shielded
   * @returns {Object} The wall
   */
  const wall = (ax, ay, bx, by, shielded = false) => ({ ax, ay, bx, by, shielded });
  /**
   * The walls on a line, plain unless told otherwise.
   * @param {...(Number|Object)} walls - How far along each stands, or the wall itself
   * @returns {Object[]} The walls crossed
   */
  const crossing = (...walls) => walls.map(entry => (typeof entry === "number" ? { at: entry, shielded: false } : entry));
  const shielded = at => ({ at, shielded: true });
  const origin = { x: 0, y: 0 };

  test("a line meets the walls that stand across it, the nearest first", () => {
    const across = [wall(60, -10, 60, 10, true), wall(30, -10, 30, 10)];
    const missed = [wall(120, -10, 120, 10), wall(50, 10, 50, 20), wall(-20, -10, -20, 10), wall(0, 5, 100, 5)];

    expect(wallsCrossed(origin, { x: 100, y: 0 }, [...across, ...missed])).toEqual([{ at: 30, shielded: false }, { at: 60, shielded: true }]);
    expect(wallsCrossed(origin, { x: 100, y: 0 }, [])).toEqual([]);

    const [slanted] = wallsCrossed(origin, { x: 30, y: 40 }, [wall(0, 20, 30, 20)]);
    expect(slanted.at).toBeCloseTo(25, 9);
  });

  test("every wall takes half of what is left of the reach, and a wall beyond the reach takes nothing", () => {
    expect(reachThroughWalls(100, [])).toBe(100);
    expect(reachThroughWalls(100, crossing(20))).toBe(60);
    expect(reachThroughWalls(100, crossing(20, 40))).toBe(50);
    expect(reachThroughWalls(100, crossing(20, 70))).toBe(60);
    expect(reachThroughWalls(100, crossing(120))).toBe(100);
  });

  test("a sense with a wall free crosses that one untouched and loses half at the next", () => {
    expect(reachThroughWalls(100, crossing(20), { free: 1 })).toBe(100);
    expect(reachThroughWalls(100, crossing(20, 40), { free: 1 })).toBe(70);
    expect(reachThroughWalls(100, crossing(20, 40, 60), { free: 1 })).toBe(65);
  });

  test("a shielded wall stops it where the wall stands, free wall or not, unless it never gets that far", () => {
    expect(reachThroughWalls(100, crossing(shielded(20)))).toBe(20);
    expect(reachThroughWalls(100, crossing(shielded(20)), { free: 1 })).toBe(20);
    expect(reachThroughWalls(100, crossing(20, shielded(50)))).toBe(50);
    expect(reachThroughWalls(100, crossing(20, shielded(70)))).toBe(60);
  });

  test("walls no further apart than a wall is deep count as one", () => {
    expect(reachThroughWalls(100, crossing(20, 20.5), { depth: 1 })).toBe(60);
    expect(reachThroughWalls(100, crossing(20, 20.5))).toBe(40.25);
    expect(reachThroughWalls(100, crossing(20, 20.5, 40), { free: 1, depth: 1 })).toBe(70);
    expect(reachThroughWalls(100, crossing(20, shielded(20.5)), { depth: 1 })).toBe(20.5);
  });

  test("a line knows the walls it passes on its way: those that take reach or are spared, not one beyond its end, not a shielded one", () => {
    expect(wayThroughWalls(100, [])).toEqual({ reach: 100, passed: [] });
    expect(wayThroughWalls(100, crossing(20, 40))).toEqual({ reach: 50, passed: [20, 40] });
    expect(wayThroughWalls(100, crossing(20, 70))).toEqual({ reach: 60, passed: [20] });
    expect(wayThroughWalls(100, crossing(20, 40), { free: 1 })).toEqual({ reach: 70, passed: [20, 40] });
    expect(wayThroughWalls(100, crossing(20, 20.5, 40), { depth: 1 })).toEqual({ reach: 50, passed: [20, 40] });
    expect(wayThroughWalls(100, crossing(20, shielded(50)))).toEqual({ reach: 50, passed: [20] });
  });

  test("without walls the ground is the whole field: a circle all round, or the cone the token looks along from where it stands", () => {
    const from = { x: 10, y: 20 };
    const round = reachOutline(from, { radius: 100 }, []);
    const cone = reachOutline(from, { radius: 100, angle: 180, rotation: 0 }, []);
    const turned = reachOutline(from, { radius: 100, angle: 180, rotation: 90 }, []);
    const corner = (points, index) => points.slice(index * 2, index * 2 + 2).map(value => Math.round(value * 1e6) / 1e6 + 0);

    expect(round).toHaveLength(240);
    expect(reachAt(round, 0, 360, from)).toEqual(new Array(120).fill(100));

    expect(cone).toHaveLength(2 + 61 * 2);
    expect([corner(cone, 0), corner(cone, 1), corner(cone, 31), corner(cone, 61)]).toEqual([[10, 20], [110, 20], [10, 120], [-90, 20]]);
    expect([corner(turned, 0), corner(turned, 1), corner(turned, 31), corner(turned, 61)]).toEqual([[10, 20], [10, 120], [-90, 20], [10, -80]]);
  });

  test("behind a wall the ground reaches half as far, and the step lies right at the wall's ends", () => {
    const walls = [wall(50, -10, 50, 10)];
    const outline = reachOutline(origin, { radius: 100 }, walls);
    const end = Math.atan2(10, 50) * 180 / Math.PI;
    const behind = degrees => (50 / Math.cos(degrees * Math.PI / 180) + 100) / 2;

    expect(outline).toHaveLength(240 + 8);
    expect(reachAt(outline, 0)).toBe(75);
    expect(reachAt(outline, 9)).toBeCloseTo(behind(9), 5);
    expect(reachAt(outline, 12)).toBe(100);
    expect(reachAt(outline, end, 0.1)).toEqual([expect.any(Number), 100]);
    expect(reachAt(outline, end, 0.1)[0]).toBeCloseTo(behind(end), 1);
  });

  test("a wall whose ends lie out of reach or outside the cone adds no lines, and how the sense passes walls is handed on", () => {
    const near = [wall(50, -10, 50, 10)];

    expect(reachOutline(origin, { radius: 100 }, [wall(500, -10, 500, 10)])).toHaveLength(240);
    expect(reachOutline(origin, { radius: 100, angle: 180, rotation: 0 }, near)).toHaveLength(2 + 61 * 2 + 4);
    expect(reachAt(reachOutline(origin, { radius: 100 }, near, { free: 1 }), 0)).toBe(100);
  });

  test("every line of the ground says how it ends: where the reach runs out, also behind a wall, or at a shielded wall", () => {
    const walls = [wall(50, -10, 50, 10), wall(-50, -10, -50, 10, true)];
    const { points, stopped } = reachEnds(origin, { radius: 100 }, walls);
    const cone = reachEnds(origin, { radius: 100, angle: 180, rotation: 0 }, walls);
    const ending = degrees => [reachAt(points, degrees), stoppedAt(points, stopped, degrees)];

    expect(points).toEqual(reachOutline(origin, { radius: 100 }, walls));
    expect(stopped).toHaveLength(points.length / 2);
    expect([ending(0), ending(90), ending(180)]).toEqual([[75, false], [100, false], [50, true]]);
    expect(cone.stopped).toHaveLength(cone.points.length / 2);
    expect(cone.stopped[0]).toBe(false);
  });

  test("every line of the ground says how far out the walls stand that it passes", () => {
    const walls = [wall(50, -10, 50, 10), wall(60, -10, 60, 10), wall(-50, -10, -50, 10, true)];
    const { points, passed } = reachEnds(origin, { radius: 100 }, walls);
    const cone = reachEnds(origin, { radius: 100, angle: 180, rotation: 0 }, walls);

    expect(passed).toHaveLength(points.length / 2);
    expect([stoppedAt(points, passed, 0), stoppedAt(points, passed, 90), stoppedAt(points, passed, 180)]).toEqual([[50, 60], [], []]);
    expect(cone.passed).toHaveLength(cone.points.length / 2);
    expect(cone.passed[0]).toEqual([]);
  });

  test("the far side of a body stops a sense as shielded walls do, from the lines that just touch the body on round its back", () => {
    const origin = { x: 0, y: 0 };
    const walls = behindBody(origin, { x: 100, y: 0, radius: 20 });
    const ends = [walls[0], walls.at(-1)].map(wall => [wall.ax, wall.ay, wall.bx, wall.by]);
    // A line that just touches a body of radius 20 at 100 lies asin(0.2) off the way to its middle.
    const touching = Math.asin(0.2);

    expect(walls.every(wall => wall.shielded)).toBe(true);
    expect(walls.every((wall, index) => !index || (wall.ax === walls[index - 1].bx && wall.ay === walls[index - 1].by))).toBe(true);
    expect(Math.atan2(-ends[0][1], ends[0][0])).toBeCloseTo(touching, 9);
    expect(Math.atan2(ends[1][3], ends[1][2])).toBeCloseTo(touching, 9);
    expect(walls.flatMap(wall => [Math.hypot(wall.ax - 100, wall.ay), Math.hypot(wall.bx - 100, wall.by)]).every(away => Math.abs(away - 20) < 1e-9)).toBe(true);
    // Straight on, the sense ends at the body's back; just outside the touching lines nothing stops it.
    expect(wallsCrossed(origin, { x: 300, y: 3 }, walls).map(wall => [Math.round(wall.at), wall.shielded])).toEqual([[120, true]]);
    expect(wallsCrossed(origin, { x: 300, y: 300 * Math.tan(touching + 0.001) }, walls)).toEqual([]);
    expect(wallsCrossed(origin, { x: 300, y: 300 * Math.tan(touching - 0.001) }, walls)).toHaveLength(1);
    expect(wallsCrossed(origin, { x: 95, y: 5 }, walls)).toEqual([]);
    expect(behindBody(origin, { x: 10, y: 0, radius: 20 })).toEqual([]);
  });

  test("a picture shows a place in full, and less and less before the end of its reach and before the end of a line that nothing stops", () => {
    const part = { reach: 100, fade: 40 };

    expect([20, 60, 80, 100, 101].map(away => shownAlong(away, part))).toEqual([1, 1, 0.5, 0, 0]);
    expect([20, 30, 50, 70, 71].map(away => shownAlong(away, { ...part, end: 70 }))).toEqual([1, 1, 0.5, 0, 0]);
    expect([50, 70, 71, 80].map(away => shownAlong(away, { ...part, end: 70, stopped: true }))).toEqual([1, 0.84375, 0, 0]);
    expect([5, 10, 11].map(away => shownAlong(away, { reach: 10, fade: 0 }))).toEqual([1, 1, 0]);
  });

  test("a place lies in a field of view in full, less and less towards either side of it, and not at all outside", () => {
    const field = { facing: Math.PI / 2, half: Math.PI / 2, own: 10 };
    const edge = 8 * Math.PI / 180;
    const within = (x, y, looking = field) => inField({ x, y }, looking, edge, 10);

    expect([within(0, 100), within(100, 100), within(-100, 100), within(0, -100), within(100, -1)]).toEqual([1, 1, 1, 0, 0]);
    // Towards the side the last 8 degrees fade out, and close by a band of 10.
    expect(within(100, 100 * Math.tan(edge / 2))).toBeCloseTo(0.5, 2);
    expect(within(-100, 100 * Math.tan(edge / 2))).toBeCloseTo(0.5, 2);
    expect(within(20, 5)).toBeCloseTo(0.5, 9);
    expect([within(5, -5), within(0, -100, { ...field, half: Math.PI })]).toEqual([1, 1]);
    expect(within(-100, 5, { ...field, facing: -Math.PI / 2 })).toBe(0);
    expect(within(-100, -100, { ...field, facing: -Math.PI / 2 })).toBe(1);
  });
});

describe("where an echo turns round corners", () => {
  const origin = { x: 0, y: 0 };
  // A wall from (50, -50) ends at (50, 0); the line of sight goes on behind its end as far as (100, 0).
  const outline = [50, -50, 50, 0, 100, 0, 100, 100, -50, 100, -50, -50];
  const wall = (ax, ay, bx, by, shielded = false) => ({ ax, ay, bx, by, shielded });

  test("behind the end of a wall, a little way along the line that leads straight away from the origin", () => {
    expect(echoPoints(origin, outline, [], { step: 5 })).toEqual([{ x: 55, y: 0, corner: "50:0", hidden: 50 }]);
    expect(echoPoints(origin, outline, [wall(50, -50, 50, 0), wall(100, 0, 100, 100, true)], { step: 5 })).toHaveLength(1);
  });

  test("whichever way round the outline runs, and no further than half the line behind the corner", () => {
    const turned = [-50, -50, -50, 100, 100, 100, 100, 0, 50, 0, 50, -50];

    expect(echoPoints(origin, turned, [], { step: 5 })).toEqual([{ x: 55, y: 0, corner: "50:0", hidden: 50 }]);
    expect(echoPoints(origin, outline, [], { step: 40 })).toEqual([{ x: 75, y: 0, corner: "50:0", hidden: 50 }]);
  });

  test("not at a corner of a shielded wall, whichever end of the wall it is", () => {
    expect(echoPoints(origin, outline, [wall(50, -50, 50, 0, true)], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, outline, [wall(50.5, 0.5, 50, -50, true)], { step: 5 })).toEqual([]);
  });

  test("not where the origin itself is a corner of the outline, on a line too short to count, or without an outline", () => {
    const cone = [0, 0, 100, 0, 0, 100];
    const stub = [50, -50, 50, 0, 52, 0, 52, 100, -50, 100, -50, -50];

    expect(echoPoints(origin, cone, [], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, stub, [], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, undefined, [], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, [], [], { step: 5 })).toEqual([]);
  });

  test("not through a crack between two walls: beside the line behind the corner the line of sight must be wide enough", () => {
    // Between (50, -50)-(50, 0) and (50, 2)-(50, 50) a crack 2 wide lets a sliver of sight through.
    const crack = [50, -50, 50, 0, 200, 0, 200, 8, 50, 2, 50, 50, -50, 50, -50, -50];

    expect(echoPoints(origin, crack, [], { step: 5 }).map(echo => echo.corner).sort()).toEqual(["50:0", "50:2"]);
    expect(echoPoints(origin, crack, [], { step: 5, way: 2.5 })).toEqual([]);
    expect(echoPoints(origin, outline, [], { step: 5, way: 2.5 })).toEqual([{ x: 55, y: 0, corner: "50:0", hidden: 50 }]);
  });

  test("the corner that hides most comes first", () => {
    const two = [50, -50, 50, 0, 100, 0, 100, 100, 0, 100, 0, 40, -50, 40, -50, -50];

    expect(echoPoints(origin, two, [], { step: 5 }).map(echo => [echo.corner, echo.hidden])).toEqual([["0:40", 60], ["50:0", 50]]);
  });

  test("past a wall that lies along the line: the corner is where that wall ends, never a point on the wall", () => {
    // A wall runs on from (50, 0) to (70, 0), edge-on to the origin; the open line starts behind it.
    const along = [wall(50, -50, 50, 0), wall(50, 0, 70, 0)];

    expect(echoPoints(origin, outline, along, { step: 5 })).toEqual([{ x: 75, y: 0, corner: "70:0", hidden: 30 }]);
    expect(echoPoints(origin, outline, [wall(70, 0.5, 50, -0.5)], { step: 5 })[0].corner).toBe("70:0");
    expect(echoPoints(origin, outline, [wall(40, 0, 60, 0), wall(60, 0, 80, 0)], { step: 5 })[0]).toMatchObject({ x: 85, corner: "80:0", hidden: 20 });
  });

  test("not along a line that is a wall from end to end, and a wall that only starts at the corner and leads away changes nothing", () => {
    expect(echoPoints(origin, outline, [wall(50, 0, 100, 0)], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, outline, [wall(50, 0, 98, 0)], { step: 5 })).toEqual([]);
    expect(echoPoints(origin, outline, [wall(50, 0, 70, 20)], { step: 5 })).toEqual([{ x: 55, y: 0, corner: "50:0", hidden: 50 }]);
  });

  test("in front of a wall that lies along the line further on, as far as the open stretch before it allows", () => {
    expect(echoPoints(origin, outline, [wall(70, 0, 100, 0)], { step: 5 })).toEqual([{ x: 55, y: 0, corner: "50:0", hidden: 20 }]);
    expect(echoPoints(origin, outline, [wall(52, 0, 70, 0)], { step: 5 })[0].corner).toBe("70:0");
  });

  test("from a whole pixel, and from none that a wall parts from the ground seen beside the line", () => {
    expect(echoPoints(origin, outline, [], { step: 5.4, way: 2.5 })[0]).toMatchObject({ x: 55, y: 0 });
    expect(echoPoints(origin, outline, [], { step: 5.6, way: 2.5 })[0]).toMatchObject({ x: 56, y: 0 });
    // A wall leaves the corner at a flat angle on the seen side: at (55, 0) the echo would stand behind it.
    expect(echoPoints(origin, outline, [wall(50, 0, 100, 3)], { step: 5, way: 2.5 })).toEqual([]);
    expect(echoPoints(origin, outline, [wall(50, 0, 100, -3)], { step: 5, way: 2.5 })).toHaveLength(1);
  });

  test("a shielded wall along the line throws nothing back from its far end", () => {
    expect(echoPoints(origin, outline, [wall(50, 0, 70, 0, true)], { step: 5 })).toEqual([]);
  });

  test("measured on a map: a wall seen almost edge-on is passed, the echo is taken from behind its end", () => {
    // The view from (1500, 722) ends along a line from (1288, 729) to (1143, 734.1); the wall from
    // (1288, 729) to (1234, 731) lies along it, less than a pixel off.
    const from = { x: 1500, y: 722 };
    const seen = [1143, 734.1, 1288, 729, 1288, 613, 1284, 496, 1506, 489, 1511, 649, 1665, 647, 1665, 735, 1666, 879, 1181.6, 886.4, 1161.1, 838.3, 1147.7, 787.7, 1143.2, 755.6];
    const map = [wall(1234, 731, 1288, 729), wall(1288, 729, 1288, 613), wall(1232, 659, 1234, 731), wall(1145, 887, 1142, 662), wall(1418, 883, 1145, 887)];
    const [echo, ...others] = echoPoints(from, seen, map, { step: 8.3, way: 4.2 });

    expect(others).toEqual([]);
    expect(echo.corner).toBe("1234:731");
    expect([echo.x, echo.y]).toEqual([1226, 731]);
    expect(Math.round(echo.hidden)).toBe(91);
  });

  test("measured on a map: a wall seen exactly edge-on from end to end gives no echo", () => {
    const from = { x: 1284, y: 488 };
    const seen = [1769.5, 485.8, 1743, 489, 1506, 489, 1284, 496, 1284, 729.1];
    const map = [wall(1506, 489, 1743, 489), wall(1506, 489, 1511, 649), wall(1408, 492, 1506, 489)];

    expect(echoPoints(from, seen, map, { step: 8.3, way: 4.2 }).map(echo => echo.corner)).not.toContain("1506:489");
  });
});

describe("whom a sense finds by the body", () => {
  const bodies = [["biomorph"], ["biomorph", "cyberbrain"], ["animal"], ["synthmorph"], ["synthmorph", "cyberbrain"], ["bot"], ["vehicle"], ["infomorph"]];

  test("ego sense finds living bodies, one that runs a cyberbrain in full as well", () => {
    expect(bodies.map(kinds => senseShows(SENSES.egoSense, kinds))).toEqual(["full", "full", "full", null, null, null, null, null]);
  });

  test("electrical sense finds machines, and a living body that runs a cyberbrain only faintly", () => {
    expect(bodies.map(kinds => senseShows(SENSES.electricalSense, kinds))).toEqual([null, "dimmed", null, "full", "full", "full", "full", null]);
  });

  test("t-rays, x-rays and radar tell what lies behind walls from what lies before them, and bodies stop lidar and t-rays", () => {
    expect(Object.keys(SENSES).filter(id => SENSES[id].kind === "sight" && SENSES[id].walls === "halve")).toEqual(["tRay", "xRay", "radar"]);
    expect(Object.keys(SENSES).filter(id => SENSES[id].shadows)).toEqual(["lidar", "tRay"]);
  });

  test("every other sight and sense finds any body, radar a living one only faintly", () => {
    const others = Object.keys(SENSES).filter(id => !SENSES[id].targets);

    expect(others).toEqual(["lowLight", "infrared", "lidar", "tRay", "xRay", "radar", "sonar"]);
    expect(others.filter(id => id !== "radar").flatMap(id => bodies.map(kinds => senseShows(SENSES[id], kinds))).every(shows => shows === "full")).toBe(true);
    expect(Object.keys(SENSES).filter(id => SENSES[id].faintly)).toEqual(["radar"]);
    expect(bodies.map(kinds => senseShows(SENSES.radar, kinds))).toEqual(["dimmed", "dimmed", "dimmed", "full", "full", "full", "full", "full"]);
  });
});

describe("recognising others by a sense", () => {
  let modes;
  let outline;
  let seen;
  let inRange;
  let inAngle;

  beforeAll(() => {
    outline = class {
      static defaultUniforms = { outlineColor: [1, 1, 1, 1], knockout: true, wave: false };
      static _createFragmentShader() { return "uniform bool wave;\n void main() { gl_FragColor = texColor + oColor; }"; }
      static create = jest.fn(function (options) { return { outline: options, uniforms: { ...this.defaultUniforms, ...options }, shader: this._createFragmentShader() }; });
    };
    global.PIXI = { ...global.PIXI, ...SHAPES, Filter: class Filter { constructor(vertex, fragment, uniforms) { Object.assign(this, { fragment, uniforms: { ...uniforms } }); } } };
    foundry.canvas = {
      rendering: { filters: { OutlineOverlayFilter: outline } },
      placeables: { Token: class Token {} },
      perception: {
        DetectionMode: class DetectionMode {
          constructor(data) { Object.assign(this, data); }
          static DETECTION_TYPES = { SIGHT: 0, OTHER: 3 };
          static getDetectionFilter() { return undefined; }
          static _testCollision = jest.fn();
          toObject() { return { ...this }; }
          testVisibility(visionSource, mode, config) { seen.push({ mode, config }); return "tested"; }
          _canDetect(visionSource, target) { return !target?.unseen; }
          _testPoint() { return "core"; }
          _testRange() { return inRange; }
          _testAngle() { return inAngle; }
          _testLOS() { return "cone"; }
        }
      }
    };
    const Core = foundry.canvas.perception.DetectionMode;
    global.CONFIG.Canvas = { visionModes: { basic: {} }, detectionModes: { basicSight: new Core({ id: "basicSight", walls: true }), lightPerception: new Core({ id: "lightPerception", walls: true }) } };
    global.CONFIG.specialStatusEffects = { INVISIBLE: "invisible", BLIND: "blind" };
    foundry.utils.Color = { fromRGB: ([red, green, blue]) => (Math.round(red * 255) << 16) + (Math.round(green * 255) << 8) + Math.round(blue * 255) };
    registerRuleSight();
    modes = CONFIG.Canvas.detectionModes;
  });

  beforeEach(() => {
    seen = [];
    inRange = true;
    inAngle = true;
  });

  /**
   * The body an actor is in, as far as it decides what the actor counts as.
   * @param {String} type - The morph's type: "bio", "synth" or "info"
   * @param {Object} [options] - What differs from a plain morph
   * @param {Boolean} [options.cyberbrain] - Whether the body runs a cyberbrain
   * @param {String} [options.chassis] - The chassis, when the body is a vehicle item
   * @returns {Object} What the actor holds for it
   */
  const body = (type, { cyberbrain = false, chassis } = {}) => {
    const items = [chassis ? { id: "body", type: "vehicle", system: { chassisType: chassis } } : { id: "body", type: "morph", system: { type } }];
    if (cyberbrain) items.push({ id: "brain", type: "ware", system: { boundTo: "body" }, effects: [{ changes: [{ key: CYBERBRAIN_MARKER, value: true }] }] });
    return { type: "character", items: { get: id => items.find(item => item.id === id), some: test => items.some(test) }, system: { activeMorph: "body", physical: { activeMorphType: type } } };
  };
  /**
   * A token stand-in, 10 pixels to the metre.
   * @param {Object} [options] - What it has
   * @param {Object} [options.senses] - Its actor's senses
   * @param {Object} [options.hidden] - The senses its actor is hidden from
   * @param {String[]} [options.statuses] - The conditions on it
   * @param {String} [options.active] - The sight chosen on it
   * @param {Object} [options.body] - The body its actor is in; a biomorph without one
   * @param {String} [options.uuid] - Its actor's uuid
   * @param {Object[]} [options.sensed] - Whom its actor's opposed senses found, uuid and superior each
   * @returns {Object} The token
   */
  const token = ({ senses, hidden, statuses = [], active, body: inBody, uuid, sensed } = {}) => ({
    getLightRadius: metres => metres * 10,
    actor: { ...inBody, uuid, effects: sensed ? [{ disabled: false, getFlag: (scope, key) => scope === "eclipsephase" && key === SENSED_FLAG ? sensed : undefined }] : [], system: { ...inBody?.system, additionalSystems: { senses, hiddenFrom: hidden } } },
    document: { flags: { eclipsephase: { sight: active } }, hasStatusEffect: id => statuses.includes(id) }
  });
  /**
   * A vision source stand-in for a token.
   * @param {Object} [options] - What the token has
   * @returns {Object} The source
   */
  const source = options => ({ object: token(options), _getPolygonConfiguration: () => ({ type: "sight", angle: 180, rotation: 90 }) });

  test("each sight and sense has a mode: through the eyes it follows the field of view, and only ego sense passes walls", () => {
    const shape = Object.fromEntries(Object.keys(SENSES).map(id => [id, [modes[id].angle, modes[id].walls, modes[id].tokenConfig, modes[id].type]]));

    expect(shape).toEqual({
      lowLight: [true, true, false, 3], infrared: [true, true, false, 3], lidar: [true, true, false, 3], tRay: [true, true, false, 3], xRay: [true, true, false, 3],
      radar: [false, true, false, 3], sonar: [false, true, false, 3], electricalSense: [false, true, false, 3], egoSense: [false, false, false, 3]
    });
    expect(modes.radar).toMatchObject({ id: "radar", label: "ep2e.senses.radar" });
  });

  test("no sight and no sense finds a token the GM hides", () => {
    const listed = { enabled: true, range: 0 };
    const hiddenToken = Object.assign(new foundry.canvas.placeables.Token(), token(), { document: { hidden: true } });
    const shownToken = Object.assign(new foundry.canvas.placeables.Token(), token(), { document: { hidden: false } });
    const config = object => ({ object, tests: [] });

    expect(modes.electricalSense.testVisibility(source({ senses: { electricalSense: true } }), listed, config(hiddenToken))).toBe(false);
    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40 }, active: "infrared" }), listed, config(hiddenToken))).toBe(false);
    expect(seen).toHaveLength(0);
    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40 }, active: "infrared" }), listed, config(shownToken))).toBe("tested");
  });

  test("how much of a found token's conditions shows follows the sight or sense that found it", () => {
    expect(Object.fromEntries(Object.entries(SENSES).map(([id, sense]) => [id, sense.states ?? "all"]))).toEqual({
      lowLight: "all", infrared: "all", xRay: "all", lidar: "posture", tRay: "posture", radar: "none", sonar: "none", egoSense: "none", electricalSense: "none"
    });
    expect(configured({ effect: "egoSense", label: "Machine Sense", range: 10 }).states).toBe("none");

    const listed = { enabled: true, range: 0 };
    const found = Object.assign(new foundry.canvas.placeables.Token(), token({ uuid: "Actor.found" }), { document: { hidden: false }, isOwner: false });
    const feeling = { senses: { egoSense: true }, sensed: [{ uuid: "Actor.found", superior: 0 }] };
    const through = (id, options) => {
      perceiveAnew(found);
      modes[id].testVisibility(source(options), listed, { object: found, tests: [] });
      return statesPerceived(found);
    };
    const wasGM = game.user.isGM;
    try {
      game.user.isGM = false;
      expect(statesPerceived(found)).toBe("all");
      expect(through("infrared", { senses: { infrared: true }, active: "infrared" })).toBe("all");
      expect(through("egoSense", feeling)).toBe("none");
      expect(through("infrared", { senses: { infrared: true } })).toBe("all");
      found.isOwner = true;
      expect(through("egoSense", feeling)).toBe("all");
      game.user.isGM = true;
      expect(through("egoSense", feeling)).toBe("none");
      expect([1, 2, 3].map(superior => through("egoSense", { ...feeling, sensed: [{ uuid: "Actor.found", superior }] }))).toEqual(["none", "all", "all"]);
    } finally {
      game.user.isGM = wasGM;
    }
  });

  test("a sight recognises as far as it reaches while the token looks with it, a sense beside any sight", () => {
    const listed = { enabled: true, range: 0 };
    const config = { tests: [] };

    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40 }, active: "infrared" }), listed, config)).toBe("tested");
    expect(seen).toEqual([{ mode: { enabled: true, range: 40 }, config }]);
    expect(listed.range).toBe(0);

    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40 } }), listed, config)).toBe(false);
    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40, radar: true }, active: "radar" }), listed, config)).toBe(false);
    expect(modes.radar.testVisibility(source({ active: "radar" }), listed, config)).toBe(false);
    expect(seen).toHaveLength(1);

    expect(modes.electricalSense.testVisibility(source({ senses: { electricalSense: true } }), listed, config)).toBe("tested");
    expect(modes.egoSense.testVisibility(source({ senses: { egoSense: 25, radar: true }, active: "radar" }), listed, config)).toBe("tested");
    expect(seen.slice(1).map(call => call.mode.range)).toEqual([5, 25]);
  });

  test("a sight configured differently under the system's name is tested as its configuration says", () => {
    const listed = { enabled: true, range: 0 };
    const config = { tests: [] };

    expect(modes.radar.testVisibility(source({ senses: { radar: { effect: "radar", range: 10, forward: true } }, active: "radar" }), listed, config)).toBe("tested");
    expect([seen[0].mode.range, modes.radar.angle, modes.radar.walls]).toEqual([10, true, true]);

    expect(modes.radar.testVisibility(source({ senses: { radar: true }, active: "radar" }), listed, config)).toBe("tested");
    expect([seen[1].mode.range, modes.radar.angle, modes.radar.walls]).toEqual([100, false, true]);
  });

  test("one more mode stands for the sights and senses a figure has under names of their own", () => {
    const listed = { enabled: true, range: 0 };
    const config = { tests: [] };
    const scanner = { effect: "tRay", range: 15, needs: [], shadows: false };
    const feeler = { effect: "electricalSense", range: 8, walls: "ignore" };
    const pinger = { effect: "radar", range: 30 };
    const own = modes[OWN];

    expect(own.testVisibility(source({ senses: { radar: true }, active: "radar" }), listed, config)).toBe(false);
    expect(own.testVisibility(source({ senses: { scanner } }), listed, config)).toBe(false);
    expect(seen).toHaveLength(0);

    expect(own.testVisibility(source({ senses: { scanner }, active: "scanner" }), listed, config)).toBe("tested");
    expect([own.walls, own.angle]).toEqual([true, true]);
    expect(own.testVisibility(source({ senses: { scanner, feeler } }), listed, config)).toBe("tested");
    expect([own.walls, own.angle]).toEqual([false, false]);
    expect(seen.map(call => call.mode.range)).toEqual([15, 8]);
    expect(own.using).toBeNull();

    // Who is hidden from the effect's own sense escapes a sight under another name as well, and its mark is the effect's.
    own.using = { id: "pinger", sense: configured(pinger) };
    expect([token(), token({ hidden: { radar: true } }), token({ hidden: { pinger: true } })].map(target => own._canDetect(source({ senses: { pinger }, active: "pinger" }), target))).toEqual([true, false, true]);
    expect(own.constructor.getDetectionFilter()).toBe(blipMark(SENSES.radar.colour));
    own.using = null;
  });

  test("who it finds follows the conditions on both and what hides the target", () => {
    const plain = token();
    const invisible = token({ statuses: ["invisible"] });
    const absorbing = token({ hidden: { radar: true } });
    const blinded = source({ statuses: ["blind"] });

    expect([plain, invisible, absorbing].map(target => modes.radar._canDetect(source(), target))).toEqual([true, true, false]);
    expect([plain, invisible, absorbing].map(target => modes.infrared._canDetect(source(), target))).toEqual([true, false, true]);
    expect([modes.infrared._canDetect(blinded, plain), modes.radar._canDetect(blinded, plain)]).toEqual([false, true]);
  });

  test("sight without light passes over who is hidden from sight", () => {
    const cloaked = token({ hidden: { sight: true } });
    const other = token({ hidden: { lowLight: true, infrared: true } });

    expect([token(), cloaked, other].map(target => modes.lowLight._canDetect(source(), target))).toEqual([true, false, true]);
    expect(modes.infrared._canDetect(source(), cloaked)).toBe(true);
  });

  test("an all-round sense is stopped by walls on every side, one through the eyes looks along the cone", () => {
    const collides = foundry.canvas.perception.DetectionMode._testCollision;
    const viewer = source();
    const test = { point: { x: 10, y: 20 } };
    collides.mockClear();
    collides.mockReturnValueOnce(true).mockReturnValueOnce(false);

    expect([modes.radar._testLOS(viewer, {}, null, test), modes.radar._testLOS(viewer, {}, null, test)]).toEqual([false, true]);
    expect(collides.mock.calls[0]).toEqual([viewer, test, { type: "sight", angle: 360, rotation: 90 }]);
    expect(modes.infrared._testLOS(viewer, {}, null, test)).toBe("cone");
    expect(modes.egoSense._testLOS(viewer, {}, null, test)).toBe("cone");
    expect(collides).toHaveBeenCalledTimes(2);
  });

  test("whom a sketching sight or a sense recognises is drawn as one outline, whom radar recognises as a blip, and whom sight without light, infrared or a scan with points of light recognises as that picture shows them", () => {
    const machine = token({ body: body("synth") });
    const drawn = Object.fromEntries(Object.keys(SENSES).map(id => {
      modes[id]._canDetect(source(), machine);
      return [id, modes[id].constructor.getDetectionFilter()];
    }));
    const white = sensedFilter();

    expect(Object.keys(SENSES).filter(id => drawn[id] === white)).toEqual(["xRay"]);
    expect(drawn.egoSense).toBe(blipMark(SENSES.egoSense.colour));
    expect(SENSES.egoSense.colour).toBe(MIST.colours.pink);
    // Whom a figure only hears is a blip as well, a white one.
    const sound = blipMark(WAVES.colours.heard.inner, true);
    expect(modes[AWARENESS].constructor.getDetectionFilter()).toBe(sound);
    expect([sound.tint, sound.nameless]).toEqual([0xffffff, true]);
    // A blip that is not nameless is another mark, whatever its colour.
    expect([sound === blipMark(WAVES.colours.heard.inner), blipMark(SENSES.radar.colour).nameless]).toEqual([false, false]);
    expect(drawn.electricalSense).toBe(blipMark(SENSES.electricalSense.colour));
    expect(SENSES.electricalSense.colour).toEqual([1, 0.75, 0.2]);
    expect(drawn.tRay).toBe(sensedFilter(SENSES.tRay.colour));
    expect(drawn.sonar).toBe(sensedFilter(SENSES.sonar.colour));
    expect(drawn.radar).toBe(blipMark(SENSES.radar.colour));
    expect([drawn.lowLight, drawn.infrared, drawn.lidar]).toEqual([undefined, undefined, undefined]);
    expect(outline.create.mock.calls[0][0]).toMatchObject({ knockout: true });
    expect(modes.radar).toBeInstanceOf(modes.infrared.constructor);
  });

  test("a blip is one mark per colour and kind that stands in place of its token, and no filter", () => {
    const blip = blipMark(SENSES.radar.colour);

    expect(blipMark([...SENSES.radar.colour])).toBe(blip);
    expect(blipMark()).not.toBe(blip);
    expect(blip).toEqual({ alone: true, colour: [...SENSES.radar.colour], tint: 0xd9052e, nameless: false, aura: false });
    // The same blip with an aura around it is another mark.
    expect([blipMark(SENSES.radar.colour, false, true).aura, blipMark(SENSES.radar.colour, false, true) === blip]).toEqual([true, false]);
    expect(blipMark().tint).toBe(0xffffff);
    expect(blip.uniforms).toBeUndefined();
    expect(sensedFilter().alone).toBeUndefined();
  });

  test("the picture of a blip is a full spot in its middle and a glow that fades out to nothing at its rim", () => {
    const size = 64;
    const bytes = blipPixels(size);
    // Along the row through the middle, counted in the token's radius from the middle outwards.
    const at = away => bytes[(size / 2 * size + Math.round(size / 2 + away / BLIP.glow * size / 2)) * 4 + 3];

    expect(bytes).toHaveLength(size * size * 4);
    expect(at(0)).toBe(255);
    expect(at(BLIP.spot * 0.5)).toBe(255);
    expect(at(BLIP.spot * 1.1)).toBeLessThan(Math.round(BLIP.shine * 255));
    expect(at(BLIP.spot * 1.1)).toBeGreaterThan(at(BLIP.glow * 0.8));
    expect(at(BLIP.glow * 0.8)).toBeGreaterThan(0);
    expect([bytes[3], bytes[(size - 1) * 4 + 3], bytes[bytes.length - 1]]).toEqual([0, 0, 0]);
    // Its colours are taken down by its alpha already.
    const middle = (size / 2 * size + 40) * 4;
    expect([bytes[middle], bytes[middle + 1], bytes[middle + 2]]).toEqual([bytes[middle + 3], bytes[middle + 3], bytes[middle + 3]]);

    // A picture with a spot and glow of its own: the usual ones give the usual picture, the flash of a sweep a wider spot and a stronger glow.
    const flash = blipPixels(size, 0, { spot: SWEEP.flash.spot, shine: SWEEP.flash.shine });
    const flashed = away => flash[(size / 2 * size + Math.round(size / 2 + away / BLIP.glow * size / 2)) * 4 + 3];
    expect(blipPixels(size, 0, { spot: BLIP.spot, shine: BLIP.shine })).toEqual(bytes);
    expect(flashed(BLIP.spot * 0.9)).toBe(255);
    expect(flashed(BLIP.spot * 1.1)).toBeGreaterThan(at(BLIP.spot * 1.1));
    expect(flashed(BLIP.glow * 0.8)).toBeGreaterThan(at(BLIP.glow * 0.8));
  });

  test("ego sense recognises the living bodies it found and electrical sense machines, a living body with a cyberbrain faintly only to electrical sense, and hiding does not escape ego sense", () => {
    const bodies = {
      bio: body("bio"), pod: body("bio", { cyberbrain: true }), beast: body("bio", { chassis: "animal" }),
      synth: body("synth"), shell: body("synth", { cyberbrain: true }), bot: body("synth", { chassis: "robot" }), car: body("synth", { chassis: "vehicle" }), info: body("info")
    };
    const sensed = Object.keys(bodies).map(name => ({ uuid: name, superior: 0 }));
    const found = id => Object.fromEntries(Object.entries(bodies).map(([name, inBody]) => {
      const finds = modes[id]._canDetect(source({ sensed }), token({ body: inBody, uuid: name }));
      return [name, finds && (modes[id].constructor.faint ? "dimmed" : "full")];
    }));

    expect(found("egoSense")).toEqual({ bio: "full", pod: "full", beast: "full", synth: false, shell: false, bot: false, car: false, info: false });
    expect(found("electricalSense")).toEqual({ bio: false, pod: "dimmed", beast: false, synth: "full", shell: "full", bot: "full", car: "full", info: false });

    // Ego sense finds only the bodies its opposed tests found; hiding from it cost the async's roll instead.
    expect(modes.egoSense._canDetect(source(), token({ body: bodies.bio, uuid: "bio" }))).toBe(false);
    expect(modes.egoSense._canDetect(source({ sensed: [{ uuid: "beast", superior: 1 }] }), token({ body: bodies.bio, uuid: "bio" }))).toBe(false);
    expect(modes.egoSense._canDetect(source({ sensed }), token({ body: bodies.pod, uuid: "pod", hidden: { egoSense: true } }))).toBe(true);
    expect(modes.electricalSense._canDetect(source(), token({ body: bodies.pod, uuid: "pod", hidden: { electricalSense: true } }))).toBe(false);
    // Both find a living body with a cyberbrain; the token is asked ego sense first, so its waves show.
    const order = Object.keys(ruleDetection({}));
    expect(order.indexOf("egoSense")).toBeLessThan(order.indexOf("electricalSense"));
    expect(order.indexOf("egoSense")).toBeGreaterThan(order.indexOf("sonar"));

    modes.egoSense._canDetect(source({ sensed }), token({ body: bodies.pod, uuid: "pod" }));
    modes.xRay._canDetect(source(), token({ body: bodies.pod }));
    expect(modes.xRay.constructor.getDetectionFilter()).toBe(sensedFilter());
  });

  test("whom t-rays recognise is outlined in the colour of their picture, and the next sense outlines in white again", () => {
    modes.tRay._canDetect(source(), token({ body: body("bio") }));
    const tinted = modes.tRay.constructor.getDetectionFilter();

    expect(tinted).toBe(sensedFilter(SENSES.tRay.colour));
    expect(tinted).not.toBe(sensedFilter());
    expect(tinted.outline).toMatchObject({ knockout: true, outlineColor: [...SENSES.tRay.colour, 1] });
    expect(sensedFilter([...SENSES.tRay.colour])).toBe(tinted);

    modes.xRay._canDetect(source(), token({ body: body("bio") }));
    expect(modes.xRay.constructor.getDetectionFilter()).toBe(sensedFilter());
  });

  test("an outline is drawn with Foundry's own filter, which takes a strength for the whole outline", () => {
    const filter = sensedFilter();

    expect(filter.uniforms).toMatchObject({ strength: 1, fill: 0, knockout: true, wave: false, outlineColor: [1, 1, 1, 1] });
    expect(filter.shader).toContain("uniform float strength;");
    expect(filter.shader).toContain("uniform float fill;");
    expect(filter.shader).toContain("gl_FragColor = (mix(texColor, outlineColor * texAlpha, fill) + oColor) * strength;");
  });

  test("the mark of whom a sight recognises is as strong as its picture where it shows them best, that of whom a sense recognises is full", () => {
    global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: 0 } } };
    const at = y => ({ point: { x: 0, y } });
    const listed = { enabled: true, range: 0 };
    const from = (senses, active, edges = [edge(-200, 40, 200, 40)]) => ({
      ...source({ senses, active }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf(edges), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 }
    });
    // Foundry asks a mode whether it can detect somebody before it tests where.
    const strength = (viewer, id, tests, target = { ...token({ body: body("synth") }), center: { x: 0, y: -60 } }) => {
      modes[id]._canDetect(viewer, target);
      modes[id].testVisibility(viewer, listed, { object: target, tests });
      return markStrength(target);
    };
    const radar = (tests, edges) => strength(from({ radar: 10 }, "radar", edges), "radar", tests);

    expect(markStrength({})).toBe(1);
    // Radar reaches 100, the wall at 40 leaves it 70 along that line, and it fades over the last 40.
    // Its wiper points straight up at the start, where the token stands: nothing has faded yet.
    expect(radar([at(20)])).toBe(1);
    expect(radar([at(60)])).toBe(0.15625);
    expect(radar([at(75), at(60), at(50)])).toBe(0.5);
    expect(radar([at(75)])).toBe(0);
    expect(radar([at(-80)])).toBe(0.5);
    // Before a shielded wall the picture does not fade, and neither does the mark.
    const shield = { object: { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } } };
    expect(radar([at(38)], [edge(-200, 40, 200, 40, shield)])).toBe(1);
    // Electrical sense reaches 100 here, fades over its last quarter, and the wall at 40 leaves it 70 along that line; its blip flickers.
    const sensed = tests => strength(from({ electricalSense: 10 }), "electricalSense", tests);
    const left = flicker(0, { x: 0, y: -60 }).strength;
    expect(sensed([at(20)])).toBeCloseTo(left, 10);
    expect(sensed([at(60)])).toBeCloseTo(shownAlong(60, { reach: 100, fade: 25, end: 70 }) * left, 10);
    expect(sensed([at(60)])).toBeLessThan(sensed([at(20)]));
    expect(sensed([at(69), at(60), at(30)])).toBeCloseTo(left, 10);
    expect(sensed([at(-80)])).toBeCloseTo(shownAlong(80, { reach: 100, fade: 25 }) * left, 10);
    expect(sensed([at(-99)])).toBeLessThan(0.05);
    // A living body with a cyberbrain is recognised only faintly: its blip is weaker by the fixed part.
    const pod = { ...token({ body: body("bio", { cyberbrain: true }) }), center: { x: 0, y: -60 } };
    expect(strength(from({ electricalSense: 10 }), "electricalSense", [at(20)], pod)).toBeCloseTo(BLIP.faint * left, 10);
    // Ego sense reaches 100 here whatever walls stand in its way, fades over its last quarter, does not flicker, and a cyberbrain does not weaken it.
    const living = { ...token({ body: body("bio") }), center: { x: 0, y: -60 } };
    const felt = (tests, target = living) => strength(from({ egoSense: 10 }), "egoSense", tests, target);
    expect([felt([at(20)]), felt([at(70)]), felt([at(-70)])]).toEqual([1, 1, 1]);
    expect(felt([at(90)])).toBeCloseTo(shownAlong(90, { reach: 100, fade: 25 }), 10);
    expect(felt([at(99)])).toBeLessThan(0.05);
    expect(felt([at(20)], pod)).toBe(1);
    // Hearing reaches 100 here and fades over its last quarter; walls it does not pass are Foundry's to test.
    const heard = tests => strength(from(), AWARENESS, tests, living);
    expect([heard([at(20)]), heard([at(70)]), heard([at(-75)])]).toEqual([1, 1, 1]);
    expect(heard([at(90)])).toBeCloseTo(shownAlong(90, { reach: 100, fade: 25 }), 10);
    expect(heard([at(99)])).toBeLessThan(0.05);
    expect(heard([at(99), at(40)])).toBe(1);
  });

  test("a blip of mist drifts round in a loop: pink in the middle, dark violet and thin towards the rim, nothing beyond it", () => {
    const size = 64;
    const middle = size / 2;
    const at = (bytes, away) => { const spot = (middle * size + middle + Math.round(away * middle)) * 4; return Array.from(bytes.slice(spot, spot + 4)); };
    const start = mistPixels(size, 0);
    const alphas = bytes => Array.from(bytes).filter((unused, index) => index % 4 === 3);

    // The same picture comes back after a full round, and pictures in between differ.
    expect(Array.from(mistPixels(size, 1))).toEqual(Array.from(start));
    expect(Array.from(mistPixels(size, 0.25))).not.toEqual(Array.from(start));
    // Premultiplied: no colour is brighter than its own cover.
    expect(Array.from(start).every((value, index) => index % 4 === 3 || value <= start[index - (index % 4) + 3])).toBe(true);
    // Thick in the middle, thin by the rim, nothing in the corners.
    expect(at(start, 0)[3]).toBeGreaterThan(110);
    expect(at(start, 0.95)[3]).toBeLessThan(at(start, 0)[3] / 4);
    expect([start[3], start[start.length - 1]]).toEqual([0, 0]);
    // Pink in the middle, red ahead of blue; dark violet further out, blue ahead of red.
    const [inner, outer] = [at(start, 0), at(start, 0.85)];
    expect(inner[0]).toBeGreaterThan(inner[2]);
    expect(inner[0] / inner[3]).toBeGreaterThan(0.9);
    expect(outer[2]).toBeGreaterThan(outer[0]);
    expect(outer[2] / outer[3]).toBeLessThan(0.8);
    // Every picture covers about as much: the mist drifts, it does not come and go.
    const covers = [0, 0.25, 0.5, 0.75].map(phase => alphas(mistPixels(size, phase)).reduce((sum, alpha) => sum + alpha, 0));
    expect(Math.min(...covers) / Math.max(...covers)).toBeGreaterThan(0.8);
    expect([MIST.every, MIST.frames]).toEqual([6, 72]);
  });

  test("ego sense shows a blip of mist that runs through its pictures in its own time, the same picture for all in the calm state", () => {
    expect(SENSES.egoSense).toMatchObject({ mist: true, blips: true });
    expect(SENSES.egoSense.waves).toBeUndefined();
    const here = { x: 0, y: 0 };
    const step = MIST.every * 1000 / MIST.frames;
    const run = Array.from({ length: MIST.frames + 1 }, (unused, index) => waveFrame(index * step + step / 2, here, MIST));
    expect(run.slice(0, MIST.frames)).toEqual(Array.from({ length: MIST.frames }, (unused, index) => index));
    expect(run[MIST.frames]).toBe(0);
  });

  test("a blip of waves is rings in its own colours that run outward and fade out by the rim, the same picture again when the next wave starts", () => {
    const size = 64;
    const middle = size / 2;
    const at = (bytes, away) => { const spot = (middle * size + middle + Math.round(away * middle)) * 4; return Array.from(bytes.slice(spot, spot + 4)); };
    const magenta = { inner: [1, 0.3, 0.85], outer: [0.45, 0.2, 0.95] };
    const start = wavePixels(size, 0, magenta);

    // A wave stands in the middle when it starts; half a wave's way out lies the trough before the last one.
    expect(at(start, 0)[3]).toBeGreaterThan(200);
    expect(at(start, 0.5 / WAVES.rings)[3]).toBeLessThan(10);
    expect(at(start, 1 / WAVES.rings)[3]).toBeGreaterThan(at(start, 2 / WAVES.rings)[3]);
    expect(at(start, 2 / WAVES.rings)[3]).toBeGreaterThan(at(start, 3 / WAVES.rings)[3]);
    expect(at(start, 3 / WAVES.rings)[3]).toBeGreaterThan(0);
    // By the rim and in the corners nothing is left.
    expect([at(start, 0.98)[3], start[3], start[start.length - 1]]).toEqual([0, 0, 0]);
    // Half the way on, the waves stand where the troughs were.
    const half = wavePixels(size, 0.5, magenta);
    expect(at(half, 0)[3]).toBeLessThan(10);
    expect(at(half, 0.5 / WAVES.rings)[3]).toBeGreaterThan(150);
    // Inside a wave is magenta, further out violet: red falls off against blue.
    const [inner, outer] = [at(start, 0), at(start, 2 / WAVES.rings)];
    expect(inner[0] / inner[3]).toBeGreaterThan(0.9);
    expect(inner[0]).toBeGreaterThan(inner[2]);
    expect(outer[2]).toBeGreaterThan(outer[0] * 1.5);
    expect(inner[1]).toBeLessThan(inner[0] * 0.5);
    // The waves of what is heard are the same rings, white inside and grey further out.
    const plain = wavePixels(size, 0, WAVES.colours.heard);
    expect(Array.from(plain).filter((unused, index) => index % 4 === 3)).toEqual(Array.from(start).filter((unused, index) => index % 4 === 3));
    const [white, grey] = [at(plain, 0), at(plain, 2 / WAVES.rings)];
    expect([white[0], white[1], white[2]]).toEqual([white[3], white[3], white[3]]);
    expect([grey[0], grey[1]]).toEqual([grey[2], grey[2]]);
    expect(grey[0] / grey[3]).toBeLessThan(0.7);
    expect(grey[0] / grey[3]).toBeGreaterThan(0.45);
    // The waves of an aura are white, leave the middle empty and start at the figure's rim.
    const kin = WAVES.colours.kin;
    const aura = wavePixels(size, 0, kin);
    expect([at(aura, 0)[3], at(aura, kin.from - 0.1)[3]]).toEqual([0, 0]);
    expect(at(aura, kin.from + 0.001)[3]).toBeGreaterThan(200);
    expect(at(aura, kin.from + (1 - kin.from) * 0.5 / kin.rings)[3]).toBeLessThan(10);
    expect([at(aura, 0.98)[3] < 25, aura[3]]).toEqual([true, 0]);
    const ring = at(aura, kin.from + 0.001);
    expect([ring[0], ring[1], ring[2]]).toEqual([ring[3], ring[3], ring[3]]);
    expect([kin.from, kin.rings]).toEqual([0.6, 2]);
    // Three or four waves show at a time, a new one every second and a half or so.
    expect([WAVES.rings, WAVES.every, WAVES.frames]).toEqual([3.5, 1.6, 32]);
  });

  test("the waves of a blip run through all their pictures from one wave to the next, at an even pace, and not in step from place to place", () => {
    const here = { x: 0, y: 0 };
    const step = WAVES.every * 1000 / WAVES.frames;
    const run = Array.from({ length: WAVES.frames * 2 }, (unused, index) => waveFrame(index * step + step / 2, here));

    expect(run.slice(0, WAVES.frames)).toEqual(Array.from({ length: WAVES.frames }, (unused, index) => index));
    expect(run.slice(WAVES.frames)).toEqual(run.slice(0, WAVES.frames));
    expect(waveFrame(step / 2, { x: 300, y: 120 })).not.toBe(waveFrame(step / 2, here));
  });

  test("a blip that flickers keeps its strength and its grain for a moment and jumps with the next, never below the least left of it, and differently from place to place", () => {
    const here = { x: 100, y: 50 };
    const moment = FLICKER.every * 1000;
    const moments = Array.from({ length: 40 }, (unused, index) => flicker(index * moment + 1, here));

    expect(flicker(1, here)).toEqual(flicker(moment - 1, here));
    expect(moments.every(({ strength }) => strength >= FLICKER.least && strength <= 1)).toBe(true);
    expect(moments.every(({ frame }) => Number.isInteger(frame) && frame >= 0 && frame < FLICKER.frames)).toBe(true);
    expect(new Set(moments.map(({ strength }) => strength.toFixed(3))).size).toBeGreaterThan(30);
    expect(new Set(moments.map(({ frame }) => frame)).size).toBe(FLICKER.frames);
    expect(Math.max(...moments.map(({ strength }) => strength))).toBeGreaterThan(0.9);
    expect(flicker(1, { x: 300, y: 50 })).not.toEqual(flicker(1, here));
    // Slow enough to look at: nine jumps a second, and never less than three fifths of the blip left.
    expect([FLICKER.every, FLICKER.least]).toEqual([0.11, 0.6]);
  });

  test("the pictures of a blip with a grain are the blip broken up into specks, each picture differently, none brighter than the blip without", () => {
    const size = 64;
    const clean = blipPixels(size);
    const [first, second] = [blipPixels(size, 1), blipPixels(size, 2)];
    const alphas = bytes => Array.from({ length: size * size }, (unused, index) => bytes[index * 4 + 3]);

    expect(alphas(first).every((alpha, index) => alpha <= alphas(clean)[index])).toBe(true);
    expect(alphas(first).some((alpha, index) => alpha < alphas(clean)[index] * (1 - FLICKER.grain / 2))).toBe(true);
    expect(Math.min(...alphas(first).map((alpha, index) => alpha / Math.max(alphas(clean)[index], 1)).filter((part, index) => alphas(clean)[index] > 100))).toBeGreaterThanOrEqual(1 - FLICKER.grain - 0.02);
    expect(alphas(first)).not.toEqual(alphas(second));
    // A speck is one shade of the blip: in the bright middle, pixels of one speck have lost the same part of their light.
    const at = (bytes, x, y) => bytes[(y * size + x) * 4 + 3];
    const middle = size / 2;
    expect(at(first, middle, middle) / at(clean, middle, middle)).toBeCloseTo(at(first, middle + FLICKER.speck - 1, middle + FLICKER.speck - 1) / at(clean, middle + FLICKER.speck - 1, middle + FLICKER.speck - 1), 1);
    // The grain is fine and light: specks two pixels wide that lose a third of their light at most.
    expect([FLICKER.speck, FLICKER.grain]).toEqual([2, 0.35]);
    // The colours are taken down with the alpha.
    const spot = (middle * size + middle) * 4;
    expect([first[spot], first[spot + 1], first[spot + 2]]).toEqual([first[spot + 3], first[spot + 3], first[spot + 3]]);
  });

  test("a blip of radar fades behind the wiper and lights up again when it comes round, and a living body's blip is weaker throughout", () => {
    global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: 0 } } };
    const viewer = { ...source({ senses: { radar: 10 }, active: "radar" }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } };
    // Straight up from the viewer, where the wiper starts.
    const standing = inBody => ({ ...token({ body: body(inBody) }), center: { x: 0, y: -20 } });
    const [machine, living] = [standing("synth"), standing("bio")];
    for (const target of [machine, living]) {
      modes.radar._canDetect(viewer, target);
      modes.radar.testVisibility(viewer, { enabled: true, range: 0 }, { object: target, tests: [{ point: { x: 0, y: -20 } }] });
    }
    const after = part => {
      canvas.app.ticker.lastTime = part * SWEEP.turn * 1000;
      return [markStrength(machine), markStrength(living)];
    };
    const behind = part => sweptAgo(-Math.PI / 2, sweepTurn(part * SWEEP.turn * 1000));

    expect(after(0)).toEqual([SWEEP.blips.most, SWEEP.faint.most]);
    expect(after(0.5)[0]).toBeCloseTo(afterglow(behind(0.5), SWEEP.blips, SWEEP.lead), 10);
    expect(after(0.5)[1]).toBeCloseTo(afterglow(behind(0.5), SWEEP.faint, SWEEP.lead), 10);
    expect(after(0.5)[0]).toBeLessThan(after(0.25)[0]);
    expect(after(0.9)[0]).toBeGreaterThanOrEqual(SWEEP.blips.least);
    expect(after(0.9)[1]).toBeLessThan(after(0.9)[0]);
    expect(after(1)[0]).toBeCloseTo(SWEEP.blips.most, 6);
  });

  test("the outline of whom sonar recognises lights up as the pulse passes and fades until the next one, later the further off it stands", () => {
    global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: 0 } } };
    const viewer = { ...source({ senses: { sonar: true }, active: "sonar" }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 }, _getPolygonConfiguration: () => ({}) };
    // Open ground all round: one room, no corner to turn.
    const backends = CONFIG.Canvas.polygonBackends;
    CONFIG.Canvas.polygonBackends = { sound: { create: () => ({ points: [-300, -300, 300, -300, 300, 300, -300, 300], contains: () => true }) } };
    // Sonar reaches 200 pixels here: one stands at a quarter of that, one at three quarters.
    const standing = away => ({ ...token({ body: body("synth") }), center: { x: 0, y: -away } });
    const [near, far] = [standing(50), standing(150)];
    for (const target of [near, far]) {
      modes.sonar._canDetect(viewer, target);
      modes.sonar.testVisibility(viewer, { enabled: true, range: 0 }, { object: target, tests: [{ point: target.center }] });
    }
    CONFIG.Canvas.polygonBackends = backends;
    const after = part => {
      canvas.app.ticker.lastTime = part * PULSE.every * 1000;
      return [markStrength(near), markStrength(far)];
    };
    const passedNear = 0.25 * PULSE.travel;
    const passedFar = 0.75 * PULSE.travel;

    expect(after(passedNear)[0]).toBeCloseTo(PULSE.marks.most, 6);
    expect(after(passedNear)[1]).toBeLessThan(PULSE.marks.most);
    expect(after(passedFar)[1]).toBeCloseTo(PULSE.marks.most, 6);
    expect(after(passedFar)[0]).toBeLessThan(PULSE.marks.most);
    expect(after(0.5)[0]).toBeCloseTo(afterglow(0.5 - passedNear, PULSE.marks, PULSE.lead), 10);
    expect(after(0.5)[0]).toBeLessThan(after(0.5)[1]);
    expect(Math.min(...after(0.99 + passedNear - 0.5))).toBeGreaterThanOrEqual(PULSE.marks.least);
  });

  test("a blip no wiper passes over is weaker for a body recognised only faintly, by a fixed part", () => {
    expect(BLIP.faint).toBeGreaterThan(0);
    expect(BLIP.faint).toBeLessThan(1);
  });

  test("an outline is told how strongly it shows and drawn as a filter; a blip is put on the token as a picture in its colour and strength, and the token's frame fades with it", () => {
    global.canvas = { app: { ticker: { lastTime: 0 } } };
    const sprites = [];
    global.PIXI = {
      ...global.PIXI, SCALE_MODES: { LINEAR: 1 }, ALPHA_MODES: { PMA: 2 },
      Texture: { fromBuffer: jest.fn((bytes, width, height, options) => ({ bytes, width, height, options })) },
      Sprite: class Sprite { constructor(texture) { Object.assign(this, { texture, anchor: { set: jest.fn() }, position: { set: jest.fn() } }); sprites.push(this); } }
    };
    const standing = filter => ({ detectionFilter: filter, w: 40, h: 40, externalRadius: 20, center: { x: 100, y: 50 }, border: { alpha: 1 }, addChild: jest.fn(child => child) });
    const [blipped, second, outlined] = [standing(blipMark(SENSES.radar.colour)), standing(blipMark()), standing(sensedFilter())];

    expect([readyMark(blipped), readyMark(second)]).toEqual([null, null]);
    expect(readyMark(outlined)).toBe(outlined.detectionFilter);
    readyMark(blipped);

    expect(sprites).toHaveLength(2);
    expect(blipped.addChild).toHaveBeenCalledTimes(1);
    // Nothing says these bodies are recognised only faintly, so their blips are the large ones.
    expect(blipped.blip).toMatchObject({ width: 40 * BLIP.glow * BLIP.full, height: 40 * BLIP.glow * BLIP.full, tint: 0xd9052e, alpha: 1, visible: true, eventMode: "none" });
    expect(BLIP.full).toBe(1.5);
    expect(blipped.blip.position.set).toHaveBeenLastCalledWith(20, 20);
    expect(blipped.blip.anchor.set).toHaveBeenCalledWith(0.5);
    expect(second.blip.tint).toBe(0xffffff);
    // Every blip is drawn from the one picture.
    expect(PIXI.Texture.fromBuffer).toHaveBeenCalledTimes(1);
    expect(PIXI.Texture.fromBuffer.mock.calls[0].slice(1)).toEqual([BLIP.size, BLIP.size, { scaleMode: 1, alphaMode: 2 }]);
    expect(second.blip.texture).toBe(blipped.blip.texture);
    expect(outlined.detectionFilter.uniforms.strength).toBe(1);
    expect([outlined.blip, outlined.border.alpha]).toEqual([undefined, 1]);

    // The blip of a living body, which radar recognises only faintly, is the small one.
    global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: 0 } } };
    const viewer = { ...source({ senses: { radar: 10 }, active: "radar" }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } };
    const living = { ...token({ body: body("bio") }), ...standing(blipMark(SENSES.radar.colour)), center: { x: 0, y: -20 } };
    modes.radar._canDetect(viewer, living);
    modes.radar.testVisibility(viewer, { enabled: true, range: 0 }, { object: living, tests: [{ point: { x: 0, y: -20 } }] });
    readyMark(living);
    expect([living.blip.width, living.blip.alpha, living.border.alpha]).toEqual([40 * BLIP.glow, SWEEP.faint.most, SWEEP.faint.most]);

    // The wiper has just passed it: the blip flashes in the flash's colour, drawn from its brightest picture, and the frame has the same colour.
    const rgb = colour => foundry.utils.Color.fromRGB(colour);
    const mixed = fresh => rgb(SENSES.radar.colour.map((part, index) => part + (SWEEP.flash.colour[index] - part) * fresh));
    const brightest = living.blip.texture;
    expect(markFreshness(living)).toBe(1);
    expect([living.blip.tint, living.border.tint]).toEqual([rgb(SWEEP.flash.colour), rgb(SWEEP.flash.colour)]);
    expect(brightest).not.toBe(blipped.blip.texture);
    // Half a turn later it has settled part of the way: a picture in between, a colour in between.
    canvas.app.ticker.lastTime = SWEEP.turn * 500;
    readyMark(living);
    expect(markFreshness(living)).toBeCloseTo(Math.exp(-0.5 * SWEEP.faint.fades), 10);
    expect([living.blip.texture === brightest, living.blip.texture === blipped.blip.texture]).toEqual([false, false]);
    expect([living.blip.tint, living.border.tint]).toEqual([mixed(Math.exp(-0.5 * SWEEP.faint.fades)), mixed(Math.exp(-0.5 * SWEEP.faint.fades))]);
    // Right before the wiper comes up again it is the usual blip, in very nearly its usual colour.
    canvas.app.ticker.lastTime = SWEEP.turn * 1000 * (1 - SWEEP.lead * 2);
    readyMark(living);
    expect(living.blip.texture).toBe(blipped.blip.texture);
    expect(markFreshness(living)).toBeLessThan(0.05);
    // A blip that no wiper lights up never flashes.
    expect([markFreshness(blipped), markFreshness({})]).toEqual([0, 0]);
    canvas.app.ticker.lastTime = 0;

    // A living body that looks with radar itself shows as radar shows it, with an aura of waves around it.
    const sweeping = Object.assign(new foundry.canvas.placeables.Token(), token({ body: body("bio"), senses: { radar: true }, active: "radar" }), standing(null), { center: { x: 0, y: -20 } });
    modes.radar._canDetect(viewer, sweeping);
    modes.radar.testVisibility(viewer, { enabled: true, range: 0 }, { object: sweeping, tests: [{ point: { x: 0, y: -20 } }] });
    sweeping.detectionFilter = modes.radar.constructor.getDetectionFilter();
    expect(sweeping.detectionFilter).toBe(blipMark(SENSES.radar.colour, false, true));
    readyMark(sweeping);
    expect([sweeping.blip.width, sweeping.blip.tint, sweeping.blip.alpha]).toEqual([40 * BLIP.glow, rgb(SWEEP.flash.colour), SWEEP.faint.most]);
    // The aura starts at the token's rim and is as strong as the blip.
    expect([sweeping.aura.width, sweeping.aura.height, sweeping.aura.alpha, sweeping.aura.visible, sweeping.aura.eventMode]).toEqual([40 / WAVES.colours.kin.from, 40 / WAVES.colours.kin.from, SWEEP.faint.most, true, "none"]);
    expect(sweeping.aura.position.set).toHaveBeenLastCalledWith(20, 20);
    modes.radar._canDetect(viewer, living);
    modes.radar.testVisibility(viewer, { enabled: true, range: 0 }, { object: living, tests: [{ point: { x: 0, y: -20 } }] });
    expect(modes.radar.constructor.getDetectionFilter()).toBe(blipMark(SENSES.radar.colour));

    // An aura around a token drawn as it is, or as an outline, puts no blip on it and leaves the token's frame alone; the token is drawn with the outline the mark brings, if any.
    const [around, lined] = [standing(kinMark()), standing(kinMark(sensedFilter()))];
    around.border.alpha = 0.5;
    expect([readyMark(around), readyMark(lined)]).toEqual([null, sensedFilter()]);
    expect([around.aura.width, around.aura.visible, around.blip, around.border.alpha]).toEqual([40 / WAVES.colours.kin.from, true, undefined, 0.5]);
    expect([lined.aura.visible, lined.blip]).toEqual([true, undefined]);
    expect([filtersToken(kinMark()), filtersToken(lined.detectionFilter), filtersToken(sensedFilter()), filtersToken(blipMark()), filtersToken(kinMark(null, true)), filtersToken(null)]).toEqual([false, true, true, true, true, false]);
    // The aura of a sense that finds a token seen as it is: a crown in the sense's colour around the token, which keeps its picture and its frame.
    const crowned = standing(feltMark(SENSES.electricalSense.colour));
    crowned.border.alpha = 0.5;
    expect([readyMark(crowned), filtersToken(feltMark()), feltMark(SENSES.electricalSense.colour)]).toEqual([null, false, crowned.detectionFilter]);
    expect([crowned.aura.width, crowned.aura.height, crowned.aura.visible, crowned.blip, crowned.border.alpha]).toEqual([40 / AURA.from, 40 / AURA.from, true, undefined, 0.5]);
    expect([crowned.aura.tint, around.aura.tint]).toEqual([foundry.utils.Color.fromRGB(SENSES.electricalSense.colour), 0xffffff]);
    expect(crowned.aura.texture).not.toBe(around.aura.texture);
    // An aura alone stands in place of its token: no blip, a blip left from before is put away, and the frame is as strong as the aura.
    const only = standing(kinMark(null, true));
    only.blip = { visible: true };
    expect([readyMark(only), only.aura.visible, only.blip.visible, only.border.alpha]).toEqual([null, true, false, 1]);
    expect([kinMark(null, true), kinMark(null, true).alone, kinMark(null, true).hollow, kinMark().alone]).toEqual([kinMark(sensedFilter(), true), true, true, false]);

    // The blip of electrical sense is drawn from the picture with the grain of the moment, as strong as the moment leaves it.
    const feeler = { ...source({ senses: { electricalSense: 10 } }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } };
    const machine = { ...token({ body: body("synth") }), ...standing(blipMark(SENSES.electricalSense.colour)), center: { x: 0, y: -20 } };
    modes.electricalSense._canDetect(feeler, machine);
    modes.electricalSense.testVisibility(feeler, { enabled: true, range: 0 }, { object: machine, tests: [{ point: { x: 0, y: -20 } }] });
    const textures = new Set();
    for (let index = 0; index < 40; index++) {
      canvas.app.ticker.lastTime = index * FLICKER.every * 1000 + 1;
      readyMark(machine);
      textures.add(machine.blip.texture);
      expect(machine.blip.alpha).toBeCloseTo(flicker(canvas.app.ticker.lastTime, machine.center).strength, 10);
    }
    expect(textures.size).toBe(FLICKER.frames);
    expect(textures.has(blipped.blip.texture)).toBe(false);
    expect([machine.blip.tint, machine.blip.width]).toEqual([0xffbf33, 40 * BLIP.glow * BLIP.full]);

    // The blip of ego sense is drawn from the pictures of its mist, in its own colours, and does not flicker.
    const feeling = { ...source({ senses: { egoSense: 10 } }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } };
    const alive = { ...token({ body: body("bio") }), ...standing(blipMark(SENSES.egoSense.colour)), center: { x: 0, y: -20 } };
    modes.egoSense._canDetect(feeling, alive);
    modes.egoSense.testVisibility(feeling, { enabled: true, range: 0 }, { object: alive, tests: [{ point: { x: 0, y: -20 } }] });
    const mist = new Set();
    const shown = [];
    for (let index = 0; index <= 6; index++) {
      canvas.app.ticker.lastTime = (index * MIST.frames / 6 + 0.5) * MIST.every * 1000 / MIST.frames;
      readyMark(alive);
      mist.add(alive.blip.texture);
      shown.push(alive.blip.texture);
      expect([alive.blip.alpha, alive.blip.tint]).toEqual([1, 0xffffff]);
    }
    expect([mist.size, shown[6]]).toEqual([6, shown[0]]);
    expect([...textures, blipped.blip.texture].some(texture => mist.has(texture))).toBe(false);
    expect(alive.blip.width).toBe(40 * BLIP.glow * BLIP.full);
    expect(blipMark(SENSES.egoSense.colour).tint).toBe(0xff47cc);

    // The blip of whom a figure only hears is drawn from waves in colours of its own, and is the small one whatever the body.
    const listening = { ...source(), x: 0, y: 0 };
    const loud = { ...token({ body: body("synth") }), ...standing(blipMark(WAVES.colours.heard.inner, true)), center: { x: 0, y: -20 } };
    modes[AWARENESS].testVisibility(listening, { enabled: true, range: 0 }, { object: loud, tests: [{ point: { x: 0, y: -20 } }] });
    const sounds = new Set();
    for (let index = 0; index < WAVES.frames; index++) {
      canvas.app.ticker.lastTime = (index + 0.5) * WAVES.every * 1000 / WAVES.frames;
      readyMark(loud);
      sounds.add(loud.blip.texture);
      expect([loud.blip.alpha, loud.border.alpha, loud.blip.tint]).toEqual([1, 1, 0xffffff]);
    }
    expect(sounds.size).toBe(WAVES.frames);
    expect([...mist].some(texture => sounds.has(texture))).toBe(false);
    expect(loud.blip.width).toBe(40 * BLIP.glow);

    // A blip thrown away with its token's drawing is made anew.
    blipped.blip.destroyed = true;
    readyMark(blipped);
    expect(blipped.addChild).toHaveBeenCalledTimes(2);
  });

  test("ego sense shows of a body it found only the blip, with a superior success animals and bodies with a cyberbrain smaller and the kind on hover, with two the morph's name", () => {
    global.canvas = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: 0 } } };
    global.PIXI = {
      ...global.PIXI, SCALE_MODES: { LINEAR: 1 }, ALPHA_MODES: { PMA: 2 },
      Texture: { fromBuffer: jest.fn((bytes, width, height, options) => ({ bytes, width, height, options })) },
      Sprite: class Sprite { constructor(texture) { Object.assign(this, { texture, anchor: { set: jest.fn() }, position: { set: jest.fn() } }); } }
    };
    const named = (inBody, name) => ({ ...inBody, items: { ...inBody.items, get: id => (id === "body" ? { ...inBody.items.get(id), name } : inBody.items.get(id)) } });
    const bodies = { bio: named(body("bio"), "Splicer"), pod: named(body("bio", { cyberbrain: true }), "Pod"), beast: named(body("bio", { chassis: "animal" }), "Smart Dog"), plain: body("bio"), shell: body("synth", { cyberbrain: true }), bot: body("synth", { chassis: "robot" }) };

    expect(Object.fromEntries(Object.entries(bodies).map(([name, inBody]) => [name, [0, 1, 2].map(superior => sensedMark(inBody, superior))]))).toEqual({
      bio: [{ small: false, label: "" }, { small: false, label: "ep2e.senses.sensedKind.biomorph" }, { small: false, label: "Splicer" }],
      pod: [{ small: false, label: "" }, { small: true, label: "ep2e.senses.sensedKind.cyberbrain" }, { small: true, label: "Pod" }],
      beast: [{ small: false, label: "" }, { small: true, label: "ep2e.senses.sensedKind.animal" }, { small: true, label: "Smart Dog" }],
      // A body whose morph has no name shows its kind.
      plain: [{ small: false, label: "" }, { small: false, label: "ep2e.senses.sensedKind.biomorph" }, { small: false, label: "ep2e.senses.sensedKind.biomorph" }],
      // A machine, which only a sense of a sleight's own finds, shows in full under its own kind.
      shell: [{ small: false, label: "" }, { small: false, label: "ep2e.senses.sensedKind.synthmorph" }, { small: false, label: "ep2e.senses.sensedKind.synthmorph" }],
      bot: [{ small: false, label: "" }, { small: false, label: "ep2e.senses.sensedKind.bot" }, { small: false, label: "ep2e.senses.sensedKind.bot" }]
    });

    // Of several effects the active ones count, each body with its most superior successes.
    const flagged = (sensed, disabled = false) => ({ disabled, getFlag: (scope, key) => (scope === "eclipsephase" && key === SENSED_FLAG ? sensed : undefined) });
    const async = { effects: [flagged([{ uuid: "a", superior: 0 }, { uuid: "b", superior: 2 }]), flagged([{ uuid: "a", superior: 1 }]), flagged([{ uuid: "c", superior: 2 }], true), { getFlag: () => undefined }] };
    expect(Array.from(sensedBy(async))).toEqual([["a", 1], ["b", 2]]);
    expect([sensedBy(null).size, sensedBy({}).size]).toEqual([0, 0]);

    // On the map: the blip is the small one for an animal found with a superior success, and the label waits on hover.
    const feeling = (superior, uuid) => ({ ...source({ senses: { egoSense: 10 }, sensed: [{ uuid, superior }] }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } });
    const placed = (inBody, uuid) => ({ ...token({ body: inBody, uuid }), detectionFilter: blipMark(SENSES.egoSense.colour), w: 40, h: 40, externalRadius: 20, center: { x: 0, y: -20 }, border: { alpha: 1 }, addChild: jest.fn(child => child) });
    const shown = (inBody, superior) => {
      const target = placed(inBody, "t");
      const viewer = feeling(superior, "t");
      expect(modes.egoSense._canDetect(viewer, target)).toBe(true);
      modes.egoSense.testVisibility(viewer, { enabled: true, range: 0 }, { object: target, tests: [{ point: { x: 0, y: -20 } }] });
      readyMark(target);
      return [target.blip.width, markLabel(target)];
    };
    expect(shown(bodies.beast, 0)).toEqual([40 * BLIP.glow * BLIP.full, ""]);
    expect(shown(bodies.beast, 1)).toEqual([40 * BLIP.glow, "ep2e.senses.sensedKind.animal"]);
    expect(shown(bodies.bio, 1)).toEqual([40 * BLIP.glow * BLIP.full, "ep2e.senses.sensedKind.biomorph"]);
    expect(shown(bodies.pod, 2)).toEqual([40 * BLIP.glow, "Pod"]);
    // A token no opposed sense found carries no label.
    expect(markLabel(placed(bodies.bio, "u"))).toBeUndefined();
  });

  test("the wiper of a sweep turns once in its time, clockwise from straight up, at an even pace", () => {
    const at = part => sweepTurn(part * SWEEP.turn * 1000);

    expect(at(0)).toBe(SWEEP.from);
    expect(SWEEP.from).toBe(-Math.PI / 2);
    expect(at(0.25)).toBeCloseTo(0, 10);
    expect(at(0.5)).toBeCloseTo(Math.PI / 2, 10);
    expect(at(1)).toBeCloseTo(SWEEP.from, 10);
    expect(at(0.1) - at(0)).toBeCloseTo(at(0.6) - at(0.5), 10);
    expect(SWEEP.turn).toBe(4);
  });

  test("what lies behind the wiper fades from the most it shows to the least left of it, and lights up again as the wiper comes up", () => {
    expect(sweptAgo(0, 0)).toBe(0);
    expect(sweptAgo(0, Math.PI / 2)).toBeCloseTo(0.25, 10);
    expect(sweptAgo(Math.PI / 2, 0)).toBeCloseTo(0.75, 10);
    expect(sweptAgo(-Math.PI, Math.PI / 2)).toBeCloseTo(0.75, 10);

    for (const kind of [SWEEP.ground, SWEEP.walls, SWEEP.blips, SWEEP.faint]) {
      expect(afterglow(0, kind, SWEEP.lead)).toBe(kind.most);
      expect(afterglow(1, kind, SWEEP.lead)).toBe(kind.most);
      expect(afterglow(0.25, kind, SWEEP.lead)).toBeCloseTo(kind.least + (kind.most - kind.least) * Math.exp(-0.25 * kind.fades), 10);
      expect(afterglow(0.6, kind, SWEEP.lead)).toBeLessThan(afterglow(0.3, kind, SWEEP.lead));
      expect(afterglow(1 - SWEEP.lead, kind, SWEEP.lead)).toBeCloseTo(kind.least + (kind.most - kind.least) * Math.exp(-(1 - SWEEP.lead) * kind.fades), 10);
    }
    // Walls show from a tenth up to all of their light and the map from a twentieth up to all of it; a machine's blip never falls below three tenths, a living body's never rises above six.
    const range = kind => [kind.least, kind.most];
    expect([range(SWEEP.walls), range(SWEEP.ground), range(SWEEP.blips), range(SWEEP.faint)]).toEqual([[0.1, 1], [0.05, 1], [0.3, 1], [0.05, 0.6]]);
    // The map loses its details faster than its light, and a blip's flash is larger, brighter and a stronger red than the blip.
    expect(SWEEP.clear.fades).toBeGreaterThan(SWEEP.ground.fades);
    expect([SWEEP.flash.spot > BLIP.spot, SWEEP.flash.shine > BLIP.shine, SWEEP.flash.spot < BLIP.glow]).toEqual([true, true, true]);
    expect(SWEEP.flash.colour.map((part, index) => part >= SENSES.radar.colour[index])).toEqual([true, true, true]);
    expect(afterglow(0.5, SWEEP.walls, SWEEP.lead)).toBeGreaterThan(afterglow(0.5, SWEEP.ground, SWEEP.lead));
    expect(SWEEP.walls.fades).toBeLessThan(SWEEP.ground.fades);
    // The wiper's own light is gone long before the ground has faded.
    expect(SWEEP.beam.fades).toBeGreaterThan(SWEEP.ground.fades * 2);
  });

  test("a pulse leaves the figure at an even pace and reaches the end of the sight's reach in its part of the time", () => {
    const at = part => pulsePhase(part * PULSE.every * 1000);

    expect([at(0), at(0.25), at(1)]).toEqual([0, 0.25, 0]);
    expect(at(1.5)).toBeCloseTo(0.5, 10);
    // At the figure the pulse passed when it left; at the end of the reach after its travel; beyond that as at the end.
    expect(pulsedAgo(0, 0.3)).toBeCloseTo(0.3, 10);
    expect(pulsedAgo(1, PULSE.travel)).toBeCloseTo(0, 10);
    expect(pulsedAgo(0.5, 0.3)).toBeCloseTo(0.3 - PULSE.travel / 2, 10);
    expect(pulsedAgo(2, 0.3)).toBe(pulsedAgo(1, 0.3));
    // Before the pulse reaches a place, the one before it is what passed it.
    expect(pulsedAgo(1, PULSE.travel / 2)).toBeCloseTo(1 - PULSE.travel / 2, 10);
  });

  test("behind a pulse the walls stay longest, the outlines of figures a little less, and the ground fades first and loses its details", () => {
    for (const kind of [PULSE.ground, PULSE.walls, PULSE.marks]) {
      expect(afterglow(0, kind, PULSE.lead)).toBe(kind.most);
      expect(afterglow(0.6, kind, PULSE.lead)).toBeLessThan(afterglow(0.3, kind, PULSE.lead));
      expect(afterglow(0.9, kind, PULSE.lead)).toBeGreaterThanOrEqual(kind.least);
      expect(kind.least).toBeGreaterThan(0);
    }
    const left = kind => afterglow(0.5, kind, PULSE.lead);
    expect(left(PULSE.walls)).toBeGreaterThan(left(PULSE.marks));
    expect(left(PULSE.marks)).toBeGreaterThan(left(PULSE.ground));
    expect([PULSE.walls.most, PULSE.marks.most, PULSE.ground.most]).toEqual([1, 1, 1]);
    expect(PULSE.blur.vague).toBeGreaterThan(PULSE.blur.sharp);
    expect(PULSE.ring.fades).toBeGreaterThan(PULSE.ground.fades * 2);
    expect(PULSE.travel).toBeLessThan(0.5);
    // The ground is a light cyan; walls and outlines are nearly white with a touch of it, and sonar outlines whom it recognises in that colour.
    expect([PULSE.colour, PULSE.lines]).toEqual([[0.5, 0.9, 1], [0.85, 0.97, 1]]);
    expect(SENSES.sonar.colour).toBe(PULSE.lines);
  });

  describe("and by a scan with points of light", () => {
    // The ground the scan covers: a wedge ahead of the viewer, which ends at a line 1000 pixels out.
    const ground = { points: [0, 0, 1000, -1000, 1000, 1000], contains: (x, y) => x > 0 && x <= 1000 && Math.abs(y) <= x };
    /**
     * A vision source stand-in at the origin that looks with lidar over that ground.
     * @param {Number} [metres] - How far its lidar reaches
     * @param {String} [active] - The sight chosen on its token
     * @returns {Object} The source
     */
    const scanning = (metres = 100, active = "lidar") => ({
      ...source({ senses: { lidar: metres, radar: true }, active }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1,
      los: { config: { radius: 5000 }, applyConstraint: () => ground }
    });
    /**
     * A token stand-in standing on the map.
     * @param {String} id - Its id
     * @param {Number} x - Where its middle lies
     * @param {Number} y - Where its middle lies
     * @param {Number} radius - The radius of its space
     * @param {Object} [options] - What its actor and document have, and whether it is hidden from the players
     * @returns {Object} The token
     */
    const standing = (id, x, y, radius, { hiddenFromPlayers = false, ...options } = {}) => {
      const placed = Object.assign(new foundry.canvas.placeables.Token(), token(options), { id, center: { x, y }, externalRadius: radius });
      placed.document.hidden = hiddenFromPlayers;
      return placed;
    };
    const listed = { enabled: true, range: 0 };
    let frame = 0;
    // Puts tokens on the map, and lets a new frame begin.
    const place = placeables => {
      const rim = { x: -5000, y: -5000, width: 10000, height: 10000 };
      global.canvas = { app: { ticker: { lastTime: ++frame } }, dimensions: { distancePixels: 10, rect: rim, sceneRect: rim }, tokens: { placeables }, perception: { update: jest.fn() } };
    };

    test("it reaches a body wide enough for its rays, none behind a body it reaches, and none too narrow at its distance", () => {
      const [front, behind, narrow, aside] = [standing("a", 200, 0, 15), standing("b", 500, 10, 15), standing("c", 600, 300, 5), standing("d", 400, -300, 15)];
      const from = scanning();
      place([front, behind, narrow, aside, from.object]);
      const scan = sightScan(from);

      expect([front, behind, narrow, aside].map(body => scan.tokens.has(body))).toEqual([true, false, false, true]);
      expect([front, behind, narrow, aside].map(body => modes.lidar.testVisibility(from, listed, { object: body, tests: [] }))).toEqual(["tested", false, false, "tested"]);
      expect(seen.map(call => call.mode.range)).toEqual([100, 100]);
    });

    test("its rays end at the bodies it reaches, and go on to the end of its reach or to a wall", () => {
      place([standing("a", 200, 0, 15)]);
      const scan = sightScan(scanning());

      expect(scan).toMatchObject({ reach: 1000 });
      expect(scan.ends).toHaveLength(SCAN.rays * 2);
      expect([scan.ends[0], scan.hits[0]]).toEqual([185, 2]);
      expect([Math.round(scan.ends[50]), scan.hits[50]]).toEqual([Math.round(1000 / Math.cos(50 * Math.PI / SCAN.rays)), 0]);
      expect(scan.ends[SCAN.rays]).toBe(0);

      place([]);
      const walled = sightScan(scanning(200));
      expect([walled.ends[0], walled.hits[0], walled.hits[50]]).toEqual([1000, 1, 1]);
    });

    test("who it cannot find, who is hidden from the players and who stands off the ground it covers stops no ray and is not reached", () => {
      const reached = standing("d", 400, -300, 15);
      const others = [standing("i", 200, -150, 15, { statuses: ["invisible"] }), standing("h", 100, -75, 15, { hiddenFromPlayers: true }), standing("x", -200, 0, 15), standing("o", 300, -225, 15, { hidden: { lidar: true } })];
      const from = scanning();
      place([...others, reached, from.object]);
      const scan = sightScan(from);

      expect(Array.from(scan.tokens)).toEqual([reached]);
      expect(others.map(body => modes.lidar.testVisibility(from, listed, { object: body, tests: [] }))).toEqual([false, false, false, false]);
    });

    test("who uses the same kind of sight shows an aura: around the token where the sight reaches it, in its place where it is hidden from the sight, and not behind a body", () => {
      const using = { senses: { lidar: true }, active: "lidar" };
      const front = standing("a", 200, 0, 15, using);
      const [behind, hider, shaded, quiet] = [standing("c", 500, 10, 15, using), standing("d", 300, -225, 15, { ...using, hidden: { lidar: true } }), standing("f", 500, -10, 15, { ...using, hidden: { lidar: true } }), standing("e", 300, 225, 15, { senses: { lidar: true } })];
      const from = { ...scanning(), data: { angle: 360, rotation: 0 } };
      place([front, behind, hider, shaded, quiet, from.object]);
      // Lidar marks nobody by itself; the stand-in for Foundry's mode does not ask the mode again.
      Object.assign(modes.lidar.constructor, { marks: false, blips: false });
      const shown = body => [modes.lidar.testVisibility(from, listed, { object: body, tests: [{ point: body.center }] }), modes.lidar.constructor.getDetectionFilter()];

      // The body that stops the sight has the aura around it and is drawn as the sight shows it.
      expect(shown(front)).toEqual(["tested", kinMark()]);
      expect([kinMark().aura, kinMark().filter, kinMark()]).toEqual([true, null, kinMark(null)]);
      expect([shown(behind)[0], shown(shaded)[0]]).toEqual([false, false]);
      // Who is hidden from the sight stops no ray.
      expect([Array.from(sightBodies(from, "lidar").given), sightBodies(from, "lidar").bodies.map(body => body.token)]).toEqual([[hider], [front, quiet]]);
      // Who has the sight without looking with it shows as the sight shows anybody.
      expect(shown(quiet)).toEqual(["tested", undefined]);
      expect(shown(hider)).toEqual(["tested", kinMark(null, true)]);
      expect([modes.lidar.kin, modes.lidar.using]).toEqual([false, null]);
      // An aura that only gives somebody away is as strong as the reach leaves it.
      expect(markStrength(hider)).toBe(1);
      expect(modes.lidar.testVisibility(from, listed, { object: hider, tests: [{ point: { x: 990, y: 0 } }] })).toBe("tested");
      expect(markStrength(hider)).toBeLessThan(0.2);
    });

    test("who uses a sight that a state of the viewer highlights gives itself away to the viewer's eyes: an aura around a token another mode shows, an aura alone otherwise", () => {
      const eyes = (senses, active) => ({ ...source({ senses, active }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, data: { angle: 180, rotation: -90 }, los: { config: { radius: 5000 }, applyConstraint: () => ground, contains: (x, y) => x > 0 && Math.abs(y) <= x } });
      const viewer = eyes({ enhancedVision: true });
      const [lidar, tRay, radar, plain] = [
        standing("a", 200, 0, 15, { senses: { lidar: true }, active: "lidar" }), standing("b", 300, 0, 15, { senses: { enhancedVision: true, tRay: true }, active: "tRay" }),
        standing("c", 400, 0, 15, { senses: { radar: true }, active: "radar" }), standing("d", 500, 0, 15)
      ];
      const at = body => ({ object: body, tests: [{ point: body.center }] });
      const given = (from, body) => modes[EMISSIONS].testVisibility(from, listed, at(body));
      place([lidar, tRay, radar, plain, viewer.object]);

      // Enhanced vision sees who looks with lidar or t-rays, not who looks with radar or with nothing special.
      expect([lidar, tRay, radar, plain].map(body => given(viewer, body))).toEqual([true, true, false, false]);
      expect(modes[EMISSIONS].constructor.getDetectionFilter()).toBe(kinMark(null, true));
      expect(markStrength(lidar)).toBe(1);
      // Not without the state, not while it only has lidar without looking with it, not blinded, and nothing but a token.
      expect([given(eyes({}), lidar), given(viewer, standing("q", 200, 0, 15, { senses: { lidar: true } })), given({ ...viewer, isBlinded: true }, lidar)]).toEqual([false, false, false]);
      expect(modes[EMISSIONS].testVisibility(viewer, listed, { object: { wall: {} }, tests: [{ point: { x: 200, y: 0 } }] })).toBe(false);
      // Only in its line of sight, and only as far as far sight goes.
      const using = { senses: { lidar: true }, active: "lidar" };
      expect([given(viewer, standing("e", -200, 0, 15, using)), given(viewer, standing("f", SIGHT.far * 10 - 5, 0, 15, using)), given(viewer, standing("g", SIGHT.far * 10 + 5, 0, 15, using))]).toEqual([false, true, false]);
      // A configuration decides what highlights a sight.
      expect([given(viewer, standing("h", 200, 0, 15, { senses: { lidar: { effect: "lidar", highlightedBy: [] } }, active: "lidar" })), given(viewer, standing("i", 200, 0, 15, { senses: { radar: { effect: "radar", highlightedBy: ["enhancedVision"] } }, active: "radar" }))]).toEqual([false, true]);

      // Seen by plain sight, the token is drawn as it is with the aura around it.
      expect([modes.lightPerception.testVisibility(viewer, listed, at(lidar)), lidar.detectionFilter]).toEqual(["tested", kinMark()]);
      expect([modes.lightPerception.testVisibility(viewer, listed, at(plain)), plain.detectionFilter]).toEqual(["tested", undefined]);
      expect(markStrength(lidar)).toBe(1);
      // Found by another sight of the viewer, it shows as that sight shows it, with the aura around it.
      const warm = eyes({ enhancedVision: true, infrared: true }, "infrared");
      Object.assign(modes.infrared.constructor, { marks: false, blips: false });
      expect([modes.infrared.testVisibility(warm, listed, at(lidar)), modes.infrared.constructor.getDetectionFilter()]).toEqual(["tested", kinMark()]);
      expect([modes.infrared.testVisibility(warm, listed, at(plain)), modes.infrared.constructor.getDetectionFilter()]).toEqual(["tested", undefined]);
    });

    test("a tacnet mate that is only heard, or not found at all, still shows the aura the viewer's eyes see around it", () => {
      const viewer = { ...source({ senses: { enhancedVision: true } }), active: true, x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, data: { angle: 180, rotation: -90 }, los: { config: { radius: 5000 }, applyConstraint: () => ground, contains: (x, y) => x > 0 && Math.abs(y) <= x } };
      const mate = (x, options) => {
        const body = Object.assign(standing("m", x, 0, 15, options), { sightIsShared: true });
        body.document = { ...body.document, getVisibilityTestPoints: () => [{ x, y: 0 }] };
        return body;
      };
      const shown = (body, found, mark) => {
        place([body, viewer.object]);
        canvas.effects = { ...canvas.effects, visionSources: [viewer, { ...viewer, object: body }] };
        canvas.visibility = { testVisibility: (points, { object }) => { object.detectionFilter = found ? mark : null; return found; } };
        return [sharedTokenShown(body), body.detectionFilter];
      };
      const scanning = { senses: { lidar: true }, active: "lidar" };

      expect([shown(mate(50, scanning), true, blipMark([1, 1, 1], true)), shown(mate(50, scanning), false)]).toEqual([[true, kinMark()], [true, kinMark()]]);
      expect([shown(mate(50), true, blipMark([1, 1, 1], true)), shown(mate(-50, scanning), false)]).toEqual([[true, null], [true, null]]);
    });

    test("asked whether somebody gives itself away, a mode looks at nothing else but a blinded eye", () => {
      const mode = modes.lidar;
      const hidden = standing("h", 300, 0, 15, { hidden: { lidar: true }, statuses: ["invisible"] });
      try {
        mode.kin = true;
        expect(mode._canDetect(scanning(), hidden)).toBe(true);
        expect(mode._canDetect({ ...scanning(), object: token({ senses: { lidar: true }, active: "lidar", statuses: ["blind"] }) }, hidden)).toBe(false);
        // Radar does not work through the eyes.
        modes.radar.kin = true;
        expect(modes.radar._canDetect(source({ senses: { radar: true }, active: "radar", statuses: ["blind"] }), hidden)).toBe(true);
      } finally {
        mode.kin = false;
        modes.radar.kin = false;
      }
      expect(mode._canDetect(scanning(), hidden)).toBe(false);
    });

    test("where a sight names the kinds of body that stop it, a body of another kind is reached and hides nobody", () => {
      const picky = { ...source({ senses: { lidar: { effect: "lidar", bodies: ["synthmorph"] } }, active: "lidar" }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, los: { config: { radius: 5000 }, applyConstraint: () => ground } };
      const [living, behind] = [standing("a", 200, 0, 15, { body: body("bio") }), standing("b", 500, 10, 15, { body: body("synth") })];
      const [machine, shaded] = [standing("c", 200, -150, 15, { body: body("synth") }), standing("d", 400, -300, 15, { body: body("bio") })];
      place([living, behind, machine, shaded, picky.object]);
      const reached = sightBodies(picky);

      expect([living, behind, machine, shaded].map(each => reached.tokens.has(each))).toEqual([true, true, true, false]);
      expect(reached.bodies.map(each => each.token.id)).toEqual(["b", "c"]);
    });

    test("what is no token is tested as ever, and so is every token while the figure looks with another sight", () => {
      const behind = standing("b", 500, 10, 15);
      place([standing("a", 200, 0, 15), behind]);

      expect(modes.lidar.testVisibility(scanning(), listed, { object: { wall: {} }, tests: [] })).toBe("tested");
      expect(sightScan(scanning(100, "radar"))).toBeNull();
      expect(modes.radar.testVisibility(scanning(100, "radar"), listed, { object: behind, tests: [] })).toBe("tested");
      expect(modes.lidar.testVisibility(scanning(100, "radar"), listed, { object: behind, tests: [] })).toBe(false);
    });

    test("t-rays recognise whom they reach past the bodies before them by the same reckoning, and no body stops radar", () => {
      const [front, behind, aside] = [standing("a", 0, 100, 15), standing("b", 5, 180, 15), standing("c", 100, 100, 15)];
      const through = (senses, active) => ({ ...source({ senses, active }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } });
      const tRay = through({ enhancedVision: true, lowLight: true, infrared: true, tRay: 30 }, "tRay");
      const radar = through({ radar: 30 }, "radar");
      place([front, behind, aside, tRay.object]);

      expect([front, behind, aside].map(body => modes.tRay.testVisibility(tRay, listed, { object: body, tests: [] }))).toEqual(["tested", false, "tested"]);
      expect(Array.from(sightBodies(tRay).tokens)).toEqual([front, aside]);
      expect(sightBodies(tRay, "lidar")).toBeNull();
      expect(sightBodies(radar)).toBeNull();
      expect([front, behind, aside].map(body => modes.radar.testVisibility(radar, listed, { object: body, tests: [] }))).toEqual(["tested", "tested", "tested"]);
    });

    test("a scan is kept for the frame being drawn, and beyond it until the source changes or a token on its ground comes, goes or moves", () => {
      const body = standing("a", 200, 0, 15);
      const from = scanning();
      place([body]);
      const first = sightScan(from);

      body.center = { x: 210, y: 0 };
      expect(sightScan(from)).toBe(first);
      body.center = { x: 200, y: 0 };
      place([body]);
      expect(sightScan(from)).toBe(first);
      expect(canvas.perception.update).not.toHaveBeenCalled();
      body.center = { x: 210, y: 0 };
      place([body]);
      const moved = sightScan(from);
      expect(moved).not.toBe(first);
      expect(moved.ends[0]).toBe(195);
      expect(canvas.perception.update).toHaveBeenCalledWith({ refreshVision: true });
      place([]);
      expect(sightScan(from).tokens.size).toBe(0);
      place([body]);
      const back = sightScan(from);
      from.updateId = 2;
      place([body]);
      expect(sightScan(from)).not.toBe(back);
      expect(canvas.perception.update).not.toHaveBeenCalled();
    });
  });

  describe("and through walls", () => {
    const shield = { object: { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } } };
    const at = y => ({ point: { x: 0, y } });
    /**
     * A vision source stand-in standing at the origin of a level.
     * @param {Object} level - The level
     * @param {Object} senses - The senses of the token's actor
     * @param {String} [active] - The sight chosen on the token
     * @returns {Object} The source
     */
    const viewer = (level, senses, active) => ({ ...source({ senses, active }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level });
    const finds = (id, from, distances) => distances.map(y => modes[id]._testPoint(from, {}, null, at(y)));

    beforeEach(() => { global.canvas = { dimensions: { distancePixels: 10 } }; });

    test("a sight or sense that loses reach at walls finds a point as far as it gets along the line to it", () => {
      const level = levelOf([edge(-200, 40, 200, 40)]);

      expect(finds("radar", viewer(level, { radar: 10 }, "radar"), [30, 65, 75, 105])).toEqual([true, true, false, false]);
      expect(finds("tRay", viewer(level, { enhancedVision: true, lowLight: true, infrared: true, tRay: 10 }, "tRay"), [30, 65, 75])).toEqual([true, true, false]);
      expect(finds("electricalSense", viewer(level, { electricalSense: 10 }), [30, 65, 75])).toEqual([true, true, false]);
    });

    test("x-rays pass their first wall untouched, and nothing passes a shielded wall", () => {
      const walled = levelOf([edge(-200, 40, 200, 40), edge(-200, 60, 200, 60)]);
      const shielded = levelOf([edge(-200, 40, 200, 40, shield)]);
      const xRay = { enhancedVision: true, lowLight: true, infrared: true, xRay: 10 };

      expect(finds("xRay", viewer(walled, xRay, "xRay"), [55, 75, 85])).toEqual([true, true, false]);
      expect(finds("xRay", viewer(shielded, xRay, "xRay"), [35, 45])).toEqual([true, false]);
      expect(finds("radar", viewer(shielded, { radar: 10 }, "radar"), [35, 45])).toEqual([true, false]);
    });

    test("out of range or outside the field of view nothing is found, and the walls are not asked for", () => {
      const level = levelOf([]);
      const from = viewer(level, { radar: 10 }, "radar");

      inRange = false;
      expect(finds("radar", from, [30])).toEqual([false]);
      inRange = true;
      inAngle = false;
      expect(finds("radar", from, [30])).toEqual([false]);
      expect(level.asked).toEqual([]);

      inAngle = true;
      expect(finds("radar", from, [30, 30])).toEqual([true, true]);
      expect(level.asked).toHaveLength(1);
    });

    test("a sight that stops at walls and a sense that ignores them are tested as Foundry does", () => {
      const level = levelOf([edge(-200, 40, 200, 40)]);
      const from = viewer(level, { lidar: true, sonar: true, egoSense: true, enhancedVision: true, lowLight: true, infrared: true }, "lidar");

      expect(["lowLight", "infrared", "lidar", "egoSense"].map(id => modes[id]._testPoint(from, {}, null, at(30)))).toEqual(["core", "core", "core", "core"]);
      expect(level.asked).toEqual([]);
    });

    test("what is no token, a door's control for one, shows on the ground the sight in place of plain sight shows and on what the figure notices around itself", () => {
      const create = (origin, config) => ({ contains: (x, y) => Math.hypot(x, y) <= config.radius });
      CONFIG.Canvas.polygonBackends = { sight: { create }, sound: { create } };
      const los = { config: { radius: 5000 }, applyConstraint: () => ({ contains: (x, y) => y > 0 && Math.hypot(x, y) <= 300 }) };
      const listed = { enabled: true, range: SIGHT.far };
      const sonar = { ...viewer(levelOf([]), { sonar: true }, "sonar"), los };
      const lidar = { ...viewer(levelOf([]), { lidar: 30 }, "lidar"), los };
      const door = { wall: {} };
      const shows = (from, x, y, object = door) => modes.lightPerception.testVisibility(from, listed, { object, tests: [{ point: { x, y } }] });

      expect([shows(sonar, 150, 0), shows(sonar, 0, -190), shows(sonar, 250, 0)]).toEqual([true, true, false]);
      expect([shows(lidar, 0, 250), shows(lidar, 0, -50), shows(lidar, 0, -250)]).toEqual([true, true, false]);
      expect(shows(sonar, 150, 0, new foundry.canvas.placeables.Token())).toBe(false);
      expect(modes.lightPerception.testVisibility(sonar, listed, { object: door, tests: [] })).toBe(false);
      expect(seen).toEqual([]);
    });

    test("sonar finds a point on the ground its picture covers, round a corner as well, and none out of range", () => {
      const rooms = [
        { points: [50, -50, 50, 0, 100, 0, 100, 100, -50, 100, -50, -50], contains: (x, y) => y >= 0 },
        { points: [], contains: (x, y) => x > 50 && y < 0 }
      ];
      let taken = 0;
      CONFIG.Canvas.polygonBackends = { sound: { create: () => rooms[Math.min(taken++, 1)] } };
      const from = { ...viewer(levelOf([]), { sonar: true }, "sonar"), los: {} };
      const finding = (x, y) => modes.sonar._testPoint(from, {}, null, { point: { x, y } });

      expect([finding(0, 50), finding(80, -20), finding(-80, -20)]).toEqual([true, true, false]);
      expect(taken).toBe(2);

      inRange = false;
      expect(finding(0, 50)).toBe(false);
    });
  });

  test("who a sight shows as it is and a sense finds as well gets that sense's aura: around the token under plain sight, around what another sight shows of it", () => {
    const listed = { enabled: true, range: SIGHT.far };
    const standing = hidden => Object.assign(new foundry.canvas.placeables.Token(), token({ uuid: "Actor.found" }), { document: { hidden, hasStatusEffect: () => false } });
    const lost = [{ uuid: "Actor.found", superior: 0 }];
    const feeling = (sensed, senses = {}, active) => source({ senses: { egoSense: true, ...senses }, sensed, active });
    const pink = SENSES.egoSense.colour;
    const core = jest.spyOn(foundry.canvas.perception.DetectionMode.prototype, "testVisibility").mockImplementation(function (visionSource, mode, config) {
      return this._canDetect(visionSource, config.object) ? "tested" : false;
    });
    const looked = (viewer, found) => [modes.lightPerception.testVisibility(viewer, listed, { object: found, tests: [] }), found.detectionFilter];
    const through = (id, viewer, found = standing(false)) => [modes[id].testVisibility(viewer, listed, { object: found, tests: [] }), modes[id].constructor.getDetectionFilter(), statesPerceived(found)];

    const found = standing(false);
    expect(looked(feeling(lost), found)).toEqual(["tested", feltMark(pink)]);
    expect([feltMark(pink).aura, feltMark(pink).alone, feltMark(pink).felt, feltMark(pink).filter]).toEqual([true, false, true, null]);
    expect(statesPerceived(found)).toBe("all");
    // Not a body the sense did not find, not for a viewer without the sense, not one the GM hides, and nothing but a token.
    expect(looked(feeling([]), standing(false))).toEqual(["tested", undefined]);
    expect(looked(source(), standing(false))).toEqual(["tested", undefined]);
    expect(looked(feeling(lost), standing(true))).toEqual(["tested", undefined]);
    expect(modes.lightPerception.testVisibility(feeling(lost), listed, { object: { wall: {} }, tests: [] })).toBe("tested");

    // Under a sight that shows the token itself the aura lies around it; one that draws an outline keeps the outline.
    expect(through("infrared", feeling(lost, { infrared: true }, "infrared"))).toEqual(["tested", feltMark(pink), "all"]);
    expect(through("infrared", feeling([], { infrared: true }, "infrared"))).toEqual(["tested", undefined, "all"]);
    expect(through("xRay", feeling(lost, { enhancedVision: true, xRay: true }, "xRay"))).toEqual(["tested", feltMark(pink, sensedFilter(SENSES.xRay.colour)), "all"]);
    expect(feltMark(pink, sensedFilter(SENSES.xRay.colour))).not.toBe(feltMark(pink));
    expect(filtersToken(feltMark(pink, sensedFilter(SENSES.xRay.colour)))).toBe(true);
    core.mockRestore();
  });

  test("an aura's picture leaves the token free: nothing inside its rim, the most light right outside it, none at the picture's rim", () => {
    const size = 32;
    const alphaAt = (bytes, out) => bytes[(Math.floor(size / 2) * size + Math.min(size - 1, Math.floor(size / 2 + out * size / 2))) * 4 + 3];
    const inside = AURA.from * (1 - AURA.edge) - 0.1;
    const [crown, grainy, mist] = [crownPixels(size), crownPixels(size, 2), mistPixels(size, 0, true)];

    expect([alphaAt(crown, 0), alphaAt(crown, inside), alphaAt(mist, 0), alphaAt(mist, inside)]).toEqual([0, 0, 0, 0]);
    expect(alphaAt(crown, AURA.from + 0.03)).toBeGreaterThan(200);
    expect(alphaAt(crown, 0.97)).toBe(0);
    expect(Math.max(...[0, 1, 2, 3].map(step => alphaAt(mist, AURA.from + step * 0.07)))).toBeGreaterThan(60);
    expect(alphaAt(mist, 0.97)).toBeLessThan(20);
    expect(Array.from(grainy).some((value, index) => value < crown[index])).toBe(true);
    expect(Array.from(hollowed(new Uint8Array(size * size * 4).fill(255), size)).filter((value, index) => index % 4 === 3 && value === 0).length).toBeGreaterThan(0);
    expect(mistPixels(size, 0)[(Math.floor(size / 2) * size + Math.floor(size / 2)) * 4 + 3]).toBeGreaterThan(0);
  });

  test("in light plain sight recognises others as far as the token says, and nobody while another sight has taken its place", () => {
    const listed = { enabled: true, range: SIGHT.far };
    const all = { enhancedVision: true, lowLight: true, infrared: true, radar: true };

    expect(modes.lightPerception.testVisibility(source(), listed, {})).toBe("tested");
    expect(modes.lightPerception.testVisibility(source({ senses: all, active: "lowLight" }), listed, {})).toBe("tested");
    expect(seen.map(call => call.mode)).toEqual([listed, listed]);

    expect(modes.lightPerception.testVisibility(source({ senses: all, active: "infrared" }), listed, {})).toBe(false);
    expect(modes.lightPerception.testVisibility(source({ senses: all, active: "radar" }), listed, {})).toBe(false);
    expect(modes.lightPerception.testVisibility(source({ active: "radar" }), listed, {})).toBe("tested");
    expect(seen).toHaveLength(3);
  });

  test("plain sight passes over who is hidden from sight, and nobody else", () => {
    const cloaked = token({ hidden: { sight: true } });
    const absorbing = token({ hidden: { radar: true } });

    expect(modes.lightPerception).toMatchObject({ id: "lightPerception", walls: true });
    expect([modes.lightPerception._canDetect(source(), token()), modes.lightPerception._canDetect(source(), cloaked), modes.lightPerception._canDetect(source(), absorbing)]).toEqual([true, false, true]);
    expect(modes.lightPerception._canDetect(source(), { ...token(), unseen: true })).toBe(false);
    expect([modes[AWARENESS]._canDetect(source(), token()), modes[AWARENESS]._canDetect(source(), cloaked)]).toEqual([true, false]);
    expect(modes.basicSight.constructor).toBe(foundry.canvas.perception.DetectionMode);
  });

  test("every token's sight is set up anew when a sense or a hiding comes or goes, or a token chooses another sight", () => {
    const update = jest.fn();
    const applied = jest.fn(() => update.mock.calls.length);
    const placed = [{ initializeVisionSource: jest.fn(), initializeLightSource: jest.fn() }, { initializeVisionSource: jest.fn(), initializeLightSource: jest.fn() }];
    global.canvas = { ready: true, perception: { update, applyRenderFlags: applied }, tokens: { placeables: placed } };
    const fire = (hook, ...args) => global.__ep.hookHandlers.get(hook).at(-1)(...args);
    const giving = { changes: [{ key: `${SENSE_KEY}radar`, value: true }] };
    const hiding = { system: { changes: [{ key: `${HIDDEN_KEY}sight`, value: true }] } };
    const other = { changes: [{ key: "system.mods.woundMod", value: 1 }] };

    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) fire(hook, giving);
    fire("createActiveEffect", hiding);
    expect(update).toHaveBeenCalledTimes(4);
    expect(update).toHaveBeenLastCalledWith({ initializeVisionModes: true, refreshVision: true, refreshLighting: true });
    expect(placed.map(token => token.initializeVisionSource.mock.calls.length)).toEqual([4, 4]);
    // What is seen changes right there, each time after it was asked for, and not with the next frame.
    expect(applied.mock.results.map(result => result.value)).toEqual([1, 2, 3, 4]);

    fire("createActiveEffect", other);
    fire("updateItem", { effects: [other] });
    fire("updateToken", {}, { x: 5 });
    fire("updateToken", {}, { flags: { eclipsephase: { showApproximation: false } } });
    expect(update).toHaveBeenCalledTimes(4);

    for (const hook of ["createItem", "updateItem", "deleteItem"]) fire(hook, { effects: [other, hiding] });
    fire("updateToken", {}, { flags: { eclipsephase: { sight: "radar" } } });
    fire("updateToken", {}, { flags: { eclipsephase: { sight: null } } });
    expect(update).toHaveBeenCalledTimes(9);

    canvas.ready = false;
    fire("createActiveEffect", giving);
    expect(update).toHaveBeenCalledTimes(9);
    expect(placed.map(token => token.initializeVisionSource.mock.calls.length)).toEqual([9, 9]);
    expect(placed.map(token => token.initializeLightSource.mock.calls.length)).toEqual([7, 7]);
  });

  test("a newly chosen sight takes over without waiting, whatever else is gathered up first", () => {
    const debounce = foundry.utils.debounce;
    const waiting = [];
    foundry.utils.debounce = fn => () => { waiting.push(fn); };
    try { registerRuleSight(); } finally { foundry.utils.debounce = debounce; }
    const update = jest.fn();
    global.canvas = { ready: true, perception: { update, applyRenderFlags: jest.fn() }, tokens: { placeables: [] } };
    const fire = (hook, ...args) => global.__ep.hookHandlers.get(hook).at(-1)(...args);

    fire("createActiveEffect", { changes: [{ key: `${SENSE_KEY}radar`, value: true }] });
    expect([update.mock.calls.length, waiting.length]).toEqual([0, 1]);

    fire("updateToken", {}, { flags: { eclipsephase: { sight: "radar" } } });
    expect([update.mock.calls.length, canvas.perception.applyRenderFlags.mock.calls.length, waiting.length]).toEqual([1, 1, 1]);
    registerRuleSight();
  });

  describe("the calm sight display", () => {
    const calmly = (display = "calm", photosensitive = false) => {
      global.__ep.setSetting("eclipsephase", "sightDisplay", display);
      global.__ep.setSetting("core", "photosensitiveMode", photosensitive);
      sightDisplayChanged();
    };

    afterEach(() => {
      global.canvas = {};
      calmly("immersive");
    });

    test("the user's sight display says whether the sights are calm, and Foundry's Photosensitive Mode always does", () => {
      global.canvas = {};
      const states = [sightIsCalm()];
      calmly();
      states.push(sightIsCalm());
      calmly("immersive", true);
      states.push(sightIsCalm());
      calmly("immersive");
      states.push(sightIsCalm());

      expect(states).toEqual([false, true, true, false]);
    });

    test("a changed sight display shows at once", () => {
      const update = jest.fn();
      global.canvas = { ready: true, perception: { update, applyRenderFlags: jest.fn() }, tokens: { placeables: [] } };
      calmly();

      expect([update.mock.calls.length, canvas.perception.applyRenderFlags.mock.calls.length]).toEqual([1, 1]);
    });

    test("calm marks stand still and show in full: whenever the wiper passed and however faintly a body is found, without a flash, a flicker, a grain, running waves or a pulsing outline", () => {
      const still = { dimensions: { distancePixels: 10 }, environment: DAY, app: { ticker: { lastTime: SWEEP.turn * 500 } } };
      global.canvas = still;
      const viewer = { ...source({ senses: { radar: 10 }, active: "radar" }), x: 0, y: 0, origin: { x: 0, y: 0 }, updateId: 1, level: levelOf([]), los: { config: { radius: 5000 } }, data: { angle: 180, rotation: 0 } };
      const found = inBody => {
        const target = { ...token({ body: body(inBody) }), center: { x: 0, y: -20 } };
        modes.radar._canDetect(viewer, target);
        modes.radar.testVisibility(viewer, { enabled: true, range: 0 }, { object: target, tests: [{ point: { x: 0, y: -20 } }] });
        return target;
      };
      const [machine, living] = [found("synth"), found("bio")];
      const moving = [markStrength(machine), markStrength(living), markFreshness(living), flicker(1, { x: 300, y: 50 }).strength];

      calmly();
      global.canvas = still;

      expect(moving[0]).toBeLessThan(SWEEP.blips.most);
      expect(moving[1]).toBeLessThan(SWEEP.faint.most);
      expect(moving[2]).toBeGreaterThan(0);
      expect(moving[3]).toBeLessThan(1);
      expect([markStrength(machine), markStrength(living), markFreshness(living)]).toEqual([1, 1, 0]);
      expect(SWEEP.faint.most).toBeLessThan(1);
      expect([flicker(1, { x: 300, y: 50 }), flicker(FLICKER.every * 5000, { x: 0, y: 0 })]).toEqual([{ strength: 1, frame: -1 }, { strength: 1, frame: -1 }]);
      expect([waveFrame(700, { x: 300, y: 120 }), waveFrame(1300, { x: 0, y: 0 })]).toEqual([0, 0]);

      const outlined = { detectionFilter: sensedFilter(), center: { x: 0, y: 0 } };
      readyMark(outlined);
      expect(outlined.detectionFilter.animated).toBe(false);
      calmly("immersive");
      global.canvas = still;
      readyMark(outlined);
      expect(outlined.detectionFilter.animated).toBe(true);
    });

    test("a calm token seen only from afar is a plain area in the colour of its disposition, and in a sight's own picture it keeps that picture's look with an outline", () => {
      CONFIG.Canvas.dispositionColors = { HOSTILE: 0xE72124, NEUTRAL: 0xF1D836, FRIENDLY: 0x43DFDF };
      foundry.utils.Color.from = number => ({ rgb: [(number >> 16) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255] });
      const eye = { ...source(), active: true, light: { contains: () => false } };
      const seen = { effects: { visionSources: [eye] } };
      global.canvas = seen;
      const standing = (disposition, changes = {}) => ({ detectionFilter: null, center: { x: 900, y: 0 }, document: { disposition }, ...changes });
      const [foe, friend, other] = [standing(-1), standing(1), standing(-1)];

      markFromAfar(foe);
      expect(foe.detectionFilter).toBeNull();

      calmly();
      global.canvas = seen;
      [foe, friend, other].forEach(markFromAfar);
      expect(foe.detectionFilter.outline).toMatchObject({ knockout: true, fill: 1, outlineColor: [0xE7 / 255, 0x21 / 255, 0x24 / 255, 1] });
      expect(friend.detectionFilter.outline.outlineColor).toEqual([0x43 / 255, 0xDF / 255, 0xDF / 255, 1]);
      expect([other.detectionFilter === foe.detectionFilter, foe.detectionFilter.far, filtersToken(foe.detectionFilter), markStrength(foe)]).toEqual([true, true, false, 1]);

      // Somebody found by a sense keeps that mark, and one's own token gets none.
      const [found, own] = [standing(-1, { detectionFilter: sensedFilter() }), standing(1, { vision: { active: true } })];
      [found, own].forEach(markFromAfar);
      expect([found.detectionFilter, own.detectionFilter]).toEqual([sensedFilter(), null]);

      // Under infrared the heat picture shows the token: it gets the outline alone.
      const heat = { ...source({ senses: { infrared: true }, active: "infrared" }), active: true, x: 0, y: 0, updateId: 1, isBlinded: false, light: { contains: () => false }, los: { config: { radius: 100 }, contains: () => true } };
      Object.assign(heat.object, { getLightRadius: metres => metres * 10, externalRadius: 10 });
      global.PIXI.Circle = class Circle { toPolygon() { return { contains: () => false }; } };
      global.canvas = { dimensions: { distancePixels: 10 }, effects: { visionSources: [heat] } };
      const warm = standing(-1);
      markFromAfar(warm);
      expect([warm.detectionFilter.outline.fill, warm.detectionFilter.far, warm.detectionFilter === foe.detectionFilter]).toEqual([0, true, false]);
      global.canvas = seen;

      // Seen clearly, a token is drawn as it is.
      eye.light.contains = () => true;
      const near = standing(-1);
      markFromAfar(near);
      expect(near.detectionFilter).toBeNull();
    });
  });
});

describe("what sets sight up anew beyond senses and sights", () => {
  let update;
  let placed;
  const fire = (hook, ...args) => global.__ep.hookHandlers.get(hook).at(-1)(...args);

  beforeAll(() => registerRuleSight());

  beforeEach(() => {
    update = jest.fn();
    placed = [{ initializeVisionSource: jest.fn(), initializeLightSource: jest.fn() }];
    global.canvas = { ready: true, perception: { update, applyRenderFlags: jest.fn() }, tokens: { placeables: placed } };
  });

  test("a wall that becomes shielded or stops being so, and no other change of a wall", () => {
    fire("updateWall", {}, { flags: { eclipsephase: { [SHIELDED_FLAG]: true } } });
    fire("updateWall", {}, { flags: { eclipsephase: { [SHIELDED_FLAG]: false } } });
    expect(update).toHaveBeenCalledTimes(2);

    fire("updateWall", {}, { c: [0, 0, 10, 10] });
    fire("updateWall", {}, { flags: { other: { [SHIELDED_FLAG]: true } } });
    expect(update).toHaveBeenCalledTimes(2);
    expect(placed[0].initializeVisionSource).toHaveBeenCalledTimes(2);
  });

  test("an actor that changes into another body, and a cyberbrain that comes or goes", () => {
    const brain = { changes: [{ key: CYBERBRAIN_MARKER, value: true }] };

    fire("updateActor", {}, { system: { activeMorph: "other" } });
    fire("createItem", { effects: [brain] });
    fire("deleteItem", { effects: [brain] });
    expect(update).toHaveBeenCalledTimes(3);

    fire("updateActor", {}, { system: { health: { physical: { value: 3 } } } });
    fire("updateActor", {}, { name: "Other" });
    expect(update).toHaveBeenCalledTimes(3);
  });
});

describe("daylight in a scene of before 3.0", () => {
  /**
   * A scene as the world holds it, recording what it is updated with.
   * @param {Object} [data] - tokenVision and the global light's settings
   * @returns {Object} The scene
   */
  function oldScene({ tokenVision = true, enabled = false, max = 1 } = {}) {
    return { tokenVision, environment: { globalLight: { enabled, darkness: { max } } }, tokens: [], update: jest.fn() };
  }

  test("a scene with token vision gets global illumination that goes out above dusk", () => {
    expect(sceneSightChanges(oldScene())).toEqual({ "environment.globalLight.enabled": true, "environment.globalLight.darkness.max": DUSK });
  });

  test("only what differs is changed, and a scene that has both needs nothing", () => {
    expect(sceneSightChanges(oldScene({ enabled: true }))).toEqual({ "environment.globalLight.darkness.max": DUSK });
    expect(sceneSightChanges(oldScene({ max: DUSK }))).toEqual({ "environment.globalLight.enabled": true });
    expect(sceneSightChanges(oldScene({ enabled: true, max: DUSK }))).toBeNull();
  });

  test("a scene without token vision is left as it is", () => {
    expect(sceneSightChanges(oldScene({ tokenVision: false }))).toBeNull();
  });

  test("switching sight on for a world changes its scenes with token vision and no other", async () => {
    const seen = oldScene();
    const title = oldScene({ tokenVision: false });
    const ready = oldScene({ enabled: true, max: DUSK });
    game.scenes.contents = [seen, title, ready];
    try {
      await switchOnSight();
    } finally {
      delete game.scenes.contents;
    }

    expect(seen.update).toHaveBeenCalledWith({ "environment.globalLight.enabled": true, "environment.globalLight.darkness.max": DUSK });
    expect(title.update).not.toHaveBeenCalled();
    expect(ready.update).not.toHaveBeenCalled();
  });

  test("a scene that cannot be changed does not keep the next one from its daylight", async () => {
    const broken = oldScene();
    broken.update.mockRejectedValue(new Error("no id"));
    const next = oldScene();
    jest.spyOn(console, "error").mockImplementation(() => {});
    game.scenes.contents = [broken, next];
    try {
      await switchOnSight();
    } finally {
      delete game.scenes.contents;
      jest.restoreAllMocks();
    }

    expect(next.update).toHaveBeenCalledTimes(1);
  });
});

describe("daylight in a new scene", () => {
  const dusk = { "environment.globalLight.darkness.max": DUSK };

  test("a scene made from nothing but a name gets global illumination that goes out above dusk", () => {
    expect(sceneSightDefaults({ name: "Habitat" })).toEqual({ "environment.globalLight.enabled": true, ...dusk });
    expect(sceneSightDefaults(undefined)).toEqual({ "environment.globalLight.enabled": true, ...dusk });
    expect(DUSK).toBe(0.4);
  });

  test("what a scene's data already decides is left alone, however the data is written", () => {
    expect(sceneSightDefaults({ environment: { globalLight: { enabled: false } } })).toEqual(dusk);
    expect(sceneSightDefaults({ "environment.globalLight.enabled": false })).toEqual(dusk);
    expect(sceneSightDefaults({ environment: { globalLight: { enabled: true } } })).toEqual(dusk);
    expect(sceneSightDefaults({ environment: { globalLight: { darkness: { max: 1 } } } })).toEqual({ "environment.globalLight.enabled": true });
    expect(sceneSightDefaults({ "environment.globalLight.darkness.max": 0 })).toEqual({ "environment.globalLight.enabled": true });
  });

  test("a scene whose data decides both is not changed", () => {
    expect(sceneSightDefaults({ environment: { globalLight: { enabled: false, darkness: { min: 0, max: 0.8 } } } })).toBeNull();
  });

  test("the scene is changed before it is created", () => {
    registerRuleSight();
    const preCreate = global.__ep.hookHandlers.get("preCreateScene").at(-1);
    const changes = [];

    preCreate({ updateSource: change => changes.push(change) }, { name: "Habitat" });
    preCreate({ updateSource: change => changes.push(change) }, { name: "Cave", environment: { globalLight: { enabled: false, darkness: { max: 1 } } } });

    expect(changes).toEqual([{ "environment.globalLight.enabled": true, ...dusk }]);
  });
});

describe("whether the ground at a point is seen right now", () => {
  const disc = radius => ({ contains: (x, y) => Math.hypot(x, y) <= radius });
  const token = (senses, chosen) => ({ getLightRadius: metres => metres * 10, externalRadius: 10, actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } });
  /**
   * A sight source stand-in, 10 pixels to the metre, whose line of sight is everything with y at or above 0.
   * @param {Object} object - Its token
   * @param {Object} [changes] - What differs from a source that looks
   * @returns {Object} The source
   */
  const watcher = (object, changes = {}) => ({
    active: true, isBlinded: false, updateId: 1, x: 0, y: 0, origin: { x: 0, y: 0 }, data: { angle: 180, rotation: 0 }, level: levelOf([]), object,
    los: { config: { radius: 5000 }, applyConstraint: circle => ({ contains: (x, y) => y >= 0 && Math.hypot(x, y) <= circle.radius }) },
    _getPolygonConfiguration: () => ({ type: "sight", angle: 180 }), ...changes
  });
  /**
   * The canvas stand-in with the sources looking, in light or in the dark.
   * @param {Object[]} sources - The sight sources
   * @param {Boolean} [lit] - Whether light falls on the ground
   * @returns {Function} Whether the ground at x, y is seen
   */
  const seenBy = (sources, lit = true, environment = DAY) => {
    global.canvas = { dimensions: { distancePixels: 10 }, environment, effects: { visionSources: sources, testInsideLight: () => lit } };
    return (x, y) => groundSeen({ x, y, elevation: 0 });
  };

  beforeAll(() => {
    global.PIXI = { ...global.PIXI, ...SHAPES, Circle: class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return disc(this.radius); } } };
    const create = (origin, config) => ({ ...disc(config.radius), config });
    global.CONFIG.Canvas = { ...global.CONFIG.Canvas, polygonBackends: { sight: { create }, sound: { create } } };
  });

  test("by plain sight in light: ahead as far as far sight goes, and around the figure as far as it hears", () => {
    const seen = seenBy([watcher(token())]);

    expect([seen(0, 500), seen(0, 1500), seen(0, -50), seen(0, -150)]).toEqual([true, false, true, false]);
  });

  test("by plain sight in the dark nothing is", () => {
    const seen = seenBy([watcher(token())], false);

    expect([seen(0, 500), seen(0, -50)]).toEqual([false, false]);
  });

  test("without daylight a lamp's light shows the ground ahead, and none of what the figure only hears around itself", () => {
    const seen = seenBy([watcher(token())], true, NIGHT);

    expect([seen(0, 500), seen(0, -50)]).toEqual([true, false]);
  });

  test("the picture of another sight needs no light, what the figure hears beside it does, and far sight is gone", () => {
    const sees = lit => seenBy([watcher(token({ lidar: 50 }, "lidar"))], lit);

    expect([sees(false)(0, 300), sees(false)(0, -50), sees(true)(0, -50), sees(true)(0, 800)]).toEqual([true, false, true, false]);
  });

  test("nobody looking, or a source that is not in use, sees nothing", () => {
    expect(seenBy([])(0, 50)).toBe(false);
    expect(seenBy([watcher(token(), { active: false })])(0, 50)).toBe(false);
  });

  test("a token that shares its sight through a tacnet sends plain sight whatever it looks with, and none of its senses", () => {
    const scout = shared => ({ ...token({ radar: 60, egoSense: true }, "radar"), sightIsShared: shared });

    expect([viewedSight(scout(false)), viewedSight(scout(true)), tokenSight(scout(true))]).toEqual(["radar", NORMAL, "radar"]);
    expect([seesPlainly(scout(false)), seesPlainly(scout(true)), clearSight(scout(false)), clearSight(scout(true))]).toEqual([false, true, 60, SIGHT.clear]);
    expect(["radar", "egoSense"].map(id => [senseRange(scout(false), id), senseRange(scout(true), id)])).toEqual([[60, 0], [10, 0]]);
    expect(sightPictures(watcher(scout(true)))).toEqual([]);
    expect(seenBy([watcher(scout(true))], false)(0, 300)).toBe(false);
  });

  test("shared sight leaves to the user's own sight what lies in its picture, and keeps the rest", () => {
    const own = watcher(token({ lidar: 50 }, "lidar"));
    const plain = watcher(token());
    const shared = watcher({ ...token(), sightIsShared: true });
    const at = (x, y) => ({ tests: [{ point: { x, y } }, { point: { x: 0, y: 900 } }] });
    seenBy([own, plain, shared]);

    expect([yieldsToOwnSight(shared, at(0, 300)), yieldsToOwnSight(shared, at(0, 800)), yieldsToOwnSight(shared, at(0, -50))]).toEqual([true, false, false]);
    expect([yieldsToOwnSight(own, at(0, 300)), yieldsToOwnSight(plain, at(0, 300)), yieldsToOwnSight(shared, { tests: [] })]).toEqual([false, false, false]);
    seenBy([plain, shared, watcher({ ...token({ lidar: 50 }, "lidar"), sightIsShared: true }), watcher(token({ lidar: 50 }, "lidar"), { active: false })]);
    expect(yieldsToOwnSight(shared, at(0, 300))).toBe(false);
  });

  test("shared sight never finds its own token, and judges a token by its middle", () => {
    const own = watcher(token({ lidar: 50 }, "lidar"));
    const shared = watcher({ ...token(), sightIsShared: true });
    const standing = (x, y) => ({ object: { center: { x, y } }, tests: [{ point: { x: 0, y: 900 } }] });
    seenBy([own, shared]);

    expect([yieldsToOwnSight(shared, standing(0, 300)), yieldsToOwnSight(shared, standing(0, 800))]).toEqual([true, false]);
    expect([yieldsToOwnSight(shared, { object: shared.object, tests: [] }), yieldsToOwnSight(own, { object: own.object, tests: [] })]).toEqual([true, false]);
  });

  test("a token that shares its sight shows as the user's own sight finds it in that sight's picture, and as it is elsewhere, with an aura where it is highlighted", () => {
    const own = watcher(token({ lidar: 50 }, "lidar"));
    const mate = (x, y) => ({ ...token(), sightIsShared: true, center: { x, y }, document: { getVisibilityTestPoints: () => [{ x, y }] } });
    const shown = (standing, found, mark) => {
      seenBy([own, watcher(standing)]);
      canvas.visibility = { testVisibility: (points, { object }) => { object.detectionFilter = found ? mark : null; return found; } };
      return [sharedTokenShown(standing), standing.detectionFilter];
    };
    const blip = blipMark([1, 0, 0]);

    expect([shown(mate(0, 300), true, blip), shown(mate(0, 300), false)]).toEqual([[true, blip], [false, null]]);
    expect([shown(mate(0, 800), true, blip), shown(mate(0, 800), false), shown(mate(0, 800), true, null)]).toEqual([[true, null], [true, null], [true, null]]);
    expect([shown(mate(0, 800), true, kinMark(null, true)), shown(mate(0, 800), true, kinMark())]).toEqual([[true, kinMark()], [true, kinMark()]]);
  });
});

describe("the mask of clear sight", () => {
  const screen = { width: 1200, height: 800 };
  const stage = { tx: 10, ty: 20, a: 1 };
  /**
   * A sight source stand-in.
   * @param {Object} [changes] - What differs from the default source
   * @returns {Object} The source
   */
  const source = (changes = {}) => ({ sourceId: "Token.a", updateId: 1, x: 500, y: 500, lightRadius: 305, ...changes });
  /**
   * A token stand-in with the picture it is drawn with.
   * @param {Object} [mesh] - What differs from the default picture
   * @returns {Object} The token
   */
  const token = (mesh = {}) => ({ id: "t1", mesh: { position: { x: 900, y: 500 }, scale: { x: 0.5, y: 0.5 }, rotation: 0, texture: { baseTexture: { uid: 7 } }, ...mesh } });

  test("it is the same while nothing moves", () => {
    expect(maskStamp(screen, stage, [source()], [token()], 40)).toBe(maskStamp({ ...screen }, { ...stage }, [source()], [token()], 40));
  });

  test("the outline around a token seen from afar leaves it as it is", () => {
    expect(maskStamp(screen, stage, [source()], [{ ...token(), detectionFilter: { far: true } }], 40)).toBe(maskStamp(screen, stage, [source()], [token()], 40));
  });

  test("it is drawn again when the view, a source or a seen token changes, or a token gets a filter of its own", () => {
    const still = maskStamp(screen, stage, [source()], [token()], 40);
    const changed = [
      maskStamp({ width: 1000, height: 800 }, stage, [source()], [token()], 40),
      maskStamp(screen, { tx: 11, ty: 20, a: 1 }, [source()], [token()], 40),
      maskStamp(screen, { tx: 10, ty: 20, a: 2 }, [source()], [token()], 40),
      maskStamp(screen, stage, [source({ updateId: 2 })], [token()], 40),
      maskStamp(screen, stage, [source({ lightRadius: 0 })], [token()], 40),
      maskStamp(screen, stage, [source({ object: { sightIsShared: true } })], [token()], 40),
      maskStamp(screen, stage, [source(), source({ sourceId: "Token.b" })], [token()], 40),
      maskStamp(screen, stage, [source()], [token({ position: { x: 901, y: 500 } })], 40),
      maskStamp(screen, stage, [source()], [token({ rotation: 1 })], 40),
      maskStamp(screen, stage, [source()], [token({ texture: { baseTexture: { uid: 8 } } })], 40),
      maskStamp(screen, stage, [source()], [{ ...token(), detectionFilter: {} }], 40),
      maskStamp(screen, stage, [source()], [], 40),
      maskStamp(screen, stage, [source()], [token()], 80)
    ];

    expect(changed.filter(stamp => stamp === still)).toHaveLength(0);
    expect(new Set(changed).size).toBe(changed.length);
  });
});

describe("the mask of what the sights draw", () => {
  const screen = { width: 1200, height: 800 };
  const stage = { tx: 10, ty: 20, a: 1 };
  /**
   * A part of a sight's picture, with its sight source.
   * @param {Object} [changes] - What differs from a lidar picture reaching 1000 pixels
   * @returns {Object} The part
   */
  const picture = (changes = {}) => ({ source: { sourceId: "Token.a", updateId: 1 }, id: "lidar", reach: 1000, ...changes });

  test("it is the same while nothing moves", () => {
    expect(pictureStamp(screen, stage, [picture()], 40)).toBe(pictureStamp({ ...screen }, { ...stage }, [picture()], 40));
  });

  test("it is drawn again when the view or a part of a picture changes", () => {
    const still = pictureStamp(screen, stage, [picture()], 40);
    const changed = [
      pictureStamp({ width: 1200, height: 900 }, stage, [picture()], 40),
      pictureStamp(screen, { tx: 10, ty: 21, a: 1 }, [picture()], 40),
      pictureStamp(screen, { tx: 10, ty: 20, a: 0.5 }, [picture()], 40),
      pictureStamp(screen, stage, [picture({ source: { sourceId: "Token.a", updateId: 2 } })], 40),
      pictureStamp(screen, stage, [picture({ reach: 500 })], 40),
      pictureStamp(screen, stage, [picture({ id: "sonar" })], 40),
      pictureStamp(screen, stage, [picture({ bodies: "a:10:20:15" })], 40),
      pictureStamp(screen, stage, [picture({ bodies: "a:11:20:15" })], 40),
      pictureStamp(screen, stage, [picture(), picture({ source: { sourceId: "Token.b", updateId: 1 } })], 40),
      pictureStamp(screen, stage, [], 40),
      pictureStamp(screen, stage, [picture()], 80)
    ];

    expect(changed.filter(stamp => stamp === still)).toHaveLength(0);
    expect(new Set(changed).size).toBe(changed.length);
  });
});

describe("the lines of the walls a sketch shows", () => {
  test("each wall is a strip as wide as the line along it, cut into two triangles", () => {
    const { vertices, sides, indices } = wallQuads([{ ax: 0, ay: 0, bx: 10, by: 0 }, { ax: 5, ay: 5, bx: 5, by: 25 }], 4);

    expect(Array.from(vertices)).toEqual([0, 2, 10, 2, 10, -2, 0, -2, 3, 5, 3, 25, 7, 25, 7, 5]);
    expect(Array.from(sides)).toEqual([1, 1, -1, -1, 1, 1, -1, -1]);
    expect(indices).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  });

  test("no walls are nothing to draw, and a wall without length draws no broken strip", () => {
    expect(wallQuads([], 4)).toEqual({ vertices: new Float32Array(0), sides: new Float32Array(0), indices: [] });
    expect(Array.from(wallQuads([{ ax: 5, ay: 5, bx: 5, by: 5 }], 4).vertices).every(Number.isFinite)).toBe(true);
  });
});

describe("the triangles of clear sight", () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  /**
   * An earcut stand-in that fans an outline out from its first corner.
   * @param {Number[]} points - The outline, x and y in turn
   * @returns {Number[]} Three corners per triangle
   */
  const fan = points => {
    const cut = [];
    for (let corner = 1; corner < points.length / 2 - 1; corner++) cut.push(0, corner, corner + 1);
    return cut;
  };
  const rim = { vertices: new Float32Array([20, 0, 30, 0, 30, 10]), indices: new Uint16Array([0, 1, 2]) };

  test("without a rim it is the line of sight alone", () => {
    const { vertices, indices } = sightTriangles(square, fan);

    expect(Array.from(vertices)).toEqual(square);
    expect(indices).toEqual([0, 1, 2, 0, 2, 3]);
  });

  test("a rim is added behind the line of sight, its triangles pointing at its own corners", () => {
    const { vertices, indices } = sightTriangles(square, fan, rim);

    expect(Array.from(vertices)).toEqual([...square, 20, 0, 30, 0, 30, 10]);
    expect(indices).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6]);
  });

  test("a line of sight too small to draw leaves the rim alone", () => {
    const { vertices, indices } = sightTriangles([0, 0, 10, 0], fan, rim);

    expect(Array.from(vertices)).toEqual([20, 0, 30, 0, 30, 10]);
    expect(indices).toEqual([0, 1, 2]);
  });

  test("an empty rim adds nothing, and nothing at all is nothing to draw", () => {
    const empty = { vertices: new Float32Array(0), indices: new Uint16Array(0) };

    expect(sightTriangles(square, fan, empty).indices).toEqual([0, 1, 2, 0, 2, 3]);
    expect(sightTriangles([], fan, empty)).toEqual({ vertices: new Float32Array(0), indices: [] });
  });
});

describe("the triangles of a picture that passes walls", () => {
  test("they run from the source to every stretch of the outline, all the way round", () => {
    const { vertices, rims, indices } = fanTriangles([10, 0, 0, 10, -10, 0, 0, -10], { x: 1, y: 2 });

    expect(Array.from(vertices)).toEqual([1, 2, 10, 0, 0, 10, -10, 0, 0, -10]);
    expect(indices).toEqual([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
    expect(Array.from(rims)).toEqual([0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  test("a point where a wall stops the sight is on the outline, and the reach does not end there", () => {
    const { rims } = fanTriangles([10, 0, 0, 10, -10, 0, 0, -10], { x: 0, y: 0 }, [false, true, false, false]);

    expect(Array.from(rims)).toEqual([0, 0, 1, 1, 1, 0, 1, 1, 1, 1]);
  });

  test("they stop short of the outline where a line is to be covered by a share only, and still say how far along the whole line they lie", () => {
    const { vertices, rims } = fanTriangles([10, 0, 0, 10, -10, 0, 0, -10], { x: 0, y: 0 }, [false, true, false, false], [0.5, 0.25, 1]);

    expect(Array.from(vertices)).toEqual([0, 0, 5, 0, 0, 2.5, -10, 0, 0, -10]);
    expect(Array.from(rims)).toEqual([0, 0, 0.5, 0.5, 0.25, 0, 1, 1, 1, 1]);
  });

  test("the share of a line that lies before a wall it passes: all of it where it passes no such wall", () => {
    const points = [0, 0, 100, 0, 0, 50, -80, 0];
    const passed = [[], [20, 60], [25], []];

    expect(sharesBefore(points, { x: 0, y: 0 }, passed, 0)).toEqual([1, 0.2, 0.5, 1]);
    expect(sharesBefore(points, { x: 0, y: 0 }, passed, 1)).toEqual([1, 0.6, 1, 1]);
    expect(sharesBefore(points, { x: 0, y: 0 }, passed, 2)).toEqual([1, 1, 1, 1]);
  });

  test("less than a stretch of outline is nothing to draw", () => {
    expect(fanTriangles([10, 0], { x: 0, y: 0 })).toEqual({ vertices: new Float32Array(0), rims: new Float32Array(0), indices: [] });
  });
});

describe("a source's field of view on the map", () => {
  /**
   * A sight source with the senses effects wrote on its token's actor and the sight chosen on the token.
   * @param {{angle: Number, rotation: Number}} data - How wide the source looks and which way its token faces
   * @param {Object} [senses] - The senses given, by id
   * @param {String} [chosen] - The sight chosen on the token
   * @returns {Object} The source
   */
  const source = (data, senses, chosen) => ({ data, object: { getLightRadius: metres => metres * 10, externalRadius: 15, actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } } });
  const quarter = Math.PI / 2;

  beforeEach(() => { global.canvas = { environment: DAY }; });

  test("plain sight looks the way the token faces, half a circle wide, and hears as far as awareness goes", () => {
    expect(fieldOfView(source({ angle: 180, rotation: 0 }))).toEqual({ facing: quarter, half: quarter, own: 15, heard: SIGHT.awareness * 10, far: SIGHT.far * 10, drawn: false });
    expect(fieldOfView(source({ angle: 180, rotation: 270 })).facing).toBeCloseTo(Math.PI * 2, 10);
  });

  test("all-round sight has no sides, and neither has a sight that does not work through the eyes", () => {
    expect(fieldOfView(source({ angle: 360, rotation: 0 })).half).toBe(Math.PI);
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { radar: true }, "radar")).half).toBe(Math.PI);
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { lidar: true }, "lidar")).half).toBe(quarter);
  });

  test("a sight that takes up the hearing hears nothing around", () => {
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { sonar: true }, "sonar"))).toMatchObject({ half: Math.PI, heard: 0 });
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { radar: true }, "radar")).heard).toBe(SIGHT.awareness * 10);
  });

  test("without daylight what it hears shows nothing of the map, so its field of view has sides all the way to the figure", () => {
    global.canvas = { environment: NIGHT };

    expect(fieldOfView(source({ angle: 180, rotation: 0 }))).toMatchObject({ half: quarter, heard: 0, far: SIGHT.far * 10 });
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { radar: true }, "radar")).heard).toBe(0);
  });

  test("only plain sight has far sight that ends somewhere, also the one that needs no light; another sight ends where its picture does", () => {
    expect(fieldOfView(source({ angle: 360, rotation: 0 })).far).toBe(SIGHT.far * 10);
    expect(["lidar", "radar", "sonar"].map(id => fieldOfView(source({ angle: 180, rotation: 0 }, { [id]: true }, id)).far)).toEqual([0, 0, 0]);
    expect(fieldOfView(source({ angle: 180, rotation: 0 }, { enhancedVision: true, lowLight: true, infrared: true }, "lowLight")).far).toBe((SENSES.lowLight.range + SENSES.lowLight.extra) * 10);
  });

  test("a sight that draws a picture in place of plain sight says so, plain sight without light does not", () => {
    const drawn = (senses, chosen) => fieldOfView(source({ angle: 180, rotation: 0 }, senses, chosen)).drawn;

    expect([drawn({ enhancedVision: true, lowLight: true, infrared: true }, "infrared"), drawn({ lidar: true }, "lidar"), drawn({ radar: true }, "radar"), drawn({ sonar: true }, "sonar")]).toEqual([true, true, true, true]);
    expect([drawn(), drawn({ enhancedVision: true, lowLight: true, infrared: true }, "lowLight")]).toEqual([false, false]);
  });
});

describe("an outline pulled in towards its source", () => {
  test("every point comes closer along its line from the source, as far as there is room", () => {
    const pulled = pulledIn([100, 0, 0, 50, -5, 0, 30, 40], { x: 0, y: 0 }, 10);

    expect(pulled.map(value => Math.round(value * 1e6) / 1e6 + 0)).toEqual([90, 0, 0, 40, 0, 0, 24, 32]);
    expect(pulledIn([130, 40], { x: 30, y: 40 }, 25)).toEqual([105, 40]);
  });

  test("a point a wall stops the sight at stays, and so does the source itself", () => {
    expect(pulledIn([0, 0, 100, 0, 0, 100], { x: 0, y: 0 }, 10, [false, true, false])).toEqual([0, 0, 100, 0, 0, 90]);
  });

  test("an outline held within a distance keeps what lies nearer and takes in what lies further out", () => {
    expect(heldWithin([100, 0, 0, 50, 30, 40, 0, 0], { x: 0, y: 0 }, 50)).toEqual([50, 0, 0, 50, 30, 40, 0, 0]);
    expect(heldWithin([130, 40, 30, 20], { x: 30, y: 40 }, 25)).toEqual([55, 40, 30, 20]);
    expect(heldWithin([100, 0], { x: 0, y: 0 }, Infinity)).toEqual([100, 0]);
  });
});

describe("the rays of a scan with points of light", () => {
  const square = [100, -100, 100, 100, -100, 100, -100, -100];
  const rounded = values => Array.from(values, value => Math.round(value * 100) / 100);
  const STEP = 0.02;
  /**
   * A body as the scan sees it from where it stands.
   * @param {Number} away - How far its middle lies
   * @param {Number} turn - In which direction, in radians
   * @param {Number} radius - The radius of its space
   * @returns {{away: Number, turn: Number, radius: Number}} The body
   */
  const body = (away, turn, radius) => ({ away, turn, radius });

  test("each ray gets as far as the outline around its origin, wherever in it the origin lies", () => {
    expect(rounded(rayEnds(square, { x: 0, y: 0 }, 4))).toEqual([100, 100, 100, 100]);
    expect(rounded(rayEnds(square, { x: 50, y: 0 }, 4))).toEqual([50, 100, 150, 100]);
    expect(rounded(rayEnds(square, { x: 0, y: 0 }, 12).slice(0, 4))).toEqual([100, 115.47, 115.47, 100]);
  });

  test("a ray along which the outline lies nowhere gets nowhere: outside the cone of a sight that looks forward", () => {
    const cone = [0, 0, 100, -100, 100, 100];

    expect(rounded(rayEnds(cone, { x: 0, y: 0 }, 12))).toEqual([100, 115.47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 115.47]);
    expect(rounded(rayEnds([], { x: 0, y: 0 }, 4))).toEqual([0, 0, 0, 0]);
  });

  test("a body is reached while it is at least as wide as two rays lie apart at its distance", () => {
    expect(reachedByRays([body(100, 0, 1.5), body(100, 1, 0.9), body(1000, 2, 15), body(1000, 3, 9)], STEP)).toEqual([true, false, true, false]);
  });

  test("a nearer body that is reached hides what lies behind it, whatever order the bodies come in", () => {
    const [front, behind, beside] = [body(200, 0, 15), body(500, 0.02, 15), body(500, 0.3, 15)];

    expect(reachedByRays([front, behind, beside], STEP)).toEqual([true, false, true]);
    // A body that does not stop the scan is reached and hides nobody.
    expect(reachedByRays([{ ...front, stops: false }, behind, beside], STEP)).toEqual([true, true, true]);
    expect(reachedByRays([front, { ...behind, stops: false }, beside], STEP)).toEqual([true, false, true]);
    expect(reachedByRays([behind, beside, front], STEP)).toEqual([false, true, true]);
    expect(reachedByRays([body(200, Math.PI - 0.01, 15), body(500, 0.01 - Math.PI, 15)], STEP)).toEqual([true, false]);
  });

  test("a body that shows past a nearer one is reached where the open stretch is wide enough for a ray, also between two bodies", () => {
    const front = body(200, 0, 15);

    expect(reachedByRays([front, body(500, 0.08, 15)], STEP)).toEqual([true, true]);
    expect(reachedByRays([front, body(500, 0.06, 15)], STEP)).toEqual([true, false]);
    expect(reachedByRays([body(200, -0.1, 15), body(200, 0.1, 15), body(500, 0, 15)], STEP)).toEqual([true, true, true]);
    expect(reachedByRays([body(200, -0.08, 15), body(200, 0.08, 15), body(500, 0, 15)], STEP)).toEqual([true, true, false]);
  });

  test("a body too narrow to be reached hides nothing, and neither does one that stands on the scan itself", () => {
    expect(reachedByRays([body(100, 0, 0.9), body(500, 0, 15)], STEP)).toEqual([false, true]);
    expect(reachedByRays([body(5, 0, 15), body(500, 0, 15)], STEP)).toEqual([true, true]);
  });

  test("a ray that ends short of the scan's reach ends at a wall, one that gets to the end of the reach or to the rim of the map at nothing", () => {
    const origin = { x: 0, y: 0 };

    expect(Array.from(scanRays(square, origin, { count: 4, reach: 1000 }).hits)).toEqual([1, 1, 1, 1]);
    expect(Array.from(scanRays(square, origin, { count: 4, reach: 100 }).hits)).toEqual([0, 0, 0, 0]);
    expect(Array.from(scanRays(square, origin, { count: 4, reach: 1000, rims: [{ x: -100, y: -100, width: 200, height: 300 }] }).hits)).toEqual([0, 1, 0, 0]);
    expect(rounded(scanRays(square, origin, { count: 4, reach: 1000 }).ends)).toEqual([100, 100, 100, 100]);
  });

  test("a ray that gets no further than the scanning figure's own space ends at nothing: behind a figure that looks forward", () => {
    const forward = [100, -100, 100, 100, 0, 100, 0, 10, -10, 0, 0, -10, 0, -100];
    const { ends, hits } = scanRays(forward, { x: 0, y: 0 }, { count: 2, reach: 1000, own: 10 });

    expect([rounded(ends), Array.from(hits)]).toEqual([[100, 10], [1, 0]]);
    expect(Array.from(scanRays(forward, { x: 0, y: 0 }, { count: 2, reach: 1000 }).hits)).toEqual([1, 1]);
  });

  test("a ray ends at the front of a body that stands in its way before that, and at no body behind a wall or around its origin", () => {
    const origin = { x: 0, y: 0 };
    const scan = bodies => scanRays(square, origin, { count: 4, reach: 1000, bodies });

    expect([rounded(scan([{ x: 50, y: 0, radius: 10 }]).ends), Array.from(scan([{ x: 50, y: 0, radius: 10 }]).hits)]).toEqual([[40, 100, 100, 100], [2, 1, 1, 1]]);
    expect(rounded(scan([{ x: 150, y: 0, radius: 10 }, { x: 5, y: 0, radius: 10 }]).ends)).toEqual([100, 100, 100, 100]);
    expect(rounded(scan([{ x: 0, y: -60, radius: 10 }, { x: 0, y: -30, radius: 5 }]).ends)).toEqual([100, 100, 100, 25]);
    const cone = scanRays([0, 0, 100, -100, 100, 100], origin, { count: 12, reach: 1000, bodies: [{ x: 0, y: 50, radius: 10 }] });
    expect([cone.ends[3], cone.hits[3]]).toEqual([0, 0]);
  });

  test("what the rays find is written as four bytes a ray, a row a scan: how far as a part of the reach, and what stops it", () => {
    const bytes = new Uint8Array(32);
    packScan(bytes, 1, { reach: 1000, ends: new Float32Array([0, 500, 1200, 250]), hits: new Uint8Array([0, 1, 0, 2]) });

    expect(Array.from(bytes.slice(0, 16))).toEqual(new Array(16).fill(0));
    expect(Array.from(bytes.slice(16))).toEqual([0, 0, 0, 255, 128, 0, 128, 255, 255, 255, 0, 255, 64, 0, 255, 255]);
  });
});

describe("where the pictures are sharp, as the map picture reads it", () => {
  const part = (x, y, reach, sharp, more = {}) => ({ part: 0, plain: false, source: { x, y }, reach, sharp, ...more });

  test("without a picture that goes on past its sight's range there is nothing to tell", () => {
    expect(packSharp([part(1, 2, 300, 300), part(1, 2, 10, 10, { part: 1 })]).count).toBe(0);
    expect(packSharp([]).count).toBe(0);
    // Plain sight without light tells clear from far by itself.
    expect(packSharp([part(1, 2, 1000, 300, { plain: true })]).count).toBe(0);
  });

  test("with one, every sight that draws a picture says where it stands and how far it is sharp, once", () => {
    const { count, places } = packSharp([part(100, 200, 500, 300), part(100, 200, 10, 10, { part: 1 }), part(-50, 60, 400, 400), part(7, 8, 1000, 300, { plain: true })]);

    expect(count).toBe(2);
    expect(Array.from(places.slice(0, 6))).toEqual([100, 200, 300, -50, 60, 400]);
    expect(places).toHaveLength(24);
    expect(packSharp(Array.from({ length: 12 }, (unused, index) => part(index, 0, 500, 300))).count).toBe(8);
  });
});

describe("where the sights stand that sweep or pulse, as the map picture reads it", () => {
  const picture = (look, x, y, reach) => ({ look, source: { x, y }, reach });

  test("every picture that sweeps gives where its source stands and how far it reaches, the others nothing", () => {
    const { count, places } = packTimed([picture("pulse", 1, 2, 3), picture("sweep", 100, 200, 1000), picture("material", 4, 5, 6), picture("sweep", -50, 60, 400)], "sweep");

    expect(count).toBe(2);
    expect(Array.from(places.slice(0, 6))).toEqual([100, 200, 1000, -50, 60, 400]);
    expect(Array.from(places.slice(6)).every(value => value === 0)).toBe(true);
  });

  test("without a sweep there is none, and more than the map picture takes are left out", () => {
    expect(packTimed([picture("pulse", 1, 2, 3)], "sweep").count).toBe(0);
    const many = packTimed(Array.from({ length: 12 }, (unused, index) => picture("sweep", index, 0, 10)), "sweep");

    expect(many.count).toBe(8);
    expect(many.places).toHaveLength(24);
  });

  test("a sight that pulses counts once, however many parts its picture has round the corners", () => {
    const here = { x: 10, y: 20 };
    const there = { x: 300, y: 40 };
    const part = (source, reach) => ({ look: "pulse", source, reach });
    const { count, places } = packTimed([part(here, 200), part(here, 200), picture("sweep", 1, 2, 3), part(there, 150), part(here, 200)], "pulse");

    expect(count).toBe(2);
    expect(Array.from(places.slice(0, 6))).toEqual([10, 20, 200, 300, 40, 150]);
  });
});

describe("which bodies run cool", () => {
  const token = type => ({ actor: { type: "character", items: { get: () => null, some: () => false }, system: { physical: { activeMorphType: type } } } });

  test("a machine does, a living body does not", () => {
    expect([token("synth"), token("bio"), {}, undefined].map(runsCool)).toEqual([true, false, false, false]);
  });
});

describe("the picture of the fields of view", () => {
  const screen = { width: 800, height: 600 };
  const stage = { tx: 10, ty: 20, a: 1 };
  const field = (changes = {}) => ({ source: { sourceId: "Token.a", updateId: 1 }, x: 100, y: 200, facing: 0, half: Math.PI / 2, own: 15, heard: 100, far: 1000, drawn: false, ...changes });

  test("it is the same while nothing moves", () => {
    expect(fieldStamp(screen, stage, [field()])).toBe(fieldStamp({ ...screen }, { ...stage }, [field()]));
  });

  test("it is drawn again when the view changes, a source sees anew, moves, turns or comes, or its hearing, far sight or sight changes", () => {
    const still = fieldStamp(screen, stage, [field()]);
    const changed = [
      fieldStamp({ width: 1000, height: 600 }, stage, [field()]),
      fieldStamp(screen, { tx: 11, ty: 20, a: 1 }, [field()]),
      fieldStamp(screen, { tx: 10, ty: 20, a: 2 }, [field()]),
      fieldStamp(screen, stage, [field({ source: { sourceId: "Token.a", updateId: 2 } })]),
      fieldStamp(screen, stage, [field({ x: 101 })]),
      fieldStamp(screen, stage, [field({ facing: 1 })]),
      fieldStamp(screen, stage, [field({ half: Math.PI })]),
      fieldStamp(screen, stage, [field({ heard: 0 })]),
      fieldStamp(screen, stage, [field({ far: 500 })]),
      fieldStamp(screen, stage, [field({ drawn: true })]),
      fieldStamp(screen, stage, [field(), field({ source: { sourceId: "Token.b", updateId: 1 } })]),
      fieldStamp(screen, stage, [])
    ];

    expect(new Set([still, ...changed]).size).toBe(changed.length + 1);
  });

  test("any number of sources has room in it", () => {
    const many = Array.from({ length: 12 }, (unused, index) => field({ source: { sourceId: `Token.${index}`, updateId: 1 } }));

    expect(fieldStamp(screen, stage, many).split("|")).toHaveLength(5 + 12);
  });
});

describe("the mask of where light falls", () => {
  const screen = { width: 800, height: 600 };
  const stage = { tx: 10, ty: 20, a: 1 };
  const lamp = { sourceId: "Token.a", updateId: 1, x: 100, y: 200, data: { bright: 150, dim: 300 } };

  test("it is the same while nothing moves", () => {
    expect(lightStamp(screen, stage, [lamp])).toBe(lightStamp({ ...screen }, { ...stage }, [{ ...lamp }]));
  });

  test("it is drawn again when the view or a light changes, comes or goes", () => {
    const now = lightStamp(screen, stage, [lamp]);
    const changed = [
      lightStamp({ ...screen, width: 900 }, stage, [lamp]), lightStamp(screen, { ...stage, a: 2 }, [lamp]), lightStamp(screen, stage, []),
      lightStamp(screen, stage, [{ ...lamp, updateId: 2 }]), lightStamp(screen, stage, [{ ...lamp, x: 101 }]), lightStamp(screen, stage, [{ ...lamp, data: { bright: 150, dim: 400 } }])
    ];

    expect(changed.every(stamp => stamp !== now)).toBe(true);
    expect(new Set(changed).size).toBe(changed.length);
  });

  test("a light's warmth shows over a sixth of its reach, that of a light a token carries one metre past the token's rim", () => {
    expect(glowReach(120, null, 20)).toBeCloseTo(20, 9);
    expect(glowReach(610, 10, 20)).toBe(30);
  });

  test("it is drawn again when a body that runs cool comes, goes or moves", () => {
    const body = (mesh = {}) => ({ id: "t1", mesh: { position: { x: 900, y: 500 }, scale: { x: 0.5, y: 0.5 }, rotation: 0, texture: { baseTexture: { uid: 7 } }, ...mesh } });
    const stamps = [lightStamp(screen, stage, [lamp]), lightStamp(screen, stage, [lamp], [body()]), lightStamp(screen, stage, [lamp], [body({ position: { x: 901, y: 500 } })]), lightStamp(screen, stage, [lamp], [body({ rotation: 1 })])];

    expect(new Set(stamps).size).toBe(stamps.length);
    expect(lightStamp(screen, stage, [lamp], [body()])).toBe(stamps[1]);
  });
});
