import { registerTargetedAttackHooks, applyTargetedAttack, yieldDefence, attackPicking } from "../../module/rolls/attacks.js";
import { registerChemicalAttacks, registerDoseHooks } from "../../module/common/doses.js";
import { registerWeaponAttacks, registerOverTimeTicks, sufferPain } from "../../module/rolls/damage.js";
import { breakContact, sleightCondition, applySleightChoice, sleightTargeting, sleightArmor, skillEntries, chooseFromCard, sleightLanding, inducedErrorFailures, blockedSkillReason, forceInducedError, spendInducedError, registerSleightAttacks, detectSleightAttack, sleightModifiers, gammaPushes, sleightSpan, sleightPotency, scaledValue, steppedValue, scaledFormula, landSleight, relandAfterSpend, SLEIGHT_FLAG, SUSTAIN_FLAG, sustainRecords, sustainModifiers, sustainedSleights, endSustaining, sustainReach, healingFormula, sustainSummary, checkSustainReach, sleightDamageMode, sustainedTargets, endSustainingOn, endSustainFromCard, dropGoneTargets } from "../../module/rolls/psi.js";
import { sleightRollOptions } from "../../module/rolls/modifiers.js";
import { queryMatches, queryFinds, queryData, queryRows, editQueryRow, removeQueryRow, familyTier, QUERY_KINDS } from "../../module/rolls/psi.js";
import { sleightOverTime, scaledOverTime, settleSleightOverTime, registerSleightOverTime, wearsWare, overTimeHalvers } from "../../module/rolls/psi.js";
import { sleightField, fieldTracked, bodiesWithin, fieldTargets, fieldPass, FIELD_FLAG, FIELD_EFFECT } from "../../module/rolls/psi.js";
import { lendableSkills, disordersOf, disorderChoices } from "../../module/rolls/psi.js";
import { controllers, syncControl, registerControlHooks, resetTokenControl, CONTROL_FLAG, CONTROLLED_FLAG } from "../../module/rolls/psi.js";
import { registerGrantHooks } from "../../module/common/doses.js";
import { skillFloorSource, lentItemSkill, ownItemSkill, itemSuppressor, LENT_SKILL_FLAG, GRANTED_BY_FLAG, SUPPRESSED_ITEM_FLAG } from "../../module/common/general-helper-functions.js";
import { inducedChanges, raiseLentSkill } from "../../module/common/general-sheet-functions.js";
import { _ep30_missingLentSkill, _ep30_missingDisorder, _ep30_missingControl } from "../../module/common/migration.js";
import { registerLandingRule, listLandingRules, registerFailOption, getLandingRule } from "../../module/api/registry.js";
import { cardFailures } from "../../module/rolls/cards.js";
import { refuseForFamily, defenceDataset } from "../../module/rolls/attacks.js";
import { isEffectBlueprint } from "../../module/effects.js";
import { _ep285_sleightUpdate, _ep29_replacedBlueprints, _ep30_missingSleightOverTime, _ep30_missingField, _ep30_missingStaticEffect } from "../../module/common/migration.js";
import { markDefenceRolled } from "../../module/rolls/attacks.js";
import { RollCheck } from "../../module/rolls/dice.js";
import { resetStrainFamilies, registerCoreStrainFamilies, registerStrainFamily, getStrainFamily } from "../../module/rolls/strain-families.js";
import { isRunningEffect } from "../../module/common/time.js";
import { registerConditionSocket } from "../../module/common/conditions.js";
import { knowsSleight, identifiedSleight, shownSleightName, sleightMention, revealSleightMentions, effectSourceName, FOREIGN_NAME, MENTION_CLASS } from "../../module/common/general-helper-functions.js";
import { globalModifiers } from "../../module/rolls/modifiers.js";
import { dealTickDamage } from "../../module/rolls/damage.js";
import { runningEffectGroups } from "../../module/apps/time-panel.js";
import { makeActor, makeUnlinkedToken, resetWorld, seedRolls, loadPackItem } from "../setup/factories.js";

const { createdMessages } = global.__ep;
const PUBLIC = { rollMode: "public", usePool: "", globalMod: 0 };

/**
 * Waits until a condition holds, for work a hook starts without awaiting. Gives up after a second.
 * @param {Function} predicate - Checked after every tick
 * @returns {Promise<void>} Resolves once the predicate holds
 */
async function until(predicate) {
  for (let tick = 0; tick < 200 && !predicate(); tick++) await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * A goon async of WIL 20 knowing the compendium's Spam, Burst of Adrenaline, Empathic Scan, Static,
 * Tranquility and more of its sleights, plus a minutes-long sleight without effects and an instant one. A goon is used so
 * the psi test is not followed by an Infection Test.
 * @param {Object} [additionalSystems] - e.g. a gamma-boosted async's free push
 * @returns {Actor} The async
 */
function async(additionalSystems = {}) {
  const pack = (file, id) => ({ ...loadPackItem(`psi-sleights/${file}`), _id: id });
  const items = [
    pack("Spam_ti835ZhJQuOMPyV2.json", "spam1"),
    pack("Burst_of_Adrenaline_vXDZpQKmd0MXn7D3.json", "burst1"),
    pack("Empathic_Scan_XCVbOodAkn3RO8UI.json", "scan1"),
    pack("Static_mwDrlNGwSPPK0ktO.json", "static1"),
    pack("Tranquility_rr4jbSbCV8LqjJlB.json", "calm1"),
    pack("Psi_Shield_ESBeHpg3AbBGl5sz.json", "shield1"),
    pack("Downtime_TLMaV0yThZzgn6bU.json", "down1"),
    pack("Block_Skill_2S4009ODopN12Ift.json", "block1"),
    pack("Induce_Error_CdbYcrB6K50gscPN.json", "error1"),
    pack("Invigorate_k0mxZEmjbxfMbaDc.json", "invigorate1"),
    pack("Alter_Effect_YJMlJrypaAELR1v7.json", "alter1"),
    pack("Basilisk_Stare_zXu469j4alW4HxcK.json", "stare1"),
    pack("Short_Circuit_aH5xFkIr9iCM6SkR.json", "circuit1"),
    pack("Pain_Ok2NLRCJ0fhGs5pl.json", "pain1"),
    pack("Block_Sense_ReUtU29tn1QhRGUF.json", "sense1"),
    pack("Mimic_O7O01Og1uuu7GZwm.json", "mimic1"),
    pack("Sense_Infection_6ETxnRvXgGwpAIaY.json", "infection1"),
    pack("Pyrokinesis_YNjVvxjSsKLIwJpe.json", "pyro1"),
    pack("Cryokinesis_Jwh6T8ZTxpNoc2lE.json", "cryo1"),
    pack("Basilisk_Aura_lgZD6BnKptQcO1qn.json", "aura1"),
    pack("Implant_Skill_FMEamuDRcTN6LrGm.json", "implant1"),
    { _id: "probe1", name: "Probe", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", duration: "instant", landingRule: "query", query: { recipient: "gm", rows: [{ kind: "trait", name: "exsurgent" }, { kind: "ware", name: "Cyberbrain" }] }, infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } },
    { _id: "link1", name: "Mindlink", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", duration: "sustained", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } },
    { _id: "aphasia1", name: "Aphasia", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", duration: "minutes", description: "No words.", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } },
    { _id: "quick1", name: "Quick", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", duration: "instant", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } }
  ];
  return makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } }, additionalSystems }, items });
}

/**
 * A target in a biomorph of WIL 15.
 * @param {String} name - Its name
 * @returns {Actor} The target
 */
function mind(name) {
  return makeActor({ type: "character", name, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }] });
}

/**
 * Casts a sleight with the d100 showing the given value, at a skill of 70.
 * @param {Actor} actor - The async
 * @param {String} itemid - The sleight
 * @param {Number|Number[]} die - The d100 result, or that and the rolls that follow it
 * @param {Object} [options] - Further dialog options, e.g. push
 * @returns {Promise<Object>} The psi test's card
 */
async function cast(actor, itemid, die, options = {}) {
  seedRolls([].concat(die));
  await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid, pooltype: "Moxie" }, actor.system, actor, { skipDialog: true, presetOptions: { ...PUBLIC, ...options } }, null, "psiSleight");
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
}

/**
 * Casts a sleight at a target who yields, and waits for what it leaves.
 * @param {Actor} caster - The async
 * @param {String} itemid - The sleight
 * @param {Actor} target - The target
 * @param {Number} die - The d100 result
 * @param {Object} [options] - Further dialog options
 * @returns {Promise<Object>} The psi test's card
 */
async function landOn(caster, itemid, target, die, options = {}) {
  const card = await cast(caster, itemid, die, options);
  await applyTargetedAttack(card, [target]);
  const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
  if (defence) await yieldDefence(defence, target.uuid);
  return card;
}

/**
 * The sleight effects on an actor.
 * @param {Actor} actor - The actor
 * @returns {ActiveEffect[]} The effects
 */
function sleightEffects(actor) {
  return Array.from(actor.effects).filter(effect => effect.getFlag("eclipsephase", SLEIGHT_FLAG));
}

/**
 * The value of an effect's first change.
 * @param {ActiveEffect} effect - The effect
 * @returns {Number} The value as a number
 */
function firstValue(effect) {
  return Number(effect.changes[0].value);
}

beforeAll(() => {
  registerChemicalAttacks();
  registerWeaponAttacks();
  registerSleightAttacks();
});

beforeEach(() => {
  resetWorld();
  resetStrainFamilies();
  registerCoreStrainFamilies();
  registerDoseHooks();
  registerTargetedAttackHooks();
  jest.spyOn(ui.notifications, "warn").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("what a sleight leaves where it lands (Core p.276)", () => {
  test("Spam on a yielding target: -10 to all actions for WIL / 5 action turns, a running effect named after it", async () => {
    const ana = mind("Ana");
    await landOn(async(), "spam1", ana, 30);
    await until(() => sleightEffects(ana).length);

    const [spam] = sleightEffects(ana);
    expect(spam.name).toBe("Spam");
    expect(spam.changes[0]).toMatchObject({ key: "system.mods.globalMod" });
    expect(firstValue(spam)).toBe(-10);
    expect(Array.from(spam.statuses)).toEqual(["impaired10"]);
    expect(spam.duration).toMatchObject({ value: 4, units: "rounds" });
    expect(isRunningEffect(spam)).toBe(true);
  });

  test("each superior success takes Spam's Impaired a level deeper, as do a critical success and the Effect push - never past -30", async () => {
    const at = async (die, options) => {
      const ana = mind("Ana");
      await landOn(async(), "spam1", ana, die, options);
      await until(() => sleightEffects(ana).length);
      return firstValue(sleightEffects(ana)[0]);
    };

    expect(await at(50)).toBe(-20);
    expect(await at(67)).toBe(-30);
    expect(await at(44)).toBe(-30);
    expect(await at(30, { push: "effect" })).toBe(-20);
  });

  test("a Burst does not repeat with superior successes, and the Duration push doubles its span", async () => {
    const ana = mind("Ana");
    await landOn(async(), "burst1", ana, 67, { push: "duration" });
    await until(() => sleightEffects(ana).length);

    const [burst] = sleightEffects(ana);
    expect(burst.changes[0].key).toBe("system.pools.vigor.mod");
    expect(firstValue(burst)).toBe(1);
    expect(burst.duration).toMatchObject({ value: 8, units: "minutes" });
  });

  test("the same sleight again renews the effect instead of stacking", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "spam1", ana, 30);
    await until(() => sleightEffects(ana).length);
    await landOn(caster, "spam1", ana, 50);
    await until(() => firstValue(sleightEffects(ana)[0]) === -20);

    expect(sleightEffects(ana)).toHaveLength(1);
  });

  test("a sleight without effects leaves a timer with its description; an instant one leaves nothing", async () => {
    const ana = mind("Ana");
    const bo = mind("Bo");
    await landOn(async(), "aphasia1", ana, 30);
    await landOn(async(), "quick1", bo, 30);
    await until(() => sleightEffects(ana).length);

    expect(sleightEffects(ana)[0]).toMatchObject({ name: "Aphasia", description: "No words." });
    expect(sleightEffects(ana)[0].changes).toEqual([]);
    expect(sleightEffects(bo)).toHaveLength(0);
  });

  test("a pool point the async spends after the sleight was sent counts: at landing, and on a target it already landed on", async () => {
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const card = await cast(caster, "spam1", 5);
    await applyTargetedAttack(card, [ana, bo]);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    await yieldDefence(defence, ana.uuid);
    await until(() => sleightEffects(ana).length);
    expect(firstValue(sleightEffects(ana)[0])).toBe(-10);

    await card.update({ "flags.eclipsephase.roll.alternatives": { ...card.getFlag("eclipsephase", "roll").alternatives, spent: true, result: 4, value: 50 } });
    expect(await relandAfterSpend(card, 4)).toBe(1);
    expect(sleightEffects(ana)).toHaveLength(1);
    expect(firstValue(sleightEffects(ana)[0])).toBe(-20);

    await yieldDefence(defence, bo.uuid);
    await until(() => sleightEffects(bo).length);
    expect(firstValue(sleightEffects(bo)[0])).toBe(-20);
  });

  test("a pool point that turns the defence takes the landing back", async () => {
    const ana = mind("Ana");
    const attack = { id: "a1", payload: { landing: { name: "Spam", duration: "action", span: { value: 4, units: "rounds" }, changes: [{ key: "system.mods.globalMod", value: "-10", type: "add" }], rollOptions: [], affects: "target", repeat: true, multiplier: 1 } }, roll: { result: 3 } };

    await landSleight(attack, ana, "hit", { defenceId: "d1" });
    expect(sleightEffects(ana)).toHaveLength(1);
    await landSleight(attack, ana, "none", { byPool: true, defenceId: "d1" });
    expect(sleightEffects(ana)).toHaveLength(0);
  });

  test("Empathic Scan works on the async: an option named after the target, offered on social tests only", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "scan1", ana, 50);
    await until(() => sleightEffects(caster).length);

    const [scan] = sleightEffects(caster);
    expect(sleightEffects(ana)).toHaveLength(0);
    expect(scan.name).toBe('ep2e.psi.sleightEffect.against {"sleight":"Empathic Scan","target":"Ana"}');
    expect(sleightRollOptions(caster, { key: "kinesics" }).map(entry => [entry.name, entry.option.value])).toEqual([["ep2e.psi.option.socialTests: Ana", 20]]);
    expect(sleightRollOptions(caster, { key: "wil", apttype: "wil" })).toEqual([]);
  });

  test("Mimic, an instant sleight, leaves its option on the async for good: named after the target, offered on Deceive only", async () => {
    const caster = async();
    const ana = mind("Ana");
    expect(sleightRollOptions(caster, { key: "deceive" })).toEqual([]);
    await landOn(caster, "mimic1", ana, 50);
    await until(() => sleightEffects(caster).length);

    const [mimic] = sleightEffects(caster);
    expect(sleightEffects(ana)).toHaveLength(0);
    expect(mimic.name).toBe('ep2e.psi.sleightEffect.against {"sleight":"Mimic","target":"Ana"}');
    expect(mimic.duration?.value ?? null).toBeNull();
    expect(mimic.getFlag("eclipsephase", SLEIGHT_FLAG).sustained).toBe(false);
    expect(mimic.getFlag("eclipsephase", SLEIGHT_FLAG).against).toBe("Ana");
    expect(sleightRollOptions(caster, { key: "deceive" }).map(entry => [entry.name, entry.option.value])).toEqual([["ep2e.psi.option.impersonate: Ana", 20]]);
    expect(sleightRollOptions(caster, { key: "persuade" })).toEqual([]);
  });

  test("an instant sleight without options, healing or a rule still leaves nothing behind", () => {
    const ana = mind("Ana");

    expect(sleightLanding({ name: "S", system: { duration: "instant" } }, ana)).toBeNull();
    expect(sleightLanding({ name: "S", system: { duration: "instant", rollOptions: [] } }, ana)).toBeNull();
    expect(sleightLanding({ name: "S", system: { duration: "instant", rollOptions: [{ id: "a", label: "x", value: 10 }] } }, ana)).toMatchObject({ duration: "instant", span: null, rollOptions: [{ id: "a", label: "x", value: 10 }] });
  });

  test("a gamma sleight's own effects are a blueprint, a chi sleight's are not", () => {
    expect(isEffectBlueprint({ type: "aspect", system: { psiType: "gamma" } })).toBe(true);
    expect(isEffectBlueprint({ type: "aspect", system: { psiType: "epsilon" } })).toBe(true);
    expect(isEffectBlueprint({ type: "aspect", system: { psiType: "chi" } })).toBe(false);
  });
});

