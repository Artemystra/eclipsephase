import { RollCheck, TaskRollModifier, resolveSkillRollValue, DIALOG_FIELDS } from "../../module/rolls/dice.js";
import { registerRollSource, registerPoolOption, resetRegistry } from "../../module/api/registry.js";
import { makeActor, resetWorld, seedRolls, seedDialogs } from "../setup/factories.js";
import { traitRollOptions, dominantStrainValue } from "../../module/rolls/modifiers.js";
import { conditionStatusEffects } from "../../module/common/conditions.js";

const SYSTEM_OPTIONS = { askForOptions: false, optionsSettings: false };

/**
 * A dialog answer that accepts the roll without choosing any option.
 * @param {Object} [overrides] - Fields merged into the answer
 * @returns {Object} The values the dialog would return
 */
function plainDialogAnswer(overrides = {}) {
  return { rollMode: "public", usePool: "", globalMod: 0, ...overrides };
}

/**
 * Builds a character able to make an Infiltrate check.
 * @returns {Object} The prepared actor
 */
function makeRoller() {
  return makeActor({
    type: "character",
    name: "Roller",
    system: {
      aptitudes: { ref: { value: 15 }, wil: { value: 15 }, cog: { value: 15 }, int: { value: 15 }, sav: { value: 15 }, som: { value: 15 } },
      skillsVig: { infiltrate: { value: 40 } },
      pools: { vigor: { value: 2 } }
    }
  });
}

/**
 * The dataset a sheet click would hand to RollCheck for a plain skill.
 * @param {Object} [overrides] - Fields merged into the dataset
 * @returns {Object} The dataset
 */
function skillDataset(overrides = {}) {
  return { name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: 55, pooltype: "Vigor", ...overrides };
}

describe("RollCheck hooks", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("fires preRollDialog, preRoll and postRoll in that order", async () => {
    const actor = makeRoller();
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    const rollHooks = ["eclipsephase.preRollDialog", "eclipsephase.preRoll", "eclipsephase.postRoll"];
    const fired = global.__ep.hookCalls.map(call => call.event).filter(event => rollHooks.includes(event));
    expect(fired).toEqual(rollHooks);
  });

  test("a preRollDialog handler returning false cancels the roll", async () => {
    const actor = makeRoller();
    Hooks.on("eclipsephase.preRollDialog", context => {
      context.cancelReason = "ep2e.some.reason";
      return false;
    });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(global.__ep.createdMessages).toHaveLength(0);
    expect(global.__ep.notifications.warn).toContain("ep2e.some.reason");
    const fired = global.__ep.hookCalls.map(call => call.event);
    expect(fired).not.toContain("eclipsephase.preRoll");
  });

  test("preRollDialog receives the actor, the dataset and the roll source", async () => {
    const actor = makeRoller();
    let seen = null;
    Hooks.on("eclipsephase.preRollDialog", context => { seen = context; });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(seen.actor).toBe(actor);
    expect(seen.rolledFrom).toEqual("skill");
    expect(seen.dataset.key).toEqual("infiltrate");
  });

  test("a modifier added in preRoll reaches the result breakdown", async () => {
    const actor = makeRoller();
    Hooks.on("eclipsephase.preRoll", context => {
      context.modifiers.push(new TaskRollModifier("ep2e.spike.modifier", -15));
    });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    const card = global.__ep.createdMessages[0];
    expect(card.content).toContain("ep2e.spike.modifier");
    expect(card.flags.eclipsephase.roll.rolledFrom).toEqual("skill");
  });

  test("a plain object modifier is accepted as well", async () => {
    const actor = makeRoller();
    Hooks.on("eclipsephase.preRoll", context => {
      context.modifiers.push({ text: "ep2e.spike.plain", value: 10 });
    });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(global.__ep.createdMessages[0].content).toContain("ep2e.spike.plain");
  });

  test("item data contributed in preRoll lands in the stored roll context", async () => {
    const actor = makeRoller();
    Hooks.on("eclipsephase.preRoll", context => {
      context.itemData = { weaponID: "fromHook" };
    });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(global.__ep.createdMessages[0].flags.eclipsephase.roll.item.weaponId).toEqual("fromHook");
  });

  test("postRoll sees the finished output and the created message", async () => {
    const actor = makeRoller();
    let seen = null;
    Hooks.on("eclipsephase.postRoll", context => { seen = context; });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(seen.outputData.rollResult).toEqual(42);
    expect(seen.message).not.toBeNull();
    expect(seen.blind).toBe(false);
  });
});

