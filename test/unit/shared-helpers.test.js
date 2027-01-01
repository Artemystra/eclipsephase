import EPactorSheet from "../../module/actor/EPactorSheet.js";
import { bodyCompendiumList } from "../../module/common/general-helper-functions.js";
import { isHit, signed, TASK_RESULT } from "../../module/rolls/dice.js";
import { isTimedSpan, SECONDS_PER } from "../../module/common/time.js";
import { ownersAndGMs, actorAudience, findCompendiumItem, cloneCompendiumItem, escapeText, registerCommonHandlers, sheetHeaderControls, tokenArtwork, tokenControl, addWindowControls, addMinimizeSupport } from "../../module/common/general-sheet-functions.js";
import { JSDOM } from "jsdom";
import { boundToActiveBody } from "../../module/common/morp-functions.js";
import { makeActor, resetWorld, registerSystemPacks } from "../setup/factories.js";

beforeEach(() => resetWorld());

describe("the shared roll helpers", () => {
  test("a hit is any success - ordinary, critical or automatic - and nothing else", () => {
    const hits = Object.values(TASK_RESULT).filter(isHit).sort((a, b) => a - b);
    expect(hits).toEqual([TASK_RESULT.SUCCESS, TASK_RESULT.SUCCESS_ONE, TASK_RESULT.SUCCESS_TWO, TASK_RESULT.CRITICAL_SUCCESS, TASK_RESULT.AUTOSUCCESS].sort((a, b) => a - b));
  });

  test("a modifier is shown with its sign, zero without one", () => {
    expect([signed(10), signed(-20), signed(0), signed("5")]).toEqual(["+10", "-20", "0", "+5"]);
  });
});

describe("the shared time helpers", () => {
  test("a span is timed only with a positive value and units", () => {
    expect([isTimedSpan({ value: 1, units: "hours" }), isTimedSpan({ value: null, units: "hours" }), isTimedSpan({ value: 2, units: "" }), isTimedSpan(undefined)]).toEqual([true, false, false, false]);
  });

  test("every unit a drug records has its seconds", () => {
    expect(SECONDS_PER).toEqual({ seconds: 1, minutes: 60, hours: 3600, days: 86400 });
  });
});

