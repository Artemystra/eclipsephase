import { clearBlast, registerTargetedAttackHooks, applyTargetedAttack, rollDefence, attackFor, exposureModifiers, strikeUnderSuppression, layDownSuppression, takeCover, suppressOnTurn, inOpenPart, reviveSuppression, endSuppression, blastNote, blastPosition, spareRemaining, soakRemaining, renderDefenceCard, scatterBlast, scatterOffset, detonateArmed, defuseArmed, tickArmed, armedExplosives, armedAfterCombat, trapOwnership, armedIcon, armedCountdown, gasReaches, unsealedInClouds, smokeBetween, cloudsOnScene, endCloud, attackPicking as pickingFor, PROXIMITY_BEHAVIOR, CLOUD_BEHAVIOR, SUPPRESSIVE_BEHAVIOR, attackEffect } from "../../module/rolls/attacks.js";
import { registerChemicalAttacks, registerDoseHooks, registerDoseSocket } from "../../module/common/doses.js";
import { JSDOM } from "jsdom";
import { registerWeaponAttacks, registerWeaponAttackSocket, detectWeaponAttack, detectThrow, settleAttackDefence, damageAgainst, armorAgainst, rollAttackDamage, attackDamageLine, applyAttackDamage } from "../../module/rolls/damage.js";
import { scatterSide } from "../../module/rolls/cards.js";
import { cellCentre, spotShapes, spotTop, wholeShapes, createShadowedArea, outlineEdges, cellOutlines, cloudOutline, OUTER_ZONE_COLOR } from "../../module/common/targeting.js";
import { MELEE_CURSOR, wirePreRollTargets, areaSquares, squareShapes, shapeContains } from "../../module/common/targeting.js";
import { weaponPreparation, grenadePreparation, blastReach, weaponRange, formulaMax, munitionArea, timerSpan, munitionDose, loadedPayloadName, payloadInfo, cloudColor, payloadCloudKind, CLOUD_COLORS, attackTargetCount, coneDamage, ANY_TARGETS, firingAttackModes } from "../../module/common/weapon-functions.js";
import { weaponDamage } from "../../module/rolls/damage.js";
import { attackPicking } from "../../module/rolls/attacks.js";
import { RollCheck, wireSuppressiveFields, rollCalc, superiorResults } from "../../module/rolls/dice.js";
import { makeActor, makeItem, resetWorld, seedRolls, seedDialogs, loadPackItem, setSetting } from "../setup/factories.js";
import { activeDoseFor } from "../../module/common/doses.js";
import { sealedAgainst } from "../../module/common/morp-functions.js";
import { registerConditions } from "../../module/common/conditions.js";
import { yieldHelpless, helplessReason, blindAttacker, acceptBlindPerceive, rollBlindPerceive } from "../../module/rolls/attacks.js";
import { resetRegistry } from "../../module/api/registry.js";

const { createdMessages } = global.__ep;
const SINGLE_SHOT = { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, attackMode: "single" } };
const DODGE = { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, rangedFray: true, behindCover: false } };

/**
 * Waits until a condition holds, for work a hook starts without awaiting. Gives up after a second.
 * @param {Function} predicate - Checked after every tick
 * @returns {Promise<void>} Resolves once the predicate holds
 */
async function until(predicate) {
  for (let tick = 0; tick < 200 && !predicate(); tick++) await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * A character holding a compendium weapon, ready to fire.
 * @param {String} file - The weapon's source file in the weapons compendium
 * @returns {Actor} The attacker
 */
function armed(file) {
  const weapon = { ...loadPackItem(`weapons/${file}`), _id: "gun1" };
  weapon.system = { ...weapon.system, active: true, ammoMin: 10 };
  return makeActor({ type: "character", name: "Shooter", system: { aptitudes: { ref: { value: 15 } } }, items: [weapon] });
}

/**
 * An NPC in armour, whose armour always counts.
 * @param {String} name - Its name
 * @param {Object} [armor] - energy and kinetic values
 * @returns {Actor} The target
 */
function armoured(name, armor = { energy: 2, kinetic: 6 }) {
  return makeActor({
    type: "npc",
    name,
    system: { aptitudes: { ref: { value: 10 }, som: { value: 15 } }, skillsVig: { fray: { value: 10 } } },
    items: [{ _id: "vest1", name: "Vest", type: "armor", system: armor }]
  });
}

/**
 * Attacks with the weapon, the d100 showing the given value.
 * @param {Actor} actor - The attacker
 * @param {String} rolledFrom - "rangedWeapon" or "ccWeapon"
 * @param {Number} die - The d100 result
 * @returns {Promise<Object>} The attack card
 */
async function attack(actor, rolledFrom, die) {
  const skill = rolledFrom === "ccWeapon" ? "melee" : "guns";
  const weapon = await weaponPreparation(actor, skill, rolledFrom, "gun1");
  seedRolls([die]);
  await RollCheck({ type: "skill", key: skill, name: skill, rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, SINGLE_SHOT, weapon, rolledFrom);
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
}

/**
 * The damage cards posted so far.
 * @returns {Object[]} The cards
 */
function damageCards() {
  return createdMessages.filter(message => message.getFlag?.("eclipsephase", "damageCard"));
}

/**
 * The attack's target defends with the d100 showing the given value.
 * @param {Actor} target - The defender
 * @param {Number} die - The d100 result
 * @returns {Promise<void>} Resolves once the defence is settled on the attack card
 */
async function defend(target, die) {
  const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
  seedRolls([die]);
  await rollDefence(card, target.uuid, "dodge", DODGE);
}

beforeAll(() => {
  registerChemicalAttacks();
  registerWeaponAttacks();
});

beforeEach(() => {
  resetWorld();
  registerDoseHooks();
  registerTargetedAttackHooks();
  jest.spyOn(ui.notifications, "warn").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("what one target takes of an attack's damage", () => {
  test.each([
    ["a hit takes it all, less the armour", 14, "hit", 6, false, { share: 14, armor: 6, dealt: 8 }],
    ["a partial dodge halves it, rounding up", 13, "half", 2, false, { share: 7, armor: 2, dealt: 5 }],
    ["armour piercing halves the armour, rounding up", 14, "hit", 7, true, { share: 14, armor: 4, dealt: 10 }],
    ["armour above the damage leaves none", 5, "hit", 9, false, { share: 5, armor: 9, dealt: 0 }]
  ])("%s", (_, total, outcome, armor, piercing, expected) => {
    expect(damageAgainst(total, outcome, armor, piercing)).toEqual(expected);
  });

  test("the armour counted is the kind the damage meets, and none for damage no armour stops", () => {
    const target = armoured("Vest NPC");

    expect(armorAgainst(target, "kinetic")).toBe(6);
    expect(armorAgainst(target, "energy")).toBe(2);
    expect(armorAgainst(target, "none")).toBe(0);
  });
});

describe("what the damage card says about each target", () => {
  const RESULT = { share: 14, armor: 6, armorUsed: "kinetic", wounds: 1 };

  test("for a struck target, its owners and the GMs get the reckoning, everyone else only that damage got through", () => {
    const line = attackDamageLine({ uuid: "Actor.bo", name: "Bo", outcome: "hit" }, { ...RESULT, taken: 8 });

    expect(line).toEqual({ uuid: "Actor.bo", detail: expect.stringContaining("ep2e.chat.damage.attackHit"), summary: expect.stringContaining("ep2e.chat.damage.attackTookDamage") });
  });

  test("when the armour soaks it all, everyone else hears exactly that", () => {
    const line = attackDamageLine({ uuid: "Actor.bo", name: "Bo", outcome: "half" }, { ...RESULT, taken: 0 });

    expect(line.detail).toContain("ep2e.chat.damage.attackHalf");
    expect(line.summary).toContain("ep2e.chat.damage.attackSoaked");
  });

  test("a target that got away is named for everyone, as dodged or parried", () => {
    expect(attackDamageLine({ uuid: "Actor.bo", name: "Bo", outcome: "none", kind: "dodge" })).toContain("ep2e.chat.damage.attackMissed");
    expect(attackDamageLine({ uuid: "Actor.bo", name: "Bo", outcome: "none", kind: "parry" })).toContain("ep2e.chat.damage.attackParried");
  });
});

describe("which weapon rolls are attacks on targets", () => {
  test("a ranged weapon's hit is an attack on one target and meets the armour its mode names", async () => {
    const actor = armed("Battle_Laser_cyFRVwMRy0cC2OeW.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");

    const found = detectWeaponAttack({ rolledFrom: "rangedWeapon", weapon, options: {} });

    expect(found).toMatchObject({ targets: 1, area: false, payload: { armorUsed: "energy", armorPiercing: false } });
  });

  test("an attack whose dialog picked no targets has none picked before the roll, one that did has them", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    const context = options => ({ rolledFrom: "rangedWeapon", weapon, actor, dataset: {}, flags: {}, options });

    expect(attackFor(context({ attackMode: "single", preTargets: false })).preTargets).toBeUndefined();
    expect(attackFor(context({ attackMode: "single", preTargets: "Actor.ana" })).preTargets).toEqual(["Actor.ana"]);
  });

  test("a touch that deals no damage, or a roll without a weapon, is no attack on a target", async () => {
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");

    expect(detectWeaponAttack({ rolledFrom: "ccWeapon", weapon, options: { touchOnly: true } })).toBeNull();
    expect(detectWeaponAttack({ rolledFrom: "ccWeapon", weapon: null, options: {} })).toBeNull();
    expect(detectWeaponAttack({ rolledFrom: "skill", weapon, options: {} })).toBeNull();
  });
});

describe("a weapon attack on a target", () => {
  test("a hit rolled without targets offers only the damage, as a narrative roll does", async () => {
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack.effect).toBe("damage");
    expect(card.content).not.toContain("data-action=\"targetedAttack\"");
    expect(card.content).toContain("data-action=\"weaponDamage\"");
  });

  test("no damage card follows while a target has still to defend, nor when they got away", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 5);
    await applyTargetedAttack(card, [target]);

    expect(damageCards()).toHaveLength(0);

    await defend(target, 8);
    await until(() => card.getFlag("eclipsephase", "taskCard").targets?.[0]?.outcome);

    expect(card.getFlag("eclipsephase", "taskCard").targets[0].outcome).toBe("none");
    expect(damageCards()).toHaveLength(0);
  });

  test("once the target is struck, a damage card follows the defence, seen as the attack was, with the button to roll", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    await defend(target, 95);
    await until(() => damageCards().length);

    const damageCard = damageCards()[0];
    expect(createdMessages.indexOf(damageCard)).toBe(createdMessages.length - 1);
    expect(damageCard.content).toContain("data-action=\"attackDamage\"");
    expect(damageCard.getFlag("eclipsephase", "damageCard").targets).toEqual([expect.objectContaining({ uuid: target.uuid, outcome: "hit" })]);
    expect(card.content).not.toContain("data-action=\"attackDamage\"");
  });

  test("a struck target takes the one damage roll less its armour, and the damage card turns into the roll and says so", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    await defend(target, 95);
    await until(() => damageCards().length);
    const damageCard = damageCards()[0];
    const posted = createdMessages.length;

    seedRolls([9, 5]);
    const total = await rollAttackDamage(damageCard);

    expect(createdMessages).toHaveLength(posted);
    expect(damageCard.getFlag("eclipsephase", "damageCard").data.total).toBe(total);
    expect(target.system.health.physical.value).toBe(Math.max(0, total - 6));
    expect(damageCard.getFlag("eclipsephase", "damageCard").lines).toHaveLength(1);
    expect(damageCard.content).toContain("ep2e.chat.damage.attackHit");
    expect(damageCard.content).toContain(`notForOwnerControl" data-actor-uuid="${target.uuid}"`);
    expect(damageCard.content).not.toContain("data-action=\"attackDamage\"");
  });

  test("a melee defence remembers that the target parried, for the damage card to name", async () => {
    const ana = armoured("Ana");
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "melee", name: "melee", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, SINGLE_SHOT, weapon, "ccWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
    await applyTargetedAttack(card, [ana]);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    seedRolls([95]);
    await rollDefence(defence, ana.uuid, "parry", DODGE);
    await until(() => card.getFlag("eclipsephase", "taskCard").targets?.[0]?.outcome);

    expect(card.getFlag("eclipsephase", "taskCard").targets[0]).toMatchObject({ outcome: "hit", kind: "parry" });
  });

  test("a pool point that turns the defence after the damage card is out takes the button off it, and the target is spared", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    await defend(target, 95);
    await until(() => damageCards().length);

    await settleAttackDefence(card, target.uuid, "none", "dodge");

    expect(damageCards()).toHaveLength(1);
    expect(damageCards()[0].getFlag("eclipsephase", "damageCard").targets).toEqual([expect.objectContaining({ uuid: target.uuid, outcome: "none" })]);
    expect(damageCards()[0].content).not.toContain("data-action=\"attackDamage\"");
    expect(damageCards()[0].content).toContain("Bo");
  });

  test("with several targets the one who turned the defence is spared, and the others still take the damage", async () => {
    const [ana, bo] = [armoured("Ana"), armoured("Bo")];
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [ana, bo]);
    await settleAttackDefence(card, ana.uuid, "hit", "dodge");
    await settleAttackDefence(card, bo.uuid, "hit", "dodge");
    const before = ana.system.health.physical.value;

    await settleAttackDefence(card, ana.uuid, "none", "dodge");
    expect(damageCards()).toHaveLength(1);
    expect(damageCards()[0].content).toContain("data-action=\"attackDamage\"");
    seedRolls([9, 5]);
    const total = await rollAttackDamage(damageCards()[0]);

    expect(ana.system.health.physical.value).toBe(before);
    expect(bo.system.health.physical.value).toBe(total - 6);
  });

  test("a defence that changes after the damage is rolled leaves the damage card as it is", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    await defend(target, 95);
    await until(() => damageCards().length);
    seedRolls([9, 5]);
    await rollAttackDamage(damageCards()[0]);
    const content = damageCards()[0].content;

    await settleAttackDefence(card, target.uuid, "none", "dodge");

    expect(damageCards()).toHaveLength(1);
    expect(damageCards()[0].content).toBe(content);
  });

  test("the damage is rolled once only", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    await defend(target, 95);
    await until(() => damageCards().length);
    seedRolls([9, 5]);
    await rollAttackDamage(damageCards()[0]);

    expect(await rollAttackDamage(damageCards()[0])).toBeNull();
  });

  test("a defence follows the attack's visibility: a private attack's defence is whispered, not public", async () => {
    const target = armoured("Bo");
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, rollMode: "private" } }, weapon, "rangedWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
    await applyTargetedAttack(card, [target]);

    await defend(target, 95);

    const defenceRoll = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.attackDefence).at(-1);
    expect(card.whisper.length).toBeGreaterThan(0);
    expect(defenceRoll.whisper).toEqual(expect.arrayContaining(card.whisper));
  });

  test("suppressive fire has no limit of targets, in a form that survives being stored", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    await actor.items.get("gun1").update({ "system.ammoMin": 20, "system.ammoMax": 20 });
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "suppressive" } }, weapon, "rangedWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);

    const stored = card.getFlag("eclipsephase", "roll").targetedAttack;
    expect(stored.targets).toBe(ANY_TARGETS);
    expect(JSON.parse(JSON.stringify(stored)).targets).toBe(stored.targets);
  });

  test("a defence is measured against the attack as its card shows it now, a die swapped after the targets were chosen included", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 50);
    await applyTargetedAttack(card, [target]);
    await card.update({ "flags.eclipsephase.taskCard.data.rollResult": 5 });

    await defend(target, 8);
    await until(() => card.getFlag("eclipsephase", "taskCard").targets?.[0]?.outcome);

    expect(card.getFlag("eclipsephase", "taskCard").targets[0].outcome).toBe("none");
  });

  test("the pool controls stay on the attack card until a target has defended", async () => {
    const target = armoured("Bo");
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    await actor.update({ "system.pools.vigor.value": 2 });
    const card = await attack(actor, "rangedWeapon", 50);
    await applyTargetedAttack(card, [target]);

    expect(card.content).toContain("data-usepool");

    await defend(target, 95);
    await until(() => card.getFlag("eclipsephase", "taskCard").targets?.[0]?.outcome);

    expect(card.content).not.toContain("data-usepool");
  });

  test("a hit by a chemical weapon stays a dose, not damage", async () => {
    const sprayer = { ...loadPackItem("weapons/Sprayer_VtPETs2TTFaeEec7.json"), _id: "gun1" };
    sprayer.system = { ...sprayer.system, active: true, ammoMin: 15 };
    const actor = makeActor({ type: "character", system: { aptitudes: { ref: { value: 15 } } }, items: [sprayer] });

    const card = await attack(actor, "rangedWeapon", 19);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack.effect).toBe("dose");
  });
});

describe("how many targets a ranged attack strikes", () => {
  const shredder = { type: "rangedWeapon", system: { ammoType: "spray" } };
  const rifle = { type: "rangedWeapon", system: { ammoType: "kinetic" } };

  test.each([
    ["a cone at close range reaches one target", shredder, { range: "none" }, 1],
    ["a cone at range reaches two", shredder, { range: "range" }, 2],
    ["a cone beyond range reaches three", shredder, { range: "beyond+" }, 3],
    ["a burst at two targets strikes two", rifle, { attackMode: "burstTargets" }, 2],
    ["full auto at three targets strikes three", rifle, { attackMode: "fullAutoTargets" }, 3],
    ["a concentrated burst strikes one", rifle, { attackMode: "burst" }, 1],
    ["suppressive fire strikes anyone who breaks cover", rifle, { attackMode: "suppressive" }, ANY_TARGETS]
  ])("%s", (_, weapon, options, expected) => {
    expect(attackTargetCount(weapon, options)).toBe(expected);
  });

  test("a cone adds a d10 close up and loses one beyond range; other weapons neither", () => {
    expect([coneDamage(shredder, "pointBlank"), coneDamage(shredder, "none"), coneDamage(shredder, "range"), coneDamage(shredder, "beyond")]).toEqual(["+1d10", "+1d10", "", "-1d10"]);
    expect(coneDamage(rifle, "none")).toBe("");
  });

  test("a cone strikes as an area, at more than one target", async () => {
    const actor = armed("Shredder_Ld92RSqzeF4zQQwf.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");

    expect(detectWeaponAttack({ rolledFrom: "rangedWeapon", weapon, options: { range: "range" } })).toMatchObject({ targets: 2, area: true });
  });

  test("a cone's damage at close range has the extra d10", async () => {
    const actor = armed("Shredder_Ld92RSqzeF4zQQwf.json");
    const context = { actorUuid: actor.uuid, rolledFrom: "rangedWeapon", item: { weaponId: "gun1", weaponMode: "1" }, options: { attackMode: "single", range: "none" } };

    const damage = await weaponDamage(context, 3);

    expect(damage.roll.formula.replace(/\s/g, "")).toBe("2d10+6+1d10");
  });
});

