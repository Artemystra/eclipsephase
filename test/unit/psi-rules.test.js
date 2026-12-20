import { getStrainFamily, resetStrainFamilies, registerCoreStrainFamilies, registerStrainFamily } from "../../module/rolls/strain-families.js";
import { strainSubstrate } from "../../module/common/morp-functions.js";
import { tierTraitNames, neededTierTrait, checkSleightPrerequisite, findTrait } from "../../module/common/sleight-prerequisite.js";
import { resolvePhysicalDamageFormula, bringExsurgentTrait, npcOnly } from "../../module/rolls/psi.js";
import EPactorSheet from "../../module/actor/EPactorSheet.js";
import { makeActor, loadPackItem, registerSystemPacks, resetWorld, seedDialogs } from "../setup/factories.js";

const CYBERBRAIN = "flags.eclipsephase.grantsCyberbrain";

/**
 * A character sleeved in one body, optionally carrying a Cyberbrain, optionally out jamming a drone.
 * @param {Object} options - nervousSystem is "bio", "synth" or "info"; cyberbrain and jamming are flags
 * @returns {Object} A stand-in actor carrying only what the substrate rules read
 */
function sleeved({ nervousSystem = "bio", cyberbrain = false, jamming = false } = {}) {
  const morph = { id: "morph1", type: "morph", system: { type: nervousSystem } };
  const ware = {
    type: "ware",
    system: { boundTo: "morph1" },
    effects: [{ changes: [{ key: CYBERBRAIN }] }]
  };
  const items = cyberbrain ? [morph, ware] : [morph];
  return {
    type: "character",
    system: { activeMorph: "morph1" },
    flags: jamming ? { eclipsephase: { jammedDrone: "drone1" } } : {},
    items: {
      get: id => items.find(i => i.id === id) ?? null,
      some: fn => items.some(fn)
    }
  };
}

beforeEach(() => {
  resetStrainFamilies();
  registerCoreStrainFamilies();
});

describe("which bodies each strain family works in", () => {
  const cases = [
    // body, cyberbrain, jamming, blocked, penalised
    ["psi", "bio", false, false, false, false],
    ["psi", "synth", false, false, false, true],
    ["psi", "bio", true, false, true, false],
    ["psi", "synth", true, false, true, false],
    ["psi", "info", false, false, true, false],
    ["psi", "bio", false, true, false, false],
    ["psi", "synth", false, true, false, true],
  ];

  test.each(cases)("%s in a %s body, cyberbrain %p, jamming %p", (family, nervousSystem, cyberbrain, jamming, blocked, penalised) => {
    const substrate = strainSubstrate(sleeved({ nervousSystem, cyberbrain, jamming }), family);
    expect(substrate.blocked).toBe(blocked);
    expect(substrate.penalised).toBe(penalised);
  });

  test("a family nobody registered is blocked whatever the body", () => {
    const substrate = strainSubstrate(sleeved({ nervousSystem: "bio" }), "gamma-wave");
    expect(substrate.blocked).toBe(true);
    expect(substrate.reasonKey).toEqual("ep2e.roll.announce.strainFamilyMissing");
  });

  test("jamming a drone no longer blocks psi: the ego's own brain stays on its sheet", () => {
    const substrate = strainSubstrate(sleeved({ jamming: true }), "psi");
    expect([substrate.blocked, substrate.jamBlocked]).toEqual([false, false]);
  });
});

describe("the key each family explains itself with", () => {
  test("a blocked roll names the family's own reason", () => {
    expect(strainSubstrate(sleeved({ cyberbrain: true }), "psi").reasonKey).toEqual("ep2e.roll.announce.psi.noBioBrain");
  });

  test("the sheet tooltip is a separate, shorter key", () => {
    expect(strainSubstrate(sleeved({ cyberbrain: true }), "psi").tooltipKey).toEqual("ep2e.roll.announce.psi.substrateBlockedTooltip");
  });

  test("the mismatch penalty reads from the family, not from the id", () => {
    expect(getStrainFamily("psi").mismatchKey).toEqual("ep2e.roll.announce.psi.substrateMismatch");
  });
});

describe("the prerequisite traits a sleight asks for", () => {
  test("the core family offers its own three tiers", () => {
    expect(tierTraitNames("psi")).toEqual({ 1: "Psi I", 2: "Psi II", 3: "Psi III" });
  });

  test("an unregistered family offers none", () => {
    expect(tierTraitNames("gamma-wave")).toEqual({});
  });
});

describe("the physical damage a sleight's Infection Test deals", () => {
  test.each([
    [true, true, "2d6"],
    [false, true, "1d6"],
    [true, false, "1d6"],
    [false, false, null]
  ])("pushed %p with the virus rolling a 1 %p deals %p", (pushed, virusRolledOne, expected) => {
    expect(resolvePhysicalDamageFormula(pushed, virusRolledOne)).toEqual(expected);
  });
});

