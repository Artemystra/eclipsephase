import { RollCheck } from "../../module/rolls/dice.js";
import { rollPsiEffect, confirmChiPush } from "../../module/rolls/psi.js";
import { resetStrainFamilies, registerCoreStrainFamilies, registerStrainFamily } from "../../module/rolls/strain-families.js";
import { resetRegistry } from "../../module/api/registry.js";
import { makeActor, resetWorld, seedRolls, seedDialogs } from "../setup/factories.js";

const SYSTEM_OPTIONS = { askForOptions: false, optionsSettings: false };
const CYBERBRAIN = "flags.eclipsephase.grantsCyberbrain";

/**
 * A psi-capable actor sleeved in one body, optionally carrying a Cyberbrain.
 * @param {Object} options - nervousSystem is "bio", "synth" or "info"; family is what the sleight
 *   names; type is "character", "npc" or "goon"
 * @returns {Object} The prepared actor
 */
function makeSleightUser({ nervousSystem = "bio", cyberbrain = false, family = "psi", type = "character" } = {}) {
  const items = [
    { _id: "morph1", name: "Body", type: "morph", system: { type: nervousSystem, dur: 30 } },
    {
      _id: "sleight1", name: "Test Sleight", type: "aspect",
      system: { strainFamily: family, psiType: "chi", infection: 0, description: "", actionName: "", durationName: "" }
    }
  ];
  if (cyberbrain) {
    items.push({
      _id: "brain", name: "Cyberbrain", type: "ware",
      system: { boundTo: "morph1" },
      effects: [{ name: "Cyberbrain", system: { changes: [{ key: CYBERBRAIN, value: "true", type: "override" }] } }]
    });
  }
  const archetype = family === "ki" ? "crucible" : "architect";
  const influence = Object.fromEntries([2, 3, 4, 5, 6].map(n => [`influence${n}`, { label: "motivation", description: "none" }]));

  return makeActor({
    type,
    name: "Sleight User",
    system: {
      subStrain: { label: archetype, byArchetype: { [archetype]: influence } },
      activeMorph: "morph1",
      aptitudes: { wil: { value: 15 }, cog: { value: 15 }, int: { value: 15 }, sav: { value: 15 }, som: { value: 15 }, ref: { value: 15 } },
      psiStrain: { infection: 10 },
      pools: { insight: { value: 2 }, flex: { value: 0 } }
    },
    items
  });
}

/**
 * The dataset the psi tab hands to RollCheck for a sleight.
 * @returns {Object} The dataset
 */
function sleightDataset() {
  return { name: "Test Sleight", key: "psi", type: "psi", rollvalue: 50, itemid: "sleight1", pooltype: "Insight" };
}

beforeEach(() => {
  resetWorld();
  resetRegistry();
  resetStrainFamilies();
  registerCoreStrainFamilies();
  seedDialogs([{ rollMode: "public", usePool: "", globalMod: 0 }]);
  seedRolls([40]);
});

describe("a sleight the body cannot carry is refused before it rolls", () => {

  test("Psi from inside a Cyberbrain does not roll", async () => {
    const actor = makeSleightUser({ nervousSystem: "synth", cyberbrain: true, family: "psi" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(global.__ep.createdMessages.length).toEqual(0);
    expect(global.__ep.notifications.warn).toContain("ep2e.roll.announce.psi.noBioBrain");
  });

  test("a family no module registered does not roll either", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "gamma-wave" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(global.__ep.createdMessages.length).toEqual(0);
    expect(global.__ep.notifications.warn).toContain("ep2e.roll.announce.strainFamilyMissing");
  });

  test("the same sleight rolls once the body suits it", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(global.__ep.createdMessages.length).toEqual(1);
    expect(global.__ep.notifications.warn).toEqual([]);
  });
});