describe("the optional bonuses of chi sleights", () => {
  const pack = (file, id) => ({ ...loadPackItem(`psi-sleights/${file}`), _id: id });
  const chi = () => [pack("Pattern_Recognition_fJzHKzhrFvpzgRIJ.json", "pattern1"), pack("Enhanced_Creativity_OgniLDo0kNJizNT1.json", "creative1")];
  const skills = [{ name: "Know: Art", type: "knowSkill", system: { aptitude: "int" } }, { name: "HW: Robotics", type: "specialSkill", system: { aptitude: "cog" } }];
  const offered = (actor, key) => sleightRollOptions(actor, { key }).map(entry => [entry.drug, entry.field, entry.shown]);

  test("the compendium's Pattern Recognition and Enhanced Creativity offer their bonus to their bearer in the tests they name", () => {
    const actor = makeActor({ type: "character", items: [...chi(), ...skills] });

    expect(offered(actor, "perceive")).toEqual([["Pattern Recognition", "sleightOption-pattern1-patterns", "+10"]]);
    expect(offered(actor, "Know: Art")).toEqual([["Enhanced Creativity", "sleightOption-creative1-creativity", "+10"]]);
    expect(offered(actor, "HW: Robotics")).toEqual([["Enhanced Creativity", "sleightOption-creative1-creativity", "+10"]]);
    expect(offered(actor, "research").map(entry => entry[0])).toEqual(["Pattern Recognition", "Enhanced Creativity"]);
    expect(offered(actor, "deceive")).toEqual([]);
  });

  test("a sleight's bonus is shown by its own name, and by the sleight's when it has none", () => {
    const nameless = { ...pack("Pattern_Recognition_fJzHKzhrFvpzgRIJ.json", "pattern2"), name: "Second Sight" };
    nameless.system = { ...nameless.system, rollOptions: [{ id: "plain", label: " ", value: 20, appliesTo: ["perceive"] }] };
    const actor = makeActor({ type: "character", items: [...chi(), nameless] });

    expect(sleightRollOptions(actor, { key: "perceive" }).map(entry => entry.name)).toEqual(["ep2e.psi.option.patterns", "Second Sight"]);
  });

  test("a gamma sleight's bonus is not its bearer's until it lands", () => {
    const actor = makeActor({ type: "character", items: [pack("Empathic_Scan_XCVbOodAkn3RO8UI.json", "scan1")] });

    expect(offered(actor, "kinesics")).toEqual([]);
  });

  test("a chi sleight offers nothing while psi does not work for its bearer", () => {
    const inhibitor = { _id: "inh1", name: "Inhibitor", duration: { value: 1, units: "hours" }, flags: { eclipsephase: { dose: { name: "Inhibitor", blocksPsi: true } } } };
    const actor = makeActor({ type: "character", items: chi(), effects: [inhibitor] });

    expect(offered(actor, "perceive")).toEqual([]);
  });
});

describe("using a sleight on oneself (Core p.277)", () => {
  test("picking one's own token is a success test: no defence card, no range modifier, the effect lands", async () => {
    const caster = async();
    const card = await cast(caster, "spam1", 30);
    await applyTargetedAttack(card, [caster]);
    await until(() => sleightEffects(caster).length);

    expect(createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"))).toHaveLength(0);
    expect(sleightEffects(caster)).toHaveLength(1);
    const own = sleightModifiers({ rolledFrom: "psiSleight", actor: caster, dataset: { itemid: "spam1" }, options: { preTargets: caster.uuid, measuredRanges: "0" } }, () => []);
    expect(own).toEqual([]);
  });

  test("a self-only sleight asks for no target and goes to the async; an others-only one refuses the async's token", async () => {
    const caster = async();
    const context = itemid => ({ rolledFrom: "psiSleight", actor: caster, dataset: { itemid }, options: {} });

    expect(detectSleightAttack(context("static1"), { damaging: false })).toMatchObject({ selfOnly: true, preTargets: [caster.uuid], targets: 1 });
    expect(attackPicking(context("static1"))).toBeNull();
    expect(attackPicking(context("calm1")).refuse({ actor: caster })).toBe("ep2e.targeting.notOnSelf");
    expect(attackPicking(context("calm1")).refuse({ actor: mind("Ana") })).toBeNull();
  });
});

describe("the pushes a sleight runs with (Core p.277)", () => {
  test("the free push of a gamma-boosted async counts as the chosen one: Additional Target, Power, Penetration", () => {
    const boosted = push => async({ psiGammaBoosted: true, autoPushSelection: push });
    const context = actor => ({ rolledFrom: "psiSleight", actor, dataset: { itemid: "spam1" }, options: {} });

    expect([...gammaPushes(boosted("power"), "range")].sort()).toEqual(["power", "range"]);
    expect(gammaPushes(async({ psiGammaBoosted: false, autoPushSelection: "power" }), "").size).toBe(0);
    expect(detectSleightAttack(context(boosted("target")), { damaging: false }).targets).toBe(2);
    expect(detectSleightAttack(context(boosted("power")), { damaging: false }).payload.halveWill).toBe(true);
    expect(detectSleightAttack(context(boosted("penetration")), { damaging: false }).payload.armorPiercing).toBe(true);
    expect(attackPicking(context(boosted("target"))).count({ elements: { push: { value: "" } } })).toBe(2);
    expect(attackPicking(context(boosted("target"))).within).toBeNull();
  });

  test("span: WIL / 5, at least one, in the sleight's unit; \"Actions Turns\" counts as action turns", () => {
    const actor = { system: { aptitudes: { wil: { value: 3 } } } };

    expect(sleightSpan({ duration: "Actions Turns" }, actor)).toEqual({ value: 1, units: "rounds" });
    expect(sleightSpan({ duration: "hours" }, actor, new Set(["duration"]))).toEqual({ value: 2, units: "hours" });
    expect(sleightSpan({ duration: "sustained" }, actor)).toBeNull();
  });

  test("potency and scaled values: numbers multiply, dice are counted as often and rolled once", async () => {
    expect(sleightPotency({ repeat: true, multiplier: 2 }, 5)).toEqual({ count: 3, superior: 2, factor: 2, damage: 2 });
    expect(sleightPotency({ repeat: false, multiplier: 1 }, 7)).toEqual({ count: 1, superior: 0, factor: 4, damage: 2 });
    expect(await scaledValue("+1", { count: 2, factor: 2 })).toBe(4);
    expect([scaledFormula("1d6", { count: 2, factor: 1 }), scaledFormula("2d10+5", { count: 2, factor: 2 }), scaledFormula("+5", { count: 1, factor: 1 })]).toEqual(["2d6", "(4d10 + 10) * 2", null]);
    seedRolls([8]);
    expect(await scaledValue("1d6", { count: 2, factor: 1 })).toBe(8);
  });

  test("a value with a step per superior success counts its base once and the step per success, the whole times the factor", async () => {
    const at = (result, multiplier = 1) => sleightPotency({ repeat: false, multiplier }, result);
    expect(await Promise.all([3, 4, 5].map(result => scaledValue("-4 - 2 * @superior", at(result))))).toEqual([-4, -6, -8]);
    expect(await scaledValue("-4 - 2 * @superior", at(4, 2))).toBe(-12);
    expect(await scaledValue("10+5*@superior", at(5))).toBe(20);
    expect([steppedValue("-4", at(4)), steppedValue("1d6 * @superior", at(4)), steppedValue("@superior", at(4))]).toEqual([null, null, null]);
  });
});

describe("the 2.8.5 migration of sleights", () => {
  test("\"Actions Turns\" becomes action turns, and a namesake's rule, options and blueprint fill what the sleight lacks", () => {
    const catalogue = new Map([["Empathic Scan", { system: { affects: "async", repeatPerSuperior: true, rollOptions: [{ id: "social", value: 10 }] }, effects: [] }], ["Spam", { system: { repeatPerSuperior: true }, effects: [{ name: "Spam" }] }]]);
    const scan = { type: "aspect", name: "Empathic Scan", system: { duration: "Actions Turns" }, effects: [] };
    const spam = { type: "aspect", name: "Spam", system: { duration: "action", repeatPerSuperior: true }, effects: [{ name: "Own" }] };

    expect(_ep285_sleightUpdate(scan, catalogue)).toEqual({ update: { "system.duration": "action", "system.affects": "async", "system.repeatPerSuperior": true, "system.rollOptions": [{ id: "social", value: 10 }] }, effects: [] });
    expect(_ep285_sleightUpdate(spam, catalogue)).toBeNull();
    expect(_ep285_sleightUpdate({ type: "gear", name: "Spam", system: {} }, catalogue)).toBeNull();
  });
});

describe("sustaining a sleight (Core p.276)", () => {
  test("a sustained sleight leaves an effect without end on the target and a record on the async, which costs -10 on other skill tests only", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length);

    expect(sleightEffects(ana)[0].duration.value).toBeNull();
    const [record] = sustainRecords(caster);
    expect(record.name).toBe('ep2e.psi.sustain.name {"sleight":"Mindlink","targets":"Ana"}');
    expect(record.getFlag("eclipsephase", SUSTAIN_FLAG)).toMatchObject({ itemId: "link1", sleightName: "Mindlink", targets: [{ uuid: ana.uuid, name: "Ana" }] });
    expect(sustainedSleights(caster)).toEqual({ link1: true });
    const roll = (dataset, extra = {}) => sustainModifiers({ actor: caster, dataset, rollType: "skill", rolledFrom: "", ...extra }).map(entry => entry.value);
    expect(roll({ key: "kinesics" })).toEqual([-10]);
    expect(roll({ key: "fray" })).toEqual([-10]);
    expect(roll({ key: "system.aptitudes.wil.value", apttype: "wil" })).toEqual([]);
    expect(roll({ key: "rep" }, { rollType: "rep" })).toEqual([]);
    expect(roll({ key: "psi", itemid: "link1" }, { rolledFrom: "psiSleight" })).toEqual([]);
    expect(roll({ key: "psi", itemid: "spam1" }, { rolledFrom: "psiSleight" })).toEqual([-10]);
  });

  test("ending the record ends the effect on the target; removing the target's effect ends the record", async () => {
    registerSleightAttacks();
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length);
    expect(await endSustaining(caster, { itemId: "link1" })).toBe(1);
    await until(() => !sleightEffects(ana).length);
    expect(sleightEffects(ana)).toHaveLength(0);

    await landOn(caster, "link1", bo, 30);
    await until(() => sustainRecords(caster).length);
    await bo.deleteEmbeddedDocuments("ActiveEffect", sleightEffects(bo).map(effect => effect.id));
    await until(() => !sustainRecords(caster).length);
    expect(sustainRecords(caster)).toHaveLength(0);
  });

  test("renewing a sustained sleight keeps its record", async () => {
    registerSleightAttacks();
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length);
    await landOn(caster, "link1", ana, 30);
    await new Promise(resolve => setTimeout(resolve, 30));

    expect(sleightEffects(ana)).toHaveLength(1);
    expect(sustainRecords(caster).length).toBeGreaterThan(0);
  });

  test("the reach is Close + 10 m: 20 m, 30 m against an async, once more with Increased Range", () => {
    expect([sustainReach(mind("Ana")), sustainReach(async()), sustainReach(mind("Ana"), true)]).toEqual([20, 30, 30]);
  });

  test("Psi Shield on oneself raises mental armour by a rolled 1d6, 2d6 with a superior success, while sustained", async () => {
    const caster = async();
    seedRolls([50, 7]);
    await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: "shield1", pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, preTargets: caster.uuid } }, null, "psiSleight");
    await until(() => sleightEffects(caster).length && sustainRecords(caster).length);

    const [shield] = sleightEffects(caster);
    expect(shield.changes[0]).toMatchObject({ key: "system.mods.mentalArmorMod", value: "7" });
    expect(caster.system.mental.armorTotal).toBe(7);
    expect(sustainRecords(caster)).toHaveLength(1);
  });
});

