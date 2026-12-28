import { signed } from "./dice.js";
import { boundToActiveBody, strainSubstrate } from "../common/morp-functions.js";
import { isChecked, escapeText } from "../common/general-sheet-functions.js";
import { knowsSleight, sleightMention, FOREIGN_NAME } from "../common/general-helper-functions.js";
import { registerCard, renderCard, updateCard } from "../common/chat-cards.js";

// What an actor's items and effects contribute to a roll beyond its skill and aptitude, in one
// place for the roll pipeline:
// - situational options: conditional modifiers the player ticks when the situation applies - a
//   drug's Juice +30 against fear, a ware's Grip Pads +30 when climbing. Authored as { id, label,
//   value, appliesTo, replacesGlobal?, replacesFlat?, random?, automatic?, specialSkill? }; on a
//   drug they travel on the dose's flag while it runs, on ware they are read off the ware while it
//   sits in the active body, a chi sleight offers its own to its bearer, and a sleight that lands
//   leaves them on the effect it puts on whoever it works on;
// - standing modifiers "to all actions" - Twitch's -20 - summed into one intoxicated line;
// - what running doses do beyond their changes - a drug blocking psi, a psi penalty, a healing
//   addition.
// This file must never import doses.js: doses.js imports the roll pipeline, which imports this.

const FALLBACK_LABEL = "ep2e.roll.announce.globalEffects";
const INTOXICATED_LABEL = "ep2e.roll.announce.intoxicated";

// The keys that stand for a whole kind of skill: any Know skill, any special skill.
export const KNOW_KEY = "know";
export const SPECIAL_KEY = "special";

/**
 * What a check is, for matching options against it: the skill key, the aptitude it is made with,
 * "know" for a Know skill and "special" for a special skill.
 * @param {Actor} actor - The rolling actor
 * @param {Object} dataset - The roll's dataset as the sheet hands it to RollCheck
 * @returns {Set<String>} Lower-case keys the check answers to
 */
export function checkKeys(actor, dataset = {}) {
  const keys = new Set();
  if (dataset.apttype) keys.add(String(dataset.apttype).toLowerCase());
  if (dataset.key) keys.add(String(dataset.key).toLowerCase());
  const isSkillItem = type => actor?.items?.some?.(item => item.type === type && item.name === dataset.key);
  if (isSkillItem("knowSkill")) keys.add(KNOW_KEY);
  if (isSkillItem("specialSkill")) keys.add(SPECIAL_KEY);
  return keys;
}

/**
 * An option's value as the dialog shows it: signed, or "±" for one decided by chance.
 * @param {Object} option - The option
 * @returns {String} e.g. "+30", "-30" or "±10"
 */
function shownValue(option) {
  const value = Number(option.value) || 0;
  if (option.random) return `±${Math.abs(value)}`;
  return signed(value);
}

/**
 * The conditional modifiers the actor's running doses offer for this check. An option without an
 * appliesTo list is offered on every check.
 * @param {Actor} actor - The rolling actor
 * @param {Object} dataset - The roll's dataset
 * @returns {Object[]} One entry per option: field (the dialog's checkbox name), drug, the option
 *   itself and its value as shown
 */
export function doseRollOptions(actor, dataset) {
  const keys = checkKeys(actor, dataset);
  const offered = [];
  for (const effect of actor?.effects ?? []) {
    const dose = effect.getFlag?.("eclipsephase", "dose");
    if (!dose || !effect.active) continue;
    for (const option of dose.rollOptions ?? []) {
      const applies = !option.appliesTo?.length || option.appliesTo.some(key => keys.has(String(key).toLowerCase()));
      if (!applies) continue;
      offered.push({ field: `doseOption-${effect.id}-${option.id}`, drug: dose.name ?? effect.name, option, shown: shownValue(option) });
    }
  }
  return offered;
}

/**
 * Whether a chi sleight works for its bearer right now: its strain family reaches the body the ego
 * acts through, and nothing else suppresses it - the rule its effects go by.
 * @param {Actor} actor - The bearer
 * @param {Item} item - The item
 * @returns {Boolean} True for a chi sleight that works
 */
function chiWorks(actor, item) {
  if (item.type !== "aspect" || item.system?.psiType !== "chi") return false;
  const result = { suppressed: strainSubstrate(actor, item.system.strainFamily ?? "psi").blocked };
  Hooks.callAll("eclipsephase.effectSuppression", item, actor, result);
  return !result.suppressed;
}

/**
 * What the roll dialog and the roll's card call a sleight's option: the option's own name, and
 * whom it is against where the sleight's effect is about another body.
 * @param {Object} option - The option
 * @param {String} source - The sleight or its effect, which names an option without a name
 * @param {String} [against] - The body the effect is about
 * @returns {String} e.g. "Pattern Recognition" or "Impersonate: Ana"
 */
function sleightOptionName(option, source, against = "") {
  const name = game.i18n.localize(option.label ?? "").trim() || source;
  return against ? `${name}: ${against}` : name;
}

