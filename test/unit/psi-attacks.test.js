import fs from "fs";
import path from "path";
import { registerTargetedAttackHooks, applyTargetedAttack, rollDefence, rollRemainingDefences, yieldDefence, defenceDataset, attackPicking, defenceHeadline, defenceOutcome, sleightMissed, mayIdentify, rollIdentify, acceptSweep } from "../../module/rolls/attacks.js";
import { usePoolFromChat } from "../../module/rolls/pools.js";
import { registerChemicalAttacks, registerDoseHooks } from "../../module/common/doses.js";
import { registerWeaponAttacks, rollAttackDamage, sleightDamage } from "../../module/rolls/damage.js";
import { registerSleightAttacks, registerPsiTouch, touchComesFirst, useSleightAfterTouch, detectSleightAttack, sleightModifiers, psiRangeBand, isAsync, pushesRange, lockedOutOf, setLockOut, LOCK_OUT_FLAG, PSI_CURSOR, PSI_UNSUITABLE, psiDefenseModifiers, targetAwareness, raisesInfection, IDENTIFY_ROLL, sweptSense, sweepModifier, sweptRoll, sweepTargets, sensedBodies, sweepNewcomers, SWEEP_EFFECT, SWEPT_FLAG, SENSE_CARD, animalModifier, psiDefaultMultiplier, easedInfection, feedsOnStress, feedbackOf, controlsInfection, PSI_TRAITS, ownPsiTier, isExsurgent, catchesInfection, exsurgentPush, npcOnly, NPC_ONLY_MARKER, PSI_TARGETING, sleightLanding, reachingChanges } from "../../module/rolls/psi.js";
import { actorSenses } from "../../module/canvas/senses.js";
import { targetKinds, CYBERBRAIN_MARKER } from "../../module/common/morp-functions.js";
import { _ep28_missingPsiArmorMarker, _ep30_missingPsiDefense, _ep30_missingPsiCamouflage, _ep30_missingPsiKick, _ep30_missingNpcOnlyMarker, _ep30_stripMemoryDuration } from "../../module/common/migration.js";
import { RollCheck } from "../../module/rolls/dice.js";
import { resetStrainFamilies, registerCoreStrainFamilies, registerStrainFamily } from "../../module/rolls/strain-families.js";
import { isRunningEffect } from "../../module/common/time.js";
import { makeActor, makeItem, resetWorld, seedRolls, seedDialogs, loadPackItem } from "../setup/factories.js";
import { doseEffectData, defendedDoseData } from "../../module/common/doses.js";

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
 * A goon async knowing the compendium's Psychic Stab, Nightmare and a gamma sleight without
 * damage. A goon is used so the psi test is not followed by an Infection Test, which is not what
 * these tests are about.
 * @param {String[]} [traits] - Names of traits it carries, e.g. "Brain Worm"
 * @returns {Actor} The async
 */
function async(traits = []) {
  const stab = { ...loadPackItem("psi-sleights/Psychic_Stab_tBGTxks2mjQgtmDL.json"), _id: "stab1" };
  const nightmare = { ...loadPackItem("psi-sleights/Nightmare_49Rrz2AKFuFFaFPR.json"), _id: "night1" };
  const sense = { _id: "sense1", name: "Sense", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } };
  const owned = traits.map((name, index) => ({ _id: `trait${index}`, name, type: "traits", system: {} }));
  return makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [stab, nightmare, sense, ...owned] });
}

/**
 * A target in a biomorph of WIL 15, carrying Psi Armor when asked.
 * @param {String} name - Its name
 * @param {Object} [options] - psiArmor: knows the Psi Armor sleight; morph: "bio" or "synth"
 * @returns {Actor} The target
 */
function mind(name, { psiArmor = false, morph = "bio" } = {}) {
  const items = [{ _id: "morph1", name: "Morph", type: "morph", system: { type: morph, dur: 30 } }];
  if (psiArmor) items.push({ ...loadPackItem("psi-sleights/Psi_Armor_3jo1yxsTs5wwsn06.json"), _id: "armor1" });
  return makeActor({ type: "character", name, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items });
}

/**
 * Casts a sleight with the d100 showing the given value.
 * @param {Actor} actor - The async
 * @param {String} itemid - The sleight
 * @param {Number} die - The d100 result
 * @param {Object} [options] - Further dialog options, e.g. push or preTargets
 * @returns {Promise<Object>} The psi test's card
 */
async function cast(actor, itemid, die, options = {}) {
  seedRolls([die]);
  await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid, pooltype: "Moxie" }, actor.system, actor, { skipDialog: true, presetOptions: { ...PUBLIC, ...options } }, null, "psiSleight");
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
}

/**
 * The defence cards posted so far.
 * @returns {Object[]} The cards
 */
function defenceCards() {
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"));
}

/**
 * The damage cards posted so far.
 * @returns {Object[]} The cards
 */
function damageCards() {
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "damageCard"));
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

describe("a psi-gamma sleight used on someone", () => {
  test("a damaging sleight is a damage attack, resisted with WIL, picked with the lightning, unable to reach a synthmorph", async () => {
    const card = await cast(async(), "stab1", 30);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack).toMatchObject({ effect: "damage", defence: "will", targets: 1, cursor: PSI_CURSOR, strainFamily: "psi", payload: { armorUsed: "mental", damageTarget: "physical" } });
  });

  test("a sleight without damage is an attack all the same, whose outcome stays on the cards", async () => {
    const card = await cast(async(), "sense1", 30);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack).toMatchObject({ effect: "sleight", defence: "will" });
  });

  test("Additional Target reaches two, Power halves the WIL resisting it, Penetration halves mental armour", () => {
    const actor = async();
    const context = push => ({ rolledFrom: "psiSleight", actor, dataset: { itemid: "stab1" }, options: { push } });

    expect(detectSleightAttack(context("target"), { damaging: true }).targets).toBe(2);
    expect(detectSleightAttack(context("power"), { damaging: true }).payload.halveWill).toBe(true);
    expect(detectSleightAttack(context("penetration"), { damaging: true }).payload.armorPiercing).toBe(true);
    expect(detectSleightAttack(context(""), { damaging: false })).toBeNull();
  });

  test("the dialog picks one target, two with Additional Target, and refuses a synthmorph", () => {
    const picking = attackPicking({ rolledFrom: "psiSleight", actor: async(), dataset: { itemid: "stab1" } });

    expect(picking.count({ elements: { push: { value: "" } } })).toBe(1);
    expect(picking.count({ elements: { push: { value: "target" } } })).toBe(2);
    expect(picking.refuse({ actor: mind("Bot", { morph: "synth" }) })).toContain("ep2e.targeting.unsuitable");
    expect(picking.refuse({ actor: mind("Ana") })).toBeNull();
  });

  test("touch adds +20, a target running a cyberbrain -30", () => {
    const actor = async();
    const brain = { _id: "brain1", name: "Cyberbrain", type: "ware", system: { boundTo: "morph1" }, effects: [{ name: "Cyberbrain", disabled: true, changes: [{ key: CYBERBRAIN_MARKER, value: "true", type: "override" }] }] };
    const pod = makeActor({ type: "character", name: "Pod", system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Pod", type: "morph", system: { type: "bio" } }, brain] });

    const modifiers = sleightModifiers({ rolledFrom: "psiSleight", actor, dataset: { itemid: "stab1" }, options: { psiTouch: true, preTargets: pod.uuid } }, targetKinds);

    expect(modifiers.map(modifier => modifier.value)).toEqual([20, -30]);
  });

  test("psi range (Core p.276-277): point-blank 2 m, close 10 m, then -10 per 2 m; doubled against asyncs, and once more by Increased Range", () => {
    const at = (distance, options) => [psiRangeBand(distance, options).band, psiRangeBand(distance, options).modifier];

    expect([at(2), at(3), at(10), at(11), at(12), at(13)]).toEqual([["pointBlank", 10], ["close", 0], ["close", 0], ["beyond", -10], ["beyond", -10], ["beyond", -20]]);
    expect([at(4, { async: true }), at(20, { async: true }), at(24, { async: true }), at(25, { async: true })]).toEqual([["pointBlank", 10], ["close", 0], ["beyond", -10], ["beyond", -20]]);
    expect([at(6, { async: true, pushRange: true }), at(30, { async: true, pushRange: true }), at(4, { pushRange: true })]).toEqual([["pointBlank", 10], ["close", 0], ["pointBlank", 10]]);
  });

  test("an async is a target with the Psi trait or a sleight; Increased Range is on when pushed or as a gamma-boosted async's free push", () => {
    expect([isAsync(async()), isAsync(mind("Ana"))]).toEqual([true, false]);
    expect(pushesRange({ actor: mind("Ana"), options: { push: "range" } })).toBe(true);
    expect(pushesRange({ actor: { system: { additionalSystems: { psiGammaBoosted: true, autoPushSelection: "range" } } }, options: {} })).toBe(true);
    expect(pushesRange({ actor: { system: { additionalSystems: { psiGammaBoosted: false, autoPushSelection: "range" } } }, options: {} })).toBe(false);
  });

  test("measured targets bring the range of the worst-placed one, and touch replaces it", () => {
    const actor = async();
    const near = mind("Ana");
    const far = mind("Bo");
    const context = options => ({ rolledFrom: "psiSleight", actor, dataset: { itemid: "stab1" }, options: { preTargets: `${near.uuid},${far.uuid}`, measuredRanges: "1,14", ...options } });

    expect(sleightModifiers(context({}), () => [])).toEqual([{ text: expect.stringMatching(/ep2e\.roll\.announce\.psi\.range.*"distance":14/), value: -20 }]);
    expect(sleightModifiers(context({ psiTouch: true }), () => []).map(modifier => modifier.value)).toEqual([20]);
    expect(sleightModifiers(context({ measuredRanges: "" }), () => [])).toEqual([]);
  });

  test("the target resists with WIL, on half of it against Power", () => {
    const target = mind("Ana");

    expect(defenceDataset(target, { payload: {} }, "will")).toMatchObject({ apttype: "wil", rollvalue: target.system.aptitudes.wil.roll, pooltype: "Moxie" });
    expect(defenceDataset(target, { payload: { halveWill: true } }, "will").rollvalue).toBe(Math.floor(target.system.aptitudes.wil.roll / 2));
  });
});

