import { SIGHT, AWARENESS, LAMP, SENSES, SENSE_KEY, HIDDEN_KEY, ruleSight, ruleDetection, seenOnlyFromAfar, sceneSightDefaults, registerRuleSight, shinesAt, carriesLamp, lampLight, heardFilter, onlyHeard, actorSenses, actorSights, tokenSight, seesPlainly, seesAllRound, sightChoices, sensesInUse, senseRange, hiddenFrom, senseFinds, sensedFilter, sightPictures, lampOff, NORMAL, DUSK } from "../../module/canvas/senses.js";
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
    expect([seesAllRound(actor({ vision360: true })), seesAllRound(actor({ vision360: false, enhancedVision: true })), seesAllRound(actor()), seesAllRound(undefined)]).toEqual([true, false, false, false]);
  });

  test("an actor can look with plain sight, and with every sight it has; senses that only recognise others are no sight", () => {
    expect(actorSights(actor())).toEqual([NORMAL]);
    expect(actorSights(undefined)).toEqual([NORMAL]);
    expect(actorSights(actor({ enhancedVision: true }))).toEqual([NORMAL, "lowLight", "infrared"]);
    expect(actorSights(actor({ radar: true, lidar: true, electricalSense: true, egoSense: true }))).toEqual([NORMAL, "lidar", "radar"]);
  });

  test("a token looks with the sight chosen on it, and with plain sight while nothing is chosen", () => {
    const gifted = { enhancedVision: true, radar: true };

    expect([tokenSight(token(gifted)), tokenSight(token(gifted, NORMAL)), tokenSight(token(gifted, "infrared")), tokenSight(token(gifted, "radar"))]).toEqual([NORMAL, NORMAL, "infrared", "radar"]);
    expect(tokenSight({ actor: actor(gifted), document: {} })).toBe(NORMAL);
    expect(tokenSight(undefined)).toBe(NORMAL);
  });

  test("a sight its actor does not have, or has lost, gives way to plain sight", () => {
    expect([tokenSight(token({}, "radar")), tokenSight(token({ radar: false }, "radar")), tokenSight(token({ electricalSense: true }, "electricalSense")), tokenSight(token({ radar: true }, "tremor"))]).toEqual([NORMAL, NORMAL, NORMAL, NORMAL]);
  });

  test("plain sight is on with plain sight and with sight that needs no light, and off with every other sight", () => {
    const all = { enhancedVision: true, lidar: true, tRay: true, xRay: true, radar: true, sonar: true };
    const plainly = Object.fromEntries(actorSights(actor(all)).map(id => [id, seesPlainly(token(all, id))]));

    expect(plainly).toEqual({ [NORMAL]: true, lowLight: true, infrared: false, lidar: false, tRay: false, xRay: false, radar: false, sonar: false });
  });

  test("its controls offer the sights its actor has, the one it looks with marked", () => {
    expect(sightChoices(token({ enhancedVision: true }, "lowLight"))).toEqual([
      { id: NORMAL, label: "ep2e.senses.normal", active: false },
      { id: "lowLight", label: "ep2e.senses.lowLight", active: true },
      { id: "infrared", label: "ep2e.senses.infrared", active: false }
    ]);
    expect(sightChoices(token())).toEqual([{ id: NORMAL, label: "ep2e.senses.normal", active: true }]);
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
  const source = (changes = {}) => ({
    hasActiveLayer: true, isBlinded: false, lightRadius: 300, updateId: 1, x: 0, y: 0, origin: { x: 0, y: 0 },
    object: { getLightRadius: metres => metres * 10 },
    los: { config: { radius: 5000 }, applyConstraint: circle => ({ name: "far", radius: circle.radius, surfaceExposure: changes.farRim }) },
    _getPolygonConfiguration: () => ({ type: "sight", angle: 180 }),
    ...changes
  });
  let draw;

  beforeAll(() => {
    global.PIXI = { ...global.PIXI, Circle: class Circle { constructor(x, y, radius) { Object.assign(this, { x, y, radius }); } toPolygon() { return { name: "own", radius: this.radius }; } } };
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
    expect([group.vision.sight.drawn, group.vision.sight.preview.drawn]).toEqual([[], []]);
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

  describe("and what another sight shows of it", () => {
    /**
     * The token of a sight source, with the senses effects wrote on its actor and the sight chosen on it.
     * @param {Object} [senses] - The senses given, by id
     * @param {String} [chosen] - The sight chosen on the token
     * @returns {Object} The token
     */
    const looking = (senses, chosen) => ({ getLightRadius: metres => metres * 10, externalRadius: 10, actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } });
    /**
     * The canvas stand-in with the sources looking.
     * @param {Object[]} sources - The sight sources
     * @returns {void}
     */
    const look = sources => { global.canvas = { effects: { visionSources: sources } }; };
    const farOf = radius => ({ name: "far", radius, surfaceExposure: undefined });
    const own = { name: "own", radius: 10 };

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
      const seeing = source({ object: looking({ lidar: true, enhancedVision: true }) });
      look([seeing]);

      draw(group);

      expect(sightPictures(seeing)).toEqual([]);
      expect(group.vision.sight.preview.drawn).toEqual([]);
      expect(group.vision.light.mask.preview.drawn).toHaveLength(2);
    });

    test("each sight has its look, and only sight without light leaves plain sight on", () => {
      const all = { enhancedVision: true, lidar: true, tRay: true, xRay: true, radar: true, sonar: true };
      const looks = Object.fromEntries(["lowLight", "infrared", "lidar", "tRay", "xRay", "radar", "sonar"].map(id => {
        const [picture] = sightPictures(source({ object: looking(all, id) }));
        return [id, [picture.id, picture.look, picture.plain, picture.reach]];
      }));

      expect(looks).toEqual({
        lowLight: ["lowLight", "lowLight", true, 1000], infrared: ["infrared", "infrared", false, 1000], lidar: ["lidar", "sketch", false, 1000],
        tRay: ["tRay", "sketch", false, 200], xRay: ["xRay", "sketch", false, 200], radar: ["radar", "sketch", false, 1000], sonar: ["sonar", "sketch", false, 200]
      });
    });

    test("radar and sonar show their picture all round, whichever way the token looks", () => {
      const radar = sightPictures(source({ object: looking({ radar: 60 }, "radar") }));
      const sonar = sightPictures(source({ object: looking({ sonar: true }, "sonar") }));

      expect([radar, sonar].map(parts => parts.length)).toEqual([1, 1]);
      expect(radar[0].shape).toMatchObject({ name: "around", config: { type: "sight", angle: 360, radius: 600 } });
      expect(sonar[0].shape.config).toMatchObject({ angle: 360, radius: 200 });
    });

    test("a sight that looks forward in place of plain sight shows the token's own space whole, without fading out", () => {
      const parts = sightPictures(source({ object: looking({ enhancedVision: true }, "infrared"), x: 30, y: 40 }));

      expect(parts.map(part => [part.look, part.plain, part.reach, part.hard])).toEqual([["infrared", false, 1000, false], ["infrared", false, 10, true]]);
      expect(parts[1].shape).toEqual(own);
    });

    test("a sight that reaches beyond the whole line of sight shows all of it", () => {
      const seeing = source({ object: looking({ lidar: 600 }, "lidar") });

      expect(sightPictures(seeing)[0]).toEqual({ id: "lidar", look: "sketch", plain: false, reach: 6000, shape: seeing.los, hard: false });
    });

    test("sight without light shows far sight and the surroundings without light, and keeps its clear sight known", () => {
      const group = visibility();
      const seeing = source({ object: looking({ enhancedVision: true }, "lowLight"), light: { name: "clear" } });
      look([seeing]);

      draw(group);

      const [far, around] = group.vision.sight.preview.drawn;
      expect(far).toEqual(farOf(SIGHT.far * 10));
      expect(around.config).toMatchObject({ angle: 360, radius: SIGHT.awareness * 10 });
      expect(group.vision.sight.drawn).toEqual([{ name: "clear" }]);
      expect(group.vision.light.mask.preview.drawn).toEqual([]);
      expect(sightPictures(seeing).map(part => [part.look, part.plain, part.reach, part.hard])).toEqual([["lowLight", true, 1000, false], ["lowLight", true, 100, false]]);
    });

    test("a token being moved keeps nothing known while it is only a preview", () => {
      const group = visibility();
      look([source({ object: looking({ enhancedVision: true }, "lowLight"), light: { name: "clear" }, isPreview: true })]);

      draw(group);

      expect(group.vision.sight.drawn).toEqual([]);
      expect(group.vision.sight.preview.drawn).toHaveLength(2);
    });

    test("the rim of a raised surface is shown as far as the sight reaches, with or without light", () => {
      const group = visibility();
      look([source({ object: looking({ enhancedVision: true }, "lowLight"), light: { name: "clear", surfaceExposure: rimOf("clear rim") }, farRim: rimOf("far rim") })]);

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
      expect(sightPictures(seeing)[0]).toEqual({ id: "lidar", look: "sketch", plain: false, reach: 500, shape: farOf(500), hard: false });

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

  describe("and whether the ground it comes from is seen", () => {
    /**
     * Somebody looking with a sight, as a sight source.
     * @param {Object} [senses] - The senses of its actor, by id
     * @param {String} [chosen] - The sight chosen on its token
     * @param {Boolean} [active] - Whether the source is in use
     * @returns {Object} The source
     */
    const viewer = (senses, chosen, active = true) => ({ active, object: { actor: { system: { additionalSystems: { senses } } }, document: { flags: { eclipsephase: { sight: chosen } } } } });
    /**
     * The canvas stand-in: light falls on everything left of a line.
     * @param {Object[]} sources - The sight sources
     * @returns {Object[]} The points asked for light
     */
    const lit = sources => {
      const asked = [];
      global.canvas = { effects: { visionSources: sources, testInsideLight: point => { asked.push(point); return point.x < 100; } } };
      return asked;
    };
    const inLight = { center: { x: 50, y: 10 }, document: { elevation: 3 } };
    const inDark = { center: { x: 150, y: 10 }, document: {} };

    test("with plain sight a token is only heard where no light falls on the ground it stands on", () => {
      const asked = lit([viewer()]);

      expect([onlyHeard(inLight), onlyHeard(inDark)]).toEqual([false, true]);
      expect(asked).toEqual([{ x: 50, y: 10, elevation: 3 }, { x: 150, y: 10, elevation: 0 }]);
    });

    test("sight without light sees the ground in the dark as well", () => {
      const asked = lit([viewer({ enhancedVision: true }, "lowLight")]);

      expect([onlyHeard(inLight), onlyHeard(inDark)]).toEqual([false, false]);
      expect(asked).toEqual([]);
    });

    test("with another sight light decides as well, and somebody who no longer looks counts for nothing", () => {
      lit([viewer({ radar: true }, "radar"), viewer({ enhancedVision: true }, "lowLight", false)]);

      expect([onlyHeard(inLight), onlyHeard(inDark)]).toEqual([false, true]);
    });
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

  test("enhanced vision brings sight without light and infrared along, each at the range it has of its own if it has one", () => {
    expect(actorSenses(actor({ enhancedVision: true }))).toEqual({ lowLight: 100, infrared: 100 });
    expect(actorSenses(actor({ enhancedVision: true, infrared: 40, lowLight: 60 }))).toEqual({ lowLight: 60, infrared: 40 });
    expect(actorSenses(actor({ lowLight: true }))).toEqual({ lowLight: 100 });
  });

  test("t-rays and x-rays need enhanced vision to be seen with", () => {
    expect(actorSenses(actor({ tRay: true, xRay: true }))).toEqual({});
    expect(actorSenses(actor({ tRay: true, xRay: 8, enhancedVision: true }))).toEqual({ lowLight: 100, infrared: 100, tRay: 20, xRay: 8 });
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
   * @param {String} [options.active] - The sight chosen on it
   * @returns {Object} The token
   */
  const token = ({ senses, hidden, statuses = [], active } = {}) => ({
    actor: { system: { additionalSystems: { senses, hiddenFrom: hidden } } },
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

  test("whom a sketching sight or a sense recognises is drawn as one outline, whom sight without light or infrared recognises as the map shows them", () => {
    const filter = modes.radar.constructor.getDetectionFilter();

    expect(Object.keys(SENSES).filter(id => modes[id].constructor.getDetectionFilter() === filter)).toEqual(["lidar", "tRay", "xRay", "radar", "sonar", "electricalSense", "egoSense"]);
    expect([modes.lowLight.constructor.getDetectionFilter(), modes.infrared.constructor.getDetectionFilter()]).toEqual([undefined, undefined]);
    expect(filter).toBe(sensedFilter());
    expect(outline.create).toHaveBeenCalledTimes(1);
    expect(outline.create.mock.calls[0][0]).toMatchObject({ knockout: true });
    expect(modes.radar).toBeInstanceOf(modes.infrared.constructor);
  });

  test("in light plain sight recognises others as far as the token says, and nobody while another sight has taken its place", () => {
    const listed = { enabled: true, range: SIGHT.far };
    const all = { enhancedVision: true, radar: true };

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
    fire("updateToken", {}, { flags: { eclipsephase: { sight: "radar" } } });
    fire("updateToken", {}, { flags: { eclipsephase: { sight: null } } });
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
