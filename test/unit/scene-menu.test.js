import { EPmenu, restoreRecharges, addRez } from "../../module/menu.js";
import EPtimePanel from "../../module/apps/time-panel.js";
import { restingListeners } from "../../module/rolls/resting.js";
import { JSDOM } from "jsdom";
import { makeActor, resetWorld, setSetting, seedDialogs } from "../setup/factories.js";

const DIALOG = "systems/eclipsephase/templates/menu/menu-list-dialog.html";

/**
 * A stand-in for Foundry's scene controls: the prepared sets, the open one, and the buttons the
 * system looks up on it.
 * @param {String} open - The name of the open set
 * @returns {Object} The stand-in
 */
function sceneControls(open) {
  const controls = { tokens: { name: "tokens" }, walls: { name: "walls" } };
  EPmenu.addControl(controls);
  const entry = controls.eclipsephase ? {} : null;
  const tools = Object.keys(controls.eclipsephase?.tools ?? {}).map(name => ({ dataset: { tool: name } }));
  const app = {
    controls,
    open,
    entry,
    tools,
    activated: [],
    get control() { return this.controls[this.open] ?? null; },
    async activate(options) {
      this.activated.push(options.control);
      this.open = options.control;
    },
    element: {
      querySelector: () => entry,
      querySelectorAll: () => tools
    }
  };
  global.ui.controls = app;
  return app;
}

/**
 * A character with spent pools, used recharges and both effects a recharge ends.
 * @param {Object} [system] - Extra system data
 * @returns {Actor} The character
 */
function tiredCharacter(system = {}) {
  return makeActor({
    type: "character",
    system: foundry.utils.mergeObject({
      rest: { short1: true, short2: true, shortExtra: true, long: true },
      ego: { egoFlex: 3 },
      pools: { insight: { value: 7 }, vigor: { value: 7 }, moxie: { value: 7 }, flex: { value: 1 } }
    }, system),
    effects: [{ name: "Wunde ignoriert", flags: { eclipsephase: { effectKey: "woundIgnore" } } }, { name: "Temp Ignore Trauma", flags: { eclipsephase: { effectKey: "traumaIgnore" } } }, { name: "Kick" }]
  });
}

beforeEach(() => {
  resetWorld();
  game.user.isGM = true;
  setSetting("eclipsephase", "timePanelPlayers", false);
  jest.spyOn(EPtimePanel, "open").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  jest.restoreAllMocks();
  delete global.ui.controls;
});

describe("the system's entry in the scene controls", () => {
  test("a GM gets one blue set with the Time Panel, Rez and the recharges as buttons", () => {
    const { eclipsephase } = sceneControls("tokens").controls;
    expect(eclipsephase.icon).toContain("ep-menu");
    expect(eclipsephase.onChange).toBeUndefined();
    const tools = Object.values(eclipsephase.tools).sort((a, b) => a.order - b.order);
    expect(tools.map(tool => tool.name)).toEqual(["timePanel", "rez", "recharges"]);
    expect(tools.every(tool => tool.button === true && !tool.toggle)).toBe(true);
    expect(tools.map(tool => tool.title)).toEqual(["ep2e.time.title", "ep2e.systemMessage.addRez.title", "ep2e.systemMessage.resetRest.title"]);
  });

  test("a player gets nothing while the world keeps the Time Panel to the GM", () => {
    game.user.isGM = false;
    expect(sceneControls("tokens").controls.eclipsephase).toBeUndefined();
  });

  test("a player who may see the Time Panel gets one blue button without a set behind it", () => {
    game.user.isGM = false;
    setSetting("eclipsephase", "timePanelPlayers", true);
    const { eclipsephase } = sceneControls("tokens").controls;
    expect(eclipsephase.icon).toContain("ep-menu");
    expect(eclipsephase.tools).toEqual({});
    expect(eclipsephase.title).toEqual("ep2e.time.title");
  });
});