describe("the substrate mismatch penalty", () => {
  /**
   * The breakdown a finished roll rendered into its card. Modifiers live in the rendered card, not
   * in the stored context, so this is where a penalty has to be looked for.
   * @returns {String} The card's content
   */
  function lastBreakdown() {
    return global.__ep.createdMessages.at(-1)?.content ?? "";
  }

  test("Psi in a synthetic body takes -30 under its own label", async () => {
    const actor = makeSleightUser({ nervousSystem: "synth", family: "psi" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(lastBreakdown()).toContain("ep2e.roll.announce.psi.substrateMismatch");
    expect(lastBreakdown()).toContain("-30");
  });


  test("a body that suits the family takes no penalty", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(lastBreakdown()).not.toContain("substrateMismatch");
  });
});

describe("a family registered by something other than the core", () => {
  test("its own substrate rule decides, not Psi's", async () => {
    registerStrainFamily("static", {
      label: "x.label",
      tabLabel: "x.tab",
      substrate: () => ({ blocked: true, jamBlocked: false, penalised: false, reasonKey: "x.blocked", tooltipKey: "x.tip" }),
      mismatchKey: "x.mismatch"
    });
    const actor = makeSleightUser({ nervousSystem: "bio", family: "static" });
    await RollCheck(sleightDataset(), actor.system, actor, SYSTEM_OPTIONS, null, "psi");

    expect(global.__ep.createdMessages.length).toEqual(0);
    expect(global.__ep.notifications.warn).toContain("x.blocked");
  });
});

describe("where feedback damage lands", () => {
  /**
   * Records every update a sleight user is asked to apply, so the tracks the feedback wrote to
   * can be read back without a real document.
   * @param {Object} options - Passed through to makeSleightUser
   * @returns {Object} The actor, carrying its updates in appliedUpdates
   */
  function recordingUser(options) {
    const actor = makeSleightUser(options);
    actor.appliedUpdates = [];
    const realUpdate = actor.update.bind(actor);
    actor.update = async changes => {
      actor.appliedUpdates.push(changes);
      return realUpdate(changes);
    };
    return actor;
  }

  /**
   * The keys of every update applied to an actor.
   * @param {Object} actor - The recording actor
   * @returns {String[]} The keys
   */
  function updatedKeys(actor) {
    return actor.appliedUpdates.flatMap(update => Object.keys(update));
  }

  test("Psi feedback hits Durability and wounds", async () => {
    const actor = recordingUser({ nervousSystem: "bio", family: "psi" });
    seedRolls([3, 3, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(updatedKeys(actor)).toEqual(expect.arrayContaining(["system.health.physical.value", "system.physical.wounds"]));
    expect(updatedKeys(actor)).not.toContain("system.health.mental.value");
  });

  test.each(["npc", "goon"])("a pushed sleight's feedback lands on an %s's Durability as on a character's", async type => {
    const actor = recordingUser({ nervousSystem: "bio", family: "psi", type });
    seedRolls([3, 3, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(actor.system.health.physical.value).toBeGreaterThan(0);
    expect(updatedKeys(actor)).toEqual(expect.arrayContaining(["system.health.physical.value", "system.physical.wounds"]));
  });

  /**
   * Registers a family whose feedback is stress, open to every body.
   * @returns {void}
   */
  function registerStressFamily() {
    registerStrainFamily("stressful", {
      substrate: () => ({ blocked: false, jamBlocked: false, penalised: false, reasonKey: "", tooltipKey: "" }),
      feedback: { target: "mental", copyKey: "x.feedback" }
    });
  }

  test("a family's stress feedback lands on an NPC's Lucidity track", async () => {
    registerStressFamily();
    const actor = recordingUser({ nervousSystem: "bio", family: "stressful", type: "npc" });
    seedRolls([3, 3, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(actor.system.health.mental.value).toBeGreaterThan(0);
    expect(updatedKeys(actor)).not.toContain("system.health.physical.value");
  });

  test("a goon keeps no stress, so stress feedback neither lands nor posts a damage card", async () => {
    registerStressFamily();
    const actor = recordingUser({ nervousSystem: "bio", family: "stressful", type: "goon" });
    const rendered = [];
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data = {}) => {
      rendered.push(String(template));
      return realRender(template, data);
    };
    seedRolls([3, 3, 4]);
    try {
      await rollPsiEffect(actor, game.user._id, true, {}, null, "public");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }

    expect(updatedKeys(actor)).not.toEqual(expect.arrayContaining(["system.health.mental.value"]));
    expect(updatedKeys(actor)).not.toContain("system.health.physical.value");
    expect(rendered.some(template => template.includes("damage-result"))).toBe(false);
  });

});

describe("a Chi push asks about the body for itself", () => {

  test("a family no module registered is refused", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "gamma-wave" });
    const before = actor.system.psiStrain.infection;
    await confirmChiPush(actor, "sleight1", "public");

    expect(actor.system.psiStrain.infection).toEqual(before);
    expect(global.__ep.notifications.warn).toContain("ep2e.roll.announce.strainFamilyMissing");
  });

  test("it goes ahead when the body suits the family", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    const before = actor.system.psiStrain.infection;
    seedRolls([3, 3]);
    await confirmChiPush(actor, "sleight1", "public");

    expect(actor.system.psiStrain.infection).toBeGreaterThan(before);
  });
});

describe("a third family's influence card", () => {
  /**
   * Runs one Infection Test to the influence card and reports what that card was given.
   * @param {Object} actor - The sleight user
   * @param {Number} result - The influence d6 result to force
   * @returns {Promise<Object>} The label and copy the card received
   */
  async function influenceCardFor(actor, result) {
    const captured = [];
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data = {}) => {
      if (String(template).includes("psi-influence")) captured.push(data);
      return realRender(template, data);
    };
    seedRolls([1, result]);
    try {
      await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    return captured.at(-1) ?? {};
  }

  /**
   * A sleight user belonging to a family the core does not own.
   * @param {String} family - The family id
   * @param {String} archetype - The sub-strain label
   * @returns {Object} The prepared actor
   */
  function thirdFamilyUser(family, archetype) {
    const actor = makeSleightUser({ nervousSystem: "bio", family });
    actor.system.subStrain.label = archetype;
    actor.system.psiStrain.infection = 90;
    return actor;
  }

  test("it uses its own resolver, not Psi's", async () => {
    registerStrainFamily("static", {
      substrate: () => ({ blocked: false, jamBlocked: false, penalised: false, reasonKey: "", tooltipKey: "" }),
      influence: () => ({ label: "x.label", copy: "x.copy", withRule: false })
    });

    const card = await influenceCardFor(thirdFamilyUser("static", "architect"), 3);

    expect(card.influenceLabel).toEqual("x.label");
    expect(card.influenceCopy).toEqual("x.copy");
  });

  test("a family with no resolver gets an empty card instead of Psi's rules", async () => {
    registerStrainFamily("silent", {
      substrate: () => ({ blocked: false, jamBlocked: false, penalised: false, reasonKey: "", tooltipKey: "" })
    });

    const card = await influenceCardFor(thirdFamilyUser("silent", "architect"), 3);

    expect(card.influenceLabel).toBeUndefined();
    expect(card.influenceCopy).toBeUndefined();
  });

  test("a sub-strain label of its own no longer throws inside the roll", async () => {
    registerStrainFamily("ownlabel", {
      substrate: () => ({ blocked: false, jamBlocked: false, penalised: false, reasonKey: "", tooltipKey: "" }),
      influence: result => ({ label: `own.${result}`, copy: "own.copy", withRule: false })
    });

    const card = await influenceCardFor(thirdFamilyUser("ownlabel", "somethingElse"), 4);

    expect(card.influenceLabel).toEqual("own.4");
  });
});