describe("RollCheck registry use", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("a registered pool option appears in the dialog only for its own roll type", async () => {
    const actor = makeRoller();
    registerPoolOption({ value: "spikeOption", label: "ep2e.spike.option", when: context => context.rollType === "infiltrate" });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    let renderedWith = null;
    const original = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (data?.poolOptions) renderedWith = data.poolOptions;
      return original(template, data);
    };

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    foundry.applications.handlebars.renderTemplate = original;

    expect(renderedWith.map(option => option.value)).toEqual(["spikeOption"]);
  });

  test("a registered pool option is filtered out for a different roll type", async () => {
    const actor = makeRoller();
    registerPoolOption({ value: "psiOnly", label: "ep2e.spike.psi", when: context => context.rollType === "psi" });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    let renderedWith = null;
    const original = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (data?.poolOptions) renderedWith = data.poolOptions;
      return original(template, data);
    };

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    foundry.applications.handlebars.renderTemplate = original;

    expect(renderedWith).toEqual([]);
  });

  test("a registered roll source supplies the skill value used by the jamming comparison", () => {
    registerRollSource("spikeSource", {
      skillRoll: () => ({ rollvalue: 77, specname: "", poolType: "Vigor" })
    });
    const actor = makeRoller();

    expect(resolveSkillRollValue(actor.system, actor.items, { key: "infiltrate" }, "spikeSource")).toEqual(77);
    expect(resolveSkillRollValue(actor.system, actor.items, { key: "infiltrate" }, "unregistered")).not.toEqual(77);
  });
});

describe("RollCheck without brewStatus", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("a roll completes normally when systemOptions carries no brewStatus at all", async () => {
    const actor = makeRoller();
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, { askForOptions: false, optionsSettings: false }, null, "skill");

    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(global.__ep.createdMessages[0].flags.eclipsephase.roll.rolledFrom).toEqual("skill");
  });
});

describe("RollCheck skipDialog seam", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("presetOptions answers the roll without opening a dialog", async () => {
    const actor = makeRoller();
    seedRolls([42]);

    await RollCheck(
      skillDataset(),
      actor.system,
      actor,
      { skipDialog: true, presetOptions: plainDialogAnswer() },
      null,
      "skill"
    );

    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(global.__ep.createdMessages[0].flags.eclipsephase.roll.rolledFrom).toEqual("skill");
  });

  test("a preset globalMod reaches the roll the same way a dialog answer would", async () => {
    const actor = makeRoller();
    seedRolls([42]);

    await RollCheck(
      skillDataset(),
      actor.system,
      actor,
      { skipDialog: true, presetOptions: plainDialogAnswer({ globalMod: -10 }) },
      null,
      "skill"
    );

    const card = global.__ep.createdMessages[0];
    expect(card.content).toContain("-10");
  });

  test.each([["+20", 20], ["- 10", -10], ["much", null], ["", null]])("a global modifier typed as %p counts as %p", async (typed, expected) => {
    const actor = makeRoller();
    seedDialogs(plainDialogAnswer({ globalMod: typed }));
    seedRolls([42]);
    let task;
    Hooks.on("eclipsephase.preRoll", context => { task = context.task; });

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    const row = task.modifiers.find(modifier => modifier.text === "ep2e.roll.announce.global");
    expect(row?.value ?? null).toBe(expected);
  });

  test("a goon's roll offers its threat points and no Flex", async () => {
    const goon = makeActor({ type: "goon", name: "Thug", system: { threatLevel: { current: 3 } } });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);
    let pool;
    Hooks.on("eclipsephase.preRoll", context => { pool = context.pool; });

    await RollCheck(skillDataset(), goon.system, goon, SYSTEM_OPTIONS, null, "skill");

    expect([pool.skillPoolValue, pool.flexPoolValue]).toEqual([3, 0]);
  });

  test.each([["npc", "ref", "vigor"], ["character", "cog", "insight"]])("a %s's Field skill draws on the pool of its aptitude %s", async (type, apttype, expected) => {
    const actor = makeActor({ type, name: "Pilot" });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);
    let pool;
    Hooks.on("eclipsephase.preRoll", context => { pool = context.pool; });

    await RollCheck(skillDataset({ key: "Pilot: Groundcraft", pooltype: undefined, apttype }), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(pool.updatePoolPath).toBe(`system.pools.${expected}.value`);
  });

  test("a skill with the aptitude Soft offers Flex alone and spends it", async () => {
    const actor = makeRoller();
    actor.system.pools.flex.value = 1;
    seedDialogs(plainDialogAnswer({ usePool: "flex" }));
    seedRolls([42]);
    let pool;
    Hooks.on("eclipsephase.preRoll", context => { pool = { ...context.pool }; });

    await RollCheck(skillDataset({ key: "Chess", pooltype: undefined, apttype: "soft" }), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect([pool.skillPoolValue, pool.updateFlexPath]).toEqual([0, "system.pools.flex.value"]);
    expect(actor.system.pools.flex.value).toBe(0);
  });
});