describe("what a psi attack does to its targets", () => {
  test("a target who does not resist is struck without a roll, and the damage card follows", async () => {
    const ana = mind("Ana");
    const card = await cast(async(), "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });

    await yieldDefence(defenceCards().at(-1), ana.uuid);
    await until(() => damageCards().length);

    expect(defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0].outcome).toBe("hit");
    expect(damageCards()).toHaveLength(1);
  });

  test("a willing target gets no defence card at all, and the damage card follows at once", async () => {
    const ana = mind("Ana");
    const card = await cast(async(), "stab1", 30, { willing: true });
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    await until(() => damageCards().length);

    expect(defenceCards()).toHaveLength(0);
    expect(damageCards()).toHaveLength(1);
  });

  test("a defender who wins with a critical success locks the async out", async () => {
    const ana = mind("Ana");
    const card = await cast(async(), "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    seedRolls([33]);

    await rollDefence(defenceCards().at(-1), ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0].outcome);

    expect(defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0]).toMatchObject({ outcome: "none", lockedOut: true });
    expect(defenceCards().at(-1).content).toContain('<p class="ep-defence-note">ep2e.chat.defence.lockedOut</p>');
  });

  test("the lock-out lies on the async as a running effect, refuses that mind in the picker before and after the roll, and ends with the async's recharge", async () => {
    const caster = async();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const card = await cast(caster, "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    seedRolls([33]);
    await rollDefence(defenceCards().at(-1), ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => lockedOutOf(caster, ana));

    const lock = caster.effects.find(effect => effect.getFlag("eclipsephase", LOCK_OUT_FLAG));
    expect(lock.flags.eclipsephase[LOCK_OUT_FLAG]).toEqual({ targetUuid: ana.uuid, attackId: card.getFlag("eclipsephase", "roll").targetedAttack.id });
    expect(lock.name).toBe('ep2e.psi.lockOut.name {"target":"Ana"}');
    expect(isRunningEffect(lock)).toBe(true);
    expect(lockedOutOf(caster, bo)).toBe(false);

    const before = attackPicking({ rolledFrom: "psiSleight", actor: caster, dataset: { itemid: "stab1" }, options: {} });
    expect(before.refuse({ actor: ana })).toContain("ep2e.targeting.lockedOut");
    expect(before.refuse({ actor: bo })).toBeNull();
    let refused = null;
    const again = await cast(caster, "stab1", 30);
    await applyTargetedAttack(again, { pick: async ({ refuse }) => { refused = refuse({ actor: ana }); return [{ actor: bo }]; }, confirm: async () => true });
    expect(refused).toContain("ep2e.targeting.lockedOut");

    registerSleightAttacks();
    Hooks.callAll("eclipsephase.postRest", caster, "short", {});
    await until(() => !lockedOutOf(caster, ana));
    expect(lockedOutOf(caster, ana)).toBe(false);
  });

  test("a pool point that turns the critical defence lifts the lock-out again, and an ordinary win sets none", async () => {
    const caster = async();
    const ana = mind("Ana");
    await setLockOut({ actorUuid: caster.uuid, targetUuid: ana.uuid, attackId: "a1", locked: true });
    await setLockOut({ actorUuid: caster.uuid, targetUuid: ana.uuid, attackId: "a1", locked: true });
    expect(caster.effects.filter(effect => effect.getFlag("eclipsephase", LOCK_OUT_FLAG))).toHaveLength(1);
    await setLockOut({ actorUuid: caster.uuid, targetUuid: ana.uuid, attackId: "a1", locked: false });
    expect(lockedOutOf(caster, ana)).toBe(false);

    const card = await cast(caster, "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    seedRolls([40]);
    await rollDefence(defenceCards().at(-1), ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0].outcome);
    expect(defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0].outcome).toBe("none");
    expect(lockedOutOf(caster, ana)).toBe(false);
  });

  test("Psychic Stab's damage meets the target's mental armour, WIL / 3 from Psi Armor", async () => {
    const ana = mind("Ana", { psiArmor: true });
    const card = await cast(async(), "stab1", 30, { willing: true });
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    await until(() => damageCards().length);
    seedRolls([7, 8]);

    const total = await rollAttackDamage(damageCards()[0]);

    expect(ana.system.mental.armorTotal).toBe(5);
    expect(ana.system.health.physical.value).toBe(Math.max(0, total - 5));
    expect(damageCards()[0].content).toContain("ep2e.chat.damage.attackHit");
  });

  test("Nightmare's damage is stress on the mind", async () => {
    const ana = mind("Ana");
    const card = await cast(async(), "night1", 30, { willing: true });
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    await until(() => damageCards().length);
    seedRolls([3, 4]);

    const total = await rollAttackDamage(damageCards()[0]);

    expect(ana.system.health.mental.value).toBe(total);
    expect(ana.system.health.physical.value).toBe(0);
    expect(damageCards()[0].content).toContain("ep2e.chat.damage.amountStress");
  });

  test("a sleight without damage posts no damage card, its outcome stays on the cards", async () => {
    const ana = mind("Ana");
    const card = await cast(async(), "sense1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });

    await yieldDefence(defenceCards().at(-1), ana.uuid);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(card.getFlag("eclipsephase", "taskCard").targets[0].outcome).toBe("hit");
    expect(damageCards()).toHaveLength(0);
    expect(defenceCards().at(-1).content).toContain("ep2e.chat.defence.notResisted");
    expect(card.content).toContain("ep2e.chat.defence.outcome.will.hit");
  });
});

describe("the Psi Armor sleight's marker", () => {
  test("a Psi Armor sleight from before 2.8 gets the marker, one that has it does not", () => {
    const old = { type: "aspect", name: "Psi Armor", effects: [] };
    const current = loadPackItem("psi-sleights/Psi_Armor_3jo1yxsTs5wwsn06.json");

    expect(_ep28_missingPsiArmorMarker(old).changes).toEqual([expect.objectContaining({ key: "system.mods.psiArmor", value: "true" })]);
    expect(_ep28_missingPsiArmorMarker({ ...current, effects: current.effects.map(effect => ({ ...effect, changes: effect.system.changes })) })).toBeNull();
    expect(_ep28_missingPsiArmorMarker({ type: "aspect", name: "Psychic Stab", effects: [] })).toBeNull();
  });
});

describe("what the target of a sleight notices (Core p.276, Character Options p.134, p.141)", () => {
  /**
   * Casts Psychic Stab on 30 at Ana (WIL Check 45) and rolls her defence on the given die.
   * @param {Number} die - Ana's d100
   * @param {String[]} [traits] - The async's traits
   * @returns {Promise<Object>} The defence card's entry for Ana and the card
   */
  async function defend(die, traits = []) {
    registerSleightAttacks();
    const ana = mind("Ana");
    const card = await cast(async(traits), "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    seedRolls([die]);
    await rollDefence(defenceCards().at(-1), ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defenceCards().at(-1).getFlag("eclipsephase", "attackDefence").entries[0].outcome);
    const defence = defenceCards().at(-1);
    return { entry: defence.getFlag("eclipsephase", "attackDefence").entries[0], card: defence };
  }

  test("the card asks to resist an outside influence, without naming psi, until every target on it has rolled", async () => {
    registerSleightAttacks();
    const ana = mind("Ana");
    const bo = mind("Bo");
    const card = await cast(async(), "stab1", 30, { push: "target" });
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }, { actor: bo }], confirm: async () => true });
    const defence = defenceCards().at(-1);
    expect(defence.content).toContain("ep2e.chat.defence.headlineWill");
    expect(defence.content).not.toContain("ep2e.chat.defence.headline {");

    seedRolls([40]);
    await rollDefence(defence, ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defence.getFlag("eclipsephase", "attackDefence").entries[0].outcome);
    expect(defence.content).toContain("ep2e.chat.defence.headlineWill");

    seedRolls([60]);
    await rollDefence(defence, bo.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defence.getFlag("eclipsephase", "attackDefence").entries[1].outcome);
    expect(defence.content).not.toContain("ep2e.chat.defence.headlineWill");
  });

  test.each([
    ["wins her WIL Check", 40, "something"],
    ["succeeds on her WIL Check but rolls lower than the async", 20, "something"],
    ["fails her WIL Check", 60, "none"]
  ])("a target who %s (die %i) notices: %s", async (name, die, aware) => {
    const { entry, card } = await defend(die);
    expect(entry.aware).toBe(aware);
    expect(card.content).toContain(`ep2e.chat.defence.aware.${aware}`);
  });

  test("against Brain Worm a target who wins notices nothing, as the async's test succeeded", async () => {
    const { entry } = await defend(40, ["Brain Worm"]);
    expect(entry).toMatchObject({ outcome: "none", aware: "none" });
  });

  test("against Unusual Aura even a target who fails notices, and who is behind it", async () => {
    const { entry, card } = await defend(60, ["Unusual Aura"]);
    expect(entry).toMatchObject({ outcome: "hit", aware: "source", source: "Async" });
    expect(card.content).toContain("ep2e.chat.defence.aware.source");
  });

  test("Brain Worm lets a target notice when the async failed by a superior failure", async () => {
    const caster = async(["Brain Worm"]);
    expect(await targetAwareness({ actorUuid: caster.uuid, roll: { result: 1 } }, true)).toEqual({ aware: "something", source: null });
    expect(await targetAwareness({ actorUuid: caster.uuid, roll: { result: 2 } }, true)).toEqual({ aware: "none", source: null });
    expect(await targetAwareness({ actorUuid: caster.uuid, roll: { result: 1 } }, false)).toEqual({ aware: "none", source: null });
  });

  test.each([
    [40, "ep2e.chat.defence.resisted", "ep2e.chat.defence.aware.something"],
    [60, "ep2e.chat.defence.notResisted", "ep2e.chat.defence.aware.none"]
  ])("a settled card says in a sentence what the target did (die %i), and below it what she noticed", async (die, result, aware) => {
    const { card } = await defend(die);
    expect(card.content).toMatch(new RegExp(`<p class="ep-defence-outcome">${result.replaceAll(".", "\\.")}</p>\\s*<p class="ep-defence-outcome ep-defence-gap">${aware.replaceAll(".", "\\.")}`));
    expect(card.content).not.toContain("ep2e.chat.defence.outcome.will");
  });

  test("a touch is defended against without the sleight's name, a weapon with its own", () => {
    expect(defenceHeadline({ defence: "melee", touch: true, weaponName: "Nightmare" })).toBe("ep2e.chat.defence.headlineTouch");
    expect(defenceHeadline({ defence: "will", weaponName: "Psi" })).toBe("ep2e.chat.defence.headlineWill");
    expect(defenceHeadline({ defence: "ranged", weaponName: "Pistol" })).toBe('ep2e.chat.defence.headline {"weapon":"Pistol"}');
  });
});