describe("the Psi skill on the sheet shows only while the actor has Psi", () => {
  const SKILLS_TAB = "systems/eclipsephase/templates/actor/partials/tabs/skills-tab.html";
  const PSI_ROW = 'name="system.skillsMox.psi.value"';

  /**
   * The skills tab as the sheet renders it for an actor.
   * @param {Actor} actor - The actor
   * @returns {Promise<String>} The tab's HTML
   */
  async function skillsTab(actor) {
    const sheet = Object.create(EPactorSheet.prototype);
    Object.defineProperty(sheet, "document", { value: actor });
    sheet.tabGroups = {};
    sheet._prepareTabs = () => ({});
    const context = await sheet._prepareContext({});
    return foundry.applications.handlebars.renderTemplate(SKILLS_TAB, { ...context, tabs: { primary: { skills: { active: true } } } });
  }

  const sleight = { _id: "s1", name: "Sense", type: "aspect", system: { psiType: "chi", strainFamily: "psi" } };

  test.each(["character", "npc", "goon"])("a %s without Psi has no Psi row, and keeps its stored value", async type => {
    const actor = makeActor({ type, system: { skillsMox: { psi: { value: 40, specname: "Mind Reading" } } } });
    const html = await skillsTab(actor);

    expect(html).not.toContain(PSI_ROW);
    expect(html).toContain('name="system.skillsMox.deceive.value"');
    expect([actor.system.skillsMox.psi.value, actor.system.skillsMox.psi.specname]).toEqual([40, "Mind Reading"]);
  });

  test.each(["character", "npc", "goon"])("a %s shows the row with the Psi trait or with a sleight", async type => {
    const withTrait = makeActor({ type, packItems: ["traits/Psi_I_83tBlZ4bxSp0flhu.json"] });
    const withSleight = makeActor({ type, items: [sleight] });

    expect([await skillsTab(withTrait), await skillsTab(withSleight)].map(html => html.includes(PSI_ROW))).toEqual([true, true]);
  });
});