describe("sustaining more than once (Core p.276, p.285 Mindlink)", () => {
  // The next test counts its ids from one again, so what follows a deleted actor has to end here.
  afterEach(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    await dropGoneTargets();
  });

  test("Mindlink on three minds and Psi Shield read as one line, Mindlink x 3; a recast on the same mind keeps one record", async () => {
    const caster = async();
    const minds = [mind("Ana"), mind("Bo"), mind("Cy")];
    for (const target of minds) {
      await landOn(caster, "link1", target, 30);
      await until(() => sustainRecords(caster).some(effect => effect.getFlag("eclipsephase", SUSTAIN_FLAG).targets.some(entry => entry.uuid === target.uuid)));
    }
    await landOn(caster, "link1", minds[0], 30);
    await new Promise(resolve => setTimeout(resolve, 30));
    seedRolls([30, 4]);
    await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: "shield1", pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, preTargets: caster.uuid } }, null, "psiSleight");
    await until(() => sustainRecords(caster).length === 4);

    expect(sustainSummary(caster)).toEqual({ label: "ep2e.psi.sustain.summary", modifier: -40, comment: "Mindlink x 3 (-30)\nPsi Shield (-10)" });
    expect(sustainModifiers({ actor: caster, dataset: { key: "kinesics" }, rollType: "skill" })).toEqual([{ text: "ep2e.psi.sustain.summary", value: -40, comment: "Mindlink x 3 (-30)\nPsi Shield (-10)" }]);
  });

  test("ending a sleight sustained on several targets for some of them leaves the others", async () => {
    registerSleightAttacks();
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length === 1);
    await landOn(caster, "link1", bo, 30);
    await until(() => sustainRecords(caster).length === 2);

    const targets = sustainedTargets(caster, "link1");
    expect(targets.map(entry => entry.name).sort()).toEqual(["Ana", "Bo"]);
    await endSustainingOn(caster, targets.filter(entry => entry.name === "Bo"));
    await until(() => sustainRecords(caster).length === 1);

    expect(sleightEffects(bo)).toHaveLength(0);
    expect(sleightEffects(ana)).toHaveLength(1);
    expect(sustainedTargets(caster, "link1").map(entry => entry.name)).toEqual(["Ana"]);
  });

  /**
   * Deletes an actor the way Foundry does: it is gone from the world before the hook tells of it.
   * @param {Actor} actor - The actor
   * @returns {void}
   */
  function deleteFromWorld(actor) {
    game.actors.delete(actor.id);
    global.__ep.uuidRegistry.delete(actor.uuid);
    Hooks.callAll("deleteActor", actor, {}, game.user.id);
  }

  test("a deleted target leaves what the async sustains: its record ends, those on others stay", async () => {
    registerSleightAttacks();
    const caster = async();
    const [ana, bo] = [mind("Ana"), mind("Bo")];
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length === 1);
    await landOn(caster, "link1", bo, 30);
    await until(() => sustainRecords(caster).length === 2);

    deleteFromWorld(bo);
    await until(() => sustainRecords(caster).length === 1);

    expect(sustainedTargets(caster, "link1").map(entry => entry.name)).toEqual(["Ana"]);
    expect(sustainSummary(caster).modifier).toBe(-10);
    expect(sleightEffects(ana)).toHaveLength(1);
  });

  test("two targets of one record deleted at once both leave it", async () => {
    registerSleightAttacks();
    const caster = async();
    const minds = [mind("Ana"), mind("Bo"), mind("Cy")];
    const targets = minds.map(actor => ({ uuid: actor.uuid, name: actor.name, warned: false }));
    await caster.createEmbeddedDocuments("ActiveEffect", [{ name: "Record", flags: { eclipsephase: { [SUSTAIN_FLAG]: { attackId: "a1", itemId: "link1", sleightName: "Mindlink", targets } } } }]);

    deleteFromWorld(minds[0]);
    deleteFromWorld(minds[1]);
    await until(() => sustainedTargets(caster, "link1").length === 1);

    expect(sustainedTargets(caster, "link1").map(entry => entry.name)).toEqual(["Cy"]);
  });

  /**
   * Lets an actor's effects take a moment to be deleted and refuses one that is gone already, as the server does.
   * @param {Actor} actor - The actor
   * @returns {String[]} The refusals, filled as they happen
   */
  function slowDeletes(actor) {
    const refused = [];
    const remove = actor.deleteEmbeddedDocuments.bind(actor);
    actor.deleteEmbeddedDocuments = async (name, ids, options) => {
      await new Promise(resolve => setTimeout(resolve, 15));
      const missing = ids.filter(id => !actor.effects.some(effect => effect.id === id));
      refused.push(...missing);
      if (missing.length) throw new Error(`ActiveEffect "${missing[0]}" does not exist!`);
      return remove(name, ids, options);
    };
    return refused;
  }

  test.each(["deleting the target", "ending it on the target"])("%s takes the async's own side of the sleight and its record off once each", async way => {
    registerSleightAttacks();
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "stare1", ana, 30);
    await until(() => sustainRecords(caster).length && sleightEffects(caster).length && sleightEffects(ana).length);
    const refused = [slowDeletes(caster), slowDeletes(ana)];

    if (way === "deleting the target") deleteFromWorld(ana);
    else await endSustainingOn(caster, sustainedTargets(caster, "stare1"));
    await until(() => !sustainRecords(caster).length && !sleightEffects(caster).length);
    await new Promise(resolve => setTimeout(resolve, 80));

    expect([sustainRecords(caster).length, sleightEffects(caster).length]).toEqual([0, 0]);
    expect(refused.flat()).toEqual([]);
  });

  /**
   * An async staring at two minds at once, each through a cast of its own.
   * @returns {Promise<Object>} caster, ana and bo
   */
  async function staringAtTwo() {
    registerSleightAttacks();
    const caster = async();
    const [ana, bo] = [mind("Ana"), mind("Bo")];
    await landOn(caster, "stare1", ana, 30);
    await until(() => sustainRecords(caster).length === 1);
    await landOn(caster, "stare1", bo, 30);
    await until(() => sustainRecords(caster).length === 2 && sleightEffects(bo).length);
    return { caster, ana, bo };
  }

  /**
   * An async staring at two minds at once through one cast, which makes one record of both.
   * @returns {Promise<Object>} caster, ana and bo
   */
  async function staringAtBoth() {
    registerSleightAttacks();
    const caster = async();
    const [ana, bo] = [mind("Ana"), mind("Bo")];
    const card = await cast(caster, "stare1", 30);
    await applyTargetedAttack(card, [ana, bo]);
    for (const target of [ana, bo]) {
      const defence = createdMessages.find(message => message.getFlag?.("eclipsephase", "attackDefence")?.entries?.some(entry => entry.uuid === target.uuid));
      await yieldDefence(defence, target.uuid);
    }
    await until(() => sustainedTargets(caster, "stare1").length === 2);
    return { caster, ana, bo };
  }
  const sides = ({ caster, ana, bo }) => [caster, ana, bo].map(actor => sleightEffects(actor).length);
  const settled = () => new Promise(resolve => setTimeout(resolve, 60));

  test.each([
    ["the async ends it on one", ({ caster, bo }) => endSustainingOn(caster, sustainedTargets(caster, "stare1").filter(entry => entry.uuid === bo.uuid)), 2],
    ["the effect is taken off one", ({ bo }) => bo.deleteEmbeddedDocuments("ActiveEffect", sleightEffects(bo).map(effect => effect.id)), 2],
    ["one is attacked", ({ bo }) => breakContact(bo), 2],
    ["one is deleted", ({ bo }) => deleteFromWorld(bo), null]
  ])("when %s of two targets, the sleight and the async's own side of it last on the other, and go with that one", async (way, lose, last) => {
    const stare = await staringAtTwo();
    const { caster, ana } = stare;
    expect(sides(stare)).toEqual([1, 1, 1]);

    await lose(stare);
    await until(() => sustainRecords(caster).length === 1);
    await settled();

    expect(sides(stare).slice(0, last ?? 2)).toEqual([1, 1]);
    expect(sustainedTargets(caster, "stare1").map(entry => entry.name)).toEqual(["Ana"]);

    await lose({ ...stare, bo: ana });
    await until(() => !sleightEffects(caster).length);
    expect([sleightEffects(caster).length, sustainRecords(caster).length]).toEqual([0, 0]);
  });

  test("two targets whose defences are rolled together leave the async its own side of it once", async () => {
    registerSleightAttacks();
    const caster = async();
    const [ana, bo] = [mind("Ana"), mind("Bo")];
    const create = caster.createEmbeddedDocuments.bind(caster);
    caster.createEmbeddedDocuments = async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 15));
      return create(...args);
    };
    const card = await cast(caster, "stare1", 30);
    await applyTargetedAttack(card, [ana, bo]);

    await Promise.all([ana, bo].map(target => yieldDefence(createdMessages.find(message => message.getFlag?.("eclipsephase", "attackDefence")?.entries?.some(entry => entry.uuid === target.uuid)), target.uuid)));
    await until(() => sustainedTargets(caster, "stare1").length === 2 && sides({ caster, ana, bo }).every(count => count > 0));
    await settled();

    expect([...sides({ caster, ana, bo }), sustainRecords(caster).length]).toEqual([1, 1, 1, 1]);
  });

  test("when the async's own side of it is removed, every target loses the sleight", async () => {
    const stare = await staringAtTwo();
    const { caster } = stare;

    await caster.deleteEmbeddedDocuments("ActiveEffect", sleightEffects(caster).map(effect => effect.id));
    await until(() => !sustainRecords(caster).length);
    await settled();

    expect([...sides(stare), sustainRecords(caster).length]).toEqual([0, 0, 0, 0]);
  });

  test("when the async ends the sustaining of one cast on two targets, both lose the sleight and the async its own side", async () => {
    const { caster, ana, bo } = await staringAtBoth();
    expect(sustainRecords(caster)).toHaveLength(1);

    await endSustaining(caster, { itemId: "stare1" });
    await until(() => !sleightEffects(caster).length && !sleightEffects(bo).length);

    expect(sides({ caster, ana, bo })).toEqual([0, 0, 0]);
  });

  test("a range warning's button ends the sleight on the target it is about alone, and the warning goes", async () => {
    const { caster, ana, bo } = await staringAtBoth();
    const [record] = sustainRecords(caster);
    const { attackId, targets } = record.getFlag("eclipsephase", SUSTAIN_FLAG);
    const warning = await ChatMessage.create({ content: "", flags: { eclipsephase: { sustainWarning: { actorUuid: caster.uuid, attackId, targetUuid: bo.uuid } } } });
    await record.update({ [`flags.eclipsephase.${SUSTAIN_FLAG}.targets`]: targets.map(entry => entry.uuid === bo.uuid ? { ...entry, warned: true, warningId: warning.id } : entry) });

    expect(await endSustainFromCard(warning)).toBe(1);
    await settled();

    expect(createdMessages.some(message => message.id === warning.id)).toBe(false);
    expect(sides({ caster, ana, bo })).toEqual([1, 1, 0]);
  });

  test("what a deleted async sustained ends on its targets", async () => {
    registerSleightAttacks();
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length && sleightEffects(ana).length);

    deleteFromWorld(caster);
    await until(() => !sleightEffects(ana).length);

    expect(sleightEffects(ana)).toHaveLength(0);
  });

  test("a range warning is whispered to the async's owners and the GMs, goes when they are back in reach, and comes again when they part again", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "link1", ana, 30);
    await until(() => sustainRecords(caster).length);
    const tokenAt = (actor, x) => ({ actor, x: 0, y: 0, width: 1, height: 1, _source: { x, y: 0, width: 1, height: 1 } });
    const asyncToken = tokenAt(caster, 0);
    let anaToken = tokenAt(ana, 200);
    const scene = { grid: { size: 100, distance: 1 }, get tokens() { return [asyncToken, anaToken]; } };
    const canvasBefore = globalThis.canvas;
    const activeGM = game.users.activeGM;
    globalThis.canvas = { ready: false, scene: null };
    game.users.activeGM = { isSelf: true };
    const warnings = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "sustainWarning"));

    try {
      expect(await checkSustainReach(scene)).toBe(0);
      anaToken = tokenAt(ana, 2500);
      expect(await checkSustainReach(scene)).toBe(1);
      expect(await checkSustainReach(scene)).toBe(0);
      expect(warnings()).toHaveLength(1);
      anaToken = tokenAt(ana, 200);
      await checkSustainReach(scene);
      expect(warnings()).toHaveLength(0);
      anaToken = tokenAt(ana, 2500);
      expect(await checkSustainReach(scene)).toBe(1);
      expect(warnings()).toHaveLength(1);
    } finally {
      globalThis.canvas = canvasBefore;
      game.users.activeGM = activeGM;
    }
  });
});

describe("a sleight that heals", () => {
  test("Downtime heals stress at once, more with a superior success, and leaves neither effect nor record", async () => {
    const caster = async();
    const ana = mind("Ana");
    await ana.update({ "system.health.mental.value": 10 });
    const card = await cast(caster, "down1", 50);
    seedRolls([6]);
    await applyTargetedAttack(card, [ana]);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    await yieldDefence(defence, ana.uuid);
    await until(() => ana.system.health.mental.value !== 10);

    expect(ana.system.health.mental.value).toBe(4);
    expect(sleightEffects(ana)).toHaveLength(0);
    expect(sustainRecords(caster)).toHaveLength(0);
    expect(createdMessages.some(message => String(message.content).includes("ep2e.psi.healing.card"))).toBe(true);
  });

  test("the sheet's damage mode: chosen, or read off the damage value for a sleight that never chose", () => {
    const mode = damage => sleightDamageMode({ system: { damage } });
    expect([mode({ mode: "heal" }), mode({ mode: "none", d10: 2 }), mode({ mode: "", d10: 2 }), mode({ mode: "" }), mode({ d6: 1 })]).toEqual(["heal", "none", "damage", "none", "damage"]);
  });

  test("the healing formula counts dice and bonus once more per superior success and doubles on a critical", () => {
    expect(healingFormula({ d10: 0, d6: 1, bonus: 0 }, { count: 3, factor: 1 })).toBe("3d6");
    expect(healingFormula({ d10: 1, d6: 0, bonus: 2 }, { count: 1, factor: 2 })).toBe("(1d10 + 2) * 2");
  });
});

describe("landing rules", () => {
  const choiceCards = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "sleightChoice"));
  const roll = (actor, rollType) => ({ actor, rollType, modifiers: [], flags: {} });

  test("a blocked skill refuses its test once the async has chosen it, and only that skill", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "block1", ana, 30);
    const flag = choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice");

    expect(blockedSkillReason(ana, "guns")).toBeNull();
    await applySleightChoice({ ...flag, skillKey: "guns", skillName: "Guns" });

    expect(blockedSkillReason(ana, "guns")).toBeTruthy();
    expect(blockedSkillReason(ana, "melee")).toBeNull();
    expect(sleightEffects(ana)[0].name).toContain("Guns");
  });

  test("each cast blocks its own skill, and the same skill again only renews its block", async () => {
    const caster = async();
    const ana = mind("Ana");
    const choose = async (skillKey, skillName) => {
      await landOn(caster, "block1", ana, 30);
      await applySleightChoice({ ...choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice"), skillKey, skillName });
    };

    await choose("guns", "Guns");
    await choose("melee", "Melee");
    expect(blockedSkillReason(ana, "guns")).toBeTruthy();
    expect(blockedSkillReason(ana, "melee")).toBeTruthy();
    expect(sleightEffects(ana)).toHaveLength(2);

    await choose("guns", "Guns");
    expect(sleightEffects(ana)).toHaveLength(2);
    expect(blockedSkillReason(ana, "guns")).toBeTruthy();
  });

  test("an induced error on a plain success leaves the skill to the GM's note", async () => {
    const caster = async();
    await landOn(caster, "error1", mind("Ana"), 20);

    expect(choiceCards()).toHaveLength(0);
  });

  test("an induced error on a superior success fails the chosen skill's next test and is used up", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "error1", ana, 67);
    const flag = choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice");
    await applySleightChoice({ ...flag, skillKey: "guns", skillName: "Guns" });

    const other = roll(ana, "melee");
    forceInducedError(other);
    expect(other.forcedResult).toBeUndefined();

    const context = roll(ana, "guns");
    forceInducedError(context);
    expect(context.forcedResult).toBe(2);
    expect(context.flags.failureNote).toBeTruthy();
    await spendInducedError(context);
    expect(sleightEffects(ana)).toHaveLength(0);
  });

  test("a landing rule from outside is honoured, and neither off nor unchosen counts as one", async () => {
    const choose = jest.fn(async () => true);
    expect(registerLandingRule("testRule", { label: "x", onLand: () => {}, choose })).toBe(true);
    const ana = mind("Ana");

    expect(sleightLanding({ name: "S", system: { landingRule: "testRule" } }, ana)?.rule).toBe("testRule");
    expect(sleightLanding({ name: "S", system: { landingRule: "none" } }, ana)).toBeNull();
    expect(sleightLanding({ name: "S", system: { landingRule: "select" } }, ana)).toBeNull();
    expect(listLandingRules().map(rule => rule.id)).toEqual(expect.arrayContaining(["blockSkill", "failSkill", "recharge", "alterDuration", "testRule"]));

    const message = { id: "m1", getFlag: () => ({ rule: "testRule", targetUuid: ana.uuid }) };
    expect(await chooseFromCard(message)).toBe(true);
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({ message, target: ana }));
  });

  test("an induced error left to the GM is offered once per kind, and each use spends the oldest", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "error1", ana, 20);
    await landOn(caster, "error1", ana, 20);
    const held = sleightEffects(ana);
    held.forEach((effect, index) => { effect._stats = { createdTime: index === 1 ? 1 : 2 }; });

    const offered = inducedErrorFailures(ana, { skillKey: "guns" });
    expect(offered.map(entry => entry.result)).toEqual([2]);
    expect(inducedErrorFailures(ana, { skillKey: "system.aptitudes.cog.value" })).toEqual([]);

    await offered[0].spend();
    expect(sleightEffects(ana)).toEqual([held[0]]);
  });

  test("a superior failure chosen on the card becomes a failure of that tier", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "error1", ana, 67);
    await applySleightChoice({ ...choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice"), superiorFailure: true });

    expect(inducedErrorFailures(ana, { skillKey: "guns" }).map(entry => entry.result)).toEqual([1]);
  });

  test("a card offers only failures that worsen it, and none once an attack reached its targets", () => {
    const ana = mind("Ana");
    registerFailOption(() => [{ id: "plain", result: 2 }, { id: "superior", result: 1 }]);
    const card = (state, result, targetedAttack) => ({
      getFlag: (scope, key) => key === "taskCard" ? { targets: [], ...state } : { actorUuid: ana.uuid, targetedAttack, alternatives: { originalResult: result } }
    });
    const ids = message => cardFailures(message).map(entry => entry.id);
    jest.spyOn(globalThis, "fromUuidSync").mockReturnValue(ana);

    expect(ids(card({ data: { resultClass: "success", skillKey: "guns" } }, 3))).toEqual(["plain", "superior"]);
    expect(ids(card({ data: { resultClass: "fail", skillKey: "guns" } }, 2))).toEqual(["superior"]);
    expect(ids(card({ data: { resultClass: "fail", skillKey: "guns" } }, 6))).toEqual([]);
    expect(ids(card({ data: { resultClass: "success", skillKey: "guns" }, targets: [{ outcome: "hit" }] }, 3))).toEqual([]);
    expect(ids(card({ data: { resultClass: "success", skillKey: "guns", rollContext: { failureNote: "Failed" } } }, 3))).toEqual([]);
    expect(ids(card({ data: { resultClass: "success", skillKey: "guns" } }, 3, { delivered: true }))).toEqual(["plain", "superior"]);
    expect(ids(card({ data: { resultClass: "success", skillKey: "guns" } }, 3, { delivered: true, willing: true }))).toEqual([]);
    expect(ids(card({ data: { resultClass: "success", skillKey: "guns" }, targets: [{ uuid: "self" }] }, 3, { delivered: true, defence: "will", actorUuid: "self" }))).toEqual([]);
  });

  test("a strain family decides who its sleights reach, what that adds and whether range doubles", () => {
    registerStrainFamily("machine", {
      targeting: {
        refuses: (actor, kinds) => kinds.includes("cyberbrain") ? null : kinds.find(kind => ["biomorph", "infomorph"].includes(kind)) ?? null,
        doublesRange: () => false
      }
    });
    const refuse = refuseForFamily("machine");
    const body = (name, type) => makeActor({ type: "character", name, system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type } }] });
    expect(refuse({ actor: body("Bio", "bio") })).toContain("ep2e.targeting.unsuitable");
    expect(refuse({ actor: body("Synth", "synth") })).toBeNull();
    expect(getStrainFamily("machine").targeting.modifiers(body("Synth", "synth"), ["synthmorph"])).toEqual([]);
    expect(sleightTargeting({ system: { strainFamily: "machine" } }).doublesRange(body("Synth", "synth"))).toBe(false);
    expect(refuseForFamily("psi")({ actor: body("Synth", "synth") })).toContain("ep2e.targeting.unsuitable");
  });

  test("range doubles only between asyncs of one family, and a family names what resists and how long", async () => {
    const psiUser = makeActor({ type: "character", items: [{ _id: "s1", name: "Stab", type: "aspect", system: { psiType: "gamma", strainFamily: "psi" } }] });
    const kiUser = makeActor({ type: "character", items: [{ _id: "s2", name: "Bite", type: "aspect", system: { psiType: "gamma", strainFamily: "ki" } }] });
    const psi = getStrainFamily("psi").targeting;
    expect(psi.doublesRange(psiUser)).toBe(true);
    expect(psi.doublesRange(kiUser)).toBe(false);
    expect(psi.doublesRange(makeActor({ type: "character" }))).toBe(false);

    registerStrainFamily("body", { targeting: { resist: { aptitude: "som", pool: "Vigor" }, durationAptitude: "som" } });
    const actor = { system: { aptitudes: { wil: { value: 10, roll: 30 }, som: { value: 25, roll: 75 } } } };
    expect(defenceDataset(actor, { strainFamily: "body" }, "will")).toMatchObject({ apttype: "som", rollvalue: 75, pooltype: "Vigor" });
    expect(defenceDataset(actor, { strainFamily: "psi" }, "will")).toMatchObject({ apttype: "wil", rollvalue: 30, pooltype: "Moxie" });
    expect(sleightSpan({ duration: "minutes", strainFamily: "body" }, actor).value).toBe(5);
    expect(sleightSpan({ duration: "minutes", strainFamily: "psi" }, actor).value).toBe(2);
  });

  test("a damaging sleight meets the armour it names, mental by default", () => {
    expect(sleightArmor({ system: { damage: { armorUsed: "kinetic" } } })).toBe("kinetic");
    expect(sleightArmor({ system: { damage: {} } })).toBe("mental");
    expect(sleightArmor({ system: { damage: { armorUsed: "nonsense" } } })).toBe("mental");
  });

  test("a skill raised by a sleight adds its bonus to the effect", async () => {
    const ana = mind("Ana");
    const [effect] = await ana.createEmbeddedDocuments("ActiveEffect", [{ name: "Overclock", flags: { eclipsephase: { sleight: { attackId: "a1", choice: { rule: "boostSkill", skillKey: null, skillName: null } } } } }]);
    await applySleightChoice({ rule: "boostSkill", targetUuid: ana.uuid, attackId: "a1", sleightName: "Overclock", skillKey: "melee", skillName: "Melee", bonus: 20 });

    const held = Array.from(ana.effects).find(candidate => candidate.id === effect.id);
    expect(held.system.changes).toEqual([{ key: "system.skillsVig.melee.mod", type: "add", value: "20" }]);
    expect(held.getFlag("eclipsephase", "sleight").choice.skillKey).toBe("melee");
  });

  test("an instant recharge sleight posts its note and leaves no effect", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "invigorate1", ana, 30);

    expect(sleightEffects(ana)).toHaveLength(0);
    expect(choiceCards()).toHaveLength(0);
  });

  test("altering a substance changes its duration by half, either way", async () => {
    const caster = async();
    const ana = mind("Ana");
    await ana.createEmbeddedDocuments("ActiveEffect", [{ _id: "kick", name: "Kick", duration: { value: 60, units: "minutes" }, flags: { eclipsephase: { dose: { name: "Kick" } } } }]);
    await landOn(caster, "alter1", ana, 30);
    const flag = choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice");
    const kick = Array.from(ana.effects).find(effect => effect.name === "Kick");

    await applySleightChoice({ ...flag, effectId: kick.id, factor: 0.5 });
    expect(kick.duration.value).toBe(30);
    await applySleightChoice({ ...flag, effectId: kick.id, factor: 1.5 });
    expect(kick.duration.value).toBe(45);
  });

  test("the skills offered are the actor's own, under the key their rolls carry", () => {
    const ana = makeActor({ type: "character", name: "Ana", system: { skillsIns: { infosec: { name: "Infosec" } }, skillsVig: {} }, items: [{ _id: "k1", name: "Know: Art", type: "knowSkill", system: {} }] });

    expect(skillEntries(ana)).toEqual(expect.arrayContaining([{ id: "infosec", label: "Infosec" }, { id: "know: art", label: "Know: Art" }]));
  });

  test("the Psi skill is offered only on a target that has Psi, by its trait or a sleight", () => {
    const ids = actor => skillEntries(actor).map(entry => entry.id);
    const plain = makeActor({ type: "character", name: "Ana" });
    const trait = makeActor({ type: "npc", name: "Bea", packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });
    const sleight = makeActor({ type: "goon", name: "Cy", items: [{ _id: "s1", name: "Sense", type: "aspect", system: { psiType: "chi", strainFamily: "psi" } }] });

    expect(ids(plain)).not.toContain("psi");
    expect(ids(plain)).toContain("deceive");
    expect([ids(trait).includes("psi"), ids(sleight).includes("psi")]).toEqual([true, true]);
  });
});