describe("targets picked before the roll", () => {
  const BURST = { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "burstTargets" } };

  /**
   * Fires a burst at two targets picked in the dialog.
   * @param {Actor[]} targets - The targets picked
   * @param {Number} die - The d100 result
   * @returns {Promise<Object>} The attack card
   */
  async function burstAt(targets, die) {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([die]);
    const options = { ...BURST, presetOptions: { ...BURST.presetOptions, preTargets: targets.map(target => target.uuid).join(",") } };
    await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, options, weapon, "rangedWeapon");
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
  }

  test("a hit goes to them at once: they get their defence cards and there is no target button", async () => {
    const ana = armoured("Ana");
    const bo = armoured("Bo");

    const card = await burstAt([ana, bo], 30);
    await until(() => card.getFlag("eclipsephase", "roll").targetedAttack.delivered);

    expect(card.getFlag("eclipsephase", "roll").targetedAttack).toMatchObject({ targets: 2, delivered: true, targetNames: ["Ana", "Bo"] });
    expect(createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"))).toHaveLength(1);
    expect(card.content).not.toContain("data-action=\"targetedAttack\"");
  });

  test("a miss goes to nobody", async () => {
    const card = await burstAt([armoured("Ana"), armoured("Bo")], 95);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(card.getFlag("eclipsephase", "roll").targetedAttack.delivered).toBe(false);
    expect(createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"))).toHaveLength(0);
  });

  test("a burst at two targets uses three rounds", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([95]);

    await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, BURST, weapon, "rangedWeapon");

    expect(actor.items.get("gun1").system.ammoMin).toBe(7);
  });
});

describe("picking the targets in the attack dialog", () => {
  let realDocument;
  beforeEach(() => {
    realDocument = global.document;
    global.document = new JSDOM("").window.document;
  });
  afterEach(() => { global.document = realDocument; });

  /**
   * An attack dialog's form - mode, range, target field - and its pick button, counting the clicks
   * that reach the dialog.
   * @returns {Object} root, button and counter (submitted: clicks that reached the dialog)
   */
  function dialogRoot() {
    const root = document.createElement("div");
    root.innerHTML = `<form><select name="attackMode"><option value="single">1</option><option value="burstTargets">2</option><option value="suppressive">s</option></select>
      <select name="range"><option value="none">c</option><option value="range">r</option></select>
      <input type="hidden" name="preTargets" value="">
      <button data-action="pickTargets"><i></i><span>Pick</span></button></form>`;
    const button = root.querySelector('button[data-action="pickTargets"]');
    const counter = { submitted: 0 };
    root.addEventListener("click", event => { if (event.target.closest('[data-action="pickTargets"]')) counter.submitted++; });
    return { root, button, counter };
  }

  /**
   * Chooses an option in the dialog.
   * @param {HTMLElement} root - The dialog's root
   * @param {String} name - The field
   * @param {String} value - The value
   * @returns {void}
   */
  function choose(root, name, value) {
    const select = root.querySelector(`select[name="${name}"]`);
    select.value = value;
    select.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
  }

  /**
   * A dialog window that can be closed and shown again.
   * @returns {Object} The element stand-in
   */
  function dialogWindow() {
    return { open: true, style: { display: "" }, matches: () => true, close() { this.open = false; }, showModal() { this.open = true; } };
  }

  const RIFLE = attackPicking({ rolledFrom: "rangedWeapon", weapon: { weapon: { type: "rangedWeapon", system: { ammoType: "kinetic" } } } });

  test("a roll with no weapon and no attack of its own picks no targets; melee picks one with the slash", () => {
    expect(attackPicking({ rolledFrom: "skill", weapon: null, flags: {} })).toBeNull();
    const melee = attackPicking({ rolledFrom: "ccWeapon", weapon: { weapon: { type: "ccWeapon", system: {} } } });
    expect(melee.cursor).toEqual(MELEE_CURSOR);
    expect(melee.count(null)).toBe(1);
  });

  test("the pick button names one target or several, as the chosen mode strikes", () => {
    const { root, button } = dialogRoot();
    wirePreRollTargets(root, null, RIFLE, { pick: async () => null });

    expect(button.querySelector("span").textContent).toBe("ep2e.chat.attack.chooseTarget");
    choose(root, "attackMode", "burstTargets");
    expect(button.querySelector("span").textContent).toBe("ep2e.roll.dialog.ranged.attacker.pickTargets");
    expect(button.querySelector("i")).not.toBeNull();
  });

  test("confirming the targets rolls straight away, with them picked and the dialog out of the way", async () => {
    const { root, button, counter } = dialogRoot();
    const element = dialogWindow();
    const pick = jest.fn(async () => [{ actor: { uuid: "Actor.ana" } }, { actor: { uuid: "Actor.bo" } }]);
    wirePreRollTargets(root, { element }, RIFLE, { pick });
    choose(root, "attackMode", "burstTargets");

    button.click();
    await until(() => counter.submitted);

    expect(pick).toHaveBeenCalledWith({ multi: true, max: 2, within: 1, refuse: expect.any(Function) });
    expect(root.querySelector('input[name="preTargets"]').value).toBe("Actor.ana,Actor.bo");
    expect(counter.submitted).toBe(1);
    expect(element.style.display).toBe("none");
  });

  test("suppressive fire picks any number of targets", async () => {
    const { root, button, counter } = dialogRoot();
    const pick = jest.fn(async () => [{ actor: { uuid: "Actor.ana" } }]);
    wirePreRollTargets(root, null, RIFLE, { pick });
    choose(root, "attackMode", "suppressive");

    button.click();
    await until(() => counter.submitted);

    expect(pick).toHaveBeenCalledWith({ multi: true, max: Infinity, within: null, refuse: expect.any(Function) });
  });

  test("picked targets are measured from the attacker's token, and the farthest one's category becomes the dialog's distance", async () => {
    const root = document.createElement("div");
    root.innerHTML = `<form><select name="attackMode"><option value="single">1</option></select>
      <select name="range"><option value="pointBlank">p</option><option value="none">c</option><option value="range">r</option><option value="beyond">b</option><option value="beyond+">b+</option></select>
      <input type="hidden" name="preTargets" value=""><input type="hidden" name="measuredRanges" value="">
      <button data-action="pickTargets"><span>Pick</span></button></form>`;
    const button = root.querySelector("button");
    let submitted = 0;
    root.addEventListener("click", event => { if (event.target.closest("button")) submitted++; });
    const square = x => ({ x, y: 0, width: 100, height: 100 });
    const shooter = { bounds: square(0) };
    const rifle = attackPicking({ rolledFrom: "rangedWeapon", weapon: { weapon: { type: "rangedWeapon", system: { ammoType: "kinetic", mode1: { range: 50 } } }, weaponMode: "1" } });
    global.canvas = { grid: { size: 100, distance: 1 } };
    try {
      wirePreRollTargets(root, null, { ...rifle, measure: () => ({ from: shooter, describe: () => "" }) }, { pick: async () => [{ actor: { uuid: "Actor.ana" }, bounds: square(6100) }, { actor: { uuid: "Actor.bo" }, bounds: square(300) }] });

      button.click();
      await until(() => submitted);
    } finally {
      delete global.canvas;
    }

    expect(root.querySelector('input[name="measuredRanges"]').value).toBe("60,2");
    expect(root.querySelector('select[name="range"]').value).toBe("beyond");
  });

  test("a touch, in melee or for a sleight, reaches no farther than point-blank from the attacker's token", () => {
    const square = x => ({ x, y: 0, width: 100, height: 100 });
    const origin = { bounds: square(0) };
    const actor = { getActiveTokens: () => [origin] };
    const near = { bounds: square(300), actor: { name: "Ana" } };
    const far = { bounds: square(400), actor: { name: "Bo" } };
    const melee = attackPicking({ rolledFrom: "ccWeapon", actor, weapon: { weapon: { type: "ccWeapon", system: {} } } });
    const touching = { elements: { touchOnly: { checked: true } } };
    global.canvas = { ready: true, grid: { size: 100, distance: 1 } };
    try {
      expect(melee.refuseFor(touching)(near)).toBeNull();
      expect(melee.refuseFor(touching)(far)).toContain("ep2e.targeting.outOfTouch");
      expect(melee.refuseFor({ elements: {} })?.(far) ?? null).toBeNull();
    } finally {
      delete global.canvas;
    }
  });

  describe("an area placed before the targets", () => {
    const square = x => ({ x, y: 0, width: 100, height: 100 });

    /**
     * An attack dialog whose picking places an area first, with stand-ins for the area and the picker.
     * @param {Object} overrides - place, pick, area (the zone the picking names)
     * @returns {Promise<Object>} root, element, and the tokens in and outside the area
     */
    async function fireArea({ place, pick, area = { kind: "circle", radius: 20, from: {}, max: 3, within: 1 } }) {
      const root = document.createElement("div");
      root.innerHTML = `<form><select name="range"><option value="none">c</option><option value="beyond">b</option></select>
        <input type="hidden" name="preTargets" value=""><input type="hidden" name="measuredRanges" value=""><input type="hidden" name="placedArea" value="">
        <button data-action="pickTargets"><span>Pick</span></button></form>`;
      const element = dialogWindow();
      const inside = { actor: { uuid: "Actor.ana" }, bounds: square(300) };
      const outside = { actor: { uuid: "Actor.bo" }, bounds: square(900) };
      global.canvas = { grid: { size: 100, distance: 1 }, tokens: { placeables: [area.from, inside, outside] } };
      const picking = { cursor: {}, refuse: null, count: () => 3, minimum: () => 1, area: () => area };
      wirePreRollTargets(root, { element }, picking, { place, pick });
      root.querySelector("button").click();
      await new Promise(resolve => setTimeout(resolve, 10));
      return { root, element, inside, outside };
    }

    afterEach(() => { delete global.canvas; });

    test("only tokens in the area can be picked", async () => {
      const pick = jest.fn(async () => null);
      const { inside, outside } = await fireArea({ place: async () => ({ polygon: { contains: x => x < 500 } }), pick });

      const options = pick.mock.calls[0][0];
      expect(options).toMatchObject({ multi: true, max: 3, within: 1 });
      expect(options.refuse(inside)).toBeNull();
      expect(options.refuse(outside)).toBe("ep2e.targeting.outsideArea");
    });

    test("an area cancelled brings the dialog back without picking", async () => {
      const pick = jest.fn();
      const { element } = await fireArea({ place: async () => null, pick });

      expect(pick).not.toHaveBeenCalled();
      expect(element.open).toBe(true);
    });

    test("open sheets stay minimised while the area is placed and its targets picked, and come back afterwards", async () => {
      const Sheet = class {};
      const sheet = Object.assign(new Sheet(), { rendered: true, minimized: false, minimize: jest.fn(), maximize: jest.fn() });
      const realApi = foundry.applications.api;
      const realInstances = foundry.applications.instances;
      foundry.applications.api = { ...realApi, DocumentSheetV2: Sheet };
      foundry.applications.instances = new Map([["sheet", sheet]]);
      const seen = [];
      try {
        await fireArea({
          place: async options => { seen.push(["place", sheet.minimize.mock.calls.length, options.asideSheets]); return { polygon: { contains: () => true } }; },
          pick: async () => { seen.push(["pick", sheet.maximize.mock.calls.length]); return null; }
        });
      } finally {
        foundry.applications.api = realApi;
        foundry.applications.instances = realInstances;
      }

      expect(seen).toEqual([["place", 1, false], ["pick", 0]]);
      expect(sheet.maximize).toHaveBeenCalledTimes(1);
    });

    test("an area that takes no targets, such as suppressive fire, is kept in the dialog, its length counted as the distance, and rolls at once", async () => {
      const pick = jest.fn();
      const placed = { kind: "cone", origin: { x: 1, y: 2 }, radius: 40, angle: 28, rotation: 90 };
      const { root } = await fireArea({ place: async () => placed, pick, area: { kind: "cone", radius: 20, width: 20, from: {}, max: 0 } });

      expect(pick).not.toHaveBeenCalled();
      expect(JSON.parse(root.querySelector('input[name="placedArea"]').value)).toEqual({ ...placed, from: null });
      expect(root.querySelector('input[name="measuredRanges"]').value).toBe("40");
    });
  });

  describe("a cone weapon", () => {
    const SHREDDER_RANGED = { weapon: { type: "rangedWeapon", system: { ammoType: "spray", mode1: { range: 25 } } }, weaponMode: "1" };

    test("picks up to three targets within a metre of each other, and its measured range decides how many it may strike (Core p.218)", () => {
      const picking = attackPicking({ rolledFrom: "rangedWeapon", weapon: SHREDDER_RANGED });
      const at = range => ({ elements: { attackMode: { value: "single" }, range: { value: range } } });

      expect(picking.area).toBeUndefined();
      expect(picking.count(at("none"))).toBe(3);
      expect([picking.allowed(at("none")), picking.allowed(at("range")), picking.allowed(at("beyond"))]).toEqual([1, 2, 3]);
    });

    test("more targets than its range allows bring the dialog back with a notice", async () => {
      const root = document.createElement("div");
      root.innerHTML = `<form><select name="range"><option value="none">c</option></select><input type="hidden" name="preTargets" value=""><button data-action="pickTargets"><span>Pick</span></button></form>`;
      const element = dialogWindow();
      const picking = { cursor: {}, refuse: null, count: () => 3, minimum: () => 1, allowed: () => 1 };
      wirePreRollTargets(root, { element }, picking, { pick: async () => [{ actor: { uuid: "Actor.ana" } }, { actor: { uuid: "Actor.cy" } }] });
      root.querySelector("button").click();
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(root.querySelector('input[name="preTargets"]').value).toBe("");
      expect(element.open).toBe(true);
      expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("ep2e.targeting.tooMany"));
    });
  });

  test("cancelling, or too few for the mode, brings the dialog back without rolling", async () => {
    const { root, button, counter } = dialogRoot();
    const element = dialogWindow();
    let answer = null;
    wirePreRollTargets(root, { element }, RIFLE, { pick: async () => answer });
    choose(root, "attackMode", "burstTargets");

    button.click();
    await until(() => element.open);
    answer = [{ actor: { uuid: "Actor.ana" } }];
    button.click();
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(counter.submitted).toBe(0);
    expect(element.open).toBe(true);
    expect(element.style.display).toBe("");
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("ep2e.targeting.tooFew"));
  });
});

