import { makeActor, makeActorFromFixture, makeUnlinkedToken, fixtureNames, registerSystemPacks } from "../setup/factories.js";

// The version of the last migration step: what a world is stamped with once it has climbed the whole
// ladder. A release that changes no data keeps it, so it can lag behind the system's own version.
const LATEST_MIGRATION = "2.9.0.19";
// The step before the inventory one.
const CONDITIONS = "2.9.0.1";
// The step before the question about existing characters' sight.
const SENSES = "2.9.0.4";
// The one notice a world below 2.9 gets for 2.9 and 3.0.
const NOTICE = "notice:2.9+3.0";
// What every world below 2.9 sees, whatever its data: that notice and its closing dialog.
const ONLY_THE_NOTICE = [NOTICE, "ep2e.migration.done"];
// What a world past the 3.0 notice sees when steps are left to run: the closing dialog alone.
const ONLY_THE_CLOSING = ["ep2e.migration.done"];


// module/eclipsephase.js pulls in the canvas/token classes at import time, which need a little more
// of Foundry's canvas API stubbed than the rest of the suite needs.
foundry.canvas = {
  layers: { PlaceablesLayer: class PlaceablesLayer {} },
  placeables: { Token: class Token {} }
};
foundry.documents.TokenDocument = class TokenDocument {};
CONFIG.Canvas = { layers: {} };
CONFIG.SceneNavigation = {};
CONFIG.Token = { rulerClass: class TokenRulerBase {} };

/**
 * The system's own "ready" hook that walks the migration ladder.
 * @returns {Function} The hook callback
 */
function findMigrationReadyHook() {
  return global.__ep.hookHandlers.get("ready").find(fn => fn.toString().includes("migrationVersion"));
}

/**
 * Runs the migration ladder against a world last migrated at the given version, recording which
 * migration dialogs it renders and what copy each was given.
 * @param {String} from - The world's stored migrationVersion
 * @param {Object} [answer] - What every dialog answers; by default the offer to migrate is accepted
 * @param {Object} [options] - activeGM: false to run it on a GM who is not the active one
 * @returns {Promise<Object[]>} One entry per dialog, with its copy key and any extra block
 */
async function runLadderFrom(from, answer = { start: true }, { activeGM = true } = {}) {
  global.__ep.setSetting("eclipsephase", "migrationVersion", from);
  game.users.activeGM = { id: activeGM ? game.user.id : "other-gm" };

  const rendered = [];
  const realRender = foundry.applications.handlebars.renderTemplate;
  foundry.applications.handlebars.renderTemplate = async (template, data = {}) => {
    if (String(template).includes("migration-dialog")) rendered.push({ copy: data.messageCopy, extra: data.messageCopyExtra });
    if (String(template).includes("migration-notice")) rendered.push({ copy: `notice:${(data.versions ?? [data.version]).join("+")}`, extra: data.extra || undefined });
    return realRender(template, data);
  };

  const realWait = foundry.applications.api.DialogV2.wait;
  foundry.applications.api.DialogV2.wait = async () => ({ ...answer });
  try {
    await findMigrationReadyHook()();
  } finally {
    foundry.applications.handlebars.renderTemplate = realRender;
    foundry.applications.api.DialogV2.wait = realWait;
  }
  return rendered;
}

beforeAll(async () => {
  await import("../../module/eclipsephase.js");
});