/**
 * The conditional modifiers sleights offer the actor for this check: those of the sleights working
 * on the actor - Empathic Scan's bonus to social tests against the one it was used on - and those
 * of the actor's own chi sleights, such as Pattern Recognition's. One of a sleight the user may not
 * know is an outside influence, named by the tests it is for, and carries the mention its roll card shows.
 * @param {Actor} actor - The rolling actor
 * @param {Object} dataset - The roll's dataset
 * @returns {Object[]} One entry per option, as doseRollOptions gives them, with source "sleight"
 *   and the name it is shown by; foreign and mention for an outside influence
 */
export function sleightRollOptions(actor, dataset) {
  const keys = checkKeys(actor, dataset);
  const offered = [];
  for (const effect of actor?.effects ?? []) {
    const sleight = effect.getFlag?.("eclipsephase", "sleight");
    if (!sleight || !effect.active) continue;
    for (const option of sleight.rollOptions ?? []) {
      if (!optionFits(option, keys, dataset)) continue;
      const drug = sleight.name ?? effect.name;
      const name = sleightOptionName(option, drug, sleight.against);
      const foreign = !knowsSleight(sleight) ? { foreign: true, name: `${game.i18n.localize(FOREIGN_NAME)}: ${rollOptionTestsText(option)}`, mention: sleightMention({ ...sleight, sleightName: name }) } : {};
      offered.push({ field: `sleightOption-${effect.id}-${option.id}`, drug, name, option, shown: shownValue(option), source: "sleight", ...foreign });
    }
  }
  for (const item of actor?.items ?? []) {
    if (!Array.isArray(item.system?.rollOptions) || !chiWorks(actor, item)) continue;
    for (const option of item.system.rollOptions) {
      if (!optionFits(option, keys, dataset)) continue;
      offered.push({ field: `sleightOption-${item.id}-${option.id}`, drug: item.name, name: sleightOptionName(option, item.name), option, shown: shownValue(option), source: "sleight" });
    }
  }
  return offered;
}

/**
 * Whether an option fits this check. A special-skill option - Hardware, Exotic Skill: Disguise -
 * fits the special skills the player picked for it on the ware, whatever they are called.
 * @param {Object} option - The option
 * @param {Set<String>} keys - What the check answers to
 * @param {Object} dataset - The roll's dataset
 * @returns {Boolean} True when it is offered
 */
function optionFits(option, keys, dataset) {
  const picked = (option.specialSkills ?? []).map(name => String(name).toLowerCase());
  if (option.specialSkill && picked.includes(String(dataset?.key ?? "").toLowerCase())) return true;
  if (option.specialSkill && !option.appliesTo?.length) return false;
  return !option.appliesTo?.length || option.appliesTo.some(key => keys.has(String(key).toLowerCase()));
}

/**
 * The conditional modifiers the ware working in the actor's body offers for this check.
 * @param {Actor} actor - The rolling actor
 * @param {Object} dataset - The roll's dataset
 * @returns {Object[]} One entry per option, as doseRollOptions gives them, with source "ware"
 */
export function wareRollOptions(actor, dataset) {
  const keys = checkKeys(actor, dataset);
  const offered = [];
  for (const item of actor?.items ?? []) {
    if (item.type !== "ware" || !Array.isArray(item.system?.rollOptions) || !boundToActiveBody(actor, item)) continue;
    for (const option of item.system.rollOptions) {
      if (!optionFits(option, keys, dataset)) continue;
      offered.push({ field: `wareOption-${item.id}-${option.id}`, drug: item.name, option, shown: shownValue(option), source: "ware" });
    }
  }
  return offered;
}

// The traits that offer an option against exsurgent infection (Core p.73, p.78, p.385), by name:
// the aptitude checks it fits and its value; Dominant Strain grows with its bearer's Infection Rating.
const TRAIT_ROLL_OPTIONS = {
  "Dominant Strain": { aptitudes: ["int", "som"], value: actor => dominantStrainValue(Number(actor?.system?.psiStrain?.infection) || 0) },
  "Infection Risk I": { aptitudes: ["som"], value: () => -10 },
  "Infection Risk II": { aptitudes: ["som"], value: () => -20 }
};

/**
 * What Dominant Strain adds to resist exsurgent infection: +10, +20 from an Infection Rating of 33,
 * +30 from 66 (Core p.73).
 * @param {Number} infection - The bearer's own Infection Rating
 * @returns {Number} The modifier
 */
export function dominantStrainValue(infection) {
  if (infection >= 66) return 30;
  return infection >= 33 ? 20 : 10;
}

/**
 * The aptitude a check is made with when it is a plain aptitude check, as the health bar and the
 * defence cards roll it.
 * @param {Object} dataset - The roll's dataset
 * @returns {String|null} The aptitude key, or null for any other roll
 */
function aptitudeCheck(dataset) {
  return /^system\.aptitudes\.(\w+)\.value$/.exec(String(dataset?.key ?? ""))?.[1] ?? null;
}