describe("the conditions a sleight leaves (Core p.226)", () => {
  beforeEach(() => registerSleightAttacks());

  /**
   * The statuses an actor's effects carry, sorted.
   * @param {Actor} actor - The actor
   * @returns {String[]} The statuses
   */
  const statusesOn = actor => Array.from(actor.effects).flatMap(effect => Array.from(effect.statuses ?? [])).sort();

  test("Impaired goes a level deeper each time the sleight applies, never past -30; other conditions stay as they are", () => {
    expect([1, 2, 3, 4].map(count => sleightCondition("impaired", { count, factor: 1 }))).toEqual(["impaired10", "impaired20", "impaired30", "impaired30"]);
    expect(sleightCondition("incapacitated", { count: 3, factor: 2 })).toBe("incapacitated");
    expect(sleightCondition(null)).toBeNull();
  });

  test("Basilisk Stare leaves its target Incapacitated with the condition's icon; the async keeps -30 for visual coordination and sustains it", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "stare1", ana, 30);
    await until(() => sleightEffects(ana).length && sleightEffects(caster).length);
    const [onTarget] = sleightEffects(ana);
    const [onAsync] = sleightEffects(caster);

    expect(Array.from(onTarget.statuses)).toEqual(["incapacitated"]);
    expect(onTarget.img).toBe("icons/svg/paralysis.svg");
    expect(onTarget.getFlag("eclipsephase", SLEIGHT_FLAG).breaksContact).toBe(true);
    expect(Array.from(onAsync.statuses ?? [])).toEqual([]);
    expect(onAsync.getFlag("eclipsephase", SLEIGHT_FLAG).rollOptions).toEqual([expect.objectContaining({ id: "visualCoordination", value: -30 })]);
    expect(sustainRecords(caster)).toHaveLength(1);
  });

  test("the stare breaks once another attack has met the target or its token moves - not by its own defence card - and says so", async () => {
    const caster = async();
    const ana = mind("Ana");
    const card = await landOn(caster, "stare1", ana, 30);
    await until(() => sustainRecords(caster).length);
    const own = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    await markDefenceRolled(own, ana.uuid, "hit");
    expect(statusesOn(ana)).toEqual(["incapacitated"]);

    const other = await ChatMessage.create({ content: "", flags: { eclipsephase: { attackDefence: { attack: { id: "another" }, entries: [{ uuid: ana.uuid, name: "Ana", outcome: null }] } } } });
    await markDefenceRolled(other, ana.uuid, "hit");
    await until(() => !sleightEffects(ana).length && !sleightEffects(caster).length);

    expect(statusesOn(ana)).toEqual([]);
    expect(sustainRecords(caster).length).toBe(0);
    expect(sleightEffects(caster).length).toBe(0);
    expect(createdMessages.at(-1).content).toContain("ep2e.psi.contactLost");
    expect(card).toBeDefined();

    const bo = mind("Bo");
    await landOn(caster, "stare1", bo, 30);
    await until(() => sleightEffects(bo).length);
    game.user.isActiveGM = true;
    Hooks.callAll("updateToken", { actor: bo, parent: null }, { x: 100 });
    await until(() => !sleightEffects(bo).length);
    game.user.isActiveGM = undefined;
    expect(statusesOn(bo)).toEqual([]);
  });

  test("Short Circuit works like a shock: prone, incapacitated 1 action turn plus 2 per superior success, stunned for 3 minutes", async () => {
    const ana = mind("Ana");
    await landOn(async(), "circuit1", ana, 50);
    await until(() => statusesOn(ana).length === 3);
    const span = id => Array.from(ana.effects).find(effect => Array.from(effect.statuses).includes(id))?.duration;

    expect(statusesOn(ana)).toEqual(["incapacitated", "prone", "stunned"]);
    expect(span("incapacitated")).toMatchObject({ value: 3, units: "rounds" });
    expect(span("stunned")).toMatchObject({ value: 3, units: "minutes" });
    expect(createdMessages.some(message => message.content?.includes("ep2e.chat.strike.outcome"))).toBe(true);
  });

  test("Short Circuit on a willing target the async's player may not change puts the conditions on through the active GM", async () => {
    const npc = makeActor({ type: "npc", name: "Npc", ownership: { default: 2 }, system: { aptitudes: { wil: { value: 15 } } } });
    const caster = async();
    const emit = jest.spyOn(game.socket, "emit").mockImplementation(() => {});
    const listeners = [];
    jest.spyOn(game.socket, "on").mockImplementation((name, listener) => listeners.push(listener));
    registerConditionSocket();
    game.user.isGM = false;

    const card = await cast(caster, "circuit1", 50, { willing: true });
    await applyTargetedAttack(card, [npc]);
    await until(() => emit.mock.calls.some(([, sent]) => sent?.action === "inflictConditions"));
    const requests = emit.mock.calls.filter(([, sent]) => sent?.action === "inflictConditions");
    expect(requests.map(([, sent]) => sent.conditions.map(entry => entry.id))).toEqual([["prone", "incapacitated", "stunned"]]);
    expect(statusesOn(npc)).toEqual([]);

    game.user.isGM = true;
    game.users.activeGM = { id: game.user.id };
    for (const listener of listeners) await listener(JSON.parse(JSON.stringify(requests[0][1])));
    expect(statusesOn(npc)).toEqual(["incapacitated", "prone", "stunned"]);
  });

  test("Pain impairs its target for a turn and makes it flee, without a further check; Pain Tolerance II shrugs it off", async () => {
    const ana = mind("Ana");
    await landOn(async(), "pain1", ana, 30);
    await until(() => statusesOn(ana).length);
    const flee = createdMessages.at(-1);
    const tough = mind("Tough");
    tough.system.additionalSystems.painTolerance = 2;
    await landOn(async(), "pain1", tough, 30);
    await until(() => createdMessages.at(-1).content.includes("ep2e.chat.strike.immune"));

    expect(statusesOn(ana)).toEqual(["impaired20"]);
    expect(flee.content).toContain("ep2e.chat.strike.flee");
    expect(statusesOn(tough)).toEqual([]);
    expect(createdMessages.some(message => message.getFlag?.("eclipsephase", "strikeCheck"))).toBe(false);
  });

  test("Block Sense asks the async for the sense: sight leaves it Blinded, any other sense -30 on the rolls that rely on it", async () => {
    const ana = mind("Ana");
    const card = await landOn(async(), "sense1", ana, 30);
    await until(() => sleightEffects(ana).length);
    const attackId = card.getFlag("eclipsephase", "roll").targetedAttack.id;
    await applySleightChoice({ rule: "loseSense", targetUuid: ana.uuid, attackId, sleightName: "Block Sense", sense: "sight" });
    const bo = mind("Bo");
    const other = await landOn(async(), "sense1", bo, 30);
    await until(() => sleightEffects(bo).length);
    await applySleightChoice({ rule: "loseSense", targetUuid: bo.uuid, attackId: other.getFlag("eclipsephase", "roll").targetedAttack.id, sleightName: "Block Sense", sense: "smell" });

    expect(statusesOn(ana)).toEqual(["blinded"]);
    expect(sleightEffects(ana)[0].changes).toEqual([expect.objectContaining({ value: "-30" })]);
    expect(statusesOn(bo)).toEqual([]);
    expect(sleightEffects(bo)[0].getFlag("eclipsephase", SLEIGHT_FLAG).rollOptions).toEqual([expect.objectContaining({ id: "lostSense", value: -30 })]);
    expect(createdMessages.some(message => message.content?.includes("ep2e.psi.choice.loseSense"))).toBe(true);
  });

  test("the 2.9 migration gives a sleight its namesake's condition and takes Spam's old -10 blueprint off", () => {
    const catalogue = new Map([["Spam", { system: { condition: "impaired", repeatPerSuperior: true }, effects: [] }], ["Basilisk Stare", { system: { condition: "incapacitated", landingRule: "eyeContact" }, effects: [] }]]);
    const spam = { type: "aspect", name: "Spam", system: { condition: "none" }, effects: [{ id: "old", changes: [{ key: "system.mods.globalMod", value: "-10" }] }, { id: "own", changes: [{ key: "system.mods.globalMod", value: "-10" }, { key: "system.mods.iniMod", value: "1" }] }] };
    const stare = { type: "aspect", name: "Basilisk Stare", system: { condition: "none", landingRule: "none" }, effects: [] };

    expect(_ep29_replacedBlueprints(spam, catalogue)).toEqual(["old"]);
    expect(_ep29_replacedBlueprints(stare, catalogue)).toEqual([]);
    expect(_ep285_sleightUpdate(stare, catalogue).update).toEqual({ "system.condition": "incapacitated", "system.landingRule": "eyeContact" });
  });
});