describe("suppressive fire (Core p.207)", () => {
  /**
   * Lays down suppressive fire with an assault rifle, the d100 showing the given value.
   * @param {Number} die - The d100 result
   * @param {Object} [options] - Further dialog values
   * @returns {Promise<Object>} The shooter and the roll card
   */
  async function suppress(die, options = {}) {
    const actor = armed("Assault_Rifle_2gtjv5LMnBnWEPBb.json");
    await actor.items.get("gun1").update({ "system.ammoMin": 60, "system.ammoMax": 60 });
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([die]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "suppressive", ...options } }, weapon, "rangedWeapon");
    return { actor, card: createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1) };
  }

  test("its roll takes no modifier but range and wounds", async () => {
    const { card } = await suppress(30, { range: "range", aim: "quick", calledShot: true, globalMod: 20 });

    expect(card.getFlag("eclipsephase", "taskCard").data.modifiers.map(modifier => modifier.text)).toEqual(["ep2e.roll.announce.combat.ranged.range"]);
  });

  test("whoever moves in the cone joins the targets once and defends; never the shooter, and nobody when the roll missed", async () => {
    const { actor, card } = await suppress(30);
    const target = armoured("Bo");

    expect(card.content).toContain("ep2e.chat.attack.suppressiveNote");
    expect(await strikeUnderSuppression(card, target)).toHaveLength(1);
    expect(await strikeUnderSuppression(card, target)).toBeNull();
    expect(await strikeUnderSuppression(card, actor)).toBeNull();
    expect(card.getFlag("eclipsephase", "taskCard").targets.map(entry => entry.name)).toEqual(["Bo"]);

    const missed = await suppress(95);
    expect(await strikeUnderSuppression(missed.card, armoured("Cy"))).toBeNull();
  });

  test("each target struck gets a damage card of their own, as from a single shot; one who got away gets none", async () => {
    const { card } = await suppress(3);
    const bo = armoured("Bo");
    const cy = armoured("Cy");

    await strikeUnderSuppression(card, bo);
    await defend(bo, 95);
    await until(() => damageCards().length === 1);
    await strikeUnderSuppression(card, cy);
    await defend(cy, 4);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(damageCards().map(damage => damage.getFlag("eclipsephase", "damageCard").targets.map(target => target.name))).toEqual([["Bo"]]);
  });

  test("a pool point that turns one target's defence changes that target's damage card alone, and one who is struck only then gets a card", async () => {
    const { card } = await suppress(30);
    const [ana, bo, cy] = [armoured("Ana"), armoured("Bo"), armoured("Cy")];
    for (const actor of [ana, bo, cy]) await strikeUnderSuppression(card, actor);
    await settleAttackDefence(card, ana.uuid, "hit", "dodge");
    await settleAttackDefence(card, bo.uuid, "hit", "dodge");
    await settleAttackDefence(card, cy.uuid, "none", "dodge");

    await settleAttackDefence(card, ana.uuid, "none", "dodge");

    expect(damageCards().map(message => [message.getFlag("eclipsephase", "damageCard").targets[0].uuid, message.content.includes("data-action=\"attackDamage\"")])).toEqual([[ana.uuid, false], [bo.uuid, true]]);
    await settleAttackDefence(card, cy.uuid, "hit", "dodge");
    expect(damageCards()).toHaveLength(3);
  });

  test("someone in the cone when their turn begins may move into cover instead of dodging; someone who moved in may not", async () => {
    const { card } = await suppress(30);
    const bo = armoured("Bo");
    const cy = armoured("Cy");
    const region = { getFlag: () => ({ suppressive: true, messageId: card.id }), tokens: new Set() };
    const boToken = { actor: bo };
    region.tokens.add(boToken);

    await suppressOnTurn(boToken, { regions: [region] });
    await suppressOnTurn({ actor: cy }, { regions: [region] });
    const boCard = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    await strikeUnderSuppression(card, cy);
    const cyCard = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);

    expect(boCard.content).toContain("defenceCover");
    expect(cyCard.content).not.toContain("defenceCover");
    expect(await takeCover(cyCard, cy.uuid)).toBe(false);
    expect(await takeCover(boCard, bo.uuid)).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(boCard.getFlag("eclipsephase", "attackDefence").entries[0]).toMatchObject({ outcome: "none", cover: "moved" });
    expect(boCard.content).toContain("ep2e.chat.defence.outcome.cover");
    expect(damageCards()).toHaveLength(0);
  });

  test("someone behind a wall still defends, but only the GM sees their cards, and the attack card does not name them", async () => {
    const { card } = await suppress(3);
    const hidden = armoured("Zenobia");
    const gm = { id: "gm1", _id: "gm1", isGM: true, active: false };
    jest.spyOn(game.users, "filter").mockImplementation(test => [gm].filter(test));

    await strikeUnderSuppression(card, hidden, { hidden: true });
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    await defend(hidden, 95);
    await until(() => damageCards().length);

    expect(defence.whisper).toEqual(["gm1"]);
    expect(damageCards().at(-1).whisper).toEqual(["gm1"]);
    expect(card.content).not.toContain("Zenobia");
  });

  test("behind a wall the card offers to remain in cover, also to someone who moved there; stepping into the open replaces it, and not the other way round", async () => {
    const { card } = await suppress(3);
    const hider = armoured("Zenobia");
    const defenceCards = () => createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"));

    await strikeUnderSuppression(card, hider, { hidden: true });
    const shadowCard = defenceCards().at(-1);
    expect(shadowCard.content).toContain("ep2e.chat.defence.remainCover");

    await strikeUnderSuppression(card, hider);
    const openCard = defenceCards().at(-1);
    expect(game.messages.get(shadowCard.id)).toBeUndefined();
    expect(openCard.id).not.toBe(shadowCard.id);
    expect(openCard.content).not.toContain("defenceCover");
    expect(card.getFlag("eclipsephase", "taskCard").targets).toEqual([expect.objectContaining({ name: "Zenobia", hidden: false, defenceMessageId: openCard.id })]);

    expect(await strikeUnderSuppression(card, hider, { hidden: true })).toBeNull();
    expect(defenceCards().at(-1).id).toBe(openCard.id);
  });

  test("a player's character behind a wall keeps the choice to remain in cover, but in the open: the card and the name are public", async () => {
    const { card } = await suppress(3);
    const player = armoured("Wren");
    Object.defineProperty(player, "hasPlayerOwner", { value: true });

    await strikeUnderSuppression(card, player, { hidden: true });
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);

    expect(defence.content).toContain("ep2e.chat.defence.remainCover");
    expect(defence.whisper ?? []).toEqual([]);
    expect(card.content).toContain("Wren");
  });

  test("the centre of a token decides which part of the cone it stands in, so one in a narrow strip behind a wall counts as behind it", () => {
    const open = { getFlag: () => ({ attackId: "a1", part: "open" }), testPoint: ({ x }) => x < 500 };
    const shadow = { getFlag: () => ({ attackId: "a1", part: "shadow" }) };
    const scene = { grid: { size: 100 }, regions: [open, shadow] };
    const token = x => ({ x, y: 0, width: 1, height: 1, elevation: 0 });

    expect(inOpenPart({ attackId: "a1", part: "shadow" }, token(380), scene)).toBe(true);
    expect(inOpenPart({ attackId: "a1", part: "open" }, token(460), scene)).toBe(false);
    expect(inOpenPart({ attackId: "gone", part: "shadow" }, token(0), scene)).toBe(false);
  });

  test("on a square grid an area is whole squares, by their centres: open ones red, those behind walls yellow, and rows joined", () => {
    global.canvas = { dimensions: { distancePixels: 100 } };
    const grid = { size: 100, getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }) };
    try {
      const area = { kind: "circle", origin: { x: 250, y: 250 }, radius: 1, polygon: { contains: x => x < 300 } };
      const { open, shadow } = areaSquares(area, grid);
      expect(open).toEqual(expect.arrayContaining([{ i: 2, j: 1 }, { i: 2, j: 2 }, { i: 1, j: 2 }, { i: 3, j: 2 }]));
      expect(shadow).toEqual([{ i: 2, j: 3 }]);
      expect(areaSquares(area, grid, new Set(["2,3"])).shadow).toEqual([]);
      expect(squareShapes([{ i: 2, j: 1 }, { i: 2, j: 2 }, { i: 2, j: 4 }], grid)).toEqual([
        { type: "rectangle", x: 100, y: 200, width: 200, height: 100 },
        { type: "rectangle", x: 400, y: 200, width: 100, height: 100 }
      ]);
      expect([shapeContains({ kind: "cone", origin: { x: 0, y: 0 }, radius: 5, angle: 90, rotation: 0 }, { x: 300, y: 100 }), shapeContains({ kind: "cone", origin: { x: 0, y: 0 }, radius: 5, angle: 90, rotation: 0 }, { x: -300, y: 0 })]).toEqual([true, false]);
    } finally {
      delete global.canvas;
    }
  });

  test("fire that missed is laid in grey and strikes nobody; a pool point that turns it into a hit lays it red and yellow instead", async () => {
    const created = [];
    const deleted = [];
    const regions = [];
    const scene = { id: "scene1", regions, createEmbeddedDocuments: async (type, data) => { for (const entry of data) regions.push({ ...entry, id: `r${regions.length}`, getFlag: (scope, key) => entry.flags.eclipsephase[key] }); created.push(...data); return data; }, deleteEmbeddedDocuments: async (type, ids) => { deleted.push(...ids); } };
    global.canvas = { scene, level: null, dimensions: { distancePixels: 100 } };
    CONFIG.Canvas = { ...(CONFIG.Canvas ?? {}), polygonBackends: { move: { create: () => ({ points: [0, 0, 100, 0, 100, 100] }) } } };
    CONFIG.Region = { documentClass: { canUserCreate: () => true } };
    global.CONST.REGION_VISIBILITY = { ALWAYS: 2 };
    try {
      const { card } = await suppress(95);
      const placedArea = JSON.stringify({ kind: "cone", origin: { x: 0, y: 0 }, radius: 24, angle: 45, rotation: 0 });
      created.length = 0;
      await layDownSuppression({ actor: { name: "Ana" }, message: card, outputData: { alternatives: card.getFlag("eclipsephase", "roll").alternatives }, flags: { targetedAttack: { id: "a1", actorUuid: "Actor.ana", suppressive: true } }, options: { placedArea } });
      expect(created.map(entry => [entry.color, entry.flags.eclipsephase.area.part])).toEqual([["#999999", "spent"]]);
      expect(await strikeUnderSuppression(card, armoured("Bo"))).toBeNull();

      created.length = 0;
      await reviveSuppression({ targetedAttack: { id: "a1", actorUuid: "Actor.ana", suppressive: true } }, 3);
      expect(deleted).toEqual(["r0"]);
      expect(created.map(entry => entry.flags.eclipsephase.area.part)).toEqual(["open", "shadow"]);
    } finally {
      delete global.canvas;
    }
  });

  test("when the combat ends, every suppressive fire on its scene ends with it, removed by the active GM alone", async () => {
    const region = (id, flag) => ({ id, isOwner: true, getFlag: () => flag });
    const deleted = [];
    const regions = [region("r1", { suppressive: true, part: "open" }), region("r2", { suppressive: true, part: "spent" }), region("r3", { attackId: "blast" })];
    regions.get = id => regions.find(entry => entry.id === id);
    const scene = { id: "scene1", regions, deleteEmbeddedDocuments: async (type, ids) => { deleted.push(...ids); } };
    const realUser = game.user;
    try {
      game.user = { ...realUser, isGM: true, isActiveGM: false };
      expect(await endSuppression({ scene })).toBe(0);
      game.user = { ...realUser, isGM: true, isActiveGM: true };
      expect(await endSuppression({ scene })).toBe(2);
    } finally {
      game.user = realUser;
    }
    expect(deleted).toEqual(["r1", "r2"]);
  });

  test("the attack dialog greys out what suppressive fire ignores, and leaves alone what was disabled anyway", () => {
    const document = new JSDOM("").window.document;
    const root = document.createElement("div");
    root.innerHTML = `<form><select name="attackMode"><option value="single">s</option><option value="suppressive">x</option></select>
      <div class="form-group"><input type="checkbox" name="aim"></div><input type="checkbox" name="smartlink" disabled>
      <select name="range"><option value="none">c</option></select><input type="checkbox" name="vacuum"></form>`;
    const field = name => root.querySelector(`[name="${name}"]`);
    wireSuppressiveFields(root);

    field("attackMode").value = "suppressive";
    field("attackMode").dispatchEvent(new document.defaultView.Event("change"));
    expect([field("aim").disabled, field("range").disabled, field("vacuum").disabled]).toEqual([true, false, false]);
    expect(field("aim").closest(".form-group").classList.contains("ep-field-suppressed")).toBe(true);

    field("attackMode").value = "single";
    field("attackMode").dispatchEvent(new document.defaultView.Event("change"));
    expect([field("aim").disabled, field("smartlink").disabled]).toEqual([false, true]);
  });

  test("aiming only goes with a single shot, and is reset when another mode is chosen", () => {
    const document = new JSDOM("").window.document;
    const root = document.createElement("div");
    root.innerHTML = `<form><select name="attackMode"><option value="single">s</option><option value="burst">b</option><option value="fullAuto">f</option></select>
      <div class="form-group"><select name="aim"><option value="none">n</option><option value="quick">q</option></select></div></form>`;
    const field = name => root.querySelector(`[name="${name}"]`);
    const choose = mode => {
      field("attackMode").value = mode;
      field("attackMode").dispatchEvent(new document.defaultView.Event("change"));
    };
    wireSuppressiveFields(root);

    expect(field("aim").disabled).toBe(false);
    field("aim").value = "quick";
    for (const mode of ["burst", "fullAuto"]) {
      choose(mode);
      expect(field("aim").disabled).toBe(true);
      expect(field("aim").value).toEqual("none");
      expect(field("aim").closest(".form-group").classList.contains("ep-field-suppressed")).toBe(true);
    }
    choose("single");
    expect(field("aim").disabled).toBe(false);
    expect(field("aim").closest(".form-group").classList.contains("ep-field-suppressed")).toBe(false);
  });

  test("the attack dialog's only mode is locked but still sent, and several can be chosen", async () => {
    const render = async firingMode => {
      const attackModes = firingAttackModes({ weaponMode: "1", weapon: { system: { mode1: { firingMode } } } });
      const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/gun-test-dialog.html", { attackModes, singleAttackMode: attackModes.length === 1, rollContext: { weapon: {} }, traits: {} });
      return new JSDOM(html).window.document.querySelector('select[name="attackMode"]');
    };
    const only = await render("ss");
    const several = await render("saBF");

    expect([...only.options].map(option => option.value)).toEqual(["single"]);
    expect(only.classList.contains("ep-locked-select")).toBe(true);
    expect(only.disabled).toBe(false);
    expect(only.closest(".form-group").classList.contains("ep-field-suppressed")).toBe(true);
    expect(several.options).toHaveLength(4);
    expect(several.classList.contains("ep-locked-select")).toBe(false);
  });

  test("the attack dialog asks for the distance among the defender's modifiers - for a blast in its own section - and splits the attacker's evenly", async () => {
    const render = async (weapon, rolledFrom = "rangedWeapon") => {
      const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/gun-test-dialog.html", { attackModes: [], rollContext: { weapon }, traits: { automatedEffects: {} }, rolledFrom });
      return new JSDOM(html).window.document;
    };
    const gun = await render({});
    const grenade = await render({ blast: { kind: "uniform" } }, "grenade");
    const columns = gun.querySelectorAll(".dialogWrapperCenter .grid-2col > div");

    expect(gun.querySelectorAll('[name="range"]')).toHaveLength(1);
    expect(gun.querySelector('.dialogWrapperRight [name="range"]')).not.toBeNull();
    expect(grenade.querySelectorAll('[name="range"]')).toHaveLength(1);
    expect(grenade.querySelector('.dialogWrapperRight [name="range"]')).not.toBeNull();
    expect(columns[0].querySelectorAll(".form-group")).toHaveLength(columns[1].querySelectorAll(".form-group").length);
  });

  test("the attack dialog offers the modes a weapon's firing mode allows", () => {
    const modes = (firingMode, weaponMode = "1") => firingAttackModes({ weaponMode, weapon: { system: { mode1: { firingMode }, mode2: { firingMode: "ss" } } } }).map(entry => entry.value);
    const bursts = ["burst", "wBurst", "burstTargets"];
    const autos = ["fullAuto", "wFullAuto", "fullAutoTargets", "suppressive"];

    expect(modes("ss")).toEqual(["single"]);
    expect(modes("sa")).toEqual(["single"]);
    expect(modes("saBF")).toEqual(["single", ...bursts]);
    expect(modes("bfFA")).toEqual([...bursts, ...autos]);
    expect(modes("saBFfa")).toEqual(["single", ...bursts, ...autos]);
    expect(modes("saBFfa", "2")).toEqual(["single"]);
    expect(modes(undefined)).toEqual(["single", ...bursts, ...autos]);
    expect(firingAttackModes(null)).toHaveLength(8);
  });

  test("the cone it was placed in is left whole, one colour at every spot - the open part red, the part behind walls yellow - both answering to the roll card", async () => {
    const created = [];
    global.canvas = { scene: { id: "scene1", createEmbeddedDocuments: async (type, data) => { created.push(...data); return data; } }, level: null, dimensions: { distancePixels: 100 } };
    CONFIG.Canvas = { ...(CONFIG.Canvas ?? {}), polygonBackends: { move: { create: () => ({ points: [0, 0, 100, 0, 100, 100] }) } } };
    CONFIG.Region = { documentClass: { canUserCreate: () => true } };
    global.CONST.REGION_VISIBILITY = { ALWAYS: 2 };
    try {
      const { card } = await suppress(30);
      const context = { actor: { name: "Ana" }, message: card, outputData: { alternatives: card.getFlag("eclipsephase", "roll").alternatives }, flags: { targetedAttack: { id: "a1", actorUuid: "Actor.ana", suppressive: true } }, options: { placedArea: JSON.stringify({ kind: "cone", origin: { x: 0, y: 0 }, radius: 24, angle: 45, rotation: 0 }) } };
      created.length = 0;
      await layDownSuppression(context);
    } finally {
      delete global.canvas;
    }

    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({ color: "#db2a2a", shapes: [{ type: "polygon" }], flags: { eclipsephase: { area: { part: "open", attackId: "a1", actorUuid: "Actor.ana", suppressive: true, radius: 24 } } } });
    expect(created[1]).toMatchObject({ color: "#f2c94c", shapes: [{ type: "cone", angle: 45, rotation: 0 }, { type: "polygon", hole: true }], flags: { eclipsephase: { area: { part: "shadow" } } } });
    for (const region of created) expect(region.behaviors).toEqual([expect.objectContaining({ type: SUPPRESSIVE_BEHAVIOR, system: { messageId: expect.any(String) } })]);
  });
});

describe("a measured ranged attack", () => {
  /**
   * Fires a medium pistol at a target measured at a distance, with the d100 showing 30 and the damage dice 5.
   * @param {String} measuredRanges - The dialog's measured distances
   * @param {Object} [options] - Further dialog values, e.g. range or vacuum
   * @returns {Promise<Object>} The attack card
   */
  async function shoot(measuredRanges, options = {}) {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, measuredRanges, ...options } }, weapon, "rangedWeapon");
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1);
  }

  /**
   * The modifiers a card's roll carried.
   * @param {Object} card - The attack card
   * @returns {Object[]} text and value per modifier
   */
  function modifiersOf(card) {
    return card.getFlag("eclipsephase", "taskCard").data.modifiers.map(modifier => ({ text: String(modifier.text), value: Number(modifier.value) }));
  }

  test("the farthest target's distance sets the modifier by the book, uncapped, in place of the chosen distance", async () => {
    const card = await shoot("12,140", { range: "range" });

    const ranged = modifiersOf(card).filter(modifier => /combat\.ranged\.(measured|range|beyond)/.test(modifier.text));
    expect(ranged).toEqual([{ text: expect.stringMatching(/ranged\.measured.*"distance":140/), value: -50 }]);
  });

  test("a prone defender at 10 m or more costs another -10; at point-blank the measured distance gives +10", async () => {
    expect(modifiersOf(await shoot("15", { prone: true }))).toEqual(expect.arrayContaining([{ text: "ep2e.roll.announce.combat.ranged.proneAtRange", value: -10 }]));
    expect(modifiersOf(await shoot("1")).filter(modifier => modifier.text.includes("combat.ranged.measured")).map(modifier => modifier.value)).toEqual([10]);
  });

  test("a kinetic weapon's damage beyond range has a d10 less, unless in vacuum", async () => {
    const base = { rolledFrom: "rangedWeapon", item: { weaponId: "gun1", weaponMode: "1" }, options: { attackMode: "single" } };
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const formula = async options => {
      seedRolls([5, 5, 5]);
      const result = await weaponDamage({ ...base, actorUuid: actor.uuid, options: { ...base.options, ...options } }, 3);
      return result.roll.formula;
    };

    expect(await formula({ range: "beyond" })).toMatch(/^1d10\b/);
    expect(await formula({ range: "beyond", vacuum: true })).toMatch(/^2d10\b/);
    expect(await formula({ range: "range" })).toMatch(/^2d10\b/);
  });
});