/**
 * The conditional modifiers the actor's traits offer for this check: Dominant Strain on INT and SOM
 * checks and Infection Risk on SOM checks, for when the GM calls for a test against exsurgent infection.
 * @param {Actor} actor - The rolling actor
 * @param {Object} dataset - The roll's dataset
 * @returns {Object[]} One entry per option, as doseRollOptions gives them, with source "trait"
 */
export function traitRollOptions(actor, dataset) {
  const aptitude = aptitudeCheck(dataset);
  if (!aptitude) return [];
  const offered = [];
  for (const item of actor?.items ?? []) {
    const rule = item.type === "traits" ? TRAIT_ROLL_OPTIONS[item.name] : null;
    if (!rule || !rule.aptitudes.includes(aptitude) || !boundToActiveBody(actor, item)) continue;
    const option = { id: "resistInfection", label: "ep2e.roll.dialog.resistInfection", value: rule.value(actor) };
    offered.push({ field: `traitOption-${item.id}-${option.id}`, drug: item.name, option, shown: shownValue(option), source: "trait" });
  }
  return offered;
}

/**
 * The options the dialog came back with ticked, plus those that apply on their own whenever they
 * fit - Randomizer's coin flip on every social test - which the dialog never offers.
 * @param {Object[]} offered - What doseRollOptions offered
 * @param {Object} values - The dialog's answer, by field name
 * @returns {Object[]} The entries that apply to this roll
 */
export function chosenRollOptions(offered, values = {}) {
  return offered.filter(entry => entry.option.automatic || isChecked(values[entry.field]));
}

/**
 * The options the roll dialog shows as checkboxes: every offered one that does not apply on its own.
 * @param {Object[]} offered - What doseRollOptions offered
 * @returns {Object[]} The entries to show
 */
export function tickableRollOptions(offered) {
  return offered.filter(entry => !entry.option.automatic);
}

/**
 * The value a ticked option adds to the roll. A random option - Randomizer's coin flip - rolls its
 * sign: a d2 of 1 is a penalty, a 2 a bonus. One that replaces a flat bonus the roll already holds -
 * Mimicry's +30 instead of its +10 - adds only the difference.
 * @param {Object} option - The option
 * @returns {Promise<Number>} The modifier
 */
export async function optionValue(option) {
  if (!option.random) return (Number(option.value) || 0) - (Number(option.replacesFlat) || 0);
  const flip = await new Roll("1d2").evaluate();
  const size = Math.abs(Number(option.value) || 0);
  return flip.total === 1 ? -size : size;
}

/**
 * The drugs whose penalty to all actions a set of ticked options replaces for this roll.
 * @param {Object[]} chosen - The ticked entries
 * @returns {Set<String>} Drug names
 */
export function replacedDrugs(chosen) {
  return new Set(chosen.filter(entry => entry.option.replacesGlobal).map(entry => entry.drug));
}

export const GLOBAL_MOD_KEY = "system.mods.globalMod";
export const PHYSICAL_MOD_KEY = "system.mods.physicalMod";
export const MENTAL_MOD_KEY = "system.mods.mentalMod";

// Rolls by Reflexes or Somatics are physical actions, all others mental (Core p.34: Vigor is linked
// to physical efforts, Reflexes and Somatics; Insight and Moxie to the rest).
const BODY_APTITUDES = ["ref", "som"];
const ATTACKS = ["rangedWeapon", "ccWeapon", "grenade"];

/**
 * Whether a roll is a physical or a mental action, read from what it already carries: an attack is
 * physical, an aptitude check or a special skill goes by its aptitude, a skill by its pool. A
 * vehicle's own skill is not the character acting and has neither.
 * @param {Object} dataset - The roll's dataset
 * @param {String} rolledFrom - Where the roll comes from
 * @returns {String|null} "body", "mind" or null
 */
export function rollScope(dataset, rolledFrom) {
  if (rolledFrom === "vehicleSkill") return null;
  if (ATTACKS.includes(rolledFrom)) return "body";
  const aptitude = String(dataset?.apttype ?? "").toLowerCase();
  if (aptitude) return BODY_APTITUDES.includes(aptitude) ? "body" : "mind";
  return String(dataset?.pooltype ?? "").toLowerCase() === "vigor" ? "body" : "mind";
}

/**
 * The effect field that holds the modifiers to every roll of a scope.
 * @param {String} scope - "body" or "mind"
 * @returns {String|null} The key, or null for no scope
 */
export function scopeModKey(scope) {
  return { body: PHYSICAL_MOD_KEY, mind: MENTAL_MOD_KEY }[scope] ?? null;
}

/**
 * The number a modifier value stands for. Foundry hands a change on a field without a default
 * through as written, so two string changes can arrive concatenated, "-20-20"; every signed number
 * in it counts. A sign may stand apart from its number, or be typed as a typographic minus.
 * @param {Number|String|null} value - The value as stored or as an effect change carries it
 * @returns {Number} The modifier, 0 when there is none
 */
export function modifierValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parts = String(value ?? "").replace(/[\u2212\u2013]/g, "-").replace(/([+-])\s+/g, "$1").match(/[+-]?\d+(?:\.\d+)?/g) ?? [];
  return parts.reduce((sum, part) => sum + Number(part), 0);
}

