import { checkKeys, doseRollOptions, wareRollOptions, chosenRollOptions, tickableRollOptions, optionValue, replacedDrugs, rollOptionTests, rollOptionTestsText, rollOptionRows, editRollOption, removeRollOption, specialSkillsContent } from "../../module/rolls/modifiers.js";
import EPactor from "../../module/actor/EPactor.js";
import { globalModifiers } from "../../module/rolls/modifiers.js";
import { makeActor, resetWorld, seedRolls } from "../setup/factories.js";

const CR_GAS = {
  _id: "crgas1",
  name: "CR Gas",
  duration: { value: 1, units: "hours" },
  changes: [{ key: "system.mods.globalMod", value: "-20", type: "add" }],
  flags: { eclipsephase: { dose: { name: "CR Gas", rollOptions: [{ id: "sight", label: "ep2e.item.drug.rollOptions.crgasSight", value: -30, appliesTo: ["perceive"], replacesGlobal: true }] } } }
};
const JUICE = {
  _id: "juice1",
  name: "Juice",
  duration: { value: 1, units: "hours" },
  flags: { eclipsephase: { dose: { name: "Juice", rollOptions: [{ id: "fear", label: "ep2e.item.drug.rollOptions.juiceFear", value: 30, appliesTo: ["sav", "wil"] }] } } }
};

beforeEach(() => resetWorld());

describe("what a check answers to", () => {
  test("a skill check by its key, an aptitude check by its aptitude, a Know skill as know and its aptitude", () => {
    const actor = makeActor({ type: "character", items: [{ name: "Know: Chemistry", type: "knowSkill", system: { aptitude: "cog" } }] });

    expect([...checkKeys(actor, { key: "perceive" })]).toEqual(["perceive"]);
    expect([...checkKeys(actor, { key: "system.aptitudes.wil.value", apttype: "wil" })]).toContain("wil");
    expect([...checkKeys(actor, { key: "Know: Chemistry", apttype: "cog" })]).toEqual(expect.arrayContaining(["know", "cog"]));
  });

  test("a special skill as special, whatever it is called, and never as a Know skill", () => {
    const actor = makeActor({ type: "character", items: [{ name: "HW: Robotics", type: "specialSkill", system: { aptitude: "cog" } }] });

    expect([...checkKeys(actor, { key: "HW: Robotics", apttype: "cog" })]).toEqual(expect.arrayContaining(["special", "cog"]));
    expect([...checkKeys(actor, { key: "HW: Robotics" })]).not.toContain("know");
    expect([...checkKeys(actor, { key: "research" })]).toEqual(["research"]);
  });
});

