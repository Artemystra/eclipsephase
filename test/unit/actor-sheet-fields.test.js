import { readFileSync, readdirSync } from "fs";
import { JSDOM } from "jsdom";
import EPactorSheet from "../../module/actor/EPactorSheet.js";
import { fieldInUse, returnToField, selectOnEntry } from "../../module/common/general-sheet-functions.js";
import { makeActor, resetWorld } from "../setup/factories.js";

const EGO_TAB = "systems/eclipsephase/templates/actor/partials/tabs/ego-tab.html";
const SKILLS_TAB = "systems/eclipsephase/templates/actor/partials/tabs/skills-tab.html";

/**
 * One tab as the actor sheet renders it.
 * @param {Actor} actor - The actor
 * @param {String} template - The tab's template
 * @returns {Promise<{html: String, sheet: EPactorSheet}>} The tab's HTML and the sheet
 */
async function renderTab(actor, template) {
  const sheet = Object.create(EPactorSheet.prototype);
  Object.defineProperty(sheet, "document", { value: actor });
  sheet.tabGroups = { ego: "identification", id: "active" };
  sheet._prepareTabs = () => ({});
  return { sheet, html: await foundry.applications.handlebars.renderTemplate(template, await sheet._prepareContext({})) };
}

/**
 * A stand-in for an input with just what the focus code touches.
 * @param {String} name - The field's name
 * @param {String|undefined} item - The id of the item it sits on
 * @param {Object} [data] - type, value, saved (the value it was drawn with) and marked
 * @returns {Object} The input
 */
function input(name, item, { type = "text", value = "", saved = value, marked = type === "text" ? [0, 0] : [null, null] } = {}) {
  const listeners = [];
  return {
    tagName: "INPUT", type, value, defaultValue: saved, isConnected: true, focused: false, selected: false,
    selectionStart: marked[0], selectionEnd: marked[1],
    getAttribute: attribute => (attribute === "name" ? name : null),
    closest(selector) {
      if (selector === "[name]") return this;
      return item ? { dataset: { itemId: item } } : null;
    },
    focus() { this.focused = true; },
    select() { this.selected = true; },
    setSelectionRange(start, end) { [this.selectionStart, this.selectionEnd] = [start, end]; },
    addEventListener(kind, run, options = {}) { listeners.push({ kind, run, ...options }); },
    dispatchEvent(event) {
      let stopped = false;
      event.stopImmediatePropagation = () => { stopped = true; };
      for (const listener of [...listeners].sort((a, b) => !!b.capture - !!a.capture)) {
        if (stopped || listener.kind !== event.type) continue;
        if (listener.once) listeners.splice(listeners.indexOf(listener), 1);
        listener.run(event);
      }
    }
  };
}

/**
 * A stand-in for a sheet holding some inputs.
 * @param {Object[]} inputs - The inputs in the order they stand
 * @param {Object} [active] - The one the user is in
 * @returns {Object} The sheet's element
 */
function drawn(inputs, active = null) {
  return {
    querySelector: selector => (selector === ":focus" ? active : null),
    querySelectorAll: selector => inputs.filter(element => selector === `INPUT[name="${element.getAttribute("name")}"]`)
  };
}

const REP = "system.rep.c-rep.value";

beforeAll(() => {
  global.CSS = { escape: text => text };
  global.Event = class { constructor(type) { this.type = type; } };
});

afterAll(() => {
  delete global.CSS;
  delete global.Event;
});