/**
 * A modifier together with the part of it a chi sleight brings, which a push multiplies.
 * @param {Number|String|null} mod - The plain modifier
 * @param {Number|String|null} chiMod - The chi part
 * @param {Number} chiMultiplier - What the chi part is multiplied by
 * @returns {Number} The sum
 */
export function modifierWithChi(mod, chiMod, chiMultiplier) {
  const chi = modifierValue(chiMod);
  return modifierValue(mod) + (chi ? chi * chiMultiplier : 0);
}

/**
 * A modifier as it reads in a breakdown, with its sign.
 * @param {String} name - What the modifier comes from
 * @param {Number} modifier - The modifier
 * @returns {String} e.g. "Twitch (-20)"
 */
function breakdownEntry(name, modifier) {
  return `${name} (${signed(modifier)})`;
}

/**
 * What the doses left out of a roll contribute to the actor's total, so the remainder line does
 * not bring them back.
 * @param {Actor} actor - The actor
 * @param {Set<String>} exclude - Drug names left out
 * @param {String} key - The effect field summed
 * @returns {Number} Their combined modifier
 */
function excludedTotal(actor, exclude, key) {
  if (!exclude.size) return 0;
  let total = 0;
  for (const effect of actor?.allApplicableEffects?.() ?? []) {
    if (!effect.active || !exclude.has(effect.name) || effect.getFlag?.("eclipsephase", "dose") === undefined) continue;
    for (const change of effect.changes ?? []) if (change.key === key) total += modifierValue(change.value);
  }
  return total;
}

/**
 * Every modifier to all actions currently on the actor - or, given another field, to all physical
 * or all mental actions. The running doses of drugs and toxins are
 * summed into one line labelled intoxicated, with the drugs it is made of as its comment, one per
 * line; any other effect keeps a line of its own, so the label never claims a drug where there is
 * none. A sleight's effect the user may not know is labelled an outside influence and carries the
 * mention a roll card shows.
 * Whatever part of the actor's total no active effect explains - a value a module wrote straight
 * into the field - is listed once more under a general label, so the sum always matches.
 * @param {Actor} actor - The actor
 * @param {Object} [options] - exclude: drug names whose penalty a ticked roll option replaces;
 *   key: the effect field, all actions by default
 * @returns {Object[]} label, modifier and, for the intoxicated line, comment, for a sleight's effect
 *   mention; without zero entries
 */
export function globalModifiers(actor, { exclude = new Set(), key = GLOBAL_MOD_KEY } = {}) {
  const doses = new Map();
  const others = new Map();
  const sleights = new Map();
  for (const effect of actor?.allApplicableEffects?.() ?? []) {
    if (!effect.active) continue;
    const isDose = effect.getFlag?.("eclipsephase", "dose") !== undefined;
    if (isDose && exclude.has(effect.name)) continue;
    const bucket = isDose ? doses : others;
    const sleight = isDose ? null : effect.getFlag?.("eclipsephase", "sleight");
    for (const change of effect.changes ?? []) {
      if (change.key !== key) continue;
      bucket.set(effect.name, (bucket.get(effect.name) ?? 0) + modifierValue(change.value));
      if (sleight && !sleights.has(effect.name)) sleights.set(effect.name, sleight);
    }
  }

  const sources = [];
  const drugs = [...doses].filter(([, modifier]) => modifier);
  if (drugs.length) {
    sources.push({
      label: INTOXICATED_LABEL,
      modifier: drugs.reduce((sum, [, modifier]) => sum + modifier, 0),
      comment: drugs.map(([name, modifier]) => breakdownEntry(name, modifier)).join("\n")
    });
  }
  for (const [label, modifier] of others) {
    if (!modifier) continue;
    const sleight = sleights.get(label);
    if (!sleight) sources.push({ label, modifier });
    else sources.push({ label: knowsSleight(sleight) ? label : game.i18n.localize(FOREIGN_NAME), modifier, mention: sleightMention({ ...sleight, sleightName: label }) });
  }

  const counted = sources.reduce((sum, entry) => sum + entry.modifier, 0);
  const total = modifierValue(foundry.utils.getProperty(actor ?? {}, key)) - excludedTotal(actor, exclude, key);
  if (total !== counted) sources.push({ label: FALLBACK_LABEL, modifier: total - counted });
  return sources;
}

/**
 * Where an actor's current modifiers come from and what they add up to on a physical and on a
 * mental action. Wounds, trauma and the modifiers to all actions count for both; encumbrance - each
 * armour layer past the first and armour beyond SOM (Core p.214) - and the modifiers to physical
 * actions for the body; those to mental actions for the mind. An effect with a modifier to each, such
 * as Stunned, is one row with both.
 * @param {Object} status - The actor's currentStatus, its sums already worked out
 * @param {Object} counts - wounds and trauma as the actor has them, and its armour: layers,
 *   layerMalus and somMalus, each a positive penalty
 * @param {Object[]} physical - globalModifiers on the physical field
 * @param {Object[]} mental - globalModifiers on the mental field
 * @returns {Object} rows (label, count, times, comment, scope - "split" for one with both -
 *   modifier, bodyValue and mindValue, and body and mind as text), body and mind as numbers and as text
 */