describe("an aggressive melee attack leaves the attacker open", () => {
  /**
   * Attacks in melee in the given mode, with or without a combat under way.
   * @param {String} attackMode - The mode chosen in the dialog
   * @param {Boolean} inCombat - Whether a combat has started
   * @returns {Promise<Object>} The attacker and the attack card
   */
  async function lunge(attackMode, inCombat) {
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");
    game.combat = inCombat ? { started: true } : null;
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "melee", name: "melee", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode } }, weapon, "ccWeapon");
    await until(() => Array.from(actor.effects).length || !inCombat);
    return { actor, card: createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1) };
  }

  afterEach(() => { game.combat = null; });

  test.each(["aggressive", "aggressiveCharge"])("during combat, %s gives -10 on Fray for one action turn, named after the attack", async attackMode => {
    const { actor } = await lunge(attackMode, true);

    const [state] = Array.from(actor.effects);
    expect(state.duration).toMatchObject({ value: 1, units: "rounds", expiry: "turnStart" });
    expect(state.name).toContain("ep2e.roll.announce.combat.melee.agressive");

    seedRolls([50]);
    await RollCheck({ type: "skill", key: "fray", name: "Fray", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "skill");
    const fray = createdMessages.at(-1).getFlag("eclipsephase", "taskCard").data;
    expect(JSON.stringify(fray)).toContain(state.name);
  });

  test("the penalty is named on the Fray test only, and no longer once the state has run out", async () => {
    const { actor } = await lunge("aggressive", true);
    const [state] = Array.from(actor.effects);

    expect(exposureModifiers(actor, { key: "fray" })).toEqual([{ text: state.name, value: -10 }]);
    expect(exposureModifiers(actor, { key: "melee" })).toEqual([]);
    await state.update({ "duration.expired": true });
    expect(exposureModifiers(actor, { key: "fray" })).toEqual([]);
  });

  test("outside combat the scene is narrative, and the attacker stays as they were", async () => {
    const { actor } = await lunge("aggressive", false);

    expect(Array.from(actor.effects)).toHaveLength(0);
  });

  test("a charge leaves the attacker open to nothing", async () => {
    const { actor } = await lunge("charge", true);
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(Array.from(actor.effects)).toHaveLength(0);
  });

  test("the attack itself shows no Fray penalty: an aggressive hit +10, a ruthless attack no modifier at all", async () => {
    const aggressive = (await lunge("aggressive", false)).card.getFlag("eclipsephase", "taskCard").data;
    const ruthless = (await lunge("aggressiveCharge", false)).card.getFlag("eclipsephase", "taskCard").data;

    expect(JSON.stringify(aggressive)).not.toContain("agressiveAddition");
    expect(JSON.stringify(aggressive)).toContain("ep2e.roll.announce.combat.melee.agressive");
    expect(JSON.stringify(ruthless)).not.toContain("ep2e.roll.announce.combat.melee.agressiveCharge");
  });
});

describe("a melee attack at several targets", () => {
  test("each target is attacked on its own: one roll and one card each, at that target alone", async () => {
    const ana = armoured("Ana");
    const bo = armoured("Bo");
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");
    seedRolls([30, 40]);

    await RollCheck({ type: "skill", key: "melee", name: "melee", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "none", numberOfTargets: "2", preTargets: `${ana.uuid},${bo.uuid}` } }, weapon, "ccWeapon");
    const cards = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack);
    await until(() => cards.every(card => card.getFlag("eclipsephase", "roll").targetedAttack.delivered));

    expect(cards).toHaveLength(2);
    expect(cards.map(card => card.getFlag("eclipsephase", "roll").targetedAttack.targetNames)).toEqual([["Ana"], ["Bo"]]);
    expect(new Set(cards.map(card => card.getFlag("eclipsephase", "roll").targetedAttack.id)).size).toBe(2);
  });

  test("a pool point chosen before the roll goes on each attack in turn, until the pool runs dry", async () => {
    const targets = [armoured("Ana"), armoured("Bo"), armoured("Cy")];
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    await actor.update({ "system.pools.vigor.value": 2 });
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");
    const posted = createdMessages.length;
    seedRolls([30, 40, 50]);

    await RollCheck({ type: "skill", key: "melee", name: "melee", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, usePool: "pool", attackMode: "none", numberOfTargets: "3", preTargets: targets.map(target => target.uuid).join(",") } }, weapon, "ccWeapon");

    const cards = createdMessages.slice(posted).filter(message => message.getFlag?.("eclipsephase", "taskCard"));
    const boosted = cards.map(card => JSON.stringify(card.getFlag("eclipsephase", "taskCard").data).includes("ep2e.roll.announce.poolUsage.poolUsed"));
    expect(boosted).toEqual([true, true, false]);
    expect(actor.system.pools.vigor.value).toBe(0);
    expect(createdMessages.slice(posted).some(message => String(message.content).includes("ep2e.roll.announce.poolUsage.notEnoughPool"))).toBe(false);
  });

  test("the dialog picks as many targets as it names, all of them", () => {
    const picking = attackPicking({ rolledFrom: "ccWeapon", weapon: { weapon: { type: "ccWeapon", system: {} } } });
    const form = { elements: { numberOfTargets: { value: "3" } } };

    expect(picking.count(form)).toBe(3);
    expect(picking.minimum(form)).toBe(3);
  });
});

