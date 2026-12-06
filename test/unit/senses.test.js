import { SIGHT, AWARENESS, LAMP, ruleSight, ruleDetection, seenOnlyFromAfar, sceneSightDefaults, registerRuleSight, shinesAt, carriesLamp, lampLight, heardFilter, onlyHeard } from "../../module/canvas/senses.js";
import { maskStamp } from "../../module/canvas/sight-filter.js";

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

describe("daylight in a new scene", () => {
  test("a scene made from nothing but a name gets global illumination", () => {
    expect(sceneSightDefaults({ name: "Habitat" })).toEqual({ "environment.globalLight.enabled": true });
  });

  test("a scene whose data already decides it is left alone, however the data is written", () => {
    expect(sceneSightDefaults({ environment: { globalLight: { enabled: false } } })).toBeNull();
    expect(sceneSightDefaults({ "environment.globalLight.enabled": false })).toBeNull();
    expect(sceneSightDefaults({ environment: { globalLight: { enabled: true } } })).toBeNull();
  });

  test("the scene is changed before it is created", () => {
    registerRuleSight();
    const preCreate = global.__ep.hookHandlers.get("preCreateScene").at(-1);
    const changes = [];

    preCreate({ updateSource: change => changes.push(change) }, { name: "Habitat" });
    preCreate({ updateSource: change => changes.push(change) }, { name: "Cave", environment: { globalLight: { enabled: false } } });

    expect(changes).toEqual([{ "environment.globalLight.enabled": true }]);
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