export function modifierSummary(status, counts, physical, mental) {
  const rows = [];
  const add = (scope, modifier, entry) => {
    const value = Number(modifier) || 0;
    if (!value) return;
    const text = signed(value);
    rows.push({ ...entry, scope, modifier: value, bodyValue: scope === "mind" ? 0 : value, mindValue: scope === "body" ? 0 : value, body: scope === "mind" ? "" : text, mind: scope === "body" ? "" : text });
  };
  add("all", status.woundModifierSum, { label: "ep2e.sideCar.currentStatus.statuses.wounded", count: counts.wounds, times: true });
  add("all", status.traumaModifierSum, { label: "ep2e.sideCar.currentStatus.statuses.traumatized", count: counts.trauma, times: true });
  for (const { label, modifier, comment } of status.specialModifiers ?? []) add("all", modifier, { label, comment });
  add("body", -(Number(counts.layerMalus) || 0), { label: "ep2e.sideCar.currentStatus.statuses.layersOfArmor", count: counts.layers });
  add("body", -(Number(counts.somMalus) || 0), { label: "ep2e.sideCar.currentStatus.statuses.somExceeded" });
  add("body", status.encumberanceModifierSum, { label: "ep2e.sideCar.currentStatus.gearModifiers" });
  for (const { label, modifier, comment } of physical) add("body", modifier, { label, comment, effect: true });
  for (const { label, modifier, comment } of mental) {
    const value = Number(modifier) || 0;
    const twin = value && rows.find(row => row.effect && row.scope === "body" && row.label === label);
    if (!twin) {
      add("mind", modifier, { label, comment, effect: true });
      continue;
    }
    Object.assign(twin, { scope: "split", mindValue: value, mind: signed(value) });
  }

  const body = rows.reduce((total, row) => total + row.bodyValue, 0);
  const mind = rows.reduce((total, row) => total + row.mindValue, 0);
  return { rows, body, mind, bodyText: signed(body), mindText: signed(mind) };
}

/**
 * The dose flags of every dose currently acting on the actor.
 * @param {Actor} actor - The actor
 * @returns {Object[]} One dose flag per running dose
 */
export function runningDoses(actor) {
  const doses = [];
  for (const effect of actor?.effects ?? []) {
    const dose = effect.getFlag?.("eclipsephase", "dose");
    if (dose && effect.active) doses.push(dose);
  }
  return doses;
}

/**
 * The drug blocking the actor's psi, if any - Inhibitor after a failed WIL Check.
 * @param {Actor} actor - The actor
 * @returns {String|null} The drug's name, or null when nothing blocks
 */
export function drugBlockingPsi(actor) {
  return runningDoses(actor).find(dose => dose.blocksPsi === true)?.name ?? null;
}

/**
 * The healing addition a running dose stands for - Meds - which the healing dialog starts on.
 * @param {Actor} actor - The actor
 * @returns {String} The addition's key, or "" when no dose stands for one
 */
export function drugHealingAddition(actor) {
  return runningDoses(actor).find(dose => dose.healingAddition)?.healingAddition ?? "";
}

/**
 * The penalties running doses put on Psi Tests - Inhibitor's -30 after a passed WIL Check.
 * @param {Actor} actor - The actor
 * @returns {Object[]} name and modifier per drug
 */
export function drugPsiPenalties(actor) {
  return runningDoses(actor)
    .filter(dose => Number(dose.psiPenalty))
    .map(dose => ({ name: dose.name, modifier: Number(dose.psiPenalty) }));
}

// The editor for optional bonuses on the sheet of a ware, a drug or a sleight: rows of a name, a
// value and the tests the bonus is offered in, kept in the item's rollOptions.

const OPTION_APTITUDES = ["cog", "int", "ref", "sav", "som", "wil"];
const OPTION_SKILLS = {
  insight: ["infosec", "interface", "perceive", "program", "research", "survival"],
  moxie: ["deceive", "kinesics", "persuade", "provoke", "psi"],
  vigor: ["athletics", "fray", "free fall", "guns", "infiltrate", "melee"]
};
const OPTION_KINDS = { [KNOW_KEY]: "ep2e.item.rollOptions.knowSkills", [SPECIAL_KEY]: "ep2e.item.rollOptions.specialSkills" };

/**
 * The tests an optional bonus can be set to: the aptitude checks, the fixed skills, and the two
 * kinds of skill a character names freely.
 * @returns {Object[]} key, label (a localization key) and group ("aptitudes", "skills" or "kinds")
 */
export function rollOptionTests() {
  const tests = OPTION_APTITUDES.map(key => ({ key, label: `ep2e.actorSheet.aptitudes.${key}`, group: "aptitudes" }));
  for (const [pool, skills] of Object.entries(OPTION_SKILLS)) {
    tests.push(...skills.map(key => ({ key, label: `ep2e.skills.${pool}Skills.${key}`, group: "skills" })));
  }
  tests.push(...Object.entries(OPTION_KINDS).map(([key, label]) => ({ key, label, group: "kinds" })));
  return tests;
}