describe("a sheet drawn anew leaves the user in their field", () => {
  test("of two IDs with the same fields it goes back to the one the user was in, with its marking", () => {
    const before = [input(REP, "id1"), input(REP, "id2", { value: "60", marked: [0, 2] })];
    const after = [input(REP, "id1"), input(REP, "id2", { value: "60" })];
    returnToField(drawn(after), fieldInUse(drawn(before, before[1])));

    expect(after.map(element => element.focused)).toEqual([false, true]);
    expect([after[1].selectionStart, after[1].selectionEnd]).toEqual([0, 2]);
  });

  test("an item shown twice keeps the place the user was in", () => {
    const row = () => [input("item.system.ammoMin", "gun"), input("item.system.ammoMin", "gun")];
    const before = row();
    const after = row();
    returnToField(drawn(after), fieldInUse(drawn(before, before[1])));
    expect(after.map(element => element.focused)).toEqual([false, true]);
  });

  test("a number field, which does not tell its marking, is marked whole", () => {
    const before = input("item.system.value", "s1", { type: "number", value: "40" });
    const after = input("item.system.value", "s1", { type: "number", value: "40" });
    returnToField(drawn([after]), fieldInUse(drawn([before], before)));
    expect([after.focused, after.selected]).toEqual([true, true]);
  });

  test("what is half typed is carried over, is not reported by the old field, and is once on leaving the new one", () => {
    const reported = [];
    const before = input(REP, "id2", { value: "5", saved: "60", marked: [1, 1] });
    before.addEventListener("change", () => reported.push("old"));
    const field = fieldInUse(drawn([before], before));
    before.dispatchEvent(new Event("change"));

    const after = input(REP, "id2", { value: "60" });
    after.addEventListener("change", () => reported.push(after.value));
    returnToField(drawn([after]), field);
    expect([after.value, after.selectionStart, after.selected]).toEqual(["5", 1, false]);
    expect(reported).toEqual([]);

    after.dispatchEvent(new Event("blur"));
    expect(reported).toEqual(["5"]);
  });

  test("a change the browser reports itself is not reported twice", () => {
    const reported = [];
    const before = input(REP, "id2", { value: "5", saved: "60" });
    const after = input(REP, "id2", { value: "60" });
    after.addEventListener("change", () => reported.push(after.value));
    returnToField(drawn([after]), fieldInUse(drawn([before], before)));
    after.value = "56";
    after.dispatchEvent(new Event("change"));
    after.dispatchEvent(new Event("blur"));
    expect(reported).toEqual(["56"]);
  });

  test("without a field in use, or once it is gone, nothing happens", () => {
    expect(fieldInUse(drawn([input(REP, "id1")]))).toBeNull();
    const before = input(REP, "gone");
    const after = input(REP, "id1");
    returnToField(drawn([after]), fieldInUse(drawn([before], before)));
    expect(after.focused).toBe(false);
  });
});

describe("entering a field selects its text", () => {
  test("again when the mouse button comes up and has set the caret, but not over text marked by hand", () => {
    const element = input(REP, "id1", { value: "60" });
    selectOnEntry(element);
    element.dispatchEvent(new Event("focus"));
    expect(element.selected).toBe(true);

    element.selected = false;
    element.dispatchEvent(new Event("mouseup"));
    expect(element.selected).toBe(true);

    element.dispatchEvent(new Event("focus"));
    element.selected = false;
    element.setSelectionRange(0, 1);
    element.dispatchEvent(new Event("mouseup"));
    expect(element.selected).toBe(false);
  });
});