describe("the optional bonuses an item's sheet edits", () => {
  test("every fixed skill and every aptitude can be picked, plus Know and special skills as kinds", () => {
    const tests = rollOptionTests();

    expect(tests.filter(entry => entry.group === "skills").map(entry => entry.key).sort()).toEqual(EPactor.SKILL_DATA.map(entry => entry.skill).sort());
    expect(tests.filter(entry => entry.group === "aptitudes").map(entry => entry.key)).toEqual(["cog", "int", "ref", "sav", "som", "wil"]);
    expect(tests.filter(entry => entry.group === "kinds").map(entry => entry.key)).toEqual(["know", "special"]);
    for (const skill of EPactor.SKILL_DATA) {
      expect(tests.find(entry => entry.key === skill.skill).label).toBe(`ep2e.skills.${skill.category}Skills.${skill.skill}`);
    }
  });

  test("the tests read as names: every test without a list, a name of one's own as written, picked special skills by name", () => {
    expect(rollOptionTestsText({ appliesTo: [] })).toBe("ep2e.item.rollOptions.everyTest");
    expect(rollOptionTestsText({ appliesTo: ["deceive", "WIL", "know", "hw: robotics"] })).toBe("ep2e.skills.moxieSkills.deceive, ep2e.actorSheet.aptitudes.wil, ep2e.item.rollOptions.knowSkills, hw: robotics");
    expect(rollOptionTestsText({ appliesTo: [], specialSkill: "hardware", specialSkills: ["HW: Robotics"] })).toBe("HW: Robotics");
    expect(rollOptionTestsText({ appliesTo: [], specialSkill: "hardware", specialSkills: [] })).toBe("ep2e.item.ware.skillSetup.none");
  });

  test("the rows show each bonus and end with an empty one to write the next into", () => {
    const open = index => ({ index, open: true, name: "", value: "", tests: "" });
    const rows = rollOptionRows([{ id: "a", label: "Climbing", value: 30, appliesTo: ["athletics"] }]);

    expect(rows).toEqual([{ index: 0, open: false, name: "Climbing", value: 30, tests: "ep2e.skills.vigorSkills.athletics" }, open(1)]);
    expect(rollOptionRows(undefined)).toEqual([open(0)]);
  });

  test("the empty row waits until the last bonus has its name and its value, and a sheet that cannot be edited has none", () => {
    const climbing = { id: "a", label: "Climbing", value: 30, appliesTo: [] };

    expect(rollOptionRows([climbing, { id: "b", label: "Sprinting", value: 0, appliesTo: [] }])).toHaveLength(2);
    expect(rollOptionRows([climbing, { id: "b", label: "", value: 20, appliesTo: [] }])).toHaveLength(2);
    expect(rollOptionRows([climbing, { id: "b", label: "Sprinting", value: -10, appliesTo: [] }])).toHaveLength(3);
    expect(rollOptionRows([climbing], false)).toHaveLength(1);
    expect(rollOptionRows([], false)).toEqual([]);
  });

  test("a bonus to a kind of special skill also asks which of its bearer's special skills are of that kind", () => {
    const option = { id: "hw", label: "Fine work", value: 10, appliesTo: [], specialSkill: "hardware", specialSkills: ["HW: Robotics"] };
    const skill = name => ({ name, type: "specialSkill", system: { aptitude: "cog" } });
    const bearer = makeActor({ type: "character", items: [skill("Medicine: Trauma"), skill("HW: Robotics")] });
    const boxes = (bonus, item) => Array.from(specialSkillsContent(bonus, item).matchAll(/name="specialSkill" value="([^"]*)"( checked)?/g)).map(box => [box[1], !!box[2]]);

    expect(boxes(option, { name: "Fractal Digits", parent: bearer })).toEqual([["HW: Robotics", true], ["Medicine: Trauma", false]]);
    expect(specialSkillsContent(option, { name: "Fractal Digits", parent: bearer })).toContain("ep2e.dialog.wareSkills.kind.hardware");
    expect(specialSkillsContent(option, { name: "Fractal Digits", parent: null })).toBe("");
    expect(specialSkillsContent({ ...option, specialSkill: undefined }, { name: "Fractal Digits", parent: bearer })).toBe("");
    const unskilled = specialSkillsContent(option, { name: "Fractal Digits", parent: makeActor({ type: "character" }) });
    expect(unskilled).toContain("ep2e.dialog.wareSkills.noSkills");
    expect(unskilled).not.toContain("name=\"specialSkill\"");
  });

  test("editing a row changes only what was edited and keeps what else the bonus carries", () => {
    const options = [{ id: "studied", label: "ep2e.item.ware.rollOptions.mimicry", value: 30, appliesTo: ["deceive"], replacesFlat: 10 }];

    expect(editRollOption(options, 0, { value: 20 })).toEqual([{ ...options[0], value: 20 }]);
    expect(editRollOption(options, 0, { appliesTo: ["deceive", "kinesics"] })[0]).toMatchObject({ label: "ep2e.item.ware.rollOptions.mimicry", replacesFlat: 10, appliesTo: ["deceive", "kinesics"] });
    expect(options[0].value).toBe(30);
  });

  test("a row past the last starts a new bonus for every test, and dropping a row leaves the others", () => {
    const options = [{ id: "a", label: "Climbing", value: 30, appliesTo: ["athletics"] }];
    const added = editRollOption(options, 1, { label: "Sprinting" }, "new1");

    expect(added).toEqual([options[0], { id: "new1", label: "Sprinting", value: 0, appliesTo: [] }]);
    expect(editRollOption([], 0, { label: "First" }, "new1")).toEqual([{ id: "new1", label: "First", value: 0, appliesTo: [] }]);
    expect(removeRollOption(added, 0)).toEqual([added[1]]);
    expect(removeRollOption(added, 1)).toEqual(options);
    expect(removeRollOption(undefined, 0)).toEqual([]);
    expect(added).toHaveLength(2);
  });
});

describe("the options a running dose offers", () => {
  test("only those that apply to the check, each with a field of its own and its value as shown", () => {
    const actor = makeActor({ type: "character", effects: [CR_GAS, JUICE] });

    const perceive = doseRollOptions(actor, { key: "perceive" });
    const willpower = doseRollOptions(actor, { apttype: "wil", key: "system.aptitudes.wil.value" });

    expect(perceive.map(entry => [entry.drug, entry.field, entry.shown])).toEqual([["CR Gas", "doseOption-crgas1-sight", "-30"]]);
    expect(willpower.map(entry => [entry.drug, entry.shown])).toEqual([["Juice", "+30"]]);
    expect(doseRollOptions(actor, { key: "guns" })).toEqual([]);
  });

  test("a dose switched off offers nothing", () => {
    const actor = makeActor({ type: "character", effects: [{ ...JUICE, disabled: true }] });

    expect(doseRollOptions(actor, { apttype: "wil" })).toEqual([]);
  });

  test("an option for every check is offered on any check, and a chance option shows ±", () => {
    const randomizer = { _id: "rnd1", name: "Randomizer", duration: { value: 1, units: "hours" }, flags: { eclipsephase: { dose: { name: "Randomizer", rollOptions: [{ id: "social", label: "x", value: 10, random: true }] } } } };
    const actor = makeActor({ type: "character", effects: [randomizer] });

    expect(doseRollOptions(actor, { key: "guns" }).map(entry => entry.shown)).toEqual(["±10"]);
  });

  test("only the ticked ones come back from the dialog", () => {
    const actor = makeActor({ type: "character", effects: [CR_GAS, JUICE] });
    const offered = [...doseRollOptions(actor, { key: "perceive" }), ...doseRollOptions(actor, { apttype: "wil" })];

    expect(chosenRollOptions(offered, { "doseOption-crgas1-sight": true, "doseOption-juice1-fear": false }).map(entry => entry.drug)).toEqual(["CR Gas"]);
  });
});