describe("a sleight whose Psi Test missed (Core p.276, Character Options p.134)", () => {
  /**
   * Casts Psychic Stab at Ana, picked before the roll, with the given die against the async's Psi 70.
   * @param {Number} die - The async's d100
   * @param {Object} [options] - traits: the async's; dialog: further dialog options
   * @returns {Promise<Object>} ana, the psi test's card and Ana's defence card, if one came
   */
  async function miss(die, { traits = [], dialog = {} } = {}) {
    registerSleightAttacks();
    const ana = mind("Ana");
    const card = await cast(async(traits), "stab1", die, { preTargets: ana.uuid, ...dialog });
    if (!dialog.willing) await until(() => defenceCards().length);
    return { ana, card, defence: defenceCards().at(-1) };
  }

  /**
   * Rolls Ana's WIL Check (45) on a defence card and waits for its outcome.
   * @param {Object} defence - The defence card
   * @param {Actor} ana - Ana
   * @param {Number} die - Her d100
   * @returns {Promise<Object>} Her entry on the card
   */
  async function resist(defence, ana, die) {
    seedRolls([die]);
    await rollDefence(defence, ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defence.getFlag("eclipsephase", "attackDefence").entries[0].outcome);
    return defence.getFlag("eclipsephase", "attackDefence").entries[0];
  }

  test("only a sleight resisted with WIL counts as missed, and only on a failed roll", () => {
    expect(sleightMissed({ defence: "will", roll: { result: 2, value: 80 } })).toBe(true);
    expect(sleightMissed({ defence: "will", roll: { result: 3, value: 30 } })).toBe(false);
    expect(sleightMissed({ defence: "ranged", roll: { result: 2, value: 80 } })).toBe(false);
    expect(sleightMissed({ defence: "will" })).toBe(false);
    expect(defenceOutcome({ defence: "will", roll: { result: 2, value: 80 } }, { passed: false, result: 2, value: 60 })).toBe("none");
  });

  test("it still reaches a target picked before the roll, who notices it on a successful WIL Check but is not struck", async () => {
    const { ana, defence } = await miss(80);
    expect(defence).toBeDefined();

    const entry = await resist(defence, ana, 40);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(entry).toMatchObject({ outcome: "none", aware: "something" });
    expect(damageCards()).toHaveLength(0);
  });

  test("a target who fails the WIL Check notices nothing and is not struck either", async () => {
    const { ana, defence } = await miss(80);

    const entry = await resist(defence, ana, 60);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(entry).toMatchObject({ outcome: "none", aware: "none" });
    expect(damageCards()).toHaveLength(0);
  });

  test("a target who does not resist is not struck by it", async () => {
    const { ana, defence } = await miss(80);

    await yieldDefence(defence, ana.uuid);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(defence.getFlag("eclipsephase", "attackDefence").entries[0].outcome).toBe("none");
    expect(defence.content).toContain("ep2e.chat.defence.notResisted");
    expect(damageCards()).toHaveLength(0);
  });

  test("a willing target gets neither a defence card nor the sleight", async () => {
    await miss(80, { dialog: { willing: true } });
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(defenceCards()).toHaveLength(0);
    expect(damageCards()).toHaveLength(0);
  });

  test("against Brain Worm a target notices a missed sleight only on the async's superior failure", async () => {
    const critical = await miss(99, { traits: ["Brain Worm"] });
    expect(await resist(critical.defence, critical.ana, 40)).toMatchObject({ outcome: "none", aware: "something" });
  });
});

describe("an async identifying the sleight it noticed (Core p.276)", () => {
  /**
   * A target of WIL 15 and Psi 40 who knows a sleight of her own, so she is an async.
   * @param {String} name - Her name
   * @returns {Actor} The target
   */
  function asyncMind(name) {
    const own = { _id: "own1", name: "Own Sleight", type: "aspect", system: { psiType: "chi", strainFamily: "psi", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } };
    return makeActor({ type: "character", name, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } }, skillsMox: { psi: { value: 40 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, own] });
  }

  /**
   * Casts Psychic Stab on 30 at a target and rolls the target's WIL Check on the given die.
   * @param {Actor} target - The target
   * @param {Number} die - The target's d100
   * @returns {Promise<Object>} The defence card
   */
  async function noticed(target, die) {
    registerSleightAttacks();
    const card = await cast(async(), "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: target }], confirm: async () => true });
    const defence = defenceCards().at(-1);
    seedRolls([die]);
    await rollDefence(defence, target.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defence.getFlag("eclipsephase", "attackDefence").entries[0].outcome);
    return defence;
  }

  /**
   * Rolls the target's Psi Test to identify and waits until the card notes it.
   * @param {Object} defence - The defence card
   * @param {Actor} target - The target
   * @param {Number} die - The d100
   * @returns {Promise<Object>} The target's entry
   */
  async function identify(defence, target, die) {
    seedRolls([die]);
    await rollIdentify(defence, target.uuid, { skipDialog: true, presetOptions: PUBLIC });
    await until(() => defence.getFlag("eclipsephase", "attackDefence").entries[0].identify !== "open");
    return defence.getFlag("eclipsephase", "attackDefence").entries[0];
  }

  test("the attack knows its sleight's name", async () => {
    const card = await cast(async(), "stab1", 30);
    expect(card.getFlag("eclipsephase", "roll").targetedAttack.sleightName).toBe("Psychic Stab");
  });

  test.each([
    ["an async who noticed", { defence: "will", sleightName: "Stab" }, { aware: "something" }, true, true],
    ["an async who knows the source", { defence: "will", sleightName: "Stab" }, { aware: "source" }, true, true],
    ["an async who noticed nothing", { defence: "will", sleightName: "Stab" }, { aware: "none" }, true, false],
    ["someone without psi", { defence: "will", sleightName: "Stab" }, { aware: "something" }, false, false],
    ["an attack from before the sleight's name was kept", { defence: "will" }, { aware: "something" }, true, false],
    ["a dodge", { defence: "ranged", sleightName: "Stab" }, {}, true, false]
  ])("%s may identify: %s", (name, attack, awareness, psi, expected) => {
    const target = psi ? asyncMind("Ana") : mind("Ana");
    expect(mayIdentify(attack, awareness, target)).toBe(expected);
  });

  test("only the Psi Test that identifies raises no Infection", () => {
    expect(raisesInfection("psi", "psiSleight")).toBe(true);
    expect(raisesInfection("psi", "skill")).toBe(true);
    expect(raisesInfection("psi", IDENTIFY_ROLL)).toBe(false);
    expect(raisesInfection("fray", "skill")).toBe(false);
  });

  test("an async who noticed gets the button; a success names the sleight, and no Infection Test follows", async () => {
    const ana = asyncMind("Ana");
    const defence = await noticed(ana, 40);
    expect(defence.getFlag("eclipsephase", "attackDefence").entries[0].identify).toBe("open");
    expect(defence.content).toContain("defenceIdentify");
    const before = createdMessages.length;

    const entry = await identify(defence, ana, 10);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(entry.identify).toBe("yes");
    expect(defence.content).toMatch(/<p class="ep-defence-outcome ep-defence-gap">ep2e\.chat\.defence\.identified<\/p>\s*<p class="ep-defence-outcome"><b>Psychic Stab<\/b><\/p>/);
    expect(defence.content).not.toContain("defenceIdentify");
    expect(createdMessages.length - before).toBe(1);
    expect(createdMessages.at(-1).getFlag("eclipsephase", "roll").rolledFrom).toBe(IDENTIFY_ROLL);
  });

  test("a failed Psi Test says so and leaves no second try", async () => {
    const ana = asyncMind("Ana");
    const defence = await noticed(ana, 40);

    const entry = await identify(defence, ana, 90);

    expect(entry.identify).toBe("no");
    expect(defence.content).toContain("ep2e.chat.defence.notIdentified");
    expect(defence.content).not.toContain("defenceIdentify");
    expect(await rollIdentify(defence, ana.uuid, { skipDialog: true, presetOptions: PUBLIC })).toBeNull();
  });

  test("an async who noticed nothing, and anyone without psi, get no button", async () => {
    const ana = asyncMind("Ana");
    expect((await noticed(ana, 60)).getFlag("eclipsephase", "attackDefence").entries[0].identify).toBeNull();
    const bo = mind("Bo");
    const other = await noticed(bo, 40);
    expect(other.getFlag("eclipsephase", "attackDefence").entries[0].identify).toBeNull();
    expect(other.content).not.toContain("defenceIdentify");
  });
});

