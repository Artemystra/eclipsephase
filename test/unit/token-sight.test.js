import { makeActor, setSetting } from "../setup/factories.js";
import { SIGHT, AWARENESS } from "../../module/canvas/senses.js";

// module/canvas/EPtoken.js extends Foundry's token classes at import time. These stand-ins do what
// Foundry does as far as the system's own overrides lean on it.
foundry.canvas = {
  placeables: {
    Token: class Token {
      get hasSight() { return this.document.sight.enabled; }
      get hasLimitedSourceAngle() { return false; }
      get center() { return this.at; }
      getLightRadius(metres) { return metres * 10 + 5; }
      _isVisionSource() { return this.controlled; }
      _getVisionSourceData() { return { rotation: this.document.rotation, angle: 360, radius: 605, lightRadius: Infinity, visionMode: "basic" }; }
      _refreshVisibility() { this.visible = this.inSight; }
      _refreshState() { this.nameplate.visible = this.bars.visible = true; }
    }
  }
};
foundry.documents.TokenDocument = class TokenDocument {
  _prepareDetectionModes() {
    if (this.sight.enabled) this.detectionModes = { lightPerception: { enabled: true, range: Infinity }, basicSight: { enabled: true, range: this.sight.range } };
  }
};

let EPtoken;
let EPtokenDocument;

/**
 * A token on the stand-in canvas.
 * @param {Object} [changes] - What differs from a token with sight that the user controls
 * @returns {Object} The token
 */
function place(changes = {}) {
  const token = new EPtoken();
  Object.assign(token, {
    document: { sight: { enabled: true }, hidden: false, rotation: 90 }, controlled: true, inSight: true, at: { x: 0, y: 0 },
    nameplate: { visible: false }, bars: { visible: false }, renderFlags: { set: jest.fn() }, layer: canvas.tokens, ...changes
  });
  canvas.tokens.placeables.push(token);
  return token;
}

/**
 * A character on the players' tacnet.
 * @param {String} name - Its name
 * @returns {Object} The actor
 */
const onTacnet = name => makeActor({ type: "character", name, system: { additionalSystems: { tacnet: true } } });

beforeAll(async () => {
  ({ default: EPtoken, EPtokenDocument } = await import("../../module/canvas/EPtoken.js"));
});

beforeEach(() => {
  global.canvas = { visibility: { tokenVision: true }, effects: { visionSources: [] }, tokens: { placeables: [] } };
  setSetting("eclipsephase", "visionEffects", true);
});

describe("a token's sight on the canvas", () => {
  test("it sees by the rules whatever it was configured with, and keeps where it looks", () => {
    expect(place()._getVisionSourceData()).toEqual({ rotation: 90, angle: SIGHT.angle, radius: 0, lightRadius: SIGHT.clear * 10 + 5, visionMode: "basic" });
  });

  test("turning a token with sight turns its sight", () => {
    expect(place().hasLimitedSourceAngle).toBe(true);
    expect(place({ document: { sight: { enabled: false } } }).hasLimitedSourceAngle).toBe(false);
  });

  test("sight shared through a tacnet sees by the same rules, and is marked as shared for the map", () => {
    const watcher = place({ actor: onTacnet("Watcher") });
    const sharing = place({ actor: onTacnet("Scout"), controlled: false });

    expect(sharing._isVisionSource()).toBe(true);
    expect(sharing._getVisionSourceData()).toEqual(watcher._getVisionSourceData());
    expect([watcher.sightIsShared, sharing.sightIsShared]).toEqual([false, true]);
  });

  test("a token that stops sharing its sight is no longer marked", () => {
    const watcher = place({ actor: onTacnet("Watcher") });
    const sharing = place({ actor: onTacnet("Scout"), controlled: false });
    sharing._getVisionSourceData();

    watcher.controlled = false;
    sharing.controlled = true;
    sharing._getVisionSourceData();

    expect(sharing.sightIsShared).toBe(false);
  });

  test("a token recognises others as far as the rules let it see, and one without sight nobody", () => {
    const seeing = Object.assign(new EPtokenDocument(), { sight: { enabled: true, range: 60 } });
    const blind = Object.assign(new EPtokenDocument(), { sight: { enabled: false, range: 60 }, detectionModes: {} });

    seeing._prepareDetectionModes();
    blind._prepareDetectionModes();

    expect(seeing.detectionModes).toEqual({ lightPerception: { enabled: true, range: SIGHT.far }, basicSight: { enabled: true, range: 0 }, [AWARENESS]: { enabled: true, range: SIGHT.awareness } });
    expect(blind.detectionModes).toEqual({});
  });
});

describe("the name and the bars of a token seen only from afar", () => {
  /**
   * Somebody looking, with clear sight on everything left of a line.
   * @param {Number} edge - Where clear sight ends
   * @returns {Object} The sight source
   */
  const looking = edge => {
    const source = { active: true, light: { contains: x => x < edge } };
    canvas.effects.visionSources.push(source);
    return source;
  };

  test("they are not shown, and shown again once the token is seen clearly", () => {
    const source = looking(100);
    const other = place({ controlled: false, at: { x: 400, y: 0 } });

    other._refreshVisibility();
    other._refreshState();
    expect(other.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });
    expect([other.nameplate.visible, other.bars.visible]).toEqual([false, false]);

    source.light = { contains: x => x < 500 };
    other._refreshVisibility();
    other._refreshState();
    expect(other.renderFlags.set).toHaveBeenCalledTimes(2);
    expect([other.nameplate.visible, other.bars.visible]).toEqual([true, true]);
  });

  test("nothing is redrawn while it stays as it is", () => {
    looking(100);
    const other = place({ controlled: false, at: { x: 400, y: 0 } });

    other._refreshVisibility();
    other._refreshVisibility();

    expect(other.renderFlags.set).toHaveBeenCalledTimes(1);
  });

  test("a token that lends its own sight, one inside clear sight and one nobody looks at keep theirs", () => {
    looking(100);
    const lending = place({ controlled: false, at: { x: 400, y: 0 }, vision: { active: true } });
    const near = place({ controlled: false, at: { x: 50, y: 0 } });
    const unwatched = place({ controlled: false, at: { x: 400, y: 0 } });
    const refresh = token => {
      token._refreshVisibility();
      token._refreshState();
    };

    refresh(lending);
    refresh(near);
    canvas.effects.visionSources.length = 0;
    refresh(unwatched);

    expect([lending, near, unwatched].map(token => [token.nameplate.visible, token.bars.visible])).toEqual([[true, true], [true, true], [true, true]]);
  });

  test("a token the user does not see at all is left alone", () => {
    looking(100);
    const hidden = place({ controlled: false, inSight: false, at: { x: 400, y: 0 } });

    hidden._refreshVisibility();

    expect(hidden.renderFlags.set).not.toHaveBeenCalled();
  });
});