describe("who sees a roll the GM makes for a player's character", () => {
  let realUsers;
  beforeEach(() => {
    resetWorld();
    resetRegistry();
    realUsers = game.users;
    game.users = Object.assign([{ id: "gm1", isGM: true }, { id: "p1", isGM: false }, { id: "p2", isGM: false }], { get: () => null });
  });
  afterEach(() => { game.users = realUsers; });

  test.each([
    ["private", true],
    ["blind", false],
    ["public", false]
  ])("a %s roll reaches the character's player: %s, and never a player who does not own it", async (rollMode, shown) => {
    const actor = makeRoller();
    actor.ownership = { default: 0, p1: 3 };
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, { skipDialog: true, presetOptions: plainDialogAnswer({ rollMode }) }, null, "skill");

    const whisper = global.__ep.createdMessages[0].whisper ?? [];
    expect(whisper.includes("p1")).toBe(shown);
    expect(whisper.includes("p2")).toBe(false);
  });
});

describe("a module's own chat-context block", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("a preRoll handler's flags land whole in the stored roll context", async () => {
    const actor = makeRoller();
    Hooks.on("eclipsephase.preRoll", context => {
      context.flags.shop = { shopUuid: "Actor.shop0001", redeemLevels: 2 };
    });
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    const stored = global.__ep.createdMessages[0].flags.eclipsephase.roll;
    expect(stored.shop).toEqual({ shopUuid: "Actor.shop0001", redeemLevels: 2 });
    expect(stored.item.weaponId).toEqual("");
  });
});

describe("modifiers to all actions", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * The roller, under a running dose of a drug that costs every action something.
   * @param {String} name - The drug's name
   * @param {String} value - The modifier
   * @returns {Object} The prepared actor
   */
  function dosedRoller(name, value) {
    const actor = makeRoller();
    actor._source.effects = [];
    actor.effects.push(new ActiveEffect({
      name,
      duration: { value: 1, units: "hours" },
      changes: [{ key: "system.mods.globalMod", value, type: "add" }],
      flags: { eclipsephase: { dose: { name } } }
    }, { parent: actor }));
    actor.prepareData();
    return actor;
  }

  test("a running dose's penalty lands on every check as intoxicated, naming the drug beneath", async () => {
    const actor = dosedRoller("Twitch", "-20");
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    const card = global.__ep.createdMessages[0];
    expect(card.content).toContain("ep2e.roll.announce.intoxicated");
    expect(card.content).toContain("Twitch (-20)");
    expect(card.content).toContain("ep-mod-breakdown");
  });

  test("a check by a vehicle's own skill is not the ego acting, and is left alone", async () => {
    const actor = dosedRoller("Twitch", "-20");
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "vehicleSkill");

    expect(global.__ep.createdMessages[0].content).not.toContain("Twitch");
  });

  test("without a dose nothing is added", async () => {
    const actor = makeRoller();
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);

    await RollCheck(skillDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(global.__ep.createdMessages[0].content).not.toContain("ep2e.roll.announce.globalEffects");
  });
});