describe("Ego Sense: the bodies around the async resist, and it finds those who lose (Core p.276)", () => {
  const EGO = () => ({ ...loadPackItem("psi-sleights/Ego_Sense_YXR7kiITYgQRJp8F.json"), _id: "ego1" });
  const BRAIN = { _id: "brain1", name: "Cyberbrain", type: "ware", system: { boundTo: "morph1" }, effects: [{ name: "Cyberbrain", disabled: true, changes: [{ key: CYBERBRAIN_MARKER, value: "true", type: "override" }] }] };
  let realCanvas;
  let realUsers;

  beforeEach(() => {
    realCanvas = global.canvas;
    realUsers = game.users;
  });

  afterEach(() => {
    global.canvas = realCanvas;
    game.users = realUsers;
  });

  /**
   * A body of WIL 15 for the sense to find, owned by no player unless asked.
   * @param {String} name - Its name
   * @param {Object} [options] - morph: "bio" or "synth"; extra: further items; ownership
   * @returns {Actor} The body
   */
  function body(name, { morph = "bio", extra = [], ownership = { default: 0 } } = {}) {
    return makeActor({ type: "character", name, ownership, system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: morph, dur: 30 } }, ...extra] });
  }

  /**
   * A body hidden from Ego Sense, as the Scramble sleight's effect leaves it.
   * @param {Actor} actor - The body
   * @returns {Actor} The same body
   */
  function scrambled(actor) {
    actor.system.additionalSystems = { ...(actor.system.additionalSystems ?? {}), hiddenFrom: { egoSense: true } };
    return actor;
  }

  /**
   * Lays tokens on a canvas of 100 px to the metre, the async's first, one metre wide each.
   * @param {Actor} caster - The async
   * @param {Object[]} placed - [actor, metres east of the async] each
   * @returns {Object[]} The tokens
   */
  function lay(caster, placed) {
    const token = (actor, metres) => ({ actor, bounds: { x: metres * 100, y: 0, width: 100, height: 100 } });
    const own = token(caster, 0);
    caster.getActiveTokens = () => [own];
    const tokens = [own, ...placed.map(([actor, metres]) => token(actor, metres))];
    global.canvas = { ready: true, grid: { size: 100, distance: 1 }, tokens: { placeables: tokens } };
    return tokens;
  }

  test("the compendium's Ego Sense is a sense found by opposed tests, 10 m around, 20 m pushed for range", () => {
    const changes = loadPackItem("psi-sleights/Ego_Sense_YXR7kiITYgQRJp8F.json").effects.flatMap(effect => effect.system?.changes ?? effect.changes ?? []);
    expect(sweptSense(changes)).toEqual({ sense: "egoSense", range: 10, family: "psi" });
    expect(sweptSense(changes, new Set(["range"]))).toEqual({ sense: "egoSense", range: 20, family: "psi" });
    expect(sweptSense([{ key: "system.additionalSystems.senses.electricalSense", value: true }])).toBeNull();
    expect(sweptSense([])).toBeNull();
  });

  test("the sense that lands reaches as far as the sweep went: twice as far with the range push, for Ego Sense and for a sense of a sleight's own", () => {
    registerSleightAttacks();
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const context = push => ({ rolledFrom: "psiSleight", actor: caster, dataset: { itemid: "ego1" }, options: { push } });
    const reach = (changes, id) => actorSenses({ system: { additionalSystems: { senses: { [id]: changes.find(change => change.key.endsWith(id)).value } } } })[id];

    const plain = detectSleightAttack(context(""), { damaging: false });
    const pushed = detectSleightAttack(context("range"), { damaging: false });
    expect([plain.sweep.range, reach(plain.payload.landing.changes, "egoSense")]).toEqual([10, 10]);
    expect([pushed.sweep.range, reach(pushed.payload.landing.changes, "egoSense")]).toEqual([20, 20]);
    expect(plain.sweep.unmodified).toBeUndefined();
    expect(detectSleightAttack({ ...context(""), ignoresModifiers: true }, { damaging: false }).sweep.unmodified).toBe(true);
    expect(Array.from(caster.items.get("ego1").effects).flatMap(effect => effect.changes ?? effect.system?.changes ?? []).find(change => change.key.endsWith("egoSense")).value).toBe(true);

    const marker = { key: "system.mods.other", type: "add", value: "5" };
    const own = [marker, { key: "system.additionalSystems.senses.machineSense", type: "override", value: { effect: "egoSense", label: "Machine Sense", range: 8, targets: "electric" } }];
    const landed = reachingChanges(own, sweptSense(own, new Set(["range"]), "psi"));
    expect(landed[0]).toBe(marker);
    expect(landed[1].value).toEqual({ effect: "egoSense", label: "Machine Sense", range: 16, targets: "electric" });
    expect(reach(landed, "machineSense")).toBe(16);
    expect(own[1].value.range).toBe(8);
    expect(reachingChanges(own, null)).toBe(own);
  });

  test("a cyberbrain and Scramble each cost the async's roll -30 against that body; size counts as normal", () => {
    const sweep = { sense: "egoSense", range: 10 };
    expect(sweepModifier(sweep, body("Plain"))).toBe(0);
    expect(sweepModifier(sweep, body("Pod", { extra: [BRAIN] }))).toBe(-30);
    expect(sweepModifier(sweep, scrambled(body("Hider")))).toBe(-30);
    expect(sweepModifier(sweep, scrambled(body("Both", { extra: [BRAIN] })))).toBe(-60);
    expect(sweepModifier({ ...sweep, unmodified: true }, scrambled(body("Both", { extra: [BRAIN] })))).toBe(0);
    expect(loadPackItem("psi-sleights/Scramble_SQumYJLzfuFUMQ2E.json").effects[0].system.changes[0].key).toBe("system.additionalSystems.hiddenFrom.egoSense");
  });

  test.each([
    [{ value: 30, result: 3, target: 70 }, -30, 3],
    [{ value: 50, result: 4, target: 70 }, -30, 1],
    [{ value: 50, result: 4, target: 70 }, 0, 4],
    [{ value: 80, result: 2, target: 70 }, 30, 2]
  ])("the roll %j counts with %i as result %i against that body", (roll, modifier, result) => {
    expect(sweptRoll(roll, modifier).result).toBe(result);
  });

  test("it reaches living bodies within its range, walls aside: not machines, not the async, not those farther away", () => {
    const caster = async();
    const near = body("Near");
    const pod = body("Pod", { extra: [BRAIN] });
    const synth = body("Synth", { morph: "synth" });
    const far = body("Far");
    const tokens = lay(caster, [[near, 5], [pod, 9], [synth, 3], [far, 15]]);

    expect(sweepTargets(caster, { sense: "egoSense", range: 10 }, tokens).map(actor => actor.name)).toEqual(["Near", "Pod"]);
    expect(sweepTargets(caster, { sense: "egoSense", range: 20 }, tokens).map(actor => actor.name)).toEqual(["Near", "Pod", "Far"]);
  });

  test("a sense of a sleight's own that works like Ego Sense sweeps as its strain family reaches bodies and counts that family's modifiers", () => {
    registerStrainFamily("wired", {
      targeting: {
        refuses: (actor, kinds) => (kinds.includes("cyberbrain") || kinds[0] === "synthmorph" ? null : kinds[0]),
        modifiers: (actor, kinds) => (kinds[0] === "biomorph" ? [{ text: "x.flesh", value: -30 }] : [])
      }
    });
    const own = [{ key: "system.additionalSystems.senses.machineSense", type: "override", value: { effect: "egoSense", label: "Machine Sense", range: 8, targets: "electric" } }];
    const sweep = sweptSense(own, new Set(["range"]), "wired");
    expect(sweep).toEqual({ sense: "machineSense", range: 16, family: "wired", targets: "electric" });
    // A sense of its own that is not found by opposed tests sweeps nothing.
    expect(sweptSense([{ key: "system.additionalSystems.senses.hum", value: { effect: "electricalSense", range: 5 } }], new Set(), "wired")).toBeNull();

    const caster = async();
    const plain = body("Plain");
    const pod = body("Pod", { extra: [BRAIN] });
    const synth = body("Synth", { morph: "synth" });
    const far = body("Far", { morph: "synth" });
    const tokens = lay(caster, [[plain, 2], [pod, 5], [synth, 9], [far, 30]]);

    expect(sweepTargets(caster, sweep, tokens).map(actor => actor.name)).toEqual(["Pod", "Synth"]);
    expect([sweepModifier(sweep, pod), sweepModifier(sweep, synth)]).toEqual([-30, 0]);
    // In psi's hands the same sense reaches only the living body with a cyberbrain: psi does not work on machines.
    expect(sweepTargets(caster, { ...sweep, family: "psi" }, tokens).map(actor => actor.name)).toEqual(["Pod"]);
  });

  /**
   * The card that follows a sense's roll, once posted.
   * @param {Object} card - The async's roll card
   * @returns {Object|undefined} The sense's card
   */
  function senseCard(card) {
    return createdMessages.find(message => message.getFlag?.("eclipsephase", SENSE_CARD)?.messageId === card.id);
  }

  /**
   * How many bodies the sense's card counts, null while some have yet to resist.
   * @param {Object} card - The async's roll card
   * @returns {Number|null|undefined} The count
   */
  function counted(card) {
    return senseCard(card)?.getFlag("eclipsephase", SENSE_CARD).count;
  }

  test("a player's character gets a card of her own, the rest one card only the GM sees; a card of the async's own counts the GM's bodies it found", async () => {
    registerSleightAttacks();
    game.users = Object.assign([{ id: "p1", isGM: false }], { activeGM: realUsers.activeGM, get: () => null });
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const ana = body("Ana", { type: "character", ownership: { default: 0, p1: 3 } });
    const bo = body("Bo");
    const pod = body("Pod", { extra: [BRAIN] });
    lay(caster, [[ana, 3], [bo, 5], [pod, 7]]);

    const card = await cast(caster, "ego1", 50);
    await until(() => defenceCards().length === 2);
    const [own, gm] = defenceCards();
    expect(own.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).toEqual(["Ana"]);
    expect(own.whisper ?? []).toEqual([]);
    expect(gm.getFlag("eclipsephase", "attackDefence")).toMatchObject({ secret: true, attack: { effect: SWEEP_EFFECT, sweep: { sense: "egoSense", range: 10 } } });
    expect(gm.getFlag("eclipsephase", "attackDefence").entries.map(entry => [entry.name, entry.npc])).toEqual([["Bo", true], ["Pod", true]]);
    expect(gm.content).toContain("defenceRollAll");
    expect(senseCard(card).getFlag("eclipsephase", SENSE_CARD)).toMatchObject({ name: "Async", sleightName: "Ego Sense", count: null });
    expect(senseCard(card).content).toContain("ep2e.chat.attack.sweepPending");
    expect(senseCard(card).whisper ?? []).toEqual(card.whisper ?? []);
    expect(createdMessages.indexOf(senseCard(card))).toBeLessThan(createdMessages.indexOf(own));
    expect(card.content).not.toContain("ep2e.chat.attack.sweep");
    expect(card.getFlag("eclipsephase", "taskCard").targets.map(target => target.name)).toEqual(["Async"]);

    await yieldDefence(own, ana.uuid);
    await yieldDefence(gm, bo.uuid);
    expect(counted(card)).toBeNull();
    await yieldDefence(gm, pod.uuid);
    await until(() => Number.isFinite(counted(card)));

    expect(counted(card)).toBe(1);
    expect(senseCard(card).content).toContain('ep2e.chat.attack.sweepFound {&quot;name&quot;:&quot;Async&quot;,&quot;count&quot;:1}');
    expect(gm.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.outcome)).toEqual(["hit", "none"]);
    const attackId = card.getFlag("eclipsephase", "roll").targetedAttack.id;
    expect(sensedBodies(caster, attackId)).toEqual(expect.arrayContaining([{ uuid: ana.uuid, superior: 1 }, { uuid: bo.uuid, superior: 1 }]));
    expect(sensedBodies(caster, attackId)).toHaveLength(2);
  });

  test("bodies resist with WIL, nothing lands on them, and a body that wins is not found", async () => {
    registerSleightAttacks();
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const bo = body("Bo");
    lay(caster, [[bo, 5]]);

    const card = await cast(caster, "ego1", 50);
    await until(() => defenceCards().length);
    seedRolls([60]);
    await rollDefence(defenceCards()[0], bo.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => Number.isFinite(counted(card)));
    expect(counted(card)).toBe(1);
    expect(Array.from(bo.effects ?? []).some(effect => effect.getFlag?.("eclipsephase", "sleight"))).toBe(false);

    const again = await cast(caster, "ego1", 30);
    await until(() => defenceCards().length === 2);
    seedRolls([40]);
    await rollDefence(defenceCards()[1], bo.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });
    await until(() => Number.isFinite(counted(again)));
    expect(counted(again)).toBe(0);
  });

  test("a body that comes within reach while the sense lasts gets a card of its own, once, players theirs and the rest the GM's", async () => {
    registerSleightAttacks();
    game.users = Object.assign([{ id: "p1", isGM: false }], { activeGM: { isSelf: true }, get: () => null });
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const bo = body("Bo");
    const cy = body("Cy");
    const ana = body("Ana", { ownership: { default: 0, p1: 3 } });
    const synth = body("Synth", { morph: "synth" });
    lay(caster, [[bo, 5]]);
    const card = await cast(caster, "ego1", 50);
    await until(() => defenceCards().length === 1);
    const attackId = card.getFlag("eclipsephase", "roll").targetedAttack.id;
    const own = Array.from(caster.effects).find(effect => effect.getFlag("eclipsephase", "sleight")?.attackId === attackId);
    expect(own.getFlag("eclipsephase", SWEPT_FLAG)).toMatchObject({ attack: { effect: SWEEP_EFFECT, messageId: card.id, sweep: { sense: "egoSense", range: 10 } }, tested: [bo.uuid] });

    const placed = (actor, metres) => ({ actor, _source: { x: metres * 100, y: 0, width: 1, height: 1 } });
    const at = { Async: 0, Bo: 5, Cy: 30, Ana: 30, Synth: 2 };
    const scene = { grid: { size: 100, distance: 1 }, get tokens() { return [caster, bo, cy, ana, synth].map(actor => placed(actor, at[actor.name])); } };

    expect(await sweepNewcomers(scene)).toBe(0);
    at.Cy = 8;
    at.Ana = 9;
    expect(await sweepNewcomers(scene)).toBe(2);
    const [, mine, gm] = defenceCards();
    expect(mine.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).toEqual(["Ana"]);
    expect(gm.getFlag("eclipsephase", "attackDefence")).toMatchObject({ secret: true, attack: { messageId: card.id } });
    expect(gm.getFlag("eclipsephase", "attackDefence").entries.map(entry => [entry.name, entry.npc])).toEqual([["Cy", true]]);
    expect(own.getFlag("eclipsephase", SWEPT_FLAG).tested).toEqual([bo.uuid, cy.uuid, ana.uuid]);

    // Leaving and coming back brings no second test; a body the sense does not find gets none.
    at.Cy = 30;
    expect(await sweepNewcomers(scene)).toBe(0);
    at.Cy = 4;
    expect(await sweepNewcomers(scene)).toBe(0);
    expect(defenceCards()).toHaveLength(3);

    // The newcomer counts with the rest on the sense's card.
    await yieldDefence(defenceCards()[0], bo.uuid);
    expect(counted(card)).toBeNull();
    await yieldDefence(gm, cy.uuid);
    await until(() => Number.isFinite(counted(card)));
    expect(counted(card)).toBe(2);
    expect(sensedBodies(caster, attackId).map(entry => entry.uuid)).toEqual(expect.arrayContaining([bo.uuid, cy.uuid]));

    // Once the sense ends, nobody new is tested; neither is anyone on a client that is not the active GM.
    at.Synth = 50;
    const late = body("Late");
    at.Late = 3;
    const scene2 = { grid: scene.grid, get tokens() { return [...scene.tokens, placed(late, 3)]; } };
    game.users.activeGM = { isSelf: false };
    expect(await sweepNewcomers(scene2)).toBe(0);
    game.users.activeGM = { isSelf: true };
    await own.update({ disabled: true });
    expect(await sweepNewcomers(scene2)).toBe(0);
  });

  test("a critical success tells as much as two superior successes, whatever the die shows", async () => {
    registerSleightAttacks();
    game.users = Object.assign([{ id: "p1", isGM: false }], { activeGM: { isSelf: true }, get: () => null });
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const bo = body("Bo");
    lay(caster, [[bo, 5]]);

    const card = await cast(caster, "ego1", 11);
    await until(() => defenceCards().length === 1);
    await yieldDefence(defenceCards()[0], bo.uuid);
    await until(() => Number.isFinite(counted(card)));

    expect(sensedBodies(caster, card.getFlag("eclipsephase", "roll").targetedAttack.id)).toEqual([{ uuid: bo.uuid, superior: 2 }]);
  });

  test("a token the GM hides is not there for the sense: no test while hidden, one once it is shown", async () => {
    registerSleightAttacks();
    game.users = Object.assign([{ id: "p1", isGM: false }], { activeGM: { isSelf: true }, get: () => null });
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const bo = body("Bo");
    const hid = body("Hid");
    const tokens = lay(caster, [[bo, 5], [hid, 3]]);
    tokens[2].document = { hidden: true };

    expect(sweepTargets(caster, { sense: "egoSense", range: 10 }, tokens).map(actor => actor.name)).toEqual(["Bo"]);
    const card = await cast(caster, "ego1", 50);
    await until(() => defenceCards().length === 1);
    expect(defenceCards()[0].getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).toEqual(["Bo"]);
    const attackId = card.getFlag("eclipsephase", "roll").targetedAttack.id;
    const own = Array.from(caster.effects).find(effect => effect.getFlag("eclipsephase", "sleight")?.attackId === attackId);

    const state = { hidden: true };
    const placed = (actor, metres, more = {}) => ({ actor, _source: { x: metres * 100, y: 0, width: 1, height: 1 }, ...more });
    const scene = { grid: { size: 100, distance: 1 }, get tokens() { return [placed(caster, 0), placed(bo, 5), placed(hid, 3, { hidden: state.hidden })]; } };
    expect(await sweepNewcomers(scene)).toBe(0);
    Hooks.callAll("updateToken", { actor: hid, parent: scene }, { hidden: true });
    expect(await sweepNewcomers(scene)).toBe(0);
    expect(own.getFlag("eclipsephase", SWEPT_FLAG).tested).toEqual([bo.uuid]);

    state.hidden = false;
    Hooks.callAll("updateToken", { actor: hid, parent: scene }, { hidden: false });
    await until(() => defenceCards().length === 2);
    expect(defenceCards()[1].getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).toEqual(["Hid"]);
    expect(own.getFlag("eclipsephase", SWEPT_FLAG).tested).toEqual([bo.uuid, hid.uuid]);
    expect(await sweepNewcomers(scene)).toBe(0);
  });

  test("the GM's card rolls the rest privately", async () => {
    registerSleightAttacks();
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    const bo = body("Bo");
    const cy = body("Cy");
    lay(caster, [[bo, 4], [cy, 6]]);

    await cast(caster, "ego1", 50);
    await until(() => defenceCards().length);
    const gm = defenceCards()[0];
    seedRolls([60, 70]);
    await rollRemainingDefences(gm);
    await until(() => gm.getFlag("eclipsephase", "attackDefence").entries.every(entry => entry.outcome));
    const rolls = global.__ep.createdMessages.filter(message => message.getFlag("eclipsephase", "roll")?.attackDefence);

    expect(rolls).toHaveLength(2);
    expect(rolls.every(message => message.getFlag("eclipsephase", "roll").privateRoll === true)).toBe(true);
    expect(rolls.every(message => (message.whisper ?? []).length > 0)).toBe(true);
  });

  describe("while a pool point could still change the async's roll", () => {
    /**
     * A goon async with Threat to spend and one body 5 m away, the sense cast on the given die.
     * @param {Number} die - The Psi Test's d100 against 70
     * @param {Object} [system] - Fields merged into the async's system
     * @returns {Promise<Object>} card (the roll card) and bo (the body)
     */
    async function pooled(die, system = { threatLevel: { current: 2 } }) {
      registerSleightAttacks();
      const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } }, ...system }, items: [EGO()] });
      const bo = body("Bo");
      lay(caster, [[bo, 5]]);
      const card = await cast(caster, "ego1", die);
      await new Promise(resolve => setTimeout(resolve, 0));
      return { card, bo };
    }

    /**
     * Spends a pool point on a roll card, as its suggested option.
     * @param {Object} card - The roll card
     * @returns {Promise<void>} Resolves once spent
     */
    function spendPool(card) {
      const found = { "[data-message-id]": { dataset: { messageId: card.id } }, ".ep-modify-result": { dataset: { choice: "suggested" } } };
      return usePoolFromChat({ currentTarget: { dataset: { usepool: "pool" }, closest: selector => found[selector] ?? null } });
    }

    test("a success that could be upgraded waits with an accept button, and its cards come once it is accepted", async () => {
      const { card } = await pooled(41);
      expect(card.getFlag("eclipsephase", "taskCard").data.alternatives.options.available).toBe(true);
      expect(card.content).toContain("acceptResult");
      expect(senseCard(card)).toBeUndefined();
      expect(defenceCards()).toHaveLength(0);

      await acceptSweep(card);
      await until(() => senseCard(card) && defenceCards().length === 1);
      expect(card.getFlag("eclipsephase", "taskCard").accepted).toBe(true);
      expect(card.content).not.toContain("acceptResult");
      expect(await acceptSweep(card)).toBeNull();
      expect(defenceCards()).toHaveLength(1);
    });

    test("a failure a pool point turns into a success sends the cards once the point is spent", async () => {
      const { card } = await pooled(91);
      expect(senseCard(card)).toBeUndefined();

      await spendPool(card);
      await until(() => senseCard(card) && defenceCards().length === 1);
      expect(card.getFlag("eclipsephase", "taskCard").accepted).toBe(true);
    });

    test("a failure that is accepted sends nothing", async () => {
      const { card } = await pooled(91);
      await acceptSweep(card);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(senseCard(card)).toBeUndefined();
      expect(defenceCards()).toHaveLength(0);
    });

    test("a failure no pool point can turn sends nothing at once", async () => {
      const { card } = await pooled(91, {});
      expect(card.getFlag("eclipsephase", "taskCard").data.alternatives.options.available).not.toBe(true);

      expect(senseCard(card)).toBeUndefined();
      expect(defenceCards()).toHaveLength(0);
    });
  });

  test("the sense's card speaks for several targets", async () => {
    registerSleightAttacks();
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    lay(caster, [[body("Bo"), 5]]);

    const card = await cast(caster, "ego1", 50);
    await until(() => senseCard(card) && defenceCards().length === 1);

    expect(senseCard(card).speaker).toEqual({ alias: "ep2e.chat.defence.severalTargets" });
  });

  test("with nobody else around the sense's card says at once that it found none", async () => {
    registerSleightAttacks();
    const caster = makeActor({ type: "goon", name: "Async", system: { aptitudes: { wil: { value: 20 } } }, items: [EGO()] });
    lay(caster, []);

    const card = await cast(caster, "ego1", 50);
    await until(() => senseCard(card));

    expect(counted(card)).toBe(0);
    expect(senseCard(card).content).toContain('ep2e.chat.attack.sweepFound {&quot;name&quot;:&quot;Async&quot;,&quot;count&quot;:0}');
    expect(defenceCards()).toHaveLength(0);
  });
});