describe("a sleight that answers a question about its target", () => {
  const answers = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "queryAnswer"));
  const trait = (name, flags = {}) => ({ name, type: "traits", system: {}, flags });
  const body = (name, items) => makeActor({ type: "character", name, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, ...items] });

  test("each kind of row finds what it asks for and nothing else", () => {
    const dose = { _id: "juice1", name: "Juice", flags: { eclipsephase: { dose: { name: "Juice" } } } };
    const target = makeActor({
      type: "character", name: "Ana", system: { activeMorph: "morph1" }, effects: [dose],
      items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, trait("Psi II"), trait("Exsurgent"), { name: "Eelware", type: "ware", system: {} }]
    });
    target.statuses = new Set(["impaired20", "prone"]);
    const finds = (kind, name, tier) => queryMatches(target, { kind, name, tier });

    expect([finds("trait", " exsurgent "), finds("trait", "Eelware"), finds("ware", "EELWARE"), finds("ware", "Exsurgent")]).toEqual([true, false, true, false]);
    expect([finds("strainFamily", "psi", 1), finds("strainFamily", "psi", 2), finds("strainFamily", "psi", 3), finds("strainFamily", "nobody", 1)]).toEqual([true, true, false, false]);
    expect([finds("bodyKind", "biomorph"), finds("bodyKind", "synthmorph")]).toEqual([true, false]);
    expect([finds("condition", "prone"), finds("condition", "impaired"), finds("condition", "stunned")]).toEqual([true, true, false]);
    expect([finds("dose", "juice"), finds("dose", "Kick")]).toEqual([true, false]);
    expect([finds("trait", ""), finds("riddle", "Exsurgent"), finds(undefined, "Exsurgent")]).toEqual([false, false, false]);
  });

  test("a row names what it found as the target carries it: the trait of the family it has, the level of a condition", () => {
    const target = body("Ana", [trait("Psi II"), { name: "Eelware", type: "ware", system: {} }]);
    target.statuses = new Set(["impaired20"]);
    const found = (kind, name, tier) => queryFinds(target, { kind, name, tier });

    expect([found("strainFamily", "psi", 1), found("ware", "eelware"), found("condition", "impaired"), found("bodyKind", "biomorph")]).toEqual(["Psi II", "Eelware", "ep2e.conditions.impaired20.name", "Ep2e.targeting.kind.biomorph"]);
    expect([found("strainFamily", "psi", 3), found("trait", "Exsurgent")]).toEqual([null, null]);
  });

  test("a trait a running dose lends is not a strain family of one's own", () => {
    const lent = body("Kicked", [trait("Psi II", { eclipsephase: { grantedBy: "dose1" } })]);

    expect(familyTier(lent, "psi")).toBe(0);
    expect(familyTier(body("Async", [trait("Psi I")]), "psi")).toBe(1);
  });

  test("the compendium's Sense Infection tells the async's side yes for an async and no for anyone else, and leaves nothing behind", async () => {
    const caster = async();
    const infected = body("Ana", [trait("Psi I")]);
    await landOn(caster, "infection1", infected, 50);
    await until(() => answers().length === 1);

    expect(answers()[0].getFlag("eclipsephase", "queryAnswer")).toMatchObject({ yes: true, recipient: "async" });
    expect(answers()[0].content).toContain("ep2e.chat.query.yes");
    expect(answers()[0].content).not.toContain("ep2e.chat.query.gmOnly");
    expect(answers()[0].content).toContain("Psi I");

    await landOn(caster, "infection1", mind("Bo"), 50);
    await until(() => answers().length === 2);
    expect(answers()[1].getFlag("eclipsephase", "queryAnswer").yes).toBe(false);
    expect(answers()[1].content).toContain("ep2e.chat.query.no");
    expect([sleightEffects(caster).length, sleightEffects(infected).length]).toEqual([0, 0]);
  });

  test("a query for the GM alone says so on its card, and names what was found once", async () => {
    const caster = async();
    await landOn(caster, "probe1", body("Ana", [trait("Exsurgent")]), 50);
    await until(() => answers().length === 1);

    expect(answers()[0].getFlag("eclipsephase", "queryAnswer")).toMatchObject({ yes: true, recipient: "gm" });
    expect(answers()[0].content).toContain("ep2e.chat.query.gmOnly");
    expect(answers()[0].content).toContain("Exsurgent");
    expect(answers()[0].content).not.toContain("Cyberbrain");
  });

  test("a query keeps only the rows that can be asked, and an unknown recipient is the async", () => {
    expect(queryData({ recipient: "everyone", rows: [{ kind: "trait", name: " Exsurgent " }, { kind: "trait", name: "" }, { kind: "", name: "x" }] })).toEqual({ recipient: "async", rows: [{ kind: "trait", name: "Exsurgent", tier: 1 }] });
    expect(queryData(undefined)).toEqual({ recipient: "async", rows: [] });
  });

  test("the editor's rows end with an empty one once every row is filled in, and a new kind brings its first choice", () => {
    expect(queryRows({ rows: [] }).map(row => [row.open, row.kinds.length, row.choices, row.tiers])).toEqual([[true, QUERY_KINDS.length, null, null]]);
    expect(queryRows({ rows: [] }, false)).toEqual([]);

    const started = editQueryRow([], 0, { kind: "trait" });
    expect(started).toEqual([{ kind: "trait", name: "", tier: 1 }]);
    expect(queryRows({ rows: started }).map(row => row.open)).toEqual([false]);

    const named = editQueryRow(started, 0, { name: "Exsurgent" });
    expect(queryRows({ rows: named }).map(row => [row.open, row.name, row.footnote])).toEqual([[false, "Exsurgent", "ep2e.item.query.notes.trait"], [true, "", ""]]);

    const family = editQueryRow(named, 1, { kind: "strainFamily" });
    expect(family[1]).toEqual({ kind: "strainFamily", name: "psi", tier: 1 });
    const shown = queryRows({ rows: editQueryRow(family, 1, { tier: "2" }) })[1];
    expect(shown.choices.filter(choice => choice.selected).map(choice => choice.value)).toEqual(["psi"]);
    expect(shown.tiers.map(tier => [tier.label, tier.selected])).toEqual([["Psi I", false], ["Psi II", true], [getStrainFamily("psi").tierTraits[3].name, false]]);
    expect(editQueryRow(family, 1, { kind: "condition" })[1]).toEqual({ kind: "condition", name: "blinded", tier: 1 });
    expect(removeQueryRow(family, 0)).toEqual([family[1]]);
    expect(named).toHaveLength(1);
  });

  test("a trait, ware or dose is picked from the compendiums' names once they are read, and a name they do not know is kept", () => {
    const before = CONFIG.compendiumList;
    CONFIG.compendiumList = { names: { trait: ["Exsurgent", "Psi I"], ware: ["Eelware"], dose: [] } };
    try {
      const [open] = queryRows({ rows: [] });
      expect(open.choices).toBeNull();
      expect(editQueryRow([], 0, { kind: "trait" })).toEqual([{ kind: "trait", name: "", tier: 1 }]);
      const picking = queryRows({ rows: [{ kind: "trait", name: "", tier: 1 }] });
      expect(picking).toHaveLength(1);
      expect(picking[0].choices.map(choice => [choice.value, choice.selected])).toEqual([["Exsurgent", false], ["Psi I", false]]);
      const [homebrew] = queryRows({ rows: [{ kind: "ware", name: "Homebrew Lens", tier: 1 }] });
      expect(homebrew.choices.map(choice => [choice.value, choice.selected])).toEqual([["Homebrew Lens", true], ["Eelware", false]]);
      expect(queryRows({ rows: [{ kind: "dose", name: "Juice", tier: 1 }] })[0].choices).toBeNull();
    } finally {
      CONFIG.compendiumList = before;
    }
  });
});

describe("a sleight that deals damage over time (Core p.386)", () => {
  const START = 5000;
  const hurt = actor => actor.system.health.physical.value;
  const burning = actor => sleightEffects(actor)[0];
  const pain = actor => Array.from(actor.effects).find(effect => effect.getFlag("eclipsephase", "pain"));
  const under = (actor, id) => Array.from(actor.effects).some(effect => Array.from(effect.statuses ?? []).includes(id));
  const ticks = actor => burning(actor).getFlag("eclipsephase", SLEIGHT_FLAG).overTimeState.ticks;
  const tickCards = () => createdMessages.filter(message => /ep2e\.chat\.dose\.overTimeFlavor/.test(JSON.stringify(message)));
  const ware = (name, boundTo = "morph1") => ({ name, type: "ware", system: { boundTo } });
  const body = (name, items = [], additionalSystems = {}) => makeActor({
    type: "character", name, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } }, additionalSystems },
    items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, ...items]
  });

  beforeEach(() => {
    game.time.worldTime = START;
  });

  test("only a lasting sleight with damage set deals any, every turn unless set otherwise", () => {
    const damage = { d10: 1, d6: null, bonus: 2 };

    expect(sleightOverTime({ duration: "sustained", overTime: { damage, interval: "eon", pain: true, halvedBy: " Eelware " } })).toEqual({ damage: { d10: 1, d6: 0, bonus: 2 }, interval: "turn", pain: true, halvedBy: "Eelware" });
    expect(sleightOverTime({ duration: "minutes", overTime: { damage, interval: "minute" } })).toMatchObject({ interval: "minute", pain: false, halvedBy: "" });
    expect(sleightOverTime({ duration: "instant", overTime: { damage } })).toBeNull();
    expect(sleightOverTime({ duration: "sustained", overTime: { damage: { d10: null, d6: null, bonus: null } } })).toBeNull();
    expect(sleightOverTime({ duration: "sustained" })).toBeNull();
    expect(scaledOverTime({ damage: { d10: 1, d6: 0, bonus: 2 }, interval: "turn" }, 2).damage).toEqual({ d10: 2, d6: 0, bonus: 4 });
    expect(scaledOverTime(null, 2)).toBeNull();
  });

  test("the compendium's Pyrokinesis burns its target at once and once more every turn, each time with pain", async () => {
    const caster = async();
    const target = mind("Ana");
    await landOn(caster, "pyro1", target, 50);

    expect(burning(target).getFlag("eclipsephase", SLEIGHT_FLAG).overTime).toEqual({ damage: { d10: 1, d6: 0, bonus: 0 }, interval: "turn", pain: true, halvedBy: "Thermogenic Protection" });
    expect(sleightEffects(caster).length).toBe(0);

    seedRolls([4]);
    expect(await settleSleightOverTime(target, burning(target), START)).toEqual({ ticks: 1, dealt: [4] });
    expect([hurt(target), ticks(target), under(target, "impaired20")]).toEqual([4, 1, true]);
    expect(JSON.stringify(tickCards().at(-1))).toContain("ep2e.chat.damage.pain");
    expect(await settleSleightOverTime(target, burning(target), START + 2)).toBeNull();

    const first = pain(target).id;
    seedRolls([5]);
    expect(await settleSleightOverTime(target, burning(target), START + 6)).toEqual({ ticks: 2, dealt: [5] });
    expect([hurt(target), ticks(target), tickCards().length]).toEqual([9, 3, 2]);
    expect(pain(target).id).not.toBe(first);
    expect(Array.from(target.effects).filter(effect => Array.from(effect.statuses ?? []).includes("impaired20")).length).toBe(1);
  });

  test("the compendium's Cryokinesis freezes its target for four dice a minute, without pain", async () => {
    const caster = async();
    const target = mind("Ana");
    await landOn(caster, "cryo1", target, 50);
    seedRolls([10]);

    expect(await settleSleightOverTime(target, burning(target), START)).toEqual({ ticks: 1, dealt: [10] });
    expect(await settleSleightOverTime(target, burning(target), START + 59)).toBeNull();
    seedRolls([8]);
    expect(await settleSleightOverTime(target, burning(target), START + 60)).toEqual({ ticks: 1, dealt: [8] });
    expect([hurt(target), pain(target)]).toEqual([18, undefined]);
    expect(JSON.stringify(tickCards().at(-1))).not.toContain("ep2e.chat.damage.pain");
  });

  test("the ware named on the sleight halves every tick, rounded up, in the body the target acts through", async () => {
    const caster = async();
    const shielded = body("Ana", [ware("thermogenic protection")]);
    const stored = body("Bo", [ware("Thermogenic Protection", "morph2")]);
    await landOn(caster, "pyro1", shielded, 50);
    await landOn(caster, "pyro1", stored, 50);

    seedRolls([7]);
    expect((await settleSleightOverTime(shielded, burning(shielded), START)).dealt).toEqual([4]);
    seedRolls([7]);
    expect((await settleSleightOverTime(stored, burning(stored), START)).dealt).toEqual([7]);
    expect([wearsWare(shielded, "Thermogenic Protection"), wearsWare(stored, "Thermogenic Protection"), wearsWare(shielded, "")]).toEqual([true, false, false]);
  });

  test("Pain Tolerance I halves the pain, Pain Tolerance II shrugs it off", async () => {
    const caster = async();
    const tough = body("Ana", [], { painTolerance: 1 });
    const numb = body("Bo", [], { painTolerance: 2 });
    await landOn(caster, "pyro1", tough, 50);
    await landOn(caster, "pyro1", numb, 50);
    seedRolls([2]);
    await settleSleightOverTime(tough, burning(tough), START);
    seedRolls([2]);
    await settleSleightOverTime(numb, burning(numb), START);

    expect([under(tough, "impaired10"), under(tough, "impaired20"), pain(numb), hurt(numb)]).toEqual([true, false, undefined, 2]);
    expect(JSON.stringify(tickCards().at(-1))).not.toContain("ep2e.chat.damage.pain");
  });

  test("recurring pain renews its own condition and leaves one as strong from elsewhere alone", async () => {
    const target = mind("Ana");
    await sufferPain(target, 0);
    const first = pain(target).id;
    target.statuses = new Set(["impaired20"]);
    await sufferPain(target, 0);
    expect(pain(target).id).toBe(first);
    await sufferPain(target, 0, { renew: true });
    expect(pain(target).id).not.toBe(first);

    const other = mind("Bo");
    await other.createEmbeddedDocuments("ActiveEffect", [{ name: "Impaired", statuses: ["impaired20"] }]);
    other.statuses = new Set(["impaired20"]);
    await sufferPain(other, 0, { renew: true });
    expect(pain(other)).toBeUndefined();
  });

  test("a critical success and the Increased Effect push each double the dice of every tick", async () => {
    const caster = async();
    const target = mind("Ana");
    await landOn(caster, "pyro1", target, 33);

    expect(burning(target).getFlag("eclipsephase", SLEIGHT_FLAG).overTime.damage.d10).toBe(2);
    expect(scaledOverTime(sleightOverTime(caster.items.get("pyro1").system), sleightPotency({ multiplier: 2 }, 7).damage).damage.d10).toBe(4);
  });

  test("a pool point on the psi test renews the sleight with its new strength, without dealing a tick twice", async () => {
    const caster = async();
    const target = mind("Ana");
    const card = await landOn(caster, "pyro1", target, 50);
    seedRolls([4]);
    await settleSleightOverTime(target, burning(target), START);
    game.time.worldTime = START + 3;

    await card.update({ "flags.eclipsephase.roll.alternatives": { ...card.getFlag("eclipsephase", "roll").alternatives, spent: true, result: 7, value: 33 } });
    expect(await relandAfterSpend(card, 7)).toBe(1);

    const flag = burning(target).getFlag("eclipsephase", SLEIGHT_FLAG);
    expect([sleightEffects(target).length, flag.overTime.damage.d10, flag.overTimeState.ticks, burning(target).start.time]).toEqual([1, 2, 1, START]);
    expect(await settleSleightOverTime(target, burning(target), START)).toBeNull();
    seedRolls([9]);
    expect(await settleSleightOverTime(target, burning(target), START + 3)).toEqual({ ticks: 1, dealt: [9] });
    expect(hurt(target)).toBe(13);
  });

  test("the active GM deals the first tick as the sleight lands and the next ones as the clock moves, until it is let go", async () => {
    game.users.activeGM = { isSelf: true };
    registerOverTimeTicks();
    registerSleightOverTime();
    registerSleightAttacks();
    const caster = async();
    const target = mind("Ana");
    await landOn(caster, "pyro1", target, [50, 5]);
    await until(() => hurt(target) === 5);
    expect([hurt(target), ticks(target)]).toEqual([5, 1]);

    seedRolls([3]);
    game.time.worldTime = START + 3;
    Hooks.callAll("updateWorldTime", START + 3, 3);
    await until(() => hurt(target) === 8);
    expect([hurt(target), ticks(target)]).toEqual([8, 2]);

    await until(() => sustainRecords(caster).length);
    expect(await endSustaining(caster, { itemId: "pyro1" })).toBe(1);
    await until(() => !sleightEffects(target).length);
    game.time.worldTime = START + 30;
    Hooks.callAll("updateWorldTime", START + 30, 27);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect([hurt(target), sleightEffects(target).length]).toEqual([8, 0]);
  });

  test("a sustained sleight on an unlinked token, which Foundry does not track, ticks with the clock all the same", async () => {
    game.users.activeGM = { isSelf: true };
    registerOverTimeTicks();
    registerSleightOverTime();
    const scene = { uuid: "Scene.s1", tokens: [] };
    const target = makeUnlinkedToken(scene, { type: "goon", name: "Husk", system: { aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }] });
    const bystander = makeUnlinkedToken(scene, { type: "goon", name: "Bystander" });
    Object.defineProperty(scene.tokens[1], "actor", { get: () => { throw new Error("a token without effects of its own is not looked at"); } });
    const scenes = game.scenes;
    game.scenes = Object.assign([scene], { viewed: null, active: null });
    try {
      await landOn(async(), "pyro1", target, [50, 5]);
      await until(() => hurt(target) === 5);
      scene.tokens[0]._source = { delta: { effects: [{}] } };

      seedRolls([3]);
      game.time.worldTime = START + 3;
      Hooks.callAll("updateWorldTime", START + 3, 3);
      await until(() => hurt(target) === 8);

      expect([hurt(target), ticks(target), bystander.effects.size ?? bystander.effects.length ?? 0]).toEqual([8, 2, 0]);
    } finally {
      game.scenes = scenes;
    }
  });

  test("the sheet offers the compendiums' ware to halve the damage, and keeps a name of its own", () => {
    CONFIG.compendiumList = { names: { ware: ["Cryogenic Protection", "Thermogenic Protection"] } };

    expect(overTimeHalvers("Thermogenic Protection")).toEqual([{ value: "Cryogenic Protection", label: "Cryogenic Protection", selected: false }, { value: "Thermogenic Protection", label: "Thermogenic Protection", selected: true }]);
    expect(overTimeHalvers(" Homebrew Coat ").map(entry => entry.value)).toEqual(["Homebrew Coat", "Cryogenic Protection", "Thermogenic Protection"]);
    expect(overTimeHalvers("").some(entry => entry.selected)).toBe(false);
    delete CONFIG.compendiumList;
  });

  test("a Pyrokinesis or Cryokinesis placed before 3.0 gets its damage over time, once", () => {
    const placed = (name, system = {}) => ({ name, type: "aspect", system });

    expect(_ep30_missingSleightOverTime(placed("Pyrokinesis"))).toEqual({ "system.overTime": loadPackItem("psi-sleights/Pyrokinesis_YNjVvxjSsKLIwJpe.json").system.overTime });
    expect(_ep30_missingSleightOverTime(placed("Cryokinesis", { overTime: { damage: { d10: null, d6: null, bonus: null }, interval: "turn" } }))).toEqual({ "system.overTime": loadPackItem("psi-sleights/Cryokinesis_Jwh6T8ZTxpNoc2lE.json").system.overTime });
    expect(_ep30_missingSleightOverTime(placed("Pyrokinesis", { overTime: { damage: { d10: 2 } } }))).toBeNull();
    expect(_ep30_missingSleightOverTime(placed("Spam"))).toBeNull();
    expect(_ep30_missingSleightOverTime({ name: "Pyrokinesis", type: "ware", system: {} })).toBeNull();
  });
});