describe("modifiers to physical or mental actions", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * The roller under a condition from the catalogue, as the token HUD would set it.
   * @param {String} id - The condition id
   * @returns {Object} The prepared actor
   */
  function conditionedRoller(id) {
    const actor = makeRoller();
    const status = conditionStatusEffects().find(entry => entry.id === id);
    actor._source.effects = [];
    actor.effects.push(new ActiveEffect({ ...status, name: id, statuses: [id] }, { parent: actor }));
    actor.prepareData();
    actor.statuses = new Set([id]);
    return actor;
  }

  /**
   * Rolls a dataset and returns the card's content.
   * @param {Object} actor - The roller
   * @param {Object} dataset - The roll's dataset
   * @param {String} [rolledFrom] - Where the roll comes from
   * @returns {Promise<String>} The card's content
   */
  async function rolledCard(actor, dataset, rolledFrom = "skill") {
    seedDialogs(plainDialogAnswer());
    seedRolls([42]);
    await RollCheck(dataset, actor.system, actor, SYSTEM_OPTIONS, null, rolledFrom);
    return global.__ep.createdMessages.at(-1).content;
  }

  test("Stunned costs a Vigor skill -30 and an Insight skill -10", async () => {
    const actor = conditionedRoller("stunned");
    const physical = await rolledCard(actor, skillDataset());
    const mental = await rolledCard(actor, skillDataset({ name: "Interface", key: "interface", pooltype: "Insight" }));

    expect(physical).toContain("stunned");
    expect(physical).toContain("-30");
    expect(physical).not.toContain("-10");
    expect(mental).toContain("stunned");
    expect(mental).toContain("-10");
    expect(mental).not.toContain("-30");
  });

  test("a check goes by its aptitude: SOM is physical, WIL mental", async () => {
    const actor = conditionedRoller("blinded");
    const som = await rolledCard(actor, skillDataset({ name: "SOM", key: "system.aptitudes.som.value", apttype: "som", pooltype: undefined }));
    const wil = await rolledCard(actor, skillDataset({ name: "WIL", key: "system.aptitudes.wil.value", apttype: "wil", pooltype: undefined }));

    expect(som).toContain("blinded");
    expect(wil).not.toContain("blinded");
  });

  test("a vehicle's own skill takes neither", async () => {
    const actor = conditionedRoller("stunned");
    expect(await rolledCard(actor, skillDataset(), "vehicleSkill")).not.toContain("stunned");
  });

  test("Deafened costs Perceive -30 and leaves other skills alone", async () => {
    const actor = conditionedRoller("deafened");
    const perceive = await rolledCard(actor, skillDataset({ name: "Perceive", key: "perceive", pooltype: "Insight" }));
    const other = await rolledCard(actor, skillDataset({ name: "Interface", key: "interface", pooltype: "Insight" }));

    expect(perceive).toContain("ep2e.conditions.deafened.name");
    expect(other).not.toContain("ep2e.conditions.deafened.name");
  });

  test("encumbrance hinders physical actions only", async () => {
    const actor = makeRoller();
    actor.system.physical.mainArmorMalus = 20;
    const physical = await rolledCard(actor, skillDataset());
    const mental = await rolledCard(actor, skillDataset({ name: "Interface", key: "interface", pooltype: "Insight" }));

    expect(physical).toContain("ep2e.roll.announce.encumberance");
    expect(mental).not.toContain("ep2e.roll.announce.encumberance");
  });
});

describe("the roll dialog", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * Runs a check while recording which dialog template it opened.
   * @param {Object} dataset - The dataset a sheet click hands RollCheck
   * @param {Object} answer - What the dialog answers
   * @returns {Promise<String[]>} The templates rendered, in order
   */
  async function checkRecordingTemplates(dataset, answer) {
    const actor = makeRoller();
    const rendered = [];
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      rendered.push(template);
      return realRender(template, data);
    };
    seedDialogs(answer);
    seedRolls([42]);
    try {
      await RollCheck(dataset, actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    return rendered;
  }

  test.each([
    ["infiltrate", "systems/eclipsephase/templates/chat/skill-test-dialog.html"],
    ["fray", "systems/eclipsephase/templates/chat/skill-test-dialog.html"],
    ["guns", "systems/eclipsephase/templates/chat/gun-test-dialog.html"],
    ["melee", "systems/eclipsephase/templates/chat/melee-test-dialog.html"]
  ])("a %s check opens its own dialog", async (key, template) => {
    const rendered = await checkRecordingTemplates(skillDataset({ key }), { cancelled: true });

    expect(rendered[0]).toEqual(template);
  });

  test("cancelling the dialog rolls nothing and posts nothing", async () => {
    await checkRecordingTemplates(skillDataset(), { cancelled: true });

    expect(global.__ep.createdMessages).toHaveLength(0);
  });

  test("a specialization ticked in the dialog adds its +10", async () => {
    await checkRecordingTemplates(skillDataset(), plainDialogAnswer({ useSpec: true }));

    expect(global.__ep.createdMessages[0].content).toContain("ep2e.roll.announce.specialization");
  });

  test("a favor difficulty picked in the dialog lands on the roll", async () => {
    await checkRecordingTemplates(skillDataset(), plainDialogAnswer({ favorMod: "-20" }));

    expect(global.__ep.createdMessages[0].content).toContain("ep2e.roll.announce.favor");
  });

  test("a favor difficulty the sheet locked wins over the dialog, even when it is Moderate", async () => {
    const actor = makeRoller();
    seedDialogs(plainDialogAnswer({ favorMod: "-30" }));
    seedRolls([42]);
    let seen = null;
    Hooks.on("eclipsephase.preRoll", context => { seen = context.options.favorMod; });

    await RollCheck(skillDataset({ favorDifficultyLocked: true, favorDifficultyModifier: 0 }), actor.system, actor, SYSTEM_OPTIONS, null, "skill");

    expect(seen).toEqual(0);
  });
});