describe("Psi Defense and Psi Vulnerability on the defence against a sleight (Core p.75, p.80)", () => {
  const TRAITS = {
    "Psi Defense I": "traits/Psi_Defense_I_93UrIOevBE2s4mHV.json",
    "Psi Defense II": "traits/Psi_Defense_II_2oQFolB56QefOC0u.json",
    "Psi Vulnerability I": "traits/Psi_Vulnerability_I_VgtPal7EI3isy27B.json",
    "Psi Vulnerability II": "traits/Psi_Vulnerability_II_wP5pWuAiZWBEpiFX.json"
  };

  /**
   * A target of WIL 15 carrying the compendium's trait of that name.
   * @param {String} trait - The trait's name
   * @returns {Actor} The target
   */
  function minded(trait) {
    return makeActor({ type: "character", name: "Ana", system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, { ...loadPackItem(TRAITS[trait]), _id: "trait1" }] });
  }

  test.each([["Psi Defense I", 10], ["Psi Defense II", 20], ["Psi Vulnerability I", -10], ["Psi Vulnerability II", -20]])("the compendium's %s changes the defence by %i", (trait, value) => {
    expect(minded(trait).system.mods.psiDefenseMod).toBe(value);
  });

  test.each([
    [{ kind: "will" }, 20, [{ text: "ep2e.roll.announce.psi.psiDefense", value: 20 }]],
    [{ kind: "will" }, -10, [{ text: "ep2e.roll.announce.psi.psiVulnerability", value: -10 }]],
    [{ kind: "will" }, 0, []],
    [{ kind: "dodge" }, 20, []],
    [undefined, 20, []]
  ])("a defence %j with %i brings %j", (attackDefence, value, modifiers) => {
    const context = { flags: { attackDefence }, actor: { system: { mods: { psiDefenseMod: value } } } };
    expect(psiDefenseModifiers(context)).toEqual(modifiers);
  });

  test("the WIL Check against a sleight shows the trait as a modifier and counts it", async () => {
    registerSleightAttacks();
    const ana = minded("Psi Defense II");
    const card = await cast(async(), "stab1", 30);
    await applyTargetedAttack(card, { pick: async () => [{ actor: ana }], confirm: async () => true });
    seedRolls([50]);
    await rollDefence(defenceCards().at(-1), ana.uuid, "will", { skipDialog: true, presetOptions: PUBLIC });

    const will = createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1).getFlag("eclipsephase", "taskCard").data;
    expect(will.modifiers).toEqual(expect.arrayContaining([expect.objectContaining({ text: "ep2e.roll.announce.psi.psiDefense", value: "+20" })]));
    expect(will.targetNumber).toBe(ana.system.aptitudes.wil.roll + 20);
  });

  test("a trait placed before 3.0 gets its effect, one that has it and any other item do not", () => {
    const old = name => ({ type: "traits", name, effects: [] });
    const current = loadPackItem(TRAITS["Psi Vulnerability II"]);

    expect(_ep30_missingPsiDefense(old("Psi Defense II")).changes).toEqual([{ key: "system.mods.psiDefenseMod", value: 20, priority: null, type: "add" }]);
    expect(_ep30_missingPsiDefense(old("Psi Vulnerability I")).changes[0].value).toBe(-10);
    expect(_ep30_missingPsiDefense({ ...current, effects: current.effects.map(effect => ({ ...effect, changes: effect.system.changes })) })).toBeNull();
    expect(_ep30_missingPsiDefense(old("Psi I"))).toBeNull();
    expect(_ep30_missingPsiDefense({ type: "ware", name: "Psi Defense I", effects: [] })).toBeNull();
  });
});


