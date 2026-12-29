import { waitUntil, withTempActor } from "./helpers.js";
import { CALM, SIGHT, AWARENESS, ENHANCED_VISION, ENHANCED_RANGE, LAMP, SCAN, SENSES, PULSE, SWEEP, BLIP, FLICKER, WAVES, SENSE_KEY, HIDDEN_KEY, NORMAL, SIGHT_FLAG, LAMP_FLAG, SHIELDED_FLAG, SENSED_FLAG, DUSK, daylight, sensedFilter, blipMark, kinMark, feltMark, senseOf, sightChoices, wallLines, sightPictures, sightScan, markStrength, markLabel, tokenSight, viewedSight, yieldsToOwnSight } from "../../canvas/senses.js";
import { CYBERBRAIN_MARKER, TACNET_KEY, targetKinds } from "../../common/morp-functions.js";

// Sight by the rules on a real canvas: a scratch scene of 200 x 200 metres without walls, viewed
// while the batch runs and removed afterwards; the scene viewed before comes back.

const SCENE = { name: "Quench Sight", width: 4000, height: 4000, padding: 0, grid: { size: 20, distance: 1, units: "m" }, tokenVision: true };
const METRE = 20;
// The watcher stands near the top of the scene and looks down it.
const WATCHER = { x: 2000, y: 400 };

/**
 * The map filter of the scene in view.
 * @returns {Object|undefined} The filter
 */
function sightFilter() {
  return canvas.primary.filters?.find(filter => filter.uniforms?.uMask && filter.uniforms?.uFogRect);
}

/**
 * Waits until a new actor has its default body. The token is drawn again when the body arrives,
 * and has no nameplate or bars for a moment while it is.
 * @param {Actor} actor - The actor just created
 * @returns {Promise<void>} Resolves once the body is there
 */
const settled = actor => waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"), 5000);

/**
 * Whether the user sees a token right now.
 * @param {Object} token - The token placeable
 * @returns {Boolean} True when it is seen
 */
function seen(token) {
  return canvas.visibility.testVisibility(token.document.getVisibilityTestPoints(), { tolerance: 0, object: token });
}

/**
 * What decides whether a token just selected sees, for the message of a wait that ran out. A last
 * frame long ago means the window was not drawing, in the background for one.
 * @param {Object} eye - The token placeable
 * @returns {Object} Which token it is and whether it has sight, whether it is selected and may be, whether it sees and the map filter works, and how many milliseconds ago the last frame was drawn
 */
function looking(eye) {
  return {
    name: eye.name, sight: eye.hasSight, controlled: eye.controlled, layer: canvas.tokens.active, tool: game.activeTool, vision: !!eye.vision?.active, filter: !!sightFilter()?.enabled,
    sinceFrame: Math.round(performance.now() - canvas.app.ticker.lastTime)
  };
}

/**
 * How much a mask holds at a place on the map, in one of its colours: from nothing to all.
 * @param {Object} texture - The mask
 * @param {Number} x - The place on the map
 * @param {Number} y - The place on the map
 * @param {Number} [colour] - Which of its colours: 0 for red, the first, up to 3 for alpha
 * @returns {Number} From 0 to 1
 */
function maskAt(texture, x, y, colour = 0) {
  const place = canvas.stage.worldTransform.apply({ x, y });
  const pixels = canvas.app.renderer.extract.pixels(texture, new PIXI.Rectangle(Math.round(place.x), Math.round(place.y), 1, 1));
  return Math.round(pixels[colour] / 255 * 100) / 100;
}

/**
 * What a mask holds at a place on the map, as it was written there: maskAt reads through PIXI, which
 * divides the colours by an alpha below 1.
 * @param {Object} texture - The mask
 * @param {Number} x - The place on the map
 * @param {Number} y - The place on the map
 * @returns {Number[]} Red, green, blue and alpha, each from 0 to 1
 */
function storedAt(texture, x, y) {
  const place = canvas.stage.worldTransform.apply({ x, y });
  const { renderer } = canvas.app;
  const { resolution } = texture.baseTexture;
  const pixels = new Uint8Array(4);
  renderer.renderTexture.bind(texture);
  renderer.gl.readPixels(Math.round(Math.round(place.x) * resolution), Math.round(Math.round(place.y) * resolution), 1, 1, renderer.gl.RGBA, renderer.gl.UNSIGNED_BYTE, pixels);
  return [...pixels].map(value => Math.round(value / 255 * 100) / 100);
}

/**
 * Registers the batch for sight by the rules.
 * @param {Object} quench - The Quench API
 * @returns {void}
 */