/**
 * The tests an option is offered in, as readable text. An option for special skills the player
 * picks reads as those skills.
 * @param {Object} option - The option
 * @returns {String} e.g. "Deceive, Kinesics", or "Every test" for an option without a list
 */
export function rollOptionTestsText(option = {}) {
  const known = new Map(rollOptionTests().map(test => [test.key, test.label]));
  const named = (option.appliesTo ?? []).map(key => {
    const label = known.get(String(key).toLowerCase());
    return label ? game.i18n.localize(label) : String(key);
  });
  if (option.specialSkill) named.push(...(option.specialSkills ?? []));
  if (named.length) return named.join(", ");
  return game.i18n.localize(option.specialSkill ? "ep2e.item.ware.skillSetup.none" : "ep2e.item.rollOptions.everyTest");
}

/**
 * The rows the editor shows: one per option, and an empty one to write the next into once every
 * option has its name and its value.
 * @param {Object[]} options - The item's rollOptions
 * @param {Boolean} [editable] - Whether the sheet can be edited; without it no empty row is shown
 * @returns {Object[]} index, name, value, tests (as text) and open (true for the empty row)
 */
export function rollOptionRows(options = [], editable = true) {
  const rows = (Array.isArray(options) ? options : []).map((option, index) => ({
    index,
    open: false,
    name: game.i18n.localize(option.label ?? ""),
    value: Number(option.value) || 0,
    tests: rollOptionTestsText(option)
  }));
  if (editable && rows.every(row => row.name.trim() && row.value)) rows.push({ index: rows.length, open: true, name: "", value: "", tests: "" });
  return rows;
}

/**
 * The options after one row was edited. An index past the last row starts a new option.
 * Whatever else an option carries is kept.
 * @param {Object[]} options - The item's rollOptions
 * @param {Number} index - The row
 * @param {Object} changes - The fields to set: label, value or appliesTo
 * @param {String} [newId] - The id a new option gets
 * @returns {Object[]} The options to store
 */
export function editRollOption(options = [], index, changes = {}, newId = null) {
  const edited = foundry.utils.deepClone(Array.isArray(options) ? options : []);
  if (index >= edited.length) edited.push({ id: newId ?? foundry.utils.randomID(8), label: "", value: 0, appliesTo: [] });
  Object.assign(edited[Math.min(index, edited.length - 1)], changes);
  return edited;
}

/**
 * The options without one row.
 * @param {Object[]} options - The item's rollOptions
 * @param {Number} index - The row to drop
 * @returns {Object[]} The options to store
 */
export function removeRollOption(options = [], index) {
  return foundry.utils.deepClone(Array.isArray(options) ? options : []).filter((option, at) => at !== index);
}

/**
 * The part of the dialog for a bonus to a kind of special skill - Hardware, Exotic Skill: Disguise:
 * a line saying which kind is meant and a tick box per special skill of the item's bearer.
 * @param {Object} option - The option
 * @param {Item} item - The item
 * @returns {String} The markup, empty for any other bonus or an item nobody bears
 */
export function specialSkillsContent(option, item) {
  const actor = item?.parent;
  if (!option.specialSkill || !actor?.items) return "";
  const skills = Array.from(actor.items).filter(entry => entry.type === "specialSkill").map(entry => entry.name).sort();
  const chosen = new Set(option.specialSkills ?? []);
  const boxes = skills.map((name, index) => {
    const field = `option-special-${index}`;
    return `<div class="form-group"><input type="checkbox" class="sheet" id="${field}" name="specialSkill" value="${escapeText(name)}"${chosen.has(name) ? " checked" : ""}/><label class="resource-label" for="${field}">${escapeText(name)}</label></div>`;
  }).join("");
  const kind = game.i18n.format(`ep2e.dialog.wareSkills.kind.${option.specialSkill}`, { ware: escapeText(item.name), bonus: escapeText(game.i18n.localize(option.label ?? "")) });
  const list = skills.length ? `<div class="ep-option-tests">${boxes}</div>` : `<p>${game.i18n.localize("ep2e.dialog.wareSkills.noSkills")}</p>`;
  return `<h3 class="subheader dialog">${game.i18n.localize("ep2e.item.ware.skillSetup.headline")}</h3><p class="hint">${kind}</p>${list}`;
}

/**
 * The dialog's content: a tick box per test, grouped, a field for skills the list does not name,
 * and for a bonus to a kind of special skill the bearer's special skills.
 * @param {Object} option - The option
 * @param {Item} [item] - The item the option is on
 * @returns {HTMLElement} The content
 */