describe("the traits that change what an async's psi does (Core p.75-76, Character Options p.134-141)", () => {
  const SWEEP = { sense: "egoSense", range: 10 };
  const CAMOUFLAGE = { "Psi Camouflage I": "traits/Psi_Camouflage_I_rBLVmhHdkPkCqskt.json", "Psi Camouflage II": "traits/Psi_Camouflage_II_yUuCoJkR9lpsxy1K.json" };

  /**
   * An animal as the GM's NPC.
   * @returns {Actor} The animal
   */
  function animal() {
    return makeActor({ type: "npc", name: "Dog", system: { activeMorph: "dog1" }, items: [{ _id: "dog1", name: "Dog", type: "vehicle", system: { chassisType: "animal" } }] });
  }

  /**
   * A body carrying the compendium's trait of that name.
   * @param {String} trait - The trait's name
   * @returns {Actor} The body
   */
  function camouflaged(trait) {
    return makeActor({ type: "character", name: "Ana", system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, { ...loadPackItem(CAMOUFLAGE[trait]), _id: "trait1" }] });
  }

  const PSI_KICK = "drugs-and-toxins/Psi_Kick_xTStgV9zQ6zW071Z.json";

  /**
   * Someone of WIL 15 with a dose of the compendium's Psi-Kick running, or none.
   * @param {Object} [options] - dose: whether the dose runs; halved: defensive ware weakened it; system: further actor data; items: further items
   * @returns {Actor} The actor
   */
  function dosed({ dose = true, halved = false, system = {}, items = [] } = {}) {
    const data = doseEffectData(makeItem(loadPackItem(PSI_KICK)));
    const running = halved ? defendedDoseData(data, { halve: true, by: [] }) : data;
    const effects = dose ? [{ ...running, _id: "dose1", changes: running.system?.changes ?? running.changes }] : [];
    return makeActor({ type: "character", name: "Taker", system: { activeMorph: "morph1", aptitudes: { wil: { value: 15 } }, ...system }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }, ...items], effects });
  }

  test("an animal costs the sleight's test -30, and nothing with Zoosemiotics", () => {
    const dog = animal();
    const against = actor => sleightModifiers({ rolledFrom: "psiSleight", actor, dataset: { itemid: "stab1" }, options: { psiTouch: true, preTargets: dog.uuid } }, targetKinds);

    expect(against(async())).toEqual([{ text: "ep2e.roll.announce.psi.touch", value: 20 }, { text: "ep2e.roll.announce.psi.animal", value: -30 }]);
    expect(against(async([PSI_TRAITS.zoosemiotics])).map(modifier => modifier.value)).toEqual([20]);
    expect(animalModifier(async(), ["biomorph"])).toBe(0);
  });

  test("an animal costs Ego Sense -30 against it, and nothing with Zoosemiotics", () => {
    expect(sweepModifier(SWEEP, animal())).toBe(-30);
    expect(sweepModifier(SWEEP, animal(), async())).toBe(-30);
    expect(sweepModifier(SWEEP, animal(), async([PSI_TRAITS.zoosemiotics]))).toBe(0);
  });

  test.each([["Psi Camouflage I", -10], ["Psi Camouflage II", -20]])("the compendium's %s costs Ego Sense %i against its bearer", (trait, value) => {
    const body = camouflaged(trait);

    expect(body.system.mods.psiCamouflageMod).toBe(value);
    expect(sweepModifier(SWEEP, body, async())).toBe(value);
  });

  test("a Psi Camouflage trait placed before 3.0 gets its effect, one that has it and any other item do not", () => {
    const old = name => ({ type: "traits", name, effects: [] });
    const current = loadPackItem(CAMOUFLAGE["Psi Camouflage II"]);

    expect(_ep30_missingPsiCamouflage(old("Psi Camouflage II")).changes).toEqual([{ key: "system.mods.psiCamouflageMod", value: -20, priority: null, type: "add" }]);
    expect(_ep30_missingPsiCamouflage(old("Psi Camouflage I")).changes[0].value).toBe(-10);
    expect(_ep30_missingPsiCamouflage({ ...current, effects: current.effects.map(effect => ({ ...effect, changes: effect.system.changes })) })).toBeNull();
    expect(_ep30_missingPsiCamouflage(old("Psi Defense I"))).toBeNull();
    expect(_ep30_missingPsiCamouflage({ type: "ware", name: "Psi Camouflage I", effects: [] })).toBeNull();
  });

  test("Vicious Mind adds 1d6 to a sleight's damage, before a critical doubles it", async () => {
    const formula = async (actor, result) => (await sleightDamage(actor, actor.items.get("stab1"), result)).roll.formula;
    const plain = await formula(async(), 3);
    const vicious = await formula(async([PSI_TRAITS.viciousMind]), 3);

    expect(plain).not.toContain("+1d6");
    expect(vicious).toBe(plain.replace("2d10", "2d10+1d6"));
    expect(await formula(async([PSI_TRAITS.viciousMind]), 7)).toContain("2*(2d10+1d6)");
  });

  test("Brittle Psyche turns Psi's feedback into stress, and leaves a family alone whose feedback is not physical", () => {
    const brittle = async([PSI_TRAITS.brittlePsyche]);

    expect([feedsOnStress(async()), feedsOnStress(brittle)]).toEqual([false, true]);
    expect(feedbackOf(async())).toEqual({ target: "physical", copyKey: "ep2e.psi.effect.takeDamage" });
    expect(feedbackOf(brittle)).toEqual({ target: "mental", copyKey: "ep2e.psi.effect.takeStress" });
  });

  test.each([
    ["short", [], 40, 20, 30], ["long", [], 40, 20, 20], ["short", [], 25, 20, 20],
    ["short", ["Thorough Infection"], 40, 20, 35], ["long", ["Thorough Infection"], 60, 20, 40], ["long", ["Thorough Infection"], 30, 20, 20], ["short", ["Thorough Infection"], 22, 20, 20]
  ])("a %s recharge with %j eases an Infection Rating of %i (minimum %i) to %i", (restType, traits, infection, minimumInfection, eased) => {
    const actor = { system: { psiStrain: { infection, minimumInfection } }, items: traits.map(name => ({ type: "traits", name })) };
    expect(easedInfection(actor, restType)).toBe(eased);
  });

  test("Controlled Infection offers the choice only while a point of Moxie is left", () => {
    const actor = moxie => ({ system: { pools: { moxie: { value: moxie } } }, items: [{ type: "traits", name: PSI_TRAITS.controlledInfection }] });

    expect([controlsInfection(actor(1)), controlsInfection(actor(0)), controlsInfection(actor(null))]).toEqual([true, false, false]);
    expect(controlsInfection({ system: { pools: { moxie: { value: 3 } } }, items: [] })).toBe(false);
  });

  test("the compendium's Psi-Kick lets someone without Psi default the Psi skill to WIL x 2 while its dose runs", () => {
    expect(dosed().system.mods.psiDefaultMod).toBe(2);
    expect(dosed().system.skillsMox.psi.roll).toBe(30);
    expect(dosed({ dose: false }).system.skillsMox.psi.roll).toBe(15);
    expect(dosed({ halved: true }).system.skillsMox.psi.roll).toBe(15);
  });

  test("Psi-Kick does nothing while it is only carried", () => {
    const carried = dosed({ dose: false, items: [loadPackItem(PSI_KICK)] });

    expect(Array.from(carried.items.find(item => item.type === "drug").effects)).toHaveLength(1);
    expect(carried.system.skillsMox.psi.roll).toBe(15);
  });

  test("Psi-Kick changes nothing for an async or for someone with points in the Psi skill", () => {
    expect(dosed({ system: { additionalSystems: { hasPsi: 1 } } }).system.skillsMox.psi.roll).toBe(15);
    expect(dosed({ system: { skillsMox: { psi: { value: 20 } } } }).system.skillsMox.psi.roll).toBe(35);
    expect(psiDefaultMultiplier(dosed())).toBe(2);
    expect(psiDefaultMultiplier(dosed({ dose: false }))).toBeNull();
  });

  test("Psi-Kick still works when its dose lends the Psi trait a granted sleight needs", () => {
    const trait = loadPackItem("traits/Psi_II_TY0Nu1Aat61Vz1qK.json");
    const lent = dosed({ items: [{ ...trait, flags: { eclipsephase: { grantedBy: "dose1" } } }] });
    const own = dosed({ items: [trait] });

    expect([lent.system.additionalSystems.hasPsi, ownPsiTier(lent), lent.system.skillsMox.psi.roll]).toEqual([2, 0, 30]);
    expect([own.system.additionalSystems.hasPsi, ownPsiTier(own), own.system.skillsMox.psi.roll]).toEqual([2, 2, 15]);
  });

  test("a Psi-Kick placed before 3.0 gets its effect, one that has it and any other item do not", () => {
    const current = loadPackItem(PSI_KICK);

    expect(_ep30_missingPsiKick({ type: "drug", name: "Psi-Kick", effects: [] }).changes).toEqual([{ key: "system.mods.psiDefaultMod", value: 2, priority: null, type: "override" }]);
    expect(_ep30_missingPsiKick({ ...current, effects: current.effects.map(effect => ({ ...effect, changes: effect.system.changes })) })).toBeNull();
    expect(_ep30_missingPsiKick({ type: "drug", name: "Psike-Out", effects: [] })).toBeNull();
    expect(_ep30_missingPsiKick({ type: "traits", name: "Psi-Kick", effects: [] })).toBeNull();
  });
});