describe("a sleight that works as a field around the async", () => {
  const RANGED = "system.mods.psiRangedMod";
  const defenceCards = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"));
  const landed = actor => sleightEffects(actor).filter(effect => effect.getFlag("eclipsephase", SLEIGHT_FLAG).inField);
  const tracker = actor => sleightEffects(actor).find(effect => effect.getFlag("eclipsephase", FIELD_FLAG));
  const tested = actor => tracker(actor).getFlag("eclipsephase", FIELD_FLAG).tested;
  const keys = effect => effect.changes.map(change => change.key);
  let realUsers;

  /**
   * A scene of 100 px to the metre whose tokens stand where a table of metres east says, each one
   * metre wide.
   * @param {Actor[]} actors - The bodies on it
   * @param {Object} at - Metres east per actor name, read anew on every look
   * @returns {Object} The scene
   */
  function sceneOf(actors, at) {
    return { grid: { size: 100, distance: 1 }, get tokens() { return actors.map(actor => ({ actor, _source: { x: at[actor.name] * 100, y: 0, width: 1, height: 1 } })); } };
  }

  beforeEach(() => {
    realUsers = game.users;
    game.users = Object.assign([], { activeGM: { isSelf: true }, get: () => null });
    registerSleightAttacks();
  });

  afterEach(() => {
    game.users = realUsers;
  });

  test("a field is read off the sleight: its radius, Close range without one, doubled by Increased Range", () => {
    expect(sleightField({ field: { active: true, radius: 15, unresisted: true } })).toEqual({ radius: 15, unresisted: true });
    expect(sleightField({ field: { active: true, radius: null } }, new Set(["range"]))).toEqual({ radius: 20, unresisted: false });
    expect(sleightField({ field: { active: false, radius: 15 } })).toBeNull();
    expect(sleightField({})).toBeNull();
    expect(sleightField(loadPackItem("psi-sleights/Static_mwDrlNGwSPPK0ktO.json").system)).toEqual({ radius: 10, unresisted: true });
    expect(sleightField(loadPackItem("psi-sleights/Basilisk_Aura_lgZD6BnKptQcO1qn.json").system)).toEqual({ radius: 10, unresisted: false });
  });

  test("a field follows the tokens only for a sleight that leaves something lasting", () => {
    expect(fieldTracked({ duration: "sustained" }, { rule: null, heal: null })).toBe(true);
    expect(fieldTracked({ duration: "minutes" }, { rule: "blockSkill", heal: null })).toBe(true);
    expect(fieldTracked({ duration: "instant" }, { rule: null, heal: null })).toBe(false);
    expect(fieldTracked({ duration: "sustained" }, { rule: "query", heal: null })).toBe(false);
    expect(fieldTracked({ duration: "sustained" }, { rule: null, heal: { target: "physical" } })).toBe(false);
    expect(fieldTracked({ duration: "sustained" }, null)).toBe(false);
  });

  test("the bodies within a distance of a token are the others on its scene, each once", () => {
    const [centre, near, far] = ["Centre", "Near", "Far"].map(name => mind(name));
    const scene = sceneOf([centre, near, far, near], { Centre: 0, Near: 5, Far: 30 });

    expect(Array.from(bodiesWithin(scene, scene.tokens[0], 10).keys())).toEqual([near.uuid]);
    expect(bodiesWithin(scene, scene.tokens[0], 40).size).toBe(2);
    expect(bodiesWithin(null, scene.tokens[0], 40).size).toBe(0);
  });

  test("the compendium's Static impedes everybody inside without a test, the async too, only while they are inside, until it is let go", async () => {
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const at = { Async: 0, Ana: 5, Bo: 30 };
    const scene = sceneOf([caster, ana, bo], at);
    await cast(caster, "static1", 50);
    await until(() => tracker(caster) && sustainRecords(caster).length);

    expect(keys(tracker(caster))).toEqual([RANGED]);
    expect(tracker(caster).getFlag("eclipsephase", FIELD_FLAG)).toMatchObject({ attack: { field: { radius: 10, unresisted: true, tracked: true } }, tested: [] });
    expect(await fieldPass(scene)).toBe(1);
    expect([landed(ana).length, landed(bo).length, defenceCards().length]).toEqual([1, 0, 0]);
    expect([keys(landed(ana)[0]), Number(landed(ana)[0].changes[0].value), landed(ana)[0].disabled]).toEqual([[RANGED], -30, false]);
    expect(tested(caster)).toEqual([ana.uuid]);
    expect(sustainRecords(caster)[0].getFlag("eclipsephase", SUSTAIN_FLAG).targets.map(entry => entry.uuid)).toEqual([caster.uuid]);

    at.Ana = 30;
    at.Bo = 8;
    expect(await fieldPass(scene)).toBe(2);
    expect([landed(ana)[0].disabled, landed(bo).length, landed(bo)[0].disabled]).toEqual([true, 1, false]);
    at.Ana = 2;
    expect(await fieldPass(scene)).toBe(1);
    expect([landed(ana).length, landed(ana)[0].disabled, tested(caster)]).toEqual([1, false, [ana.uuid, bo.uuid]]);
    expect(await fieldPass(scene)).toBe(0);

    game.users.activeGM = { isSelf: false };
    at.Ana = 30;
    expect(await fieldPass(scene)).toBe(0);
    game.users.activeGM = { isSelf: true };

    expect(await endSustaining(caster, { itemId: "static1" })).toBe(1);
    await until(() => !landed(ana).length && !landed(bo).length);
    expect([landed(ana).length, landed(bo).length, sleightEffects(caster).length]).toEqual([0, 0, 0]);
  });

  test("the compendium's Basilisk Aura has those inside resist once: who loses is struck while inside, and nothing strikes the exsurgent", async () => {
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const bot = makeActor({ type: "character", name: "Bot", system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Shell", type: "morph", system: { type: "synth", dur: 30 } }] });
    const at = { Async: 0, Ana: 5, Bo: 6, Bot: 3 };
    const scene = sceneOf([caster, ana, bo, bot], at);
    await cast(caster, "aura1", 50);
    await until(() => tracker(caster));

    expect([keys(tracker(caster)), Array.from(tracker(caster).statuses ?? [])]).toEqual([[], []]);
    expect(await fieldPass(scene)).toBe(2);
    expect(tested(caster)).toEqual([ana.uuid, bo.uuid]);
    const [card] = defenceCards();
    expect(card.getFlag("eclipsephase", "attackDefence").attack.effect).toBe(FIELD_EFFECT);
    expect(card.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).toEqual(["Ana", "Bo"]);
    expect(landed(ana).length).toBe(0);

    await yieldDefence(card, ana.uuid);
    await until(() => landed(ana).length);
    expect([Array.from(landed(ana)[0].statuses), landed(bo).length, landed(bot).length]).toEqual([["incapacitated"], 0, 0]);

    at.Ana = 30;
    expect(await fieldPass(scene)).toBe(1);
    expect(landed(ana)[0].disabled).toBe(true);
    at.Ana = 4;
    expect(await fieldPass(scene)).toBe(1);
    expect([landed(ana)[0].disabled, defenceCards().length]).toEqual([false, 1]);
  });

  test("a pool point on the psi test keeps the field and whom it reached", async () => {
    const caster = async();
    const ana = mind("Ana");
    const scene = sceneOf([caster, ana], { Async: 0, Ana: 5 });
    const card = await cast(caster, "static1", 50);
    await until(() => tracker(caster));
    await fieldPass(scene);

    await card.update({ "flags.eclipsephase.roll.alternatives": { ...card.getFlag("eclipsephase", "roll").alternatives, spent: true, result: 7, value: 33 } });
    await relandAfterSpend(card, 7);

    expect([sleightEffects(caster).filter(effect => effect.getFlag("eclipsephase", FIELD_FLAG)).length, tested(caster), landed(ana).length]).toEqual([1, [ana.uuid], 1]);
  });

  test("a field that fires once reaches those inside as the sleight is used", () => {
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const bot = makeActor({ type: "character", name: "Bot", system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Shell", type: "morph", system: { type: "synth", dur: 30 } }] });
    const scene = sceneOf([caster, ana, bo, bot], { Async: 0, Ana: 5, Bo: 30, Bot: 3 });
    const realCanvas = global.canvas;
    global.canvas = { ready: true };
    caster.getActiveTokens = () => [{ document: { ...scene.tokens[0], parent: scene } }];
    try {
      expect(fieldTargets(caster, { radius: 10, unresisted: false }, "psi")).toEqual([ana.uuid]);
      expect(fieldTargets(caster, { radius: 10, unresisted: true }, "psi")).toEqual([ana.uuid, bot.uuid]);
      expect(fieldTargets(mind("Nobody"), { radius: 10, unresisted: true }, "psi")).toEqual([]);
      // A token the GM hides is not there for the field.
      const hiding = { grid: scene.grid, get tokens() { return scene.tokens.map(token => (token.actor === ana ? { ...token, hidden: true } : token)); } };
      caster.getActiveTokens = () => [{ document: { ...hiding.tokens[0], parent: hiding } }];
      expect(fieldTargets(caster, { radius: 10, unresisted: true }, "psi")).toEqual([bot.uuid]);
    } finally {
      global.canvas = realCanvas;
    }
  });

  test("Static's jamming counts against a sleight used at range, not by touch, on oneself or as a field", () => {
    const caster = async();
    caster.system.mods = { ...(caster.system.mods ?? {}), psiRangedMod: -30 };
    const values = (itemid, options = {}) => sleightModifiers({ rolledFrom: "psiSleight", actor: caster, dataset: { itemid }, options }, () => []).map(modifier => [modifier.text, modifier.value]);

    expect(values("spam1")).toEqual([["ep2e.roll.announce.psi.jammed", -30]]);
    expect(values("spam1", { psiTouch: true })).toEqual([["ep2e.roll.announce.psi.touch", 20]]);
    expect(values("spam1", { preTargets: caster.uuid })).toEqual([]);
    expect(values("static1")).toEqual([]);
    expect(values("aura1")).toEqual([]);
  });

  test("the field sleights placed before 3.0 get their field, and Static its effect, once", () => {
    const placed = (name, system = {}, effects = []) => ({ name, type: "aspect", system, effects });
    const field = name => loadPackItem(`psi-sleights/${name}`).system.field;

    expect(_ep30_missingField(placed("Static"))).toEqual({ "system.field": field("Static_mwDrlNGwSPPK0ktO.json"), "system.affects": "both" });
    expect(_ep30_missingField(placed("Basilisk Aura"))).toEqual({ "system.field": field("Basilisk_Aura_lgZD6BnKptQcO1qn.json") });
    expect(["Anti-Electronics Field", "Diffusion", "Kinetic Friction"].map(name => _ep30_missingField(placed(name))["system.field"].unresisted)).toEqual([true, true, true]);
    expect(_ep30_missingField(placed("Static", { field: { active: true, radius: 25, unresisted: false } }))).toBeNull();
    expect(_ep30_missingField(placed("Spam"))).toBeNull();
    expect(_ep30_missingStaticEffect(placed("Static")).changes).toEqual([{ key: RANGED, value: -30, priority: null, type: "add" }]);
    expect(_ep30_missingStaticEffect(placed("Static", {}, [{ changes: [{ key: RANGED, value: -30 }] }]))).toBeNull();
    expect(_ep30_missingStaticEffect(placed("Basilisk Aura"))).toBeNull();
    const row = loadPackItem("psi-sleights/Static_mwDrlNGwSPPK0ktO.json").effects[0].system.changes[0];
    expect([row.key, row.value, row.type]).toEqual([RANGED, -30, "add"]);
  });
});

describe("a sleight that lends one of the async's skills", () => {
  const choiceCards = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "sleightChoice"));
  const lentCopies = actor => Array.from(actor.items).filter(item => item.getFlag("eclipsephase", GRANTED_BY_FLAG));
  const FLOOR = "system.skillsVig.guns.floor";

  /**
   * An async with Guns 60 specialized in Railguns, Melee without points, the Psi skill, a Know
   * skill at 51 and a special skill specialized in Shuttles.
   * @returns {Promise<Actor>} The async
   */
  async function teacher() {
    const caster = async();
    await caster.update({ "system.skillsVig.guns.value": 60, "system.skillsVig.guns.specname": "Railguns", "system.skillsVig.melee.value": 0, "system.skillsMox.psi.value": 70 });
    return caster;
  }

  /**
   * Lands Implant Skill on a target and takes what the async may choose from.
   * @param {Actor} caster - The async
   * @param {Actor} target - The target
   * @returns {Promise<Object>} request (the card's flag) and entries (what lendableSkills offers)
   */
  async function implant(caster, target) {
    await landOn(caster, "implant1", target, 30);
    const request = choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice");
    return { request, entries: lendableSkills(caster, target) };
  }

  const pick = (entries, id) => entries.find(entry => entry.id === id);
  const choose = (request, entry) => applySleightChoice({ ...request, skillKey: entry.id, skillName: entry.label, lent: entry.lent });

  beforeEach(async () => {
    registerGrantHooks();
  });

  test("the async lends the skills it has points in at half their value, the Psi skill only to a target with Psi, and none it has on loan", async () => {
    const caster = await teacher();
    await caster.createEmbeddedDocuments("Item", [
      { name: "Physics", type: "knowSkill", system: { value: 51, aptitude: "cog" } },
      { name: "Pilot", type: "specialSkill", system: { value: 40, aptitude: "ref", specname: "Shuttles" } },
      { name: "Untrained", type: "knowSkill", system: { value: 0, aptitude: "cog" } },
      { name: "Borrowed", type: "knowSkill", system: { value: 30, aptitude: "cog" }, flags: { eclipsephase: { [GRANTED_BY_FLAG]: "effect1" } } }
    ]);
    const ana = mind("Ana");
    const psychic = makeActor({ type: "character", name: "Psychic", items: [{ name: "Psi I", type: "traits", system: {} }, { name: "Spam", type: "aspect", system: { psiType: "gamma" } }] });

    const offered = lendableSkills(caster, ana);
    expect(offered.map(entry => [entry.id, entry.lent.value])).toEqual([["guns", 30], ["physics", 25], ["pilot", 20]]);
    expect(pick(offered, "guns").lent).toEqual({ group: "skillsVig", key: "guns", value: 30, spec: "Railguns" });
    expect(pick(offered, "pilot").lent).toMatchObject({ type: "specialSkill", name: "Pilot", spec: "Shuttles", item: { name: "Pilot", type: "specialSkill", system: { value: 0, specname: "", aptitude: "ref" } } });
    expect(lendableSkills(caster, psychic).map(entry => entry.id)).toContain("psi");
  });

  test("the compendium's Implant Skill asks the async, raises a fixed skill of the target to half the async's, and offers the async's specialization", async () => {
    const caster = await teacher();
    const ana = mind("Ana");
    const { request, entries } = await implant(caster, ana);

    expect(request).toMatchObject({ rule: "lendSkill", asyncUuid: caster.uuid, targetUuid: ana.uuid });
    expect(ana.system.skillsVig.guns.lent).toBe(false);
    await choose(request, pick(entries, "guns"));

    const [effect] = sleightEffects(ana);
    expect(effect.name).toContain("ep2e.skills.vigorSkills.guns");
    expect(effect.changes).toEqual([{ key: FLOOR, type: "upgrade", value: "30" }]);
    expect([ana.system.skillsVig.guns.roll, ana.system.skillsVig.guns.lent, skillFloorSource(ana, "guns")]).toEqual([30, true, "Implant Skill"]);
    expect([ana.system.skillsVig.melee.lent, skillFloorSource(ana, "melee")]).toEqual([false, null]);
    expect(sleightRollOptions(ana, { key: "guns" }).map(entry => [entry.name, entry.shown])).toEqual([["Railguns", "+10"]]);
    expect(sleightRollOptions(ana, { key: "melee" })).toEqual([]);
    expect(inducedChanges({ effects: [effect] })).toEqual([game.i18n.format("ep2e.item.inducedChanges.atLeast", { skill: game.i18n.localize("ep2e.skills.vigorSkills.guns"), value: "30" })]);
  });

  test("a target better at the skill than half the async keeps its own value", async () => {
    const caster = await teacher();
    const ana = mind("Ana");
    await ana.update({ "system.skillsVig.guns.value": 45 });
    const own = ana.system.skillsVig.guns.roll;
    const { request, entries } = await implant(caster, ana);
    await choose(request, pick(entries, "guns"));

    expect(own).toBeGreaterThan(30);
    expect([ana.system.skillsVig.guns.roll, ana.system.skillsVig.guns.lent, skillFloorSource(ana, "guns")]).toEqual([own, false, null]);
  });

  test("a Know skill the target lacks comes as a lent copy rolled at half the async's value, and goes with the sleight", async () => {
    const caster = await teacher();
    await caster.createEmbeddedDocuments("Item", [{ name: "Physics", type: "knowSkill", system: { value: 51, aptitude: "cog" } }]);
    const ana = mind("Ana");
    const { request, entries } = await implant(caster, ana);
    await choose(request, pick(entries, "physics"));

    const [effect] = sleightEffects(ana);
    const [copy] = lentCopies(ana);
    expect(effect.getFlag("eclipsephase", LENT_SKILL_FLAG)).toEqual({ type: "knowSkill", name: "Physics", value: 25 });
    expect([copy.name, copy.type, copy.system.value, copy.getFlag("eclipsephase", GRANTED_BY_FLAG)]).toEqual(["Physics", "knowSkill", 0, effect.id]);
    expect(lentItemSkill(ana, copy, ownItemSkill(ana, copy))).toEqual({ value: 25, source: "Implant Skill" });
    raiseLentSkill(ana, copy);
    expect([copy.roll, copy.lentBy]).toEqual([25, "Implant Skill"]);

    await ana.update({ "system.aptitudes.cog.value": 30 });
    const able = lentCopies(ana)[0];
    able.roll = ownItemSkill(ana, able);
    raiseLentSkill(ana, able);
    expect([ownItemSkill(ana, able), lentItemSkill(ana, able, 30), able.roll, able.lentBy]).toEqual([30, null, 30, "Implant Skill"]);

    await ana.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    await until(() => !lentCopies(ana).length);
    expect(lentCopies(ana)).toEqual([]);
  });

  test("a target with the Know skill keeps its item and rolls the higher value; the same skill lent again passes the copy on", async () => {
    const caster = await teacher();
    await caster.createEmbeddedDocuments("Item", [{ name: "Physics", type: "knowSkill", system: { value: 51, aptitude: "cog" } }]);
    const ana = mind("Ana");
    const [own] = await ana.createEmbeddedDocuments("Item", [{ name: "physics", type: "knowSkill", system: { value: 10, aptitude: "cog" } }]);
    const bo = mind("Bo");
    const first = await implant(caster, ana);
    await choose(first.request, pick(first.entries, "physics"));

    expect(lentCopies(ana)).toEqual([]);
    expect(lentItemSkill(ana, own, 10)).toEqual({ value: 25, source: "Implant Skill" });
    expect(lentItemSkill(ana, own, 40)).toBeNull();

    const second = await implant(caster, bo);
    await choose(second.request, pick(second.entries, "physics"));
    const earlier = sleightEffects(bo)[0].id;
    const third = await implant(caster, bo);
    await choose(third.request, pick(third.entries, "physics"));
    await until(() => sleightEffects(bo).length === 1);

    expect(sleightEffects(bo)[0].id).not.toBe(earlier);
    expect(lentCopies(bo).map(item => item.getFlag("eclipsephase", GRANTED_BY_FLAG))).toEqual([sleightEffects(bo)[0].id]);
  });

  test("an Implant Skill placed before 3.0 gets its special effect, one set by hand does not", () => {
    expect(_ep30_missingLentSkill({ name: "Implant Skill", type: "aspect", system: {} })).toEqual({ "system.landingRule": "lendSkill" });
    expect(_ep30_missingLentSkill({ name: "Implant Skill", type: "aspect", system: { landingRule: "blockSkill" } })).toBeNull();
    expect(_ep30_missingLentSkill({ name: "Block Skill", type: "aspect", system: {} })).toBeNull();
    expect(loadPackItem("psi-sleights/Implant_Skill_FMEamuDRcTN6LrGm.json").system.landingRule).toBe("lendSkill");
  });
});

describe("sleights about mental disorders", () => {
  const choiceCards = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "sleightChoice"));
  const lentCopies = actor => Array.from(actor.items).filter(item => item.getFlag("eclipsephase", GRANTED_BY_FLAG));
  const trait = (file, id, extra = {}) => foundry.utils.mergeObject({ ...loadPackItem(`traits/${file}`), _id: id }, extra, { inplace: false });
  const BODY_DYSMORPHIA = "system.additionalSystems.sleeving.bodyDysmorphia";

  /**
   * An async that knows the compendium's Infectious Mind and bears its Paranoia and Body Dysmorphia,
   * a trait that is no disorder and a disorder it has on loan itself.
   * @returns {Promise<Actor>} The async
   */
  async function troubled() {
    const caster = async();
    await caster.createEmbeddedDocuments("Item", [
      { ...loadPackItem("psi-sleights/Infectious_Mind_6Z0SMd5Ina9BreWk.json"), _id: "infect1" },
      trait("Paranoia_rXcMnT1bfM8Bkbwo.json", "paranoia1"),
      trait("Body_Dysmorphia_cmXFpjvusuJkQsiA.json", "dysmorphia1"),
      { _id: "plain1", name: "Enemy", type: "traits", system: { traitType: "flaw", ego: true } },
      trait("Insomnia_tALyb8MvJgHIPOzB.json", "insomnia1", { flags: { eclipsephase: { [GRANTED_BY_FLAG]: "effect1" } } })
    ]);
    return caster;
  }

  /**
   * Lands a sleight about a disorder on a target and takes what the async may choose from.
   * @param {Actor} caster - The async
   * @param {String} itemid - The sleight
   * @param {Actor} target - The target
   * @returns {Promise<Object>} request (the card's flag) and entries (what disorderChoices offers)
   */
  async function landChoice(caster, itemid, target) {
    await landOn(caster, itemid, target, 30);
    const request = choiceCards().at(-1).getFlag("eclipsephase", "sleightChoice");
    return { request, entries: disorderChoices(request.rule, caster, target) };
  }

  const choose = (request, entries, name) => applySleightChoice({ ...request, ...entries.find(entry => entry.label === name).chosen });

  beforeEach(() => {
    registerGrantHooks();
  });

  test("the compendium marks its mental disorders, and the two sleights carry their special effect", () => {
    expect(loadPackItem("traits/Paranoia_rXcMnT1bfM8Bkbwo.json").system.disorder).toBe(true);
    expect(loadPackItem("traits/Phobia_e2tgNfuwGnznhQbd.json").system.disorder).toBe(true);
    expect(loadPackItem("psi-sleights/Infectious_Mind_6Z0SMd5Ina9BreWk.json").system.landingRule).toBe("lendDisorder");
    expect(loadPackItem("psi-sleights/Tranquility_rr4jbSbCV8LqjJlB.json").system.landingRule).toBe("calmDisorder");
  });

  test("an actor's disorders are its marked traits, without those on loan or relieved where asked", async () => {
    const caster = await troubled();

    expect(disordersOf(caster).map(item => item.name)).toEqual(["Body Dysmorphia", "Insomnia", "Paranoia"]);
    expect(disordersOf(caster, { own: true }).map(item => item.name)).toEqual(["Body Dysmorphia", "Paranoia"]);
    await caster.createEmbeddedDocuments("ActiveEffect", [{ name: "Calm", flags: { eclipsephase: { [SUPPRESSED_ITEM_FLAG]: "paranoia1" } } }]);
    expect(disordersOf(caster, { active: true }).map(item => item.name)).toEqual(["Body Dysmorphia", "Insomnia"]);
  });

  test("Infectious Mind asks the async for one of its own disorders and lends the target a copy with its effects for as long as it lasts", async () => {
    const caster = await troubled();
    const ana = mind("Ana");
    const { request, entries } = await landChoice(caster, "infect1", ana);

    expect(request).toMatchObject({ rule: "lendDisorder", asyncUuid: caster.uuid, targetUuid: ana.uuid });
    expect(entries.map(entry => entry.label)).toEqual(["Body Dysmorphia", "Paranoia"]);
    expect(await choose(request, entries, "Body Dysmorphia")).toBe(true);

    const [effect] = sleightEffects(ana);
    const [copy] = lentCopies(ana);
    expect(effect.name).toContain("Body Dysmorphia");
    expect(effect.getFlag("eclipsephase", SLEIGHT_FLAG).choice).toEqual({ rule: "lendDisorder", traitName: "Body Dysmorphia" });
    expect([copy.name, copy.type, copy.system.disorder, copy.system.ego, copy.system.boundTo, copy.getFlag("eclipsephase", GRANTED_BY_FLAG)]).toEqual(["Body Dysmorphia", "traits", true, true, null, effect.id]);
    expect(copy.effects.map(own => own.changes[0].key)).toEqual([BODY_DYSMORPHIA]);
    expect(disordersOf(ana, { own: true })).toEqual([]);
    expect(caster.items.get("dysmorphia1")).toBeTruthy();

    await ana.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    await until(() => lentCopies(ana).length === 0);
    expect(lentCopies(ana)).toEqual([]);
  });

  test("a target that bears the disorder already gets no second one", async () => {
    const caster = await troubled();
    const ana = mind("Ana");
    await ana.createEmbeddedDocuments("Item", [trait("Paranoia_rXcMnT1bfM8Bkbwo.json", "own1")]);
    const { request, entries } = await landChoice(caster, "infect1", ana);

    expect(await choose(request, entries, "Paranoia")).toBe(true);
    expect(lentCopies(ana)).toEqual([]);
    expect(sleightEffects(ana)[0].name).toContain("Paranoia");
    expect(Array.from(ana.items).filter(item => item.name === "Paranoia")).toHaveLength(1);
  });

  test("Tranquility asks the async for one of the target's disorders and relieves the target of it while it lasts", async () => {
    const caster = await troubled();
    const ana = mind("Ana");
    await ana.createEmbeddedDocuments("Item", [trait("Body_Dysmorphia_cmXFpjvusuJkQsiA.json", "own1"), trait("Phobia_e2tgNfuwGnznhQbd.json", "own2")]);
    const own = () => Array.from(ana.items.get("own1").effects)[0];
    expect(own().isSuppressed).toBe(false);

    const { request, entries } = await landChoice(caster, "calm1", ana);
    expect(request).toMatchObject({ rule: "calmDisorder", targetUuid: ana.uuid });
    expect(entries.map(entry => [entry.label, entry.chosen.traitId])).toEqual([["Body Dysmorphia", "own1"], ["Phobia", "own2"]]);
    expect(await choose(request, entries, "Body Dysmorphia")).toBe(true);

    const [effect] = sleightEffects(ana);
    expect(effect.getFlag("eclipsephase", SUPPRESSED_ITEM_FLAG)).toBe("own1");
    expect(effect.getFlag("eclipsephase", SLEIGHT_FLAG).choice).toEqual({ rule: "calmDisorder", traitName: "Body Dysmorphia" });
    expect([itemSuppressor(ana, ana.items.get("own1")), itemSuppressor(ana, ana.items.get("own2"))]).toEqual(["Tranquility", null]);
    expect(own().isSuppressed).toBe(true);
    expect(disorderChoices("calmDisorder", caster, ana).map(entry => entry.label)).toEqual(["Phobia"]);
    expect(ana.items.get("own1")).toBeTruthy();

    await ana.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    expect(itemSuppressor(ana, ana.items.get("own1"))).toBeNull();
    expect(own().isSuppressed).toBe(false);
  });

  test("an effect that is switched off or has run out relieves nothing", async () => {
    const ana = mind("Ana");
    await ana.createEmbeddedDocuments("Item", [trait("Phobia_e2tgNfuwGnznhQbd.json", "own1")]);
    const flags = { eclipsephase: { [SUPPRESSED_ITEM_FLAG]: "own1" } };
    await ana.createEmbeddedDocuments("ActiveEffect", [{ name: "Off", disabled: true, flags }, { name: "Over", duration: { expired: true }, flags }]);

    expect(itemSuppressor(ana, ana.items.get("own1"))).toBeNull();
  });

  test("traits and sleights placed before 3.0 get their mark and special effect by name, Morphing Disorder and those set by hand do not", () => {
    const placed = (name, system = {}) => _ep30_missingDisorder({ name, type: "traits", system });
    expect(placed("Paranoia")).toEqual({ "system.disorder": true });
    expect(placed("Phobia: Spiders")).toEqual({ "system.disorder": true });
    expect(placed("Phobia (Heights)")).toEqual({ "system.disorder": true });
    expect(placed("Paranoia", { disorder: true })).toBeNull();
    expect(placed("Morphing Disorder II")).toBeNull();
    expect(placed("Anxiety")).toEqual({ "system.disorder": true });
    expect(placed("Anxietyless")).toBeNull();
    expect(placed("Enemy")).toBeNull();
    expect(_ep30_missingDisorder({ name: "Paranoia", type: "gear", system: {} })).toBeNull();
    expect(_ep30_missingDisorder({ name: "Infectious Mind", type: "aspect", system: {} })).toEqual({ "system.landingRule": "lendDisorder" });
    expect(_ep30_missingDisorder({ name: "Tranquility", type: "aspect", system: { landingRule: "none" } })).toEqual({ "system.landingRule": "calmDisorder" });
    expect(_ep30_missingDisorder({ name: "Tranquility", type: "aspect", system: { landingRule: "recharge" } })).toBeNull();
    expect(_ep30_missingDisorder({ name: "Spam", type: "aspect", system: {} })).toBeNull();
  });
});

