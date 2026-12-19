import { areaPolygon, tokensInArea, scatterPoint, wallBetween, createAreaRegion, createShadowedArea, clearAreas, AREA_FLAG } from "../../common/targeting.js";
import { waitUntil, withTempActor, seedDice, restoreDice, uniformForFace, suppressDice3d, restoreDice3d } from "./helpers.js";
import { RollCheck } from "../../rolls/dice.js";
import { weaponPreparation, grenadePreparation } from "../../common/weapon-functions.js";
import { SUPPRESSIVE_BEHAVIOR, strikeUnderSuppression, scatterBlast, trapOwnership, rollDefence, rollRemainingDefences, acceptSweep, yieldDefence } from "../../rolls/attacks.js";
import { sensedBodies, sweepNewcomers, SWEPT_FLAG, FIELD_FLAG, CONTROL_FLAG, CONTROLLED_FLAG, endSustaining } from "../../rolls/psi.js";
import { isActiveGM } from "../../common/socket.js";
import { rollAttackDamage } from "../../rolls/damage.js";
import { activeDoseFor } from "../../common/doses.js";
import { TARGET_COLOR, cellShapes } from "../../common/targeting.js";

// Areas on a real canvas: walls of a scratch scene cut a blast and a cone off and stop what flies at
// them, and an area left as a Region can be cleared again. The scene is viewed while the batch runs
// and removed afterwards; the scene viewed before comes back.

// The scratch scene: 30 x 30 squares of 100 pixels, a metre each, no padding, so canvas coordinates
// are scene coordinates. One wall runs from top to bottom at x = 1500.
const SCENE = { name: "Quench Areas", width: 3000, height: 3000, padding: 0, grid: { size: 100, distance: 1, units: "m" } };
const WALL_X = 1500;

// A successful dodge, rolled without its dialog.
const DODGE = { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, rangedFray: true, behindCover: false } };

/**
 * Throws a grenade at a point of the scratch scene with two NPCs in its 6 metre blast - one a metre
 * from the centre, one 4 metres out, 2 metres short of the edge - and lets both dodge successfully.
 * Their tokens are linked, so each stands for its own actor, and are removed whatever happens.
 * @param {Object} scene - The scratch scene
 * @param {Object} grenade - The grenade's data
 * @param {Function} check - check({ inner, edge, outcomes, posted }) once both have defended
 * @returns {Promise<void>} Resolves once checked and cleaned up
 */
async function dodgeInBlast(scene, grenade, check) {
  const posted = new Set(game.messages.contents.map(message => message.id));
  const defences = () => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));
  const dodger = name => ({ type: "npc", name, system: { aptitudes: { ref: { value: 20 } }, skillsVig: { fray: { value: 80 } } } });
  let tokens = [];
  suppressDice3d();
  try {
    await withTempActor({ type: "character", name: "Quench Thrower", items: [grenade] }, thrower => withTempActor(dodger("Quench Inner"), inner => withTempActor(dodger("Quench Edge"), async edge => {
      await waitUntil(() => thrower.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
      tokens = await scene.createEmbeddedDocuments("Token", [
        { actorId: inner.id, actorLink: true, name: inner.name, x: 800, y: 1400 },
        { actorId: edge.id, actorLink: true, name: edge.name, x: 1100, y: 1400 }
      ]);
      const ids = tokens.map(token => token.id);
      await waitUntil(() => canvas.tokens.placeables.filter(placeable => ids.includes(placeable.document.id)).length === 2, 5000);
      const weapon = grenadePreparation(thrower, thrower.items.find(item => item.name === grenade.name).id);
      seedDice([uniformForFace(30, 100)]);
      await RollCheck({ type: "skill", key: "athletics", name: "Athletics", rollvalue: 60, pooltype: "Vigor" }, thrower.system, thrower, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin: { x: 750, y: 1450 }, radius: 0 }) } }, weapon, "grenade");
      await waitUntil(() => defences().length === 1, 10000);
      seedDice([uniformForFace(2, 100)]);
      await rollDefence(defences()[0], inner.uuid, "dodge", DODGE);
      await rollDefence(defences()[0], edge.uuid, "dodge", DODGE);
      restoreDice();
      const entries = () => game.messages.get(defences()[0].id).getFlag("eclipsephase", "attackDefence").entries;
      await waitUntil(() => entries().every(entry => entry.outcome), 10000);
      const outcomes = Object.fromEntries(entries().map(entry => [entry.uuid === inner.uuid ? "inner" : entry.uuid === edge.uuid ? "edge" : entry.uuid, { outcome: entry.outcome, nearEdge: entry.nearEdge }]));
      await check({ inner, edge, outcomes, posted });
    })));
  } finally {
    restoreDice3d();
    restoreDice();
    await clearAreas(flag => flag.blast === true, scene);
    const left = tokens.map(token => token.id).filter(id => scene.tokens.has(id));
    if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
    const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
    if (mine.length) await ChatMessage.deleteDocuments(mine);
  }
}

/**
 * A token stand-in covering a square whose top left corner is at a point.
 * @param {Number} x - Its left edge
 * @param {Number} y - Its top edge
 * @returns {Object} The token
 */
function square(x, y) {
  return { bounds: { x, y, width: 100, height: 100 } };
}

/**
 * Registers the areas batch.
 * @param {Object} quench - Quench's registry
 * @returns {void}
 */