describe("drug options in the roll dialog", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * The roller under a dose of CR Gas: -20 to all actions, and -30 on sight-based Perceive that
   * replaces it when ticked.
   * @returns {Object} The prepared actor
   */
  function gassedRoller() {
    const actor = makeRoller();
    actor.effects.push(new ActiveEffect({
      _id: "crgas1", name: "CR Gas", duration: { value: 1, units: "hours" },
      changes: [{ key: "system.mods.globalMod", value: "-20", type: "add" }],
      flags: { eclipsephase: { dose: { name: "CR Gas", rollOptions: [{ id: "sight", label: "ep2e.item.drug.rollOptions.crgasSight", value: -30, appliesTo: ["perceive"], replacesGlobal: true }] } } }
    }, { parent: actor }));
    actor.prepareData();
    return actor;
  }

  /**
   * Rolls a check while recording what the dialog was rendered with.
   * @param {Object} actor - The roller
   * @param {Object} dataset - The check's dataset
   * @param {Object} answer - What the dialog answers
   * @returns {Promise<Object>} The dialog data and the posted card
   */
  async function rollRecording(actor, dataset, answer) {
    let dialogData = null;
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (String(template).includes("test-dialog")) dialogData = data;
      return realRender(template, data);
    };
    seedDialogs(answer);
    seedRolls([42]);
    try {
      await RollCheck(dataset, actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    return { dialogData, card: global.__ep.createdMessages[0] };
  }

  test("a Perceive check offers the option, a Guns check does not", async () => {
    const actor = gassedRoller();

    const perceive = await rollRecording(actor, skillDataset({ key: "perceive", name: "Perceive" }), { cancelled: true });
    const guns = await rollRecording(actor, skillDataset({ key: "guns", name: "Guns" }), { cancelled: true });

    expect(perceive.dialogData.doseOptions.map(entry => entry.field)).toEqual(["doseOption-crgas1-sight"]);
    expect(guns.dialogData.doseOptions).toEqual([]);
  });

  test("ticked, it lands on the roll in place of the drug's own -20", async () => {
    const { card } = await rollRecording(gassedRoller(), skillDataset({ key: "perceive", name: "Perceive" }), plainDialogAnswer({ "doseOption-crgas1-sight": true }));

    expect(card.content).toContain("ep2e.item.drug.rollOptions.crgasSight");
    expect(card.content).toContain("-30");
    expect(card.content).not.toContain("ep2e.roll.announce.intoxicated");
  });

  test("left unticked, the drug's -20 stays and the option adds nothing", async () => {
    const { card } = await rollRecording(gassedRoller(), skillDataset({ key: "perceive", name: "Perceive" }), plainDialogAnswer());

    expect(card.content).toContain("ep2e.roll.announce.intoxicated");
    expect(card.content).not.toContain("ep2e.item.drug.rollOptions.crgasSight");
  });
});

