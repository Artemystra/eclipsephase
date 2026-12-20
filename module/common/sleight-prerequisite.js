import { confirmation, findCompendiumItem } from "./general-sheet-functions.js";
import { getStrainFamily, listStrainFamilies } from "../rolls/strain-families.js";
import { getBodyBindingInfo } from "./morp-functions.js";

// The tier trait each kind of sleight asks for; a higher tier includes the lower ones.
const REQUIRED_TIER = { chi: 1, gamma: 2, epsilon: 3 };

/**
 * The tier a sleight needs: 1 for chi, 2 for gamma, 3 for epsilon.
 * @param {String} psiType - The sleight's kind
 * @returns {Number} The tier
 */
function requiredTier(psiType) {
  return REQUIRED_TIER[psiType] ?? 2;
}

// The tier traits of one family, by tier, as plain names.
export function tierTraitNames(family) {
  const traits = getStrainFamily(family).tierTraits;
  return Object.fromEntries(Object.entries(traits).map(([tier, trait]) => [tier, trait.name]));
}

// Every registered family other than the given one.
function otherFamilies(family) {
  return listStrainFamilies().filter(entry => entry.id !== family);
}

/**
 * The tier trait a sleight needs and the actor lacks - Psi I for a chi sleight, Psi II for a gamma
 * one, Psi III for an epsilon one; an actor with that tier or a higher one needs nothing, and so
 * does one whose family registers no such tier.
 * @param {Actor} actor - The actor
 * @param {Object} itemData - The sleight's data
 * @returns {Object|null} trait ({name, pack}) and lowerOwned, the highest lower tier trait the actor owns, or null when none is needed
 */
export function neededTierTrait(actor, itemData) {
  const traits = getStrainFamily(itemData.system?.strainFamily ?? "psi").tierTraits;
  const ownedTrait = (name) => actor.items.find(i => i.type === "traits" && i.name === name);
  const highest = Object.keys(traits).map(Number).filter(tier => ownedTrait(traits[tier].name)).reduce((top, tier) => Math.max(top, tier), 0);
  const tier = requiredTier(itemData.system?.psiType);
  if (highest >= tier || !traits[tier]) return null;
  return { trait: traits[tier], lowerOwned: highest ? ownedTrait(traits[highest].name) : null };
}

/**
 * Puts a morph tier trait on the body the actor is sleeved in, as a granted trait is placed.
 * @param {Actor} actor - The actor
 * @param {Object} data - The trait's data, changed in place
 * @returns {Object} The data
 */
function placeTierTrait(actor, data) {
  if (data.system?.morph !== true || data.system?.ego === true) return data;
  const { bodies, boundToFor } = getBodyBindingInfo(actor);
  const body = bodies.find(entry => entry.id === actor.system?.activeMorph) ?? bodies[0];
  if (body || actor.type !== "character") data.system.boundTo = body ? boundToFor(body) : "activeMorph";
  return data;
}

/**
 * Whether the actor carries a tier trait of a strain family other than the given one - Ki for a
 * psi sleight.
 * @param {Actor} actor - The actor
 * @param {String} family - The sleight's strain family
 * @returns {Boolean} True when a trait of another family is owned
 */
export function ownsOtherFamily(actor, family = "psi") {
  return otherFamilies(family)
    .flatMap(entry => Object.values(entry.tierTraits))
    .some(trait => actor.items.find(i => i.type === "traits" && i.name === trait.name));
}

/**
 * The compendium document of a tier trait.
 * @param {Object} trait - {name, pack}
 * @returns {Promise<Item|null>} The trait, or null when the compendium lacks it
 */
export function findTrait(trait) {
  return findCompendiumItem(trait.pack, trait.name);
}

/**
 * Prompts to add or upgrade the prerequisite Psi/Ki trait for a sleight being dropped onto an
 * actor. Blocks the drop if the actor already carries a trait from the opposite family, and when
 * the prompt is turned down: without its trait the sleight stays off the sheet.
 * @param {Actor} actor - The actor the sleight is dropped on
 * @param {Object} itemData - The sleight's data
 * @returns {Promise<boolean>} false if the drop should be cancelled, true otherwise
 */
export async function checkSleightPrerequisite(actor, itemData) {
  const family = itemData.system?.strainFamily ?? "psi";
  const traits = getStrainFamily(family).tierTraits;

  const ownedTrait = (name) => actor.items.find(i => i.type === "traits" && i.name === name);
  const hasOpposite = otherFamilies(family)
    .flatMap(entry => Object.values(entry.tierTraits))
    .some(trait => ownedTrait(trait.name));
  if (hasOpposite) {
    await confirmation(
      game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded"),
      game.i18n.localize("ep2e.psi.popUp.prerequisiteConflictHeadline"),
      "ep2e.psi.popUp.prerequisiteConflictCopy",
      undefined,
      "",
      "ep2e.actorSheet.button.confirm",
      true
    );
    return false;
  }

  const needed = neededTierTrait(actor, itemData);
  if (!needed) return true;
  const { trait: targetTrait, lowerOwned } = needed;
  const targetName = targetTrait.name;
  const { confirm } = await confirmation(
    game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded"),
    game.i18n.localize("ep2e.psi.popUp.prerequisiteHeadline"),
    lowerOwned ? "ep2e.psi.popUp.prerequisiteUpgradeCopy" : "ep2e.psi.popUp.prerequisiteAddCopy",
    undefined,
    "",
    "ep2e.actorSheet.button.confirm",
    false,
    false,
    "ep2e.psi.popUp.prerequisiteBoxLabel",
    targetName
  );
  if (!confirm) return false;

  const traitDoc = await findTrait(targetTrait);
  if (!traitDoc) {
    ui.notifications.warn(game.i18n.format("ep2e.psi.popUp.prerequisiteMissing", { trait: targetName }));
    return true;
  }

  await actor.createEmbeddedDocuments("Item", [placeTierTrait(actor, traitDoc.toObject())]);
  if (lowerOwned) await actor.deleteEmbeddedDocuments("Item", [lowerOwned.id]);
  return true;
}
