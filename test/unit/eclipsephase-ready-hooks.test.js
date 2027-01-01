import { makeActor, makeItem } from "../setup/factories.js";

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
 * The system's own "ready" hook that reacts to the superBrew setting. Loading module/eclipsephase.js
 * registers several "ready" hooks; this finds the one this test cares about instead of running all
 * of them, since the others need far more of Foundry mocked than this test is about.
 * @returns {Function} The hook callback
 */
function findTaskResultTextReadyHook() {
  return global.__ep.hookHandlers.get("ready").find(fn => fn.toString().includes("registerTaskResultText"));
}

test("the entry point resolves every name its ready hooks reference", async () => {
  await import("../../module/eclipsephase.js");
  expect(findTaskResultTextReadyHook()).toBeInstanceOf(Function);
});

test("superBrew off leaves the RAW result text table in place", async () => {
  const { getTaskResultText, resetRegistry } = await import("../../module/api/registry.js");
  resetRegistry();
  global.__ep.setSetting("eclipsephase", "superBrew", false);

  findTaskResultTextReadyHook()();

  expect(getTaskResultText()).toBeNull();
});

test("superBrew on registers the homebrew result text table", async () => {
  const { getTaskResultText, resetRegistry } = await import("../../module/api/registry.js");
  const { HOMEBREW_TASK_RESULT_TEXT } = await import("../../module/rolls/dice.js");
  resetRegistry();
  global.__ep.setSetting("eclipsephase", "superBrew", true);

  findTaskResultTextReadyHook()();

  expect(getTaskResultText()).toBe(HOMEBREW_TASK_RESULT_TEXT);
});

describe("hooks that run on every client", () => {
  /**
   * One of the entry point's listeners for a hook, found by a word in its body.
   * @param {String} event - The hook
   * @param {String} marker - A word only that listener contains
   * @returns {Function} The listener
   */
  const listener = (event, marker) => global.__ep.hookHandlers.get(event).find(fn => fn.toString().includes(marker));

  afterEach(() => { game.user.isGM = true; });

  test("an actor another user created gets its default morph and ID from them, not from this client", async () => {
    await import("../../module/eclipsephase.js");
    const npc = makeActor({ type: "npc", name: "Fresh", ownership: { default: 0 } });
    const flat = makeItem({ type: "morph", name: "Flat" });
    game.packs.set("eclipsephase.morphs", { getDocument: async () => flat });
    game.user.isGM = false;

    await listener("createActor", "defaultMorphAdded")(npc, {}, "gm-user");

    expect(npc.items.size).toBe(0);
    expect(npc.getFlag("eclipsephase", "defaultMorphAdded")).toBeUndefined();
  });

  test.each(["character", "npc", "goon"])("a new %s starts with a morph, an ID and the morph's unarmed attack", async type => {
    await import("../../module/eclipsephase.js");
    const actor = makeActor({ type, name: "Fresh" });
    game.packs.set("eclipsephase.morphs", { getDocument: async () => makeItem({ type: "morph", name: "Flat", system: { type: "bio" } }) });
    const lookup = jest.spyOn(global, "fromUuid").mockImplementation(async uuid => uuid.endsWith("4fleiMM3O6GLst8Z") ? makeItem({ type: "ccWeapon", name: "Unarmed (Bio)", system: { slotType: "integrated" } }) : null);

    await listener("createActor", "defaultMorphAdded")(actor, {}, game.user.id);
    lookup.mockRestore();

    const fist = actor.items.find(item => item.type === "ccWeapon");
    expect(actor.items.map(item => item.type).sort()).toEqual(["ccWeapon", "id", "morph"]);
    expect([fist.name, fist.system.boundTo]).toEqual(["Unarmed (Bio)", type === "character" ? actor.system.activeMorph : "activeMorph"]);
  });

  test("a world morph another user created keeps its image on this client", async () => {
    await import("../../module/eclipsephase.js");
    const morph = makeItem({ type: "morph", name: "Splicer", img: "own.webp", ownership: { default: 0 } });
    game.user.isGM = false;

    await listener("createItem", "anObjectification")(morph, {}, "gm-user");

    expect(morph.img).toBe("own.webp");
  });
});

describe("the core's pool options", () => {
  /**
   * The pool options a psi roll of an actor offers, once the core has registered its own.
   * @param {Actor} actor - The actor rolling
   * @returns {Promise<String[]>} The option values
   */
  async function psiOptions(actor) {
    const { registerCoreRollSources } = await import("../../module/eclipsephase.js");
    const { applicablePoolOptions, resetRegistry } = await import("../../module/api/registry.js");
    resetRegistry();
    registerCoreRollSources();
    return applicablePoolOptions({ rollType: "psi", rolledFrom: "psiSleight", actor }).map(option => option.value);
  }

  const SLEIGHT = { _id: "s1", name: "Sense", type: "aspect", system: { psiType: "chi", strainFamily: "psi" } };

  test("Ignore Infection is offered only to an actor that has Psi", async () => {
    const plain = makeActor({ type: "npc", name: "Plain" });
    const trait = makeActor({ type: "character", name: "Async", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });
    const sleight = makeActor({ type: "npc", name: "Carrier", items: [SLEIGHT] });

    expect(await psiOptions(plain)).not.toContain("ignoreInfection");
    expect([await psiOptions(trait), await psiOptions(sleight)].map(values => values.includes("ignoreInfection"))).toEqual([true, true]);
  });

  test("a goon with Psi is not offered it, as a goon rolls no Infection Test", async () => {
    const trait = makeActor({ type: "goon", name: "Async Goon", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });
    const sleight = makeActor({ type: "goon", name: "Carrier Goon", items: [SLEIGHT] });

    expect([await psiOptions(trait), await psiOptions(sleight)].map(values => values.includes("ignoreInfection"))).toEqual([false, false]);
  });

  test("an exsurgent is not offered it, as it rolls no Infection Test (Core p.386)", async () => {
    const withPsiThree = makeActor({ type: "npc", name: "Exsurgent", packItems: ["traits/Psi_III_76L2ilXZtABhZ6yD.json"] });
    const withTrait = makeActor({ type: "npc", name: "Marked", items: [SLEIGHT], packItems: ["traits/Exsurgent_HY8psWOkZhTUwhLW.json"] });

    expect([await psiOptions(withPsiThree), await psiOptions(withTrait)].map(values => values.includes("ignoreInfection"))).toEqual([false, false]);
  });

  test("it is greyed out while the actor is immune to influences", async () => {
    const { registerCoreRollSources } = await import("../../module/eclipsephase.js");
    const { applicablePoolOptions, resetRegistry } = await import("../../module/api/registry.js");
    resetRegistry();
    registerCoreRollSources();
    const immune = makeActor({ type: "character", name: "Immune", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });
    await immune.update({ "flags.eclipsephase.influenceImmune": true });
    const greyed = actor => applicablePoolOptions({ rollType: "psi", rolledFrom: "psiSleight", actor }).find(option => option.value === "ignoreInfection").greyed;

    expect(greyed(immune)).toBe(true);
    expect(greyed(makeActor({ type: "character", name: "Open", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] }))).toBe(false);
  });

  test("it stays off a roll that is not a psi roll", async () => {
    const { registerCoreRollSources } = await import("../../module/eclipsephase.js");
    const { applicablePoolOptions, resetRegistry } = await import("../../module/api/registry.js");
    resetRegistry();
    registerCoreRollSources();
    const trait = makeActor({ type: "character", name: "Async", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });

    expect(applicablePoolOptions({ rollType: "deceive", actor: trait }).map(option => option.value)).not.toContain("ignoreInfection");
  });
});