describe("a thrown grenade (Core p.209, p.212, p.218)", () => {
  const FRAG = "Tactical_Multipurpose__Frag__vkQ4T5gd4VvWjyEi.json";
  const STUN = "Stun_7YLUqmPxMXi2BuJn.json";
  let regions;

  /**
   * A thrower holding a stack of compendium grenades.
   * @param {String} file - The grenade's source file in the grenades compendium
   * @returns {Actor} The thrower
   */
  function thrower(file) {
    const grenade = { ...loadPackItem(`grenades/${file}`), _id: "gren1" };
    grenade.system = { ...grenade.system, active: true, quantity: 2 };
    return makeActor({ type: "character", name: "Thrower", system: { aptitudes: { som: { value: 15 } } }, items: [grenade] });
  }

  /**
   * A token stand-in on a square grid of 100 pixels a metre.
   * @param {Actor} actor - Its actor
   * @param {Number} i - Its row
   * @param {Number} j - Its column
   * @returns {Object} The token
   */
  function tokenAt(actor, i, j) {
    return { actor, bounds: { x: j * 100, y: i * 100, width: 100, height: 100 } };
  }

  /**
   * Sets up a scene of 100-pixel squares a metre each, whose wall-cut blast is everything left of
   * x = 900, with the given tokens on it.
   * @param {Object[]} tokens - The tokens
   * @returns {void}
   */
  function scene(tokens) {
    regions = [];
    const grid = { isSquare: true, size: 100, distance: 1, getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }) };
    global.canvas = { ready: true, grid, level: null, dimensions: { distancePixels: 100 }, tokens: { placeables: tokens }, scene: { id: "scene1", regions, createEmbeddedDocuments: async (type, data) => { regions.push(...data); return data; } } };
    CONFIG.Canvas = { ...(CONFIG.Canvas ?? {}), polygonBackends: { move: { create: () => ({ points: [0, 0, 900, 0, 900, 900], contains: x => x < 900 }), testCollision: () => null } } };
    CONFIG.Region = { documentClass: { canUserCreate: () => true } };
    global.CONST.REGION_VISIBILITY = { ALWAYS: 2 };
  }

  /**
   * Throws the grenade at a point, the d100 showing the given value.
   * @param {Actor} actor - The thrower
   * @param {Number} die - The d100 result
   * @param {Object} [options] - Further dialog values; origin, where it is placed (null for none)
   * @returns {Promise<Object>} The attack card
   */
  async function hurl(actor, die, { origin = { x: 550, y: 550 }, from = { x: 50, y: 550 }, ...options } = {}) {
    const weapon = grenadePreparation(actor, "gren1");
    seedRolls([die]);
    const placedArea = origin ? JSON.stringify({ kind: "circle", origin, radius: 0, from }) : "";
    await RollCheck({ type: "skill", key: "athletics", name: "athletics", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, placedArea, trigger: "impact", ...options } }, weapon, "grenade");
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1);
  }

  /**
   * The defence cards posted so far.
   * @returns {Object[]} The cards
   */
  function defenceCards() {
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence"));
  }

  afterEach(() => {
    delete global.canvas;
  });

  test("a grenade is thrown with Athletics as far as the thrower's SOM in metres, and the throw takes it off its stack", async () => {
    scene([]);
    const actor = thrower(FRAG);
    const weapon = grenadePreparation(actor, "gren1");

    expect(weaponRange(weapon)).toBe(15);
    await hurl(actor, 95);
    expect(actor.items.get("gren1").system.quantity).toBe(1);
  });

  test("a blast reaches its radius or, centred, as far as its highest damage lasts; dialled back, less", () => {
    const frag = grenadePreparation(thrower(FRAG), "gren1").blast;
    const stun = grenadePreparation(thrower(STUN), "gren1").blast;

    expect(blastReach(frag)).toEqual({ kind: "centered", radius: 18, reduction: 2 });
    expect(blastReach(frag, { reduction: 6 })).toEqual({ kind: "centered", radius: 6, reduction: 6 });
    expect(blastReach(frag, { reduction: 50 }).reduction).toBe(20);
    expect(blastReach(frag, { reduction: 1 }).reduction).toBe(2);
    expect(blastReach({ ...stun, maxDamage: 0 }, { radius: 4 })).toEqual({ kind: "uniform", radius: 4, reduction: 0 });
    expect(blastReach({ ...stun, maxDamage: 26 })).toEqual({ kind: "uniform", radius: stun.radius, reduction: 2, falloffFrom: stun.radius, reach: stun.radius + 13 });
    expect(blastReach({ ...stun, maxDamage: 26 }, { radius: 4 })).toMatchObject({ radius: 4, falloffFrom: 4, reach: 17 });
    expect(blastReach({ ...stun, maxDamage: 20, reduction: 10 })).toMatchObject({ reduction: 10, reach: stun.radius + 2 });
    expect(blastReach(stun, { radius: 40 }).radius).toBe(10);
  });

  test("on a hit it goes off where it was placed: the area is laid red and yellow, and everyone in it defends, the thrower too with a warning", async () => {
    const actor = thrower(STUN);
    const bo = armoured("Bo");
    const far = armoured("Far");
    scene([tokenAt(actor, 5, 6), tokenAt(bo, 5, 5), tokenAt(far, 5, 20)]);

    const card = await hurl(actor, 30);
    await until(() => defenceCards().length);

    expect(regions.map(region => region.flags.eclipsephase.area.part)).toEqual(["open", "shadow", "open", "shadow"]);
    expect(regions[0].flags.eclipsephase.area).toMatchObject({ blast: true, actorUuid: actor.uuid });
    expect(regions[2].color).toEqual(OUTER_ZONE_COLOR);
    const inner = new Set(regions[0].flags.eclipsephase.area.cells);
    expect(regions[2].flags.eclipsephase.area.cells.length).toBeGreaterThan(0);
    expect(regions[2].flags.eclipsephase.area.cells.some(cell => inner.has(cell))).toBe(false);
    expect(card.getFlag("eclipsephase", "taskCard").targets.map(target => target.name).sort()).toEqual(["Bo", "Thrower"]);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("ep2e.targeting.ownBlast"));
    expect(defenceCards().flatMap(message => message.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.name)).sort()).toEqual(["Bo", "Thrower"]);
  });

  test("a uniform blast deals full damage inside its radius, and loses 2 DV a metre outside it", async () => {
    const actor = armoured("Bo");
    const dealt = async distance => {
      const before = actor.system.health.physical.value;
      await applyAttackDamage({ cardId: "none", total: 12, armorUsed: "none", armorPiercing: false, reduction: 2, falloffFrom: 10, targets: [{ uuid: actor.uuid, name: "Bo", outcome: "hit", distance }] });
      return actor.system.health.physical.value - before;
    };

    expect(await dealt(4)).toBe(12);
    expect(await dealt(10)).toBe(12);
    expect(await dealt(13)).toBe(6);
    expect(await dealt(30)).toBe(0);
  });

  test("a payload that comes with the damage stays inside a uniform blast's radius", async () => {
    const effect = attackEffect("payload");
    const resolve = jest.spyOn(effect, "resolve").mockResolvedValue(null);
    const actor = armoured("Bo");
    const hit = distance => applyAttackDamage({ cardId: "none", total: 12, armorUsed: "none", armorPiercing: false, reduction: 2, falloffFrom: 10, dose: { when: "dealt" }, targets: [{ uuid: actor.uuid, name: "Bo", outcome: "hit", distance }] });

    await hit(13);
    expect(resolve).not.toHaveBeenCalled();
    await hit(9);
    expect(resolve).toHaveBeenCalledTimes(1);
    resolve.mockRestore();
  });

  test("a throw that misses sets nothing off, nor does one that was not placed", async () => {
    const actor = thrower(STUN);
    scene([tokenAt(armoured("Bo"), 5, 5)]);

    await hurl(actor, 95);
    const narrative = await hurl(actor, 30, { origin: null });

    expect(regions).toEqual([]);
    expect(defenceCards()).toEqual([]);
    expect(narrative.content).toContain("data-action=\"weaponDamage\"");
  });

  describe("a defence card for the GM alone", () => {
    const gm = { id: "gm1", _id: "gm1", isGM: true, active: false };
    let wasGM;
    let wasActive;

    beforeEach(() => {
      wasGM = game.user.isGM;
      wasActive = game.users.activeGM;
      jest.spyOn(game.users, "filter").mockImplementation(test => [gm].filter(test));
    });

    afterEach(() => {
      game.user.isGM = wasGM;
      game.users.activeGM = wasActive;
    });

    test("a player's throw leaves it to the active GM, whose card carries the same target and details", async () => {
      const actor = thrower(FRAG);
      const seen = armoured("Seen");
      const hidden = armoured("Zenobia");
      scene([tokenAt(seen, 5, 6), tokenAt(hidden, 5, 10)]);
      game.user.isGM = false;
      const emit = jest.spyOn(game.socket, "emit");
      const listeners = [];
      jest.spyOn(game.socket, "on").mockImplementation((name, listener) => listeners.push(listener));
      registerWeaponAttackSocket();

      await hurl(actor, 30);
      await until(() => emit.mock.calls.some(([, payload]) => payload?.action === "postSecretDefenceCards"));

      expect(defenceCards().map(message => message.getFlag("eclipsephase", "attackDefence").entries[0].name)).toEqual(["Seen"]);
      const [, payload] = emit.mock.calls.find(([, sent]) => sent?.action === "postSecretDefenceCards");

      game.user.isGM = true;
      game.users.activeGM = { id: game.user.id };
      for (const listener of listeners) await listener(JSON.parse(JSON.stringify(payload)));

      const secret = defenceCards().find(message => message.getFlag("eclipsephase", "attackDefence").entries[0].uuid === hidden.uuid);
      expect(secret.whisper).toEqual(["gm1"]);
      expect(secret.getFlag("eclipsephase", "attackDefence").entries[0]).toMatchObject({ name: "Zenobia", shadow: true });
      expect(defenceCards()).toHaveLength(2);
    });

    test("a GM's own throw posts it directly, without asking anyone", async () => {
      const actor = thrower(FRAG);
      const hidden = armoured("Zenobia");
      scene([tokenAt(hidden, 5, 10)]);
      game.user.isGM = true;
      const emit = jest.spyOn(game.socket, "emit");

      await hurl(actor, 30);
      await until(() => defenceCards().length === 1);

      expect(defenceCards()[0].whisper).toEqual(["gm1"]);
      expect(emit.mock.calls.some(([, payload]) => payload?.action === "postSecretDefenceCards")).toBe(false);
    });
  });

  test("a successful dodge clears someone at the edge or behind a wall from the centre, and lets half through to anyone else", async () => {
    const actor = thrower(STUN);
    const middle = armoured("Middle");
    const edge = armoured("Edge");
    const behind = armoured("Behind");
    scene([tokenAt(middle, 5, 6), tokenAt(edge, 5, 14), tokenAt(behind, 6, 10)]);

    const card = await hurl(actor, 30);
    await until(() => defenceCards().length === 2);
    for (const target of [middle, edge, behind]) {
      const defence = defenceCards().find(message => message.getFlag("eclipsephase", "attackDefence").entries.some(entry => entry.uuid === target.uuid));
      seedRolls([4]);
      await rollDefence(defence, target.uuid, "dodge", DODGE);
    }
    await until(() => card.getFlag("eclipsephase", "taskCard").targets.every(target => target.outcome));

    const outcomes = Object.fromEntries(card.getFlag("eclipsephase", "taskCard").targets.map(target => [target.name, target.outcome]));
    expect(outcomes).toEqual({ Middle: "half", Edge: "none", Behind: "none" });
  });

  test("someone behind a wall whom no player owns is the GM's alone: their defence card, their line on the damage card, and not named on the attack card", async () => {
    const actor = thrower(FRAG);
    const seen = armoured("Seen");
    const hidden = armoured("Zenobia");
    const gm = { id: "gm1", _id: "gm1", isGM: true, active: false };
    jest.spyOn(game.users, "filter").mockImplementation(test => [gm].filter(test));
    scene([tokenAt(seen, 5, 6), tokenAt(hidden, 5, 10)]);

    const card = await hurl(actor, 30);
    await until(() => defenceCards().length === 2);
    const secretCard = defenceCards().find(message => message.getFlag("eclipsephase", "attackDefence").entries[0].uuid === hidden.uuid);
    seedRolls([95]);
    await rollDefence(secretCard, hidden.uuid, "dodge", DODGE);
    seedRolls([95]);
    await rollDefence(defenceCards().find(message => message !== secretCard), seen.uuid, "dodge", DODGE);
    await until(() => damageCards().length);
    seedRolls([5, 5, 5]);
    await rollAttackDamage(damageCards()[0]);

    expect(secretCard.whisper).toEqual(["gm1"]);
    expect(card.content).not.toContain("Zenobia");
    expect(damageCards()[0].whisper ?? []).toEqual([]);
    const secretLine = damageCards()[0].getFlag("eclipsephase", "damageCard").lines.find(line => line.uuid === hidden.uuid);
    expect(secretLine).toMatchObject({ secret: true, summary: "" });
  });

  test("a centred blast loses its DV per metre on the way to each target, by whole metres from the centre", async () => {
    const actor = thrower(FRAG);
    const near = armoured("Near", { energy: 0, kinetic: 0 });
    const away = armoured("Away", { energy: 0, kinetic: 0 });
    scene([tokenAt(near, 5, 5), tokenAt(away, 5, 8)]);

    await hurl(actor, 30);
    await until(() => defenceCards().length);
    for (const target of [near, away]) {
      seedRolls([95]);
      await rollDefence(defenceCards().find(message => message.getFlag("eclipsephase", "attackDefence").entries.some(entry => entry.uuid === target.uuid)), target.uuid, "dodge", DODGE);
    }
    await until(() => damageCards().length);
    seedRolls([25]);
    await rollAttackDamage(damageCards()[0]);

    expect(near.system.health.physical.value).toBe(25);
    expect(away.system.health.physical.value).toBe(19);
  });

  test("a token beside a blast is not in it: on a square grid its squares count by their centres, as the blast is drawn, and elsewhere its centre", () => {
    scene([]);
    const area = { kind: "circle", origin: { x: 550, y: 550 }, radius: 10, polygon: { contains: () => true } };
    const beside = { bounds: { x: 1555, y: 500, width: 100, height: 100 } };
    const touching = { bounds: { x: 1520, y: 500, width: 100, height: 100 } };

    expect(blastPosition(beside, area, canvas.grid)).toBeNull();
    expect(blastPosition(touching, area, canvas.grid)).toMatchObject({ distance: 10, nearEdge: true });
    expect(blastPosition(touching, area, { isSquare: false, size: 100, distance: 1 })).toBeNull();
  });

  test("a dodge gets out of a blast within 2 metres of its edge, not further in", () => {
    scene([]);
    const area = { kind: "circle", origin: { x: 550, y: 550 }, radius: 10, polygon: { contains: () => true } };

    expect(blastPosition({ bounds: { x: 1300, y: 500, width: 100, height: 100 } }, area, canvas.grid)).toMatchObject({ distance: 8, nearEdge: true });
    expect(blastPosition({ bounds: { x: 1200, y: 500, width: 100, height: 100 } }, area, canvas.grid)).toMatchObject({ distance: 7, nearEdge: false });
  });

  test("the last grenade thrown takes its stack with it, and its damage is still rolled", async () => {
    const actor = thrower(FRAG);
    await actor.items.get("gren1").update({ "system.quantity": 1 });
    const bo = armoured("Bo", { energy: 0, kinetic: 0 });
    scene([tokenAt(bo, 5, 5)]);

    await hurl(actor, 30);
    await until(() => defenceCards().length);
    seedRolls([95]);
    await rollDefence(defenceCards()[0], bo.uuid, "dodge", DODGE);
    await until(() => damageCards().length);
    seedRolls([20]);
    await rollAttackDamage(damageCards()[0]);

    expect(actor.items.get("gren1")).toBeUndefined();
    expect(bo.system.health.physical.value).toBe(20);
  });

  test("a blast that catches nobody, or that everyone it caught got away from, is cleared; one that leaves smoke stays", async () => {
    const realTimeout = global.setTimeout;
    jest.spyOn(global, "setTimeout").mockImplementation((callback, delay, ...rest) => realTimeout(callback, delay >= 3000 ? 0 : delay, ...rest));
    const bo = armoured("Bo");
    scene([tokenAt(bo, 5, 10)]);
    regions.get = id => regions.find(region => region.id === id);
    canvas.scene.createEmbeddedDocuments = async (type, data) => { data.forEach(entry => regions.push({ ...entry, id: `r${regions.length}`, isOwner: true, getFlag: (scope, key) => entry.flags.eclipsephase[key] })); return data; };
    canvas.scene.deleteEmbeddedDocuments = async (type, ids) => { for (const id of ids) regions.splice(regions.findIndex(region => region.id === id), 1); };

    await hurl(thrower(STUN), 30, { origin: { x: 2550, y: 2550 } });
    await until(() => regions.length === 0);
    expect(regions).toHaveLength(0);

    await hurl(thrower(STUN), 30);
    await until(() => defenceCards().length);
    await takeCover(defenceCards()[0], bo.uuid);
    await until(() => regions.length === 0);
    expect(regions).toHaveLength(0);

    const combat = game.combat;
    game.combat = { started: true };
    try {
      await hurl(thrower(STUN), 30);
      await until(() => defenceCards().length === 2);
      seedRolls([95]);
      await rollDefence(defenceCards().at(-1), bo.uuid, "dodge", DODGE);
      await until(() => damageCards().length);
      seedRolls([5]);
      await rollAttackDamage(damageCards().at(-1));
      await until(() => regions.length === 0);
      expect(regions).toHaveLength(0);
    } finally {
      game.combat = combat;
    }

    await hurl(thrower("Gas_Smoke_tpxWJJNwXCBRgZ45.json"), 30);
    await new Promise(resolve => realTimeout(resolve, 20));
    expect(regions.length).toBeGreaterThan(0);
  });

  test("against a blast someone behind a wall may dodge or stay in cover without a roll, someone in the open only dodges, and the GM may spare the rest", async () => {
    const actor = thrower(STUN);
    const bo = armoured("Bo");
    const cy = armoured("Cy");
    const dee = armoured("Dee");
    scene([tokenAt(bo, 5, 10), tokenAt(cy, 5, 6), tokenAt(dee, 5, 5)]);

    const card = await hurl(actor, 30);
    await until(() => defenceCards().length === 2);
    const cardFor = target => defenceCards().find(message => message.getFlag("eclipsephase", "attackDefence").entries.some(entry => entry.uuid === target.uuid));
    expect(cardFor(bo).content).toContain(`data-action="defenceCover" data-target-uuid="${bo.uuid}"`);
    expect(cardFor(cy).content).not.toContain("data-action=\"defenceCover\"");
    expect(cardFor(cy).content).toContain('data-action="defenceSpare"');
    expect(await takeCover(cardFor(cy), cy.uuid)).toBe(false);

    expect(await takeCover(cardFor(bo), bo.uuid)).toBe(true);
    seedRolls([95]);
    await rollDefence(cardFor(dee), dee.uuid, "dodge", DODGE);
    expect(await spareRemaining(cardFor(cy))).toBe(1);
    await until(() => card.getFlag("eclipsephase", "taskCard").targets.every(target => target.outcome));

    expect(Object.fromEntries(card.getFlag("eclipsephase", "taskCard").targets.map(target => [target.name, target.outcome]))).toEqual({ Bo: "none", Cy: "none", Dee: "hit" });
    const covers = defenceCards().flatMap(message => message.getFlag("eclipsephase", "attackDefence").entries.map(entry => [entry.name, entry.cover || null]));
    expect(Object.fromEntries(covers)).toEqual({ Bo: "inCover", Cy: "spared", Dee: null });
  });

  test("a scatter turns 3.6 degrees a point of the d100 clockwise from the line of the throw, and goes a d10 metres, doubled for each superior failure", () => {
    const east = 0;
    const turn = direction => Math.round(scatterOffset(direction, 4, 0, east).angle * 180 / Math.PI);

    expect([turn(100), turn(25), turn(50), turn(75), turn(37)]).toEqual([0, 90, 180, 270, 133]);
    expect([scatterOffset(1, 4, 0, east).distance, scatterOffset(1, 4, 1, east).distance, scatterOffset(1, 4, 2, east).distance]).toEqual([4, 8, 16]);
    const failed = value => superiorResults(rollCalc(value, 10), value);
    expect([failed(70), failed(66), failed(34), failed(33), failed(99)]).toEqual([0, 1, 1, 2, 0]);
    expect([scatterSide(0), scatterSide(90), scatterSide(180), scatterSide(270)]).toEqual(["ep2e.chat.attack.scatterAhead", 'ep2e.chat.attack.scatterRight {"degrees":90}', "ep2e.chat.attack.scatterBack", 'ep2e.chat.attack.scatterLeft {"degrees":90}']);
  });

  test("a throw that missed offers to scatter: it lands where the dice send it, the area it was aimed at turns grey, the pool can no longer change it, and it deals its plain damage", async () => {
    const actor = thrower(FRAG);
    const bo = armoured("Bo", { energy: 0, kinetic: 0 });
    scene([tokenAt(bo, 5, 8)]);

    const card = await hurl(actor, 70);
    expect(regions).toHaveLength(0);
    expect(card.content).toContain('data-action="blastScatter"');

    await scatterBlast(card, { rollDice: async () => ({ direction: 100, metres: 3 }) });
    await until(() => defenceCards().length);

    expect(regions.map(region => region.flags.eclipsephase.area.part).sort()).toEqual(["open", "shadow", "spent"]);
    expect(regions.find(region => region.flags.eclipsephase.area.part === "open").flags.eclipsephase.area.origin).toEqual({ x: 850, y: 550 });
    expect(card.content).toContain("ep2e.chat.attack.scattered");
    expect(card.content).not.toContain('data-action="blastScatter"');
    expect(card.getFlag("eclipsephase", "taskCard").targets.map(target => [target.name, Math.floor(target.distance)])).toEqual([["Bo", 0]]);
    expect(await scatterBlast(card, { rollDice: async () => ({ direction: 1, metres: 1 }) })).toBeNull();

    seedRolls([95]);
    await rollDefence(defenceCards()[0], bo.uuid, "dodge", DODGE);
    await until(() => damageCards().length);
    seedRolls([20]);
    await rollAttackDamage(damageCards()[0]);
    expect(bo.system.health.physical.value).toBe(20);
  });

  test("a grenade set to go off later scatters even on a hit; one on impact goes off where it hit", async () => {
    const actor = thrower(STUN);
    scene([]);

    const delayed = await hurl(actor, 30, { trigger: "timer" });
    expect(regions).toHaveLength(0);
    expect(delayed.content).toContain('data-action="blastScatter"');

    const impact = await hurl(actor, 30);
    expect(impact.content).not.toContain('data-action="blastScatter"');
    expect(regions.length).toBeGreaterThan(0);
  });

  test("a seeker missile loaded in a launcher is fired as a blast: its size adds to its damage and to how far a centred blast reaches", async () => {
    const actor = armed("Seeker_Pistol_gmwT5X2MW70ywgS2.json");
    const frag = loadPackItem("ammo/TMP_Frag_k6RLHDnQl1ZYNpG0.json");
    await actor.items.get("gun1").update({ "system.ammoSelected": { ...actor.items.get("gun1").system.ammoSelected, name: "TMP Frag", dvModifier: { ...frag.system.dv }, traits: frag.system.traits, armorused: "kinetic", area: munitionArea({ ...frag.system, size: "standard" }) } });
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");

    expect(weapon.blast).toMatchObject({ kind: "centered", reduction: 2, maxDamage: 46, damage: "+1d10" });
    expect(formulaMax(weapon.weaponDamage)).toBe(36);
    const attack = detectWeaponAttack({ rolledFrom: "rangedWeapon", weapon, options: { placedArea: JSON.stringify({ origin: { x: 1, y: 1 } }) } });
    expect(attack).toMatchObject({ targets: ANY_TARGETS, area: true, blast: { kind: "centered", radius: 23, origin: { x: 1, y: 1 } }, payload: { armorUsed: "kinetic" } });
    expect(attackPicking({ rolledFrom: "rangedWeapon", actor, weapon }).label()).toBe("ep2e.roll.dialog.throw.place");

    const damage = await weaponDamage({ actorUuid: actor.uuid, rolledFrom: "rangedWeapon", item: { weaponId: "gun1", weaponMode: "1" }, options: { attackMode: "single", range: "range" } }, 3);
    expect(damage.roll.formula).toContain("1d10");
    expect(damage.roll.formula.match(/d10/g)).toHaveLength(2);
  });

  test("one card serves one target and many alike: each under its name with its own choices and note, and the choices for the rest below; behind walls it says so", () => {
    const attack = { weaponName: "Frag", defence: "ranged", area: true };
    const entry = (name, more = {}) => ({ uuid: `Actor.${name}`, name, outcome: null, distance: 3, ...more });
    let markup = "";
    const realRender = foundry.applications.handlebars.renderTemplate;
    foundry.applications.handlebars.renderTemplate = (path, view) => { markup = view; return ""; };
    try {
      renderDefenceCard({ attack, entries: [entry("Bo", { shadow: true }), entry("Cy", { shadow: true })] });
      expect(markup.headline).toContain("ep2e.chat.defence.headlineCover");
      expect(markup.entries.map(view => view.pair.map(button => button.cls))).toEqual([["defenceRoll", "defenceCover"], ["defenceRoll", "defenceCover"]]);
      expect(markup.controls.map(button => [button.cls, button.primary, button.gm])).toEqual([["defenceSpare", false, true], ["defenceSoakRest", false, false], ["defenceRollAll", true, false]]);

      renderDefenceCard({ attack: { ...attack, area: false }, entries: [entry("Bo"), entry("Cy")] });
      expect(markup.entries.map(view => view.pair.map(button => button.label))).toEqual([["ep2e.chat.defence.dodge"], ["ep2e.chat.defence.dodge"]]);

      renderDefenceCard({ attack: { ...attack, area: false }, entries: [entry("Ana")] });
      expect(markup.headline).toContain("ep2e.chat.defence.headline");
      expect(markup.entries[0].pair.map(button => button.cls)).toEqual(["defenceRoll"]);
      expect(markup.controls.map(button => button.cls)).toEqual(["defenceYield"]);
    } finally {
      foundry.applications.handlebars.renderTemplate = realRender;
    }
  });

  test("the defence card says how far from the centre each target stands and whether at the edge; behind a wall the headline says so instead", () => {
    expect(blastNote({ distance: 3.6, nearEdge: false, shadow: false })).toBe('ep2e.chat.defence.blastDistance {"distance":3}');
    expect(blastNote({ distance: 9.5, nearEdge: true, shadow: false })).toContain("ep2e.chat.defence.blastEdge");
    expect(blastNote({ distance: 2, nearEdge: true, shadow: true })).toBe('ep2e.chat.defence.blastDistance {"distance":2}');
    expect(blastNote({})).toBe("");
  });

  test("a grenade without a blast is thrown at one picked target like a shot; one without damage still blasts but strikes nobody", () => {
    const heap = thrower(FRAG);
    heap.items.get("gren1").system.area = { kind: "none", radius: null, reduction: null };
    const smoke = thrower("Gas_Smoke_tpxWJJNwXCBRgZ45.json");
    const heapAttack = detectThrow({ rolledFrom: "grenade", weapon: grenadePreparation(heap, "gren1"), options: {} });
    const smokeAttack = detectThrow({ rolledFrom: "grenade", weapon: grenadePreparation(smoke, "gren1"), options: { placedArea: JSON.stringify({ origin: { x: 1, y: 1 } }) } });

    expect(heapAttack).toMatchObject({ targets: 1, area: false, payload: { armorUsed: "kinetic" } });
    expect(heapAttack.blast).toBeUndefined();
    expect(smokeAttack).toMatchObject({ targets: ANY_TARGETS, area: true, blast: { kind: "uniform", radius: 10, harmless: true, origin: { x: 1, y: 1 } } });
    expect(attackPicking({ rolledFrom: "grenade", actor: heap, weapon: grenadePreparation(heap, "gren1") }).area).toBeUndefined();
    expect(attackPicking({ rolledFrom: "grenade", actor: smoke, weapon: grenadePreparation(smoke, "gren1") }).label()).toBe("ep2e.roll.dialog.throw.place");
  });

  describe("set to go off later (Core p.212)", () => {
    /**
     * Turns the stand-in scene's Regions into documents that can be read, updated and deleted, as
     * the armed explosives need.
     * @returns {void}
     */
    function documentRegions() {
      const wrap = entry => {
        const region = { ...entry, id: `r${regions.length}`, isOwner: true, getFlag: (scope, key) => region.flags.eclipsephase[key], update: async change => { for (const [path, value] of Object.entries(change)) foundry.utils.setProperty(region, path, value); return region; } };
        return region;
      };
      regions.get = id => regions.find(region => region.id === id);
      canvas.scene.createEmbeddedDocuments = async (type, data) => { data.forEach(entry => regions.push(wrap(entry))); return data; };
      canvas.scene.deleteEmbeddedDocuments = async (type, ids) => { for (const id of ids) regions.splice(regions.findIndex(region => region.id === id), 1); };
      game.scenes.get = id => (id === canvas.scene.id ? canvas.scene : undefined);
    }

    /**
     * Throws and scatters a grenade with a delayed trigger, so that it lies armed.
     * @param {Actor} actor - The thrower
     * @param {Object} options - The dialog's values
     * @returns {Promise<Object>} The attack card
     */
    async function lay(actor, options) {
      const card = await hurl(actor, 30, options);
      await scatterBlast(card, { rollDice: async () => ({ direction: 100, metres: 1 }) });
      return card;
    }

    const parts = () => regions.map(region => region.flags.eclipsephase.area.part).sort();

    beforeEach(() => {
      game.user.isActiveGM = true;
    });

    afterEach(() => {
      delete game.user.isActiveGM;
      game.time.worldTime = 0;
    });

    test("a timer runs whole action turns of three seconds, at least one", () => {
      expect([timerSpan(2, "rounds"), timerSpan(10, "seconds"), timerSpan(1, "minutes"), timerSpan(0, "rounds")]).toEqual([
        { rounds: 2, seconds: 6 }, { rounds: 4, seconds: 10 }, { rounds: 20, seconds: 60 }, { rounds: 1, seconds: 3 }
      ]);
    });

    test("it lies armed where it came down: a mark only its thrower's owners and the GM see, and no blast until it goes off", async () => {
      const actor = thrower(FRAG);
      scene([tokenAt(armoured("Bo"), 5, 6)]);
      documentRegions();

      const card = await lay(actor, { trigger: "signal" });

      expect(parts()).toEqual(["marker"]);
      expect(regions[0]).toMatchObject({ visibility: CONST.REGION_VISIBILITY.OBSERVER, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } });
      expect(defenceCards()).toHaveLength(0);
      expect(card.content).toContain("ep2e.chat.attack.armedSignal");
      expect(card.content).toContain('data-action="armedDetonate"');
      expect(card.content).not.toContain('data-action="blastScatter"');
      expect(armedExplosives(actor, [canvas.scene])).toEqual([expect.objectContaining({ messageId: card.id, name: "Tactical Multipurpose (Frag)", here: true })]);
    });

    test("whether other players see an armed explosive follows Show Traps: all, players' only, or none - its owners and the GM always do", async () => {
      const levels = CONST.DOCUMENT_OWNERSHIP_LEVELS;
      const player = thrower(FRAG);
      Object.defineProperty(player, "hasPlayerOwner", { value: true });
      const npc = armoured("Grunt");
      const seen = (actor, show) => {
        setSetting("eclipsephase", "showTraps", show);
        return trapOwnership(actor).default;
      };

      expect([seen(player, "all"), seen(player, "players"), seen(player, "none")]).toEqual([levels.OBSERVER, levels.OBSERVER, levels.NONE]);
      expect([seen(npc, "all"), seen(npc, "players"), seen(npc, "none")]).toEqual([levels.OBSERVER, levels.NONE, levels.NONE]);
    });

    test("hovering an armed explosive tells whose it is - '(You)' for a player's own - and how long until it goes off, which also stands as a number beside its icon", () => {
      const actor = thrower(FRAG);
      game.time.worldTime = 100;
      const flag = trigger => ({ trigger, actorUuid: actor.uuid, at: 130 });
      const user = game.user.isGM;

      expect(armedIcon(flag("timer"), null, null)).toEqual({ icon: "fa-clock", count: "30s", text: 'ep2e.chat.attack.armedTimer {"name":"Thrower","time":"ep2e.chat.attack.countdownSeconds {\\"count\\":30}"}' });
      expect(armedCountdown({ combatId: "fight", round: 5 }, { round: 3 })).toBe('ep2e.chat.attack.countdownTurns {"count":2}');
      expect(armedCountdown({ combatId: "fight", round: 5 }, { round: 3 }, true)).toBe("2");
      expect(armedCountdown({ at: 400 }, null, true)).toBe("5m");
      expect(armedIcon(flag("proximity"), { at: 130, live: false }, null)).toMatchObject({ icon: "fa-clock", count: "30s" });
      expect(armedIcon(flag("proximity"), { live: true }, null)).toMatchObject({ icon: "fa-satellite-dish" });
      expect(armedIcon(flag("signal"), null, null).count).toBeUndefined();
      game.user.isGM = false;
      try {
        expect(armedIcon(flag("signal"), null, null)).toEqual({ icon: "fa-tower-broadcast", text: 'ep2e.chat.attack.armedBy {"name":"ep2e.chat.attack.armedYours {\\"name\\":\\"Thrower\\"}"}' });
      } finally {
        game.user.isGM = user;
      }
    });

    test("once a blast went off, its attack card leaves naming whom it caught to the cards that follow", async () => {
      scene([tokenAt(armoured("Bo"), 5, 5)]);
      const card = await hurl(thrower(STUN), 30);
      await until(() => defenceCards().length);

      expect(card.content).not.toContain("ep-attack-targets");
      expect(card.getFlag("eclipsephase", "taskCard").targets.map(target => target.name)).toEqual(["Bo"]);
    });

    test("on a square grid it lies in the middle of the square it came down in, never across several", async () => {
      scene([]);
      documentRegions();
      const card = await hurl(thrower(FRAG), 30, { trigger: "signal", origin: { x: 560, y: 520 } });
      await scatterBlast(card, { rollDice: async () => ({ direction: 100, metres: 1 }) });

      expect(regions[0].flags.eclipsephase.area.point).toEqual({ x: 650, y: 550 });
      expect(regions[0].shapes).toEqual([{ type: "rectangle", x: 600, y: 500, width: 100, height: 100 }]);
    });

    test("on a hex grid it lies in its hexagon, the mark filling it and its icon resting on top of it", () => {
      const hex = [[0, -58], [50, -29], [50, 29], [0, 58], [-50, 29], [-50, -29]];
      global.canvas = { grid: { isSquare: false, isHexagonal: true, size: 100, getOffset: ({ x, y }) => ({ i: Math.round(y / 100), j: Math.round(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getVertices: ({ i, j }) => hex.map(([x, y]) => ({ x: j * 100 + x, y: i * 100 + y })) }, dimensions: { distancePixels: 100 } };

      expect(cellCentre({ x: 230, y: 180 })).toEqual({ x: 200, y: 200 });
      expect(spotShapes({ x: 230, y: 180 })).toEqual([{ type: "polygon", points: [200, 142, 250, 171, 250, 229, 200, 258, 150, 229, 150, 171] }]);
      expect(spotTop({ x: 200, y: 200 })).toBe(142);
      expect(wholeShapes({ kind: "circle", origin: { x: 200, y: 200 }, radius: 1 })).toHaveLength(3);
    });

    test("on a hex grid a blast is drawn in whole hexagons, red in the open and yellow behind walls, and a token counts by the hexagons it stands on", async () => {
      const hex = [[0, -58], [50, -29], [50, 29], [0, 58], [-50, 29], [-50, -29]];
      const created = [];
      global.canvas = {
        grid: { isSquare: false, isHexagonal: true, size: 100, getOffset: ({ x, y }) => ({ i: Math.round(y / 100), j: Math.round(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getVertices: ({ i, j }) => hex.map(([x, y]) => ({ x: j * 100 + x, y: i * 100 + y })) },
        dimensions: { distancePixels: 100 }, level: null,
        scene: { id: "scene1", createEmbeddedDocuments: async (type, data) => { created.push(...data); return data; } }
      };
      CONFIG.Region = { documentClass: { canUserCreate: () => true } };
      global.CONST.REGION_VISIBILITY = { ALWAYS: 2 };
      const area = { kind: "circle", origin: { x: 500, y: 500 }, radius: 1, polygon: { contains: x => x < 550 } };

      await createShadowedArea(area, { name: "Blast", flags: { attackId: "a1" } });

      expect(created.map(region => [region.flags.eclipsephase.area.part, region.shapes.length, region.shapes.every(shape => shape.type === "polygon")])).toEqual([["open", 3, true], ["shadow", 1, true]]);
      expect(created[1].flags.eclipsephase.area.cells).toEqual(["5,6"]);
      const token = { bounds: { x: 560, y: 450, width: 100, height: 100 }, document: { getOccupiedGridSpaceOffsets: () => [{ i: 5, j: 6 }] } };
      expect(blastPosition(token, area, canvas.grid)).toMatchObject({ distance: 1, nearEdge: true, shadow: true });
      expect(blastPosition({ ...token, document: { getOccupiedGridSpaceOffsets: () => [{ i: 5, j: 7 }] } }, area, canvas.grid)).toBeNull();
    });

    test("a signal sets it off when its owner chooses, once; one defused never goes off", async () => {
      const actor = thrower(FRAG);
      const bo = armoured("Bo");
      scene([tokenAt(bo, 5, 6)]);
      documentRegions();

      const card = await lay(actor, { trigger: "signal" });
      await detonateArmed(card);
      await until(() => defenceCards().length);
      expect(parts()).toEqual(["open", "shadow", "spent"]);
      expect(defenceCards()[0].getFlag("eclipsephase", "attackDefence").entries[0].uuid).toBe(bo.uuid);
      expect(await detonateArmed(card)).toBeNull();

      const second = await lay(thrower(FRAG), { trigger: "signal" });
      expect(await defuseArmed(second)).toBe(true);
      expect(await detonateArmed(second)).toBeNull();
      expect(second.content).toContain("ep2e.chat.attack.defusedNote");
    });

    test("a timer in combat goes off at the end of its thrower's turn in the round it was set for", async () => {
      const actor = thrower(FRAG);
      scene([]);
      documentRegions();
      const combatants = new Map([["c1", { actor }], ["c2", { actor: armoured("Other") }]]);
      const combat = { id: "fight", started: true, round: 2, scene: null, combatants };
      combatants[Symbol.iterator] = function* () { yield* combatants.values(); };
      const previous = game.combat;
      game.combat = combat;
      try {
        await lay(actor, { trigger: "timer", timerValue: 1, timerUnit: "rounds" });
        expect(regions[0].flags.eclipsephase.area).toMatchObject({ part: "marker", combatId: "fight", round: 3 });

        await tickArmed({ combat, prior: { round: 2, combatantId: "c1" } });
        await tickArmed({ combat: { ...combat, round: 3 }, prior: { round: 3, combatantId: "c2" } });
        expect(parts()).toEqual(["marker"]);

        await tickArmed({ combat: { ...combat, round: 3 }, prior: { round: 3, combatantId: "c1" } });
        expect(parts()).not.toContain("marker");
        expect(parts()).toContain("spent");
      } finally {
        game.combat = previous;
      }
    });

    test("a timer outside combat goes off on the world clock, and one a combat counted down keeps running when the combat ends", async () => {
      const actor = thrower(FRAG);
      scene([]);
      documentRegions();

      await lay(actor, { trigger: "timer", timerValue: 1, timerUnit: "minutes" });
      game.time.worldTime = 59;
      await tickArmed();
      expect(parts()).toEqual(["marker"]);
      game.time.worldTime = 60;
      await tickArmed();
      expect(parts()).not.toContain("marker");

      regions.length = 0;
      const combat = { id: "fight", started: true, round: 4, scene: null, combatants: new Map() };
      regions.push({ id: "m1", flags: { eclipsephase: { area: { armed: true, part: "marker", trigger: "timer", combatId: "fight", round: 6, messageId: "none" } } }, getFlag(scope, key) { return this.flags.eclipsephase[key]; }, async update(change) { for (const [path, value] of Object.entries(change)) foundry.utils.setProperty(this, path, value); } });
      await armedAfterCombat(combat);
      expect(regions[0].flags.eclipsephase.area).toMatchObject({ combatId: null, at: 60 + 3 * 3 });
    });

    test("a proximity trigger's sensor reaches as far as set, at most 3 m, and is live - in the target colour - only after three action turns", async () => {
      const actor = thrower(FRAG);
      scene([]);
      documentRegions();

      await lay(actor, { trigger: "proximity", proximityRadius: 9 });
      const sensor = regions.find(region => region.flags.eclipsephase.area.part === "sensor");
      expect(sensor.flags.eclipsephase.area).toMatchObject({ live: false, at: 9 });
      expect(sensor.behaviors).toEqual([expect.objectContaining({ type: PROXIMITY_BEHAVIOR })]);
      expect(sensor.color).not.toBe("#4098d6");
      const covered = sensor.shapes.reduce((sum, shape) => sum + shape.width * shape.height, 0) / 10000;
      expect(covered).toBe(29);

      game.time.worldTime = 9;
      await tickArmed();
      expect(sensor).toMatchObject({ color: "#4098d6", flags: { eclipsephase: { area: { live: true } } } });
    });
  });
});

describe("a munition's payload (Core p.211-212)", () => {
  /**
   * A drug to load as a payload, findable by its uuid.
   * @returns {Item} Aggro, from the drugs compendium
   */
  function aggro() {
    const data = loadPackItem("drugs-and-toxins/Aggro_jo3GAYGK409hcV16.json");
    const drug = makeItem({ ...data, _id: "aggro1" });
    global.__ep.uuidRegistry.set(drug.uuid, drug);
    return drug;
  }

  /**
   * A shooter whose weapon is loaded with a compendium round carrying a payload.
   * @param {String} round - The round's source file in the ammunition compendium
   * @param {Item} drug - The payload
   * @returns {Actor} The shooter
   */
  function loaded(round, drug) {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const ammo = loadPackItem(`ammo/${round}`);
    actor.items.get("gun1").update({ "system.ammoSelected": { ...actor.items.get("gun1").system.ammoSelected, name: ammo.name, traits: ammo.system.traits, dvModifier: { d10: 0, d6: 0, bonus: 0 }, payload: { ...ammo.system.payload, loaded: [{ uuid: drug.uuid, name: drug.name }] } } });
    return actor;
  }

  test("a damaging munition releases its dose once damage gets through, one that deals none on striking, and a gas only from its cloud", () => {
    const payload = vector => ({ enabled: true, vector, loaded: [{ uuid: "Item.x", name: "Grin" }] });

    expect(munitionDose(payload("injection"), true)).toEqual({ uuid: "Item.x", name: "Grin", vector: "injection", when: "dealt" });
    expect(munitionDose(payload("dermal"), false)).toMatchObject({ when: "struck" });
    expect(munitionDose(payload("inhalation"), false)).toBeNull();
    expect(munitionDose({ enabled: true, vector: "dermal", loaded: [] }, false)).toBeNull();
    expect(munitionDose({ ...payload("dermal"), enabled: false }, false)).toBeNull();
  });

  test("a capsule round deals half damage and gives its dose only when damage gets through the armour", async () => {
    const drug = aggro();
    const shooter = loaded("Capsule__Kinetic__aORsGLyx5SB8Rd86.json", drug);
    const soft = armoured("Soft", { energy: 0, kinetic: 0 });
    const hard = armoured("Hard", { energy: 30, kinetic: 30 });

    for (const target of [soft, hard]) {
      const card = await attack(shooter, "rangedWeapon", 30);
      expect(card.getFlag("eclipsephase", "roll").targetedAttack.dose).toMatchObject({ uuid: drug.uuid, when: "dealt" });
      await applyTargetedAttack(card, [target]);
      const named = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
      expect(named.getFlag("eclipsephase", "attackDefence").attack.effectInfo).toEqual({ label: "ep2e.chat.defence.payloadLabel", text: "Aggro", uuid: drug.uuid });
      expect(named.content).toContain(`class="ep-effect-info" data-uuid="${drug.uuid}"`);
      await defend(target, 95);
      await until(() => damageCards().length);
      seedRolls([8]);
      await rollAttackDamage(damageCards().at(-1));
      createdMessages.length = 0;
    }

    expect(activeDoseFor(soft, "Aggro")).toBeTruthy();
    expect(activeDoseFor(hard, "Aggro")).toBeFalsy();
  });

  test("a splash grenade deals no damage, gives its whole dose to someone who dodges but stays inside it, and is cleared once all have defended", async () => {
    const drug = aggro();
    const grenade = { ...loadPackItem("grenades/Splash_eXXBBl2NCEnduzOu.json"), _id: "gren1" };
    grenade.system = { ...grenade.system, active: true, quantity: 2, payload: { ...grenade.system.payload, loaded: [{ uuid: drug.uuid, name: drug.name }] } };
    const actor = makeActor({ type: "character", name: "Thrower", system: { aptitudes: { som: { value: 15 } } }, items: [grenade] });
    const middle = armoured("Middle");
    const regions = [];
    regions.get = id => regions.find(region => region.id === id);
    const grid = { isSquare: true, size: 100, distance: 1, getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }) };
    global.canvas = { ready: true, grid, level: null, dimensions: { distancePixels: 100 }, tokens: { placeables: [{ actor: middle, bounds: { x: 600, y: 500, width: 100, height: 100 } }] }, scene: { id: "scene1", regions, createEmbeddedDocuments: async (type, data) => { data.forEach(entry => regions.push({ ...entry, id: `r${regions.length}`, isOwner: true, getFlag: (scope, key) => entry.flags.eclipsephase[key] })); return data; }, deleteEmbeddedDocuments: async (type, ids) => { for (const id of ids) regions.splice(regions.findIndex(region => region.id === id), 1); } } };
    CONFIG.Canvas = { ...(CONFIG.Canvas ?? {}), polygonBackends: { move: { create: () => ({ points: [0, 0, 900, 0, 900, 900], contains: () => true }), testCollision: () => null } } };
    CONFIG.Region = { documentClass: { canUserCreate: () => true } };
    global.CONST.REGION_VISIBILITY = { ALWAYS: 2 };
    try {
      seedRolls([30]);
      await RollCheck({ type: "skill", key: "athletics", name: "athletics", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin: { x: 550, y: 550 }, radius: 0 }) } }, grenadePreparation(actor, "gren1"), "grenade");
      const defence = () => createdMessages.find(message => message.getFlag?.("eclipsephase", "attackDefence"));
      await until(() => defence());
      seedRolls([4]);
      await rollDefence(defence(), middle.uuid, "dodge", DODGE);
      await until(() => defence().getFlag("eclipsephase", "attackDefence").entries[0].outcome && regions.length === 0);

      expect(defence().getFlag("eclipsephase", "attackDefence").entries[0].outcome).toBe("half");
      await until(() => activeDoseFor(middle, "Aggro"));
      expect(activeDoseFor(middle, "Aggro")).toBeTruthy();
      expect(regions).toHaveLength(0);
      expect(damageCards()).toHaveLength(0);
    } finally {
      delete global.canvas;
    }
  });

  test("a splash round deals no damage but gives its dose to the target it strikes, and none to one who gets away", async () => {
    const drug = aggro();
    const shooter = loaded("Splash__Kinetic__tNGDHyC0egGw6dsL.json", drug);
    const struck = armoured("Struck");
    const dodger = armoured("Dodger");

    for (const [target, aim, die] of [[struck, 30, 95], [dodger, 5, 8]]) {
      const card = await attack(shooter, "rangedWeapon", aim);
      expect(card.getFlag("eclipsephase", "roll").targetedAttack).toMatchObject({ noDamage: true, dose: { when: "struck" } });
      await applyTargetedAttack(card, [target]);
      await defend(target, die);
      await until(() => card.getFlag("eclipsephase", "taskCard").targets[0].outcome);
    }
    await until(() => activeDoseFor(struck, "Aggro"));

    expect(activeDoseFor(struck, "Aggro")).toBeTruthy();
    expect(activeDoseFor(dodger, "Aggro")).toBeFalsy();
    expect(damageCards()).toHaveLength(0);
  });

  test("a payload's name shows wherever its munition is listed, or that none is loaded", () => {
    expect(loadedPayloadName({ enabled: true, loaded: [{ name: "Aggro" }] })).toBe("Aggro");
    expect(loadedPayloadName({ enabled: true, loaded: [] })).toBe("ep2e.roll.dialog.throw.noPayload");
    expect(loadedPayloadName({ enabled: false, loaded: [{ name: "Aggro" }] })).toBeNull();
  });
});