describe("a sheet is not drawn anew under a pressed mouse", () => {
  const Parent = Object.getPrototypeOf(EPactorSheet.prototype);
  const core = { _onFirstRender: async () => {}, _renderHTML: async () => "drawn" };
  const added = Object.keys(core).filter(name => !(name in Parent));
  const pause = () => new Promise(resolve => setTimeout(resolve, 5));
  let listeners;

  /**
   * A sheet that is open, with the mouse press it listens for within reach.
   * @returns {Promise<{sheet: Object, press: Function}>} The sheet, and how to press on it
   */
  async function openSheet() {
    let press;
    const sheet = new EPactorSheet();
    Object.defineProperty(sheet, "element", { value: { addEventListener: (type, run) => { press = run; } } });
    sheet.setPosition = () => {};
    sheet._getSheetDimensions = () => ({});
    await sheet._onFirstRender({}, {});
    return { sheet, press: onField => press({ target: { closest: () => (onField ? {} : null) } }) };
  }

  beforeEach(() => {
    listeners = {};
    global.window = { addEventListener: (type, run, { signal }) => {
      listeners[type] = run;
      signal.addEventListener("abort", () => delete listeners[type]);
    } };
    for (const name of added) Parent[name] = core[name];
  });

  afterEach(() => {
    delete global.window;
    for (const name of added) delete Parent[name];
  });

  test.each(["pointerup", "pointercancel", "pointerdown"])("on a field, whatever asks for the drawing, it waits for the %s", async type => {
    const { sheet, press } = await openSheet();
    press(true);
    let drawn = null;
    const drawing = sheet._renderHTML({}, {}).then(result => { drawn = result; });
    await pause();
    expect(drawn).toBeNull();

    listeners[type]();
    await drawing;
    expect(drawn).toBe("drawn");
    expect(listeners).toEqual({});
  });

  test("without a press, or with one beside the fields, it is drawn at once", async () => {
    const { sheet, press } = await openSheet();
    expect(await sheet._renderHTML({}, {})).toBe("drawn");
    press(false);
    expect(await sheet._renderHTML({}, {})).toBe("drawn");
  });
});

