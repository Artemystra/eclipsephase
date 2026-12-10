import { SIGHT, AWARENESS, LAMP, SENSES, SENSE_KEY, HIDDEN_KEY, ruleSight, ruleDetection, seenOnlyFromAfar, sceneSightDefaults, registerRuleSight, shinesAt, carriesLamp, lampLight, heardFilter, onlyHeard, actorSenses, sensesInUse, senseRange, hiddenFrom, senseFinds, sensedFilter, heatFilter, actorSight, sensePictures, NIGHT_LOOK, NIGHT_MODE, DUSK } from "../../module/canvas/senses.js";
import { maskStamp, pictureStamp, sightTriangles } from "../../module/canvas/sight-filter.js";

/**
 * Turns metres into a token's pixel radius the way a token on a 10 pixel grid with a 5 pixel body does.
 * @param {Number} metres - The range
 * @returns {Number} The radius in pixels
 */
const toPixels = metres => metres * 10 + 5;

describe("a token's sight by the rules", () => {
  test("it sees half a circle forward, clear as far as clear sight goes, and nothing in the dark", () => {
    const configured = { x: 100, y: 200, rotation: 90, angle: 360, radius: 600, lightRadius: Infinity, visionMode: "basic" };

    const sight = ruleSight(configured, toPixels);

    expect(sight).toEqual({ x: 100, y: 200, rotation: 90, angle: SIGHT.angle, radius: 0, lightRadius: toPixels(SIGHT.clear), visionMode: "basic" });
    expect(configured.radius).toBe(600);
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
    expect(ruleDetection({ [AWARENESS]: { enabled: false, range: 3 } })[AWARENESS]).toEqual({ enabled: false, range: 3 });
  });

  test("light perception set shorter than far sight stays as short", () => {
    expect(ruleDetection({ lightPerception: { enabled: true, range: 12 } }).lightPerception.range).toBe(12);
  });

  test("all-round sight opens the half circle to a whole one, and changes nothing else", () => {
    const configured = { rotation: 90, angle: 90, radius: 600, lightRadius: Infinity };

    expect(ruleSight(configured, toPixels, { allRound: true, night: 0 })).toEqual({ rotation: 90, angle: 360, radius: 0, lightRadius: toPixels(SIGHT.clear) });
    expect(ruleSight(configured, toPixels, { allRound: false, night: 0 }).angle).toBe(SIGHT.angle);
  });

  test("night sight sees in the dark as far as it reaches, with its own look", () => {
    const configured = { rotation: 90, angle: 360, radius: 600, lightRadius: Infinity, saturation: 0, attenuation: 0.1, brightness: 0 };

    const sight = ruleSight(configured, toPixels, { allRound: false, night: 45 });

    expect(sight).toEqual({ rotation: 90, angle: SIGHT.angle, radius: toPixels(45), lightRadius: toPixels(SIGHT.clear), brightness: 0, ...NIGHT_LOOK });
    expect(NIGHT_LOOK.saturation).toBeLessThan(0);
    expect(sight.visionMode).toBe(NIGHT_MODE);
    expect(ruleSight({ ...configured, visionMode: "basic" }, toPixels, { allRound: false, night: 0 })).toMatchObject({ radius: 0, saturation: 0, attenuation: 0.1, visionMode: "basic" });
  });
});