describe("the tier a sleight asks for, up to Psi III for an epsilon sleight (Core p.386)", () => {
  const STRIP_MEMORY = "psi-sleights/Strip_Memory_9l1keE60R75uLBwb.json";
  const PSYCHIC_STAB = "psi-sleights/Psychic_Stab_tBGTxks2mjQgtmDL.json";
  const PSI_II = "traits/Psi_II_TY0Nu1Aat61Vz1qK.json";
  const PSI_III = "traits/Psi_III_76L2ilXZtABhZ6yD.json";

  beforeEach(() => {
    resetWorld();
    resetStrainFamilies();
    registerCoreStrainFamilies();
    registerSystemPacks();
  });

  afterEach(() => { delete game.eclipsephase.testing; });

  /**
   * An NPC sleeved in one biomorph, carrying the given compendium traits.
   * @param {String[]} packItems - Compendium sources of its traits
   * @returns {Actor} The NPC
   */
  function npc(packItems = []) {
    return makeActor({ type: "npc", name: "Exsurgent", system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Body", type: "morph", system: { type: "bio" } }], packItems });
  }

  test("every tier trait of the core family is in the traits compendium", async () => {
    const found = await Promise.all(Object.values(getStrainFamily("psi").tierTraits).map(trait => findTrait(trait)));

    expect(found.map(trait => trait?.name)).toEqual(["Psi I", "Psi II", "Psi III"]);
  });

  test("an epsilon sleight asks for Psi III, in place of the Psi II its bearer has", () => {
    const owner = npc([PSI_II]);
    const needed = neededTierTrait(owner, loadPackItem(STRIP_MEMORY));

    expect(needed.trait.name).toBe("Psi III");
    expect(needed.lowerOwned.name).toBe("Psi II");
    expect(neededTierTrait(npc(), loadPackItem(STRIP_MEMORY))).toMatchObject({ trait: { name: "Psi III" }, lowerOwned: null });
  });

  test("Psi III includes chi and gamma, so its bearer is asked for nothing", () => {
    const owner = npc([PSI_III]);
    const chi = { name: "Chi", type: "aspect", system: { psiType: "chi", strainFamily: "psi" } };

    expect([chi, loadPackItem(PSYCHIC_STAB), loadPackItem(STRIP_MEMORY)].map(sleight => neededTierTrait(owner, sleight))).toEqual([null, null, null]);
  });

  test("a family with two tiers asks for its second on a gamma sleight and never for a third", () => {
    registerStrainFamily("twotier", { tierTraits: { 1: { name: "Two I", pack: "x" }, 2: { name: "Two II", pack: "x" } } });
    const owner = makeActor({ type: "npc", name: "Two", items: [{ _id: "t1", name: "Two I", type: "traits", system: { ego: true } }] });
    const sleight = psiType => ({ name: "S", type: "aspect", system: { psiType, strainFamily: "twotier" } });

    expect(neededTierTrait(owner, sleight("gamma"))).toMatchObject({ trait: { name: "Two II" }, lowerOwned: { name: "Two I" } });
    expect(neededTierTrait(owner, sleight("epsilon"))).toBeNull();
  });

  test("taking Psi III on a drop puts it on the NPC's body in place of Psi II", async () => {
    game.eclipsephase.testing = { autoConfirm: true };
    const owner = npc([PSI_II]);

    expect(await checkSleightPrerequisite(owner, loadPackItem(STRIP_MEMORY))).toBe(true);

    const traits = owner.items.filter(item => item.type === "traits");
    expect(traits.map(item => item.name)).toEqual(["Psi III"]);
    expect(traits[0].system.boundTo).toBeTruthy();
    expect(owner.system.additionalSystems.hasPsi).toBe(3);
  });

  test("turning the trait down leaves the sheet as it was: no trait, and the drop is called off", async () => {
    seedDialogs(false, false);
    const bare = npc();
    const tiered = npc([PSI_II]);

    expect(await checkSleightPrerequisite(bare, loadPackItem(PSYCHIC_STAB))).toBe(false);
    expect(await checkSleightPrerequisite(tiered, loadPackItem(STRIP_MEMORY))).toBe(false);

    expect(bare.items.filter(item => item.type === "traits")).toHaveLength(0);
    expect(tiered.items.filter(item => item.type === "traits").map(item => item.name)).toEqual(["Psi II"]);
  });

  test("Psi III brings the Exsurgent trait along on the same body, and only once", async () => {
    game.eclipsephase.testing = { autoConfirm: true };
    const owner = npc();
    await checkSleightPrerequisite(owner, loadPackItem(STRIP_MEMORY));
    const psiThree = owner.items.find(item => item.name === "Psi III");

    const brought = await bringExsurgentTrait(psiThree);

    expect(brought.name).toBe("Exsurgent");
    expect(brought.system.boundTo).toBe(psiThree.system.boundTo);
    expect(npcOnly(brought)).toBe(true);
    expect(await bringExsurgentTrait(psiThree)).toBeNull();
    expect(owner.items.filter(item => item.name === "Exsurgent")).toHaveLength(1);
  });

  test("no other trait brings the Exsurgent trait", async () => {
    const owner = npc([PSI_II]);

    expect(await bringExsurgentTrait(owner.items.find(item => item.name === "Psi II"))).toBeNull();
    expect(owner.items.some(item => item.name === "Exsurgent")).toBe(false);
  });
});

describe("the Psi tab of an exsurgent", () => {
  const PSI_TAB = "systems/eclipsephase/templates/actor/partials/tabs/psi-tab.html";

  /**
   * The Psi tab as the sheet renders it for an actor.
   * @param {Actor} actor - The actor
   * @returns {Promise<Object>} html and the sheet's context
   */
  async function psiTab(actor) {
    const sheet = Object.create(EPactorSheet.prototype);
    Object.defineProperty(sheet, "document", { value: actor });
    sheet.tabGroups = {};
    sheet._prepareTabs = () => ({});
    const context = await sheet._prepareContext({});
    const html = await foundry.applications.handlebars.renderTemplate(PSI_TAB, { ...context, strainDetailsPartial: "", tabs: { primary: { psi: { active: true } } } });
    return { html, context };
  }

  /**
   * An actor carrying the compendium's Psi III, Strip Memory and Psychic Stab, or the sleights alone.
   * @param {String} type - "npc" or "goon"
   * @param {Boolean} exsurgent - Whether it carries Psi III
   * @returns {Actor} The actor
   */
  function carrier(type, exsurgent) {
    const packItems = ["psi-sleights/Strip_Memory_9l1keE60R75uLBwb.json", "psi-sleights/Psychic_Stab_tBGTxks2mjQgtmDL.json"];
    if (exsurgent) packItems.push("traits/Psi_III_76L2ilXZtABhZ6yD.json");
    return makeActor({ type, name: "Carrier", packItems });
  }

  test("lists its epsilon sleights apart from its gamma ones, each with a roll button", async () => {
    const { html } = await psiTab(carrier("npc", true));
    const epsilon = html.indexOf("ep2e.psi.epsilonHeadline");
    const gamma = html.indexOf("ep2e.psi.gammaHeadline");

    expect(epsilon).toBeGreaterThan(-1);
    expect(gamma).toBeGreaterThan(epsilon);
    expect(html.slice(epsilon, gamma)).toContain("Strip Memory");
    expect(html.slice(epsilon, gamma)).toContain('data-rolledfrom="psiSleight"');
    expect(html.slice(gamma)).toContain("Psychic Stab");
  });

  test("shows no Infection bookkeeping, where an NPC that is a plain async keeps it", async () => {
    const exsurgent = await psiTab(carrier("npc", true));
    const plain = await psiTab(carrier("npc", false));

    expect([exsurgent.context.infectionShown, plain.context.infectionShown]).toEqual([false, true]);
    expect(exsurgent.html).not.toContain("ep2e.psi.infectionHeadline");
    expect(plain.html).toContain("ep2e.psi.infectionHeadline");
  });
});