describe("a sleight used by touch on someone unwilling (Core p.276)", () => {
  beforeEach(() => registerPsiTouch());

  /**
   * The card that follows the touch attack.
   * @returns {Object|undefined} The card
   */
  function touchCard() {
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "psiTouch")).at(-1);
  }

  /**
   * The psi tests rolled so far, without the touch attacks.
   * @returns {Object[]} The cards
   */
  function psiTests() {
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.rolledFrom === "psiSleight");
  }

  test("the touch comes first only for a ticked touch at a picked target who is not willing, and only once", () => {
    const context = { rolledFrom: "psiSleight", actor: async(), dataset: { itemid: "sense1" } };

    expect(touchComesFirst(context, { psiTouch: true, preTargets: "Actor.ana" })).toBe(true);
    expect(touchComesFirst(context, { psiTouch: true, preTargets: "Actor.ana", willing: true })).toBe(false);
    expect(touchComesFirst(context, { psiTouch: true, preTargets: false })).toBe(false);
    expect(touchComesFirst(context, { psiTouch: false, preTargets: "Actor.ana" })).toBe(false);
    expect(touchComesFirst(context, { psiTouch: true, preTargets: "Actor.ana", touchSettled: true })).toBe(false);
  });

  test("a touched target lets the sleight be used once at +20, with the choices made before the touch; the card comes after the defence, seen as the sleight would be", async () => {
    const actor = async();
    const target = mind("Ana");

    seedDialogs({ ...PUBLIC, touchOnly: true });
    const attack = await cast(actor, "sense1", 5, { psiTouch: true, preTargets: target.uuid, push: "duration", rollMode: "private" });
    await until(() => defenceCards().length);

    expect(attack.getFlag("eclipsephase", "roll")).toMatchObject({ rolledFrom: "skill", targetedAttack: { effect: "touch", preTargets: [target.uuid] } });
    expect(attack.getFlag("eclipsephase", "taskCard").data.modifiers).toContainEqual(expect.objectContaining({ text: "ep2e.roll.announce.combat.melee.touchOnly" }));
    expect(psiTests()).toHaveLength(0);
    expect(touchCard()).toBeUndefined();

    seedRolls([99]);
    await rollDefence(defenceCards().at(-1), target.uuid, "dodge", { skipDialog: true, presetOptions: { ...PUBLIC } });
    await until(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "touched");
    expect(attack.whisper ?? []).toEqual([]);
    expect(touchCard().whisper.length).toBeGreaterThan(0);

    seedRolls([20]);
    expect(await useSleightAfterTouch(touchCard())).toBe(true);
    expect(await useSleightAfterTouch(touchCard())).toBe(false);
    const sleight = psiTests().at(-1);
    expect(psiTests()).toHaveLength(1);
    expect(sleight.getFlag("eclipsephase", "roll").options.push).toBe("duration");
    expect(sleight.getFlag("eclipsephase", "taskCard").data.modifiers.map(modifier => [modifier.text, Number(modifier.value)])).toContainEqual(["ep2e.roll.announce.psi.touch", 20]);
  });

  test("a touch that misses offers the sleight at point-blank straight away", async () => {
    const actor = async();
    const target = mind("Ana");

    seedDialogs({ ...PUBLIC, touchOnly: true });
    await cast(actor, "sense1", 95, { psiTouch: true, preTargets: target.uuid });
    await until(() => touchCard());

    expect(touchCard().getFlag("eclipsephase", "psiTouch").outcome).toBe("missed");
    expect(defenceCards()).toHaveLength(0);
    seedRolls([20]);
    await useSleightAfterTouch(touchCard());
    const modifiers = psiTests().at(-1).getFlag("eclipsephase", "taskCard").data.modifiers;
    expect(modifiers.map(modifier => [String(modifier.text).split(" ")[0], Number(modifier.value)])).toContainEqual(["ep2e.roll.announce.psi.range", 10]);
    expect(modifiers).not.toContainEqual(expect.objectContaining({ text: "ep2e.roll.announce.psi.touch" }));
  });

  test("a pool point on a touch the defence settled leaves its card, even one this client may not change", async () => {
    const actor = async();
    const target = mind("Ana");
    seedDialogs({ ...PUBLIC, touchOnly: true });
    const attack = await cast(actor, "sense1", 5, { psiTouch: true, preTargets: target.uuid });
    await until(() => defenceCards().length);
    seedRolls([99]);
    await rollDefence(defenceCards().at(-1), target.uuid, "dodge", { skipDialog: true, presetOptions: { ...PUBLIC } });
    await until(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "touched");
    const card = touchCard();
    card.author = "gm-user";
    game.user.isGM = false;

    Hooks.callAll("eclipsephase.poolResult", { context: attack.getFlag("eclipsephase", "roll"), newResult: 3 });
    await new Promise(resolve => setTimeout(resolve, 20));
    game.user.isGM = true;

    expect(game.messages.get(card.id)).toBe(card);
  });

  test("a pool point that turns a missed touch into a hit takes back the card of the miss", async () => {
    const actor = async();
    const target = mind("Ana");
    seedDialogs({ ...PUBLIC, touchOnly: true });
    const attack = await cast(actor, "sense1", 95, { psiTouch: true, preTargets: target.uuid });
    await until(() => touchCard());
    const card = touchCard();

    Hooks.callAll("eclipsephase.poolResult", { context: attack.getFlag("eclipsephase", "roll"), newResult: 3 });
    await until(() => !game.messages.get(card.id));

    expect(game.messages.get(card.id)).toBeUndefined();
  });

  test("a target who avoids the touch leaves the sleight at point-blank", async () => {
    const actor = async();
    const target = makeActor({ type: "character", name: "Ana", system: { activeMorph: "morph1", aptitudes: { ref: { value: 25 }, wil: { value: 15 } } }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio", dur: 30 } }] });
    seedDialogs({ ...PUBLIC, touchOnly: true });
    await cast(actor, "sense1", 5, { psiTouch: true, preTargets: target.uuid });
    await until(() => defenceCards().length);

    seedRolls([10]);
    await rollDefence(defenceCards().at(-1), target.uuid, "dodge", { skipDialog: true, presetOptions: { ...PUBLIC } });
    await until(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "avoided");

    expect(touchCard().content).toContain("ep2e.chat.psiTouch.usePointBlank");
    seedRolls([20]);
    expect(await useSleightAfterTouch(touchCard())).toBe(true);
    expect(psiTests().at(-1).getFlag("eclipsephase", "taskCard").data.modifiers.map(modifier => String(modifier.text).split(" ")[0])).toContain("ep2e.roll.announce.psi.range");
  });

  test("without Touch there is never a touch attack, however near the target stands", async () => {
    const target = mind("Ana");

    await cast(async(), "sense1", 30, { preTargets: target.uuid, measuredRanges: "0" });
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(touchCard()).toBeUndefined();
    expect(createdMessages.some(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack?.effect === "touch")).toBe(false);
    expect(psiTests()).toHaveLength(1);
  });

  test("a melee test with Touch Attack unticked is no touch: no defence, no card, nothing that names the sleight", async () => {
    const target = mind("Ana");
    seedDialogs({ ...PUBLIC, touchOnly: false });

    const before = createdMessages.length;
    await cast(async(), "sense1", 5, { psiTouch: true, preTargets: target.uuid });
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(defenceCards()).toHaveLength(0);
    expect(touchCard()).toBeUndefined();
    expect(createdMessages.slice(before).some(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack)).toBe(false);
    expect(psiTests()).toHaveLength(0);
  });

  test("a willing target is touched without an attack", async () => {
    const target = mind("Ana");

    await cast(async(), "sense1", 30, { psiTouch: true, willing: true, preTargets: target.uuid });

    expect(touchCard()).toBeUndefined();
    expect(psiTests()).toHaveLength(1);
  });
});