describe("taking a hit without a roll", () => {
  test("a target alone on its defence card may soak the damage: the attack lands without a roll", async () => {
    const target = armoured("Bo");
    const card = await attack(armed("Medium_Pistol_yWrFfONiXTuWWPpz.json"), "rangedWeapon", 30);
    await applyTargetedAttack(card, [target]);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);

    expect(defence.content).toContain("ep2e.chat.defence.soak");
    expect(defence.content).not.toContain('data-action="defenceSpare"');
    expect(await soakRemaining(defence)).toBe(1);
    await until(() => damageCards().length);
    expect(card.getFlag("eclipsephase", "taskCard").targets[0].outcome).toBe("hit");
  });

  test("a card with several targets offers, below their own choices, to resolve the rest without a roll, to soak the rest, and to dodge the rest last", async () => {
    const bo = armoured("Bo");
    const cy = armoured("Cy");
    const actor = armed("Assault_Rifle_2gtjv5LMnBnWEPBb.json");
    await actor.items.get("gun1").update({ "system.ammoMin": 60, "system.ammoMax": 60 });
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "burstTargets", range: "range" } }, weapon, "rangedWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1);
    await applyTargetedAttack(card, [bo, cy]);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    const order = ["defenceSpare", "defenceSoakRest", "defenceRollAll"].map(action => defence.content.indexOf(`data-action="${action}"`));

    expect(order.every(index => index > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(defence.content).not.toContain("ep2e.chat.defence.soak<");
    expect(await soakRemaining(defence)).toBe(2);
  });
});
describe("the ranged dialog's attacker and defender modifiers", () => {
  test("an attacker in cover, a hidden defender and impaired sight each change the roll", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, coverAttacker: true, hiddenDefender: true, visualImpairment: "major" } }, weapon, "rangedWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1);
    const modifiers = card.getFlag("eclipsephase", "taskCard").data.modifiers.map(modifier => [modifier.text, Number(modifier.value)]);

    expect(modifiers).toEqual(expect.arrayContaining([["ep2e.roll.announce.combat.ranged.coverAttacker", -10], ["ep2e.roll.announce.combat.ranged.defHidden", -30], ["ep2e.roll.announce.combat.ranged.visImpMaj", -20]]));
  });
});

