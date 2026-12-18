import { drugBlockingPsi } from "./modifiers.js";
import { PSI_TARGETING, PSI_TRAITS } from "./psi.js";
const strainFamilies = new Map();

const MISSING_FAMILY_KEY = "ep2e.roll.announce.strainFamilyMissing";

const PERMISSIVE_SUBSTRATE = () => ({ blocked: false, jamBlocked: false, penalised: false, reasonKey: "", tooltipKey: "" });

const OPEN_TARGETING = { refuses: () => null, modifiers: () => [], doublesRange: () => false, resist: { aptitude: "wil", pool: "Moxie" }, durationAptitude: "wil" };

const MISSING_SUBSTRATE = () => ({ blocked: true, jamBlocked: false, penalised: false, reasonKey: MISSING_FAMILY_KEY, tooltipKey: MISSING_FAMILY_KEY });

/**
 * Reports a rejected registration without throwing, so one broken module cannot stop the system
 * from loading.
 * @param {String} what - The registration that was rejected
 * @param {String} reason - Why it was rejected
 * @returns {Boolean} Always false, so callers can return it directly
 */
function reject(what, reason) {
  console.error(`Eclipse Phase | ${what} was not registered: ${reason}`);
  return false;
}

/**
 * Registers a strain family, so everything that differs between Psi and Ki is described in one
 * entry instead of branched on by id. Only the differences belong here - infection rate, push
 * economy, the Chi and Gamma mechanics and the aspect item type are shared by every family.
 * @param {String} id - The value a sleight carries in system.strainFamily
 * influence(result, {strainLabel, archetypeData, actorModel, stress}) returns what the infection card
 * should say - {label, copy, withRule} - or null when the family has nothing for that result; stress
 * is true when the async's feedback is stress. Every family resolves its own, so no family is ever
 * routed into another's rules.
 * @param {String} id - The value a sleight carries in system.strainFamily
 * targeting says who a family's sleights work on: refuses(actor, kinds) names the kind refused, or null;
 * modifiers(actor, kinds, async) lists { text, value } for the async's test against that target; doublesRange(actor) doubles the range categories;
 * resist names the aptitude and pool a target resists with; durationAptitude what a sleight's span counts in.
 * labels holds the keys of the family's own wording: spendRez and infection.
 * @param {Object} definition - May hold label, tabLabel, substrate, subStrains, influence, tierTraits, feedback, mismatchKey, dataPath, detailsPartial, targeting and labels
 * @returns {Boolean} Whether the family was registered
 */
export function registerStrainFamily(id, definition = {}) {
  if (typeof id !== "string" || !id) return reject("A strain family", "its id must be a non-empty string");
  if (strainFamilies.has(id)) return reject(`Strain family "${id}"`, "that id is already taken");
  if (definition.substrate !== undefined && typeof definition.substrate !== "function") {
    return reject(`Strain family "${id}"`, "substrate must be a function");
  }

  strainFamilies.set(id, {
    id,
    label: definition.label ?? "",
    tabLabel: definition.tabLabel ?? "",
    substrate: definition.substrate ?? PERMISSIVE_SUBSTRATE,
    subStrains: definition.subStrains ?? {},
    influence: typeof definition.influence === "function" ? definition.influence : null,
    tierTraits: definition.tierTraits ?? {},
    feedback: definition.feedback ?? { target: "physical", copyKey: "" },
    mismatchKey: definition.mismatchKey ?? "",
    dataPath: definition.dataPath ?? "system.subStrain.byArchetype",
    detailsPartial: definition.detailsPartial ?? "",
    targeting: { ...OPEN_TARGETING, ...(definition.targeting ?? {}) },
    labels: definition.labels ?? {}
  });
  return true;
}

/**
 * The definition registered for one strain family. A family a sleight names but nobody registered
 * answers with a missing marker rather than undefined, so every caller has something to branch on
 * and can refuse the roll instead of quietly treating it as Psi.
 * @param {String} id - The strain family id
 * @returns {Object} The definition, or an object carrying missing: true
 */
export function getStrainFamily(id) {
  return strainFamilies.get(id) ?? { id, missing: true, substrate: MISSING_SUBSTRATE, tierTraits: {}, subStrains: {}, influence: null, mismatchKey: "", dataPath: "", detailsPartial: "", targeting: OPEN_TARGETING, labels: {} };
}

/**
 * Every registered strain family, in registration order.
 * @returns {Object[]} The definitions
 */
export function listStrainFamilies() {
  return Array.from(strainFamilies.values());
}