export function registerSightBatch(quench) {
  quench.registerBatch("eclipsephase.sight", context => {
    const { describe, it, before, after, assert } = context;
    let scene;
    let previous;
    let display;

    before(async function () {
      this.timeout(30000);
      if (game.settings.get("core", "photosensitiveMode")) {
        ui.notifications.warn("The sight tests check the moving pictures: switch Foundry's Photosensitive Mode off to run them.");
        return this.skip();
      }
      display = game.settings.get("eclipsephase", "sightDisplay");
      await game.settings.set("eclipsephase", "sightDisplay", "immersive");
      previous = canvas.scene;
      scene = await Scene.create(SCENE);
      await scene.view();
      await waitUntil(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
    });

    after(async function () {
      this.timeout(30000);
      if (display) await game.settings.set("eclipsephase", "sightDisplay", display);
      if (previous) await previous.view();
      if (scene) await scene.delete();
    });

    describe("sight by the rules", function () {
      it("a new scene has daylight, and the map filter rests while nobody looks", async function () {
        assert.isTrue(scene.environment.globalLight.enabled, "global illumination");
        assert.strictEqual(scene.environment.globalLight.darkness.max, DUSK, "which goes out above dusk");
        await waitUntil(() => sightFilter(), 5000);
        assert.isFalse(sightFilter().enabled, "filter resting");
      });

      it("a scene set darker than dusk lies in the dark, and in daylight again when it is set lighter", async function () {
        this.timeout(30000);
        try {
          await waitUntil(() => canvas.ready && daylight(), 5000);
          await scene.update({ "environment.darknessLevel": DUSK + 0.1 });
          await waitUntil(() => canvas.ready && !daylight(), 5000);
          assert.isFalse(daylight(), "dark above dusk");
          await scene.update({ "environment.darknessLevel": DUSK - 0.1 });
          await waitUntil(() => canvas.ready && daylight(), 5000);
          assert.isTrue(daylight(), "daylight below dusk");
        } finally {
          await scene.update({ "environment.darknessLevel": 0 });
          await waitUntil(() => canvas.ready && daylight(), 5000);
        }
      });

      it("a character sees half a circle forward, clear to 30 m, others as far as 100 m, and close by all round", async function () {
        this.timeout(30000);
        const stand = (actor, metresAhead) => ({ actorId: actor.id, actorLink: true, name: actor.name, displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS, displayBars: CONST.TOKEN_DISPLAY_MODES.ALWAYS, x: WATCHER.x, y: WATCHER.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          assert.isTrue(watcher.prototypeToken.sight.enabled, "a character's token has sight");
          await settled(watcher);
          await settled(other);
          const created = await scene.createEmbeddedDocuments("Token", [
            { ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 },
            stand(other, 20), stand(other, 60), stand(other, 120), stand(other, -15), stand(other, -5)
          ]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === WATCHER.y + metresAhead * METRE);
            const [eye, near, far, beyond, behind, close] = [0, 20, 60, 120, -15, -5].map(standing);
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000, () => looking(eye));

            assert.strictEqual(eye.vision.data.angle, SIGHT.angle, "field of view");
            assert.strictEqual(eye.vision.data.radius, 0, "nothing in the dark");
            assert.strictEqual(eye.vision.data.lightRadius, eye.getLightRadius(SIGHT.clear), "clear sight");
            assert.strictEqual(eye.document.detectionModes.lightPerception.range, SIGHT.far, "others in light");
            assert.strictEqual(eye.document.detectionModes.basicSight.range, 0, "others in the dark");
            assert.strictEqual(eye.document.detectionModes[AWARENESS].range, SIGHT.awareness, "others close by");
            assert.deepEqual([near, far, beyond, behind, close].map(seen), [true, true, false, false, true], "20 m, 60 m, 120 m ahead, 15 m and 5 m behind");

            await waitUntil(() => [near, far, close].every(token => token.nameplate && token.bars) && near.nameplate.visible && !far.nameplate.visible && !close.nameplate.visible, 5000);
            assert.deepEqual([near, far, close].map(token => token.nameplate.visible), [true, false, false], "only who is seen clearly is named");
            assert.deepEqual([near, far, close].map(token => token.bars.visible), [true, false, false], "and shows its bars");

            const [round] = await watcher.createEmbeddedDocuments("ActiveEffect", [{ name: "360 Vision", type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}vision360`, value: true, priority: null, type: "override" }] } }], { animate: false });
            await waitUntil(() => eye.vision.data.angle === 360 && seen(behind), 5000);
            assert.deepEqual([near, far, beyond, behind].map(seen), [true, true, false, true], "plain sight all round with 360 vision, by day");
            await round.delete({ animate: false });
            await waitUntil(() => eye.vision.data.angle === SIGHT.angle && !seen(behind), 5000);

            await eye.document.update({ rotation: 180 });
            await waitUntil(() => seen(behind) && !seen(near), 5000);
            assert.deepEqual([near, behind].map(seen), [false, true], "turned round by hand");

            eye.release();
            await waitUntil(() => !sightFilter().enabled, 5000);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        }));
      });

      it("what a figure sees ends softly towards the sides of its field of view and at the rim of what it hears", async function () {
        this.timeout(30000);
        await withTempActor({ type: "character", name: "Quench Watcher" }, async watcher => {
          await settled(watcher);
          const [placed] = await scene.createEmbeddedDocuments("Token", [{ actorId: watcher.id, actorLink: true, name: watcher.name, sight: { enabled: true }, rotation: 0, x: WATCHER.x, y: WATCHER.y + 20 * METRE }]);
          try {
            await waitUntil(() => canvas.tokens.get(placed.id), 5000);
            const eye = canvas.tokens.get(placed.id);
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000, () => looking(eye));
            await canvas.pan({ x: eye.center.x, y: eye.center.y, scale: 1 });

            // How much of a place the user sees right now, by Foundry's own mask: the token looks south.
            const read = (texture, metres, degreesOffAhead) => {
              const turn = degreesOffAhead * Math.PI / 180;
              return maskAt(texture, eye.center.x + Math.sin(turn) * metres * METRE, eye.center.y + Math.cos(turn) * metres * METRE);
            };
            const shown = (metres, degreesOffAhead) => read(canvas.masks.vision.renderTexture, metres, degreesOffAhead);
            // How clearly the map filter draws a place, by its own mask of clear sight.
            const clear = (metres, degreesOffAhead) => read(sightFilter().uniforms.uMask, metres, degreesOffAhead);
            // Half way into the fading at the side: by degrees far from the token, by the band's width close to it.
            const side = 90 - SIGHT.edge / 2;
            const beside = 90 - Math.asin(SIGHT.band / 2 / 3) * 180 / Math.PI;
            const softener = () => canvas.masks.vision.children.at(-1);
            // Hearing is measured from the token's rim, so its circle ends half a token further out.
            const heard = eye.getLightRadius(SIGHT.awareness) / METRE;
            const places = () => ({ ahead: shown(12, 0), side: shown(12, side), past: shown(12, 97), close: shown(5, 180), rim: shown(heard - SIGHT.rim / 2, 180), beyond: shown(13, 180), nearAhead: clear(3, 45), nearSide: clear(3, beside), nearPast: clear(3, 97), heard, fields: sightFilter()?.uniforms?.uHasFields, on: softener()?.visible });
            const between = (value, low, high) => value >= low && value <= high;
            const soft = ({ ahead, side, past, close, rim, beyond, nearAhead, nearSide, nearPast }) => ahead > 0.9 && between(side, 0.2, 0.8) && past < 0.15 && close > 0.9 && between(rim, 0.2, 0.8) && beyond < 0.15
              && nearAhead > 0.9 && between(nearSide, 0.2, 0.8) && nearPast < 0.15;

            await waitUntil(() => soft(places()), 5000, places);
            assert.strictEqual(softener().blendMode, PIXI.BLEND_MODES.MIN_COLOR, "laid over Foundry's mask as its last part, taking from what is seen and leaving its alpha to Foundry's blur");
            assert.isTrue(soft(places()), "full ahead and close behind, half way at the side and at the rim, nothing past them; close to the token the side is a band wide");
            assert.strictEqual(sightFilter().uniforms.uHasFields, 1, "the map filter knows the fields of view, for what nobody looks at");

            // Far sight fades out over the passage before its end.
            const end = eye.getLightRadius(SIGHT.far) / METRE;
            const ends = () => ({ before: shown(end - SIGHT.passage - 2, 0), fading: shown(end - SIGHT.passage / 2, 0), after: shown(end + 2, 0), end });
            await canvas.pan({ x: eye.center.x, y: eye.center.y + end * METRE, scale: 1 });
            await waitUntil(() => ends().before > 0.9 && between(ends().fading, 0.2, 0.8) && ends().after < 0.15, 5000, ends);
            assert.isTrue(between(ends().fading, 0.2, 0.8), "half way where far sight ends");
            await canvas.pan({ x: eye.center.x, y: eye.center.y, scale: 1 });

            const [round] = await watcher.createEmbeddedDocuments("ActiveEffect", [{ name: "360 Vision", type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}vision360`, value: true, priority: null, type: "override" }] } }], { animate: false });
            await waitUntil(() => eye.vision.data.angle === 360 && shown(12, 97) > 0.9 && shown(12, side) > 0.9 && clear(3, 97) > 0.9, 5000, places);
            assert.isAbove(shown(12, 180), 0.9, "all-round sight has no sides to fade");
            await round.delete({ animate: false });
            await waitUntil(() => eye.vision.data.angle === SIGHT.angle && soft(places()), 5000, places);

            // A second figure of the user's own looks the same way from behind a wall. Its field of view counts only for
            // what it sees itself: the first one's side stays soft, and nobody looks at the ground the first one only hears.
            const looked = (metres, degreesOffAhead) => {
              const turn = degreesOffAhead * Math.PI / 180;
              return storedAt(sightFilter().uniforms.uFields, eye.center.x + Math.sin(turn) * metres * METRE, eye.center.y + Math.cos(turn) * metres * METRE)[1];
            };
            const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [eye.center.x - 40 * METRE, eye.center.y - 6 * METRE, eye.center.x + 40 * METRE, eye.center.y - 6 * METRE] }]);
            const [behind] = await scene.createEmbeddedDocuments("Token", [{ actorId: watcher.id, actorLink: true, name: watcher.name, sight: { enabled: true }, rotation: 0, x: placed.x, y: placed.y - 9 * METRE }]);
            try {
              await waitUntil(() => canvas.tokens.get(behind.id), 5000);
              const other = canvas.tokens.get(behind.id);
              other.control({ releaseOthers: false });
              const both = () => ({ ...places(), others: shown(8, 180), othersLooked: looked(8, 180), heardLooked: looked(4, 180), heardShown: shown(4, 180), aheadLooked: looked(12, 0) });
              const sides = ({ ahead, side, past, close }) => ahead > 0.9 && between(side, 0.2, 0.8) && past < 0.15 && close > 0.9;
              await waitUntil(() => other.vision?.active && eye.vision?.active && both().others > 0.9 && both().othersLooked > 0.9 && sides(places()), 5000, both);
              assert.isTrue(sides(places()), "the first figure's field of view ends as softly at its side as alone");
              assert.isAbove(both().othersLooked, 0.9, "the second figure looks at what lies before it, on its side of the wall");
              assert.isAbove(both().aheadLooked, 0.9, "the first at what lies before it");
              assert.isAbove(both().heardShown, 0.9, "the ground behind the first figure is heard");
              assert.isBelow(both().heardLooked, 0.15, "and looked at by nobody: the wall stops the second figure's sight");
            } finally {
              await scene.deleteEmbeddedDocuments("Token", [behind.id]);
              await wall.delete();
            }

            eye.control();
            eye.release();
            await waitUntil(() => !softener().visible, 5000, places);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", [placed.id]);
          }
        });
      });

      it("sight shared through a tacnet sees by the same rules, the map draws it as a camera feed, and it sends plain sight only and yields to the user's own sight", async function () {
        this.timeout(30000);
        const tacnet = { name: "TacNet", type: "base", disabled: false, system: { changes: [{ key: TACNET_KEY, value: true, priority: null, type: "override" }] } };
        const radar = { name: "Radar", type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}radar`, value: true, priority: null, type: "override" }] } };
        const stand = (actor, metresAside) => ({ actorId: actor.id, actorLink: true, name: actor.name, sight: { enabled: true }, x: WATCHER.x + metresAside * METRE, y: WATCHER.y });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "character", name: "Quench Scout" }, async scout => {
          await settled(watcher);
          await settled(scout);
          await watcher.createEmbeddedDocuments("ActiveEffect", [tacnet]);
          await scout.createEmbeddedDocuments("ActiveEffect", [tacnet]);
          const created = await scene.createEmbeddedDocuments("Token", [stand(watcher, 0), stand(scout, 60)]);
          try {
            const of = actor => canvas.tokens.placeables.find(token => token.document.actorId === actor.id);
            await waitUntil(() => of(watcher) && of(scout), 5000);
            const [eye, lens] = [of(watcher), of(scout)];
            eye.control();
            await waitUntil(() => eye.vision?.active && lens.vision?.active && sightFilter()?.enabled, 5000);

            assert.deepEqual([eye.sightIsShared, lens.sightIsShared], [false, true], "who shares");
            assert.strictEqual(lens.vision.data.radius, 0, "nothing in the dark through a tacnet either");
            assert.strictEqual(lens.vision.data.lightRadius, lens.getLightRadius(SIGHT.clear), "clear sight");
            assert.strictEqual(lens.vision.visionMode.id, "basic", "no vision mode of its own");
            await waitUntil(() => sightFilter().uniforms.uFeed === (game.settings.get("eclipsephase", "visionEffects") ? 1 : 0), 5000);
            assert.strictEqual(sightFilter().uniforms.uVision, canvas.masks.vision.renderTexture, "the look keeps to what is seen right now");

            await scout.createEmbeddedDocuments("ActiveEffect", [radar]);
            await lens.document.setFlag("eclipsephase", SIGHT_FLAG, "radar");
            await waitUntil(() => tokenSight(lens) === "radar" && lens.vision?.active, 5000);
            assert.deepEqual([viewedSight(lens), sightPictures(lens.vision), lens.vision.data.lightRadius], [NORMAL, [], lens.getLightRadius(SIGHT.clear)], "the scout looks with radar, the watcher still gets its plain sight");
            assert.isFalse(yieldsToOwnSight(lens.vision, { tests: [{ point: lens.center }] }), "the watcher's plain sight takes nothing over");

            await watcher.createEmbeddedDocuments("ActiveEffect", [radar]);
            await eye.document.setFlag("eclipsephase", SIGHT_FLAG, "radar");
            await waitUntil(() => sightPictures(eye.vision).length > 0, 5000);
            const far = { x: eye.center.x, y: eye.center.y + 150 * METRE };
            assert.deepEqual([lens.center, far].map(point => yieldsToOwnSight(lens.vision, { tests: [{ point }] })), [true, false], "the watcher's own radar decides as far as it reaches");
            assert.isFalse(yieldsToOwnSight(eye.vision, { tests: [{ point: lens.center }] }), "and only shared sight yields");
            const drawn = () => lens.isVisible && (lens.detectionFilter ?? null);
            await waitUntil(() => drawn() === blipMark(SENSES.radar.colour, false, true), 5000);
            assert.strictEqual(drawn(), blipMark(SENSES.radar.colour, false, true), "in the watcher's radar the scout is radar's blip, with the aura of one that looks with radar itself");
            await eye.document.setFlag("eclipsephase", SIGHT_FLAG, NORMAL);
            await waitUntil(() => drawn() === null, 5000);
            assert.strictEqual(drawn(), null, "and by plain sight the token as it is");

            eye.release();
            await waitUntil(() => !sightFilter().enabled, 5000);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        }));
      });

      it("a drone with Mesh Inserts sends its owner what it sees while the owner's token is selected, as a camera feed", async function () {
        this.timeout(30000);
        const stand = (actor, metresAside) => ({ actorId: actor.id, actorLink: true, name: actor.name, sight: { enabled: true }, x: WATCHER.x + metresAside * METRE, y: WATCHER.y });
        await withTempActor({ type: "character", name: "Quench Owner" }, owner => withTempActor({ type: "npc", name: "Quench Drone", flags: { eclipsephase: { drone: { owner: owner.uuid } } } }, async drone => {
          await settled(owner);
          await settled(drone);
          const created = await scene.createEmbeddedDocuments("Token", [stand(owner, 0), stand(drone, 60)]);
          try {
            const of = actor => canvas.tokens.placeables.find(token => token.document.actorId === actor.id);
            await waitUntil(() => of(owner) && of(drone), 5000);
            const [eye, lens] = [of(owner), of(drone)];
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000);

            assert.deepEqual([eye.sightIsShared, lens.sightIsShared], [false, false], "a body without Mesh Inserts sends nothing");
            const mesh = (await fromUuid("Compendium.eclipsephase.ware.Item.11zlzkSiGyd7xPXQ")).toObject();
            await drone.createEmbeddedDocuments("Item", [{ ...mesh, system: { ...mesh.system, boundTo: "activeMorph" } }]);
            eye.release();
            eye.control();
            await waitUntil(() => lens.vision?.active && lens.sightIsShared, 5000);

            assert.deepEqual([eye.sightIsShared, lens.sightIsShared], [false, true], "with Mesh Inserts the drone shares, the owner looks");
            assert.strictEqual(viewedSight(lens), NORMAL, "plain sight, as through a tacnet");
            assert.strictEqual(lens.vision.data.lightRadius, lens.getLightRadius(SIGHT.clear), "clear sight");

            lens.control({ releaseOthers: true });
            await waitUntil(() => lens.vision?.active && !lens.sightIsShared, 5000);
            assert.isFalse(lens.sightIsShared, "selected itself the drone looks as it is");

            lens.release();
            await waitUntil(() => !lens.vision?.active, 5000);
            assert.isNotOk(lens.vision?.active, "with nothing selected the GM gets no picture from it");
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        }));
      });

      it("without daylight a character lights a cone with its lamp, and hears who is close by in the dark", async function () {
        this.timeout(30000);
        const stand = (actor, metresAhead, metresAside = 0) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: WATCHER.x + metresAside * METRE, y: WATCHER.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          await scene.update({ "environment.globalLight.enabled": false });
          await waitUntil(() => canvas.ready && !canvas.environment.globalLightSource.active, 5000);
          const created = await scene.createEmbeddedDocuments("Token", [
            { ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 },
            stand(other, 20), stand(other, 0, 20), stand(other, -5)
          ]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = (metresAhead, metresAside = 0) => canvas.tokens.placeables.find(token => ids.includes(token.id)
              && token.document.x === WATCHER.x + metresAside * METRE && token.document.y === WATCHER.y + metresAhead * METRE);
            const eye = standing(0);
            eye.control();
            await waitUntil(() => eye.vision?.active && eye.light?.active, 5000);

            assert.strictEqual(eye.light.data.angle, LAMP.angle, "a cone");
            assert.strictEqual(eye.light.data.dim, eye.getLightRadius(LAMP.dim), "dim light");
            assert.strictEqual(eye.light.data.bright, eye.getLightRadius(LAMP.bright), "bright light");
            assert.deepEqual(eye.document.light.toObject().dim, 0, "nothing stored on the token");
            assert.isFalse(standing(20).emitsLight, "a token without sight carries none");

            await waitUntil(() => seen(standing(20)) && seen(standing(-5)), 5000);
            assert.deepEqual([standing(20), standing(0, 20), standing(-5)].map(seen), [true, false, true], "20 m ahead in the cone, 20 m aside in the dark, 5 m behind");
            const sound = blipMark(WAVES.colours.heard.inner, true);
            const heard = token => token.isVisible && token.detectionFilter === sound;
            assert.deepEqual([standing(20), standing(-5)].map(heard), [false, true], "who stands in the dark close by is only heard");
            await waitUntil(() => standing(-5).mesh.alpha === 0 && standing(-5).blip?.visible, 5000, () => [standing(-5).mesh.alpha, standing(-5).blip?.visible]);
            assert.deepEqual([standing(-5).blip.tint, standing(-5).border.tint], [0xffffff, sound.tint], "and shows as a blip of waves in place of the token, white");
            assert.closeTo(standing(-5).blip.width, standing(-5).externalRadius * 2 * BLIP.glow, 0.01, "a small one");
            assert.deepEqual([standing(-5).nameplate.visible, standing(-5).bars.visible], [false, false], "without name or bars");
            const wave = standing(-5).blip.texture;
            await waitUntil(() => standing(-5).blip.texture !== wave, 5000);
            assert.notStrictEqual(standing(-5).blip.texture, wave, "whose waves run");

            // A light behind the watcher shows what it looks at beside its lamp's cone, and nothing of what it only hears.
            await canvas.pan({ x: eye.center.x, y: eye.center.y, scale: 1 });
            const shown = (metresAhead, metresAside) => maskAt(canvas.masks.vision.renderTexture, eye.center.x + metresAside * METRE, eye.center.y + metresAhead * METRE);
            // The mask is drawn with the next frame: right after the view moved it still holds the frame before.
            const around = () => ({
              beside: shown(2, 3), ahead: shown(5, 0), behind: shown(-5, 0), day: daylight(), facing: eye.document.rotation,
              lights: canvas.effects.lightSources.filter(source => source.active).map(source => `${source.object?.document?.documentName}:${Math.round(source.data.dim)}/${source.data.angle}`),
              view: [canvas.stage.pivot.x, canvas.stage.pivot.y, canvas.stage.scale.x].map(Math.round)
            });
            await waitUntil(() => shown(2, 3) < 0.1 && shown(5, 0) > 0.9, 5000, around);
            assert.isBelow(shown(2, 3), 0.1, "dark beside the lamp's cone");
            const [light] = await scene.createEmbeddedDocuments("AmbientLight", [{ x: eye.center.x, y: eye.center.y - 5 * METRE, config: { dim: 10, bright: 5 } }]);
            try {
              await waitUntil(() => shown(2, 3) > 0.5, 5000, () => ({ beside: shown(2, 3), behind: shown(-5, 0) }));
              assert.isBelow(shown(-5, 0), 0.1, "the ground behind stays dark in that light");
              // Half way into the fading at the side of the field of view, 6 m from the watcher and in that light.
              const side = (90 - SIGHT.edge / 2) * Math.PI / 180;
              const fading = shown(Math.cos(side) * 6, Math.sin(side) * 6);
              assert.isTrue(fading > 0.2 && fading < 0.8, `the field of view ends softly at its side close to the watcher as well: ${fading}`);
              assert.isTrue(heard(standing(-5)), "and who stands there in it is still only heard");
            } finally {
              await light.delete();
            }

            await eye.document.setFlag("eclipsephase", LAMP_FLAG, false);
            await waitUntil(() => !eye.light?.active && !seen(standing(20)), 5000);
            assert.isFalse(eye.emitsLight, "the lamp switched off");
            assert.deepEqual([standing(20), standing(-5)].map(seen), [false, true], "nobody seen ahead without it, still heard close by");
            await eye.document.setFlag("eclipsephase", LAMP_FLAG, true);
            await waitUntil(() => eye.light?.active && seen(standing(20)), 5000);
            assert.isTrue(eye.emitsLight, "and on again");

            const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [WATCHER.x - 5 * METRE, WATCHER.y - 2.5 * METRE, WATCHER.x + 6 * METRE, WATCHER.y - 2.5 * METRE] }]);
            try {
              await waitUntil(() => !seen(standing(-5)), 5000);
              assert.isFalse(seen(standing(-5)), "a wall behind the listener stops it");
            } finally {
              await wall.delete();
            }

            await scene.update({ "environment.globalLight.enabled": true });
            await waitUntil(() => canvas.ready && canvas.tokens.get(eye.id) && !canvas.tokens.get(eye.id).emitsLight && !canvas.tokens.get(eye.id).light?.active, 5000);
            assert.isFalse(canvas.tokens.get(eye.id).emitsLight, "no lamp in daylight");
            canvas.tokens.get(eye.id).control();
            await waitUntil(() => heard(standing(-5)) && standing(-5).mesh.alpha === 0 && standing(-5).blip?.visible, 5000, () => [heard(standing(-5)), standing(-5).mesh.alpha, standing(-5).blip?.visible]);
            assert.isTrue(heard(standing(-5)), "by daylight who stands behind the listener is a blip of what it hears as well");
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });

      it("a token recognises others by the one sight it looks with and by the senses beside it, and not who is hidden from them", async function () {
        this.timeout(60000);
        const effect = (name, key, value = true) => ({ name, type: "base", disabled: false, system: { changes: [{ key, value, priority: null, type: "override" }] } });
        // Without the text that floats up from a token: it would still be moving when the scene is cleared away.
        const quiet = { animate: false };
        // Further down the scene than the other tests, so there is room behind the watcher.
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x, y: from.y + metresAhead * METRE });
        const unlit = (actor, metresAhead) => ({ ...stand(actor, metresAhead), flags: { eclipsephase: { [LAMP_FLAG]: false } } });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          await scene.update({ "environment.globalLight.enabled": false });
          await waitUntil(() => canvas.ready && !canvas.environment.globalLightSource.active, 5000);
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 }, unlit(other, 40), unlit(other, 120), unlit(other, -40)]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === from.y + metresAhead * METRE);
            const eye = standing(0);
            const all = () => [40, 120, -40].map(metres => seen(standing(metres)));
            const lookWith = sight => eye.document.setFlag("eclipsephase", SIGHT_FLAG, sight);
            const drawnAs = metres => standing(metres).isVisible && (standing(metres).detectionFilter ?? null);
            eye.control();
            await waitUntil(() => eye.vision?.active, 5000);

            assert.deepEqual(Object.keys(SENSES).filter(id => !CONFIG.Canvas.detectionModes[id]), [], "every sight and sense has a mode");
            assert.deepEqual(eye.document.detectionModes.infrared, { enabled: true, range: 0 }, "listed on the token");
            assert.isUndefined(eye.document.toObject().detectionModes?.infrared, "nothing stored on the token");
            assert.deepEqual(all(), [false, false, false], "40 m and 120 m ahead and 40 m behind, in the dark beyond the lamp");

            const [infrared] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Infrared", `${SENSE_KEY}infrared`)], quiet);
            const [radar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Radar", `${SENSE_KEY}radar`, 60)], quiet);
            await waitUntil(() => eye.vision?.active, 5000);
            assert.deepEqual(all(), [false, false, false], "a sight does nothing until the token looks with it");

            await lookWith("infrared");
            await waitUntil(() => seen(standing(40)) && eye.vision.data.lightRadius < eye.getLightRadius(SIGHT.clear), 5000);
            assert.deepEqual(all(), [true, false, false], "infrared reaches 100 m, forward only");
            assert.strictEqual(drawnAs(40), null, "drawn as the map shows it");
            assert.isBelow(eye.vision.data.lightRadius, eye.getLightRadius(SIGHT.clear), "plain sight is off");

            await lookWith("radar");
            await waitUntil(() => seen(standing(-40)), 5000);
            assert.deepEqual(all(), [true, false, true], "radar reaches all round, as far as its effect says");
            assert.deepEqual([drawnAs(40), drawnAs(-40)], [blipMark(SENSES.radar.colour), blipMark(SENSES.radar.colour)], "drawn as blips, infrared no longer looks");

            const [absorbing] = await other.createEmbeddedDocuments("ActiveEffect", [effect("Radar Absorbent", `${HIDDEN_KEY}radar`)], quiet);
            await waitUntil(() => !seen(standing(-40)), 5000);
            assert.deepEqual(all(), [false, false, false], "hidden from radar, and no other sight looks");

            // Who looks with radar itself gives itself away to radar, hidden from it as it may be.
            const [sweeping] = await other.createEmbeddedDocuments("ActiveEffect", [effect("Radar", `${SENSE_KEY}radar`)], quiet);
            await standing(-40).document.setFlag("eclipsephase", SIGHT_FLAG, "radar");
            await waitUntil(() => seen(standing(-40)), 5000);
            assert.deepEqual(all(), [false, false, true], "of those hidden from radar, only the one that looks with radar itself shows");
            assert.strictEqual(drawnAs(-40), kinMark(null, true), "as nothing but an aura of waves");
            await absorbing.delete(quiet);
            await waitUntil(() => seen(standing(40)), 5000);
            assert.deepEqual([drawnAs(40), drawnAs(-40)], [blipMark(SENSES.radar.colour), blipMark(SENSES.radar.colour, false, true)], "and no longer hidden, it shows radar's blip with the aura around it, the others the blip only");
            await standing(-40).document.unsetFlag("eclipsephase", SIGHT_FLAG);
            await waitUntil(() => drawnAs(-40) === blipMark(SENSES.radar.colour), 5000);
            await sweeping.delete(quiet);

            await lookWith(NORMAL);
            await waitUntil(() => !seen(standing(-40)) && eye.vision.data.lightRadius === eye.getLightRadius(SIGHT.clear), 5000);
            assert.deepEqual(all(), [false, false, false], "plain sight again, and nobody in the dark");

            const [ego] = await watcher.createEmbeddedDocuments("ActiveEffect", [{ ...effect("Ego Sense", `${SENSE_KEY}egoSense`, 45), flags: { eclipsephase: { [SENSED_FLAG]: [{ uuid: other.uuid, superior: 0 }] } } }], quiet);
            await waitUntil(() => seen(standing(-40)), 5000);
            assert.deepEqual(all(), [true, false, true], "a sense works beside plain sight, all round");
            await lookWith("infrared");
            await waitUntil(() => drawnAs(40) === feltMark(SENSES.egoSense.colour), 5000, () => drawnAs(40));
            assert.deepEqual([drawnAs(40), drawnAs(-40)], [feltMark(SENSES.egoSense.colour), blipMark(SENSES.egoSense.colour)], "and beside another sight: ahead infrared shows the token with the sense's aura, behind only the sense");

            await lookWith(NORMAL);
            for (const given of [infrared, radar, ego]) await given.delete(quiet);
            await waitUntil(() => !seen(standing(40)) && !seen(standing(-40)), 5000);
            assert.deepEqual(all(), [false, false, false], "without the senses nobody again");

            // A sight an effect configures: under a name of its own, with radar's effect, looking forward only.
            const [pinger] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Pinger", `${SENSE_KEY}pinger`, { effect: "radar", label: "Pinger", range: 60, forward: true })], quiet);
            await waitUntil(() => sightChoices(eye).length === 2, 5000);
            assert.deepEqual(sightChoices(eye)[1], { id: "pinger", label: "Pinger", active: false, effect: "radar" }, "the token offers it by its own name");
            assert.deepEqual([senseOf(watcher, "pinger").look, senseOf(watcher, "pinger").range], ["sweep", 60], "it draws as radar does and reaches as far as it says");
            await lookWith("pinger");
            await waitUntil(() => seen(standing(40)), 5000);
            assert.deepEqual(all(), [true, false, false], "it recognises ahead as far as it reaches, and nobody behind");
            assert.strictEqual(drawnAs(40), blipMark(SENSES.radar.colour), "drawn as radar's blips");
            assert.strictEqual(sightPictures(eye.vision)[0]?.look, "sweep", "and the map as radar's sweep");
            const [hidden] = await other.createEmbeddedDocuments("ActiveEffect", [effect("Radar Absorbent", `${HIDDEN_KEY}radar`)], quiet);
            await waitUntil(() => !seen(standing(40)), 5000);
            assert.deepEqual(all(), [false, false, false], "who is hidden from radar escapes it");
            await hidden.delete(quiet);
            await pinger.delete(quiet);

            // The system's radar, configured differently by an effect.
            const [weak] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Weak Radar", `${SENSE_KEY}radar`, { effect: "radar", range: 30 })], quiet);
            await lookWith("radar");
            await waitUntil(() => sightPictures(eye.vision)[0]?.look === "sweep", 5000);
            assert.deepEqual([all(), sightPictures(eye.vision)[0].reach], [[false, false, false], eye.getLightRadius(30)], "radar that reaches 30 m finds nobody 40 m away");
            await lookWith(NORMAL);
            await weak.delete(quiet);
            await waitUntil(() => sightChoices(eye).length === 1, 5000);

            // Enhanced vision notices who looks with lidar, as far as the eyes see.
            const [enhanced] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Enhanced Vision", `${SENSE_KEY}enhancedVision`)], quiet);
            const [scanning] = await other.createEmbeddedDocuments("ActiveEffect", [effect("Lidar", `${SENSE_KEY}lidar`)], quiet);
            for (const metres of [40, 120, -40]) await standing(metres).document.setFlag("eclipsephase", SIGHT_FLAG, "lidar");
            await waitUntil(() => seen(standing(40)), 5000, all);
            assert.deepEqual(all(), [true, false, false], "in the dark, of three that look with lidar: the one ahead, not the one past 100 m and not the one behind");
            assert.strictEqual(drawnAs(40), kinMark(null, true), "as nothing but an aura of waves");
            const [warm] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Infrared", `${SENSE_KEY}infrared`)], quiet);
            await lookWith("infrared");
            await waitUntil(() => drawnAs(40) === kinMark(), 5000, () => drawnAs(40));
            assert.deepEqual([all(), drawnAs(40)], [[true, false, false], kinMark()], "found by another sight, it is drawn as that sight shows it with the aura around it");
            await lookWith(NORMAL);
            await scene.update({ "environment.globalLight.enabled": true });
            await waitUntil(() => canvas.environment.globalLightSource.active && drawnAs(40) === kinMark(), 5000, () => drawnAs(40));
            assert.deepEqual([all(), drawnAs(40)], [[true, false, false], kinMark()], "and seen by plain sight in daylight the same");
            await enhanced.delete(quiet);
            await waitUntil(() => drawnAs(40) === null, 5000, () => drawnAs(40));
            assert.strictEqual(drawnAs(40), null, "without enhanced vision it is a token like any other");
            for (const metres of [40, 120, -40]) await standing(metres).document.unsetFlag("eclipsephase", SIGHT_FLAG);
            for (const given of [scanning, warm]) await given.delete(quiet);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });

      it("a sight that passes walls loses half its reach at each and stops at a shielded one, and ego sense and electrical sense find only their kind of body", async function () {
        this.timeout(60000);
        const effect = (name, id, value = true) => ({ name, type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}${id}`, value, priority: null, type: "override" }] } });
        const quiet = { animate: false };
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x, y: from.y + metresAhead * METRE });
        // Across the way ahead, 20 m from the middle of the watcher's token.
        const across = from.y + METRE / 2 + 20 * METRE;
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Living" }, living => withTempActor({ type: "npc", name: "Quench Machine" }, async machine => {
          await settled(watcher);
          await settled(living);
          await settled(machine);
          await machine.items.get(machine.system.activeMorph).update({ "system.type": "synth" });
          await waitUntil(() => targetKinds(machine)[0] === "synthmorph", 5000);
          assert.deepEqual([targetKinds(living), targetKinds(machine)], [["biomorph"], ["synthmorph"]], "a living body and a machine");
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 }, stand(living, 40), stand(living, 70), stand(living, -20), stand(machine, -30)]);
          let wall;
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === from.y + metresAhead * METRE);
            const eye = standing(0);
            const ahead = () => [40, 70].map(metres => seen(standing(metres)));
            const behind = () => [-20, -30].map(metres => seen(standing(metres)));
            const lookWith = sight => eye.document.setFlag("eclipsephase", SIGHT_FLAG, sight);
            const drawnAs = metres => standing(metres).isVisible && (standing(metres).detectionFilter ?? null);
            eye.control();
            await waitUntil(() => eye.vision?.active, 5000);

            const [radar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Radar", "radar")], quiet);
            await lookWith("radar");
            // The map, the sight and the tokens change in one frame: the first frame after the choice shows nobody as the sight before saw them.
            await new Promise(resolve => canvas.app.ticker.addOnce(resolve, null, PIXI.UPDATE_PRIORITY.LOW));
            const atOnce = () => ({ sweep: sightFilter().uniforms.uSweeps, blip: !!standing(40).detectionFilter?.alone, picture: standing(40).mesh.alpha });
            assert.deepEqual(atOnce(), { sweep: 1, blip: true, picture: 0 }, "in the first frame after radar is chosen the map is a sweep and the token ahead a blip without its picture");
            await waitUntil(() => seen(standing(70)), 5000);
            assert.deepEqual(ahead(), [true, true], "radar reaches 40 m and 70 m over open ground");

            [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [from.x - 20 * METRE, across, from.x + 21 * METRE, across] }]);
            await waitUntil(() => canvas.walls.get(wall.id) && !seen(standing(70)), 5000);
            assert.deepEqual(ahead(), [true, false], "behind a wall 20 m off radar reaches 60 m");
            // Its picture is a sweep, darker behind the wall: red, green, blue and alpha of the mask of such pictures.
            await canvas.pan({ x: eye.center.x, y: eye.center.y + 20 * METRE, scale: 1 });
            const sweptAt = metresAhead => storedAt(sightFilter().uniforms.uDepth, eye.center.x, eye.center.y + metresAhead * METRE);
            const swept = () => ({ before: sweptAt(10), behind: sweptAt(30) });
            await waitUntil(() => sightFilter().uniforms.uSweeps === 1 && swept().behind.join() === "0,0,1,0.62", 5000, swept);
            assert.deepEqual(swept(), { before: [0, 0, 1, 1], behind: [0, 0, 1, 0.62] }, "the sweep shows the ground whole before the wall and darker behind it");
            assert.deepEqual(["uHasDepth", "uSweepOnly", "uMatterOnly", "uFilmOnly"].map(name => sightFilter().uniforms[name]), [1, 1, 0, 0], "and nothing is drawn as a sketch, a scan or a radiograph beside it");
            assert.deepEqual(Array.from(sightFilter().uniforms.uSweepAt.slice(0, 3)), [eye.vision.x, eye.vision.y, eye.getLightRadius(100)], "it turns where the watcher stands and reaches as far as radar does");
            // Whom it recognises is a blip in place of the token: a machine's as strong as the wiper leaves it, a living body's weaker.
            const blip = blipMark(SENSES.radar.colour);
            await waitUntil(() => drawnAs(40) === blip && standing(40).mesh.alpha === 0 && standing(-30).mesh.alpha === 0, 5000);
            assert.deepEqual([drawnAs(40), drawnAs(-20), drawnAs(-30)], [blip, blip, blip], "whom radar recognises is drawn as a blip");
            assert.deepEqual([standing(40), standing(-30)].map(token => token.mesh.alpha), [0, 0], "and not as the token's own picture");
            assert.isAtLeast(markStrength(standing(-30)), SWEEP.blips.least, "a machine's blip never fades below the least a sweep leaves");
            assert.isAtMost(markStrength(standing(-20)), SWEEP.faint.most, "a living body's blip is weaker");
            // The frame shown on hovering has the blip's colour of the moment and its strength, whoever the token belongs to.
            standing(-30).renderFlags.set({ refreshState: true });
            await waitUntil(() => standing(-30).blip && standing(-30).border.tint === standing(-30).blip.tint, 5000, () => standing(-30).border.tint);
            await waitUntil(() => standing(-30).border.alpha < 1, 5000, () => standing(-30).border.alpha);
            assert.isAtLeast(standing(-30).border.alpha, SWEEP.blips.least, "and fades with the blip, never below the least a sweep leaves");
            const wiper = sightFilter().uniforms.uSweep;
            const strong = markStrength(standing(-30));
            await new Promise(resolve => setTimeout(resolve, SWEEP.turn * 250));
            assert.notStrictEqual(sightFilter().uniforms.uSweep, wiper, "the wiper turns");
            assert.notStrictEqual(markStrength(standing(-30)), strong, "and the blips brighten and fade with it");
            assert.deepEqual([standing(-30).blip.visible, standing(-30).blip.alpha], [true, standing(-30).border.alpha], "the blip is a picture on the token, as strong as its frame");
            // Red tells how far the flash has settled into the blip's usual colour.
            const red = standing(-30).blip.tint >> 16;
            assert.isAtMost(red, Math.round(SWEEP.flash.colour[0] * 255), "in a red between the bright red of its flash right behind the wiper");
            assert.isAtLeast(red, Math.round(SENSES.radar.colour[0] * 255), "and its usual colour");
            assert.closeTo(standing(-30).blip.width / standing(-20).blip.width, BLIP.full, 0.01, "and a machine's blip is larger than a living body's");

            await wall.update({ flags: { eclipsephase: { [SHIELDED_FLAG]: true } } });
            await waitUntil(() => !seen(standing(40)), 5000);
            assert.deepEqual(ahead(), [false, false], "a shielded wall stops radar");

            const sheet = await canvas.walls.get(wall.id).sheet.render({ force: true });
            const box = sheet.element.querySelector(`input[name="flags.eclipsephase.${SHIELDED_FLAG}"]`);
            assert.isTrue(box?.checked, "the wall's configuration shows it as shielded");
            assert.strictEqual(box.closest("fieldset"), sheet.element.querySelector("fieldset"), "among the wall's restrictions");
            await sheet.close();

            await wall.update({ flags: { eclipsephase: { [SHIELDED_FLAG]: false } } });
            await waitUntil(() => seen(standing(40)), 5000);
            assert.deepEqual(ahead(), [true, false], "no longer shielded, the wall takes half again");

            const [enhanced] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Enhanced Vision", "enhancedVision")], quiet);
            const [xRay] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("X-Ray", "xRay", 100)], quiet);
            await lookWith("xRay");
            await waitUntil(() => seen(standing(70)), 5000);
            assert.deepEqual(ahead(), [true, true], "x-rays pass their first wall untouched");
            // Their picture is a radiograph, and darker behind the wall they pass untouched: red, green, blue and alpha of the mask of such pictures.
            await canvas.pan({ x: eye.center.x, y: eye.center.y + 20 * METRE, scale: 1 });
            const filmed = metresAhead => storedAt(sightFilter().uniforms.uDepth, eye.center.x, eye.center.y + metresAhead * METRE);
            const film = () => ({ before: filmed(10), behind: filmed(30) });
            await waitUntil(() => sightPictures(eye.vision)[0]?.look === "radiograph" && film().behind[1] === 1 && film().behind[3] === 0.62, 5000, film);
            assert.deepEqual(film(), { before: [0, 1, 1, 1], behind: [0, 1, 1, 0.62] }, "the radiograph shows the ground whole before the wall and darker behind it");
            assert.deepEqual([sightFilter().uniforms.uHasDepth, sightFilter().uniforms.uFilmOnly, sightFilter().uniforms.uMatterOnly], [1, 1, 0], "and nothing is drawn as a sketch or a scan beside it");
            assert.isAbove(wallLines(eye.vision).length, 0, "it knows the wall it shows as a line");
            assert.strictEqual(drawnAs(40), sensedFilter(), "whom it recognises is outlined in white");

            const [tRay] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("T-Ray", "tRay", 100)], quiet);
            await lookWith("tRay");
            await waitUntil(() => sightPictures(eye.vision)[0]?.id === "tRay" && seen(standing(40)) && !seen(standing(70)) && sightFilter().uniforms.uHasDepth === 1, 5000);
            assert.deepEqual(ahead(), [true, false], "t-rays lose half their reach at the wall");
            assert.strictEqual(drawnAs(40), sensedFilter(SENSES.tRay.colour), "and outline whom they recognise in the colour of their picture");
            // The scan of what things are made of, straight ahead: how much it shows of a place, and how bright.
            await canvas.pan({ x: eye.center.x, y: eye.center.y + 20 * METRE, scale: 1 });
            const scanned = metresAhead => [0, 3].map(colour => storedAt(sightFilter().uniforms.uDepth, eye.center.x, eye.center.y + metresAhead * METRE)[colour]);
            const layers = () => ({ before: scanned(10), behind: scanned(30) });
            await waitUntil(() => layers().behind[0] === 1 && layers().behind[1] === 0.62, 5000, layers);
            assert.deepEqual(layers(), { before: [1, 1], behind: [1, 0.62] }, "the scan shows the ground whole before the wall and darker behind it");
            assert.deepEqual([sightFilter().uniforms.uMatterOnly, sightFilter().uniforms.uFilmOnly], [1, 0], "and nothing is drawn as a sketch or a radiograph beside it");
            assert.isAbove(wallLines(eye.vision).length, 0, "it knows the wall it shows as a line");

            await lookWith(NORMAL);
            for (const given of [radar, enhanced, xRay, tRay]) await given.delete(quiet);
            await waitUntil(() => eye.vision.data.lightRadius === eye.getLightRadius(SIGHT.clear), 5000);
            assert.deepEqual(behind(), [false, false], "nobody behind the watcher's back by plain sight");

            const [ego] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Ego Sense", "egoSense", 45)], quiet);
            await new Promise(resolve => setTimeout(resolve, 500));
            assert.deepEqual(behind(), [false, false], "ego sense finds nobody its opposed tests have not found");
            const sense = superior => ego.setFlag("eclipsephase", SENSED_FLAG, [{ uuid: living.uuid, superior }, { uuid: machine.uuid, superior }]);
            await sense(0);
            await waitUntil(() => seen(standing(-20)), 5000);
            assert.deepEqual(behind(), [true, false], "ego sense finds the living body it found, not the machine");
            const mist = blipMark(SENSES.egoSense.colour);
            await waitUntil(() => drawnAs(-20) === mist && standing(-20).mesh.alpha === 0 && standing(-20).blip?.visible, 5000, () => [drawnAs(-20) === mist, standing(-20).mesh.alpha, standing(-20).blip?.visible]);
            // On hover the blip shows what the sense knows of the body: nothing, its kind with a superior success, its morph's name with two; never its bars.
            const hovered = async () => {
              const token = standing(-20);
              token._onHoverIn({ buttons: 0 });
              await new Promise(resolve => canvas.app.ticker.addOnce(resolve, null, PIXI.UPDATE_PRIORITY.LOW));
              const shown = [token.nameplate.visible && token.nameplate.text, token.bars.visible];
              token._onHoverOut({});
              await new Promise(resolve => canvas.app.ticker.addOnce(resolve, null, PIXI.UPDATE_PRIORITY.LOW));
              return shown.concat(token.nameplate.visible);
            };
            assert.deepEqual(await hovered(), [false, false, false], "without a superior success nothing shows on hover");
            await sense(1);
            await waitUntil(() => markLabel(standing(-20)) === game.i18n.localize("ep2e.senses.sensedKind.biomorph"), 5000);
            assert.deepEqual(await hovered(), [game.i18n.localize("ep2e.senses.sensedKind.biomorph"), false, false], "with one the kind of body, on hover only");
            await sense(2);
            const morph = living.items.get(living.system.activeMorph).name;
            await waitUntil(() => markLabel(standing(-20)) === morph, 5000);
            assert.deepEqual(await hovered(), [morph, false, false], "with two the morph's name");
            // The blip is mist in its own colours, and the frame around it has the mist's pink.
            assert.deepEqual([standing(-20).blip.tint, standing(-20).border.tint], [0xffffff, mist.tint], "as a blip of mist in place of the token");
            const drift = standing(-20).blip.texture;
            await waitUntil(() => standing(-20).blip.texture !== drift, 5000);
            assert.strictEqual(markStrength(standing(-20)), 1, "the mist drifts, and the blip does not flicker");
            assert.isTrue(seen(standing(40)), "and passes the wall");
            await ego.delete(quiet);

            const [electrical] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Electrical Sense", "electricalSense", 45)], quiet);
            await waitUntil(() => seen(standing(-30)) && !seen(standing(-20)), 5000);
            assert.deepEqual(behind(), [false, true], "electrical sense finds the machine, not the living body");
            const spark = blipMark(SENSES.electricalSense.colour);
            await waitUntil(() => drawnAs(-30) === spark && standing(-30).mesh.alpha === 0 && standing(-30).blip?.visible, 5000, () => [drawnAs(-30) === spark, standing(-30).mesh.alpha, standing(-30).blip?.visible]);
            assert.strictEqual(standing(-30).blip.tint, spark.tint, "as a blip in the sense's colour, in place of the token");
            // The blip flickers like static: its strength jumps from moment to moment, never below the least left of it.
            const strengths = new Set();
            for (let index = 0; index < 12; index++) {
              strengths.add(markStrength(standing(-30)).toFixed(3));
              await new Promise(resolve => setTimeout(resolve, FLICKER.every * 1000));
            }
            assert.isAbove(strengths.size, 3, "the blip flickers");
            assert.isAtLeast(Math.min(...strengths), FLICKER.least - 0.001, "never below the least a moment leaves");

            const brain = { name: "Cyberbrain", type: "base", disabled: false, system: { changes: [{ key: CYBERBRAIN_MARKER, value: true, priority: null, type: "override" }] } };
            await living.createEmbeddedDocuments("Item", [{ name: "Quench Cyberbrain", type: "ware", system: { boundTo: "activeMorph" }, effects: [brain] }]);
            await waitUntil(() => targetKinds(living).includes("cyberbrain") && seen(standing(-20)), 5000);
            assert.deepEqual(behind(), [true, true], "a living body that runs a cyberbrain is found as well");
            assert.deepEqual([drawnAs(-20), drawnAs(-30)], [spark, spark], "as a blip like the machine's");
            await waitUntil(() => standing(-20).blip?.visible && standing(-20).blip.width > 0, 5000);
            assert.isAtMost(markStrength(standing(-20)), BLIP.faint, "a weaker one");
            assert.closeTo(standing(-30).blip.width / standing(-20).blip.width, BLIP.full, 0.01, "and a smaller one than the machine's");

            await electrical.delete(quiet);
            await waitUntil(() => !seen(standing(-30)), 5000);
          } finally {
            if (wall) await wall.delete();
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        })));
      });

      it("sonar follows the ground round a corner unless the corner's wall is shielded, a sketching sight knows the walls it shows, and a door's control shows under every sight", async function () {
        this.timeout(60000);
        const effect = (name, id, value = true) => ({ name, type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}${id}`, value, priority: null, type: "override" }] } });
        const quiet = { animate: false };
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresEast, metresSouth) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x + metresEast * METRE, y: from.y + metresSouth * METRE });
        // Measured from the middle of the watcher's token.
        const middle = { x: from.x + METRE / 2, y: from.y + METRE / 2 };
        const wallAt = (metresEast, fromSouth, toSouth) => ({ c: [middle.x + metresEast * METRE, middle.y + fromSouth * METRE, middle.x + metresEast * METRE, middle.y + toSouth * METRE] });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          // East of the watcher a wall ends 5 m to the south, far enough to hide who stands behind it from the door's ends as well; west of it glass runs on beyond sonar's reach, which lets sight pass and stops sound; 8 m ahead stands a closed door.
          const door = { c: [middle.x - 2 * METRE, middle.y + 8 * METRE, middle.x + 2 * METRE, middle.y + 8 * METRE], door: CONST.WALL_DOOR_TYPES.DOOR };
          const glass = { ...wallAt(-5, -25, 25), sight: CONST.WALL_SENSE_TYPES.NONE, light: CONST.WALL_SENSE_TYPES.NONE };
          const walls = await scene.createEmbeddedDocuments("Wall", [wallAt(5, -10, 5), glass, door]);
          // One stands round the corner of the wall, one behind the glass: a little ahead of the watcher, and too far off to be heard. A third stands behind the glass close by, at the watcher's back.
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0, 0), sight: { enabled: true }, rotation: 0 }, stand(other, 10, -5), stand(other, -12, 2), stand(other, -8, -2)]);
          try {
            const ids = created.map(token => token.id);
            // A door's control is there only once its wall is drawn.
            const doorId = walls.find(wall => wall.door).id;
            const east = walls.find(wall => wall.c[0] === middle.x + 5 * METRE);
            const drawn = () => ({
              tokens: ids.map(id => !!canvas.tokens.get(id)),
              walls: walls.map(wall => ({ door: wall.door, drawn: !!canvas.walls.get(wall.id), control: !!canvas.walls.get(wall.id)?.doorControl })),
              controls: canvas.controls.doors.children.length
            });
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)) && walls.every(wall => canvas.walls.get(wall.id)) && canvas.walls.get(doorId).doorControl, 5000, drawn);
            const standing = metresEast => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.x === from.x + metresEast * METRE);
            const eye = standing(0);
            const both = () => [10, -12].map(metres => seen(standing(metres)));
            const lookWith = sight => eye.document.setFlag("eclipsephase", SIGHT_FLAG, sight);
            const doorShows = () => canvas.walls.get(doorId).doorControl.isVisible;
            // Where sonar looks from, for the error of a wait that gives up.
            const echoes = () => ({ sight: eye.document.getFlag("eclipsephase", SIGHT_FLAG), from: sightPictures(eye.vision).map(part => [part.shape.origin?.x, part.shape.origin?.y]), shielded: !!east.flags.eclipsephase?.[SHIELDED_FLAG] });
            eye.control();
            await waitUntil(() => eye.vision?.active, 5000);
            await waitUntil(() => seen(standing(-12)), 5000);
            assert.deepEqual(both(), [false, true], "by plain sight nobody behind the wall, and through the glass who stands behind it");
            assert.isFalse(seen(standing(-8)), "glass stops what a figure hears at its back");
            assert.deepEqual(wallLines(eye.vision), [], "plain sight shows no walls as lines");
            assert.isTrue(doorShows(), "the door ahead shows its control by plain sight");

            const [sonar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Sonar", "sonar")], quiet);
            const [radar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Radar", "radar")], quiet);
            const [infrared] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Infrared", "infrared")], quiet);
            await lookWith("sonar");
            await waitUntil(() => seen(standing(10)), 5000, echoes);
            assert.deepEqual(both(), [true, false], "sonar finds who stands round the corner, not who stands behind glass without an end in reach");
            assert.strictEqual(wallLines(eye.vision).length, 3, "sonar shows the walls and the door as lines");
            assert.isTrue(doorShows(), "and the door's control");
            // Its picture is a sketch under a pulse that starts where the watcher stands, however many parts the picture has round the corners.
            await waitUntil(() => sightFilter().uniforms.uPulses === 1, 5000, () => sightFilter().uniforms.uPulses);
            assert.deepEqual(Array.from(sightFilter().uniforms.uPulseAt.slice(0, 3)), [eye.vision.x, eye.vision.y, eye.getLightRadius(20)], "the pulse starts where the watcher stands and reaches as far as sonar does");
            assert.strictEqual(sightFilter().uniforms.uSweeps, 0, "and no wiper turns");
            assert.strictEqual(standing(10).isVisible && standing(10).detectionFilter, sensedFilter(SENSES.sonar.colour), "whom sonar recognises is outlined in the colour of its walls");
            const pulse = sightFilter().uniforms.uPulse;
            const strong = markStrength(standing(10));
            await new Promise(resolve => setTimeout(resolve, PULSE.every * 250));
            assert.notStrictEqual(sightFilter().uniforms.uPulse, pulse, "the pulse runs");
            assert.notStrictEqual(markStrength(standing(10)), strong, "and the outline of whom sonar recognises brightens and fades with it");
            assert.isAtMost(markStrength(standing(10)), PULSE.marks.most, "never beyond the most a pulse leaves");

            await lookWith("infrared");
            await waitUntil(() => !seen(standing(10)) && eye.vision.data.lightRadius < eye.getLightRadius(SIGHT.clear), 5000);
            assert.deepEqual(wallLines(eye.vision), [], "infrared shows no walls as lines");
            assert.isTrue(doorShows(), "but the door's control");
            await lookWith("sonar");
            await waitUntil(() => seen(standing(10)), 5000, echoes);

            await east.update({ flags: { eclipsephase: { [SHIELDED_FLAG]: true } } });
            await waitUntil(() => !seen(standing(10)), 5000, echoes);
            assert.deepEqual(both(), [false, false], "a shielded wall throws no echo round its corner");
            await east.update({ flags: { eclipsephase: { [SHIELDED_FLAG]: false } } });
            await waitUntil(() => seen(standing(10)), 5000, echoes);

            await lookWith("radar");
            await waitUntil(() => seen(standing(-12)) && wallLines(eye.vision).length === 3, 5000);
            assert.strictEqual(wallLines(eye.vision).length, 3, "radar shows the walls and the door as lines");
            assert.deepEqual(both(), [true, true], "and finds both");
            assert.isTrue(doorShows(), "and shows the door's control");

            await lookWith(NORMAL);
            for (const given of [sonar, radar, infrared]) await given.delete(quiet);
            await waitUntil(() => !seen(standing(10)) && eye.vision.data.lightRadius === eye.getLightRadius(SIGHT.clear), 5000);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.deleteEmbeddedDocuments("Wall", walls.map(wall => wall.id));
          }
        }));
      });

      it("sight without light sees in the dark, all-round sight behind, and the map is drawn in the look of the sight chosen", async function () {
        this.timeout(30000);
        const quiet = { animate: false };
        const effect = (name, id) => ({ name, type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}${id}`, value: true, priority: null, type: "override" }] } });
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead, metresAside = 0) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x + metresAside * METRE, y: from.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          await scene.update({ "environment.globalLight.enabled": false });
          await waitUntil(() => canvas.ready && !canvas.environment.globalLightSource.active, 5000);
          // One stands 28 m off to the side of the lamp's cone, one 20 m behind.
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 }, stand(other, 20, 20), stand(other, -20)]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === from.y + metresAhead * METRE);
            const eye = standing(0);
            const both = () => [20, -20].map(metres => seen(standing(metres)));
            const lookWith = sight => eye.document.setFlag("eclipsephase", SIGHT_FLAG, sight);
            const clear = eye.getLightRadius(SIGHT.clear);
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000, () => looking(eye));
            assert.deepEqual(both(), [false, false], "in the dark beside the lamp and behind");
            assert.strictEqual(sightFilter().uniforms.uHasSense, 0, "plain sight draws no picture of its own");

            const eyes = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Low-Light Vision", "lowLight"), effect("Infrared", "infrared")], quiet);
            await lookWith("lowLight");
            await waitUntil(() => sightFilter().uniforms.uHasSense === 1 && seen(standing(20)), 5000);
            assert.deepEqual([eye.vision.data.radius, eye.vision.data.lightRadius], [0, clear], "plain sight stays as it is");
            assert.strictEqual(eye.vision.visionMode.id, "basic", "no vision mode of its own");
            assert.deepEqual(both(), [true, false], "seen in the dark, forward only");
            assert.isTrue(standing(20).isVisible && !standing(20).detectionFilter, "seen as it is, not as an outline");

            // The lamp's light floods the picture where it falls: 5 m ahead, not 5 m to the side.
            await canvas.pan({ x: eye.center.x, y: eye.center.y, scale: 1 });
            const lit = (metresAhead, metresAside) => maskAt(sightFilter().uniforms.uLight, eye.center.x + metresAside * METRE, eye.center.y + metresAhead * METRE);
            const lights = () => ({ ahead: lit(5, 0), aside: lit(0, 5), day: sightFilter().uniforms.uDay });
            await waitUntil(() => lights().ahead > 0.9 && lights().aside < 0.1 && lights().day === 0, 5000, lights);
            assert.deepEqual([lights().ahead > 0.9, lights().aside < 0.1, lights().day], [true, true, 0], "light in the lamp's cone only, and no daylight");

            const [round] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("360 Vision", "vision360")], quiet);
            await waitUntil(() => eye.vision.data.angle === 360 && seen(standing(-20)), 5000);
            assert.deepEqual(both(), [true, true], "all round");

            await lookWith("infrared");
            await waitUntil(() => eye.vision.data.lightRadius < clear && seen(standing(-20)), 5000);
            assert.deepEqual(both(), [true, true], "infrared all round as well");
            assert.strictEqual(sightFilter().uniforms.uHasSense, 1, "the heat picture is drawn");

            // The lamp's warmth lies in its cone and ends long before its light: 1 m from the token's rim, kept apart from that of other lights.
            const warm = (metresAhead, metresAside, colour = 2) => maskAt(sightFilter().uniforms.uLight, eye.center.x + metresAside * METRE, eye.center.y + metresAhead * METRE, colour);
            const warmth = () => ({ near: warm(SIGHT.beam, 0), far: warm(8, 0), aside: warm(0, SIGHT.beam), other: warm(SIGHT.beam, 0, 1) });
            const short = ({ near, far, aside, other }) => near > 0.2 && near < 0.8 && far < 0.1 && aside < 0.1 && other < 0.1;
            await waitUntil(() => short(warmth()), 5000, warmth);
            assert.isTrue(short(warmth()), "half way 1 m ahead, none 8 m ahead or beside the cone");
            assert.isTrue(standing(20).isVisible && !standing(20).detectionFilter, "figures are part of the picture");

            await round.delete(quiet);
            await waitUntil(() => eye.vision.data.angle === SIGHT.angle && !seen(standing(-20)), 5000);

            const [lidar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Lidar", "lidar")], quiet);
            await lookWith("lidar");
            await waitUntil(() => standing(20).isVisible && !standing(20).detectionFilter && sightFilter().uniforms.uScans === 1, 5000);
            assert.deepEqual(both(), [true, false], "lidar recognises forward");
            assert.strictEqual(sightFilter().uniforms.uHasSense, 1, "the scan is drawn");

            await lookWith(NORMAL);
            await waitUntil(() => sightFilter().uniforms.uHasSense === 0 && !seen(standing(20)) && eye.vision.data.lightRadius === clear, 5000);
            assert.deepEqual(both(), [false, false], "with plain sight nobody in the dark again");
            assert.strictEqual(eye.vision.data.lightRadius, clear, "plain sight is on again");

            await lookWith("lidar");
            await waitUntil(() => sightFilter().uniforms.uHasSense === 1 && eye.vision.data.lightRadius < clear, 5000);
            await lidar.delete(quiet);
            await waitUntil(() => sightFilter().uniforms.uHasSense === 0 && eye.vision.data.lightRadius === clear, 5000);
            assert.strictEqual(sightFilter().uniforms.uHasSense, 0, "a sight the actor has lost gives way to plain sight");
            for (const given of eyes) await given.delete(quiet);
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });

      it("a sight's picture ends softly and takes what Foundry shows of the map with it, and a heat picture knows the warmth around a light and which bodies are machines", async function () {
        this.timeout(60000);
        const quiet = { animate: false };
        const effect = (name, id) => ({ name, type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}${id}`, value: true, priority: null, type: "override" }] } });
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead, metresAside = 0) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x + metresAside * METRE, y: from.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Living" }, living => withTempActor({ type: "npc", name: "Quench Machine" }, async machine => {
          await settled(watcher);
          await settled(living);
          await settled(machine);
          await machine.items.get(machine.system.activeMorph).update({ "system.type": "synth" });
          await waitUntil(() => targetKinds(machine)[0] === "synthmorph", 5000);
          // By day, so no lamp is lit: a living body and a machine 8 m ahead to either side, and 5 m ahead a light that shines 6 m, warm for 1 m.
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 }, stand(living, 8, -4), stand(machine, 8, 4)]);
          const [lamp] = await scene.createEmbeddedDocuments("AmbientLight", [{ x: from.x + METRE / 2, y: from.y + METRE / 2 + 5 * METRE, config: { dim: 6, bright: 3 } }]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)) && canvas.lighting.get(lamp.id), 5000);
            // The watcher's token is found by its actor, whatever order the tokens were created in.
            const eye = canvas.tokens.placeables.find(token => ids.includes(token.id) && token.actor?.id === watcher.id);
            const lookWith = sight => eye.document.setFlag("eclipsephase", SIGHT_FLAG, sight);
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000, () => looking(eye));
            await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Infrared", "infrared"), effect("Lidar", "lidar")], quiet);
            await lookWith("infrared");
            await waitUntil(() => sightFilter().uniforms.uHasSense === 1, 5000);
            await canvas.pan({ x: eye.center.x, y: eye.center.y, scale: 1 });

            const at = (texture, metresAhead, metresAside, colour) => maskAt(texture, eye.center.x + metresAside * METRE, eye.center.y + metresAhead * METRE, colour);
            const lights = () => sightFilter().uniforms.uLight;
            // A token's picture may be open in its middle, so the most of what lies around it counts.
            const cool = (metresAhead, metresAside) => Math.max(...[-0.2, 0, 0.2].flatMap(dx => [-0.2, 0, 0.2].map(dy => at(lights(), metresAhead + dy, metresAside + dx, 3))));
            const warmth = () => ({ atLight: at(lights(), 5, 0, 1), carried: at(lights(), 5, 0, 2), offLight: at(lights(), 5, 2, 1), lit: at(lights(), 5, 2, 0), machine: cool(8, 4), living: cool(8, -4) });
            await waitUntil(() => warmth().atLight > 0.9 && warmth().machine > 0.9, 5000, warmth);
            assert.deepEqual([warmth().atLight > 0.9, warmth().carried < 0.1, warmth().offLight < 0.1, warmth().lit > 0.9], [true, true, true, true], "warmth at the light, not that of a light somebody carries, and none beside it, where its light still falls");
            assert.deepEqual([warmth().machine > 0.9, warmth().living < 0.1], [true, true], "the machine runs cool, the living body does not");

            // The picture fades out over the passage before the end of its reach, and what Foundry shows of the map with it.
            const shown = metresAhead => at(canvas.masks.vision.renderTexture, metresAhead, 0);
            const softener = () => canvas.masks.vision.children.at(-1);
            const between = (value, low, high) => value >= low && value <= high;
            const ends = (end, colour) => ({ before: shown(end - SIGHT.passage - 2), fading: shown(end - SIGHT.passage / 2), after: shown(end + 2), picture: at(sightFilter().uniforms.uSense, end - SIGHT.passage / 2, 0, colour), byPictures: softener()?.shader?.uniforms?.uHasSense, end });
            const soft = ({ before, fading, after, picture, byPictures }) => before > 0.9 && between(fading, 0.2, 0.8) && after < 0.15 && between(picture, 0.2, 0.8) && byPictures === 1;
            for (const [sight, colour] of [["infrared", 2], ["lidar", 0]]) {
              await lookWith(sight);
              await waitUntil(() => eye.document.getFlag("eclipsephase", SIGHT_FLAG) === sight && sightPictures(eye.vision)[0]?.id === sight, 5000);
              const end = eye.getLightRadius(SENSES[sight].range) / METRE;
              await canvas.pan({ x: eye.center.x, y: eye.center.y + end * METRE, scale: 1 });
              await waitUntil(() => soft(ends(end, colour)), 5000, () => ends(end, colour));
              assert.isTrue(soft(ends(end, colour)), `${sight}: whole before the passage, half way in it, nothing after it, as its picture is`);
            }

            await lookWith(NORMAL);
            await waitUntil(() => sightFilter().uniforms.uHasSense === 0 && softener().shader.uniforms.uHasSense === 0, 5000);
            assert.strictEqual(softener().shader.uniforms.uHasSense, 0, "plain sight has no picture to go by");
            eye.release();
          } finally {
            await scene.deleteEmbeddedDocuments("AmbientLight", [lamp.id]);
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        })));
      });

      it("lidar scans with points of light: it recognises whom its rays reach, nobody behind such a body and nobody too narrow at its distance, and the map picture knows where each ray ends", async function () {
        this.timeout(60000);
        const quiet = { animate: false };
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead, metresAside = 0, size = 1) => ({ actorId: actor.id, actorLink: true, name: actor.name, width: size, height: size, x: from.x + metresAside * METRE, y: from.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Scanned" }, async other => {
          await settled(watcher);
          await settled(other);
          // By day: a body 10 m ahead, one 30 m ahead right behind it, one 30 m ahead to the side, and 70 m out to either side a body 1 m and one 2 m wide.
          const created = await scene.createEmbeddedDocuments("Token", [
            { ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 },
            stand(other, 10), stand(other, 30), stand(other, 30, 15), stand(other, 70, 20), stand(other, 70, -20, 2)
          ]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            // Each token is found by where it stands, whatever order they were created in.
            const standing = (metresAhead, metresAside = 0) => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.x === from.x + metresAside * METRE && token.document.y === from.y + metresAhead * METRE);
            const [eye, front, behind, aside, narrow, wide] = [standing(0), standing(10), standing(30), standing(30, 15), standing(70, 20), standing(70, -20)];
            const all = () => [front, behind, aside, narrow, wide].map(seen);
            const found = () => ({ seen: all(), reached: [front, behind, aside, narrow, wide].map(token => !!sightScan(eye.vision)?.tokens.has(token)), scans: sightFilter().uniforms.uScans, sight: eye.document.getFlag("eclipsephase", SIGHT_FLAG) });
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled && all().every(Boolean), 5000, () => ({ ...looking(eye), seen: all() }));
            assert.deepEqual(all(), [true, true, true, true, true], "plain sight sees all five by day");

            await watcher.createEmbeddedDocuments("ActiveEffect", [{ name: "Lidar", type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}lidar`, value: true, priority: null, type: "override" }] } }], quiet);
            await eye.document.setFlag("eclipsephase", SIGHT_FLAG, "lidar");
            const uniforms = () => sightFilter().uniforms;
            await waitUntil(() => uniforms().uScans === 1 && !seen(behind) && seen(front), 5000, found);
            assert.deepEqual(all(), [true, false, true, false, true], "the body in front, the one beside it and the wide one far out; not the one behind a body, not the narrow one far out");
            assert.isTrue(front.isVisible && !front.detectionFilter, "whom it recognises has no outline: its points are the picture");
            await waitUntil(() => front.nameplate && !front.nameplate.visible, 5000);
            assert.isFalse(front.nameplate.visible, "and no name");

            // The ray straight ahead ends at the front of the first body, a ray aside at the end of the reach, and behind the figure a ray gets no further than the figure's own space.
            const reach = eye.getLightRadius(SENSES.lidar.range);
            const ray = index => {
              const bytes = uniforms().uScan.baseTexture.resource.data;
              return { away: Math.round((bytes[index * 4] * 256 + bytes[index * 4 + 1]) / 65535 * reach), stops: bytes[index * 4 + 2] };
            };
            // Two rays per point of a ring: half a turn is as many rays as a ring has points. The ray aside lies just short of 45 degrees.
            const rays = () => ({ ahead: ray(SCAN.rays / 2), aside: ray(Math.floor(SCAN.rays / 4)), back: ray(SCAN.rays * 3 / 2) });
            const frontAt = front.center.y - eye.center.y - front.externalRadius;
            await waitUntil(() => rays().ahead.stops === 255, 5000, rays);
            assert.approximately(rays().ahead.away, frontAt, 2, "the ray ahead ends at the front of the body");
            assert.strictEqual(rays().ahead.stops, 255, "at a body");
            assert.isTrue(rays().aside.away >= reach * 0.99 && rays().aside.stops === 0, "a ray aside gets to the end of the reach and ends at nothing");
            assert.deepEqual(rays().back, { away: eye.externalRadius, stops: 0 }, "behind the figure a ray ends with its own space, at nothing");
            assert.deepEqual([uniforms().uScanOnly, Array.from(uniforms().uScanAt.slice(0, 4))], [1, [eye.center.x, eye.center.y, eye.externalRadius, reach]], "one scan, from the figure as far as it reaches");

            // The body in front steps aside: the one behind it is reached, and the ray ahead ends there. Foundry writes
            // a token's movement into the options it is given, so each move gets options of its own.
            await front.document.update({ x: from.x - 20 * METRE }, { animate: false });
            await waitUntil(() => seen(behind) && rays().ahead.away > frontAt + METRE, 5000, () => ({ ...found(), ...rays() }));
            assert.approximately(rays().ahead.away, behind.center.y - eye.center.y - behind.externalRadius, 2, "the ray ahead ends at the body that was hidden");

            // T-rays that reach 32 m are stopped by bodies the same way, and their picture ends behind the body in front.
            const sense = (name, id, value) => ({ name, type: "base", disabled: false, system: { changes: [{ key: `${SENSE_KEY}${id}`, value, priority: null, type: "override" }] } });
            await front.document.update({ x: from.x }, { animate: false });
            await watcher.createEmbeddedDocuments("ActiveEffect", [sense("Enhanced Vision", "enhancedVision", true), sense("T-Ray", "tRay", 32)], quiet);
            await eye.document.setFlag("eclipsephase", SIGHT_FLAG, "tRay");
            await waitUntil(() => sightPictures(eye.vision)[0]?.id === "tRay" && uniforms().uHasDepth === 1 && seen(front) && !seen(behind) && !seen(aside), 5000, found);
            assert.deepEqual(all(), [true, false, false, false, false], "t-rays recognise the body in front, not the one behind it, and nobody past their reach");
            const outline = sensedFilter(SENSES.tRay.colour);
            assert.strictEqual(front.detectionFilter, outline, "as an outline in the colour of their picture");
            assert.isTrue(outline.program.fragmentSrc.includes("* strength"), "which Foundry's outline shader draws at a strength");
            assert.strictEqual(markStrength(front), 1, "in full, well inside the picture");
            await canvas.pan({ x: eye.center.x, y: eye.center.y + 12 * METRE, scale: 1 });
            const scanned = (metresAhead, metresAside = 0) => storedAt(uniforms().uDepth, eye.center.x + metresAside * METRE, eye.center.y + metresAhead * METRE)[0];
            const picture = () => [scanned(5), scanned(20), scanned(20, -10)];
            await waitUntil(() => picture().join() === "1,0,1", 5000, picture);
            assert.deepEqual(picture(), [1, 0, 1], "the picture shows the ground before the body and beside it, and nothing behind it");

            // The body in front steps aside: the one behind it shows, near the end of the picture, with a fainter outline.
            await front.document.update({ x: from.x - 20 * METRE }, { animate: false });
            await waitUntil(() => seen(behind) && scanned(20) === 1, 5000, () => ({ ...found(), picture: picture() }));
            assert.strictEqual(behind.detectionFilter, outline, "the body that was hidden is outlined");
            assert.isTrue(markStrength(behind) > 0 && markStrength(behind) < 1, `its outline fades out with the picture: ${markStrength(behind)}`);
            assert.strictEqual(markStrength(front), 1, "the one that stepped aside keeps its full outline");

            await eye.document.setFlag("eclipsephase", SIGHT_FLAG, NORMAL);
            await waitUntil(() => uniforms().uHasSense === 0 && all().every(Boolean), 5000, all);
            assert.deepEqual(all(), [true, true, true, true, true], "plain sight sees all of them again");
            eye.release();
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        }));
      });

      it("the token of an NPC with enhanced vision has sight without being set up for it, and sees clearly as far as the effect says", async function () {
        this.timeout(30000);
        const quiet = { animate: false };
        const eyes = value => ({ key: `${SENSE_KEY}${ENHANCED_VISION}`, value, priority: null, type: "override" });
        await withTempActor({ type: "npc", name: "Quench Guard" }, async guard => {
          await settled(guard);
          const [placed] = await scene.createEmbeddedDocuments("Token", [{ actorId: guard.id, actorLink: true, name: guard.name, sight: { enabled: false }, x: WATCHER.x, y: WATCHER.y }]);
          try {
            await waitUntil(() => canvas.tokens.get(placed.id), 5000);
            const eye = canvas.tokens.get(placed.id);
            eye.control();
            assert.deepEqual([eye.hasSight, !!eye.vision?.active], [false, false], "no sight while the actor has nothing to see with");

            const [effect] = await guard.createEmbeddedDocuments("ActiveEffect", [{ name: "Eyes", type: "base", disabled: false, system: { changes: [eyes(true)] } }], quiet);
            await waitUntil(() => eye.vision?.active, 5000, () => looking(eye));
            assert.isTrue(eye.hasSight, "sight by what the actor has");
            assert.isFalse(placed.sight.enabled, "nothing is written onto the token");
            assert.strictEqual(eye.vision.data.lightRadius, eye.getLightRadius(ENHANCED_RANGE), "clear sight as far as enhanced vision sees");
            assert.strictEqual(placed.detectionModes.lightPerception.range, SIGHT.far, "others by the rules");

            await effect.update({ "system.changes": [eyes(60)] }, quiet);
            await waitUntil(() => eye.vision.data.lightRadius === eye.getLightRadius(60), 5000, () => looking(eye));
            assert.strictEqual(eye.vision.data.lightRadius, eye.getLightRadius(60), "a range of its own");

            await effect.delete(quiet);
            await waitUntil(() => !eye.vision?.active, 5000, () => looking(eye));
            assert.isFalse(eye.hasSight, "and none again without it");
          } finally {
            await scene.deleteEmbeddedDocuments("Token", [placed.id]);
          }
        });
      });

      it("the calm sight display tells the map filter to stand still, and shows who is seen only from afar as a plain area in the colour of their disposition", async function () {
        this.timeout(30000);
        const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
        const colour = side => [...foundry.utils.Color.from(CONFIG.Canvas.dispositionColors[side]).rgb, 1];
        const stand = (actor, metresAhead, disposition) => ({ actorId: actor.id, actorLink: true, name: actor.name, disposition, displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS, x: WATCHER.x, y: WATCHER.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0, FRIENDLY), sight: { enabled: true }, rotation: 0 }, stand(other, 20, HOSTILE), stand(other, 60, HOSTILE), stand(other, 70, FRIENDLY)]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const [eye, near, foe, friend] = [0, 20, 60, 70].map(metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === WATCHER.y + metresAhead * METRE));
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000, () => looking(eye));

            await game.settings.set("eclipsephase", "sightDisplay", CALM);
            await waitUntil(() => sightFilter().uniforms.uCalm === 1 && foe.detectionFilter?.far && friend.detectionFilter?.far, 5000);
            assert.deepEqual([foe, friend].map(token => Array.from(token.detectionFilter.uniforms.outlineColor)), [colour("HOSTILE"), colour("FRIENDLY")], "the colours");
            assert.deepEqual([foe, friend].map(token => [token.detectionFilter.uniforms.fill, token.detectionFilter.animated]), [[1, false], [1, false]], "a plain area that does not pulse");
            assert.isNotOk(near.detectionFilter, "who is seen clearly has no mark");
            assert.isFalse(foe.nameplate.visible, "and no name from afar");
            assert.strictEqual(sightFilter().uniforms.uFeed, 0, "no camera look");

            await game.settings.set("eclipsephase", "sightDisplay", "immersive");
            await waitUntil(() => sightFilter().uniforms.uCalm === 0 && !foe.detectionFilter, 5000);
          } finally {
            await game.settings.set("eclipsephase", "sightDisplay", "immersive");
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
          }
        }));
      });

      it("a token's controls offer the sights its actor has and the switch of its lamp", async function () {
        this.timeout(30000);
        const quiet = { animate: false };
        const hud = canvas.hud.token;
        const sights = () => Array.from(hud.element.querySelectorAll("[data-ep-sight]"));
        const chosen = () => hud.element.querySelector("[data-ep-sight-chosen]");
        const lamp = () => hud.element.querySelector('button[data-ep-control="lamp"]');
        await withTempActor({ type: "character", name: "Quench Watcher" }, async watcher => {
          await settled(watcher);
          const [placed] = await scene.createEmbeddedDocuments("Token", [{ actorId: watcher.id, actorLink: true, name: watcher.name, sight: { enabled: true }, x: WATCHER.x, y: WATCHER.y }]);
          try {
            await waitUntil(() => canvas.tokens.get(placed.id), 5000);
            const eye = canvas.tokens.get(placed.id);
            eye.control();
            await hud.bind(eye);
            await waitUntil(() => lamp(), 5000);
            assert.isNull(chosen(), "no choice with plain sight alone");
            assert.isTrue(lamp().classList.contains("active"), "the lamp is on");

            await watcher.createEmbeddedDocuments("ActiveEffect", [{ name: "Eyes", type: "base", disabled: false, system: { changes: ["lowLight", "infrared"].map(id => ({ key: `${SENSE_KEY}${id}`, value: true, priority: null, type: "override" })) } }], quiet);
            await hud.render();
            await waitUntil(() => sights().length === 2, 5000);
            assert.strictEqual(chosen().dataset.epSightChosen, NORMAL, "the button shows plain sight");
            assert.deepEqual(sights().map(entry => entry.dataset.epSight), ["lowLight", "infrared"], "and opens the other sights");

            sights()[1].click();
            await waitUntil(() => placed.getFlag("eclipsephase", SIGHT_FLAG) === "infrared", 5000);
            await hud.render();
            await waitUntil(() => chosen()?.dataset.epSightChosen === "infrared", 5000);
            assert.deepEqual(sights().map(entry => entry.dataset.epSight), [NORMAL, "lowLight"], "infrared has taken the button's place, plain sight is offered again");

            lamp().click();
            await waitUntil(() => placed.getFlag("eclipsephase", LAMP_FLAG) === false, 5000);
            await hud.render();
            await waitUntil(() => lamp() && !lamp().classList.contains("active"), 5000);
            assert.isFalse(lamp().classList.contains("active"), "the lamp switched off");
          } finally {
            await hud.close();
            await scene.deleteEmbeddedDocuments("Token", [placed.id]);
          }
        });
      });
    });
  }, { displayName: "Eclipse Phase: Sight" });
}
