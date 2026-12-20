import { RollCheck } from "../../module/rolls/dice.js";
import { rollPsiEffect, confirmChiPush, chiPushPrompt, chooseInfluence, renderInfluenceCard, chooseCriticalExtra, interferenceFailures, pendingCount, wakeCheckoutTime, registerSleightAttacks, infectionWins, requestInterferenceCheck, acceptInterference, influenceImmune, immunityNoteKey, immunityRiseKey, rechargeInfection, controlInfluence, settleControlledInfluence } from "../../module/rolls/psi.js";
import { cardFailures, failCard } from "../../module/rolls/cards.js";
import { resetStrainFamilies, registerCoreStrainFamilies, registerStrainFamily } from "../../module/rolls/strain-families.js";
import { resetRegistry } from "../../module/api/registry.js";
import { makeActor, resetWorld, seedRolls, seedDialogs, loadPackItem } from "../setup/factories.js";

const SYSTEM_OPTIONS = { askForOptions: false, optionsSettings: false };
const CYBERBRAIN = "flags.eclipsephase.grantsCyberbrain";

/**
 * A psi-capable actor sleeved in one body, optionally carrying a Cyberbrain.
 * @param {Object} options - nervousSystem is "bio", "synth" or "info"; family is what the sleight
 *   names; type is "character", "npc" or "goon"; traits names traits it carries
 * @returns {Object} The prepared actor
 */