export function registerAreasBatch(quench) {
  quench.registerBatch("eclipsephase.areas", context => {
    const { describe, it, before, after, assert } = context;
    let scene;
    let previous;

    before(async function () {
      this.timeout(30000);
      previous = canvas.scene;
      scene = await Scene.create(SCENE);
      await scene.createEmbeddedDocuments("Wall", [{ c: [WALL_X, 0, WALL_X, 3000] }]);
      await scene.view();
      await waitUntil(() => canvas.ready && canvas.scene?.id === scene.id && canvas.walls.placeables.length === 1, 15000);
    });

    after(async function () {
      this.timeout(30000);
      if (previous) await previous.view();
      if (scene) await scene.delete();
    });

    describe("walls cut an area off", function () {
      it("a blast reaches what lies open around it, but not what is behind the wall", function () {
        const polygon = areaPolygon({ x: 1000, y: 1500 }, { radius: 10 });

        assert.isTrue(polygon.contains(1200, 1500), "in front of the wall");
        assert.isTrue(polygon.contains(1000, 2300), "open to the side");
        assert.isFalse(polygon.contains(1800, 1500), "behind the wall");
        assert.isFalse(polygon.contains(1000, 2700), "beyond the radius");
      });

      it("the tokens in a blast are those in front of the wall", function () {
        const polygon = areaPolygon({ x: 1000, y: 1500 }, { radius: 10 });
        const near = square(1100, 1450);
        const behind = square(1600, 1450);

        assert.deepEqual(tokensInArea(polygon, [near, behind]), [near]);
      });

      it("a cone covers the side it faces and not the other", function () {
        const polygon = areaPolygon({ x: 1000, y: 1500 }, { radius: 5, angle: 45, rotation: 180 });

        assert.isTrue(polygon.contains(700, 1500), "in the cone");
        assert.isFalse(polygon.contains(1300, 1500), "behind its tip");
        assert.isFalse(polygon.contains(700, 1200), "beside the cone");
      });
    });

    describe("what flies stops at the first wall", function () {
      it("something thrown at the wall comes down just short of it, thrown away from it the full distance", function () {
        const towards = scatterPoint({ x: 1000, y: 1500 }, 0, 1000, wallBetween, 5);
        const away = scatterPoint({ x: 1000, y: 1500 }, Math.PI, 500, wallBetween, 5);

        assert.isTrue(towards.blocked);
        assert.approximately(towards.point.x, WALL_X - 5, 2);
        assert.isFalse(away.blocked);
        assert.approximately(away.point.x, 500, 1);
      });
    });

    describe("an area left in the scene", function () {
      it("is a Region in the wall-cut shape, and clearing it removes it", async function () {
        this.timeout(15000);
        const origin = { x: 1000, y: 1500 };
        const region = await createAreaRegion({ kind: "circle", origin, radius: 10, polygon: areaPolygon(origin, { radius: 10 }) }, { name: "Quench Blast", flags: { attackId: "quench" } });

        assert.strictEqual(region.shapes[0].type, "polygon");
        assert.strictEqual(region.getFlag("eclipsephase", AREA_FLAG).attackId, "quench");
        assert.isTrue(region.testPoint({ x: 1200, y: 1500, elevation: 0 }), "in front of the wall");
        assert.isFalse(region.testPoint({ x: 1800, y: 1500, elevation: 0 }), "behind the wall");

        assert.strictEqual(await clearAreas(flag => flag.attackId === "quench", scene), 1);
        assert.isUndefined(scene.regions.get(region.id));
      });
    });

    describe("a large area on a hex grid", function () {
      it("covers exactly its hexagons and takes Foundry no time to join", function () {
        const grid = new foundry.grid.HexagonalGrid({ size: 100, columns: false, even: false });
        const cells = [];
        const outside = [];
        const middle = grid.getCenterPoint({ i: 40, j: 40 });
        for (let i = 0; i <= 80; i++) {
          for (let j = 0; j <= 80; j++) {
            const centre = grid.getCenterPoint({ i, j });
            const distance = Math.hypot(centre.x - middle.x, centre.y - middle.y);
            if (distance <= 200 || (distance > 700 && distance <= 2100)) cells.push({ i, j });
            else if (distance <= 2500) outside.push({ i, j });
          }
        }
        const shapes = cellShapes(cells, grid);
        const region = new CONFIG.Region.documentClass({ name: "Quench Hexes", shapes, levels: canvas.level ? [canvas.level.id] : [] }, { parent: scene });

        const started = performance.now();
        const tree = region.polygonTree;
        const joined = performance.now() - started;

        assert.isAbove(cells.length, 1000);
        assert.isBelow(shapes.length, 10);
        assert.isBelow(joined, 1000, "Foundry joined the shapes in that many ms");
        for (const cell of cells) assert.isTrue(tree.testPoint(grid.getCenterPoint(cell)), `hexagon ${cell.i},${cell.j} is covered`);
        for (const cell of outside) assert.isFalse(tree.testPoint(grid.getCenterPoint(cell)), `hexagon ${cell.i},${cell.j} is not`);
      });
    });

    describe("suppressive fire's cone", function () {
      it("makes a token that moves into it defend against the roll, once", async function () {
        this.timeout(40000);
        const rifle = { name: "Quench Rifle", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 60, ammoMax: 60, mode1: { d10: 2, d6: 0, bonus: 2, range: 150, firingMode: "saBFfa", armorused: "kinetic" } } };
        const posted = new Set(game.messages.contents.map(message => message.id));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Gunner", system: { skillsVig: { guns: { value: 60 } } }, items: [rifle] }, shooter => withTempActor({ type: "npc", name: "Quench Runner" }, async runner => {
            await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Rifle").id);
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, attackMode: "suppressive" } }, weapon, "rangedWeapon");
            restoreDice();
            const card = game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "taskCard")).at(-1);
            assert.isTrue(card.getFlag("eclipsephase", "roll").targetedAttack.suppressive);

            const origin = { x: 1000, y: 1500 };
            const region = await createAreaRegion({ kind: "circle", origin, radius: 5, polygon: areaPolygon(origin, { radius: 5 }) }, {
              name: "Quench Suppression",
              flags: { attackId: "quench", suppressive: true, actorUuid: shooter.uuid },
              behaviors: [{ type: SUPPRESSIVE_BEHAVIOR, name: "Quench Suppression", system: { messageId: card.id } }]
            });
            const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: runner.id, name: "Quench Runner", x: 200, y: 200 }]);
            const defences = () => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));

            await token.update({ x: 900, y: 1400 });
            await waitUntil(() => defences().length === 1, 10000);
            await token.update({ x: 1000, y: 1400 });
            await new Promise(resolve => setTimeout(resolve, 1000));

            assert.strictEqual(defences().length, 1, "once per burst");
            assert.deepEqual(game.messages.get(card.id).getFlag("eclipsephase", "taskCard").targets.map(target => target.name), ["Quench Runner"]);
            await clearAreas(flag => flag.attackId === "quench", scene);
            assert.isUndefined(scene.regions.get(region.id));
            await token.delete();
          }));
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });

      it("a token stepping from a yellow square behind a ledge onto the red one beside it gets the open card in place of the yellow one", async function () {
        this.timeout(40000);
        const rifle = { name: "Quench Rifle", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 60, ammoMax: 60, mode1: { d10: 2, d6: 0, bonus: 2, range: 150, firingMode: "saBFfa", armorused: "kinetic" } } };
        const posted = new Set(game.messages.contents.map(message => message.id));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Gunner", system: { skillsVig: { guns: { value: 60 } } }, items: [rifle] }, shooter => withTempActor({ type: "npc", name: "Quench Runner" }, async runner => {
            await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Rifle").id);
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, attackMode: "suppressive" } }, weapon, "rangedWeapon");
            restoreDice();
            const card = game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "taskCard")).at(-1);

            const [ledge] = await scene.createEmbeddedDocuments("Wall", [{ c: [700, 1200, 900, 1200] }]);
            await waitUntil(() => canvas.walls.placeables.length === 2, 5000);
            const origin = { x: 550, y: 1050 };
            const regions = await createShadowedArea({ kind: "circle", origin, radius: 8, polygon: areaPolygon(origin, { radius: 8 }) }, {
              name: "Quench Suppression",
              flags: { attackId: "quench-strip", messageId: card.id, actorUuid: shooter.uuid, suppressive: true },
              behaviors: [{ type: SUPPRESSIVE_BEHAVIOR, name: "Quench Suppression", system: { messageId: card.id } }]
            });
            assert.deepEqual(regions.map(region => region.getFlag("eclipsephase", AREA_FLAG).part).sort(), ["open", "shadow"]);
            const open = regions.find(region => region.getFlag("eclipsephase", AREA_FLAG).part === "open");
            assert.isFalse(open.testPoint({ x: 950, y: 1250, elevation: 0 }), "the square below the ledge is behind it, yellow");
            assert.isTrue(open.testPoint({ x: 1050, y: 1250, elevation: 0 }), "the square beside it is red");

            const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: runner.id, name: "Quench Runner", x: 900, y: 1200 }]);
            const defences = () => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));
            await strikeUnderSuppression(card, token.actor, { hidden: true });
            const shadowCard = defences()[0];
            assert.include(shadowCard.content, "defenceCover", "behind the ledge: remain in cover");
            assert.isNotEmpty(shadowCard.whisper, "behind the ledge, an NPC's card is for the GM");

            await token.update({ x: 1000, y: 1200 });
            await waitUntil(() => !game.messages.get(shadowCard.id) && defences().length === 1, 10000);
            const openCard = defences()[0];
            assert.notInclude(openCard.content, "defenceCover", "stepped into the open: dodge only");
            assert.isEmpty(openCard.whisper ?? [], "in the open the card is public");

            await ledge.delete();
            await clearAreas(flag => flag.attackId === "quench-strip", scene);
            await token.delete();
          }));
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });
    });

    describe("a thrown grenade", function () {
      it("goes off where it was placed, red in front of the wall and yellow behind it, and an NPC behind the wall defends from a card only the GM sees", async function () {
        this.timeout(40000);
        const frag = { name: "Quench Frag", type: "grenade", system: { active: true, quantity: 2, dv: { d10: 3, d6: null, bonus: 6 }, area: { kind: "centered", radius: null, reduction: 2 }, armorused: "kinetic", trigger: "impact" } };
        const posted = new Set(game.messages.contents.map(message => message.id));
        const defences = () => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Thrower", items: [frag] }, thrower => withTempActor({ type: "npc", name: "Quench Bystander" }, async bystander => {
            await waitUntil(() => thrower.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: bystander.id, name: "Quench Bystander", x: 1600, y: 1400 }]);
            await waitUntil(() => canvas.tokens.placeables.some(placeable => placeable.document.id === token.id), 5000);
            const weapon = grenadePreparation(thrower, thrower.items.find(item => item.name === "Quench Frag").id);
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ type: "skill", key: "athletics", name: "Athletics", rollvalue: 60, pooltype: "Vigor" }, thrower.system, thrower, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin: { x: 1250, y: 1450 }, radius: 0 }) } }, weapon, "grenade");
            restoreDice();
            await waitUntil(() => defences().length === 1, 10000);

            const parts = scene.regions.filter(region => region.getFlag("eclipsephase", AREA_FLAG)?.blast).map(region => region.getFlag("eclipsephase", AREA_FLAG).part).sort();
            assert.deepEqual(parts, ["open", "shadow"]);
            const entry = defences()[0].getFlag("eclipsephase", "attackDefence").entries[0];
            assert.strictEqual(entry.uuid, token.actor.uuid, "the token's own actor, an NPC token being unlinked");
            assert.isTrue(entry.shadow, "behind the wall from the centre");
            assert.strictEqual(Math.floor(entry.distance), 4);
            assert.isNotEmpty(defences()[0].whisper, "an NPC behind the wall is the GM's to see");
            assert.strictEqual(thrower.items.find(item => item.name === "Quench Frag").system.quantity, 1);

            await clearAreas(flag => flag.blast === true, scene);
            await token.delete();
          }));
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });

      it("that misses scatters straight on towards the wall and comes down short of it, the area it was aimed at left in grey", async function () {
        this.timeout(40000);
        const stun = { name: "Quench Stun", type: "grenade", system: { active: true, quantity: 2, dv: { d10: null, d6: 1, bonus: 2 }, area: { kind: "uniform", radius: 3, reduction: null }, armorused: "kinetic", trigger: "impact" } };
        const posted = new Set(game.messages.contents.map(message => message.id));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Thrower", items: [stun] }, async thrower => {
            await waitUntil(() => thrower.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const weapon = grenadePreparation(thrower, thrower.items.find(item => item.name === "Quench Stun").id);
            seedDice([uniformForFace(95, 100)]);
            await RollCheck({ type: "skill", key: "athletics", name: "Athletics", rollvalue: 60, pooltype: "Vigor" }, thrower.system, thrower, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin: { x: 1250, y: 1450 }, radius: 0, from: { x: 250, y: 1450 } }) } }, weapon, "grenade");
            restoreDice();
            const card = game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "taskCard")).at(-1);
            assert.include(card.content, "blastScatter");

            await scatterBlast(card, { rollDice: async () => ({ direction: 100, metres: 10 }) });
            const flags = () => scene.regions.map(region => region.getFlag("eclipsephase", AREA_FLAG)).filter(flag => flag?.blast);
            await waitUntil(() => flags().some(flag => flag.part === "spent"), 10000);

            const landed = flags().find(flag => flag.part !== "spent").origin;
            assert.isBelow(landed.x, WALL_X, "short of the wall");
            assert.isAbove(landed.x, WALL_X - 20, "right at it");
            assert.isTrue(game.messages.get(card.id).getFlag("eclipsephase", "taskCard").scatter.blocked, "the card notes the wall");
            await clearAreas(flag => flag.blast === true, scene);
          });
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });

      it("scatters a d10 metres doubled per superior failure - a critical failure counting by its die - turned clockwise by the d100 from the line of the throw: 00 on, 25 right, 50 back, 75 left", async function () {
        this.timeout(60000);
        const stun = { name: "Quench Scatter", type: "grenade", system: { active: true, quantity: 9, dv: { d10: null, d6: 1, bonus: 2 }, area: { kind: "uniform", radius: 1, reduction: null }, armorused: "kinetic", trigger: "impact" } };
        const origin = { x: 1250, y: 1450 };
        const cases = [
          { die: 95, direction: 100, metres: 2, at: { x: 1450, y: 1450 } },
          { die: 50, direction: 50, metres: 3, at: { x: 650, y: 1450 } },
          { die: 20, direction: 50, metres: 3, at: { x: 50, y: 1450 } },
          { die: 33, direction: 50, metres: 3, at: { x: 50, y: 1450 } },
          { die: 95, direction: 25, metres: 3, at: { x: 1250, y: 1750 } },
          { die: 95, direction: 75, metres: 3, at: { x: 1250, y: 1150 } }
        ];
        const posted = new Set(game.messages.contents.map(message => message.id));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Thrower", items: [stun] }, async thrower => {
            await waitUntil(() => thrower.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            for (const { die, direction, metres, at } of cases) {
              const weapon = grenadePreparation(thrower, thrower.items.find(item => item.name === "Quench Scatter").id);
              seedDice([uniformForFace(die, 100)]);
              await RollCheck({ type: "skill", key: "athletics", name: "Athletics", rollvalue: 10, pooltype: "Vigor" }, thrower.system, thrower, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin, radius: 0, from: { x: 250, y: 1450 } }) } }, weapon, "grenade");
              restoreDice();
              const card = game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "taskCard")).at(-1);
              await scatterBlast(card, { rollDice: async () => ({ direction, metres }) });
              const landed = () => scene.regions.map(region => region.getFlag("eclipsephase", AREA_FLAG)).find(flag => flag?.blast && flag.part !== "spent" && flag.messageId === card.id);
              await waitUntil(() => landed(), 10000);
              assert.approximately(landed().origin.x, at.x, 1, `d100 ${direction}, die ${die}: x`);
              assert.approximately(landed().origin.y, at.y, 1, `d100 ${direction}, die ${die}: y`);
              await clearAreas(flag => flag.messageId === card.id, scene);
            }
          });
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });

      it("dodged inside its blast still strikes for half the damage, dodged within 2 metres of the edge it misses", async function () {
        this.timeout(40000);
        const frag = { name: "Quench Uniform", type: "grenade", system: { active: true, quantity: 2, dv: { d10: 2, d6: null, bonus: 10 }, area: { kind: "uniform", radius: 5, reduction: 100 }, armorused: "kinetic", trigger: "impact" } };
        await dodgeInBlast(scene, frag, async ({ inner, edge, outcomes, posted }) => {
          assert.deepEqual(outcomes, { inner: { outcome: "half", nearEdge: false }, edge: { outcome: "none", nearEdge: true } });
          const damageCard = () => game.messages.contents.find(message => !posted.has(message.id) && message.getFlag("eclipsephase", "damageCard"));
          await waitUntil(() => damageCard(), 8000);
          await rollAttackDamage(damageCard());
          await waitUntil(() => game.messages.get(damageCard().id).getFlag("eclipsephase", "damageCard").lines.length, 8000);
          const total = game.messages.get(damageCard().id).getFlag("eclipsephase", "damageCard").data.total;
          assert.isAtMost(Math.abs(inner.system.health.physical.value - total / 2), 0.5, "half the damage");
          assert.strictEqual(edge.system.health.physical.value, 0, "none at the edge");
        });
      });

      it("a splash grenade dodged inside its blast still gives its whole dose, dodged within 2 metres of the edge none", async function () {
        this.timeout(40000);
        const source = (await game.packs.get("eclipsephase.grenades").getDocument("eXXBBl2NCEnduzOu")).toObject();
        const splash = { ...source, name: "Quench Splash", system: { ...source.system, active: true, quantity: 2, area: { ...source.system.area, radius: 6 }, trigger: "impact", payload: { ...source.system.payload, enabled: true, loaded: [{ uuid: "Compendium.eclipsephase.drugs-and-toxins.Item.jo3GAYGK409hcV16", name: "Aggro" }] } } };
        delete splash._id;
        await dodgeInBlast(scene, splash, async ({ inner, edge, outcomes }) => {
          assert.deepEqual(outcomes, { inner: { outcome: "half", nearEdge: false }, edge: { outcome: "none", nearEdge: true } });
          await waitUntil(() => activeDoseFor(inner, "Aggro"), 8000);
          assert.isNull(activeDoseFor(edge, "Aggro"));
        });
      });

      it("set to a proximity trigger lies armed, seen only by its owners and the GM, and goes off when a token moves within its live sensor", async function () {
        this.timeout(40000);
        const frag = { name: "Quench Mine", type: "grenade", system: { active: true, quantity: 2, dv: { d10: 3, d6: null, bonus: 6 }, area: { kind: "centered", radius: null, reduction: 2 }, armorused: "kinetic", trigger: "proximity" } };
        const posted = new Set(game.messages.contents.map(message => message.id));
        const defences = () => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));
        suppressDice3d();
        try {
          await withTempActor({ type: "character", name: "Quench Thrower", items: [frag] }, thrower => withTempActor({ type: "npc", name: "Quench Walker" }, async walker => {
            await waitUntil(() => thrower.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: walker.id, name: "Quench Walker", x: 200, y: 1400 }]);
            const weapon = grenadePreparation(thrower, thrower.items.find(item => item.name === "Quench Mine").id);
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ type: "skill", key: "athletics", name: "Athletics", rollvalue: 60, pooltype: "Vigor" }, thrower.system, thrower, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "proximity", proximityRadius: 2, placedArea: JSON.stringify({ kind: "circle", origin: { x: 950, y: 1450 }, radius: 0, from: { x: 250, y: 1450 } }) } }, weapon, "grenade");
            restoreDice();
            const card = game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", "taskCard")).at(-1);
            await scatterBlast(card, { rollDice: async () => ({ direction: 100, metres: 0 }) });
            const armed = part => scene.regions.find(region => region.getFlag("eclipsephase", AREA_FLAG)?.messageId === card.id && region.getFlag("eclipsephase", AREA_FLAG).part === part);
            await waitUntil(() => armed("sensor"), 10000);

            assert.strictEqual(armed("marker").visibility, CONST.REGION_VISIBILITY.OBSERVER, "only observers see the mark");
            assert.strictEqual(armed("marker").ownership.default, trapOwnership(thrower).default, "others see it as Show Traps allows");
            await token.update({ x: 900, y: 1400 });
            await new Promise(resolve => setTimeout(resolve, 1000));
            assert.isOk(armed("marker"), "a sensor that is not live yet does not set it off");

            await token.update({ x: 200, y: 1400 });
            await armed("sensor").update({ color: TARGET_COLOR, [`flags.eclipsephase.${AREA_FLAG}.live`]: true });
            await token.update({ x: 1000, y: 1400 });
            await waitUntil(() => defences().length === 1, 10000);
            assert.isUndefined(armed("marker"), "the mark is gone once it went off");
            assert.strictEqual(defences()[0].getFlag("eclipsephase", "attackDefence").entries[0].uuid, token.actor.uuid);

            await clearAreas(flag => flag.messageId === card.id, scene);
            await token.delete();
          }));
        } finally {
          restoreDice3d();
          restoreDice();
          const mine = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (mine.length) await ChatMessage.deleteDocuments(mine);
        }
      });

      it("a proximity sensor of a combat comes live when the combat reaches its round, while the GM looks at another scene", async function () {
        this.timeout(40000);
        let combat = null;
        let other = null;
        let sensorId = null;
        await withTempActor({ type: "npc", name: "Quench Fighter" }, async fighter => {
          const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: fighter.id, actorLink: true, name: fighter.name, x: 200, y: 200 }]);
          try {
            combat = await Combat.create({ scene: scene.id });
            await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: fighter.id }]);
            await combat.startCombat();
            const [sensor] = await scene.createEmbeddedDocuments("Region", [{
              name: "Quench Sensor",
              shapes: [{ type: "rectangle", x: 2000, y: 2000, width: 300, height: 300 }],
              flags: { eclipsephase: { [AREA_FLAG]: { attackId: "quench-sensor", armed: true, part: "sensor", combatId: combat.id, round: combat.round + 1, live: false } } }
            }]);
            sensorId = sensor.id;
            other = await Scene.create({ ...SCENE, name: "Quench Elsewhere" });
            await other.view();
            await waitUntil(() => canvas.ready && canvas.scene?.id === other.id, 15000);

            await combat.nextRound();
            await waitUntil(() => scene.regions.get(sensorId)?.getFlag("eclipsephase", AREA_FLAG)?.live === true, 10000);

            assert.isTrue(scene.regions.get(sensorId).getFlag("eclipsephase", AREA_FLAG).live);
          } finally {
            if (combat) await combat.delete();
            await scene.view();
            await waitUntil(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
            if (other) await other.delete();
            if (sensorId && scene.regions.get(sensorId)) await scene.deleteEmbeddedDocuments("Region", [sensorId]);
            if (scene.tokens.get(token.id)) await token.delete();
          }
        });
      });
    });

    describe("Ego Sense around the async", function () {
      it("reaches the living bodies within 10 metres through the wall; the GM's card rolls them privately, and a card of the async's own, seen like its private roll, counts those it found", async function () {
        this.timeout(40000);
        const pack = game.packs.get("eclipsephase.psi-sleights");
        const ego = (await pack.getDocument(pack.index.find(entry => entry.name === "Ego Sense")._id)).toObject();
        delete ego._id;
        const player = game.users.find(user => !user.isGM);
        const posted = new Set(game.messages.contents.map(message => message.id));
        const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
        const body = (name, ownership = {}) => ({ type: "character", name, ownership, system: { aptitudes: { wil: { value: 15 } } } });
        let tokens = [];
        suppressDice3d();
        try {
          await withTempActor({ type: "goon", name: "Quench Async", ownership: player ? { [player.id]: 3 } : {}, system: { aptitudes: { wil: { value: 20 } } }, items: [ego] }, caster => withTempActor(body("Quench Behind"), behind => withTempActor(body("Quench Far"), far => withTempActor(body("Quench Ana", player ? { [player.id]: 3 } : {}), async ana => {
            await waitUntil(() => [behind, far, ana].every(actor => actor.getFlag("eclipsephase", "defaultMorphAdded")), 5000);
            tokens = await scene.createEmbeddedDocuments("Token", [
              { actorId: caster.id, actorLink: true, name: caster.name, x: 1300, y: 1400 },
              { actorId: behind.id, actorLink: true, name: behind.name, x: 1600, y: 1400 },
              { actorId: ana.id, actorLink: true, name: ana.name, x: 1300, y: 1700 },
              { actorId: far.id, actorLink: true, name: far.name, x: 2900, y: 1400 }
            ]);
            const ids = tokens.map(token => token.id);
            await waitUntil(() => canvas.tokens.placeables.filter(placeable => ids.includes(placeable.document.id)).length === 4, 5000);

            seedDice([uniformForFace(50, 100)]);
            await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Ego Sense").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "private", usePool: "", globalMod: 0 } }, null, "psiSleight");
            const card = () => game.messages.get(mine("taskCard").find(message => message.getFlag("eclipsephase", "roll")?.targetedAttack).id);
            const sense = () => mine("psiSense")[0];
            await waitUntil(() => sense() && mine("attackDefence").length === (player ? 2 : 1), 10000);

            const secret = mine("attackDefence").find(message => message.getFlag("eclipsephase", "attackDefence").secret);
            const names = message => message.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name);
            assert.deepEqual(names(secret), player ? ["Quench Behind"] : ["Quench Behind", "Quench Ana"], "behind the wall, and not the far one");
            assert.isTrue(secret.whisper.length > 0 && secret.whisper.every(id => game.users.get(id)?.isGM), "only the GM sees the collective card");
            if (player) assert.deepEqual(names(mine("attackDefence").find(message => message !== secret)), ["Quench Ana"]);
            assert.include(sense().content, game.i18n.localize("ep2e.chat.attack.sweepPending"));
            assert.include(sense().content, "Ego Sense");
            assert.sameMembers(sense().whisper, card().whisper, "the sense's card is seen like the roll");
            if (player) assert.include(sense().whisper, player.id, "a private roll reaches the async's player");
            assert.notInclude(card().content, "Quench Behind");
            assert.notInclude(card().content, game.i18n.localize("ep2e.chat.attack.sweepPending"));

            const rolled = new Set(game.messages.contents.map(message => message.id));
            seedDice([uniformForFace(95, 100), uniformForFace(95, 100)]);
            await rollRemainingDefences(secret);
            await waitUntil(() => Number.isFinite(sense().getFlag("eclipsephase", "psiSense").count), 10000);
            const rolls = game.messages.contents.filter(message => !rolled.has(message.id) && message.getFlag("eclipsephase", "roll")?.attackDefence);

            const count = names(secret).length;
            assert.strictEqual(sense().getFlag("eclipsephase", "psiSense").count, count);
            assert.include(sense().content, game.i18n.format("ep2e.chat.attack.sweepFound", { name: "Quench Async", count }));
            assert.isTrue(rolls.length === count && rolls.every(message => message.whisper.length > 0 && message.whisper.every(id => game.users.get(id)?.isGM)), "the bodies' WIL Checks are private to the GM");
            const attackId = card().getFlag("eclipsephase", "roll").targetedAttack.id;
            await waitUntil(() => sensedBodies(caster, attackId).length === count, 8000);
            assert.includeMembers(sensedBodies(caster, attackId).map(entry => entry.uuid), [behind.uuid]);
            assert.notInclude(sensedBodies(caster, attackId).map(entry => entry.uuid), far.uuid);
          }))));
        } finally {
          restoreDice3d();
          restoreDice();
          const left = tokens.map(token => token.id).filter(id => scene.tokens.has(id));
          if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
          const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (all.length) await ChatMessage.deleteDocuments(all);
        }
      });

      it("waits while a pool point could still change the roll: the card offers to accept it, and the cards come once it is accepted", async function () {
        this.timeout(40000);
        const pack = game.packs.get("eclipsephase.psi-sleights");
        const ego = (await pack.getDocument(pack.index.find(entry => entry.name === "Ego Sense")._id)).toObject();
        delete ego._id;
        const posted = new Set(game.messages.contents.map(message => message.id));
        const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
        let tokens = [];
        suppressDice3d();
        try {
          await withTempActor({ type: "goon", name: "Quench Async", system: { aptitudes: { wil: { value: 20 } }, threatLevel: { current: 2 } }, items: [ego] }, caster => withTempActor({ type: "character", name: "Quench Near", system: { aptitudes: { wil: { value: 15 } } } }, async near => {
            await waitUntil(() => near.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            tokens = await scene.createEmbeddedDocuments("Token", [
              { actorId: caster.id, actorLink: true, name: caster.name, x: 1300, y: 1400 },
              { actorId: near.id, actorLink: true, name: near.name, x: 1300, y: 1700 }
            ]);
            const ids = tokens.map(token => token.id);
            await waitUntil(() => canvas.tokens.placeables.filter(placeable => ids.includes(placeable.document.id)).length === 2, 5000);

            seedDice([uniformForFace(41, 100)]);
            await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Ego Sense").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
            const card = () => game.messages.get(mine("taskCard").find(message => message.getFlag("eclipsephase", "roll")?.targetedAttack).id);
            await waitUntil(() => card(), 8000);
            await new Promise(resolve => setTimeout(resolve, 500));

            assert.isTrue(card().getFlag("eclipsephase", "taskCard").data.alternatives.options.available, "a pool point could still change it");
            assert.include(card().content, "acceptResult");
            assert.lengthOf(mine("psiSense"), 0, "no sense card yet");
            assert.lengthOf(mine("attackDefence"), 0, "no defence card yet");

            await acceptSweep(card());
            await waitUntil(() => mine("psiSense").length === 1 && mine("attackDefence").length === 1, 8000);
            assert.notInclude(card().content, "acceptResult");
            assert.strictEqual(mine("psiSense")[0].speaker.alias, game.i18n.localize("ep2e.chat.defence.severalTargets"));
          }));
        } finally {
          restoreDice3d();
          restoreDice();
          const left = tokens.map(token => token.id).filter(id => scene.tokens.has(id));
          if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
          const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (all.length) await ChatMessage.deleteDocuments(all);
        }
      });

      it("tests a body that comes within reach while the sense lasts on a card of its own, once, and counts it with the rest", async function () {
        this.timeout(40000);
        const pack = game.packs.get("eclipsephase.psi-sleights");
        const ego = (await pack.getDocument(pack.index.find(entry => entry.name === "Ego Sense")._id)).toObject();
        delete ego._id;
        const posted = new Set(game.messages.contents.map(message => message.id));
        const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
        const names = message => message.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name);
        const body = name => ({ type: "character", name, system: { aptitudes: { wil: { value: 15 } } } });
        let tokens = [];
        suppressDice3d();
        try {
          await withTempActor({ type: "goon", name: "Quench Async", system: { aptitudes: { wil: { value: 20 } } }, items: [ego] }, caster => withTempActor(body("Quench Near"), near => withTempActor(body("Quench Late"), async late => {
            await waitUntil(() => [near, late].every(actor => actor.getFlag("eclipsephase", "defaultMorphAdded")), 5000);
            tokens = await scene.createEmbeddedDocuments("Token", [
              { actorId: caster.id, actorLink: true, name: caster.name, x: 1300, y: 1400 },
              { actorId: near.id, actorLink: true, name: near.name, x: 1300, y: 1700 },
              { actorId: late.id, actorLink: true, name: late.name, x: 100, y: 2900 }
            ]);
            const ids = tokens.map(token => token.id);
            await waitUntil(() => canvas.tokens.placeables.filter(placeable => ids.includes(placeable.document.id)).length === 3, 5000);
            // The newcomer stays on the async's side of the wall: a token moved by an update stops at walls.
            const lateToken = scene.tokens.find(token => ids.includes(token.id) && token.actor?.id === late.id);

            seedDice([uniformForFace(50, 100)]);
            await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Ego Sense").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
            await waitUntil(() => mine("psiSense").length === 1 && mine("attackDefence").length === 1, 10000);
            assert.deepEqual(names(mine("attackDefence")[0]), ["Quench Near"], "only the body within reach at first");

            const swept = () => Array.from(caster.effects).map(effect => effect.getFlag("eclipsephase", SWEPT_FLAG)).find(Boolean);
            const state = () => ({ late: [lateToken.x, lateToken.y], tested: swept()?.tested ?? null, sweep: swept()?.attack?.sweep ?? null, activeGM: isActiveGM(), cards: mine("attackDefence").length, effects: Array.from(caster.effects).map(effect => [effect.name, effect.disabled, !!effect.getFlag("eclipsephase", SWEPT_FLAG)]), on: scene.tokens.map(token => [token.name, token._source.x, token._source.y, token.actor?.uuid]) });
            assert.deepEqual(swept()?.tested, [near.uuid], "the sense remembers whom it tested");
            const errors = [];
            const logged = console.error;
            console.error = (...parts) => { errors.push(parts.map(part => part?.stack ?? String(part)).join(" ")); logged(...parts); };
            try {
              await lateToken.update({ x: 1300, y: 1100 });
              await waitUntil(() => mine("attackDefence").length === 2, 8000, state);
            } catch (error) {
              const direct = await Promise.race([sweepNewcomers(scene), new Promise(resolve => setTimeout(() => resolve("no answer"), 3000))]);
              throw new Error(`${error.message} - asked directly: ${JSON.stringify(direct)}, then ${JSON.stringify(state())}, errors: ${JSON.stringify(errors)}`);
            } finally {
              console.error = logged;
            }
            const newcomer = mine("attackDefence").find(message => names(message).includes("Quench Late"));
            assert.deepEqual(names(newcomer), ["Quench Late"], "the newcomer on a card of its own");
            assert.isTrue(newcomer.getFlag("eclipsephase", "attackDefence").secret, "which only the GM sees");

            await lateToken.update({ x: 100, y: 2900 });
            await lateToken.update({ x: 1300, y: 1100 });
            await new Promise(resolve => setTimeout(resolve, 1500));
            assert.lengthOf(mine("attackDefence"), 2, "coming back brings no second test");

            const sense = () => mine("psiSense")[0];
            seedDice([uniformForFace(95, 100)]);
            await rollRemainingDefences(mine("attackDefence").find(message => message !== newcomer));
            seedDice([uniformForFace(95, 100)]);
            await rollRemainingDefences(game.messages.get(newcomer.id));
            await waitUntil(() => sense().getFlag("eclipsephase", "psiSense").count === 2, 10000);
            const attackId = newcomer.getFlag("eclipsephase", "attackDefence").attack.id;
            await waitUntil(() => sensedBodies(caster, attackId).length === 2, 8000);
            assert.sameMembers(sensedBodies(caster, attackId).map(entry => entry.uuid), [near.uuid, late.uuid], "the sense found both");
          })));
        } finally {
          restoreDice3d();
          restoreDice();
          const left = tokens.map(token => token.id).filter(id => scene.tokens.has(id));
          if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
          const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (all.length) await ChatMessage.deleteDocuments(all);
        }
      });
    });

    describe("a sleight that works as a field around the async", function () {
      const landed = actor => Array.from(actor.effects).find(effect => effect.getFlag("eclipsephase", "sleight")?.inField);
      const jam = actor => Number(actor.system.mods.psiRangedMod) || 0;
      const body = name => ({ type: "character", name, system: { aptitudes: { wil: { value: 15 } } } });

      /**
       * An async with compendium items on the scratch scene, a body 3 metres south of it and one far
       * off on the same side of the wall. The tokens and every message go afterwards.
       * @param {String[]} names - The sleights and traits the async carries
       * @param {Function} fn - fn({ caster, near, late, nearToken, lateToken, mine, use })
       * @returns {Promise<void>} Resolves once checked and cleaned up
       */
      async function aroundAsync(names, fn) {
        const items = [];
        for (const [packName, name] of names) {
          const pack = game.packs.get(`eclipsephase.${packName}`);
          const item = (await pack.getDocument(pack.index.find(entry => entry.name === name)._id)).toObject();
          delete item._id;
          items.push(item);
        }
        const posted = new Set(game.messages.contents.map(message => message.id));
        const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
        let tokens = [];
        suppressDice3d();
        try {
          await withTempActor({ type: "goon", name: "Quench Async", system: { aptitudes: { wil: { value: 20 } } }, items }, caster => withTempActor(body("Quench Near"), near => withTempActor(body("Quench Late"), async late => {
            await waitUntil(() => [near, late].every(actor => actor.getFlag("eclipsephase", "defaultMorphAdded")), 5000);
            tokens = await scene.createEmbeddedDocuments("Token", [
              { actorId: caster.id, actorLink: true, name: caster.name, x: 1300, y: 1400 },
              { actorId: near.id, actorLink: true, name: near.name, x: 1300, y: 1700 },
              { actorId: late.id, actorLink: true, name: late.name, x: 100, y: 2900 }
            ]);
            const ids = tokens.map(token => token.id);
            await waitUntil(() => canvas.tokens.placeables.filter(placeable => ids.includes(placeable.document.id)).length === 3, 5000);
            const use = async name => {
              seedDice([uniformForFace(50, 100)]);
              await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === name).id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
            };
            const tokenOf = actor => scene.tokens.find(token => ids.includes(token.id) && token.actor?.id === actor.id);
            await fn({ caster, near, late, nearToken: tokenOf(near), lateToken: tokenOf(late), mine, use });
          })));
        } finally {
          restoreDice3d();
          restoreDice();
          const left = tokens.map(token => token.id).filter(id => scene.tokens.has(id));
          if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
          const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (all.length) await ChatMessage.deleteDocuments(all);
        }
      }

      it("the compendium's Static jams whoever stands inside without a test, a newcomer as it walks in, nobody outside, and nobody once it is let go", async function () {
        this.timeout(40000);
        await aroundAsync([["psi-sleights", "Static"]], async ({ caster, near, late, nearToken, lateToken, mine, use }) => {
          await use("Static");
          await waitUntil(() => jam(near) === -30 && jam(caster) === -30, 10000);
          assert.strictEqual(jam(late), 0, "the one far off is not reached");
          assert.lengthOf(mine("attackDefence"), 0, "nobody resists Static");
          assert.isUndefined(landed(caster), "the async's own effect is the field itself");
          assert.deepEqual(Array.from(caster.effects).map(effect => effect.getFlag("eclipsephase", FIELD_FLAG)?.tested).find(Boolean), [near.uuid]);

          await lateToken.update({ x: 1300, y: 1100 });
          await waitUntil(() => jam(late) === -30, 8000);

          const first = landed(near).id;
          await nearToken.update({ x: 100, y: 2900 });
          await waitUntil(() => landed(near)?.disabled === true && jam(near) === 0, 8000);
          await nearToken.update({ x: 1300, y: 1700 });
          await waitUntil(() => landed(near)?.disabled === false && jam(near) === -30, 8000);
          assert.strictEqual(landed(near).id, first, "coming back switches the same effect on again");
          assert.lengthOf(mine("attackDefence"), 0);

          assert.strictEqual(await endSustaining(caster, { itemId: caster.items.find(item => item.name === "Static").id }), 1);
          await waitUntil(() => !landed(near) && !landed(late) && jam(caster) === 0, 8000);
        });
      });

      it("the compendium's Basilisk Aura has a body inside resist once: who loses is incapacitated while inside, and coming back brings no second test", async function () {
        this.timeout(40000);
        await aroundAsync([["traits", "Exsurgent"], ["psi-sleights", "Basilisk Aura"]], async ({ caster, near, late, nearToken, mine, use }) => {
          const names = message => message.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name);
          await use("Basilisk Aura");
          await waitUntil(() => mine("attackDefence").length === 1, 10000);
          assert.deepEqual(names(mine("attackDefence")[0]), ["Quench Near"], "only the body inside resists");
          assert.isFalse(near.statuses.has("incapacitated"), "nothing lands before the test");
          assert.isFalse(caster.statuses.has("incapacitated"), "the aura does not strike its exsurgent");

          await yieldDefence(mine("attackDefence")[0], near.uuid);
          await waitUntil(() => near.statuses.has("incapacitated"), 8000);

          await nearToken.update({ x: 100, y: 2600 });
          await waitUntil(() => landed(near)?.disabled === true && !near.statuses.has("incapacitated"), 8000);
          await nearToken.update({ x: 1300, y: 1700 });
          await waitUntil(() => near.statuses.has("incapacitated"), 8000);
          assert.lengthOf(mine("attackDefence"), 1, "one test per body and casting");
          assert.isUndefined(landed(late));

          assert.strictEqual(await endSustaining(caster, { itemId: caster.items.find(item => item.name === "Basilisk Aura").id }), 1);
          await waitUntil(() => !landed(near), 8000);
        });
      });
    });

    describe("a sleight that gives control over its target", function () {
      const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

      /**
       * An async with the compendium's Animal Control that a player owns - one of the world's, or a
       * temporary one. The tokens placed through it, every message and that player go afterwards.
       * @param {Function} fn - fn({ caster, player, place, land, card, release })
       * @returns {Promise<void>} Resolves once checked and cleaned up
       */
      async function withTamer(fn) {
        const pack = game.packs.get("eclipsephase.psi-sleights");
        const sleight = (await pack.getDocument(pack.index.find(entry => entry.name === "Animal Control")._id)).toObject();
        delete sleight._id;
        const existing = game.users.find(user => !user.isGM);
        const player = existing ?? await User.create({ name: "Quench Player", role: CONST.USER_ROLES.PLAYER });
        const posted = new Set(game.messages.contents.map(message => message.id));
        const mine = key => game.messages.contents.filter(message => !posted.has(message.id) && message.getFlag("eclipsephase", key));
        const tokens = [];
        suppressDice3d();
        try {
          await withTempActor({ type: "goon", name: "Quench Async", ownership: { default: 0, [player.id]: OWNER }, system: { aptitudes: { wil: { value: 20 } } }, items: [sleight] }, async caster => {
            await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
            const itemId = caster.items.find(item => item.name === "Animal Control").id;
            const place = async data => {
              const made = await scene.createEmbeddedDocuments("Token", data);
              tokens.push(...made.map(token => token.id));
              return data.map(entry => scene.tokens.find(token => tokens.includes(token.id) && token.name === entry.name));
            };
            const land = async target => {
              const before = mine("attackDefence").length;
              seedDice([uniformForFace(50, 100)]);
              await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: itemId, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, preTargets: target.uuid } }, null, "psiSleight");
              await waitUntil(() => mine("attackDefence").length === before + 1, 8000);
              await yieldDefence(mine("attackDefence").at(-1), target.uuid);
              await waitUntil(() => target.testUserPermission(player, "OWNER"), 8000);
            };
            const card = target => {
              const told = game.i18n.format("ep2e.psi.control.given", { sleight: "Animal Control", target: target.name, async: caster.name });
              return game.messages.contents.find(message => !posted.has(message.id) && message.content.includes(told));
            };
            const release = () => endSustaining(caster, { itemId });
            await fn({ caster, player, place, land, card, release });
          });
        } finally {
          restoreDice3d();
          restoreDice();
          const left = tokens.filter(id => scene.tokens.has(id));
          if (left.length) await scene.deleteEmbeddedDocuments("Token", left);
          const all = game.messages.contents.filter(message => !posted.has(message.id)).map(message => message.id);
          if (all.length) await ChatMessage.deleteDocuments(all);
          if (!existing) await player.delete();
        }
      }

      const handedOver = actor => Array.from(actor.effects).find(effect => effect.getFlag("eclipsephase", CONTROL_FLAG));

      it("the compendium's Animal Control hands one unlinked token to the async's player and takes it back, leaving its twin and their world actor alone; the token follows its world actor's ownership afterwards", async function () {
        this.timeout(40000);
        await withTamer(({ caster, player, place, land, card, release }) => withTempActor({ type: "goon", name: "Quench Dog", system: { aptitudes: { wil: { value: 10 } } } }, async dog => {
          await waitUntil(() => dog.getFlag("eclipsephase", "defaultMorphAdded"), 5000);
          const [taken, twin] = await place([
            { actorId: dog.id, actorLink: false, name: "Quench Dog A", x: 1300, y: 1700 },
            { actorId: dog.id, actorLink: false, name: "Quench Dog B", x: 1300, y: 2000 }
          ]);
          assert.isFalse(taken.actor.testUserPermission(player, "OWNER"), "the player owns no dog to begin with");
          assert.isNotOk(taken.delta._source.ownership, "an unlinked token starts without ownership of its own");

          await land(taken.actor);
          assert.strictEqual(handedOver(taken.actor).getFlag("eclipsephase", CONTROL_FLAG), caster.uuid);
          assert.isTrue(taken.testUserPermission(player, "OWNER"), "the token goes with its actor");
          assert.strictEqual(taken.delta.getUserLevel(player), OWNER, "as the server judges it");
          assert.isFalse(twin.actor.testUserPermission(player, "OWNER"), "the twin stays the GM's");
          assert.isFalse(dog.testUserPermission(player, "OWNER"), "and so does their world actor");
          assert.isTrue(taken.actor.getFlag("eclipsephase", CONTROLLED_FLAG).mirrors);
          await waitUntil(() => card(taken.actor), 8000);
          assert.include(card(taken.actor).whisper, player.id);

          assert.strictEqual(await release(), 1);
          await waitUntil(() => !handedOver(taken.actor), 8000);
          await waitUntil(() => !taken.actor.testUserPermission(player, "OWNER"), 8000);
          assert.deepEqual(taken.delta._source.ownership, dog.ownership, "the token keeps a copy of its world actor's ownership");
          assert.strictEqual(taken.delta.getUserLevel(player), dog.getUserLevel(player), "as the server judges it");

          await dog.update({ [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
          await waitUntil(() => taken.delta._source.ownership[player.id] === CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER, 8000);
          assert.isTrue(taken.actor.testUserPermission(player, "OBSERVER"), "the copy follows the world actor");
          assert.isTrue(twin.actor.testUserPermission(player, "OBSERVER"), "as the untouched twin does by itself");
          return null;
        }));
      });

      it("a linked token's actor is handed over as a whole, and the player ends with exactly what it had before: nothing, or its earlier level", async function () {
        this.timeout(40000);
        const OBSERVER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
        await withTamer(({ player, place, land, release }) => withTempActor({ type: "goon", name: "Quench Cat" }, cat => withTempActor({ type: "goon", name: "Quench Owl", ownership: { default: 0, [player.id]: OBSERVER } }, async owl => {
          await waitUntil(() => [cat, owl].every(actor => actor.getFlag("eclipsephase", "defaultMorphAdded")), 5000);
          await place([
            { actorId: cat.id, actorLink: true, name: "Quench Cat", x: 1300, y: 1700 },
            { actorId: owl.id, actorLink: true, name: "Quench Owl", x: 1300, y: 2000 }
          ]);
          const before = foundry.utils.deepClone(cat.ownership);

          await land(cat);
          assert.deepEqual(cat.getFlag("eclipsephase", CONTROLLED_FLAG), { users: { [player.id]: null } });
          assert.strictEqual(await release(), 1);
          await waitUntil(() => !handedOver(cat) && !cat.testUserPermission(player, "OWNER"), 8000);
          await waitUntil(() => !cat.getFlag("eclipsephase", CONTROLLED_FLAG), 8000);
          assert.deepEqual(cat.ownership, before, "the player's entry is gone again");

          await land(owl);
          assert.deepEqual(owl.getFlag("eclipsephase", CONTROLLED_FLAG), { users: { [player.id]: OBSERVER } });
          assert.strictEqual(await release(), 1);
          await waitUntil(() => !handedOver(owl) && !owl.testUserPermission(player, "OWNER"), 8000);
          assert.strictEqual(owl.ownership[player.id], OBSERVER, "the player is an observer again");
          return null;
        })));
      });
    });
  }, { displayName: "Eclipse Phase: Areas" });
}
