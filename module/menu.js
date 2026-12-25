import EPtimePanel from "./apps/time-panel.js";
import { fullPoolsUpdate, rechargesBackUpdate } from "./common/recharge.js";

const CONTROL = "eclipsephase";

const ICON = "ep-menu ep-menu-icon";

const DIALOG = "systems/eclipsephase/templates/menu/menu-list-dialog.html";

const TEMPORARY_IGNORES = ["Temp Ignore Trauma", "Temp Ignore Wound"];

let previousControl = "tokens";

/**
 * The world's player characters, split by whether a user plays them.
 * @returns {Array<Array<{actor: Actor, ownedByPlayer: User|false}>>} The played ones first, the others second
 */
function charactersByPlayer() {
  const played = new Map(game.users.filter(user => user.character).map(user => [user.character.id, user]));
  const active = [];
  const others = [];
  for (const actor of game.actors) {
    if (actor.type !== "character") continue;
    const ownedByPlayer = played.get(actor.id) ?? false;
    (ownedByPlayer ? active : others).push({ actor, ownedByPlayer });
  }
  return [active, others];
}

/**
 * The character inputs of the list dialog.
 * @param {HTMLElement} root - The dialog or its form
 * @returns {HTMLInputElement[]} One input per listed character
 */
function characterInputs(root) {
  return Array.from(root.querySelectorAll('input[data-checkbox-type="player-character"]'));
}

/**
 * Keeps the "all characters" box of the recharge dialog and the single boxes in step.
 * @param {HTMLElement} root - The dialog
 */
function bindSelectAll(root) {
  const all = root?.querySelector("#resetRestSelectAll");
  if (!all) return;
  const boxes = characterInputs(root);
  all.addEventListener("change", () => boxes.forEach(box => { box.checked = all.checked; }));
  boxes.forEach(box => box.addEventListener("change", () => { all.checked = boxes.every(entry => entry.checked); }));
}

/**
 * The characters the GM ticked in the recharge dialog.
 * @param {HTMLFormElement} form - The dialog's form
 * @returns {String[]} Their ids
 */
function tickedCharacters(form) {
  return characterInputs(form).filter(box => box.checked).map(box => box.name);
}

/**
 * What the GM entered in the Rez dialog.
 * @param {HTMLFormElement} form - The dialog's form
 * @returns {{general: Number, rows: Array<{id: String, value: Number}>}} The Rez for everybody and per character
 */
function rezChoice(form) {
  return {
    general: Number(form.querySelector('input[name="generalRez"]')?.value) || 0,
    rows: characterInputs(form).map(input => ({ id: input.name, value: Number(input.value) || 0 }))
  };
}

/**
 * Shows the list of player characters and hands back what the GM chose in it.
 * @param {String} menuType - Either "restMenu" or "rezMenu"
 * @param {String} title - The key of the dialog's title
 * @param {Array<{action: String, label: String, read: Function}>} choices - The confirming buttons, the primary one first: label is a key, read takes the choice off the dialog's form
 * @returns {Promise<Object|null>} The choice, or null when the dialog was left without one
 */
async function chooseCharacters(menuType, title, choices) {
  const [activeChars, otherChars] = charactersByPlayer();
  const listed = activeChars.length + otherChars.length > 0;
  const content = await foundry.applications.handlebars.renderTemplate(DIALOG, {
    activeChars,
    otherChars,
    activeCharsCount: activeChars.length,
    otherCharsCount: otherChars.length,
    menuType
  });
  const buttons = listed
    ? [
      ...choices.map(({ action, label, read }, index) => ({ action, label: game.i18n.localize(label), default: index === 0, callback: (event, button) => read(button.form) })),
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => null }
    ]
    : [{ action: "close", label: game.i18n.localize("ep2e.actorSheet.button.close"), default: true, callback: () => null }];

  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize(title) },
    classes: listed ? ["ep2e-primary-right", "ep-character-list"] : [],
    content,
    buttons,
    position: { width: 536 },
    modal: true,
    rejectClose: false,
    render: (event, dialog) => bindSelectAll(dialog.element)
  });
  return result ?? null;
}

/**
 * Hands characters their recharges of the day back, ends what a recharge would have ended, and on
 * request fills their pools.
 * @param {String[]} ids - The characters' ids
 * @param {Object} [options]
 * @param {Boolean} [options.pools=false] - Whether the pools are filled to their maximum too
 * @returns {Promise<void>} Resolves once every character is updated
 */
