import { waitUntil, withTempActor } from "./helpers.js";
import { SIGHT, AWARENESS, LAMP, SENSES, SENSE_KEY, HIDDEN_KEY, NIGHT_LOOK, NIGHT_MODE, DUSK, daylight, heardFilter, heatFilter, sensedFilter } from "../../canvas/senses.js";
import { TACNET_KEY } from "../../common/morp-functions.js";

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
 * Registers the batch for sight by the rules.
 * @param {Object} quench - The Quench API
 * @returns {void}
 */
export function registerSightBatch(quench) {
  quench.registerBatch("eclipsephase.sight", context => {
    const { describe, it, before, after, assert } = context;
    let scene;
    let previous;

    before(async function () {
      this.timeout(30000);
      previous = canvas.scene;
      scene = await Scene.create(SCENE);
      await scene.view();
      await waitUntil(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
    });

    after(async function () {
      this.timeout(30000);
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
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000);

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

      it("sight shared through a tacnet sees by the same rules, and the map draws it as a camera feed", async function () {
        this.timeout(30000);
        const tacnet = { name: "TacNet", type: "base", disabled: false, system: { changes: [{ key: TACNET_KEY, value: true, priority: null, type: "override" }] } };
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

            eye.release();
            await waitUntil(() => !sightFilter().enabled, 5000);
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
            const heard = token => token.isVisible && token.detectionFilter === heardFilter();
            assert.deepEqual([standing(20), standing(-5)].map(heard), [false, true], "who stands in the dark close by is only heard");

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
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });

      it("a sense recognises others in the dark as far as it reaches, and not who is hidden from it", async function () {
        this.timeout(30000);
        const effect = (name, key, value = true) => ({ name, type: "base", disabled: false, system: { changes: [{ key, value, priority: null, type: "override" }] } });
        // Without the text that floats up from a token: it would still be moving when the scene is cleared away.
        const quiet = { animate: false };
        // Further down the scene than the other tests, so there is room behind the watcher.
        const from = { x: WATCHER.x, y: 50 * METRE };
        const stand = (actor, metresAhead) => ({ actorId: actor.id, actorLink: true, name: actor.name, x: from.x, y: from.y + metresAhead * METRE });
        await withTempActor({ type: "character", name: "Quench Watcher" }, watcher => withTempActor({ type: "npc", name: "Quench Seen" }, async other => {
          await settled(watcher);
          await settled(other);
          await scene.update({ "environment.globalLight.enabled": false });
          await waitUntil(() => canvas.ready && !canvas.environment.globalLightSource.active, 5000);
          const created = await scene.createEmbeddedDocuments("Token", [{ ...stand(watcher, 0), sight: { enabled: true }, rotation: 0 }, stand(other, 40), stand(other, 120), stand(other, -40)]);
          try {
            const ids = created.map(token => token.id);
            await waitUntil(() => ids.every(id => canvas.tokens.get(id)), 5000);
            const standing = metresAhead => canvas.tokens.placeables.find(token => ids.includes(token.id) && token.document.y === from.y + metresAhead * METRE);
            const eye = standing(0);
            const all = () => [40, 120, -40].map(metres => seen(standing(metres)));
            eye.control();
            await waitUntil(() => eye.vision?.active, 5000);

            assert.deepEqual(Object.keys(SENSES).filter(id => !CONFIG.Canvas.detectionModes[id]), [], "every sense has a mode");
            assert.deepEqual(eye.document.detectionModes.infrared, { enabled: true, range: 0 }, "listed on the token, nothing stored");
            assert.isUndefined(eye.document.toObject().detectionModes?.infrared, "nothing stored on the token");
            assert.deepEqual(all(), [false, false, false], "40 m and 120 m ahead and 40 m behind, in the dark beyond the lamp");

            const [infrared] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Infrared", `${SENSE_KEY}infrared`)], quiet);
            await waitUntil(() => seen(standing(40)), 5000);
            assert.deepEqual(all(), [true, false, false], "infrared reaches 100 m, forward only");
            assert.isTrue(standing(40).isVisible && standing(40).detectionFilter === heatFilter(), "drawn as a heat picture");

            const [radar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Radar", `${SENSE_KEY}radar`, 60)], quiet);
            assert.deepEqual(all(), [true, false, false], "an active sense does nothing until it is switched on");
            await eye.document.setFlag("eclipsephase", "activeSense", "radar");
            await waitUntil(() => seen(standing(-40)), 5000);
            assert.deepEqual(all(), [true, false, true], "radar reaches all round, as far as its effect says");
            assert.isTrue(standing(-40).isVisible && standing(-40).detectionFilter === sensedFilter(), "drawn as an outline");

            const [absorbing] = await other.createEmbeddedDocuments("ActiveEffect", [effect("Radar Absorbent", `${HIDDEN_KEY}radar`)], quiet);
            await waitUntil(() => !seen(standing(-40)), 5000);
            assert.deepEqual(all(), [true, false, false], "hidden from radar, still found by infrared");

            await absorbing.delete(quiet);
            await eye.document.unsetFlag("eclipsephase", "activeSense");
            await waitUntil(() => !seen(standing(-40)), 5000);
            await infrared.delete(quiet);
            await radar.delete(quiet);
            await waitUntil(() => !seen(standing(40)), 5000);
            assert.deepEqual(all(), [false, false, false], "without the senses nobody again");
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });

      it("night sight sees in the dark, all-round sight behind, and lidar draws the dark as a sketch", async function () {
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
            eye.control();
            await waitUntil(() => eye.vision?.active && sightFilter()?.enabled, 5000);
            assert.deepEqual(both(), [false, false], "in the dark beside the lamp and behind");
            assert.strictEqual(sightFilter().uniforms.uHasSense, 0, "no sketch without a sense that draws one");

            const [night] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Enhanced Vision", "enhancedVision")], quiet);
            await waitUntil(() => eye.vision.data.radius > 0 && seen(standing(20)), 5000);
            assert.strictEqual(eye.vision.data.radius, eye.getLightRadius(SIGHT.night), "night sight");
            assert.strictEqual(eye.vision.data.saturation, NIGHT_LOOK.saturation, "almost colourless");
            assert.strictEqual(eye.vision.visionMode.id, NIGHT_MODE, "however dark the scene is set");
            assert.deepEqual(both(), [true, false], "seen in the dark, forward only");
            assert.isTrue(standing(20).isVisible && !standing(20).detectionFilter, "seen as it is, not as an outline");

            const [round] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("360 Vision", "vision360")], quiet);
            await waitUntil(() => eye.vision.data.angle === 360 && seen(standing(-20)), 5000);
            assert.deepEqual(both(), [true, true], "all round");

            await night.delete(quiet);
            await round.delete(quiet);
            await waitUntil(() => eye.vision.data.radius === 0 && eye.vision.data.angle === SIGHT.angle && !seen(standing(20)), 5000);
            assert.strictEqual(eye.vision.visionMode.id, "basic", "plain sight again");

            const [lidar] = await watcher.createEmbeddedDocuments("ActiveEffect", [effect("Lidar", "lidar")], quiet);
            await waitUntil(() => sightFilter().uniforms.uHasSense === 1 && seen(standing(20)), 5000);
            assert.deepEqual(both(), [true, false], "lidar recognises forward");
            assert.isTrue(standing(20).isVisible && standing(20).detectionFilter === sensedFilter(), "as an outline");
            assert.strictEqual(eye.vision.data.radius, 0, "lidar is no sight in the dark");

            await lidar.delete(quiet);
            await waitUntil(() => sightFilter().uniforms.uHasSense === 0 && !seen(standing(20)), 5000);
            assert.deepEqual(both(), [false, false], "without the senses nobody again");
          } finally {
            await scene.deleteEmbeddedDocuments("Token", created.map(token => token.id));
            await scene.update({ "environment.globalLight.enabled": true });
          }
        }));
      });
    });
  }, { displayName: "Eclipse Phase: Sight" });
}