describe("the shared card and compendium helpers", () => {
  test("an owner-only card goes to the actor's owners and every GM", () => {
    const realFilter = game.users.filter;
    game.users.filter = predicate => [{ id: "gm-1", isGM: true }, { id: "owner-1", isGM: false }, { id: "stranger", isGM: false }].filter(predicate);
    const actor = makeActor({ type: "character" });
    actor.testUserPermission = user => user.id === "owner-1";

    try {
      expect(ownersAndGMs(actor)).toEqual(["gm-1", "owner-1"]);
    } finally {
      game.users.filter = realFilter;
    }
  });

  test("a card about a player character is public, one about anyone else goes to the GMs", () => {
    expect(actorAudience(makeActor({ type: "character" }))).toBeNull();
    expect(Array.isArray(actorAudience(makeActor({ type: "npc" })))).toBe(true);
  });

  test("a compendium item is found by name and cloned without its id and folder", async () => {
    registerSystemPacks();

    const trait = await findCompendiumItem("eclipsephase.traits", "Addiction I");
    const data = cloneCompendiumItem(trait);

    expect(trait.name).toBe("Addiction I");
    expect(data._id).toBeUndefined();
    expect(data.folder).toBeUndefined();
    expect(await findCompendiumItem("eclipsephase.traits", "No Such Trait")).toBeNull();
  });

  test("text is made safe for markup", () => {
    expect(escapeText('<b>"x" & y</b>')).not.toMatch(/[<>"]/);
    expect(escapeText(null)).toBe("");
  });
});

describe("the shared body rule", () => {
  test("ware works in the morph the ego is sleeved in, not in a drone or a spare body, and anywhere when bound to no body", () => {
    const actor = makeActor({ type: "character", system: { activeMorph: "morph1" } });
    const ware = boundTo => ({ system: { boundTo } });

    expect(boundToActiveBody(actor, ware("morph1"))).toBe(true);
    expect(boundToActiveBody(actor, ware("drone1"))).toBe(false);
    expect(boundToActiveBody(actor, ware(null))).toBe(true);
    expect(boundToActiveBody(makeActor({ type: "npc" }), ware("anything"))).toBe(true);
  });
});

describe("the Enhancement and Frame dropdowns of bodies", () => {
  test("come from the compendium index: ware, the traits and flaws a body carries, and the frames by size", () => {
    const list = bodyCompendiumList([
      { uuid: "w2", name: "Zoom", type: "ware" },
      { uuid: "w1", name: "Armor Skin", type: "ware" },
      { uuid: "t1", name: "Striking Looks", type: "traits", system: { morph: true, traitType: "trait" } },
      { uuid: "f1", name: "Frail", type: "traits", system: { morph: true, traitType: "flaw" } },
      { uuid: "e1", name: "Ego Only", type: "traits", system: { morph: false, traitType: "trait" } },
      { uuid: "h", name: "Heavy Frame Armor", type: "armor", system: { isFrame: true } },
      { uuid: "l", name: "Light Frame Armor", type: "armor", system: { isFrame: true } },
      { uuid: "v", name: "Vest", type: "armor", system: { isFrame: false } }
    ]);

    expect(Object.values(list.ware)).toEqual(["ep2e.item.general.select", "Armor Skin", "Zoom"]);
    expect(list.trait).toEqual({ none: "ep2e.item.general.select", t1: "Striking Looks" });
    expect(list.flaw).toEqual({ none: "ep2e.item.general.select", f1: "Frail" });
    expect(Object.values(list.frame)).toEqual(["ep2e.item.morph.noFrame", "Light Frame Armor", "Heavy Frame Armor"]);
  });

  test("bring the sorted names of every trait, ware and drug with them, ego traits included", () => {
    const list = bodyCompendiumList([
      { uuid: "w2", name: "Zoom", type: "ware" },
      { uuid: "w1", name: "Armor Skin", type: "ware" },
      { uuid: "t1", name: "Striking Looks", type: "traits", system: { morph: true, traitType: "trait" } },
      { uuid: "e1", name: "Psi I", type: "traits", system: { morph: false, traitType: "trait" } },
      { uuid: "f1", name: "Frail", type: "traits", system: { morph: true, traitType: "flaw" } },
      { uuid: "d1", name: "Juice", type: "drug" },
      { uuid: "d2", name: "Juice", type: "drug" },
      { uuid: "v", name: "Vest", type: "armor", system: { isFrame: false } }
    ]);

    expect(list.names).toEqual({ trait: ["Frail", "Psi I", "Striking Looks"], ware: ["Armor Skin", "Zoom"], dose: ["Juice"] });
  });

  test("leave out an entry the index cannot tell the type of, instead of failing", () => {
    const list = bodyCompendiumList([null, { uuid: "x", name: "Broken" }, { uuid: "w1", name: "Zoom", type: "ware" }]);

    expect(list.ware).toEqual({ none: "ep2e.item.general.select", w1: "Zoom" });
  });
});

describe("the pool droplists", () => {
  let realDocument;
  beforeEach(() => {
    realDocument = global.document;
    global.document = new JSDOM("").window.document;
  });
  afterEach(() => { global.document = realDocument; });

  test("open from their button with the pool's flyout hidden, close on a click outside, and listen on the page only once however often sheets render", () => {
    const listen = jest.spyOn(document, "addEventListener");
    const sheet = document.createElement("div");
    sheet.innerHTML = `<div class="dropdown"><i class="icon"></i></div><div class="poolDroplist" style="display: none;"><div class="droplistBackground"><label class="droplistElement">Take Initiative</label></div></div><p class="elsewhere">Text</p>`;
    document.body.append(sheet);
    const list = sheet.querySelector(".poolDroplist");
    const click = element => element.dispatchEvent(new document.defaultView.MouseEvent("click", { bubbles: true }));

    registerCommonHandlers(document.createElement("div"), {});
    registerCommonHandlers(sheet, {});
    click(sheet.querySelector(".icon"));
    const openedByIcon = list.style.display;
    const flyoutHidden = sheet.classList.contains("ep-droplist-open");
    click(sheet.querySelector(".elsewhere"));

    expect(listen.mock.calls.filter(([type]) => type === "click")).toHaveLength(1);
    expect([openedByIcon, flyoutHidden]).toEqual(["grid", true]);
    expect([list.style.display, sheet.classList.contains("ep-droplist-open")]).toEqual(["none", false]);
  });
});

describe("a sheet's header menu", () => {
  const FOUNDRY = ["configureSheet", "configureOwnership", "configureToken", "configurePrototypeToken", "showPortraitArtwork", "showTokenArtwork"];
  const controls = () => FOUNDRY.map(action => ({ action, ownership: "OWNER" }));
  const actor = (data = {}) => ({ documentName: "Actor", img: "portraits/ana.webp", isEmbedded: false, prototypeToken: { texture: { src: "tokens/ana.webp" } }, ...data });
  const token = { texture: { src: "tokens/placed.webp" } };
  const offered = state => sheetHeaderControls(controls(), state).map(control => control.action);
  afterEach(() => { game.user.isGM = true; });

  test("a sheet from the sidebar keeps the portrait, one from a token ownership for the GM too, and neither the token", () => {
    expect(offered({ document: actor() })).toEqual(["showPortraitArtwork"]);
    expect(offered({ document: actor(), token })).toEqual(["configureOwnership", "showPortraitArtwork"]);
    game.user.isGM = false;
    expect(offered({ document: actor() })).toEqual(["showPortraitArtwork"]);
    expect(offered({ document: actor(), token })).toEqual(["showPortraitArtwork"]);
  });

  test("an actor without a portrait has nothing left in the menu", () => {
    expect(offered({ document: actor({ img: CONST.DEFAULT_TOKEN }) })).toEqual([]);
  });

  test("the limited sheet offers the token artwork and leaves its ownership demand behind", () => {
    game.user.isGM = false;
    const shown = sheetHeaderControls(controls(), { document: actor({ img: CONST.DEFAULT_TOKEN }), limited: true, token });

    expect(shown).toEqual([{ action: "showTokenArtwork" }]);
  });

  test("nothing of Foundry's is left on an item's sheet, in the world or on an actor", () => {
    for (const isEmbedded of [true, false]) {
      expect(sheetHeaderControls([{ action: "configureSheet" }, { action: "configureOwnership" }], { document: { documentName: "Item", img: "items/kit.webp", isEmbedded } })).toEqual([]);
    }
  });

  test("an entry Foundry does not know of, such as a module's, stays", () => {
    expect(sheetHeaderControls([{ action: "openShop" }], { document: actor() })).toEqual([{ action: "openShop" }]);
  });

  test("an open sheet follows the token it is opened from, forgets it once that token is gone, and starts afresh when reopened", () => {
    const placed = { id: "t1" };
    placed.parent = { tokens: new Map([["t1", placed]]) };
    const sheet = Object.create(EPactorSheet.prototype, { document: { value: { token: null } } });
    const base = Object.getPrototypeOf(EPactorSheet.prototype);
    const own = Object.hasOwn(base, "_configureRenderOptions");
    if (!own) base._configureRenderOptions = () => {};

    sheet._configureRenderOptions({ isFirstRender: true });
    expect(sheet.sheetToken).toBeNull();
    sheet._configureRenderOptions({ isFirstRender: false, token: placed });
    expect(sheet.sheetToken).toBe(placed);
    sheet._configureRenderOptions({ isFirstRender: false });
    expect(sheet.sheetToken).toBe(placed);
    placed.parent.tokens.delete("t1");
    expect(sheet.sheetToken).toBeNull();
    placed.parent.tokens.set("t1", placed);
    sheet._configureRenderOptions({ isFirstRender: true });
    expect(sheet.sheetToken).toBeNull();
    if (!own) delete base._configureRenderOptions;
  });

  test("the menu's button is hidden while the menu is empty and shown once it has an entry, whatever Foundry's own says", () => {
    const button = (action, hidden) => {
      const classes = new Set(hidden ? ["hidden"] : []);
      return {
        dataset: { action },
        classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: name => classes.has(name) },
        cloneNode: () => button(action, classes.has("hidden"))
      };
    };
    const shown = (entries, foundryHides) => {
      const added = [];
      const before = global.document;
      global.document = { createElement: () => ({ classList: { add: () => {} }, appendChild: child => added.push(child) }) };
      const sheet = {
        element: { querySelectorAll: () => [button("toggleControls", foundryHides), button("close", false)] },
        *_headerControlButtons() { yield* entries; }
      };
      addWindowControls(sheet, { querySelector: () => null, appendChild: () => {} });
      global.document = before;
      return added.map(child => !child.classList.contains("hidden"));
    };
    expect(shown([], false)).toEqual([false, true]);
    expect(shown([{ action: "openShop" }], true)).toEqual([true, true]);
  });

  test("the title bar's button is for the placed token, else the prototype, and only where the actor may be changed", () => {
    expect(tokenControl(token, true)).toEqual({ action: "configureToken", label: "ep2e.actorSheet.button.sceneToken" });
    expect(tokenControl(null, true)).toEqual({ action: "configurePrototypeToken", label: "ep2e.actorSheet.button.prototypeToken" });
    expect(tokenControl(token, false)).toBeNull();
  });

  test("the token artwork is the token's own image, else the prototype's, and never a default or random one", () => {
    expect(tokenArtwork(actor(), token)).toBe("tokens/placed.webp");
    expect(tokenArtwork(actor())).toBe("tokens/ana.webp");
    expect(tokenArtwork(actor({ prototypeToken: { randomImg: true, texture: { src: "tokens/*.webp" } } }))).toBeNull();
    expect(tokenArtwork(actor(), { texture: { src: CONST.DEFAULT_TOKEN } })).toBeNull();
  });
});

describe("opening a sheet that is minimized", () => {
  /**
   * A rendered sheet whose title bar takes the double-click, as far as minimizing reads it.
   * @returns {Object} The sheet, with handle and the sizes it was given
   */
  function sheetWithTitlebar() {
    const classes = new Set();
    const classList = { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) };
    const sheet = { rendered: true, element: { classList }, position: { width: 800, height: 600 }, sizes: [], native: 0 };
    sheet.setPosition = size => sheet.sizes.push(size);
    sheet._awaitTransition = async () => {};
    sheet.maximize = async function() { this.native++; };
    sheet.handle = { dataset: {}, addEventListener: (event, listener) => { sheet.doubleClick = () => listener({ target: { closest: () => null }, preventDefault: () => {} }); } };
    addMinimizeSupport(sheet, sheet.handle);
    return sheet;
  }

  test("brings it back at its old size", async () => {
    const sheet = sheetWithTitlebar();
    await sheet.doubleClick();
    expect(sheet.element.classList.contains("ep-minimized")).toBe(true);

    await sheet.maximize();

    expect(sheet.element.classList.contains("ep-minimized")).toBe(false);
    expect(sheet.sizes).toEqual([{ width: 800, height: 600 }]);
  });

  test("leaves one that is not minimized as it is, and still does what Foundry does, once however often the title bar was drawn", async () => {
    const sheet = sheetWithTitlebar();
    addMinimizeSupport(sheet, { dataset: {}, addEventListener: () => {} });

    await sheet.maximize();

    expect([sheet.sizes, sheet.native]).toEqual([[], 1]);
  });

  test("a second double-click brings it back as before", async () => {
    const sheet = sheetWithTitlebar();
    await sheet.doubleClick();
    await sheet.doubleClick();

    expect([sheet.element.classList.contains("ep-minimized"), sheet.sizes.length]).toEqual([false, 1]);
  });
});