describe("what a figure's sight can do beyond the usual", () => {
  /**
   * An actor stand-in with the senses effects wrote on it.
   * @param {Object} [senses] - The senses given, by id
   * @returns {Object} The actor
   */
  const actor = senses => ({ system: { additionalSystems: { senses } } });

  test("without anything it sees forward only, and not in the dark", () => {
    expect(actorSight(actor())).toEqual({ allRound: false, night: 0 });
    expect(actorSight(undefined)).toEqual({ allRound: false, night: 0 });
  });

  test("enhanced vision sees in the dark as far as night sight goes, or as far as its effect names", () => {
    expect(actorSight(actor({ enhancedVision: true })).night).toBe(SIGHT.night);
    expect(actorSight(actor({ enhancedVision: "true" })).night).toBe(SIGHT.night);
    expect(actorSight(actor({ enhancedVision: 55 })).night).toBe(55);
    expect([false, "false", 0, ""].map(value => actorSight(actor({ enhancedVision: value })).night)).toEqual([0, 0, 0, 0]);
  });

  test("360 vision sees all round, and neither brings the other", () => {
    expect(actorSight(actor({ vision360: true }))).toEqual({ allRound: true, night: 0 });
    expect(actorSight(actor({ vision360: false, enhancedVision: true }))).toEqual({ allRound: false, night: SIGHT.night });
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
  const visibility = () => ({ surfaceExposure: { visible: false }, vision: { light: { mask: { preview: surface(), surfaceExposure: surface() } } } });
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
  const source = (changes = {}) => ({
    hasActiveLayer: true, isBlinded: false, lightRadius: 300, updateId: 1, x: 0, y: 0, origin: { x: 0, y: 0 },
    object: { getLightRadius: metres => metres * 10 },
    los: { config: { radius: 5000 }, applyConstraint: circle => ({ name: "far", radius: circle.radius, surfaceExposure: changes.farRim }) },
    _getPolygonConfiguration: () => ({ type: "sight", angle: 180 }),
    ...changes
  });
  let draw;

  beforeAll(() => {
    global.PIXI = { ...global.PIXI, Circle: class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } } };
    global.CONFIG.Canvas = { ...global.CONFIG.Canvas, polygonBackends: { sight: { create: (origin, config) => ({ name: "around", config, surfaceExposure: config.source?.aroundRim }) } } };
    registerRuleSight();
    draw = global.__ep.hookHandlers.get("visibilityRefresh").at(-1);
  });

  test("the line of sight as far as far sight goes and the surroundings are seen, and not kept", () => {
    const group = visibility();
    global.canvas = { effects: { visionSources: [source()] } };

    draw(group);

    const [far, around] = group.vision.light.mask.preview.drawn;
    expect(far).toMatchObject({ name: "far", radius: SIGHT.far * 10 });
    expect(around.config).toMatchObject({ type: "sight", angle: 360, radius: SIGHT.awareness * 10 });
    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual([]);
    expect(group.surfaceExposure.visible).toBe(false);
  });

  test("the rim of a raised surface is shown as far as far sight and the surroundings reach", () => {
    const group = visibility();
    const seeing = source({ farRim: rimOf("far rim") });
    seeing._getPolygonConfiguration = () => ({ type: "sight", angle: 180, source: { aroundRim: rimOf("rim around") } });
    global.canvas = { effects: { visionSources: [seeing] } };

    draw(group);

    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual(["far rim", "rim around"]);
    expect(group.vision.light.mask.preview.drawn).toHaveLength(2);
    expect(group.surfaceExposure.visible).toBe(true);
  });

  test("who is blinded, perceives no light or has no sight on the map shows nothing, rim or not", () => {
    const group = visibility();
    const farRim = rimOf("far rim");
    global.canvas = { effects: { visionSources: [source({ isBlinded: true, farRim }), source({ lightRadius: 0, farRim }), source({ hasActiveLayer: false, farRim })] } };

    draw(group);

    expect(group.vision.light.mask.preview.drawn).toEqual([]);
    expect(group.vision.light.mask.surfaceExposure.drawn).toEqual([]);
    expect(group.surfaceExposure.visible).toBe(false);
  });

  describe("and what a sense draws a picture of", () => {
    /**
     * The token of a sight source, with the senses effects wrote on its actor.
     * @param {Object} [senses] - The senses given, by id
     * @returns {Object} The token
     */
    const sensing = senses => ({ getLightRadius: metres => metres * 10, actor: { system: { additionalSystems: { senses } } }, document: { flags: {} } });
    /**
     * The visibility group stand-in with the surface for what is seen without light.
     * @returns {Object} The group
     */
    const withSight = () => {
      const group = visibility();
      group.vision.sight = { preview: surface() };
      return group;
    };
    /**
     * The canvas stand-in: the sources looking, by day or in the dark.
     * @param {Object[]} sources - The sight sources
     * @param {Boolean} [day] - Whether the scene lies in daylight
     * @returns {void}
     */
    const look = (sources, day = false) => {
      global.canvas = { effects: { visionSources: sources }, environment: { globalLightSource: { active: day, data: { darkness: { min: 0, max: 1 } } }, darknessLevel: 0 } };
    };

    test("lidar shows its line of sight as far as it reaches, seen without light and not kept", () => {
      const group = withSight();
      look([source({ object: sensing({ lidar: true }) })]);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([{ name: "far", radius: 1000, surfaceExposure: undefined }]);
      expect(group.vision.light.mask.preview.drawn).toHaveLength(2);
    });

    test("a sense that reaches beyond the whole line of sight shows all of it", () => {
      const seeing = source({ object: sensing({ lidar: 600 }) });
      look([seeing]);

      expect(sensePictures(seeing)).toEqual([{ id: "lidar", reach: 6000, shape: seeing.los }]);
    });

    test("a sense draws its picture by day as in the dark", () => {
      const group = withSight();
      const seeing = source({ object: sensing({ lidar: true }) });
      look([seeing], true);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([{ name: "far", radius: 1000, surfaceExposure: undefined }]);
      expect(sensePictures(seeing)).toHaveLength(1);
    });

    test("without such a sense, blinded or without a token on the map, nothing is drawn", () => {
      const group = withSight();
      const sources = [source({ object: sensing() }), source({ object: sensing({ infrared: true, radar: true }) }), source({ object: sensing({ lidar: true }), isBlinded: true })];
      look(sources);

      draw(group);

      expect(group.vision.sight.preview.drawn).toEqual([]);
      expect(sources.map(sensePictures)).toEqual([[], [], []]);
      expect(sensePictures({ los: {}, object: null })).toEqual([]);
      expect(sensePictures({ object: sensing({ lidar: true }) })).toEqual([]);
    });

    test("a picture is kept until the source moves or the sense reaches differently", () => {
      const token = sensing({ lidar: true });
      const seeing = source({ object: token });
      look([seeing]);

      const first = sensePictures(seeing);
      expect(sensePictures(seeing)).toBe(first);

      seeing.updateId = 2;
      const moved = sensePictures(seeing);
      expect(moved).not.toBe(first);
      expect(moved).toEqual(first);

      token.actor.system.additionalSystems.senses.lidar = 50;
      expect(sensePictures(seeing)).toEqual([{ id: "lidar", reach: 500, shape: { name: "far", radius: 500, surfaceExposure: undefined } }]);

      token.actor.system.additionalSystems.senses.lidar = false;
      expect(sensePictures(seeing)).toEqual([]);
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

  test("a wall stops it on every side, whichever way the listener looks", () => {
    const collides = foundry.canvas.perception.DetectionMode._testCollision;
    const listener = {
      los: { config: { type: "sight", radius: 5000, angle: 180, rotation: 90, boundaryShapes: [{ cone: true }], boundingBox: { x: 0, y: 0, width: 10, height: 10 } } },
      _getPolygonConfiguration: () => ({ type: "sight", radius: 5000, angle: 180, rotation: 90 })
    };
    const test = { point: { x: 10, y: 20 } };

    collides.mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect([mode._testLOS(listener, {}, null, test), mode._testLOS(listener, {}, null, test)]).toEqual([false, true]);

    const [source, tested, config] = collides.mock.calls[0];
    expect([source, tested]).toEqual([listener, test]);
    expect(config).toEqual({ type: "sight", radius: 5000, angle: 360, rotation: 90 });
  });

  test("who is heard is drawn with one filter of its own", () => {
    expect(mode.constructor.getDetectionFilter()).toBe(heardFilter());
    expect(heardFilter().padding).toBeGreaterThan(0);
  });

  test("a token is only heard where no light falls on the ground it stands on", () => {
    const asked = [];
    global.canvas = { effects: { testInsideLight: point => { asked.push(point); return point.x < 100; } } };

    expect(onlyHeard({ center: { x: 50, y: 10 }, document: { elevation: 3 } })).toBe(false);
    expect(onlyHeard({ center: { x: 150, y: 10 }, document: {} })).toBe(true);
    expect(asked).toEqual([{ x: 50, y: 10, elevation: 3 }, { x: 150, y: 10, elevation: 0 }]);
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

  test("enhanced vision brings infrared along, at the range infrared has of its own if it has one", () => {
    expect(actorSenses(actor({ enhancedVision: true }))).toEqual({ infrared: 100 });
    expect(actorSenses(actor({ enhancedVision: true, infrared: 40 }))).toEqual({ infrared: 40 });
  });

  test("t-rays and x-rays need enhanced vision to be seen with", () => {
    expect(actorSenses(actor({ tRay: true, xRay: true }))).toEqual({});
    expect(actorSenses(actor({ tRay: true, xRay: 8, enhancedVision: true }))).toEqual({ infrared: 100, tRay: 20, xRay: 8 });
  });

  test("passive senses are always in use, of the active ones only the one switched on", () => {
    const senses = { infrared: 100, lidar: 100, radar: 100, sonar: 20 };

    expect(sensesInUse(senses)).toEqual({ infrared: 100, lidar: 100 });
    expect(sensesInUse(senses, "sonar")).toEqual({ infrared: 100, lidar: 100, sonar: 20 });
    expect(sensesInUse(senses, "egoSense")).toEqual({ infrared: 100, lidar: 100 });
  });

  test("a token's range with a sense follows its actor and its own switch", () => {
    const token = active => ({ actor: actor({ infrared: true, radar: 60 }), document: { flags: { eclipsephase: { activeSense: active } } } });

    expect([senseRange(token(), "infrared"), senseRange(token(), "radar"), senseRange(token("radar"), "radar"), senseRange(token("radar"), "sonar")]).toEqual([100, 0, 60, 0]);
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
      senseFinds(id, { blind: false }, { invisible: false, hidden: false }),
      senseFinds(id, { blind: false }, { invisible: true, hidden: false }),
      senseFinds(id, { blind: false }, { invisible: false, hidden: true }),
      senseFinds(id, { blind: true }, { invisible: false, hidden: false })
    ]]));

    expect(found).toEqual(expected);
    expect(Object.keys(SENSES).sort()).toEqual(Object.keys(expected).sort());
    expect(senseFinds("tremor", { blind: false }, { invisible: false, hidden: false })).toBe(false);
  });

  test("a token lists every sense, its reach worked out only when it is used", () => {
    const modes = ruleDetection({ radar: { enabled: false, range: 7 } });

    expect(modes.infrared).toEqual({ enabled: true, range: 0 });
    expect(modes.egoSense).toEqual({ enabled: true, range: 0 });
    expect(modes.radar).toEqual({ enabled: false, range: 7 });
  });
});

describe("recognising others by a sense", () => {
  let modes;
  let outline;
  let seen;

  beforeAll(() => {
    outline = { create: jest.fn(options => ({ outline: options })) };
    foundry.canvas = {
      rendering: { filters: { OutlineOverlayFilter: outline } },
      perception: {
        VisionMode: class VisionMode {
          constructor(data) { Object.assign(this, data); }
          static LIGHTING_VISIBILITY = { DISABLED: 0, ENABLED: 1, REQUIRED: 2 };
        },
        DetectionMode: class DetectionMode {
          constructor(data) { Object.assign(this, data); }
          static DETECTION_TYPES = { SIGHT: 0, OTHER: 3 };
          static getDetectionFilter() { return undefined; }
          static _testCollision = jest.fn();
          toObject() { return { ...this }; }
          testVisibility(visionSource, mode, config) { seen.push({ mode, config }); return "tested"; }
          _canDetect(visionSource, target) { return !target?.unseen; }
          _testLOS() { return "cone"; }
        }
      }
    };
    const Core = foundry.canvas.perception.DetectionMode;
    global.CONFIG.Canvas = { visionModes: { basic: {} }, detectionModes: { basicSight: new Core({ id: "basicSight", walls: true }), lightPerception: new Core({ id: "lightPerception", walls: true }) } };
    global.CONFIG.specialStatusEffects = { INVISIBLE: "invisible", BLIND: "blind" };
    registerRuleSight();
    modes = CONFIG.Canvas.detectionModes;
  });

  beforeEach(() => { seen = []; });

  /**
   * A token stand-in.
   * @param {Object} [options] - What it has
   * @param {Object} [options.senses] - Its actor's senses
   * @param {Object} [options.hidden] - The senses its actor is hidden from
   * @param {String[]} [options.statuses] - The conditions on it
   * @param {String} [options.active] - The active sense it has switched on
   * @returns {Object} The token
   */
  const token = ({ senses, hidden, statuses = [], active } = {}) => ({
    actor: { system: { additionalSystems: { senses, hiddenFrom: hidden } } },
    document: { flags: { eclipsephase: { activeSense: active } }, hasStatusEffect: id => statuses.includes(id) }
  });
  /**
   * A vision source stand-in for a token.
   * @param {Object} [options] - What the token has
   * @returns {Object} The source
   */
  const source = options => ({ object: token(options), _getPolygonConfiguration: () => ({ type: "sight", angle: 180, rotation: 90 }) });

  test("each sense has a mode: through the eyes it follows the field of view, and only ego sense passes walls", () => {
    const shape = Object.fromEntries(Object.keys(SENSES).map(id => [id, [modes[id].angle, modes[id].walls, modes[id].tokenConfig, modes[id].type]]));

    expect(shape).toEqual({
      infrared: [true, true, false, 3], lidar: [true, true, false, 3], tRay: [true, true, false, 3], xRay: [true, true, false, 3],
      radar: [false, true, false, 3], sonar: [false, true, false, 3], electricalSense: [false, true, false, 3], egoSense: [false, false, false, 3]
    });
    expect(modes.radar).toMatchObject({ id: "radar", label: "ep2e.senses.radar" });
  });

  test("it recognises as far as the figure's own sense reaches, and not at all without the sense", () => {
    const listed = { enabled: true, range: 0 };
    const config = { tests: [] };

    expect(modes.infrared.testVisibility(source({ senses: { infrared: 40 } }), listed, config)).toBe("tested");
    expect(seen).toEqual([{ mode: { enabled: true, range: 40 }, config }]);
    expect(listed.range).toBe(0);

    expect(modes.infrared.testVisibility(source(), listed, config)).toBe(false);
    expect(modes.radar.testVisibility(source({ senses: { radar: true } }), listed, config)).toBe(false);
    expect(modes.radar.testVisibility(source({ senses: { radar: true }, active: "radar" }), listed, config)).toBe("tested");
    expect(seen).toHaveLength(2);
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

  test("who only a sense recognises is drawn as an outline, one for all senses that have no look of their own", () => {
    const filter = modes.radar.constructor.getDetectionFilter();

    expect(Object.keys(SENSES).filter(id => modes[id].constructor.getDetectionFilter() === filter)).toEqual(["lidar", "tRay", "xRay", "radar", "sonar", "electricalSense", "egoSense"]);
    expect(filter).toBe(sensedFilter());
    expect(outline.create).toHaveBeenCalledTimes(1);
    expect(outline.create.mock.calls[0][0]).toMatchObject({ knockout: true });
  });

  test("who infrared recognises is drawn as a heat picture", () => {
    global.PIXI = { ...global.PIXI, Filter: class Filter { constructor(vertex, fragment) { this.fragment = fragment; } } };

    const filter = modes.infrared.constructor.getDetectionFilter();

    expect(filter).toBe(heatFilter());
    expect(filter).not.toBe(sensedFilter());
    expect(filter.fragment).toContain("warmth");
    expect(modes.infrared).toBeInstanceOf(modes.radar.constructor);
    expect(modes.infrared).toMatchObject({ id: "infrared", angle: true, walls: true });
  });

  test("in the dark a figure recognises others as far as its night sight reaches, and nobody without it", () => {
    const listed = { enabled: true, range: 0 };
    const config = { tests: [] };

    expect(modes.basicSight.testVisibility(source(), listed, config)).toBe(false);
    expect(seen).toEqual([]);

    expect(modes.basicSight.testVisibility(source({ senses: { enhancedVision: true } }), listed, config)).toBe("tested");
    expect(modes.basicSight.testVisibility(source({ senses: { enhancedVision: 45 } }), listed, config)).toBe("tested");
    expect(seen.map(call => call.mode)).toEqual([{ enabled: true, range: SIGHT.night }, { enabled: true, range: 45 }]);
    expect(listed.range).toBe(0);
  });

  test("night sight has a vision mode that keeps its look at every level of darkness and lets light show as light", () => {
    const mode = CONFIG.Canvas.visionModes[NIGHT_MODE];

    expect(mode).toMatchObject({ id: NIGHT_MODE, label: "ep2e.senses.nightSight", tokenConfig: false });
    expect(mode.vision.darkness.adaptive).toBe(false);
    expect(mode.lighting.background.visibility).toBe(2);
    expect(mode.vision.defaults).toMatchObject({ saturation: NIGHT_LOOK.saturation, attenuation: NIGHT_LOOK.attenuation });
    expect(Object.keys(CONFIG.Canvas.visionModes)).toEqual(["basic", NIGHT_MODE]);
  });

  test("in light it recognises others as far as the token says, night sight or not", () => {
    const listed = { enabled: true, range: SIGHT.far };

    expect(modes.lightPerception.testVisibility(source({ senses: { enhancedVision: true } }), listed, {})).toBe("tested");
    expect(seen[0].mode).toBe(listed);
  });

  test("plain sight passes over who is hidden from sight, and nobody else", () => {
    const cloaked = token({ hidden: { sight: true } });
    const absorbing = token({ hidden: { radar: true } });

    for (const id of ["basicSight", "lightPerception"]) {
      expect(modes[id]).toMatchObject({ id, walls: true });
      expect([modes[id]._canDetect(source(), token()), modes[id]._canDetect(source(), cloaked), modes[id]._canDetect(source(), absorbing)]).toEqual([true, false, true]);
      expect(modes[id]._canDetect(source(), { ...token(), unseen: true })).toBe(false);
    }
    expect([modes[AWARENESS]._canDetect(source(), token()), modes[AWARENESS]._canDetect(source(), cloaked)]).toEqual([true, false]);
  });

  test("every token's sight is set up anew when a sense or a hiding comes or goes, or a token switches its active sense", () => {
    const update = jest.fn();
    const placed = [{ initializeVisionSource: jest.fn() }, { initializeVisionSource: jest.fn() }];
    global.canvas = { ready: true, perception: { update }, tokens: { placeables: placed } };
    const fire = (hook, ...args) => global.__ep.hookHandlers.get(hook).at(-1)(...args);
    const giving = { changes: [{ key: `${SENSE_KEY}radar`, value: true }] };
    const hiding = { system: { changes: [{ key: `${HIDDEN_KEY}sight`, value: true }] } };
    const other = { changes: [{ key: "system.mods.woundMod", value: 1 }] };

    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) fire(hook, giving);
    fire("createActiveEffect", hiding);
    expect(update).toHaveBeenCalledTimes(4);
    expect(update).toHaveBeenLastCalledWith({ initializeVisionModes: true, refreshVision: true, refreshLighting: true });
    expect(placed.map(token => token.initializeVisionSource.mock.calls.length)).toEqual([4, 4]);

    fire("createActiveEffect", other);
    fire("updateItem", { effects: [other] });
    fire("updateToken", {}, { x: 5 });
    fire("updateToken", {}, { flags: { eclipsephase: { showApproximation: false } } });
    expect(update).toHaveBeenCalledTimes(4);

    for (const hook of ["createItem", "updateItem", "deleteItem"]) fire(hook, { effects: [other, hiding] });
    fire("updateToken", {}, { flags: { eclipsephase: { activeSense: "radar" } } });
    fire("updateToken", {}, { flags: { eclipsephase: { activeSense: null } } });
    expect(update).toHaveBeenCalledTimes(9);

    canvas.ready = false;
    fire("createActiveEffect", giving);
    expect(update).toHaveBeenCalledTimes(9);
    expect(placed.map(token => token.initializeVisionSource.mock.calls.length)).toEqual([9, 9]);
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

  test("it is drawn again when the view, a source or a seen token changes", () => {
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
      maskStamp(screen, stage, [source()], [], 40),
      maskStamp(screen, stage, [source()], [token()], 80)
    ];

    expect(changed.filter(stamp => stamp === still)).toHaveLength(0);
    expect(new Set(changed).size).toBe(changed.length);
  });
});

describe("the mask of what the senses draw", () => {
  const screen = { width: 1200, height: 800 };
  const stage = { tx: 10, ty: 20, a: 1 };
  /**
   * A picture stand-in with its sight source.
   * @param {Object} [changes] - What differs from a lidar picture reaching 1000 pixels
   * @returns {Object} The picture
   */
  const picture = (changes = {}) => ({ source: { sourceId: "Token.a", updateId: 1 }, id: "lidar", reach: 1000, ...changes });

  test("it is the same while nothing moves", () => {
    expect(pictureStamp(screen, stage, [picture()], 40)).toBe(pictureStamp({ ...screen }, { ...stage }, [picture()], 40));
  });

  test("it is drawn again when the view or a picture changes", () => {
    const still = pictureStamp(screen, stage, [picture()], 40);
    const changed = [
      pictureStamp({ width: 1200, height: 900 }, stage, [picture()], 40),
      pictureStamp(screen, { tx: 10, ty: 21, a: 1 }, [picture()], 40),
      pictureStamp(screen, { tx: 10, ty: 20, a: 0.5 }, [picture()], 40),
      pictureStamp(screen, stage, [picture({ source: { sourceId: "Token.a", updateId: 2 } })], 40),
      pictureStamp(screen, stage, [picture({ reach: 500 })], 40),
      pictureStamp(screen, stage, [picture({ id: "sonar" })], 40),
      pictureStamp(screen, stage, [picture(), picture({ source: { sourceId: "Token.b", updateId: 1 } })], 40),
      pictureStamp(screen, stage, [], 40),
      pictureStamp(screen, stage, [picture()], 80)
    ];

    expect(changed.filter(stamp => stamp === still)).toHaveLength(0);
    expect(new Set(changed).size).toBe(changed.length);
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