function testsContent(option, item = null) {
  const tests = rollOptionTests();
  const chosen = new Set((option.appliesTo ?? []).map(key => String(key).toLowerCase()));
  const other = [...chosen].filter(key => !tests.some(test => test.key === key));
  const group = id => {
    const boxes = tests.filter(test => test.group === id)
      .map(test => ({ ...test, name: game.i18n.localize(test.label) }))
      .sort((a, b) => (id === "skills" ? a.name.localeCompare(b.name) : 0))
      .map(test => {
        const field = `option-test-${test.key.replace(/\s+/g, "-")}`;
        return `<div class="form-group"><input type="checkbox" class="sheet" id="${field}" name="test" value="${escapeText(test.key)}"${chosen.has(test.key) ? " checked" : ""}/><label class="resource-label" for="${field}">${escapeText(test.name)}</label></div>`;
      }).join("");
    return `<h3 class="subheader dialog">${game.i18n.localize(`ep2e.item.rollOptions.group.${id}`)}</h3><div class="ep-option-tests">${boxes}</div>`;
  };
  const element = document.createElement("div");
  element.innerHTML = `<p class="hint">${game.i18n.localize("ep2e.item.rollOptions.testsHint")}</p>
    ${group("aptitudes")}${group("skills")}${group("kinds")}
    <div class="form-group">
      <input type="text" name="otherTests" onFocus="this.select()" value="${escapeText(other.join(", "))}" placeholder="${game.i18n.localize("ep2e.item.rollOptions.other")}" style="min-width: 100%;"/>
    </div>
    <p class="hint">${game.i18n.localize("ep2e.item.rollOptions.otherHint")}</p>
    ${specialSkillsContent(option, item)}`;
  return element;
}

/**
 * Asks which tests an optional bonus is offered in, and for a bonus to a kind of special skill
 * which of the bearer's special skills are of that kind.
 * @param {Object} option - The option
 * @param {Item} [item] - The item the option is on
 * @returns {Promise<Object|null>} What to set on the option: appliesTo (empty for every test) and,
 *   where the bearer was asked, specialSkills; null when cancelled
 */
export async function pickOptionTests(option, item = null) {
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.format("ep2e.item.rollOptions.testsHeader", { name: game.i18n.localize(option.label ?? "") }) },
    classes: ["ep2e-primary-right"],
    content: testsContent(option, item),
    buttons: [
      {
        action: "confirm",
        label: game.i18n.localize("ep2e.actorSheet.button.confirm"),
        default: true,
        callback: (event, button) => {
          const ticked = Array.from(button.form.querySelectorAll("input[name=test]:checked")).map(box => box.value);
          const other = String(button.form.elements.otherTests.value ?? "").split(",").map(name => name.trim().toLowerCase()).filter(Boolean);
          const changes = { appliesTo: [...new Set([...ticked, ...other])] };
          if (option.specialSkill && item?.parent?.items) changes.specialSkills = Array.from(button.form.querySelectorAll("input[name=specialSkill]:checked")).map(box => box.value);
          return { changes };
        }
      },
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => ({ cancelled: true }) }
    ],
    position: { width: 420 },
    modal: true,
    rejectClose: false
  });
  return result?.changes ?? null;
}

// Ware whose bonus applies to a special skill - Fractal Digits to Hardware, Skinflex to Exotic
// Skill: Disguise. Special skills are named freely ("HW: Robotics"), so the player says once, per
// ware, which of their special skills are meant; the choice is kept on the ware's options.

const SETUP_CARD = "systems/eclipsephase/templates/chat/ware-setup.html";

/**
 * Whether a ware item has a bonus for a kind of special skill.
 * @param {Item} item - The item
 * @returns {Boolean} True for ware with at least one such option
 */
export function hasSkillOptions(item) {
  return item?.type === "ware" && (item.system?.rollOptions ?? []).some(option => option.specialSkill);
}

/**
 * Whether the player still has to say which special skills a ware's bonus is for.
 * @param {Item} item - The item
 * @returns {Boolean} True until the choice was made once
 */
export function needsSkillSetup(item) {
  return hasSkillOptions(item) && item.getFlag?.("eclipsephase", "specialSkillsSet") !== true;
}

/**
 * The ware on an actor still waiting for that choice.
 * @param {Actor} actor - The actor
 * @returns {Item[]} The ware items
 */
export function wareAwaitingSetup(actor) {
  return Array.from(actor?.items ?? []).filter(needsSkillSetup);
}

/**
 * Writes the player's choice into the ware: each special-skill option gets the names of the
 * special skills it applies to, and the ware is marked as set up.
 * @param {Item} item - The ware
 * @param {Object} picks - Option id to the chosen special skill names
 * @returns {Promise<Item>} The ware
 */
export async function applySkillPicks(item, picks) {
  const rollOptions = (item.system.rollOptions ?? []).map(option =>
    option.specialSkill ? { ...option, specialSkills: picks[option.id] ?? [] } : option);
  await item.update({ "system.rollOptions": rollOptions, "flags.eclipsephase.specialSkillsSet": true });
  return item;
}

/**
 * The dialog's content: per special-skill option, a line saying what kind is meant, then a
 * checkbox for each of the actor's special skills.
 * @param {Actor} actor - The actor
 * @param {Item} item - The ware
 * @returns {HTMLElement} The content
 */