describe("ware options in the roll dialog", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * A roller sleeved in morph1 with Grip Pads, plus Enhanced Hearing left in a spare morph.
   * @returns {Object} The prepared actor
   */
  function augmentedRoller() {
    return makeActor({
      type: "character",
      name: "Roller",
      system: { activeMorph: "morph1", aptitudes: { som: { value: 15 } }, skillsVig: { athletics: { value: 40 } }, pools: { vigor: { value: 2 } } },
      items: [
        { _id: "morph1", name: "Morph", type: "morph", system: { type: "bio" } },
        { _id: "morph2", name: "Spare", type: "morph", system: { type: "bio" } },
        { _id: "grip1", name: "Grip Pads", type: "ware", system: { boundTo: "morph1", rollOptions: [{ id: "climb", label: "ep2e.item.ware.rollOptions.climbing", value: 30, appliesTo: ["athletics"] }] } },
        { _id: "ear1", name: "Enhanced Hearing", type: "ware", system: { boundTo: "morph2", rollOptions: [{ id: "hearing", label: "ep2e.item.ware.rollOptions.hearing", value: 10, appliesTo: ["perceive", "athletics"] }] } }
      ]
    });
  }

  /**
   * Rolls a check while recording what the dialog was rendered with.
   * @param {Object} actor - The roller
   * @param {Object} answer - What the dialog answers
   * @returns {Promise<Object>} The dialog data and the posted card
   */
  async function climb(actor, answer) {
    let dialogData = null;
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (String(template).includes("test-dialog")) dialogData = data;
      return realRender(template, data);
    };
    seedDialogs(answer);
    seedRolls([42]);
    try {
      await RollCheck(skillDataset({ key: "athletics", name: "Athletics" }), actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    return { dialogData, card: global.__ep.createdMessages[0] };
  }

  test("ware in the active body offers its option in a block of its own; ware in another body does not", async () => {
    const { dialogData } = await climb(augmentedRoller(), { cancelled: true });

    expect(dialogData.wareOptions.map(entry => entry.field)).toEqual(["wareOption-grip1-climb"]);
    expect(dialogData.doseOptions).toEqual([]);
  });

  test("ticked, it lands on the roll under the ware's name", async () => {
    const { card } = await climb(augmentedRoller(), plainDialogAnswer({ "wareOption-grip1-climb": true }));

    expect(card.content).toContain("Grip Pads");
    expect(card.content).toContain("ep2e.item.ware.rollOptions.climbing");
  });
});

describe("trait options against exsurgent infection in the roll dialog (Core p.73, p.78)", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  const DOMINANT_STRAIN = "traits/Dominant_Strain_U7dtpr9ElC9ym95p.json";
  const INFECTION_RISK_I = "traits/Infection_Risk_I_vyQfPMEcxzGfSWoT.json";
  const INFECTION_RISK_II = "traits/Infection_Risk_II_Kk47neByZ18s6vLL.json";

  /**
   * A character carrying compendium traits, its Infection Rating at the given value.
   * @param {String[]} packItems - The traits' sources
   * @param {Number} [infection] - Its Infection Rating
   * @returns {Object} The prepared actor
   */
  function bearer(packItems, infection = 0) {
    return makeActor({ type: "npc", name: "Bearer", system: { aptitudes: { int: { value: 15 }, som: { value: 15 }, cog: { value: 15 } }, psiStrain: { infection } }, packItems });
  }

  /**
   * The dataset of an aptitude check, as the health bar hands it over.
   * @param {String} aptitude - The aptitude key
   * @returns {Object} The dataset
   */
  function aptitudeDataset(aptitude) {
    return { name: aptitude.toUpperCase(), key: `system.aptitudes.${aptitude}.value`, apttype: aptitude, type: "skill", rollvalue: 45 };
  }

  test("Dominant Strain adds +10, +20 from an Infection Rating of 33 and +30 from 66", () => {
    expect([0, 32, 33, 65, 66, 100].map(dominantStrainValue)).toEqual([10, 10, 20, 20, 30, 30]);
    expect(traitRollOptions(bearer([DOMINANT_STRAIN], 40), aptitudeDataset("int")).map(entry => [entry.drug, entry.option.value, entry.option.label])).toEqual([["Dominant Strain", 20, "ep2e.roll.dialog.resistInfection"]]);
  });

  test("Dominant Strain fits INT and SOM checks, Infection Risk SOM checks alone, and neither a skill or another aptitude", () => {
    const actor = bearer([DOMINANT_STRAIN, INFECTION_RISK_I, INFECTION_RISK_II]);
    const offered = dataset => traitRollOptions(actor, dataset).map(entry => `${entry.drug} ${entry.shown}`);

    expect(offered(aptitudeDataset("som"))).toEqual(["Dominant Strain +10", "Infection Risk I -10", "Infection Risk II -20"]);
    expect(offered(aptitudeDataset("int"))).toEqual(["Dominant Strain +10"]);
    expect(offered(aptitudeDataset("cog"))).toEqual([]);
    expect(offered({ key: "athletics", apttype: "som" })).toEqual([]);
  });

  test("the dialog offers them unticked, and a ticked one lands on the roll under the trait's name", async () => {
    const actor = bearer([DOMINANT_STRAIN], 70);
    let dialogData = null;
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (String(template).includes("test-dialog")) dialogData = data;
      return realRender(template, data);
    };
    const field = traitRollOptions(actor, aptitudeDataset("som"))[0].field;
    seedDialogs(plainDialogAnswer({ [field]: true }));
    seedRolls([42]);
    try {
      await RollCheck(aptitudeDataset("som"), actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    const card = global.__ep.createdMessages[0];

    expect(dialogData.traitOptions.map(entry => entry.field)).toEqual([field]);
    expect(card.content).toContain("Dominant Strain");
    expect(card.content).toContain("+30");
  });
});