export async function restoreRecharges(ids, { pools = false } = {}) {
  for (const id of ids) {
    const actor = game.actors.get(id);
    if (!actor) continue;
    await actor.update({ ...rechargesBackUpdate(), ...(pools ? fullPoolsUpdate(actor) : {}) });
    const ignores = actor.effects.filter(effect => TEMPORARY_IGNORES.includes(effect.name)).map(effect => effect.id);
    if (ignores.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ignores);
  }
}

/**
 * Gives characters Rez: what everybody gets plus what each gets alone.
 * @param {Number} general - The Rez every listed character gets
 * @param {Array<{id: String, value: Number}>} rows - The Rez each character gets on top
 * @returns {Promise<void>} Resolves once every character is updated
 */
export async function addRez(general, rows) {
  for (const row of rows) {
    const actor = game.actors.get(row.id);
    if (!actor || !(general > 0 || row.value > 0)) continue;
    await actor.update({ "system.rezPoints.value": (Number(actor.system?.rezPoints?.value) || 0) + general + row.value });
  }
}

export class EPmenu {
  /**
   * Adds the system's own entry to the scene controls. A GM gets a set with the Time Panel, Rez
   * and the recharges; a player gets one button that opens the Time Panel, where the world lets
   * players see it.
   * @param {Record<string, Object>} controls - The scene controls being prepared
   */
  static addControl(controls) {
    if (game.user.isGM) {
      controls[CONTROL] = {
        name: CONTROL,
        order: 100,
        title: "ep2e.systemMessage.general.menu",
        icon: ICON,
        tools: {
          timePanel: EPmenu.#tool("timePanel", 1, "ep2e.time.title", "fa-regular fa-clock", () => EPtimePanel.open()),
          rez: EPmenu.#tool("rez", 2, "ep2e.systemMessage.addRez.title", "fa-regular fa-circle-up", () => EPmenu.giveRez()),
          recharges: EPmenu.#tool("recharges", 3, "ep2e.systemMessage.resetRest.title", "fa-regular fa-battery-bolt", () => EPmenu.refillRecharges())
        }
      };
      return;
    }
    if (!game.settings.get("eclipsephase", "timePanelPlayers")) return;
    controls[CONTROL] = {
      name: CONTROL,
      order: 100,
      title: "ep2e.time.title",
      icon: ICON,
      tools: {},
      onChange: (event, active) => {
        if (!active) return;
        EPtimePanel.open();
        EPmenu.leave();
      }
    };
  }

  /**
   * One entry of the GM's set: a button that acts at once and gives the controls back.
   * @param {String} name - The tool's name
   * @param {Number} order - Its place in the set
   * @param {String} title - The key of its tooltip
   * @param {String} icon - Its icon classes
   * @param {Function} run - What the button does
   * @returns {Object} The tool
   */
  static #tool(name, order, title, icon, run) {
    return {
      name,
      order,
      title,
      icon,
      button: true,
      onChange: () => {
        run();
        EPmenu.leave();
      }
    };
  }

  /**
   * Puts the controls back on the set that was open before the system's own, once the running
   * change of sets is through.
   * @returns {Promise<void>} Resolves once the controls are switched
   */
  static async leave() {
    await null;
    if (ui.controls.control?.name !== CONTROL) return;
    await ui.controls.activate({ control: previousControl });
  }

  /**
   * Remembers which set of controls is open, to go back to it after the system's own.
   * @param {SceneControls} app - The scene controls
   */
  static rememberControl(app) {
    const open = app.control?.name;
    if (open && open !== CONTROL) previousControl = open;
  }

  /**
   * Asks the GM which characters get their recharges back, and whether their pools are filled too.
   * @returns {Promise<void>} Resolves once the chosen characters are updated
   */
  static async refillRecharges() {
    const choice = await chooseCharacters("restMenu", "ep2e.systemMessage.resetRest.title", [
      { action: "confirm", label: "ep2e.systemMessage.resetRest.recharges", read: form => ({ ids: tickedCharacters(form), pools: false }) },
      { action: "pools", label: "ep2e.systemMessage.resetRest.rechargesAndPools", read: form => ({ ids: tickedCharacters(form), pools: true }) }
    ]);
    if (choice?.ids?.length) await restoreRecharges(choice.ids, { pools: choice.pools });
  }

  /**
   * Asks the GM how much Rez the characters get.
   * @returns {Promise<void>} Resolves once the characters are updated
   */
  static async giveRez() {
    const choice = await chooseCharacters("rezMenu", "ep2e.systemMessage.addRez.title", [
      { action: "confirm", label: "ep2e.systemMessage.addRez.confirm", read: rezChoice }
    ]);
    if (choice?.rows) await addRez(choice.general, choice.rows);
  }
}