describe("what a ticked option is worth", () => {
  test("its own value, or for a chance option a penalty on a 1 and a bonus on a 2", async () => {
    expect(await optionValue({ value: -30 })).toEqual(-30);
    seedRolls([1, 2]);
    expect(await optionValue({ value: 10, random: true })).toEqual(-10);
    expect(await optionValue({ value: 10, random: true })).toEqual(10);
  });
});

describe("an option that replaces its drug's penalty to all actions", () => {
  test("leaves that drug out of the Intoxicated line, and only that drug", () => {
    const twitch = { name: "Twitch", duration: { value: 1, units: "hours" }, changes: [{ key: "system.mods.globalMod", value: "-20", type: "add" }], flags: { eclipsephase: { dose: { name: "Twitch" } } } };
    const actor = makeActor({ type: "character", effects: [CR_GAS, twitch] });
    const chosen = chosenRollOptions(doseRollOptions(actor, { key: "perceive" }), { "doseOption-crgas1-sight": true });

    const lines = globalModifiers(actor, { exclude: replacedDrugs(chosen) });

    expect(lines).toEqual([{ label: "ep2e.roll.announce.intoxicated", modifier: -20, comment: "Twitch (-20)" }]);
  });

  test("an option that does not replace anything leaves the line whole", () => {
    const actor = makeActor({ type: "character", effects: [CR_GAS, JUICE] });
    const chosen = chosenRollOptions(doseRollOptions(actor, { apttype: "wil" }), { "doseOption-juice1-fear": true });

    expect(replacedDrugs(chosen).size).toEqual(0);
    expect(globalModifiers(actor, { exclude: replacedDrugs(chosen) })[0].modifier).toEqual(-20);
  });
});

describe("an option that applies on its own", () => {
  const RANDOMIZER = { _id: "rnd1", name: "Randomizer", duration: { value: 1, units: "hours" }, flags: { eclipsephase: { dose: { name: "Randomizer", rollOptions: [{ id: "social", label: "x", value: 10, random: true, automatic: true, appliesTo: ["persuade"] }] } } } };

  test("is never shown as a checkbox, but always applies when it fits", () => {
    const actor = makeActor({ type: "character", effects: [RANDOMIZER] });
    const offered = doseRollOptions(actor, { key: "persuade" });

    expect(tickableRollOptions(offered)).toEqual([]);
    expect(chosenRollOptions(offered, {}).map(entry => entry.drug)).toEqual(["Randomizer"]);
    expect(doseRollOptions(actor, { key: "guns" })).toEqual([]);
  });
});

describe("ware options", () => {
  /**
   * A character sleeved in morph1 carrying the given ware.
   * @param {Object[]} ware - Ware items
   * @returns {Actor} The prepared actor
   */
  function wearing(ware) {
    return makeActor({ type: "character", system: { activeMorph: "morph1" }, items: [{ _id: "morph1", name: "Morph", type: "morph", system: { type: "bio" } }, ...ware] });
  }

  test("a special-skill option fits only the special skills the player picked for it", () => {
    const option = { id: "micro", label: "x", value: 10, appliesTo: [], specialSkill: "hardware", specialSkills: ["HW: Robotics"] };
    const actor = wearing([{ _id: "fd1", name: "Fractal Digits", type: "ware", system: { boundTo: "morph1", rollOptions: [option] } }]);

    expect(wareRollOptions(actor, { key: "HW: Robotics" })).toHaveLength(1);
    expect(wareRollOptions(actor, { key: "Pilot: Air" })).toEqual([]);
    expect(wareRollOptions(actor, { key: "athletics" })).toEqual([]);
  });

  test("a special-skill option with nothing picked yet is offered nowhere", () => {
    const option = { id: "micro", label: "x", value: 10, appliesTo: [], specialSkill: "hardware", specialSkills: [] };
    const actor = wearing([{ _id: "fd1", name: "Fractal Digits", type: "ware", system: { boundTo: "morph1", rollOptions: [option] } }]);

    expect(wareRollOptions(actor, { key: "HW: Robotics" })).toEqual([]);
  });

  test("Mimicry's +30 replaces its own +10, so it adds the difference", async () => {
    expect(await optionValue({ value: 30, replacesFlat: 10 })).toBe(20);
  });

  test("a ware option that applies on its own is not offered as a checkbox", () => {
    const actor = wearing([{ _id: "w1", name: "Some Ware", type: "ware", system: { boundTo: "morph1", rollOptions: [{ id: "always", label: "x", value: 10, appliesTo: ["perceive"], automatic: true }] } }]);
    const offered = wareRollOptions(actor, { key: "perceive" });

    expect(chosenRollOptions(offered, {})).toHaveLength(1);
    expect(tickableRollOptions(offered)).toEqual([]);
  });
});