describe("a drug option that applies on its own", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  test("Randomizer lands on a social test without being ticked, and is not offered in the dialog", async () => {
    const actor = makeRoller();
    actor.effects.push(new ActiveEffect({
      _id: "rnd1", name: "Randomizer", duration: { value: 1, units: "hours" },
      flags: { eclipsephase: { dose: { name: "Randomizer", rollOptions: [{ id: "social", label: "ep2e.item.drug.rollOptions.randomizerSocial", value: 10, random: true, automatic: true, appliesTo: ["persuade"] }] } } }
    }, { parent: actor }));
    let dialogData = null;
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      if (String(template).includes("test-dialog")) dialogData = data;
      return realRender(template, data);
    };
    seedDialogs(plainDialogAnswer());
    seedRolls([2, 42]);
    try {
      await RollCheck(skillDataset({ key: "persuade", name: "Persuade" }), actor.system, actor, SYSTEM_OPTIONS, null, "skill");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }

    expect(dialogData.doseOptions).toEqual([]);
    expect(global.__ep.createdMessages[0].content).toContain("ep2e.item.drug.rollOptions.randomizerSocial");
  });
});

describe("Ignore All Modifiers", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * Rolls Infiltrate with every kind of modifier on it: a wound, the global one and one a hook adds.
   * @param {String} usePool - The pool choice of the dialog
   * @param {Number} vigor - The Vigor points at hand
   * @returns {Promise<Object>} labels of the card's modifiers, what the hook saw, and the points left
   */
  async function rolledWith(usePool, vigor = 2) {
    const actor = makeActor({ type: "character", system: { physical: { wounds: 1 }, pools: { vigor: { value: vigor } } } });
    let seen = null;
    Hooks.on("eclipsephase.preRoll", context => {
      seen = context.ignoresModifiers;
      context.modifiers.push({ text: "x.fromHook", value: -30 });
    });
    seedRolls([42]);
    await RollCheck(skillDataset(), actor.system, actor, { skipDialog: true, presetOptions: plainDialogAnswer({ usePool, globalMod: -10 }) }, null, "skill");
    const card = global.__ep.createdMessages.at(-1);
    return { labels: (card.getFlag("eclipsephase", "taskCard").data.modifiers ?? []).map(modifier => modifier.text), seen, left: actor.system.pools.vigor.value };
  }

  test("skips what a hook adds as well as the system's own, and tells the hook", async () => {
    expect(await rolledWith("poolIgnore")).toEqual({ labels: [], seen: true, left: 1 });
  });

  test("any other choice keeps them all", async () => {
    const { labels, seen } = await rolledWith("");

    expect(labels).toEqual(expect.arrayContaining(["ep2e.roll.announce.global", "ep2e.roll.announce.woundModifier", "x.fromHook"]));
    expect(seen).toBe(false);
  });

  test("without a point to pay for it, the modifiers count", async () => {
    const { labels, seen } = await rolledWith("poolIgnore", 0);

    expect(labels).toContain("x.fromHook");
    expect(seen).toBe(false);
  });
});