describe("exsurgents and their epsilon sleights (Core p.386-387)", () => {
  const PSI_II = "traits/Psi_II_TY0Nu1Aat61Vz1qK.json";
  const PSI_III = "traits/Psi_III_76L2ilXZtABhZ6yD.json";
  const EXSURGENT = "traits/Exsurgent_HY8psWOkZhTUwhLW.json";
  const DECEREBRATION = "psi-sleights/Decerebration_J54gxC4vx7lZDF0G.json";
  const STRIP_MEMORY = "psi-sleights/Strip_Memory_9l1keE60R75uLBwb.json";

  /**
   * Every compendium source of a pack folder.
   * @param {String} pack - The pack's folder under src/packs
   * @returns {Object[]} The sources, without folders
   */
  function packSources(pack) {
    const dir = path.resolve(__dirname, "..", "..", "src", "packs", pack);
    return fs.readdirSync(dir).filter(file => file.endsWith(".json")).map(file => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"))).filter(data => data._key.startsWith("!items!"));
  }

  /**
   * An actor of a type carrying compendium items.
   * @param {String} type - "character", "npc" or "goon"
   * @param {String[]} packItems - Compendium sources
   * @param {Object} [system] - System data to merge
   * @returns {Actor} The actor
   */
  function bearer(type, packItems, system = {}) {
    return makeActor({ type, name: "Bearer", system, packItems });
  }

  test("an exsurgent carries Psi III or the Exsurgent trait; Psi II alone makes none", () => {
    expect([bearer("npc", [PSI_III]), bearer("goon", [EXSURGENT]), bearer("npc", [PSI_II, EXSURGENT]), bearer("npc", [PSI_II])].map(isExsurgent)).toEqual([true, true, true, false]);
  });

  test("no exsurgent and no Threat deals with Infection; an NPC that is a plain async does", () => {
    expect([bearer("npc", [PSI_III]), bearer("goon", [PSI_II]), bearer("npc", [PSI_II]), bearer("character", [PSI_II])].map(catchesInfection)).toEqual([false, false, true, true]);
  });

  test("an NPC pushes with Moxie, a Threat with Threat Pool, and neither while its pool is empty", () => {
    expect(exsurgentPush(bearer("npc", [EXSURGENT], { pools: { moxie: { value: 1 } } }))).toEqual({ path: "system.pools.moxie.value", note: "ep2e.roll.dialog.push.costMoxie", available: true });
    expect(exsurgentPush(bearer("goon", [PSI_III], { threatLevel: { current: 2 } }))).toMatchObject({ path: "system.threatLevel.current", note: "ep2e.roll.dialog.push.costThreat", available: true });
    expect(exsurgentPush(bearer("npc", [EXSURGENT], { pools: { moxie: { value: 0 } } })).available).toBe(false);
    expect(exsurgentPush(bearer("goon", [PSI_III], { threatLevel: { current: 0 } })).available).toBe(false);
    expect(exsurgentPush(bearer("npc", [PSI_II]))).toBeNull();
  });

  test("psi reaches twice as far against an exsurgent, even one without psi of its own", () => {
    expect([bearer("npc", [EXSURGENT]), bearer("npc", []), bearer("npc", [PSI_II])].map(PSI_TARGETING.doublesRange)).toEqual([true, false, true]);
  });

  test("every compendium epsilon sleight, Psi III and Exsurgent are for NPCs only; no other sleight or trait is", () => {
    const sleights = packSources("psi-sleights");
    const traits = packSources("traits");
    const marked = [...sleights, ...traits].filter(npcOnly).map(data => data.name).sort();
    const epsilon = sleights.filter(data => data.system.psiType === "epsilon").map(data => data.name);

    expect(epsilon.length).toBeGreaterThan(0);
    expect(marked).toEqual([...epsilon, "Exsurgent", "Psi III"].sort());
    expect([...sleights, ...traits].filter(npcOnly).flatMap(data => data.effects).filter(effect => effect.system.changes.some(change => change.key === NPC_ONLY_MARKER)).every(effect => effect.disabled === true)).toBe(true);
  });

  test("an epsilon sleight is aimed as a gamma one: its targets resist with WIL", async () => {
    const actor = makeActor({ type: "goon", name: "Exsurgent", system: { aptitudes: { wil: { value: 20 } } }, items: [{ ...loadPackItem(DECEREBRATION), _id: "decer1" }], packItems: [PSI_III] });
    const card = await cast(actor, "decer1", 30);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack).toMatchObject({ effect: "sleight", defence: "will" });
  });

  test("what an epsilon sleight leaves on its target never carries the marker; Strip Memory lasts WIL / 5 days", () => {
    const actor = bearer("npc", [PSI_III], { aptitudes: { wil: { value: 20 } } });
    const decerebration = makeItem(loadPackItem(DECEREBRATION));
    const strip = makeItem(loadPackItem(STRIP_MEMORY));

    expect(sleightLanding(decerebration, actor).changes.some(change => change.key === NPC_ONLY_MARKER)).toBe(false);
    expect(sleightLanding(strip, actor)).toMatchObject({ duration: "days", span: { value: 4, units: "days" } });
  });

  test("an epsilon sleight placed before 3.0 gets the marker and Strip Memory its days; one that has them and a gamma sleight do not", () => {
    const old = (name, psiType, duration, effects = []) => ({ name, type: "aspect", system: { psiType, duration }, effects });

    expect(_ep30_missingNpcOnlyMarker(old("Puppeteer", "epsilon", "sustained"))).toMatchObject({ disabled: true, changes: [{ key: NPC_ONLY_MARKER, value: "true", type: "override" }] });
    expect(_ep30_missingNpcOnlyMarker(makeItem(loadPackItem(DECEREBRATION)))).toBeNull();
    expect(_ep30_missingNpcOnlyMarker(old("Psychic Stab", "gamma", "instant"))).toBeNull();
    expect(_ep30_stripMemoryDuration(old("Strip Memory", "epsilon", "sustained"))).toEqual({ "system.duration": "days" });
    expect(_ep30_stripMemoryDuration(old("Strip Memory", "epsilon", "days"))).toBeNull();
    expect(_ep30_stripMemoryDuration(old("Puppeteer", "epsilon", "sustained"))).toBeNull();
  });
});