function setupContent(actor, item) {
  const skills = Array.from(actor.items ?? []).filter(entry => entry.type === "specialSkill").map(entry => entry.name).sort();
  const sections = item.system.rollOptions.filter(option => option.specialSkill).map(option => {
    const chosen = new Set(option.specialSkills ?? []);
    const boxes = skills.map((name, index) => {
      const id = `ware-skill-${escapeText(option.id)}-${index}`;
      return `<div class="form-group"><input type="checkbox" class="sheet" id="${id}" name="${escapeText(option.id)}" value="${escapeText(name)}"${chosen.has(name) ? " checked" : ""}/><label class="resource-label" for="${id}">${escapeText(name)}</label></div>`;
    }).join("");
    return `<p class="hint">${game.i18n.format(`ep2e.dialog.wareSkills.kind.${option.specialSkill}`, { ware: escapeText(item.name), bonus: game.i18n.localize(option.label) })}</p>${boxes}`;
  });
  const element = document.createElement("div");
  element.innerHTML = skills.length ? sections.join("") : `<p>${game.i18n.localize("ep2e.dialog.wareSkills.noSkills")}</p>`;
  return element;
}

/**
 * Asks which of the actor's special skills a ware's bonus applies to, and keeps the answer on the
 * ware. An actor without special skills is not asked; the ware is still marked, and the choice can
 * be made later from the ware's sheet, where the bonus is configured.
 * @param {Actor} actor - The actor
 * @param {Item} item - The ware
 * @returns {Promise<Boolean>} True once the choice is kept, false when cancelled
 */
export async function pickSpecialSkills(actor, item) {
  if (!hasSkillOptions(item)) return false;
  const skills = Array.from(actor.items ?? []).filter(entry => entry.type === "specialSkill");
  if (!skills.length) {
    await applySkillPicks(item, {});
    return true;
  }
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.format("ep2e.dialog.wareSkills.header", { ware: item.name }) },
    classes: ["ep2e-primary-right"],
    content: setupContent(actor, item),
    buttons: [
      {
        action: "confirm",
        label: game.i18n.localize("ep2e.actorSheet.button.confirm"),
        default: true,
        callback: (event, button) => {
          const picks = {};
          for (const box of button.form.querySelectorAll("input[type=checkbox]:checked")) (picks[box.name] ??= []).push(box.value);
          return { picks };
        }
      },
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => ({ cancelled: true }) }
    ],
    position: { width: 380 },
    modal: true,
    rejectClose: false
  });
  if (!result?.picks) return false;
  await applySkillPicks(item, result.picks);
  return true;
}

/**
 * The entries a setup card lists for one user: every ware still waiting on the characters they own.
 * @param {User} user - The user
 * @returns {Object[]} actorUuid, itemId and label per ware
 */
export function setupEntries(user) {
  return game.actors.filter(actor => actor.type === "character" && actor.testUserPermission?.(user, "OWNER"))
    .flatMap(actor => wareAwaitingSetup(actor).map(item => ({ actorUuid: actor.uuid, itemId: item.id, label: `${actor.name}: ${item.name}` })));
}

registerCard("wareSetup", { render: state => setupCardContent(state.entries) });

/**
 * Renders a setup card: a button for each ware still waiting, or the note that all is done.
 * @param {Object[]} entries - What setupEntries listed
 * @returns {Promise<String>} The card's content
 */
async function setupCardContent(entries) {
  const open = [];
  for (const entry of entries) {
    const actor = fromUuidSync?.(entry.actorUuid);
    const item = actor?.items?.get?.(entry.itemId);
    if (item && needsSkillSetup(item)) open.push(entry);
  }
  return foundry.applications.handlebars.renderTemplate(SETUP_CARD, { entries: open, done: !open.length });
}

/**
 * Posts the card asking a user to set up the ware their characters carried into this version,
 * whispered to that user alone.
 * @param {User} [user] - The user, the current one by default
 * @returns {Promise<ChatMessage|null>} The card, or null when nothing waits
 */
export async function postWareSetupCard(user = game.user) {
  const entries = setupEntries(user);
  if (!entries.length) return null;
  return ChatMessage.create({
    speaker: { alias: "System" },
    whisper: [user.id],
    content: await renderCard("wareSetup", { entries }),
    flags: { eclipsephase: { wareSetup: { entries } } }
  });
}

/**
 * Answers a setup button: asks for the special skills, then redraws every setup card of the user,
 * so the button is gone - and "all done" shows once nothing is left.
 * @param {String} actorUuid - The actor
 * @param {String} itemId - The ware
 * @returns {Promise<void>} Resolves once the choice is kept and the cards redrawn
 */
export async function setupFromCard(actorUuid, itemId) {
  const actor = await fromUuid(actorUuid);
  const item = actor?.items?.get(itemId);
  if (!item || !(await pickSpecialSkills(actor, item))) return;
  for (const message of game.messages.filter(entry => entry.getFlag?.("eclipsephase", "wareSetup") && entry.isOwner)) {
    await updateCard(message, "wareSetup");
  }
}