describe("firing a weapon", () => {
  beforeEach(() => { resetWorld(); resetRegistry(); });

  /**
   * Fires a rifle holding the given rounds, with a Vigor point put into the roll.
   * @param {Number} rounds - The rounds loaded
   * @param {Object} answer - The dialog's further values
   * @param {String[]} [statuses] - Conditions the shooter is under
   * @returns {Promise<Object>} rounds and vigor left, and the roll cards posted
   */
  async function fire(rounds, answer, statuses = []) {
    const actor = makeActor({
      type: "character",
      system: { pools: { vigor: { value: 2 } } },
      items: [{ _id: "gun1", name: "Rifle", type: "rangedWeapon", system: { active: true, ammoMin: rounds, ammoSelected: { name: "Standard" } } }]
    });
    actor.statuses = new Set(statuses);
    const weapon = {
      weapon: actor.items.get("gun1"), weaponID: "gun1", weaponName: "Rifle", weaponDamage: "2d10", weaponType: "ranged", rolledFrom: "rangedWeapon",
      currentAmmo: rounds, weaponTraits: { additionalEffects: {}, automatedEffects: {}, confirmationEffects: {} }, weaponMode: "1"
    };
    seedRolls([42]);
    await RollCheck(skillDataset({ name: "Guns", key: "guns" }), actor.system, actor, { skipDialog: true, presetOptions: plainDialogAnswer({ usePool: "pool", smartlink: true, preTargets: false, ...answer }) }, weapon, "rangedWeapon");
    const cards = global.__ep.createdMessages.filter(message => message.flags?.eclipsephase?.roll);
    return { rounds: actor.items.get("gun1").system.ammoMin, vigor: actor.system.pools.vigor.value, cards };
  }

  test("a weapon with too few rounds is refused before a pool point is spent or a die is rolled", async () => {
    const { rounds, vigor, cards } = await fire(2, { attackMode: "burst" });

    expect([rounds, vigor, cards.length]).toEqual([2, 2, 0]);
    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(global.__ep.createdMessages[0].content).toContain("ep2e.roll.announce.combat.ranged.reloadNeeded");
  });

  test("a blinded shooter with an empty weapon is refused before the Perceive Test", async () => {
    const { cards } = await fire(0, { attackMode: "single" }, ["blinded"]);

    expect(cards).toHaveLength(0);
    expect(global.__ep.createdMessages).toHaveLength(1);
  });

  test("the last rounds can still be fired, and cost what the mode fires", async () => {
    const { rounds, vigor, cards } = await fire(3, { attackMode: "burst" });

    expect([rounds, vigor, cards.length]).toEqual([0, 1, 1]);
  });

  test.each(["pool", "poolIgnore"])("suppressive fire spends no point on the greyed-out choice %s, and keeps range and wounds", async usePool => {
    const { rounds, vigor, cards } = await fire(30, { attackMode: "suppressive", usePool, range: "range", globalMod: 20 });

    expect([rounds, vigor]).toEqual([10, 2]);
    expect(cards[0].flags.eclipsephase.taskCard.data.modifiers.map(modifier => modifier.text)).toEqual(["ep2e.roll.announce.combat.ranged.range"]);
  });

  test("the guns dialog without a weapon rolls with everything ticked, in melee at -10", async () => {
    const actor = makeRoller();
    seedRolls([42]);
    const ticked = { attackMode: null, inMelee: true, running: true, coverAttacker: true, superiorPosition: true, calledShot: true, prone: true, hiddenDefender: true, aim: "quick", size: "s", range: "pointBlank", coverDefender: "minor", visualImpairment: "minor", ammoEffect: "ammoSkillModifier" };

    await RollCheck(skillDataset({ name: "Guns", key: "guns" }), actor.system, actor, { skipDialog: true, presetOptions: plainDialogAnswer(ticked) }, null, null);

    const { modifiers } = global.__ep.createdMessages[0].flags.eclipsephase.taskCard.data;
    expect(modifiers.find(modifier => modifier.text === "ep2e.roll.announce.combat.ranged.inMelee").value).toMatch(/10/);
  });
});

describe("the fields of the roll dialogs", () => {
  test("every field a roll dialog names is one the roll reads, so none is silently ignored", () => {
    const fs = require("fs");
    const path = require("path");
    const dialogs = ["gun-test-dialog.html", "melee-test-dialog.html", "skill-test-dialog.html", "partials/general-modifiers.html"];
    const unread = dialogs.flatMap(file => {
      const markup = fs.readFileSync(path.join(__dirname, "../../templates/chat", file), "utf8");
      return Array.from(markup.matchAll(/\bname="([^"{]+)"/g), match => match[1]).filter(name => !DIALOG_FIELDS.includes(name)).map(name => `${file}: ${name}`);
    });

    expect(unread).toEqual([]);
  });
});