function makeSleightUser({ nervousSystem = "bio", cyberbrain = false, family = "psi", type = "character", traits = [] } = {}) {
  const items = [
    { _id: "morph1", name: "Body", type: "morph", system: { type: nervousSystem, dur: 30 } },
    {
      _id: "sleight1", name: "Test Sleight", type: "aspect",
      system: { strainFamily: family, psiType: "chi", infection: 0, description: "", actionName: "", durationName: "" }
    }
  ];
  items.push(...traits.map((name, index) => ({ _id: `trait${index}`, name, type: "traits", system: {} })));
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

describe("a critical Infection Test lets the GM choose the influence (Core p.276)", () => {
  /**
   * An async whose Infection Rating is high enough for a roll of 33 to be a critical success.
   * @returns {Object} The prepared actor
   */
  function criticalAsync() {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    actor.system.psiStrain.infection = 50;
    return actor;
  }

  /**
   * The card of the influence choice, once posted.
   * @returns {Object} The message carrying the psiInfluence flag
   */
  function choiceCard() {
    return global.__ep.createdMessages.find(message => message.getFlag("eclipsephase", "psiInfluence"));
  }

  test("no influence is rolled: the GM gets the sub-strain's six influences on a card", async () => {
    const actor = criticalAsync();
    seedRolls([33, 6]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    const state = choiceCard().getFlag("eclipsephase", "psiInfluence");
    expect(state.choices.map(choice => choice.slot)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(state.chosen).toBeNull();
    expect(choiceCard().content).toContain("ep2e.roll.dialog.push.influenceChoice");
    expect(choiceCard().content).toContain("gmOnlyControl");
    expect(global.__ep.createdMessages.some(message => String(message.content).includes("ep2e.roll.dialog.push.effectReceived"))).toBe(false);
  });

  test("a pushed sleight's feedback waits for the choice", async () => {
    const actor = criticalAsync();
    seedRolls([33, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(actor.system.health.physical.value).toBe(0);
  });

  test("the GM's pick turns the card into the chosen influence, with no buttons left", async () => {
    const actor = criticalAsync();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    const card = choiceCard();
    const picked = card.getFlag("eclipsephase", "psiInfluence").choices.find(choice => choice.slot === 3);

    expect(await chooseInfluence(card, 3)).toBe(true);
    expect(card.getFlag("eclipsephase", "psiInfluence").chosen).toBe(3);
    expect(card.content).toContain(picked.copy);
    expect(card.content).toContain("ep2e.roll.dialog.push.chosenByGm");
    expect(card.content).not.toContain("influenceChoice");
    expect(actor.system.health.physical.value).toBe(0);
  });

  test.each([[1, 9], [4, 3]])("a pushed sleight whose GM picks %i takes its feedback then", async (slot, damage) => {
    const actor = criticalAsync();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");
    seedRolls([damage]);
    await chooseInfluence(choiceCard(), slot);

    expect(actor.system.health.physical.value).toBe(damage);
  });

  test("an influence of 1 alone deals its damage when the sleight was not pushed", async () => {
    const actor = criticalAsync();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    seedRolls([5]);
    await chooseInfluence(choiceCard(), 1);

    expect(actor.system.health.physical.value).toBe(5);
  });

  test("only a GM can pick, and only once", async () => {
    const actor = criticalAsync();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");
    const card = choiceCard();

    game.user.isGM = false;
    expect(await chooseInfluence(card, 2)).toBe(false);
    game.user.isGM = true;
    seedRolls([4]);
    expect(await chooseInfluence(card, 2)).toBe(true);
    seedRolls([6]);
    expect(await chooseInfluence(card, 5)).toBe(false);
    expect(card.getFlag("eclipsephase", "psiInfluence").chosen).toBe(2);
    expect(actor.system.health.physical.value).toBe(4);
  });

  test("an async with Unusual Aura shows its influence for all to see, rolled or chosen", async () => {
    const actor = makeSleightUser({ traits: ["Unusual Aura"] });
    actor.system.psiStrain.infection = 50;
    seedRolls([34, 2]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    expect(global.__ep.createdMessages.some(message => String(message.content).includes("ep2e.roll.dialog.push.unusualAura"))).toBe(true);

    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    await chooseInfluence(choiceCard(), 3);
    expect(choiceCard().content).toContain("ep2e.roll.dialog.push.unusualAura");
  });

  test("an async without it shows nothing of the kind", async () => {
    const actor = criticalAsync();
    seedRolls([34, 2]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    expect(global.__ep.createdMessages.some(message => String(message.content).includes("unusualAura"))).toBe(false);
  });

  test("a success short of critical still rolls its influence", async () => {
    const actor = criticalAsync();
    seedRolls([34, 2]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(choiceCard()).toBeUndefined();
    expect(global.__ep.createdMessages.some(message => String(message.content).includes("ep2e.roll.dialog.push.effectReceived"))).toBe(true);
  });

  test("the choice card draws one button per influence before the pick, without numbers", async () => {
    const choices = [{ slot: 1, label: "a.label", copy: "a.copy", button: "a.button", rule: "a.rule" }, { slot: 2, label: "b.label", copy: "b.copy", button: "", rule: "" }];
    const html = await renderInfluenceCard({ choices, chosen: null });
    const texts = [...html.matchAll(/data-slot="\d">([^<]*)<\/button>/g)].map(match => match[1].trim());

    expect(texts).toEqual(["a.button", "b.label b.copy"]);
    expect(html).toContain('data-description="a.rule"');
  });

  test("Psi's physical damage gets a short button text of its own", async () => {
    const actor = criticalAsync();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    const choices = choiceCard().getFlag("eclipsephase", "psiInfluence").choices;
    expect(choices.find(choice => choice.slot === 1).button).toBe("ep2e.psi.effect.physicalDamageButton");
    expect(choices.filter(choice => choice.slot > 1).every(choice => choice.button === "")).toBe(true);
  });

  test.each([["gmroll", true], ["blindroll", false]])("a GM's %s shows the Infection's cards to the player of the character: %s", async (rollMode, shown) => {
    const actor = criticalAsync();
    const realFilter = game.users.filter;
    const users = [{ id: "gm-user", isGM: true, active: true, _id: "gm-user" }, { id: "player-one", isGM: false, character: { id: actor.id } }, { id: "player-two", isGM: false, character: { id: "someone-else" } }];
    game.users.filter = predicate => users.filter(predicate);
    seedRolls([33]);
    try {
      await rollPsiEffect(actor, "gm-user", false, {}, null, rollMode);
    } finally {
      game.users.filter = realFilter;
    }

    const whispers = global.__ep.createdMessages.map(message => message.whisper ?? []);
    expect(whispers.every(whisper => whisper.includes("player-one") === shown)).toBe(true);
    expect(whispers.some(whisper => whisper.includes("player-two"))).toBe(false);
    expect(choiceCard().getFlag("eclipsephase", "psiInfluence").recipients.includes("player-one")).toBe(shown);
  });
});

describe("Brittle Psyche: the infection stresses instead of hurting (Character Options p.138)", () => {
  /**
   * An async with Brittle Psyche and an Infection Rating of 50.
   * @returns {Object} The prepared actor
   */
  function brittle() {
    const actor = makeSleightUser({ traits: ["Brittle Psyche"] });
    actor.system.psiStrain.infection = 50;
    return actor;
  }

  test("a pushed sleight's feedback is stress", async () => {
    const actor = brittle();
    seedRolls([80, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect([actor.system.health.mental.value, actor.system.health.physical.value]).toEqual([4, 0]);
  });

  test("the first influence is 1d6 stress, and its card says so", async () => {
    const actor = brittle();
    seedRolls([34, 1, 5]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    const contents = global.__ep.createdMessages.map(message => String(message.content));
    expect(contents.some(content => content.includes("ep2e.psi.effect.stressDamage") && content.includes("ep2e.rule.psi.effect.takeStress"))).toBe(true);
    expect(contents.some(content => content.includes("ep2e.psi.effect.physicalDamage"))).toBe(false);
    expect([actor.system.health.mental.value, actor.system.health.physical.value]).toEqual([5, 0]);
  });

  test("the GM's choice on a critical test offers stress as the first influence", async () => {
    const actor = brittle();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    const card = global.__ep.createdMessages.find(message => message.getFlag("eclipsephase", "psiInfluence"));
    expect(card.getFlag("eclipsephase", "psiInfluence").choices[0]).toEqual(expect.objectContaining({ slot: 1, copy: "ep2e.psi.effect.takeStress", button: "ep2e.psi.effect.stressDamageButton" }));
    seedRolls([3]);
    await chooseInfluence(card, 1);
    expect([actor.system.health.mental.value, actor.system.health.physical.value]).toEqual([3, 0]);
  });

  test("an async without the trait still takes it on the body", async () => {
    const actor = makeSleightUser();
    actor.system.psiStrain.infection = 50;
    seedRolls([34, 1, 5]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect([actor.system.health.mental.value, actor.system.health.physical.value]).toEqual([0, 5]);
  });
});

describe("Controlled Infection: the async chooses its influence for a point of Moxie (Character Options p.134)", () => {
  /**
   * An async with Controlled Infection, an Infection Rating of 50 and Moxie left, or none.
   * @param {Number} [moxie] - Its Moxie points
   * @returns {Object} The prepared actor
   */
  function controlling(moxie = 2) {
    const actor = makeSleightUser({ traits: ["Controlled Infection"] });
    actor.system.psiStrain.infection = 50;
    actor.system.pools.moxie.value = moxie;
    return actor;
  }

  /**
   * The card of the influence choice, once posted.
   * @returns {Object} The message carrying the psiInfluence flag
   */
  function choiceCard() {
    return global.__ep.createdMessages.find(message => message.getFlag("eclipsephase", "psiInfluence"));
  }

  /**
   * Whether an influence was rolled and shown.
   * @returns {Boolean} True when an influence card of a roll is in the log
   */
  function influenceRolled() {
    return global.__ep.createdMessages.some(message => String(message.content).includes("ep2e.roll.dialog.push.effectReceived") && !message.getFlag("eclipsephase", "psiInfluence"));
  }

  test("a success rolls no influence: the async's owners get the six on a card, with the roll as the way out", async () => {
    const actor = controlling();
    seedRolls([21, 6]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    const card = choiceCard();
    expect(card.getFlag("eclipsephase", "psiInfluence")).toEqual(expect.objectContaining({ controlled: true, bonus: 0, chosen: null, rolled: false }));
    expect(card.content).toContain("ep2e.roll.dialog.push.controlledChoice");
    expect(card.content).toContain(`ownerOnlyControl" data-actor-uuid="${actor.uuid}"`);
    expect(card.content).not.toContain("gmOnlyControl");
    expect([...card.content.matchAll(/data-action="influenceControl" data-slot="(\d?)"/g)].map(match => match[1])).toEqual(["1", "2", "3", "4", "5", "6", ""]);
    expect(influenceRolled()).toBe(false);
  });

  test("choosing costs a point of Moxie, shows the influence without the GM's extras, and deals the push's feedback", async () => {
    const actor = controlling();
    seedRolls([34]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");
    seedRolls([4]);

    expect(await controlInfluence(choiceCard(), 3)).toBe(true);

    expect(actor.system.pools.moxie.value).toBe(1);
    expect(choiceCard().getFlag("eclipsephase", "psiInfluence").chosen).toBe(3);
    expect(choiceCard().content).toContain("ep2e.roll.dialog.push.chosenForMoxie");
    expect(choiceCard().content).not.toContain("chosenByGm");
    expect(choiceCard().content).not.toContain("influenceExtra");
    expect(actor.system.health.physical.value).toBe(4);
    expect(influenceRolled()).toBe(false);
  });

  test("choosing the first influence deals its damage", async () => {
    const actor = controlling();
    seedRolls([34]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    seedRolls([5]);
    await controlInfluence(choiceCard(), 1);

    expect(actor.system.health.physical.value).toBe(5);
  });

  test("having it rolled costs nothing and rolls with what the test's superior successes add", async () => {
    const actor = controlling();
    actor.system.psiStrain.infection = 90;
    seedRolls([74]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    expect(choiceCard().getFlag("eclipsephase", "psiInfluence").bonus).toBe(2);
    seedRolls([3]);

    expect(await controlInfluence(choiceCard(), null)).toBe(true);

    expect(actor.system.pools.moxie.value).toBe(2);
    expect(choiceCard().getFlag("eclipsephase", "psiInfluence")).toEqual(expect.objectContaining({ rolled: true, chosen: null }));
    expect(choiceCard().content).toContain("ep2e.roll.dialog.push.controlledRolled");
    expect(choiceCard().content).not.toContain("influenceControl");
    expect(influenceRolled()).toBe(true);
  });

  test("it is settled once: a second pick, the GM's pick and a pick without Moxie do nothing", async () => {
    const actor = controlling(1);
    seedRolls([34]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    const card = choiceCard();

    expect(await chooseInfluence(card, 2)).toBe(false);
    actor.system.pools.moxie.value = 0;
    expect(await settleControlledInfluence({ messageId: card.id, slot: 2 })).toBe(false);
    actor.system.pools.moxie.value = 1;
    expect(await controlInfluence(card, 2)).toBe(true);
    expect(await controlInfluence(card, 4)).toBe(false);
    expect(await controlInfluence(card, null)).toBe(false);
    expect(card.getFlag("eclipsephase", "psiInfluence").chosen).toBe(2);
    expect(actor.system.pools.moxie.value).toBe(0);
  });

  test("someone who does not own the async cannot pick", async () => {
    const actor = controlling();
    seedRolls([34]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    actor.ownership = { default: 0 };
    game.user.isGM = false;
    try {
      expect(await controlInfluence(choiceCard(), 2)).toBe(false);
    } finally {
      game.user.isGM = true;
    }
    expect(choiceCard().getFlag("eclipsephase", "psiInfluence").chosen).toBeNull();
  });

  test("without Moxie the influence is rolled as for anyone", async () => {
    const actor = controlling(0);
    seedRolls([34, 2]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(choiceCard()).toBeUndefined();
    expect(influenceRolled()).toBe(true);
  });

  test("a critical test stays the GM's choice", async () => {
    const actor = controlling();
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(choiceCard().getFlag("eclipsephase", "psiInfluence").controlled).toBe(false);
    expect(choiceCard().content).toContain("gmOnlyControl");
  });

  test("a failed test asks nothing and only deals the push's feedback", async () => {
    const actor = controlling();
    seedRolls([80, 4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(choiceCard()).toBeUndefined();
    expect(influenceRolled()).toBe(false);
    expect(actor.system.health.physical.value).toBe(4);
  });
});

describe("the GM's second pick on a critical Infection Test: Checkout Time or Interference", () => {
  /**
   * An async with Infection 50 whose critical Infection Test card is posted, and its card.
   * @returns {Promise<Object>} actor and card
   */
  async function criticalCard() {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await actor.update({ "system.psiStrain.infection": 50 });
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    const card = global.__ep.createdMessages.find(message => message.getFlag("eclipsephase", "psiInfluence"));
    return { actor, card };
  }

  test("it is offered to the GM alone, and only once the influence is chosen", async () => {
    const { card } = await criticalCard();
    expect(card.content).not.toContain("data-extra=");
    expect(await chooseCriticalExtra(card, "interference")).toBe(false);

    await chooseInfluence(card, 3);
    const extras = [...card.content.matchAll(/data-extra="(\w+)"/g)].map(match => match[1]);
    expect(extras).toEqual(["checkoutTime", "interference"]);
    expect(card.content).toMatch(/gmOnlyControl[\s\S]*data-extra="checkoutTime"/);
  });

  test.each(["checkoutTime", "interference"])("picking %s marks the async and leaves a line for the GM alone", async extra => {
    const { actor, card } = await criticalCard();
    await chooseInfluence(card, 3);

    expect(await chooseCriticalExtra(card, extra)).toBe(true);
    expect(pendingCount(actor, extra)).toBe(1);
    expect(card.content).not.toContain("data-extra=");
    expect(card.content).toMatch(new RegExp(`footnote gmOnlyControl">ep2e.roll.dialog.push.${extra}Pending`));
    expect(await chooseCriticalExtra(card, "checkoutTime")).toBe(false);
  });

  test("only a GM picks, and a second critical adds one more", async () => {
    const { actor, card } = await criticalCard();
    await chooseInfluence(card, 2);
    game.user.isGM = false;
    expect(await chooseCriticalExtra(card, "interference")).toBe(false);
    game.user.isGM = true;
    await chooseCriticalExtra(card, "interference");

    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");
    const second = global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "psiInfluence")).at(-1);
    await chooseInfluence(second, 4);
    await chooseCriticalExtra(second, "interference");
    expect(pendingCount(actor, "interference")).toBe(2);
  });
});

describe("a Checkout Time wakes at the next long recharge or unconsciousness (Core p.276)", () => {
  /**
   * An async carrying the given number of Checkout Times, with two GMs in the world, one offline.
   * @param {Number} count - How many
   * @returns {Promise<Object>} The actor
   */
  async function sleeper(count) {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await actor.update({ "flags.eclipsephase.checkoutTime": count });
    return actor;
  }

  let realFilter;
  beforeEach(() => {
    realFilter = game.users.filter;
    const users = [{ id: "gm-on", isGM: true, active: true }, { id: "gm-off", isGM: true, active: false }, { id: "player-one", isGM: false }];
    game.users.filter = predicate => users.filter(predicate);
  });
  afterEach(() => {
    game.users.filter = realFilter;
    delete game.user.isActiveGM;
  });

  test("it tells every GM, online or not, and is used up", async () => {
    const actor = await sleeper(1);

    expect(await wakeCheckoutTime(actor, "sleep")).toBe(true);
    const card = global.__ep.createdMessages.at(-1);
    expect(card.whisper).toEqual(["gm-on", "gm-off"]);
    expect(card.content).toContain("ep2e.roll.dialog.push.checkoutTimeSleep");
    expect(pendingCount(actor, "checkoutTime")).toBe(0);
    expect(await wakeCheckoutTime(actor, "sleep")).toBe(false);
  });

  test("a long recharge wakes it, a short one does not", async () => {
    registerSleightAttacks();
    const actor = await sleeper(2);
    Hooks.callAll("eclipsephase.postRest", actor, "short", {});
    await Promise.resolve();
    expect(pendingCount(actor, "checkoutTime")).toBe(2);

    Hooks.callAll("eclipsephase.postRest", actor, "long", {});
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(pendingCount(actor, "checkoutTime")).toBe(1);
  });

  test("falling unconscious wakes it on the active GM's client, another condition does not", async () => {
    registerSleightAttacks();
    const actor = await sleeper(1);
    game.user.isActiveGM = false;
    Hooks.callAll("createActiveEffect", { parent: actor, statuses: new Set(["unconscious"]) }, {}, game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(pendingCount(actor, "checkoutTime")).toBe(1);
    game.user.isActiveGM = true;
    Hooks.callAll("createActiveEffect", { parent: actor, statuses: new Set(["prone"]) }, {}, game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(pendingCount(actor, "checkoutTime")).toBe(1);

    Hooks.callAll("createActiveEffect", { parent: actor, statuses: new Set(["unconscious"]) }, {}, game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(pendingCount(actor, "checkoutTime")).toBe(0);
    expect(global.__ep.createdMessages.at(-1).content).toContain("ep2e.roll.dialog.push.checkoutTimeUnconscious");
  });
});

describe("an Interference strikes a test the GM picks (Core p.276)", () => {
  const SKIP = { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } };
  let realFilter;

  beforeEach(() => {
    registerSleightAttacks();
    realFilter = game.users.filter;
    game.users.filter = predicate => [{ id: "gm-user", isGM: true }, { id: "player-one", isGM: false, character: { id: "nobody" } }].filter(predicate);
  });
  afterEach(() => { game.users.filter = realFilter; });

  /**
   * An async carrying one Interference, with a test card of Infiltrate rolled on the given die.
   * WIL 15 makes its WIL Check 45; Infection 50 makes the infection's target 80.
   * @param {Number} die - The d100 of the test
   * @param {Object} [system] - Further system data for the async, e.g. its pools
   * @returns {Promise<Object>} actor and card
   */
  async function struckCard(die, system = {}) {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await actor.update({ "system.psiStrain.infection": 50, "flags.eclipsephase.interference": 1, ...system });
    seedRolls([die]);
    await RollCheck({ name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: 55, pooltype: "Vigor" }, actor.system, actor, SKIP, null, "skill");
    const card = global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "taskCard")).at(-1);
    return { actor, card };
  }

  /**
   * The Interference's card, once the GM used it.
   * @returns {Object} The message carrying the interference flag
   */
  function infectionCard() {
    return global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "interference")).at(-1);
  }

  test("it is on offer on a passed test and on a failed one, while the async carries it", async () => {
    const passed = await struckCard(20);
    expect(cardFailures(passed.card).map(entry => entry.id)).toEqual(["interference"]);
    const failed = await struckCard(90);
    expect(cardFailures(failed.card).map(entry => entry.id)).toEqual(["interference"]);
    expect(interferenceFailures(makeSleightUser())).toEqual([]);
  });

  test("using it rolls the infection with +30 shown, asks for the WIL Check, and leaves the test as it is", async () => {
    const { actor, card } = await struckCard(20);
    game.users.filter = predicate => [{ id: "gm-user", isGM: true }, { id: "player-one", isGM: false, character: { id: actor.id } }, { id: "player-two", isGM: false }].filter(predicate);
    seedRolls([37]);

    expect(await failCard(card, "interference")).toBe(false);
    const state = infectionCard().getFlag("eclipsephase", "interference");
    expect(state.infection.value).toBe(37);
    expect(state.card.targetNumber).toBe(80);
    expect(state.card.modifiers.map(mod => mod.text)).toEqual(["ep2e.roll.dialog.push.interference"]);
    expect(infectionCard().whisper).toEqual(["gm-user", "player-one"]);
    expect(infectionCard().content).toContain("interferenceCheck");
    expect(pendingCount(actor, "interference")).toBe(0);
    expect(card.getFlag("eclipsephase", "roll").alternatives?.spent).toBeFalsy();
    expect(cardFailures(card)).toEqual([]);
  });

  test.each([
    ["the infection succeeds and the WIL Check fails", { result: 3, value: 20 }, { result: 2, value: 60 }, true],
    ["both succeed and the infection rolls higher", { result: 5, value: 70 }, { result: 4, value: 40 }, true],
    ["the WIL Check is critical and the infection's success is not", { result: 5, value: 70 }, { result: 7, value: 44 }, false],
    ["the infection fails", { result: 2, value: 90 }, { result: 3, value: 20 }, false],
    ["both succeed on the same die", { result: 4, value: 40 }, { result: 4, value: 40 }, false]
  ])("the infection's win when %s", (name, infection, will, wins) => {
    expect(infectionWins(infection, will)).toBe(wins);
  });

  test("a WIL Check that loses makes the test a critical failure, and the card says so", async () => {
    const { card } = await struckCard(20);
    seedRolls([20]);
    await failCard(card, "interference");
    seedRolls([60]);
    await requestInterferenceCheck(infectionCard().id, SKIP);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(infectionCard().getFlag("eclipsephase", "interference").outcome).toBe("infection");
    expect(infectionCard().content).toContain("ep2e.roll.dialog.push.interferenceWins");
    expect(card.getFlag("eclipsephase", "roll").alternatives.result).toBe(6);
    expect(card.getFlag("eclipsephase", "taskCard").data.rollContext?.failureNote ?? card.content).toContain("ep2e.roll.dialog.push.interferenceNote");
  });

  test("a WIL Check that wins leaves the test as it is", async () => {
    const { card } = await struckCard(20);
    seedRolls([90]);
    await failCard(card, "interference");
    seedRolls([20]);
    await requestInterferenceCheck(infectionCard().id, SKIP);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(infectionCard().getFlag("eclipsephase", "interference").outcome).toBe("async");
    expect(card.getFlag("eclipsephase", "roll").alternatives?.spent).toBeFalsy();
  });

  test("while a pool point could turn the WIL Check, it settles only once accepted", async () => {
    const { card } = await struckCard(20, { "system.pools.moxie.value": 2 });
    seedRolls([20]);
    await failCard(card, "interference");
    seedRolls([60]);
    await requestInterferenceCheck(infectionCard().id, SKIP);
    await new Promise(resolve => setTimeout(resolve, 0));
    const will = global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "roll")?.interference).at(-1);

    expect(will.getFlag("eclipsephase", "taskCard").data.alternatives.options.available).toBe(true);
    expect(infectionCard().getFlag("eclipsephase", "interference").outcome).toBeNull();
    expect(await acceptInterference(will)).toBe(true);
    expect(infectionCard().getFlag("eclipsephase", "interference").outcome).toBe("infection");
    expect(await acceptInterference(will)).toBeNull();
  });

  test("the WIL Check is flagged to default to a private roll", async () => {
    const { card } = await struckCard(20);
    seedRolls([20]);
    await failCard(card, "interference");
    seedRolls([60]);
    await requestInterferenceCheck(infectionCard().id, SKIP);
    await new Promise(resolve => setTimeout(resolve, 0));
    const will = global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "roll")?.interference).at(-1);

    expect(will.getFlag("eclipsephase", "roll").privateRoll).toBe(true);
  });

  test.each([
    [{ rollType: "skill", rollContext: { flags: { privateRoll: true } } }, true],
    [{ rollType: "psi", rollContext: { flags: {} } }, true],
    [{ rollType: "skill", rollContext: { flags: {} } }, false]
  ])("the roll dialog preselects a private roll for %j: %s", async (data, selected) => {
    const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/roll-mode.html", data);
    expect(/value="private" selected/.test(html)).toBe(selected);
  });
});

describe("a critically failed Infection Test makes the async immune to influences (Core p.276)", () => {
  /**
   * An async with Infection 50, so that 66 is a critical failure and 33 a critical success.
   * @param {Boolean} [immune] - Whether it is already immune
   * @returns {Promise<Object>} The actor
   */
  async function async50(immune = false) {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await actor.update({ "system.psiStrain.infection": 50, "flags.eclipsephase.influenceImmune": immune });
    return actor;
  }

  /**
   * Whether any posted card carries the given text.
   * @param {String} text - The text
   * @returns {Boolean} Whether it is there
   */
  function posted(text) {
    return global.__ep.createdMessages.some(message => String(message.content).includes(text));
  }

  test.each([66, 99])("a %i makes it immune, and the Infection's card says until when", async die => {
    const actor = await async50();
    seedRolls([die]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(influenceImmune(actor)).toBe(true);
    expect(posted("ep2e.roll.dialog.push.gripLost ep2e.roll.dialog.push.immuneUntilLongRecharge.")).toBe(true);
  });

  test("a plain failure leaves it open to influences", async () => {
    const actor = await async50();
    seedRolls([70]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(influenceImmune(actor)).toBe(false);
    expect(posted("ep2e.roll.dialog.push.gripLost")).toBe(false);
  });

  test("while immune no Infection Test is rolled at all", async () => {
    const actor = await async50(true);
    seedRolls([33]);
    await rollPsiEffect(actor, game.user._id, false, {}, null, "public");

    expect(global.__ep.createdMessages).toEqual([]);
  });

  test("while immune a pushed sleight still takes its feedback, and nothing else", async () => {
    const actor = await async50(true);
    seedRolls([4]);
    await rollPsiEffect(actor, game.user._id, true, {}, null, "public");

    expect(actor.system.health.physical.value).toBe(4);
    expect(posted("ep2e.roll.dialog.push.infectionTakeover")).toBe(false);
  });

  describe("the sleight's own card", () => {
    const PRESET = push => ({ ...SYSTEM_OPTIONS, skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, push } });

    test("an immune async's card has no Infection button, only the note that the Infection rises all the same", async () => {
      const actor = await async50(true);
      seedRolls([40]);
      await RollCheck(sleightDataset(), actor.system, actor, PRESET(""), null, "psi");

      expect(posted('data-action="psiEffect"')).toBe(false);
      expect(posted("ep2e.roll.dialog.push.immuneRiseLong")).toBe(true);
      expect(posted("ep2e.roll.dialog.push.infectionTakeover")).toBe(false);
    });

    test("an async open to influences still gets the Infection button while the result can be turned", async () => {
      const actor = await async50();
      seedRolls([40]);
      await RollCheck(sleightDataset(), actor.system, actor, PRESET(""), null, "psi");

      expect(posted('data-action="psiEffect"')).toBe(true);
      expect(posted("ep2e.roll.dialog.push.immuneRise")).toBe(false);
    });

    test("an immune async's pushed sleight deals its feedback at once, though the result can still be turned", async () => {
      const actor = await async50(true);
      seedRolls([40, 5]);
      await RollCheck(sleightDataset(), actor.system, actor, PRESET("range"), null, "psi");

      expect(actor.system.health.physical.value).toBe(5);
    });
  });

  test("the roll dialog's Infection block carries the note", async () => {
    const data = { rollType: "psi", psiInfection: true, actorType: "character", rolledFrom: "psiSleight", rollData: { sleight: {} }, actorWhole: { system: { additionalSystems: {} } } };
    const render = extra => foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/general-modifiers.html", { ...data, ...extra });

    expect(await render({ infectionImmuneNote: "ep2e.roll.dialog.push.immuneRiseLong" })).toContain('<p class="footnote">ep2e.roll.dialog.push.immuneRiseLong</p>');
    expect(await render({})).not.toContain("immuneRise");
  });

  test("the roll dialog lists the options of outside influences apart from the sleights, under a heading of their own", async () => {
    const data = { rollType: "skill", actorType: "character", rollData: {}, actorWhole: { system: { additionalSystems: {} } } };
    const option = (field, name) => ({ field, name, shown: "+20" });
    const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/general-modifiers.html", { ...data, sleightOptions: [option("own", "Pattern Recognition")], foreignOptions: [option("foreign", "ep2e.psi.foreign.name: social tests")] });

    expect(html).toContain("ep2e.roll.dialog.sleightOptions");
    expect(html).toContain("ep2e.roll.dialog.foreignOptions");
    expect(html.indexOf("Pattern Recognition")).toBeLessThan(html.indexOf("ep2e.roll.dialog.foreignOptions"));
    expect(html.indexOf("ep2e.roll.dialog.foreignOptions")).toBeLessThan(html.indexOf('name="foreign"'));
    const none = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/general-modifiers.html", { ...data, sleightOptions: [option("own", "Pattern Recognition")] });
    expect(none).not.toContain("ep2e.roll.dialog.foreignOptions");
  });

  test("the Psi Test that identifies an influence has no Infection block and no push", async () => {
    const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/general-modifiers.html", { rollType: "psi", psiInfection: false, actorType: "character", rolledFrom: "psiIdentify", rollData: {}, actorWhole: { system: { additionalSystems: {} } } });

    expect(html).not.toContain("ep2e.roll.dialog.infectionHeadline");
    expect(html).not.toContain('name="push"');
  });

  test.each([
    ["short", false, true],
    ["long", false, false],
    ["short", true, false]
  ])("a %s recharge with Reset Temporary Bonuses %s leaves it immune: %s", async (restType, restReset, stillImmune) => {
    const actor = await async50(true);
    global.__ep.setSetting("eclipsephase", "restReset", restReset);
    await rechargeInfection(actor, restType);

    expect(influenceImmune(actor)).toBe(stillImmune);
  });

  test("the notes follow Reset Temporary Bonuses", async () => {
    const actor = await async50(true);
    expect([immunityNoteKey(), immunityRiseKey(actor)]).toEqual(["ep2e.roll.dialog.push.immuneUntilLongRecharge", "ep2e.roll.dialog.push.immuneRiseLong"]);
    global.__ep.setSetting("eclipsephase", "restReset", true);
    expect([immunityNoteKey(), immunityRiseKey(actor)]).toEqual(["ep2e.roll.dialog.push.immuneUntilRecharge", "ep2e.roll.dialog.push.immuneRise"]);
    expect(immunityRiseKey(await async50())).toBeNull();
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

  test("an immune async's push raises the Infection, rolls no test, and its card says so", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    await actor.update({ "flags.eclipsephase.influenceImmune": true });
    const before = actor.system.psiStrain.infection;
    seedRolls([3]);
    await confirmChiPush(actor, "sleight1", "public");

    expect(actor.system.psiStrain.infection).toBe(before + 5);
    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(global.__ep.createdMessages[0].content).toContain('<p class="footnote">ep2e.roll.dialog.push.immuneRiseLong</p>');
  });

  test("an immune async's push is confirmed without an Infection Test, with the note below", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    expect(chiPushPrompt(actor)).toEqual({ copy: "ep2e.psi.popUp.chiPushStartCopy", footnote: null });
    await actor.update({ "flags.eclipsephase.influenceImmune": true });
    const prompt = chiPushPrompt(actor);
    expect(prompt).toEqual({ copy: "ep2e.psi.popUp.chiPushStartImmuneCopy", footnote: "ep2e.roll.dialog.push.immuneRiseLong" });

    const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/pop-up.html", { dialogType: "confirmation", popUpCopy: prompt.copy, popUpFootnote: prompt.footnote });
    expect(html).toContain('<p class="footnote">ep2e.roll.dialog.push.immuneRiseLong</p>');
  });

  test("an open async's push card has no such note", async () => {
    const actor = makeSleightUser({ nervousSystem: "bio", family: "psi" });
    seedRolls([3, 3]);
    await confirmChiPush(actor, "sleight1", "public");

    expect(global.__ep.createdMessages.some(message => String(message.content).includes("immuneRise"))).toBe(false);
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

describe("an exsurgent's psi: no Infection, and a push for a point of its pool (Core p.386)", () => {
  const PRESET = push => ({ ...SYSTEM_OPTIONS, skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, raiseInfection: 3, push } });
  const PSI_III = "traits/Psi_III_76L2ilXZtABhZ6yD.json";
  const EXSURGENT = "traits/Exsurgent_HY8psWOkZhTUwhLW.json";
  const STRIP_MEMORY = "psi-sleights/Strip_Memory_9l1keE60R75uLBwb.json";

  /**
   * An actor in one biomorph knowing a gamma sleight, a chi sleight and the compendium's Strip Memory.
   * @param {Object} [options] - type, trait (a compendium trait source or null) and system data to merge
   * @returns {Actor} The actor
   */
  function psiUser({ type = "npc", trait = PSI_III, system = {} } = {}) {
    return makeActor({
      type,
      name: "Exsurgent",
      system: foundry.utils.mergeObject({ activeMorph: "morph1", aptitudes: { wil: { value: 15 } }, psiStrain: { infection: 10 }, pools: { moxie: { value: 2 } }, threatLevel: { current: 2 } }, system),
      items: [
        { _id: "morph1", name: "Body", type: "morph", system: { type: "bio", dur: 30 } },
        { _id: "sleight1", name: "Test Sleight", type: "aspect", system: { strainFamily: "psi", psiType: "gamma", infection: 3, description: "" } },
        { _id: "chi1", name: "Chi Sleight", type: "aspect", system: { strainFamily: "psi", psiType: "chi" } },
        { ...loadPackItem(STRIP_MEMORY), _id: "strip1" }
      ],
      packItems: trait ? [trait] : []
    });
  }

  /**
   * Whether any posted card carries the given text.
   * @param {String} text - The text
   * @returns {Boolean} Whether it is there
   */
  function posted(text) {
    return global.__ep.createdMessages.some(message => String(message.content).includes(text));
  }

  /**
   * The roll dialog a sleight's roll would show, rendered by the real pipeline and then cancelled.
   * @param {Actor} actor - The actor
   * @param {String} [itemid] - The sleight
   * @returns {Promise<String>} The dialog's HTML
   */
  async function dialogFor(actor, itemid = "sleight1") {
    let html = "";
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = async (template, data) => {
      const out = await realRender(template, data);
      if (String(template).includes("test-dialog")) html = out;
      return out;
    };
    seedDialogs({ cancelled: true });
    try {
      await RollCheck({ ...sleightDataset(), itemid }, actor.system, actor, SYSTEM_OPTIONS, null, "psiSleight");
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
    return html;
  }

  test("its sleight raises no Infection and is followed by neither an Infection Test nor its button", async () => {
    const actor = psiUser();
    const before = actor.system.psiStrain.infection;
    seedRolls([40]);
    await RollCheck(sleightDataset(), actor.system, actor, PRESET(""), null, "psiSleight");

    expect(actor.system.psiStrain.infection).toBe(before);
    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(posted('data-action="psiEffect"')).toBe(false);
  });

  test("an NPC's push costs a point of Moxie and nothing else: no Infection, no test, no feedback", async () => {
    const actor = psiUser({ trait: EXSURGENT });
    const before = { infection: actor.system.psiStrain.infection, health: actor.system.health.physical.value };
    seedRolls([40, 6]);
    await RollCheck(sleightDataset(), actor.system, actor, PRESET("range"), null, "psiSleight");

    expect(actor.system.pools.moxie.value).toBe(1);
    expect({ infection: actor.system.psiStrain.infection, health: actor.system.health.physical.value }).toEqual(before);
    expect(global.__ep.createdMessages).toHaveLength(1);
    expect(posted("ep2e.roll.announce.psi.pushedLabel")).toBe(true);
  });

  test("a Threat's push costs a point of Threat Pool", async () => {
    const actor = psiUser({ type: "goon" });
    seedRolls([40]);
    await RollCheck(sleightDataset(), actor.system, actor, PRESET("effect"), null, "psiSleight");

    expect(actor.system.threatLevel.current).toBe(1);
    expect(posted("ep2e.roll.announce.psi.pushedLabel")).toBe(true);
  });

  test("with its pool empty the push is not taken", async () => {
    const actor = psiUser({ system: { pools: { moxie: { value: 0 } } } });
    seedRolls([40]);
    await RollCheck(sleightDataset(), actor.system, actor, PRESET("range"), null, "psiSleight");

    expect(actor.system.pools.moxie.value).toBe(0);
    expect(posted("ep2e.roll.announce.psi.pushedLabel")).toBe(false);
  });

  test("the dialog offers its push with the cost and no Infection, greyed out with an empty pool; a Threat that is a plain async gets no push", async () => {
    const npc = await dialogFor(psiUser());
    const threat = await dialogFor(psiUser({ type: "goon" }));
    const empty = await dialogFor(psiUser({ system: { pools: { moxie: { value: 0 } } } }));
    const plainThreat = await dialogFor(psiUser({ type: "goon", trait: "traits/Psi_II_TY0Nu1Aat61Vz1qK.json" }));

    expect(npc).toContain('<select name="push" class="ep-exsurgent-push">');
    expect(npc).toContain("ep2e.roll.dialog.push.costMoxie");
    expect(npc).not.toContain('name="raiseInfection"');
    expect(npc).not.toContain('value="ignoreInfection"');
    expect(threat).toContain("ep2e.roll.dialog.push.costThreat");
    expect(empty).toContain('<select name="push" class="ep-exsurgent-push" disabled>');
    expect(plainThreat).not.toContain('name="push"');
  });

  test("an epsilon sleight is offered touch, willingness and picked targets in its dialog, and its card tells witnesses to make a Stress Test", async () => {
    const actor = psiUser();
    const dialog = await dialogFor(actor, "strip1");
    seedRolls([40]);
    await RollCheck({ ...sleightDataset(), itemid: "strip1" }, actor.system, actor, PRESET(""), null, "psiSleight");

    expect(dialog).toContain('name="psiTouch"');
    expect(dialog).toContain('name="preTargets"');
    expect(posted("ep2e.roll.announce.psi.epsilonWitness")).toBe(true);
  });

  test("a gamma sleight's card has no such footnote", async () => {
    const actor = psiUser();
    seedRolls([40]);
    await RollCheck(sleightDataset(), actor.system, actor, PRESET(""), null, "psiSleight");

    expect(posted("ep2e.roll.announce.psi.epsilonWitness")).toBe(false);
  });

  test("a chi push costs a point of Moxie, raises no Infection and rolls no test; with no Moxie left nothing happens", async () => {
    const actor = psiUser();
    const before = actor.system.psiStrain.infection;
    expect(chiPushPrompt(actor)).toEqual({ copy: "ep2e.roll.dialog.push.costMoxie", footnote: null });
    seedRolls([3, 3]);
    await confirmChiPush(actor, "chi1", "public");

    expect(actor.system.pools.moxie.value).toBe(1);
    expect(actor.system.psiStrain.infection).toBe(before);
    expect(actor.items.get("chi1").system.pushed).toBe(true);
    expect(global.__ep.createdMessages).toHaveLength(1);

    const broke = psiUser({ system: { pools: { moxie: { value: 0 } } } });
    await confirmChiPush(broke, "chi1", "public");
    expect(broke.items.get("chi1").system.pushed).toBe(false);
    expect(global.__ep.createdMessages).toHaveLength(1);
  });
});