describe("who migrates", () => {
  test("a GM who is not the active GM leaves the world as it is", async () => {
    const rendered = await runLadderFrom("2.5", { start: true }, { activeGM: false });

    expect(rendered).toEqual([]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual("2.5");
  });
});

describe("the migration ladder's closing dialog", () => {
  test("a world coming from the last released version is told it is done once per migration", async () => {
    const rendered = await runLadderFrom("2.1.5");
    const done = rendered.filter(entry => entry.copy === "ep2e.migration.done");

    expect(done).toHaveLength(2);
  });

  test("it still ends up stamped at the latest migration", async () => {
    await runLadderFrom("2.1.5");
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a world with nothing to migrate still gets the 2.9 notice and nothing else", async () => {
    const rendered = await runLadderFrom("2.5");
    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
  });

  test("a new world gets no notice; one already on 2.9 gets the 3.0 notice and the closing dialog, and is then done", async () => {
    expect((await runLadderFrom("newInstall")).map(entry => entry.copy).filter(copy => copy.startsWith("notice:"))).toEqual([]);
    expect((await runLadderFrom("2.9")).map(entry => entry.copy)).toEqual(["notice:3.0", "ep2e.migration.done"]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
    expect(await runLadderFrom(LATEST_MIGRATION)).toEqual([]);
  });
});

describe("2.2 and 2.3 arrive as part of 2.5", () => {
  /**
   * The copy keys of the dialogs a run offered, ignoring the closing "all set" one.
   * @param {Object[]} rendered - What runLadderFrom reported
   * @returns {Object[]} The offer dialogs
   */
  function offers(rendered) {
    return rendered.filter(entry => entry.copy !== "ep2e.migration.done");
  }

  test("a world from the last released version is offered 2.5 and 2.9 and nothing else", async () => {
    const rendered = await runLadderFrom("2.1.5");

    expect(offers(rendered).map(entry => entry.copy)).toEqual(["ep2e.migration.25", NOTICE]);
  });

  test("that one migration is not the retired 2.3 notice", async () => {
    const rendered = await runLadderFrom("2.1.5");

    expect(rendered.some(entry => entry.copy === "ep2e.migration.23")).toBe(false);
  });

  test("a world off the released line is never silently stamped, whatever the Ki gate says", async () => {
    const rendered = await runLadderFrom("2.1.5");

    expect(offers(rendered)).toHaveLength(2);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a world with no Ki data is offered the notice without the Ki block", async () => {
    const rendered = await runLadderFrom("2.1.5");

    expect(offers(rendered)[0].extra).toBeUndefined();
  });

  test("a world already on 2.3 with nothing to move only gets the 2.9 notice", async () => {
    const rendered = await runLadderFrom("2.3");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });
});

describe("the 2.7 drug schema", () => {
  /**
   * Puts a world item into the world for the length of one test.
   * @param {Object} data - The item source data
   * @returns {Item} The item, already registered
   */
  function worldItem(data) {
    const item = new CONFIG.Item.documentClass(data);
    game.items.set(item.id, item);
    return item;
  }

  test("a world holding a drug from before the schema is offered the notice", async () => {
    const drug = worldItem({ name: "Grin", type: "drug", system: { duration: "3 hours" } });

    try {
      const rendered = await runLadderFrom("2.5");
      expect(rendered.map(entry => entry.copy)).toContain("notice:2.7");
    } finally {
      game.items.delete(drug.id);
    }
  });

  test("running it rewrites that drug's duration into a span and gives it an untouched pack", async () => {
    const drug = worldItem({ name: "Grin", type: "drug", system: { duration: "3 hours" } });

    try {
      await runLadderFrom("2.5");
      expect(drug.system.duration).toEqual({ value: 3, units: "hours" });
      expect(drug.system.usagesUsed).toEqual(0);
      expect(drug.system.usagesMax).toEqual(5);
    } finally {
      game.items.delete(drug.id);
    }
  });

  test("a drug from the old fine-grained categories becomes a drug or a toxin", async () => {
    const toxin = worldItem({ name: "BTX2", type: "drug", system: { duration: "1 hour", category: "toxins" } });
    const drug = worldItem({ name: "Grin", type: "drug", system: { duration: "3 hours", category: "combat" } });

    try {
      await runLadderFrom("2.5");
      expect(toxin._source.system.category).toEqual("toxin");
      expect(drug._source.system.category).toEqual("drug");
    } finally {
      game.items.delete(toxin.id);
      game.items.delete(drug.id);
    }
  });

  test("a drug whose duration never ended on its own is left open-ended rather than refused", async () => {
    const drug = worldItem({ name: "Retcon", type: "drug", system: { duration: "Permanent" } });

    try {
      await runLadderFrom("2.5");
      expect(drug.system.duration).toEqual({ value: null, units: "" });
    } finally {
      game.items.delete(drug.id);
    }
  });

  test("a world whose drugs are already current only gets the 2.9 notice", async () => {
    const drug = worldItem({
      name: "Grin",
      type: "drug",
      system: { duration: { value: 3, units: "hours" }, usagesUsed: 0, usagesMax: 5 }
    });

    try {
      const rendered = await runLadderFrom("2.5");
      expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
    } finally {
      game.items.delete(drug.id);
    }
  });
});

describe("the 2.7 blueprint backfill", () => {
  const GRIN_BLUEPRINT = {
    _id: "Bxx64DyBJ7XYb89n",
    name: "Grin",
    transfer: true,
    system: { changes: [{ key: "system.mods.woundMod", value: -1, type: "add" }] },
    _stats: { coreVersion: "14.356" }
  };
  const CURRENT = { duration: { value: 3, units: "hours" }, usagesUsed: 0, usagesMax: 5 };

  /**
   * Registers the system's drug compendium for the length of one test.
   * @param {Object[]} drugs - The compendium's drug source data
   * @returns {void}
   */
  function drugPack(drugs) {
    game.packs.set("eclipsephase.drugs-and-toxins", {
      metadata: { type: "Item", package: "eclipsephase" },
      getDocuments: async () => drugs.map(data => new CONFIG.Item.documentClass(data))
    });
  }

  /**
   * Puts a world item into the world for the length of one test.
   * @param {Object} data - The item source data
   * @returns {Item} The item, already registered
   */
  function worldItem(data) {
    const item = new CONFIG.Item.documentClass(data);
    game.items.set(item.id, item);
    return item;
  }

  beforeEach(() => {
    drugPack([
      { name: "Grin", type: "drug", system: CURRENT, effects: [GRIN_BLUEPRINT] },
      { name: "Retcon", type: "drug", system: CURRENT, effects: [] }
    ]);
  });

  afterEach(() => {
    game.packs.delete("eclipsephase.drugs-and-toxins");
    game.items.clear();
    game.actors.clear();
  });

  test("a world whose drugs are current but lack their blueprints is still offered the notice", async () => {
    worldItem({ name: "Grin", type: "drug", system: CURRENT });

    const rendered = await runLadderFrom("2.5");

    expect(rendered.map(entry => entry.copy)).toContain("notice:2.7");
  });

  test("running it gives a drug on a sheet the effects of its compendium namesake", async () => {
    const actor = makeActor({ type: "character", items: [{ _id: "grin1", name: "Grin", type: "drug", system: CURRENT }] });

    await runLadderFrom("2.5");

    const effects = Array.from(actor.items.get("grin1").effects);
    expect(effects).toHaveLength(1);
    expect(effects[0].changes).toEqual([expect.objectContaining({ key: "system.mods.woundMod", type: "add" })]);
  });

  test("a world item gets them too, and the copy is a fresh effect rather than the compendium's own", async () => {
    const drug = worldItem({ name: "Grin", type: "drug", system: { duration: "3 hours" } });

    await runLadderFrom("2.5");

    const effects = Array.from(drug.effects);
    expect(effects).toHaveLength(1);
    expect(effects[0].id).not.toEqual(GRIN_BLUEPRINT._id);
  });

  test("a drug that already carries effects of its own is left as it is", async () => {
    const homebrew = { name: "House Grin", system: { changes: [{ key: "system.mods.lucmod", value: 5, type: "add" }] } };
    const drug = worldItem({ name: "Grin", type: "drug", system: CURRENT, effects: [homebrew] });

    const rendered = await runLadderFrom("2.5");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(Array.from(drug.effects).map(effect => effect.name)).toEqual(["House Grin"]);
  });

  test("a drug whose namesake has no blueprint, or which has no namesake, asks nothing of its own", async () => {
    worldItem({ name: "Retcon", type: "drug", system: CURRENT });
    worldItem({ name: "Garage Brew", type: "drug", system: CURRENT });

    const rendered = await runLadderFrom("2.5");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a world without the drug compendium still migrates its schema", async () => {
    game.packs.delete("eclipsephase.drugs-and-toxins");
    const drug = worldItem({ name: "Grin", type: "drug", system: { duration: "3 hours" } });

    await runLadderFrom("2.5");

    expect(drug.system.duration).toEqual({ value: 3, units: "hours" });
    expect(Array.from(drug.effects)).toEqual([]);
  });
});

describe("the 2.8 armour type per weapon mode", () => {
  afterEach(() => {
    game.items.clear();
    game.actors.clear();
    game.packs.clear();
  });

  test("weapons on a sheet get their compendium namesake's armour, others the default, and set ones stay", async () => {
    registerSystemPacks();
    const actor = makeActor({ type: "character", items: [
      { _id: "frz1", name: "Freezer", type: "rangedWeapon", system: { ammoType: "spray" } },
      { _id: "own1", name: "Garage Laser", type: "rangedWeapon", system: { ammoType: "beam" } },
      { _id: "set1", name: "Torch", type: "rangedWeapon", system: { ammoType: "spray", mode1: { armorused: "kinetic" }, mode2: { armorused: "kinetic" } } }
    ] });

    const rendered = await runLadderFrom("2.7");

    expect(rendered.map(entry => entry.copy)).toContain(NOTICE);
    expect(actor.items.get("frz1")._source.system.mode1.armorused).toBe("none");
    expect(actor.items.get("own1")._source.system.mode1.armorused).toBe("energy");
    expect(actor.items.get("set1")._source.system.mode1.armorused).toBe("kinetic");
  });

  test("a world whose weapons all name their armour only gets the 2.9 notice", async () => {
    makeActor({ type: "character", items: [
      { _id: "kn1", name: "Knife", type: "ccWeapon", system: { mode1: { armorused: "kinetic" }, mode2: { armorused: "kinetic" } } }
    ] });

    const rendered = await runLadderFrom("2.7");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });
});

describe("the 2.8.5 ranges, areas and munitions", () => {
  afterEach(() => {
    game.items.clear();
    game.actors.clear();
    game.packs.clear();
  });

  test("ranges turn into metres, area texts into areas, old armour keys into the read one, and munitions get their compendium payload", async () => {
    registerSystemPacks();
    const actor = makeActor({ type: "character", items: [
      { _id: "pul1", name: "Laser Pulsar", type: "rangedWeapon", system: { ammoType: "beam", mode1: { range: "100m", armorused: "energy" }, mode2: { range: "100m (AoE 1m)", armorused: "energy" } } },
      { _id: "gre1", name: "Plasmaburst", type: "grenade", system: { areaeffect: "Centered (-2DV/m)", armorused: ["none", "none"], armorUsed: "energy" } },
      { _id: "spl1", name: "Splash", type: "ammo", system: { type: "seeker", areaeffect: "Uniform (10 m)", armorused: null, armorUsed: "none" } },
      { _id: "cap1", name: "Capsule (Kinetic)", type: "ammo", system: { type: "kinetic" } }
    ] });

    const rendered = await runLadderFrom("2.8");

    expect(rendered.map(entry => entry.copy)).toContain(NOTICE);
    const source = id => actor.items.get(id)._source.system;
    expect([source("pul1").mode1.range, source("pul1").mode2.range, source("pul1").mode2.area]).toEqual([100, 100, { kind: "uniform", radius: 1, reduction: null }]);
    expect([source("gre1").area, source("gre1").armorused]).toEqual([{ kind: "centered", radius: null, reduction: 2 }, "energy"]);
    expect([source("spl1").area.radius, source("spl1").armorused, source("spl1").payload.enabled, source("spl1").payload.vector]).toEqual([10, "none", true, "dermal"]);
    expect([source("cap1").payload.enabled, source("cap1").payload.vector]).toEqual([true, "injection"]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a payload that named its delivery names its vector instead, and the old key is gone", async () => {
    const actor = makeActor({ type: "character", items: [
      { _id: "gas1", name: "Homebrew Gas", type: "grenade", system: { armorused: "none", area: { kind: "uniform", radius: 10, reduction: null }, payload: { enabled: true, delivery: "cloud", loaded: [] } } }
    ] });

    await runLadderFrom("2.8");

    expect(actor.items.get("gas1")._source.system.payload).toEqual({ enabled: true, vector: "inhalation", loaded: [] });
  });

  test("a munition its compendium namesake has form a cloud forms one, in the namesake's colour", async () => {
    const { _ep285_weaponUpdate } = await import("../../module/common/migration.js");
    const catalogue = new Map([["grenade:Gas/Smoke", { cloud: true, cloudColor: { kind: "smoke", custom: "#ffffff" } }]]);
    const item = { type: "grenade", name: "Gas/Smoke", _source: { system: { armorused: "none", area: { kind: "uniform", radius: 10, reduction: null } } } };

    expect(_ep285_weaponUpdate(item, catalogue).update).toMatchObject({ "system.cloud": true, "system.cloudColor": { kind: "smoke", custom: "#ffffff" } });
  });

  test("a mask or suit without its seal gets it from its compendium namesake, once", async () => {
    const { _ep285_sealEffects } = await import("../../module/common/migration.js");
    const seal = { name: "Sealed", system: { changes: [{ key: "system.additionalSystems.airSealed", value: true, type: "override" }] } };
    const catalogue = new Map([["armor:Vacsuit (Light)", [seal]]]);
    const bare = { type: "armor", name: "Vacsuit (Light)", effects: [] };

    expect(_ep285_sealEffects(bare, catalogue)).toEqual([seal]);
    expect(_ep285_sealEffects({ ...bare, effects: [seal] }, catalogue)).toEqual([]);
    expect(_ep285_sealEffects({ ...bare, name: "Homebrew Suit" }, catalogue)).toEqual([]);
  });

  test("a TacNet gets its effect once, and no other item does", async () => {
    const { _ep29_tacnetEffects } = await import("../../module/common/migration.js");
    const bare = { type: "gear", name: "TacNet", effects: [] };
    const effects = _ep29_tacnetEffects(bare);

    expect(effects[0].system.changes[0]).toMatchObject({ key: "system.additionalSystems.tacnet", value: true });
    expect(_ep29_tacnetEffects({ ...bare, effects })).toEqual([]);
    expect(_ep29_tacnetEffects({ ...bare, name: "Ecto" })).toEqual([]);
    expect(_ep29_tacnetEffects({ ...bare, type: "ware" })).toEqual([]);
  });

  test("a world already at 2.8.5 runs again and gets its TacNets' effects", async () => {
    const actor = makeActor({ type: "character", items: [{ _id: "tac1", name: "TacNet", type: "gear", system: {} }] });

    const rendered = await runLadderFrom("2.8.5");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(Array.from(actor.items.get("tac1").effects).length).toBe(1);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a world that puts the migration off is not stamped past it", async () => {
    makeActor({ type: "character", items: [
      { _id: "gun1", name: "Pistol", type: "rangedWeapon", system: { mode1: { range: "30m", armorused: "kinetic" }, mode2: { armorused: "kinetic" } } }
    ] });

    await runLadderFrom("2.8", { start: false });
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual("2.8");

    await runLadderFrom("2.8.5", { start: false });
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual("2.8.5");
  });

  test("a range that cannot be read stays as written and is listed to the GM", async () => {
    const actor = makeActor({ name: "Sava", type: "character", items: [
      { _id: "thr1", name: "Throwing Knife", type: "rangedWeapon", system: { mode1: { range: "SOM", armorused: "kinetic" }, mode2: { range: "", armorused: "kinetic" } } },
      { _id: "gun1", name: "Pistol", type: "rangedWeapon", system: { mode1: { range: "30m", armorused: "kinetic" }, mode2: { armorused: "kinetic" } } }
    ] });

    await runLadderFrom("2.8");

    expect(actor.items.get("thr1")._source.system.mode1.range).toBe("SOM");
    expect(actor.items.get("thr1")._source.system.mode2.range).toBeNull();
    const notices = global.__ep.createdMessages.filter(message => String(message.content).includes("Throwing Knife"));
    expect(notices.map(message => message.content)).toEqual([expect.stringContaining("Sava: Throwing Knife (SOM)")]);
  });

  test("a world whose weapons already carry metres only gets the 2.9 notice", async () => {
    makeActor({ type: "character", items: [
      { _id: "gun1", name: "Pistol", type: "rangedWeapon", system: { mode1: { range: 30, armorused: "kinetic" }, mode2: { range: null, armorused: "kinetic" } } }
    ] });

    const rendered = await runLadderFrom("2.8");

    expect(rendered.map(entry => entry.copy)).toEqual(ONLY_THE_NOTICE);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });
});

describe("the 3.0 end of the retired way of jamming", () => {
  afterEach(() => game.actors.clear());

  // The step before this one.
  const INVENTORY = "2.9.0.2";

  /**
   * A character caught jamming the retired way: its sheet shows the drone's damage, its own is put aside.
   * @returns {Actor} The actor
   */
  function midJam() {
    return makeActor({
      type: "character",
      system: { activeMorph: "morph1", activeJam: "drone1", ego: { egoFlex: 1 }, health: { physical: { value: 6 } }, physical: { wounds: 1 }, pools: { vigor: { value: 0 } } },
      flags: { eclipsephase: { jamHealthBackup: { value: 12, wounds: 2, vigor: 2, insight: 1, moxie: 1, bodyFlexValue: 1 } } },
      effects: [{ _id: "down", name: "Prone", statuses: ["prone"], flags: { eclipsephase: { effectKey: "condition" } } }],
      items: [
        { _id: "morph1", name: "Splicer", type: "morph", system: { type: "bio", dur: 30, flex: 1 } },
        { _id: "drone1", name: "Guardian", type: "vehicle", system: { chassisType: "robot", dur: 25 } }
      ]
    });
  }

  test("brings the ego back into its own body: its damage and pools return, the drone keeps what it took and its conditions", async () => {
    const actor = midJam();

    await runLadderFrom(INVENTORY);

    expect(actor.system.activeJam).toBeFalsy();
    expect([actor.system.health.physical.value, actor.system.physical.wounds]).toEqual([12, 2]);
    expect([actor.system.pools.vigor.value, actor.system.pools.insight.value, actor.system.pools.moxie.value, actor.system.pools.flex.value]).toEqual([2, 1, 1, 2]);
    expect(actor.getFlag("eclipsephase", "jamHealthBackup")).toBeUndefined();
    expect(actor.items.get("drone1").getFlag("eclipsephase", "bodyDamage")).toEqual({ value: 6, wounds: 1 });
    expect(actor.items.get("drone1").getFlag("eclipsephase", "bodyConditions").map(data => data.statuses)).toEqual([["prone"]]);
    expect(actor.effects).toHaveLength(0);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a jam reference left without anything put aside is simply cleared", async () => {
    const actor = midJam();
    delete actor.flags.eclipsephase.jamHealthBackup;

    await runLadderFrom(INVENTORY);

    expect(actor.system.activeJam).toBeFalsy();
    expect(actor.system.health.physical.value).toBe(6);
  });

  test("runs once: a world already past it is left alone", async () => {
    const actor = midJam();

    await runLadderFrom(LATEST_MIGRATION);

    expect(actor.system.activeJam).toBe("drone1");
  });
});

describe("the 3.0 inventory on bodies", () => {
  afterEach(() => game.actors.clear());

  /**
   * A character from before the inventory: a sleeved morph, a spare one, and carried items that were
   * at hand, put away, or bound to a body that no longer exists.
   * @param {String} [type] - The actor type
   * @returns {Actor} The actor
   */
  function carrying(type = "character") {
    return makeActor({ type, system: { activeMorph: "morph1" }, items: [
      { _id: "morph1", name: "Splicer", type: "morph", system: { type: "bio" } },
      { _id: "morph2", name: "Fury", type: "morph", system: { type: "bio" } },
      { _id: "gun", name: "Pistol", type: "rangedWeapon", system: { active: true } },
      { _id: "spare", name: "Spare Pistol", type: "rangedWeapon", system: { active: false } },
      { _id: "pill", name: "Pill", type: "drug", system: { active: true, slotType: "consumable" } },
      { _id: "chip", name: "Chip", type: "gear", system: { active: true, slotType: "digital" } },
      { _id: "vest", name: "Vest", type: "armor", system: { boundTo: "morph2" } },
      { _id: "coat", name: "Coat", type: "armor", system: { boundTo: "gone" } },
      { _id: "kit", name: "Kit", type: "gear", system: { active: true, boundTo: "gone" } }
    ] });
  }

  test("what was at hand goes onto the sleeved morph, the rest into the Stash; a body that is gone leaves its items in the Stash", async () => {
    const actor = carrying();

    await runLadderFrom(CONDITIONS);

    const home = id => actor.items.get(id).system.boundTo;
    expect(["gun", "spare", "pill", "chip", "vest", "coat", "kit"].map(home)).toEqual(["morph1", "stash", "morph1", "stash", "morph2", "stash", "stash"]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("an NPC keeps its items as they are", async () => {
    const actor = carrying("npc");

    await runLadderFrom(CONDITIONS);

    expect(actor.items.get("gun").system.boundTo).toBeNull();
  });

  test("a world that puts its 2.9 migration off is not placed either", async () => {
    const actor = carrying();

    await runLadderFrom("2.8", { start: false });

    expect(actor.items.get("gun").system.boundTo).toBeNull();
  });

  test("a carried item a character gets lies on the body it names, or else in the Stash", async () => {
    const actor = carrying();
    const npc = carrying("npc");

    const [plain, foreign, placed] = await actor.createEmbeddedDocuments("Item", [
      { name: "New", type: "rangedWeapon", system: {} },
      { name: "Handed over", type: "rangedWeapon", system: { boundTo: "someoneElsesMorph" } },
      { name: "Picked", type: "rangedWeapon", system: { boundTo: "morph2" } }
    ]);
    const [npcGun] = await npc.createEmbeddedDocuments("Item", [{ name: "New", type: "rangedWeapon", system: {} }]);

    expect([plain, foreign, placed].map(item => item.system.boundTo)).toEqual(["stash", "stash", "morph2"]);
    expect(npcGun.system.boundTo).toBeNull();
  });

  test("a character brought in from a compendium has its items placed the same way", () => {
    const placed = [];
    const data = { type: "character", system: { activeMorph: "morph1" }, items: [
      { _id: "morph1", type: "morph", system: {} },
      { _id: "gun", type: "rangedWeapon", system: { active: true, boundTo: null } },
      { _id: "spare", type: "ccWeapon", system: { active: false, boundTo: null } }
    ] };
    const preCreate = global.__ep.hookHandlers.get("preCreateActor").find(fn => fn.toString().includes("carriedItemPlacements"));

    preCreate({ updateSource: update => placed.push(update) }, data, {}, game.user.id);

    expect(placed[0].items.map(item => item.system.boundTo)).toEqual([undefined, "morph1", "stash"]);
  });

  test("a new character's token sees for itself, an NPC's and a goon's do not", () => {
    const preCreate = global.__ep.hookHandlers.get("preCreateActor").find(fn => fn.toString().includes("carriedItemPlacements"));
    const sight = type => {
      const changes = [];
      preCreate({ updateSource: change => changes.push(change) }, { type }, {}, game.user.id);
      return changes[0]["prototypeToken.sight.enabled"];
    };

    expect([sight("character"), sight("npc"), sight("goon")]).toEqual([true, undefined, undefined]);
  });
});

describe("the 3.0 notice and the sight of existing characters", () => {
  afterEach(() => {
    game.actors.clear();
    delete game.scenes.contents;
  });

  /**
   * A world from before 3.0: a character, a drone that is out and an NPC, each with a token on a scene.
   * @returns {{sees: Function, scene: Object}} sees(): which prototype tokens and scene tokens see, in that order
   */
  function world() {
    const actors = [
      makeActor({ _id: "pc", type: "character" }),
      makeActor({ _id: "drone", type: "npc", flags: { eclipsephase: { drone: { owner: "Actor.pc" } } } }),
      makeActor({ _id: "guard", type: "npc" })
    ];
    const tokens = actors.map(actor => ({ id: `token-${actor.id}`, actor, sight: { enabled: false } }));
    const scene = {
      tokens: { contents: tokens },
      updateEmbeddedDocuments: async (type, updates) => updates.forEach(update => { tokens.find(token => token.id === update._id).sight.enabled = update["sight.enabled"]; })
    };
    game.scenes.contents = [scene];
    return { scene, sees: () => [actors.map(actor => !!actor.prototypeToken?.sight?.enabled), tokens.map(token => token.sight.enabled)] };
  }

  test("a world past the senses step is asked once, and closing the notice leaves it unstamped and unchanged", async () => {
    const { sees } = world();

    expect((await runLadderFrom(SENSES, { cancelled: true })).map(entry => entry.copy)).toEqual(["notice:3.0"]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(SENSES);
    expect(sees()).toEqual([[false, false, false], [false, false, false]]);
  });

  test("migrating alone stamps the world and leaves every token's sight as it is", async () => {
    const { sees } = world();

    await runLadderFrom(SENSES);

    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
    expect(sees()).toEqual([[false, false, false], [false, false, false]]);
    expect(await runLadderFrom(LATEST_MIGRATION)).toEqual([]);
  });

  test("migrating with the vision update switches sight on for characters and drones that are out, on their prototype tokens and scene tokens, and for no other NPC", async () => {
    const { sees } = world();

    await runLadderFrom(SENSES, { start: true, vision: true });

    expect(sees()).toEqual([[true, true, false], [true, true, false]]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });

  test("a world below 2.9 is asked the same in its one notice", async () => {
    const { sees } = world();

    await runLadderFrom("2.5", { start: true, vision: true });

    expect(sees()).toEqual([[true, true, false], [true, true, false]]);
  });

  test("the notice offers the vision update as a second button between migrating and closing, with a hint, and only where asked for", async () => {
    const { migrationNotice } = await import("../../module/common/migration.js");
    const seen = [];
    const realWait = foundry.applications.api.DialogV2.wait;
    foundry.applications.api.DialogV2.wait = async config => { seen.push(config); return undefined; };
    try {
      expect(await migrationNotice("3.0", { vision: true })).toEqual({ cancelled: true });
      await migrationNotice("2.9");

      expect(seen.map(config => config.buttons.map(button => button.action))).toEqual([["start", "vision", "cancel"], ["start", "cancel"]]);
      expect(seen[0].buttons.map(button => button.default === true)).toEqual([true, false, false]);
      expect(seen[0].buttons[1].callback()).toEqual({ start: true, vision: true });
      expect(seen.map(config => config.content.includes("ep2e.migration.notice.visionHint"))).toEqual([true, false]);
    } finally {
      foundry.applications.api.DialogV2.wait = realWait;
    }
  });
});

describe("the steps of 3.0 under one progress bar", () => {
  afterEach(() => jest.restoreAllMocks());

  /**
   * Lets a test press the progress dialog's Cancel button.
   * @returns {Function} Presses Cancel on the dialog shown last
   */
  function cancelButton() {
    let dialog = null;
    jest.spyOn(foundry.applications.api.DialogV2.prototype, "render").mockImplementation(function () { dialog = this; return this; });
    return () => dialog.options.buttons.find(button => button.action === "cancel").callback();
  }

  test("the steps run in order and the run says it went through", async () => {
    const { runMigrationSteps } = await import("../../module/common/migration.js");
    const ran = [];
    const steps = ["first", "second", "third"].map(name => ({ name, run: async () => ran.push(name) }));

    expect(await runMigrationSteps(steps, "Migration")).toBe(true);
    expect(ran).toEqual(["first", "second", "third"]);
  });

  test("a run the GM cancels finishes its step and starts no other", async () => {
    const { runMigrationSteps } = await import("../../module/common/migration.js");
    const cancel = cancelButton();
    const ran = [];
    const steps = [{ name: "first", run: async () => { ran.push("first"); cancel(); } }, { name: "second", run: async () => ran.push("second") }];

    expect(await runMigrationSteps(steps, "Migration")).toBe(false);
    expect(ran).toEqual(["first"]);
  });

  test("a step that fails ends the run, so no later step stamps the world past it", async () => {
    const { runMigrationSteps } = await import("../../module/common/migration.js");
    const ran = [];
    const steps = [{ name: "first", run: async () => { throw new Error("broken step"); } }, { name: "second", run: async () => ran.push("second") }];

    await expect(runMigrationSteps(steps, "Migration")).rejects.toThrow("broken step");
    expect(ran).toEqual([]);
  });

  test("a world whose step fails keeps the stamp of the step before and is not told it is done", async () => {
    jest.spyOn(game.packs, "filter").mockImplementation(() => { throw new Error("broken step"); });

    await expect(runLadderFrom("2.9.0.5")).rejects.toThrow("broken step");
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual("2.9.0.5");
  });

  test("a world that cancels during the steps goes on where it stopped the next time, and is told it is done then", async () => {
    const cancel = cancelButton();
    const pressed = jest.spyOn(game.packs, "filter").mockImplementationOnce(() => { cancel(); return []; });

    expect(await runLadderFrom("2.9.0.5")).toEqual([]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual("2.9.0.6");
    expect((await runLadderFrom("2.9.0.6")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
    expect(pressed).toHaveBeenCalled();
  });
});

describe("the whole ladder on an old world", () => {
  afterEach(() => {
    game.actors.clear();
    game.packs.clear();
    jest.restoreAllMocks();
  });

  test.each(["1.5", "2.0"])("a world last migrated at %s with every sample actor climbs to the latest migration without an error", async from => {
    registerSystemPacks();
    for (const name of fixtureNames()) makeActorFromFixture(name);
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});

    await runLadderFrom(from, { start: true, weaponUpdateList: [] });

    expect(errors.mock.calls).toEqual([]);
    expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
  });
});

describe("the 2.7 backfill of what C added", () => {
  const CURRENT = { duration: { value: 1, units: "hours" }, usagesUsed: 0, usagesMax: 5, category: "toxin" };
  const JUICE_OPTION = { id: "fear", label: "ep2e.item.drug.rollOptions.juiceFear", value: 30, appliesTo: ["sav", "wil"] };
  const TWITCH_CHECK = { aptitude: "som", modifier: 0, failure: "incapacitated", duration: { value: 10, units: "minutes" }, stress: { d10: 0, d6: 0, bonus: 0 }, successPsiPenalty: 0 };
  const KICK_STRESS = { d10: 1, d6: 0, bonus: 2 };
  const NECROSIS_TICKS = { damage: { d10: 0, d6: 1, bonus: 0 }, interval: "turn", ticks: null, modifier: 0, incapacitates: false };

  /**
   * Registers a compendium carrying a drug with options, one with a check and one with stress.
   * @returns {void}
   */
  function catalogue() {
    game.packs.set("eclipsephase.drugs-and-toxins", {
      metadata: { type: "Item", package: "eclipsephase" },
      getDocuments: async () => [
        { name: "Juice", type: "drug", system: { ...CURRENT, rollOptions: [JUICE_OPTION] } },
        { name: "Twitch", type: "drug", system: { ...CURRENT, useCheck: TWITCH_CHECK } },
        { name: "Psi-Kick", type: "drug", system: { ...CURRENT, wearOff: KICK_STRESS } },
        { name: "Necrosis", type: "drug", system: { ...CURRENT, overTime: NECROSIS_TICKS } },
        { name: "Meds", type: "drug", system: { ...CURRENT, healingAddition: "meds" } },
        { name: "Kick", type: "drug", system: { ...CURRENT, addictionType: "physical", addictionMod: "-10" } }
      ].map(data => new CONFIG.Item.documentClass(data))
    });
  }

  /**
   * Puts a world item into the world for the length of one test.
   * @param {Object} data - The item source data
   * @returns {Item} The item, already registered
   */
  function worldItem(data) {
    const item = new CONFIG.Item.documentClass(data);
    game.items.set(item.id, item);
    return item;
  }

  beforeEach(() => catalogue());
  afterEach(() => {
    game.packs.delete("eclipsephase.drugs-and-toxins");
    game.items.clear();
    game.actors.clear();
  });

  test("a world whose drugs only lack the new data is still offered the notice", async () => {
    worldItem({ name: "Juice", type: "drug", system: CURRENT });

    const rendered = await runLadderFrom("2.5");

    expect(rendered.map(entry => entry.copy)).toContain("notice:2.7");
  });

  test("drugs on a sheet get their namesake's options, check and stress", async () => {
    const actor = makeActor({
      type: "character",
      items: [
        { _id: "juice1", name: "Juice", type: "drug", system: CURRENT },
        { _id: "twitch1", name: "Twitch", type: "drug", system: CURRENT },
        { _id: "kick1", name: "Psi-Kick", type: "drug", system: { ...CURRENT, wearOff: { sv: "" } } }
      ]
    });

    await runLadderFrom("2.5");

    expect(actor.items.get("juice1").system.rollOptions).toEqual([JUICE_OPTION]);
    expect(actor.items.get("twitch1").system.useCheck).toEqual(TWITCH_CHECK);
    expect(actor.items.get("kick1").system.wearOff).toEqual(KICK_STRESS);
  });

  test("drugs on a sheet get their namesake's effects over time and healing addition", async () => {
    const actor = makeActor({
      type: "character",
      items: [
        { _id: "necro1", name: "Necrosis", type: "drug", system: CURRENT },
        { _id: "meds1", name: "Meds", type: "drug", system: CURRENT }
      ]
    });

    await runLadderFrom("2.5");

    expect(actor.items.get("necro1").system.overTime).toEqual(NECROSIS_TICKS);
    expect(actor.items.get("meds1").system.healingAddition).toEqual("meds");
  });

  test("ware on a sheet gets its namesake's situational bonuses, unless it has its own", async () => {
    const climb = [{ id: "climb", label: "ep2e.item.ware.rollOptions.climbing", value: 30, appliesTo: ["athletics"] }];
    game.packs.set("eclipsephase.ware", { metadata: { type: "Item", package: "eclipsephase" }, getDocuments: async () => [new CONFIG.Item.documentClass({ name: "Grip Pads", type: "ware", system: { rollOptions: climb } })] });
    const own = [{ id: "mine", label: "Homebrew", value: 5, appliesTo: [] }];
    const actor = makeActor({ type: "character", items: [
      { _id: "gp1", name: "Grip Pads", type: "ware", system: { rollOptions: [] } },
      { _id: "gp2", name: "Grip Pads", type: "ware", system: { rollOptions: own } }
    ] });

    try {
      await runLadderFrom("2.5");
    } finally {
      game.packs.delete("eclipsephase.ware");
    }

    expect(actor.items.get("gp1").system.rollOptions).toEqual(climb);
    expect(actor.items.get("gp2").system.rollOptions).toEqual(own);
  });

  test("drugs on a sheet get the book's corrections, but only where they still hold the old value", async () => {
    const inhibitorBlueprint = { name: "Inhibitor", changes: [{ key: "system.skillsMox.psi.mod", value: "-30", type: "add" }] };
    const actor = makeActor({
      type: "character",
      items: [
        { _id: "ban1", name: "Bananas Furiosas", type: "drug", system: { ...CURRENT, category: "drug", duration: { value: 1, units: "days" } } },
        { _id: "ban2", name: "Bananas Furiosas", type: "drug", system: { ...CURRENT, category: "drug", duration: { value: 2, units: "days" } } },
        { _id: "nerv1", name: "Nervex", type: "drug", system: { ...CURRENT, duration: { value: null, units: "" } } },
        { _id: "xs1", name: "Xsense", type: "drug", img: "systems/eclipsephase/resources/icons/toxic-512.png", system: { ...CURRENT, category: "toxin" } },
        { _id: "po1", name: "Psi-Opener", type: "drug", system: { ...CURRENT, cost: "minor" } },
        { _id: "bru1", name: "Brutalitea", type: "drug", system: { ...CURRENT, description: "+5 DUR, +1 WT, +3 DR." } },
        { _id: "inh1", name: "Inhibitor", type: "drug", system: CURRENT, effects: [inhibitorBlueprint] }
      ]
    });

    await runLadderFrom("2.5");

    expect(actor.items.get("ban1").system.duration).toMatchObject({ value: 8, units: "hours" });
    expect(actor.items.get("ban2").system.duration).toMatchObject({ value: 2, units: "days" });
    expect(actor.items.get("nerv1").system.duration).toMatchObject({ value: 10, units: "minutes" });
    expect(actor.items.get("xs1").system.category).toBe("drug");
    expect(actor.items.get("xs1").img).toBe("systems/eclipsephase/resources/icons/drug.png");
    expect(actor.items.get("po1").system.cost).toBe("rare");
    expect(actor.items.get("bru1").system.description).toBe("+5 DUR, +1 WT, +8 DR.");
    expect(Array.from(actor.items.get("inh1").effects)).toHaveLength(0);
  });

  test("a drug on a sheet that records no addiction gets its namesake's type and modifier", async () => {
    const actor = makeActor({ type: "character", items: [{ _id: "kick1", name: "Kick", type: "drug", system: { ...CURRENT, addictionType: "none", addictionMod: "-" } }] });

    await runLadderFrom("2.5");

    expect(actor.items.get("kick1").system).toMatchObject({ addictionType: "physical", addictionMod: "-10" });
  });

  test("a drug that already carries values of its own keeps them", async () => {
    const own = { id: "mine", label: "Homebrew", value: 5, appliesTo: [] };
    const drug = worldItem({ name: "Juice", type: "drug", system: { ...CURRENT, rollOptions: [own], wearOff: { d10: 0, d6: 2, bonus: 0 } } });

    await runLadderFrom("2.5");

    expect(drug.system.rollOptions).toEqual([own]);
    expect(drug.system.wearOff).toEqual({ d10: 0, d6: 2, bonus: 0 });
  });
});

describe("the 3.0 sights and senses of items", () => {
  const SENSES = "system.additionalSystems.senses.";
  const kept = (...ids) => ({ name: "Visual Modifier", flags: { eclipsephase: { visualModifier: true } }, system: { changes: ids.map(id => ({ key: `${SENSES}${id}`, value: true, type: "override" })) } });
  const catalogue = () => {
    const [radar, ego] = [{ effects: [kept("radar")], targetRule: null }, { effects: [kept("egoSense")], targetRule: "self" }];
    return { byId: new Map([["AWng0YXfn5GxJxJ3", radar], ["YXR7kiITYgQRJp8F", ego]]), byName: new Map([["ware:Radar", radar], ["aspect:Ego Sense", ego]]) };
  };

  test("an item gets the sights of the compendium entry it was made from or is named after, once, and keeps a sight of its own", async () => {
    const { _ep30_senseUpdate } = await import("../../module/common/migration.js");
    const made = { type: "ware", name: "My Scanner", effects: [], _stats: { compendiumSource: "Compendium.eclipsephase.ware.Item.AWng0YXfn5GxJxJ3" } };
    const named = { type: "ware", name: "Radar", effects: [] };

    expect(_ep30_senseUpdate(made, catalogue())).toEqual({ update: null, effects: [kept("radar")] });
    expect(_ep30_senseUpdate({ ...made, _stats: { compendiumSource: "Compendium.eclipsephase.ware.AWng0YXfn5GxJxJ3" } }, catalogue()).effects).toEqual([kept("radar")]);
    expect(_ep30_senseUpdate(named, catalogue()).effects).toEqual([kept("radar")]);
    // The effects are copies: the catalogue's own stay untouched.
    expect(_ep30_senseUpdate(named, catalogue()).effects[0]).not.toBe(catalogue().byName.get("ware:Radar").effects[0]);
    expect(_ep30_senseUpdate({ ...named, effects: [kept("radar")] }, catalogue())).toBeNull();
    // An effect written by hand counts as a sight of its own.
    expect(_ep30_senseUpdate({ ...named, effects: [{ name: "Own", changes: [{ key: `${SENSES}lidar`, value: 50 }] }] }, catalogue())).toBeNull();
    expect(_ep30_senseUpdate({ ...named, effects: [{ name: "Other", system: { changes: [{ key: "system.mods.woundMod", value: 1 }] } }] }, catalogue()).effects).toEqual([kept("radar")]);
    expect(_ep30_senseUpdate({ ...named, type: "gear" }, catalogue())).toBeNull();
    expect(_ep30_senseUpdate({ ...named, name: "Radar Mk II" }, catalogue())).toBeNull();
  });

  test("ego sense is aimed at the async itself, unless the sleight already says where it works", async () => {
    const { _ep30_senseUpdate } = await import("../../module/common/migration.js");
    const sleight = rule => ({ type: "aspect", name: "Ego Sense", effects: [], _source: { system: rule === undefined ? {} : { targetRule: rule } } });

    expect(_ep30_senseUpdate(sleight(undefined), catalogue()).update).toEqual({ "system.targetRule": "self" });
    expect(_ep30_senseUpdate(sleight("any"), catalogue()).update).toEqual({ "system.targetRule": "self" });
    expect(_ep30_senseUpdate(sleight("others"), catalogue()).update).toBeNull();
  });

  test("a portable sensor of no kind is one made from the entry that is gone or of its exact name, without a sight of its own", async () => {
    const { _ep30_oldSensor } = await import("../../module/common/migration.js");
    const sensor = { type: "gear", name: "Portable Sensor", effects: [] };

    expect(_ep30_oldSensor(sensor)).toBe(true);
    expect(_ep30_oldSensor({ type: "gear", name: "Scanner", effects: [], _stats: { compendiumSource: "Compendium.eclipsephase.gear.Item.IiA1uIjBE2oL0p02" } })).toBe(true);
    expect(_ep30_oldSensor({ ...sensor, effects: [kept("radar")] })).toBe(false);
    expect(_ep30_oldSensor({ ...sensor, name: "Portable Sensor (Radar)" })).toBe(false);
    expect(_ep30_oldSensor({ ...sensor, type: "ware" })).toBe(false);
  });

  test("the compendium has a portable sensor for every kind the dialog offers, each with its sight, and none without a kind", async () => {
    const { PORTABLE_SENSORS } = await import("../../module/common/migration.js");
    const fs = require("fs");
    const folder = "src/packs/gear/";
    const sources = fs.readdirSync(folder).filter(file => file.endsWith(".json")).map(file => JSON.parse(fs.readFileSync(folder + file, "utf8")));
    const rows = item => (item?.effects ?? []).filter(effect => effect.flags?.eclipsephase?.visualModifier).flatMap(effect => effect.system.changes.map(change => change.key.slice(SENSES.length)));

    for (const [kind, id] of Object.entries(PORTABLE_SENSORS)) {
      const item = sources.find(source => source._id === id);
      expect([kind, item?.type, item?.name.startsWith("Portable Sensor ("), rows(item).includes(kind)]).toEqual([kind, "gear", true, true]);
    }
    // The two that work with rays they send out bring enhanced vision along.
    expect([PORTABLE_SENSORS.tRay, PORTABLE_SENSORS.xRay].map(id => rows(sources.find(source => source._id === id)))).toEqual([["enhancedVision", "tRay"], ["enhancedVision", "xRay"]]);
    expect(sources.filter(source => source.name === "Portable Sensor")).toEqual([]);
  });
});

describe("the 3.0 tacnets as rows of the section Visual Modifier", () => {
  const OLD = "system.additionalSystems.tacnet";
  const NEW = "system.additionalSystems.senses.tacnet";
  const VISION = "2.9.0.5";
  const change = (key, value = true) => ({ key, value, priority: null, type: "override" });
  const effect = (id, changes, more = {}) => ({ id, name: id, system: { changes }, ...more });
  const kept = (id, changes) => effect(id, changes, { flags: { eclipsephase: { visualModifier: true } } });

  test("an item's effect that only joined the tacnet becomes the effect the section keeps, with its channel", async () => {
    const { _ep30_tacnetChanges } = await import("../../module/common/migration.js");

    expect(_ep30_tacnetChanges([effect("old", [change(OLD, "alpha")])], "Visual Modifier")).toEqual({
      updates: [{ _id: "old", name: "Visual Modifier", "system.changes": [change(NEW, "alpha")], "flags.eclipsephase.visualModifier": true }], remove: []
    });
    expect(_ep30_tacnetChanges([effect("other", [change("system.mods.woundMod", 1)]), kept("rows", [change(NEW)])], "Visual Modifier")).toEqual({ updates: [], remove: [] });
  });

  test("where the section already keeps an effect the row moves there once, and the old effect goes", async () => {
    const { _ep30_tacnetChanges } = await import("../../module/common/migration.js");
    const radar = change("system.additionalSystems.senses.radar");

    expect(_ep30_tacnetChanges([effect("old", [change(OLD)]), kept("rows", [radar])], "Visual Modifier")).toEqual({ updates: [{ _id: "rows", "system.changes": [radar, change(NEW)] }], remove: ["old"] });
    expect(_ep30_tacnetChanges([kept("rows", [change(NEW)]), effect("old", [change(OLD)])], "Visual Modifier")).toEqual({ updates: [], remove: ["old"] });
    expect(_ep30_tacnetChanges([effect("first", [change(OLD)]), effect("second", [change(OLD)])], "Visual Modifier")).toMatchObject({ updates: [{ _id: "first", "system.changes": [change(NEW)] }], remove: ["second"] });
  });

  test("an effect that does more, and any effect an actor has of its own, only writes to the new key", async () => {
    const { _ep30_tacnetChanges } = await import("../../module/common/migration.js");
    const wound = change("system.mods.woundMod", 1);

    expect(_ep30_tacnetChanges([effect("mixed", [change(OLD), wound])], "Visual Modifier")).toEqual({ updates: [{ _id: "mixed", "system.changes": [wound, change(NEW)] }], remove: [] });
    expect(_ep30_tacnetChanges([effect("own", [change(OLD)])])).toEqual({ updates: [{ _id: "own", "system.changes": [change(NEW)] }], remove: [] });
    expect(_ep30_tacnetChanges([effect("both", [change(OLD), change(NEW, "alpha")])])).toEqual({ updates: [{ _id: "both", "system.changes": [change(NEW, "alpha")] }], remove: [] });
  });

  test("a world past the question about sight converts its tacnets without a notice, once", async () => {
    const calls = [];
    const item = {
      id: "tacnet", name: "TacNet", type: "gear", effects: [effect("old", [change(OLD)]), kept("rows", [])],
      updateEmbeddedDocuments: async (type, updates) => calls.push(["update", type, updates]),
      deleteEmbeddedDocuments: async (type, ids) => calls.push(["delete", type, ids])
    };
    game.items.set(item.id, item);
    try {
      expect((await runLadderFrom(VISION)).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(calls).toEqual([["update", "ActiveEffect", [{ _id: "rows", "system.changes": [change(NEW)] }]], ["delete", "ActiveEffect", ["old"]]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(calls).toHaveLength(2);
    } finally {
      game.items.delete(item.id);
    }
  });

  test("an unlinked token's actor holds only the items its own token changed or added", async () => {
    const { _ep30_ownItems } = await import("../../module/common/migration.js");
    const tacnet = { _id: "tacnet", name: "TacNet", type: "gear" };
    const scene = { uuid: "Scene.s1", tokens: [] };
    const copy = makeUnlinkedToken(scene, { _id: "pc", type: "character", items: [tacnet, { _id: "grenade", name: "Frag", type: "gear" }] }, { inherited: ["tacnet"] });
    const world = makeActor({ _id: "pc", type: "character", items: [tacnet] });

    expect(_ep30_ownItems(copy).map(item => item.id)).toEqual(["grenade"]);
    expect(_ep30_ownItems(world).map(item => item.id)).toEqual(["tacnet"]);
    game.actors.clear();
  });

  test("a tacnet an unlinked token has from its world actor is converted once, on the world actor", async () => {
    const tacnet = { _id: "tacnet", name: "TacNet", type: "gear", effects: [{ _id: "old", name: "old", system: { changes: [change(OLD)] } }] };
    const scene = { uuid: "Scene.s1", tokens: [] };
    const copy = makeUnlinkedToken(scene, { _id: "pc", type: "character", items: [tacnet] }, { inherited: ["tacnet"] });
    const world = makeActor({ _id: "pc", type: "character", items: [tacnet] });
    const onCopy = copy.items.get("tacnet").updateEmbeddedDocuments = jest.fn();
    const onWorld = world.items.get("tacnet").updateEmbeddedDocuments = jest.fn();
    game.scenes.contents = [scene];
    try {
      expect((await runLadderFrom(VISION)).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(onWorld).toHaveBeenCalledTimes(1);
      expect(onWorld.mock.calls[0][1]).toMatchObject([{ _id: "old", "system.changes": [change(NEW)] }]);
      expect(onCopy).not.toHaveBeenCalled();
    } finally {
      delete game.scenes.contents;
      game.actors.clear();
    }
  });
});

describe("the 3.0 Psi Defense and Psi Vulnerability traits", () => {
  test("a world past the tacnet step gives an old trait its effect without a notice, once", async () => {
    const created = [];
    const item = { id: "defense", name: "Psi Defense II", type: "traits", effects: [], createEmbeddedDocuments: async (type, data) => created.push([type, data]) };
    game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.6")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(created).toEqual([["ActiveEffect", [expect.objectContaining({ name: "Psi Defense II", changes: [{ key: "system.mods.psiDefenseMod", value: 20, priority: null, type: "add" }] })]]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(created).toHaveLength(1);
    } finally {
      game.items.delete(item.id);
    }
  });
});

describe("the 3.0 Psi Camouflage traits", () => {
  test("a world past the Psi Defense step gives an old trait its effect without a notice, once", async () => {
    const created = [];
    const item = { id: "camouflage", name: "Psi Camouflage I", type: "traits", effects: [], createEmbeddedDocuments: async (type, data) => created.push([type, data]) };
    game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.7")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(created).toEqual([["ActiveEffect", [expect.objectContaining({ name: "Psi Camouflage I", changes: [{ key: "system.mods.psiCamouflageMod", value: -10, priority: null, type: "add" }] })]]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(created).toHaveLength(1);
    } finally {
      game.items.delete(item.id);
    }
  });
});

describe("the 3.0 Psi-Kick", () => {
  test("a world past the Psi Camouflage step gives an old Psi-Kick its effect without a notice, once", async () => {
    const created = [];
    const item = { id: "kick", name: "Psi-Kick", type: "drug", effects: [], createEmbeddedDocuments: async (type, data) => created.push([type, data]) };
    game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.8")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(created).toEqual([["ActiveEffect", [expect.objectContaining({ name: "Psi-Kick", changes: [{ key: "system.mods.psiDefaultMod", value: 2, priority: null, type: "override" }] })]]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(created).toHaveLength(1);
    } finally {
      game.items.delete(item.id);
    }
  });
});

describe("the 3.0 epsilon sleights", () => {
  test("a world past the Psi-Kick step marks its epsilon sleights for NPCs only and gives Strip Memory its days, without a notice, once", async () => {
    const created = [];
    const updated = [];
    const sleight = (id, name, psiType, duration) => ({
      id, name, type: "aspect", system: { psiType, duration }, effects: [],
      createEmbeddedDocuments: async (type, data) => created.push([id, type, data]),
      update: async data => updated.push([id, data])
    });
    const items = [sleight("strip", "Strip Memory", "epsilon", "sustained"), sleight("puppet", "Puppeteer", "epsilon", "sustained"), sleight("stab", "Psychic Stab", "gamma", "instant")];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.9")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(created.map(([id, type, data]) => [id, type, data[0].disabled, data[0].changes])).toEqual([
        ["strip", "ActiveEffect", true, [{ key: "flags.eclipsephase.npcOnly", value: "true", priority: null, type: "override" }]],
        ["puppet", "ActiveEffect", true, [{ key: "flags.eclipsephase.npcOnly", value: "true", priority: null, type: "override" }]]
      ]);
      expect(updated).toEqual([["strip", { "system.duration": "days" }]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect([created.length, updated.length]).toEqual([2, 1]);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 optional bonuses of sleights", () => {
  test("a world past the epsilon step gives old sleights their bonus and Negative Refraction its invisibility, without a notice, once", async () => {
    const created = [];
    const updated = [];
    const sleight = (id, name, system = {}, effects = []) => ({
      id, name, type: "aspect", img: `${id}.png`, system, effects,
      createEmbeddedDocuments: async (type, data) => created.push([id, type, data]),
      update: async data => updated.push([id, data])
    });
    const items = [
      sleight("mimic", "Mimic", { psiType: "gamma", duration: "instant" }),
      sleight("pattern", "Pattern Recognition", { psiType: "chi" }),
      sleight("own", "Enhanced Creativity", { psiType: "chi", rollOptions: [{ id: "mine", label: "Mine", value: 5, appliesTo: [] }] }),
      sleight("refraction", "Negative Refraction", { psiType: "epsilon", duration: "sustained" }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.10")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([
        ["mimic", { "system.rollOptions": [{ id: "impersonate", label: "ep2e.psi.option.impersonate", value: 10, appliesTo: ["deceive"] }], "system.repeatPerSuperior": true, "system.affects": "async" }],
        ["pattern", { "system.rollOptions": [{ id: "patterns", label: "ep2e.psi.option.patterns", value: 10, appliesTo: ["infosec", "perceive", "research"] }] }]
      ]);
      expect(created.map(([id, type, data]) => [id, type, data[0].name, data[0].disabled, data[0].flags, data[0].changes.map(change => change.key)])).toEqual([
        ["refraction", "ActiveEffect", "Visual Modifier", false, { eclipsephase: { visualModifier: true } }, ["sight", "infrared", "lidar", "tRay"].map(sight => `system.additionalSystems.hiddenFrom.${sight}`)]
      ]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect([created.length, updated.length]).toEqual([1, 2]);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 question of Sense Infection", () => {
  test("a world past the optional bonuses gives an old Sense Infection its question, leaves one with a rule of its own alone, once", async () => {
    const updated = [];
    const sleight = (id, name, system = {}) => ({ id, name, type: "aspect", system, effects: [], update: async data => updated.push([id, data]) });
    const items = [
      sleight("sense", "Sense Infection", { psiType: "gamma", duration: "instant", landingRule: "none" }),
      sleight("bare", "Sense Infection", { psiType: "gamma", duration: "instant" }),
      sleight("own", "Sense Infection", { psiType: "gamma", landingRule: "recharge" }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.11")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      const question = { "system.landingRule": "query", "system.query": { recipient: "async", rows: [{ kind: "strainFamily", name: "psi", tier: 1 }, { kind: "trait", name: "Exsurgent", tier: 1 }] } };
      expect(updated).toEqual([["sense", question], ["bare", question]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(updated).toHaveLength(2);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 damage over time of sleights", () => {
  test("a world past the question step gives old Pyrokinesis and Cryokinesis their damage over time, leaves one set by hand alone, once", async () => {
    const updated = [];
    const sleight = (id, name, system = {}) => ({ id, name, type: "aspect", system, effects: [], update: async data => updated.push([id, data]) });
    const items = [
      sleight("pyro", "Pyrokinesis", { psiType: "epsilon", duration: "sustained" }),
      sleight("cryo", "Cryokinesis", { psiType: "epsilon", duration: "sustained", overTime: { damage: { d10: null, d6: null, bonus: null }, interval: "turn", pain: false, halvedBy: "" } }),
      sleight("own", "Pyrokinesis", { psiType: "epsilon", duration: "sustained", overTime: { damage: { d10: 3, d6: null, bonus: null }, interval: "turn" } }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.12")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([
        ["pyro", { "system.overTime": { damage: { d10: 1, d6: null, bonus: null }, interval: "turn", pain: true, halvedBy: "Thermogenic Protection" } }],
        ["cryo", { "system.overTime": { damage: { d10: 4, d6: null, bonus: null }, interval: "minute", pain: false, halvedBy: "Cryogenic Protection" } }]
      ]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(updated).toHaveLength(2);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 fields of sleights", () => {
  test("a world past the damage over time step gives old field sleights their field and Static its effect, leaves one set by hand alone, once", async () => {
    const updated = [];
    const created = [];
    const sleight = (id, name, system = {}) => ({ id, name, type: "aspect", system, effects: [], update: async data => updated.push([id, data]), createEmbeddedDocuments: async (type, data) => created.push([id, data[0].changes[0]]) });
    const items = [
      sleight("static", "Static", { psiType: "gamma", duration: "sustained", targetRule: "self" }),
      sleight("aura", "Basilisk Aura", { psiType: "epsilon", duration: "sustained" }),
      sleight("own", "Diffusion", { psiType: "epsilon", duration: "sustained", field: { active: true, radius: 30, unresisted: true } }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.13")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([
        ["static", { "system.field": { active: true, radius: 10, unresisted: true }, "system.affects": "both" }],
        ["aura", { "system.field": { active: true, radius: 10, unresisted: false } }]
      ]);
      expect(created).toEqual([["static", { key: "system.mods.psiRangedMod", value: -30, priority: null, type: "add" }]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect([updated.length, created.length]).toEqual([2, 1]);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 skill Implant Skill lends", () => {
  test("a world past the field step lets an old Implant Skill lend a skill, leaves one set by hand alone, once", async () => {
    const updated = [];
    const sleight = (id, name, system = {}) => ({ id, name, type: "aspect", system, effects: [], update: async data => updated.push([id, data]) });
    const items = [
      sleight("implant", "Implant Skill", { psiType: "gamma", duration: "hours" }),
      sleight("own", "Implant Skill", { psiType: "gamma", duration: "hours", landingRule: "blockSkill" }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.14")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([["implant", { "system.landingRule": "lendSkill" }]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(updated.length).toBe(1);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});

describe("the 3.0 mark on mental disorders", () => {
  test("a world past the lent skill step marks its disorders and gives the two sleights their special effect, once", async () => {
    const updated = [];
    const item = (id, name, type, system = {}) => ({ id, name, type, system, effects: [], update: async data => updated.push([id, data]) });
    const items = [
      item("paranoia", "Paranoia", "traits", { traitType: "flaw" }),
      item("phobia", "Phobia: Spiders", "traits", { traitType: "flaw" }),
      item("marked", "Depression", "traits", { traitType: "flaw", disorder: true }),
      item("morphing", "Morphing Disorder I", "traits", { traitType: "flaw" }),
      item("infect", "Infectious Mind", "aspect", { psiType: "gamma", duration: "sustained" }),
      item("calm", "Tranquility", "aspect", { psiType: "gamma", duration: "minutes", landingRule: "recharge" })
    ];
    for (const entry of items) game.items.set(entry.id, entry);
    try {
      expect((await runLadderFrom("2.9.0.15")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([["paranoia", { "system.disorder": true }], ["phobia", { "system.disorder": true }], ["infect", { "system.landingRule": "lendDisorder" }]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(updated.length).toBe(3);
    } finally {
      for (const entry of items) game.items.delete(entry.id);
    }
  });
});

describe("the 3.0 control Animal Control gives", () => {
  test("a world past the disorder step lets an old Animal Control give control, leaves one set by hand alone, once", async () => {
    const updated = [];
    const sleight = (id, name, system = {}) => ({ id, name, type: "aspect", system, effects: [], update: async data => updated.push([id, data]) });
    const items = [
      sleight("animal", "Animal Control", { psiType: "gamma", duration: "sustained" }),
      sleight("own", "Animal Control", { psiType: "gamma", duration: "sustained", landingRule: "query" }),
      sleight("stab", "Psychic Stab", { psiType: "gamma", duration: "instant" })
    ];
    for (const item of items) game.items.set(item.id, item);
    try {
      expect((await runLadderFrom("2.9.0.16")).map(entry => entry.copy)).toEqual(ONLY_THE_CLOSING);
      expect(updated).toEqual([["animal", { "system.landingRule": "control" }]]);
      expect(game.settings.get("eclipsephase", "migrationVersion")).toEqual(LATEST_MIGRATION);
      await runLadderFrom(LATEST_MIGRATION);
      expect(updated.length).toBe(1);
    } finally {
      for (const item of items) game.items.delete(item.id);
    }
  });
});