/**
 * Whether a family is registered at all.
 * @param {String} id - The strain family id
 * @returns {Boolean} True when a definition exists
 */
export function hasStrainFamily(id) {
  return strainFamilies.has(id);
}

/**
 * Drops every registration. Only for tests, which need a clean registry per case.
 * @returns {void}
 */
export function resetStrainFamilies() {
  strainFamilies.clear();
}

/**
 * Registers the family the core system owns. Ki lives in its own module and registers itself the
 * same way any other module would.
 * @returns {void}
 */
export function registerCoreStrainFamilies() {
  registerStrainFamily("psi", {
    label: "ep2e.item.aspect.table.family.psi",
    tabLabel: "ep2e.actorSheet.rightTabs.psiTab",
    substrate(actor) {
      const { sleevedNervousSystem, chainHasWareMarker, CYBERBRAIN_MARKER } = game.eclipsephase.api.actors;
      const nervousSystem = sleevedNervousSystem(actor);
      const drugBlocked = !!drugBlockingPsi(actor);
      const blocked = drugBlocked || nervousSystem === "info" || chainHasWareMarker(actor, CYBERBRAIN_MARKER);
      const reasonKey = drugBlocked ? "ep2e.roll.announce.psi.blockedByDrug" : "ep2e.roll.announce.psi.noBioBrain";
      const tooltipKey = drugBlocked ? "ep2e.roll.announce.psi.blockedByDrug" : "ep2e.roll.announce.psi.substrateBlockedTooltip";
      return {
        blocked,
        // Jamming no longer blocks Psi: the ego's own body, brain and all, stays on its sheet.
        jamBlocked: false,
        penalised: !blocked && nervousSystem === "synth",
        reasonKey,
        tooltipKey
      };
    },
    subStrains: CONFIG.eclipsephase.strains,
    influence(result, { strainLabel, archetypeData, actorModel, stress = false }) {
      const labels = CONFIG.eclipsephase.psiStrainLabels;

      if (strainLabel === "custom") {
        const custom = actorModel?.strainInfluence?.["influence" + result];
        if (!custom) return null;
        return { label: CONFIG.eclipsephase.otherPsiLabels[custom.label], copy: custom.description, withRule: false };
      }

      if (result === 1 && stress) return { label: "ep2e.psi.effect.stressDamage", copy: "ep2e.psi.effect.takeStress", button: "ep2e.psi.effect.stressDamageButton", withRule: true };
      if (result === 1) return { label: "ep2e.psi.effect.physicalDamage", copy: "ep2e.psi.effect.takeDamage", button: "ep2e.psi.effect.physicalDamageButton", withRule: true };

      const slot = archetypeData?.["influence" + result];
      if (!slot) return null;

      if (result <= 3) {
        if (slot.label === "restrictedBehaviour" && strainLabel === "architect") {
          return { label: labels[slot.label], copy: "ep2e.psi.effect.restrictedBehaviour.relaxation", withRule: true };
        }
        if (slot.label === "restrictedBehaviour" && strainLabel === "haunter") {
          return { label: labels[slot.label], copy: "ep2e.psi.effect.restrictedBehaviour.empathy", withRule: true };
        }
        if (strainLabel === "xenomorph") {
          return { label: labels.enhancedBehaviour, copy: "ep2e.psi.effect.enhancedBehaviour." + slot.description, withRule: true };
        }
        return { label: labels[slot.label], copy: "ep2e.psi.effect." + slot.label + "." + slot.description, withRule: true };
      }

      if (result === 6 && strainLabel === "beast") return { copy: "ep2e.psi.effect.frenzy", withRule: true };
      if (result === 6 && strainLabel === "haunter") return { copy: "ep2e.psi.effect.hallucination", withRule: true };

      return { label: "ep2e.psi.effect.motivation.label", copy: "ep2e.psi.effect.motivation." + slot.description, withRule: true };
    },
    tierTraits: {
      1: { name: "Psi I", pack: "eclipsephase.traits" },
      2: { name: "Psi II", pack: "eclipsephase.traits" },
      3: { name: PSI_TRAITS.psiThree, pack: "eclipsephase.traits" }
    },
    feedback: { target: "physical", copyKey: "ep2e.psi.effect.takeDamage" },
    mismatchKey: "ep2e.roll.announce.psi.substrateMismatch",
    dataPath: "system.subStrain.byArchetype",
    detailsPartial: "systems/eclipsephase/templates/actor/partials/tabs/strain-details-psi.html",
    targeting: PSI_TARGETING
  });
}