describe("clouds of gas and smoke (Core p.212)", () => {
  let regions;
  let lights;

  /**
   * A scene of 100-pixel squares a metre each, whose Regions and lights can be read, updated and
   * removed, and where the GM may create both.
   * @param {Object[]} tokens - The tokens on it
   * @returns {void}
   */
  function cloudScene(tokens) {
    regions = [];
    lights = [];
    const grid = { isSquare: true, size: 100, distance: 1, getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getVertices: ({ i, j }) => [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x: j * 100 + x, y: i * 100 + y })) };
    const wrap = entry => {
      const region = { ...entry, id: `r${regions.length}`, isOwner: true, getFlag: (scope, key) => region.flags.eclipsephase[key], update: async change => { for (const [path, value] of Object.entries(change)) foundry.utils.setProperty(region, path, value); return region; }, testPoint: ({ x, y }) => region.shapes.some(shape => x >= shape.x && x < shape.x + shape.width && y >= shape.y && y < shape.y + shape.height) };
      return region;
    };
    regions.get = id => regions.find(region => region.id === id);
    const scene = {
      id: "scene1", regions, lights,
      createEmbeddedDocuments: async (type, data) => { if (type === "AmbientLight") lights.push(...data.map((entry, index) => ({ ...entry, id: `l${index}`, getFlag: (scope, key) => entry.flags.eclipsephase[key] }))); else data.forEach(entry => regions.push(wrap(entry))); return data; },
      deleteEmbeddedDocuments: async (type, ids) => { const list = type === "AmbientLight" ? lights : regions; for (const id of ids) list.splice(list.findIndex(entry => entry.id === id), 1); }
    };
    global.canvas = { ready: true, grid, level: null, dimensions: { distancePixels: 100 }, tokens: { placeables: tokens }, scene };
    CONFIG.Canvas = { ...(CONFIG.Canvas ?? {}), polygonBackends: { move: { create: () => ({ points: [0, 0, 2000, 0, 2000, 2000], contains: () => true }), testCollision: () => null } } };
    CONFIG.Region = { documentClass: { canUserCreate: () => true } };
    CONFIG.AmbientLight = { documentClass: { canUserCreate: () => true } };
    global.CONST.REGION_VISIBILITY = { LAYER: 0, ALWAYS: 2 };
  }

  /**
   * Throws the Gas/Smoke grenade from the compendium, as gas when a drug is loaded into it.
   * @param {Item} [drug] - The inhaled payload
   * @param {Object} [color] - The grenade's cloud colour
   * @param {Boolean} [enabled] - Whether its payload is switched on
   * @returns {Promise<Object>} The attack card
   */
  async function release(drug = null, color = undefined, enabled = true) {
    const grenade = { ...loadPackItem("grenades/Gas_Smoke_tpxWJJNwXCBRgZ45.json"), _id: "gren1" };
    grenade.system = { ...grenade.system, active: true, quantity: 2, ...(color ? { cloudColor: color } : {}), payload: { ...grenade.system.payload, enabled, loaded: drug ? [{ uuid: drug.uuid, name: drug.name }] : [] } };
    const actor = makeActor({ type: "character", name: "Thrower", system: { aptitudes: { som: { value: 15 } } }, items: [grenade] });
    seedRolls([30]);
    await RollCheck({ type: "skill", key: "athletics", name: "athletics", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, trigger: "impact", placedArea: JSON.stringify({ kind: "circle", origin: { x: 550, y: 550 }, radius: 0 }) } }, grenadePreparation(actor, "gren1"), "grenade");
    return createdMessages.filter(message => message.getFlag?.("eclipsephase", "taskCard")).at(-1);
  }

  /**
   * A drug to breathe in, findable by its uuid.
   * @returns {Item} Aggro
   */
  function inhaled() {
    const drug = makeItem({ ...loadPackItem("drugs-and-toxins/Aggro_jo3GAYGK409hcV16.json"), _id: "aggro2" });
    global.__ep.uuidRegistry.set(drug.uuid, drug);
    return drug;
  }

  beforeEach(() => { game.user.isActiveGM = true; });
  afterEach(() => { delete global.canvas; delete game.user.isActiveGM; game.time.worldTime = 0; });

  test("smoke lies for 3 minutes under a swirling fog without colour, strikes nobody, and goes when its time is up", async () => {
    cloudScene([{ actor: armoured("Bo"), bounds: { x: 500, y: 500, width: 100, height: 100 } }]);
    const card = await release();
    await until(() => lights.length);

    expect(regions.map(region => region.flags.eclipsephase.area)).toEqual([expect.objectContaining({ cloud: "smoke", at: 180 })]);
    expect(lights).toEqual([expect.objectContaining({ x: 550, y: 550, config: { dim: 10, bright: 0, color: null, coloration: 9, luminosity: 0, animation: { type: "fog", speed: 3, intensity: 8 } } })]);
    expect(createdMessages.some(message => message.getFlag?.("eclipsephase", "attackDefence"))).toBe(false);
    expect(card.content).toContain("ep2e.chat.attack.smokeNote");

    game.time.worldTime = 179;
    await tickArmed();
    expect(regions).toHaveLength(1);
    game.time.worldTime = 180;
    await tickArmed();
    expect([regions.length, lights.length]).toEqual([0, 0]);
  });

  test("gas gives everyone in it its dose without a defence, and anyone who comes in later once, then disperses after 3 action turns", async () => {
    const drug = inhaled();
    const inside = armoured("Inside");
    const later = armoured("Later");
    cloudScene([{ actor: inside, bounds: { x: 500, y: 500, width: 100, height: 100 } }]);
    await release(drug);
    await until(() => activeDoseFor(inside, "Aggro"));

    const cloud = regions[0];
    expect(cloud.flags.eclipsephase.area).toMatchObject({ cloud: "gas", dosed: [inside.uuid], at: 9 });
    expect(cloud.behaviors).toEqual([expect.objectContaining({ type: CLOUD_BEHAVIOR })]);
    await until(() => lights.length);
    expect(lights).toHaveLength(1);
    expect(createdMessages.some(message => message.getFlag?.("eclipsephase", "attackDefence"))).toBe(false);

    expect(await gasReaches(cloud, later)).toBe(true);
    expect(await gasReaches(cloud, later)).toBe(false);
    expect(await gasReaches(cloud, inside)).toBe(false);
    expect(activeDoseFor(later, "Aggro")).toBeTruthy();

    game.time.worldTime = 9;
    await tickArmed();
    expect([regions.length, lights.length]).toEqual([0, 0]);
  });

  test("a cloud whose time is up disperses, and a finished blast clears, while the GM looks at another scene", async () => {
    cloudScene([]);
    await release();
    await until(() => lights.length);
    const scene = canvas.scene;
    await scene.createEmbeddedDocuments("Region", [{ name: "Blast", shapes: [], flags: { eclipsephase: { area: { attackId: "blast1", blast: true } } } }]);
    for (const region of regions) region.parent = scene;
    const realScenes = game.scenes;
    game.scenes = new global.__ep.MockCollection([[scene.id, scene], ["other", { id: "other", regions: [], lights: [] }]]);
    canvas.scene = game.scenes.get("other");
    try {
      expect(await clearBlast({ id: "blast1", blast: {} })).toBe(1);
      game.time.worldTime = 180;
      await tickArmed();
      expect([regions.length, lights.length]).toEqual([0, 0]);
    } finally {
      game.scenes = realScenes;
    }
  });

  test("a proximity sensor of a combat on another scene comes live once that combat's round is reached", async () => {
    cloudScene([]);
    await canvas.scene.createEmbeddedDocuments("Region", [{ name: "Sensor", shapes: [], flags: { eclipsephase: { area: { attackId: "mine1", armed: true, part: "sensor", combatId: "c1", round: 2, live: false } } } }]);
    const realCombats = game.combats;
    game.combats = new global.__ep.MockCollection([["c1", { id: "c1", started: true, round: 2 }]]);
    try {
      await tickArmed();
      expect(regions[0].flags.eclipsephase.area.live).toBe(true);
    } finally {
      game.combats = realCombats;
    }
  });

  test("a munition whose payload is switched off forms no cloud", async () => {
    cloudScene([]);
    const card = await release(null, undefined, false);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(card.getFlag("eclipsephase", "roll")?.targetedAttack?.blast?.cloud ?? null).toBeNull();
    expect(regions.filter(region => region.flags.eclipsephase.area.cloud)).toHaveLength(0);
  });

  test("a cloud's Region shows only on the Region layer and keeps its cells and colour for its outline, under a fog in its colour", async () => {
    cloudScene([]);
    await release(inhaled(), { kind: "drug", custom: "#ffffff" });
    await until(() => lights.length);

    expect(regions[0].visibility).toBe(0);
    expect(regions[0].flags.eclipsephase.area).toMatchObject({ color: CLOUD_COLORS.drug, cells: expect.arrayContaining(["5,5"]) });
    expect(cloudOutline(regions[0]).edges.length).toBeGreaterThan(0);
    expect(lights[0].config.color).toBe(CLOUD_COLORS.drug);
  });

  test("the time panel lists the clouds on the scene with their time left, and ending one clears it with its fog", async () => {
    cloudScene([]);
    await release(null, { kind: "custom", custom: "#123456" });
    await until(() => lights.length);
    game.time.worldTime = 60;

    const rows = cloudsOnScene();
    expect(rows).toEqual([expect.objectContaining({ color: "#123456", origin: { x: 550, y: 550 }, remaining: 'ep2e.chat.attack.countdownMinutes {"count":2}' })]);
    game.user.isGM = true;
    expect(await endCloud(rows[0].attackId)).toBe(true);
    expect([regions.length, lights.length, cloudsOnScene()]).toEqual([0, 0, []]);
    delete game.user.isGM;
  });

  test("a breather or a sealed suit keeps the gas out, with a card that says so", async () => {
    const drug = inhaled();
    const masked = armoured("Masked");
    masked.system.additionalSystems.airSealed = true;
    cloudScene([{ actor: masked, bounds: { x: 500, y: 500, width: 100, height: 100 } }]);
    await release(drug);
    await until(() => createdMessages.some(message => String(message.content).includes("ep2e.chat.dose.sealedOff")));

    expect(activeDoseFor(masked, "Aggro")).toBeNull();
    expect(regions[0].flags.eclipsephase.area).toMatchObject({ dosed: [], sealed: [masked.uuid] });
    expect(await gasReaches(regions[0], masked)).toBe(false);
  });

  test("a player's gas leaves the dose of someone they may not change to the active GM", async () => {
    const drug = inhaled();
    const npc = armoured("Npc");
    npc.ownership = { default: 0 };
    cloudScene([{ actor: npc, bounds: { x: 500, y: 500, width: 100, height: 100 } }]);
    game.user.isGM = false;
    const emit = jest.spyOn(game.socket, "emit");
    const listeners = [];
    jest.spyOn(game.socket, "on").mockImplementation((name, listener) => listeners.push(listener));
    registerDoseSocket();

    await release(drug);
    await until(() => emit.mock.calls.some(([, payload]) => payload?.action === "doseFromPayload"));
    expect(activeDoseFor(npc, "Aggro")).toBeNull();

    const [, payload] = emit.mock.calls.find(([, sent]) => sent?.action === "doseFromPayload");
    game.user.isGM = true;
    game.users.activeGM = { id: game.user.id };
    for (const listener of listeners) await listener(JSON.parse(JSON.stringify(payload)));
    expect(activeDoseFor(npc, "Aggro")).toBeTruthy();
  });

  test("whom a mask kept out is tested again once it comes off: at once while still in the cloud, otherwise on coming back", async () => {
    const drug = inhaled();
    const inside = armoured("Inside");
    const outside = armoured("Outside");
    for (const actor of [inside, outside]) actor.system.additionalSystems.airSealed = true;
    cloudScene([]);
    await release(drug);
    await until(() => lights.length);
    const cloud = regions[0];
    expect(await gasReaches(cloud, inside)).toBe(true);
    expect(await gasReaches(cloud, outside)).toBe(true);
    cloud.tokens = new Set([{ actor: inside }]);

    expect(await unsealedInClouds(inside)).toBe(0);
    for (const actor of [inside, outside]) actor.system.additionalSystems.airSealed = false;
    expect(await unsealedInClouds(inside)).toBe(1);
    expect(await unsealedInClouds(outside)).toBe(1);
    expect(cloud.flags.eclipsephase.area).toMatchObject({ dosed: [inside.uuid], sealed: [] });
    expect(activeDoseFor(inside, "Aggro")).toBeTruthy();
    expect(activeDoseFor(outside, "Aggro")).toBeNull();
    expect(await gasReaches(cloud, outside)).toBe(true);
    expect(activeDoseFor(outside, "Aggro")).toBeTruthy();
  });

  test("smoke between the attacker and a target, or on either, sets the attack dialog's sight to major impairment", async () => {
    const shooterActor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    const shooter = { actor: shooterActor, center: { x: 1950, y: 1950 }, bounds: { x: 1900, y: 1900, width: 100, height: 100 } };
    shooterActor.getActiveTokens = () => [shooter];
    cloudScene([shooter]);
    await release();
    await until(() => regions.length);
    const weapon = await weaponPreparation(shooterActor, "guns", "rangedWeapon", "gun1");
    const picking = pickingFor({ rolledFrom: "rangedWeapon", actor: shooterActor, weapon });
    const form = sight => ({ elements: { visualImpairment: { value: sight } } });

    expect(smokeBetween({ x: 150, y: 550 }, { x: 1950, y: 550 })).toBe(true);
    expect(smokeBetween({ x: 150, y: 1950 }, { x: 1950, y: 1950 })).toBe(false);
    const through = form("none");
    picking.applySight(through, [{ center: { x: 150, y: 550 } }]);
    const clear = form("none");
    picking.applySight(clear, [{ center: { x: 1950, y: 150 } }]);
    const blind = form("blind");
    picking.applySight(blind, [{ center: { x: 150, y: 550 } }]);
    expect([through.elements.visualImpairment.value, clear.elements.visualImpairment.value, blind.elements.visualImpairment.value]).toEqual(["major", "none", "blind"]);
  });
});