describe("using the entry", () => {
  test("a GM's button acts and puts the controls back on the set that was open before", async () => {
    const app = sceneControls("walls");
    EPmenu.rememberControl(app);
    app.open = "eclipsephase";
    EPmenu.rememberControl(app);

    app.controls.eclipsephase.tools.timePanel.onChange({}, true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(EPtimePanel.open).toHaveBeenCalledTimes(1);
    expect(app.activated).toEqual(["walls"]);
  });

  test("a player's button opens the Time Panel and puts the controls back", async () => {
    game.user.isGM = false;
    setSetting("eclipsephase", "timePanelPlayers", true);
    const app = sceneControls("tokens");
    EPmenu.rememberControl(app);
    app.open = "eclipsephase";

    app.controls.eclipsephase.onChange({}, true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(EPtimePanel.open).toHaveBeenCalledTimes(1);
    expect(app.activated).toEqual(["tokens"]);
  });

  test("being switched away from opens nothing", async () => {
    game.user.isGM = false;
    setSetting("eclipsephase", "timePanelPlayers", true);
    const app = sceneControls("tokens");
    app.controls.eclipsephase.onChange({}, false);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(EPtimePanel.open).not.toHaveBeenCalled();
    expect(app.activated).toEqual([]);
  });

  test("leaving does nothing while another set is open", async () => {
    const app = sceneControls("walls");
    await EPmenu.leave();
    expect(app.activated).toEqual([]);
  });
});

describe("handing recharges back", () => {
  test("the chosen character gets every recharge back and loses what a recharge ends, pools untouched", async () => {
    const actor = tiredCharacter();
    const other = tiredCharacter();
    await restoreRecharges([actor.id]);

    expect(actor.system.rest).toMatchObject({ short1: false, short2: false, shortExtra: false, long: false });
    expect(actor.effects.map(effect => effect.name)).toEqual(["Kick"]);
    expect(actor.system.pools.flex.value).toEqual(1);
    expect(other.system.rest.long).toBe(true);
    expect(other.effects).toHaveLength(3);
  });

  test("the Time Panel's button and the one on the sheet give back the same: every recharge, and no ignored wound or trauma stays", async () => {
    const [watched, sheet] = [tiredCharacter(), tiredCharacter()];
    const users = game.users;
    game.users = [{ id: "u1", isGM: false, active: true, character: watched }];
    const { document } = new JSDOM('<button class="restReset"></button>').window;
    restingListeners(document, sheet);

    await EPtimePanel._onRestoreRest();
    game.users = users;
    document.querySelector(".restReset").click();
    await new Promise(resolve => setTimeout(resolve, 50));

    for (const actor of [watched, sheet]) {
      expect(actor.system.rest).toMatchObject({ short1: false, short2: false, shortExtra: false, long: false });
      expect(actor.effects.map(effect => effect.name)).toEqual(["Kick"]);
      expect(actor.system.pools.flex.value).toEqual(1);
    }
  });

  test("with the pools ticked all four pools are full afterwards", async () => {
    const actor = tiredCharacter();
    const { insight, vigor, moxie, flex } = actor.system.pools;
    const [totalInsight, totalVigor, totalMoxie, totalFlex] = [insight.totalInsight, vigor.totalVigor, moxie.totalMoxie, flex.totalFlex];
    expect(totalFlex).toBeGreaterThan(1);
    expect(totalVigor).not.toEqual(7);
    await restoreRecharges([actor.id], { pools: true });

    expect(actor.system.rest.long).toBe(false);
    expect(actor.system.pools.insight.value).toEqual(totalInsight);
    expect(actor.system.pools.vigor.value).toEqual(totalVigor);
    expect(actor.system.pools.moxie.value).toEqual(totalMoxie);
    expect(actor.system.pools.flex.value).toEqual(totalFlex);
  });

  test("the dialog's choice decides who is reset and whether pools are filled", async () => {
    const actor = tiredCharacter();
    const left = tiredCharacter();
    const full = actor.system.pools.flex.totalFlex;
    seedDialogs({ ids: [actor.id], pools: true });
    await EPmenu.refillRecharges();

    expect(actor.system.rest.short1).toBe(false);
    expect(actor.system.pools.flex.value).toEqual(full);
    expect(left.system.rest.short1).toBe(true);
  });

  test("a dialog left without a choice changes nobody", async () => {
    const actor = tiredCharacter();
    seedDialogs(null);
    await EPmenu.refillRecharges();
    expect(actor.system.rest.long).toBe(true);
  });

  test("the dialog lists one box per character with a label of its own", async () => {
    const first = makeActor({ type: "character", name: "Ada" });
    const second = makeActor({ type: "character", name: "Bo" });
    const html = await foundry.applications.handlebars.renderTemplate(DIALOG, {
      activeChars: [{ actor: first, ownedByPlayer: { id: "u1" } }],
      otherChars: [{ actor: second, ownedByPlayer: false }],
      activeCharsCount: 1,
      otherCharsCount: 1,
      menuType: "restMenu"
    });
    for (const actor of [first, second]) {
      expect(html).toContain(`for="resetRest-${actor.id}"`);
      expect(html).toContain(`id="resetRest-${actor.id}"`);
    }
  });

  test("recharges alone is the primary button, with the pools second, cancel last", async () => {
    const ticked = tiredCharacter();
    const left = tiredCharacter();
    const wait = jest.spyOn(foundry.applications.api.DialogV2, "wait").mockResolvedValue(null);
    await EPmenu.refillRecharges();

    const { buttons } = wait.mock.calls[0][0];
    const form = { querySelectorAll: () => [{ checked: true, name: ticked.id }, { checked: false, name: left.id }] };
    expect(buttons.map(button => button.label)).toEqual(["ep2e.systemMessage.resetRest.recharges", "ep2e.systemMessage.resetRest.rechargesAndPools", "ep2e.roll.dialog.button.cancel"]);
    expect(buttons.map(button => button.default === true)).toEqual([true, false, false]);
    expect(buttons[0].callback(null, { form })).toEqual({ ids: [ticked.id], pools: false });
    expect(buttons[1].callback(null, { form })).toEqual({ ids: [ticked.id], pools: true });
    expect(buttons[2].callback(null, { form })).toBeNull();
  });
});

describe("giving Rez", () => {
  test("each character gets what everybody gets plus its own", async () => {
    const first = makeActor({ type: "character", system: { rezPoints: { value: 2 } } });
    const second = makeActor({ type: "character", system: { rezPoints: { value: 0 } } });
    await addRez(3, [{ id: first.id, value: 1 }, { id: second.id, value: 0 }]);
    expect(first.system.rezPoints.value).toEqual(6);
    expect(second.system.rezPoints.value).toEqual(3);
  });

  test("a character that gets nothing is not touched", async () => {
    const actor = makeActor({ type: "character", system: { rezPoints: { value: 4 } } });
    const update = jest.spyOn(actor, "update");
    await addRez(0, [{ id: actor.id, value: 0 }]);
    expect(update).not.toHaveBeenCalled();
    expect(actor.system.rezPoints.value).toEqual(4);
  });

  test("the dialog's choice is what is given", async () => {
    const actor = makeActor({ type: "character", system: { rezPoints: { value: 1 } } });
    seedDialogs({ general: 2, rows: [{ id: actor.id, value: 0 }] });
    await EPmenu.giveRez();
    expect(actor.system.rezPoints.value).toEqual(3);
  });
});