describe("a sleight that gives control over its target", () => {
  const OWNER = 3;
  const PLAYER = { id: "player1", isGM: false };
  const OTHER = { id: "player2", isGM: false };
  let users;

  /**
   * An async a player owns, knowing the compendium's Animal Control.
   * @returns {Promise<Actor>} The async
   */
  async function tamer() {
    const caster = async();
    await caster.createEmbeddedDocuments("Item", [{ ...loadPackItem("psi-sleights/Animal_Control_AmDEH045uuR3JMYP.json"), _id: "animal1" }]);
    caster.ownership = { default: 0, [PLAYER.id]: OWNER };
    return caster;
  }

  /**
   * An animal nobody but the GM owns.
   * @param {Object} [ownership] - Further ownership levels
   * @returns {Actor} The animal
   */
  function animal(ownership = {}) {
    const beast = makeActor({ type: "goon", name: "Smart Dog", system: { aptitudes: { wil: { value: 10 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }] });
    beast.ownership = { default: 0, ...ownership };
    return beast;
  }

  const handedOver = actor => sleightEffects(actor).find(effect => effect.flags.eclipsephase[CONTROL_FLAG]);

  beforeEach(() => {
    users = game.users;
    game.users = Object.assign([PLAYER, OTHER], { activeGM: { id: game.user.id }, get: id => [PLAYER, OTHER].find(user => user.id === id) ?? null });
    registerControlHooks();
  });

  afterEach(() => {
    game.users = users;
  });

  test("the compendium's Animal Control carries the rule, and the rule says that it gives control", () => {
    expect(loadPackItem("psi-sleights/Animal_Control_AmDEH045uuR3JMYP.json").system.landingRule).toBe("control");
    expect(getLandingRule("control").givesControl).toBe(true);
  });

  test("Animal Control makes the async's players owners of the target while it lasts, tells them and the GMs, and hands the target back", async () => {
    const caster = await tamer();
    const dog = animal({ [OTHER.id]: 2 });
    await landOn(caster, "animal1", dog, 30);
    await until(() => dog.ownership[PLAYER.id] === OWNER);

    expect(handedOver(dog).flags.eclipsephase[CONTROL_FLAG]).toBe(caster.uuid);
    expect(controllers(dog)).toEqual([PLAYER.id]);
    expect(dog.ownership).toEqual({ default: 0, [OTHER.id]: 2, [PLAYER.id]: OWNER });
    expect(dog.getFlag("eclipsephase", CONTROLLED_FLAG)).toEqual({ users: { [PLAYER.id]: null } });
    const card = createdMessages.at(-1);
    expect(card.content ?? JSON.stringify(card)).toContain("ep2e.psi.control.given");
    expect(card.whisper).toEqual(expect.arrayContaining([PLAYER.id]));
    expect(card.whisper).not.toContain(OTHER.id);

    await dog.deleteEmbeddedDocuments("ActiveEffect", [handedOver(dog).id]);
    await until(() => !(PLAYER.id in dog.ownership));
    expect(dog.ownership).toEqual({ default: 0, [OTHER.id]: 2 });
    expect(dog.getFlag("eclipsephase", CONTROLLED_FLAG)).toBeUndefined();
  });

  test("a player gets back the level it had, and an effect that is switched off hands nothing over", async () => {
    const caster = await tamer();
    const dog = animal({ [PLAYER.id]: 2 });
    await landOn(caster, "animal1", dog, 30);
    await until(() => dog.ownership[PLAYER.id] === OWNER);
    expect(dog.getFlag("eclipsephase", CONTROLLED_FLAG).users).toEqual({ [PLAYER.id]: 2 });

    await handedOver(dog).update({ disabled: true });
    await until(() => dog.ownership[PLAYER.id] === 2);
    expect(controllers(dog)).toEqual([]);
    await handedOver(dog).update({ disabled: false });
    await until(() => dog.ownership[PLAYER.id] === OWNER);
    expect(dog.ownership[PLAYER.id]).toBe(OWNER);

    await dog.deleteEmbeddedDocuments("ActiveEffect", [handedOver(dog).id]);
    await until(() => dog.ownership[PLAYER.id] === 2);
    expect(dog.ownership).toEqual({ default: 0, [PLAYER.id]: 2 });
  });

  test("the target stays handed over for as long as one effect names the players", async () => {
    const caster = await tamer();
    const dog = animal();
    await landOn(caster, "animal1", dog, 30);
    await until(() => dog.ownership[PLAYER.id] === OWNER);
    const first = handedOver(dog);
    const [second] = await dog.createEmbeddedDocuments("ActiveEffect", [{ name: "Leash", flags: { eclipsephase: { [CONTROL_FLAG]: caster.uuid } } }]);

    await dog.deleteEmbeddedDocuments("ActiveEffect", [first.id]);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(dog.ownership[PLAYER.id]).toBe(OWNER);
    await dog.deleteEmbeddedDocuments("ActiveEffect", [second.id]);
    await until(() => !(PLAYER.id in dog.ownership));
    expect(dog.ownership).toEqual({ default: 0 });
  });

  test("an unlinked token is handed over alone: it keeps a copy of its world actor's ownership, which follows that actor from then on", async () => {
    const caster = await tamer();
    const scene = { uuid: "Scene.s1", tokens: [] };
    const data = { type: "goon", name: "Stray", ownership: { default: 0, [OTHER.id]: 2 }, system: { aptitudes: { wil: { value: 10 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }] };
    const husk = makeUnlinkedToken(scene, data);
    const world = makeActor(data);
    const mirrors = () => husk.getFlag("eclipsephase", CONTROLLED_FLAG)?.mirrors === true;
    husk.token.baseActor = world;
    husk.token.delta = { get _source() { return { ownership: mirrors() ? husk.ownership : null }; }, update: changes => husk.update(changes) };
    jest.spyOn(world, "getDependentTokens").mockReturnValue([husk.token]);
    expect(await syncControl(husk)).toBe(false);
    expect(mirrors()).toBe(false);

    await landOn(caster, "animal1", husk, 30);
    await until(() => husk.ownership[PLAYER.id] === OWNER);
    expect(husk.ownership).toEqual({ default: 0, [OTHER.id]: 2, [PLAYER.id]: OWNER });
    expect(husk.getFlag("eclipsephase", CONTROLLED_FLAG)).toEqual({ mirrors: true });
    expect(world.ownership).toEqual({ default: 0, [OTHER.id]: 2 });

    await husk.deleteEmbeddedDocuments("ActiveEffect", [handedOver(husk).id]);
    await until(() => !(PLAYER.id in husk.ownership));
    expect(husk.ownership).toEqual({ default: 0, [OTHER.id]: 2 });
    expect(mirrors()).toBe(true);

    await world.update({ [`ownership.${OTHER.id}`]: OWNER });
    await until(() => husk.ownership[OTHER.id] === OWNER);
    expect(husk.ownership).toEqual({ default: 0, [OTHER.id]: OWNER });
  });

  test("a player's client lets go of an unlinked token that changed hands and draws it anew where the player lost it", () => {
    const scene = { uuid: "Scene.s1", tokens: [] };
    const husk = makeUnlinkedToken(scene, { type: "goon", name: "Stray" });
    const world = makeActor({ type: "goon", name: "World" });
    const drawn = (isOwner) => ({ isOwner, release: jest.fn(), renderFlags: { set: jest.fn() } });
    const tokens = globalThis.canvas?.tokens;
    const canvas = globalThis.canvas ?? (globalThis.canvas = {});
    canvas.tokens = { cycleTokens: jest.fn() };
    try {
      husk.token.object = drawn(false);
      resetTokenControl(husk, { ownership: {} });
      expect(husk.token.object.release).not.toHaveBeenCalled();

      game.user.isGM = false;
      resetTokenControl(husk, { name: "Other" });
      resetTokenControl(world, { ownership: {} });
      expect(husk.token.object.release).not.toHaveBeenCalled();

      resetTokenControl(husk, { ownership: {} });
      expect(husk.token.object.release).toHaveBeenCalledTimes(1);
      expect(husk.token.object.renderFlags.set).toHaveBeenCalledWith({ redraw: true });
      expect(canvas.tokens.cycleTokens).toHaveBeenCalledWith(true, true);

      husk.token.object = drawn(true);
      resetTokenControl(husk, { ownership: {} });
      expect(husk.token.object.release).toHaveBeenCalledTimes(1);
      expect(husk.token.object.renderFlags.set).not.toHaveBeenCalled();
    } finally {
      game.user.isGM = true;
      canvas.tokens = tokens;
    }
  });

  test("an async no player owns hands nothing over and posts no card, and only the active GM's client changes ownership", async () => {
    const caster = await tamer();
    caster.ownership = { default: 0 };
    const dog = animal();
    const before = createdMessages.length;
    await landOn(caster, "animal1", dog, 30);
    await until(() => sleightEffects(dog).length === 1);
    expect(controllers(dog)).toEqual([]);
    expect(await syncControl(dog)).toBe(false);
    expect(createdMessages.slice(before).some(message => (message.content ?? JSON.stringify(message)).includes("ep2e.psi.control"))).toBe(false);

    caster.ownership = { default: 0, [PLAYER.id]: OWNER };
    game.users.activeGM = { id: "another-gm" };
    const cat = animal();
    await landOn(caster, "animal1", cat, 30);
    await until(() => sleightEffects(cat).length === 1);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(handedOver(cat)).toBeTruthy();
    expect(cat.ownership).toEqual({ default: 0 });
  });

  test("an Animal Control placed before 3.0 gets its special effect, one set by hand does not", () => {
    expect(_ep30_missingControl({ name: "Animal Control", type: "aspect", system: {} })).toEqual({ "system.landingRule": "control" });
    expect(_ep30_missingControl({ name: "Animal Control", type: "aspect", system: { landingRule: "query" } })).toBeNull();
    expect(_ep30_missingControl({ name: "Puppeteer", type: "aspect", system: {} })).toBeNull();
  });
});

describe("what a target knows of the sleight working on it", () => {
  const PLAYER = { id: "testuser", isGM: false };
  const asPlayerOf = (target, caster) => {
    game.user.isGM = false;
    target.ownership = { testuser: 3, default: 0 };
    caster.ownership = { default: 0 };
  };
  const defenceCard = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
  const identify = async message => {
    const state = message.getFlag("eclipsephase", "attackDefence");
    await message.update({ "flags.eclipsephase.attackDefence": { ...state, entries: state.entries.map(entry => ({ ...entry, identify: "yes" })) } });
  };

  test("the GMs, the async's players, a willing target and the async itself know it; the target's players do not", () => {
    const caster = makeActor({ type: "character", name: "Async", ownership: { async: 3, default: 0 } });
    const ana = makeActor({ type: "character", name: "Ana", ownership: { testuser: 3, default: 0 } });
    const sleight = { sleightName: "Block Skill", asyncUuid: caster.uuid, targetUuid: ana.uuid, attackId: "a1" };

    expect(knowsSleight(sleight, { id: "gm", isGM: true })).toBe(true);
    expect(knowsSleight(sleight, { id: "async", isGM: false })).toBe(true);
    expect(knowsSleight(sleight, PLAYER)).toBe(false);
    expect(knowsSleight({ ...sleight, willing: true }, PLAYER)).toBe(true);
    expect(knowsSleight({ ...sleight, targetUuid: caster.uuid }, PLAYER)).toBe(true);
    expect(knowsSleight({ sleightName: "Old", asyncUuid: null }, PLAYER)).toBe(true);
    expect(shownSleightName(sleight, PLAYER)).toBe(FOREIGN_NAME);
    expect(shownSleightName(sleight, { id: "async", isGM: false })).toBe("Block Skill");
  });

  test("a target that identified the sleight on its defence card knows it from then on", async () => {
    const caster = async();
    const ana = mind("Ana");
    const card = await landOn(caster, "spam1", ana, 30);
    await until(() => sleightEffects(ana).length);
    asPlayerOf(ana, caster);
    const attackId = card.getFlag("eclipsephase", "targetedAttack")?.id ?? defenceCard().getFlag("eclipsephase", "attackDefence").attack.id;
    const [spam] = sleightEffects(ana);

    expect(identifiedSleight(attackId, ana.uuid)).toBe(false);
    expect(effectSourceName(spam)).toBe(FOREIGN_NAME);
    await identify(defenceCard());
    expect(identifiedSleight(attackId, ana.uuid)).toBe(true);
    expect(effectSourceName(spam)).toBe("Spam");
  });

  test("a blocked skill names an outside influence to the target's players", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "block1", ana, 30);
    const flag = createdMessages.filter(message => message.getFlag?.("eclipsephase", "sleightChoice")).at(-1).getFlag("eclipsephase", "sleightChoice");
    await applySleightChoice({ ...flag, skillKey: "guns", skillName: "Guns" });

    expect(blockedSkillReason(ana, "guns")).toContain("ep2e.psi.choice.blocked ");
    asPlayerOf(ana, caster);
    expect(blockedSkillReason(ana, "guns")).toBe('ep2e.psi.choice.blockedForeign {"skill":"Guns"}');
  });

  test("a sleight's modifier on the roll reads as an outside influence to the target's players and carries its mention", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "spam1", ana, 30);
    await until(() => sleightEffects(ana).length);

    expect(globalModifiers(ana).find(entry => entry.modifier === -10)).toMatchObject({ label: "Spam" });
    asPlayerOf(ana, caster);
    const line = globalModifiers(ana).find(entry => entry.modifier === -10);
    expect(line.label).toBe(FOREIGN_NAME);
    expect(line.mention).toContain(`class="${MENTION_CLASS}"`);
    expect(line.mention).toContain('data-sleight="Spam"');
  });

  test("the Effects panel shows a sleight the player may not know as an outside influence, without its description", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "spam1", ana, 30);
    await until(() => sleightEffects(ana).length);
    const rowOf = () => runningEffectGroups().find(group => group.name === "Ana")?.effects.find(row => row.effectId === sleightEffects(ana)[0].id);

    expect(rowOf().name).toBe("Spam");
    asPlayerOf(ana, caster);
    game.user.character = ana;
    expect(rowOf()).toMatchObject({ name: FOREIGN_NAME, hasInfo: false });
  });

  test("Empathic Scan's option stays named on the async; on a target it would be an outside influence named by its tests", async () => {
    const caster = async();
    const ana = mind("Ana");
    await landOn(caster, "scan1", ana, 50);
    await until(() => sleightEffects(caster).length);
    caster.ownership = { testuser: 3, default: 0 };
    game.user.isGM = false;

    const [own] = sleightRollOptions(caster, { key: "kinesics" });
    expect(own.foreign).toBeUndefined();
    expect(own.name).toBe("ep2e.psi.option.socialTests: Ana");

    const [scan] = sleightEffects(caster);
    await scan.update({ [`flags.eclipsephase.${SLEIGHT_FLAG}`]: { ...scan.getFlag("eclipsephase", SLEIGHT_FLAG), asyncUuid: ana.uuid, targetUuid: caster.uuid, willing: false } });
    ana.ownership = { default: 0 };
    const [foreign] = sleightRollOptions(caster, { key: "kinesics" });
    expect(foreign.foreign).toBe(true);
    expect(foreign.name.startsWith(`${FOREIGN_NAME}: `)).toBe(true);
    expect(foreign.mention).toContain('data-sleight="ep2e.psi.option.socialTests: Ana"');
  });

  test("a card's mention shows each reader the name only where that reader may know it", () => {
    const caster = makeActor({ type: "character", name: "Async", ownership: { async: 3, default: 0 } });
    const ana = makeActor({ type: "character", name: "Ana", ownership: { testuser: 3, default: 0 } });
    const markup = sleightMention({ sleightName: "Mind <Lock>", asyncUuid: caster.uuid, targetUuid: ana.uuid, attackId: "a1" });
    expect(markup).toContain("Mind &#60;Lock&#62;");
    expect(markup).not.toContain("<Lock>");

    const mention = { dataset: { sleight: "Mind <Lock>", async: caster.uuid, target: ana.uuid, attack: "a1", willing: "" }, textContent: FOREIGN_NAME };
    const root = { querySelectorAll: selector => selector === `.${MENTION_CLASS}` ? [mention] : [] };
    revealSleightMentions(root);
    expect(mention.textContent).toBe("Mind <Lock>");
    game.user.isGM = false;
    revealSleightMentions(root);
    expect(mention.textContent).toBe(FOREIGN_NAME);
  });

  test("damage over time from a sleight goes to the target's players and the GMs, naming it as a mention", async () => {
    const ana = mind("Ana");
    seedRolls([3]);
    await dealTickDamage(ana, { name: "Pyrokinesis", mention: "<span class=\"ep-sleight-mention\">x</span>", whisper: ["player", "gm"], damage: "1d6", notes: [] }, 1);
    const card = createdMessages.at(-1);
    expect(card.whisper).toEqual(["player", "gm"]);
    expect(card.content).toContain("ep-sleight-mention");
    expect(card.content).not.toContain("Pyrokinesis");
  });
});