describe("cloud colours and outlines", () => {
  afterEach(() => { delete global.canvas; });

  test("a cloud with nothing loaded is named smoke wherever its payload is shown", () => {
    const empty = { enabled: true, vector: "inhalation", loaded: [] };
    expect([loadedPayloadName(empty, true), loadedPayloadName(empty, false)]).toEqual(["ep2e.item.weapon.table.payload.smoke", "ep2e.roll.dialog.throw.noPayload"]);
    expect(payloadInfo(empty, true)).toEqual({ name: "ep2e.item.weapon.table.payload.smoke", vector: "" });
    expect(payloadInfo(empty, false)).toEqual({ empty: true });
  });

  test("a cloud is drawn in its kind's colour, or in a colour of its own when that is a valid one", () => {
    expect([cloudColor({ kind: "smoke" }), cloudColor({ kind: "toxin" }), cloudColor({ kind: "drug" })]).toEqual([CLOUD_COLORS.smoke, CLOUD_COLORS.toxin, CLOUD_COLORS.drug]);
    expect(cloudColor({ kind: "custom", custom: "#ab12cd" })).toBe("#ab12cd");
    expect([cloudColor({ kind: "custom", custom: "red" }), cloudColor(undefined)]).toEqual([CLOUD_COLORS.smoke, CLOUD_COLORS.smoke]);
  });

  test("loading a substance turns a cloud green for a toxin and purple for a drug, but leaves a colour of its own", async () => {
    const toxin = makeItem({ _id: "tox1", name: "Toxin", type: "drug", system: { category: "toxin" } });
    const drug = makeItem({ _id: "drg1", name: "Drug", type: "drug", system: { category: "drug" } });
    for (const item of [toxin, drug]) global.__ep.uuidRegistry.set(item.uuid, item);

    expect(await payloadCloudKind({ cloud: true, cloudColor: { kind: "smoke" } }, toxin.uuid)).toBe("toxin");
    expect(await payloadCloudKind({ cloud: true, cloudColor: { kind: "toxin" } }, drug.uuid)).toBe("drug");
    expect(await payloadCloudKind({ cloud: true, cloudColor: { kind: "custom" } }, drug.uuid)).toBeNull();
    expect(await payloadCloudKind({ cloud: false }, drug.uuid)).toBeNull();
  });

  test("the outline of cells is every side no other cell shares, on squares and on hexes", () => {
    const square = { isSquare: true, getVertices: ({ i, j }) => [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x: j * 100 + x, y: i * 100 + y })) };
    expect(outlineEdges([{ i: 0, j: 0 }, { i: 0, j: 1 }], square)).toHaveLength(6);
    expect(outlineEdges([{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 1, j: 0 }, { i: 1, j: 1 }], square)).toHaveLength(8);

    const hex = [[0, -50], [43.3, -25], [43.3, 25], [0, 50], [-43.3, 25], [-43.3, -25]];
    const hexGrid = { isHexagonal: true, getVertices: ({ i, j }) => hex.map(([x, y]) => ({ x: j * 86.6 + x, y: i * 100 + y })) };
    expect(outlineEdges([{ i: 0, j: 0 }, { i: 0, j: 1 }], hexGrid)).toHaveLength(10);
  });

  describe("the lines around hexagons", () => {
    const width = 100;
    const height = 100 / (Math.sqrt(3) / 2);
    const centre = ({ i, j }) => ({ x: (j + (i % 2 ? 1 : 0.5)) * width, y: (i * 0.75 + 0.5) * height });
    const grid = { getVertices: cell => [[0, -0.5], [0.5, -0.25], [0.5, 0.25], [0, 0.5], [-0.5, 0.25], [-0.5, -0.25]].map(([x, y]) => ({ x: centre(cell).x + x * width, y: centre(cell).y + y * height })) };
    const middle = { x: 2000, y: 2000 };
    const hexes = covers => {
      const cells = [];
      for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (covers(Math.hypot(centre({ i, j }).x - middle.x, centre({ i, j }).y - middle.y))) cells.push({ i, j });
      return cells;
    };
    const inPolygon = ({ x, y }, points) => {
      let inside = false;
      for (let a = 0, b = points.length - 2; a < points.length; b = a, a += 2) {
        if ((points[a + 1] > y) !== (points[b + 1] > y) && x < (points[b] - points[a]) * (y - points[a + 1]) / (points[b + 1] - points[a + 1]) + points[a]) inside = !inside;
      }
      return inside;
    };
    // As Foundry applies them: in order, each shape adding its area or a hole cutting it.
    const covered = (shapes, point) => shapes.reduce((inside, shape) => inPolygon(point, shape.points) ? !shape.hole : inside, false);
    const expectExactly = (cells, shapes) => {
      const wanted = new Set(cells.map(({ i, j }) => `${i},${j}`));
      for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) expect([`${i},${j}`, covered(shapes, centre({ i, j }))]).toEqual([`${i},${j}`, wanted.has(`${i},${j}`)]);
    };

    test("a solid blast is one line, however many hexagons it covers", () => {
      const cells = hexes(distance => distance <= 1000);
      const shapes = cellOutlines(cells, grid);

      expect(cells.length).toBeGreaterThan(250);
      expect(shapes).toHaveLength(1);
      expect(shapes[0].hole).toBeUndefined();
      expectExactly(cells, shapes);
    });

    test("a ring is a line and a hole, and covers no hexagon in the hole", () => {
      const cells = hexes(distance => distance > 500 && distance <= 1200);
      const shapes = cellOutlines(cells, grid);

      expect(shapes.map(shape => !!shape.hole)).toEqual([false, true]);
      expectExactly(cells, shapes);
    });

    test("an island in a hole comes after the hole, or the hole would cut it away", () => {
      const cells = hexes(distance => distance <= 200 || (distance > 600 && distance <= 1200));
      const shapes = cellOutlines(cells, grid);

      expect(shapes.map(shape => !!shape.hole)).toEqual([false, true, false]);
      expectExactly(cells, shapes);
    });

    test("parts that do not touch are lines of their own, and no cells no line", () => {
      const cells = [{ i: 2, j: 2 }, { i: 2, j: 3 }, { i: 20, j: 20 }];
      const shapes = cellOutlines(cells, grid);

      expect(shapes.map(shape => [!!shape.hole, shape.points.length / 2])).toEqual([[false, 10], [false, 6]]);
      expectExactly(cells, shapes);
      expect(cellOutlines([], grid)).toEqual([]);
    });
  });

  test("without cells a cloud is outlined by its wall-cut shape, and once the grid changed by its circle", () => {
    global.canvas = { grid: { type: 0, isSquare: false, isHexagonal: false }, dimensions: { distancePixels: 100 } };
    const region = flag => ({ shapes: [], getFlag: () => ({ cloud: "smoke", origin: { x: 5, y: 6 }, radius: 2, ...flag }) });
    expect(cloudOutline(region({ gridType: 0, points: [0, 0, 10, 0, 10, 10] }))).toEqual({ points: [0, 0, 10, 0, 10, 10] });
    expect(cloudOutline(region({ gridType: 1, cells: ["0,0"] }))).toEqual({ circle: { x: 5, y: 6, radius: 200 } });
  });
});

describe("masks and sealed suits", () => {
  test("a sealed airway keeps out what is breathed in, a sealed skin what touches it, and nothing keeps out what is injected or swallowed", () => {
    const actor = { system: { additionalSystems: { airSealed: true, skinSealed: false } } };
    expect(["inhalation", "dermal", "injection", "oral", null].map(vector => sealedAgainst(actor, vector))).toEqual([true, false, false, false, false]);
    actor.system.additionalSystems.skinSealed = true;
    expect(sealedAgainst(actor, "dermal")).toBe(true);
  });
});

describe("conditions in an attack", () => {
  let realRandom;
  let realGM;
  beforeEach(() => {
    resetRegistry();
    global.CONFIG.statusEffects = [];
    global.CONFIG.specialStatusEffects = {};
    registerConditions();
    realRandom = CONFIG.Dice.randomUniform;
    realGM = game.users.activeGM;
  });
  afterEach(() => {
    CONFIG.Dice.randomUniform = realRandom;
    game.users.activeGM = realGM;
    delete global.CONFIG.statusEffects;
    delete global.CONFIG.specialStatusEffects;
  });

  /**
   * An armoured NPC under the given conditions.
   * @param {String} name - Its name
   * @param {String[]} statuses - The condition ids
   * @returns {Actor} The target
   */
  function under(name, ...statuses) {
    const target = armoured(name);
    target.statuses = new Set(statuses);
    return target;
  }

  /**
   * A knife attack at the given targets, picked in the dialog, the d100s showing the given values.
   * @param {Actor[]} targets - The targets
   * @param {Number[]} dice - One d100 per attack
   * @param {Object} [options] - Further dialog values
   * @param {String[]} [statuses] - The attacker's conditions
   * @param {Object} [pools] - The attacker's pools
   * @returns {Promise<Object[]>} The attack cards
   */
  async function stab(targets, dice, options = {}, statuses = [], pools = null) {
    const actor = armed("Knife_PmMMe4WzKsEXpsAo.json");
    actor.statuses = new Set(statuses);
    if (pools) actor.system.pools = pools;
    actor.system.skillsIns = { perceive: { roll: 50, specname: "" } };
    const weapon = await weaponPreparation(actor, "melee", "ccWeapon", "gun1");
    const before = createdMessages.length;
    seedRolls(dice);
    await RollCheck({ type: "skill", key: "melee", name: "melee", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, attackMode: "none", numberOfTargets: String(targets.length), preTargets: targets.map(target => target.uuid).join(","), ...options } }, weapon, "ccWeapon");
    return createdMessages.slice(before).filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack);
  }

  test("a prone target in melee gives the attacker superior position, a standing one does not", async () => {
    const [onFloor, standing] = await stab([under("Ana", "prone"), under("Bo")], [30, 40]);

    expect(onFloor.content).toContain("ep2e.roll.announce.combat.melee.proneTarget");
    expect(standing.content).not.toContain("ep2e.roll.announce.combat.melee.proneTarget");
  });

  /**
   * The blind attack cards posted since the given count.
   * @param {Number} before - The messages there were before
   * @returns {Object[]} The cards
   */
  const blindCards = before => createdMessages.slice(before).filter(message => message.content?.includes("ep2e.chat.blindAttack.headline"));

  const PERCEIVE_DIALOG = { rollMode: "public", usePool: "", globalMod: 0 };

  /**
   * The Perceive cards of a blinded attacker posted since the given count.
   * @param {Number} before - The messages there were before
   * @returns {Object[]} The cards
   */
  const perceiveCards = before => createdMessages.slice(before).filter(message => message.getFlag?.("eclipsephase", "roll")?.blindPerceive);

  test("a Blinded attacker who perceives the target attacks at once, without the 50% roll", async () => {
    const before = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    const [card] = await stab([under("Ana")], [30, 30], {}, ["blinded"]);
    await until(() => card.getFlag("eclipsephase", "roll").targetedAttack.delivered);

    expect(perceiveCards(before)).toHaveLength(1);
    expect(blindCards(before)).toHaveLength(0);
  });

  test("a Blinded attacker who fails to perceive rolls the 50%: on 00-49 the attack misses outright and no attack is rolled", async () => {
    const before = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    const attacks = await stab([under("Ana")], [70, 7, 30], {}, ["blinded"]);
    const [blind] = blindCards(before);

    expect(attacks).toHaveLength(0);
    expect(blind.content).toContain("ep2e.chat.blindAttack.missed");
    expect(blind.content).toContain("<strong>07</strong>");
    expect(createdMessages.slice(before).some(message => message.getFlag?.("eclipsephase", "attackDefence"))).toBe(false);
    expect(perceiveCards(before)[0].content).not.toContain("acceptResult");
  });

  test("while a pool point could still turn the Perceive result, the attack waits for it to be accepted - as a spent point left it", async () => {
    const before = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    let done = false;
    const attack = stab([under("Ana")], [70, 30, 30], {}, ["blinded"], { insight: { value: 2 }, vigor: { value: 0 }, moxie: { value: 0 }, flex: { value: 0 } }).then(cards => { done = true; return cards; });
    await until(() => perceiveCards(before).length);
    const [card] = perceiveCards(before);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(done).toBe(false);
    expect(card.content).toContain("acceptResult");
    await card.update({ "flags.eclipsephase.roll.alternatives.spent": true, "flags.eclipsephase.roll.alternatives.result": rollCalc(7, 50) });
    expect(await acceptBlindPerceive(card)).toBe(true);
    const [struck] = await attack;
    expect(struck).toBeDefined();
    expect(blindCards(before)).toHaveLength(0);
    expect(card.getFlag("eclipsephase", "taskCard").accepted).toBe(true);
    expect(card.content).not.toContain("acceptResult");
    expect(await acceptBlindPerceive(card)).toBeNull();
  });

  test("accepting a Perceive card no attack waits on any more says so", async () => {
    seedDialogs(PERCEIVE_DIALOG);
    const before = createdMessages.length;
    stab([under("Ana")], [70, 30, 30], {}, ["blinded"], { insight: { value: 2 }, vigor: { value: 0 }, moxie: { value: 0 }, flex: { value: 0 } });
    await until(() => perceiveCards(before).length);
    const [card] = perceiveCards(before);
    await card.update({ "flags.eclipsephase.roll.blindPerceive.id": "gone" });

    expect(await acceptBlindPerceive(card)).toBeNull();
    expect(ui.notifications.warn).toHaveBeenCalledWith("ep2e.chat.blindAttack.gone");
  });

  test("a roll dialog is titled after the skill rolled", async () => {
    const titles = [];
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    actor.statuses = new Set(["blinded"]);
    actor.system.skillsIns = { perceive: { roll: 50, specname: "" } };
    const wait = foundry.applications.api.DialogV2.wait;
    foundry.applications.api.DialogV2.wait = async config => { titles.push(config.window?.title); return { cancelled: true }; };
    try {
      await rollBlindPerceive(actor);
    }
    finally {
      foundry.applications.api.DialogV2.wait = wait;
    }

    expect(titles[0]).toContain("ep2e.roll.dialog.title.named");
    expect(titles[0]).toContain("ep2e.skills.insightSkills.perceive");
  });

  test("a failed Perceive and a 50% roll of 50 or more lets the attack go on, and a roll of 100 counts as 00", async () => {
    const before = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    const [card] = await stab([under("Ana")], [70, 50, 30], {}, ["blinded"]);
    await until(() => card.getFlag("eclipsephase", "roll").targetedAttack.delivered);

    expect(blindCards(before)[0].content).toContain("ep2e.chat.blindAttack.through");
    const later = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    expect(await stab([under("Bo")], [70, 100, 30], {}, ["blinded"])).toHaveLength(0);
    expect(blindCards(later)[0].content).toContain("<strong>00</strong>");
  });

  test("calling off the Perceive dialog calls off the attack", async () => {
    const before = createdMessages.length;
    seedDialogs({ cancelled: true });
    expect(await stab([under("Ana")], [30, 30], {}, ["blinded"])).toHaveLength(0);
    expect(blindCards(before)).toHaveLength(0);
  });

  test("a blind shot that misses outright still spends its round", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    actor.statuses = new Set(["blinded"]);
    actor.system.skillsIns = { perceive: { roll: 50, specname: "" } };
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    const before = createdMessages.length;
    seedDialogs(PERCEIVE_DIALOG);
    seedRolls([70, 7, 30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, preTargets: under("Ana").uuid } }, weapon, "rangedWeapon");
    await until(() => actor.items.get("gun1").system.ammoMin === 9);

    expect(createdMessages.slice(before).some(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack)).toBe(false);
    expect(actor.items.get("gun1").system.ammoMin).toBe(9);
  });

  test("only a Blinded attacker's strike or shot at a target is made blind: not a blast, not suppressive fire", () => {
    const blind = under("Ana", "blinded");
    expect(blindAttacker(blind, "ccWeapon", null)).toBe(true);
    expect(blindAttacker(blind, "rangedWeapon", {}, { attackMode: "single" })).toBe(true);
    expect(blindAttacker(blind, "rangedWeapon", {}, { attackMode: "suppressive" })).toBe(false);
    expect(blindAttacker(blind, "rangedWeapon", { blast: { kind: "uniform" } })).toBe(false);
    expect(blindAttacker(blind, "skill", null)).toBe(false);
    expect(blindAttacker(under("Bo"), "ccWeapon", null)).toBe(false);
  });

  test("a Blinded attacker's dialog sets the sight to blind and locks it", async () => {
    const render = async sightBlind => {
      const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/gun-test-dialog.html", { attackModes: [], rollContext: { weapon: {} }, traits: {}, sightBlind });
      const document = new JSDOM(`<form>${html}</form>`).window.document;
      wireSuppressiveFields(document.body);
      return document.querySelector('select[name="visualImpairment"]');
    };
    const locked = await render(true);
    const free = await render(false);

    expect(locked.value).toBe("blind");
    expect(locked.classList.contains("ep-locked-select")).toBe(true);
    expect(locked.closest(".form-group").classList.contains("ep-field-suppressed")).toBe(true);
    expect(free.value).toBe("none");
    expect(free.classList.contains("ep-locked-select")).toBe(false);
  });

  test("an Incapacitated target cannot defend: its card says why, and the active GM lets the attack land", async () => {
    const ana = under("Ana", "incapacitated");
    const [card] = await stab([ana], [30]);
    await until(() => card.getFlag("eclipsephase", "roll").targetedAttack.delivered);
    const defence = createdMessages.filter(message => message.getFlag?.("eclipsephase", "attackDefence")).at(-1);
    const entry = () => defence.getFlag("eclipsephase", "attackDefence").entries[0];

    expect(entry().helpless).toContain("ep2e.conditions.incapacitated.name");
    expect(defence.content).toContain("ep2e.conditions.incapacitated.name");
    game.users.activeGM = { id: "gm", isSelf: false };
    await yieldHelpless(defence);
    expect(entry().outcome).toBeNull();
    game.users.activeGM = { id: "gm", isSelf: true };
    await yieldHelpless(defence);
    expect(entry().outcome).toBe("hit");
  });

  test("shooting at Range at targets who all lie counts as at a prone defender; one standing among them does not", async () => {
    const shoot = async targets => {
      const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
      const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
      seedRolls([30]);
      await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, range: "range", preTargets: targets.map(target => target.uuid).join(",") } }, weapon, "rangedWeapon");
      return createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);
    };
    const lying = await shoot([under("Ana", "prone")]);
    const mixed = await shoot([under("Bo", "prone"), under("Cy")]);

    expect(lying.content).toContain("ep2e.roll.announce.combat.ranged.rangeProne");
    expect(mixed.content).not.toContain("ep2e.roll.announce.combat.ranged.rangeProne");
  });

  test("a Blinded attacker who also picks blindness in the dialog takes its -30 once", async () => {
    const actor = armed("Medium_Pistol_yWrFfONiXTuWWPpz.json");
    actor.statuses = new Set(["blinded"]);
    actor.system.skillsIns = { perceive: { roll: 50, specname: "" } };
    const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", "gun1");
    seedDialogs(PERCEIVE_DIALOG);
    seedRolls([30, 30]);
    await RollCheck({ type: "skill", key: "guns", name: "guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...SINGLE_SHOT.presetOptions, visualImpairment: "blind" } }, weapon, "rangedWeapon");
    const card = createdMessages.filter(message => message.getFlag?.("eclipsephase", "roll")?.targetedAttack).at(-1);

    expect(card.content).not.toContain("ep2e.roll.announce.combat.ranged.blind");
  });

  test("who can roll some defence is not helpless: Dazed defends, Immobilized resists psi but not a weapon", () => {
    expect(helplessReason(under("Ana", "dazed"), { defence: "melee" })).toBeNull();
    expect(helplessReason(under("Bo", "immobilized"), { defence: "melee" })).toContain("ep2e.conditions.immobilized.name");
    expect(helplessReason(under("Cy", "immobilized"), { defence: "will", strainFamily: "psi" })).toBeNull();
    expect(helplessReason(under("Di"), { defence: "ranged" })).toBeNull();
  });
});