describe("the Identity tab", () => {
  beforeEach(() => resetWorld());

  /**
   * The Identity tab as the sheet renders it for an actor.
   * @param {Actor} actor - The actor
   * @returns {Promise<String>} The tab's HTML
   */
  async function identityTab(actor) {
    return (await renderTab(actor, EGO_TAB)).html;
  }

  const trait = (_id, name, traitType, system = {}) => ({ _id, name, type: "traits", system: { traitType, ego: true, ...system } });

  test("TAB runs through an ID's reputations before it reaches the favors", async () => {
    const html = await identityTab(makeActor({ type: "character", system: { activeID: "id1" }, items: [{ _id: "id1", name: "Ana", type: "id" }] }));
    const names = [...html.matchAll(/name="system\.rep\.[^"]*\.(\w+)"/g)].map(match => match[1]);
    expect(names).toEqual([...Array(7).fill("value"), ...Array(7).fill(["small1", "small2", "small3"]).flat(), ...Array(7).fill("med1"), ...Array(7).fill("large")]);
  });

  test.each(["npc", "goon"])("a %s lists its ego traits and flaws together, traits first, and no trait of a body", async type => {
    const items = [trait("f1", "Aversion", "flaw"), trait("t1", "Ambidextrous", "trait"), trait("m1", "Frail", "flaw", { ego: false, morph: true })];
    const html = await identityTab(makeActor({ type, items }));
    expect([...html.matchAll(/data-item-name="([^"]*)"/g)].map(match => match[1])).toEqual(["Ambidextrous", "Aversion"]);
    expect(html).not.toContain("ep2e.ego.traits.noItemsNpc");
  });

  test.each(["npc", "goon"])("a %s with a flaw alone still lists it, one without either says so", async type => {
    const flawed = await identityTab(makeActor({ type, items: [trait("f1", "Aversion", "flaw")] }));
    expect(flawed).toContain('data-item-name="Aversion"');
    expect(flawed).not.toContain("ep2e.ego.traits.noItemsNpc");
    expect(await identityTab(makeActor({ type }))).toContain("ep2e.ego.traits.noItemsNpc");
  });
});

describe("what an actor sheet saves", () => {
  beforeEach(() => resetWorld());

  /**
   * What a tab's form would save into the actor.
   * @param {Actor} actor - The actor
   * @param {String} template - The tab's template
   * @returns {Promise<{names: String[], data: Object}>} The names of the form's fields and the data saved
   */
  async function saved(actor, template) {
    const { sheet, html } = await renderTab(actor, template);
    const form = new JSDOM(`<form>${html}</form>`).window.document.querySelector("form");
    const fields = Array.from(form.querySelectorAll("input[name], select[name], textarea[name]"));
    const object = Object.fromEntries(fields.map(field => [field.name, field.type === "checkbox" ? field.checked : field.value]));
    return { names: Object.keys(object), data: sheet._prepareSubmitData(null, form, { object }) };
  }

  test("an ID's reputations and favors stay out, the actor's own fields stay in", async () => {
    const ana = makeActor({ type: "character", system: { activeID: "id1", ego: { origin: "Luna" } }, items: [{ _id: "id1", name: "Ana", type: "id" }] });
    const { names, data } = await saved(ana, EGO_TAB);
    expect(names).toEqual(expect.arrayContaining(["system.rep.c-rep.value", "system.rep.c-rep.small1"]));
    expect(data.system.rep).toBeUndefined();
    expect(data.system.ego.origin).toBe("Luna");
  });

  test("the points of Know and Field skills stay out, those of the actor's own skills stay in", async () => {
    const ana = makeActor({ type: "character", items: [{ _id: "k1", name: "Physics", type: "knowSkill", system: { value: 40, aptitude: "cog" } }] });
    const { names, data } = await saved(ana, SKILLS_TAB);
    expect(names).toContain("item.system.value");
    expect(data.item).toBeUndefined();
    expect(data.system.skillsVig.guns).toHaveProperty("value");
  });

  test("every item field in the actor's templates is one the sheet can tell apart", () => {
    const folders = ["templates/actor", "templates/global-partials"];
    const files = folders.flatMap(folder => readdirSync(folder, { recursive: true }).filter(file => /\.(html|hbs)$/.test(file)).map(file => `${folder}/${file}`));
    const missed = files.flatMap(file => Array.from(readFileSync(file, "utf8").matchAll(/<(?:input|select|textarea)\b[^>]*\sname="item\.[^>]*>/g), match => match[0])
      .filter(field => !field.includes("sheet-inline-edit")).map(field => `${file}: ${field}`));
    expect(files.length).toBeGreaterThan(20);
    expect(missed).toEqual([]);
  });
});

describe("Know and Field skills on the sheet", () => {
  beforeEach(() => resetWorld());

  const skill = (_id, name, type, value, aptitude) => ({ _id, name, type, system: { value, aptitude } });
  const rollsOf = (html, name) => Array.from(new JSDOM(html).window.document.querySelectorAll(`img[data-name="${name}"]`), die => die.dataset.rollvalue);

  test.each([["character", "55"], ["npc", "55"], ["goon", "40"]])("a %s rolls a Field skill of 40 with an aptitude of 15 at %s", async (type, expected) => {
    const actor = makeActor({ type, items: [skill("s1", "Pilot", "specialSkill", 40, "ref")] });
    actor.system.aptitudes.ref.value = 15;
    expect(rollsOf((await renderTab(actor, SKILLS_TAB)).html, "Pilot")).toEqual([expected]);
  });

  test.each(["character", "npc"])("a %s's Field skill hands its aptitude to the roll, which picks the pool by it", async type => {
    const { html } = await renderTab(makeActor({ type, items: [skill("s1", "Pilot", "specialSkill", 40, "ref")] }), SKILLS_TAB);
    expect(new JSDOM(html).window.document.querySelector('img[data-name="Pilot"]').dataset.apttype).toBe("ref");
  });

  test("points and aptitude reach 100 at most, and Soft adds none", async () => {
    const ana = makeActor({ type: "character", items: [skill("k1", "Physics", "knowSkill", 95, "cog"), skill("k2", "Law", "knowSkill", 30, "soft")] });
    ana.system.aptitudes.cog.value = 20;
    const { html } = await renderTab(ana, SKILLS_TAB);
    expect([rollsOf(html, "Physics"), rollsOf(html, "Law")]).toEqual([["100"], ["30"]]);
  });
});
