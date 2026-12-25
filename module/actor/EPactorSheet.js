import { armedExplosives, detonateArmed, defuseArmed, openArmedItem, panToArmed } from "../rolls/attacks.js";
import { eclipsephase } from "../config.js";
import { registerCommonHandlers,tempEffectCreation,confirmation,embeddedItemToggle,moreInfo,listSelection, gmList,multiSelectPills,selectBody,systemMessage} from "../common/general-sheet-functions.js";
import * as damage from "../rolls/damage.js";
import { healthBarChange, healBody } from "../rolls/health.js";
import { weaponPreparation,reloadWeapon, chooseMunition } from "../common/weapon-functions.js";
import { traitAndAccessoryFinder } from "../common/sheet-preparation.js";
import * as SHEET from "../common/general-sheet-functions.js"
import { drugVector, isAmmoPack, dosesRemaining, chooseDrugForm, selectDoseRecipient } from "../common/drugs.js";
import { takeDose, offerDose, forceDose } from "../common/doses.js";
import * as HELPER from "../common/general-helper-functions.js"
import * as DICE from "../rolls/dice.js";
import * as MORPHFUNCTION from "../common/morp-functions.js"
import { slideToggleVisibility } from "../common/general-helper-functions.js";
import itemRoll from "../item/EPitem.js";
import { restingListeners, rechargeSegments } from "../rolls/resting.js";
import { endChiPush, confirmChiPush, chiPushPrompt, actorStrainFamily, isAsync, sustainedSleights, endSustaining, sustainedTargets, pickSustainedTargets, endSustainingOn, catchesInfection, exsurgentPush, npcOnly } from "../rolls/psi.js";
import { getStrainFamily } from "../rolls/strain-families.js";
import { needsSkillSetup, pickSpecialSkills } from "../rolls/modifiers.js";
import { checkSleightPrerequisite } from "../common/sleight-prerequisite.js";
import { deployedDrone, deployDrone, recallDrone, isDrone, jammedDrone, jammingEgo, jamDrone, unjamDrone, droneJamBlock, egoSkillRows, stripEgoOverlay } from "../common/drones.js";
import { getRezSpendOptions } from "../api/registry.js";

const MODIFIER_BREAKDOWN = "systems/eclipsephase/templates/actor/partials/currentStatus/modifier-breakdown.hbs";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;

// Infomorphs and other bodyless bodies have every movement slot at type "none" - used to hide the
// Movement section on the Morph tab entirely rather than showing an empty header (Njal/Agent case).
function hasAnyMovement(bodyItem) {
  return Object.values(bodyItem?.system?.movement ?? {}).some(m => m?.type && m.type !== "none");
}


/**
 * The label the strain tab carries. A family whose module is missing has no localised name to
 * offer, so its own id stands in - that still tells the reader which discipline the character
 * uses, where a fallback to "Psi" would name the wrong one.
 * @param {Object} strainFamily - The registry entry, registered or missing
 * @returns {String} A localisation key, or the family id when there is none
 */
export function strainTabLabel(strainFamily) {
  if (strainFamily.tabLabel) return strainFamily.tabLabel;
  if (!strainFamily.missing || !strainFamily.id) return "ep2e.actorSheet.rightTabs.psiTab";
  return strainFamily.id.charAt(0).toUpperCase() + strainFamily.id.slice(1);
}

/**
 * An empty bucket for one of an actor's bodies: its details, what it carries and what is built in.
 * @param {String} bodyType - "morph" or "vehicle"
 * @returns {Object} The bucket
 */
function newBodyBucket(bodyType) {
  return {
    bodyType, morphdetails: [], morphtraits: [], morphflaws: [], morphgear: [], morpharmor: [],
    traitsCount: 0, flawsCount: 0, gearCount: 0, armorCount: 0,
    peripherals: { armor: [], weapons: [], consumables: [], gear: [] }, peripheralCount: 0, internalCount: 0
  };
}

/**
 * What a character's body panel shows of its health: damage, wounds, durability, and whether it heals or is repaired.
 * @param {Actor} actor - The character
 * @param {Item} body - A morph or vehicle
 * @returns {Object} value, wounds, dur and kind ("bio", "synth" or "info")
 */
function bodyDamageView(actor, body) {
  // A body out as a drone shows the drone's own health, to be changed on the drone.
  const drone = deployedDrone(body);
  if (drone) {
    return {
      value: Number(drone.system.health.physical.value) || 0,
      wounds: Number(drone.system.physical.wounds) || 0,
      dur: drone.system.health.physical.max,
      kind: MORPHFUNCTION.bodyKind(body) || "bio",
      locked: true
    };
  }
  const live = MORPHFUNCTION.bodyDamagePlace(actor, body.id) === "live";
  return {
    ...MORPHFUNCTION.bodyDamage(actor, body.id),
    dur: live ? actor.system.health.physical.max : (Number(body.system.dur) || 0),
    kind: MORPHFUNCTION.bodyKind(body) || "bio"
  };
}

/**
 * Locks what a jammed drone's sheet shows of the ego jamming it: aptitudes, skills, Ego Flex and
 * the ego's Field and Know skills. They are the ego's to change, on its own sheet - here nobody can.
 * @param {HTMLElement} html - The drone's sheet
 * @param {Actor} actor - The drone
 * @returns {void}
 */
export function lockEgoFields(html, actor) {
  const egoFields = '[name^="system.aptitudes."], [name^="system.skillsIns."], [name^="system.skillsMox."], [name^="system.skillsVig."], [name="system.ego.egoFlex"]';
  for (const field of html.querySelectorAll(egoFields)) field.disabled = true;
  for (const row of html.querySelectorAll("#skillsPane .item[data-item-id]")) {
    if (actor.items.get(row.dataset.itemId)) continue;
    for (const input of row.querySelectorAll("input")) input.disabled = true;
    for (const control of row.querySelectorAll(".item-delete")) control.style.display = "none";
  }
}

// The Peripherals and Internals sections opened on this page. Kept here only, so a reload or a new
// login starts with all of them closed again.
const OPEN_SECTIONS = new Set();

/**
 * Whether a body's section is open on this page.
 * @param {Actor} actor - The actor
 * @param {String} bodyKey - The body's key in the sheet's buckets
 * @param {String} section - "peripherals" or "internals"
 * @returns {Boolean} True once opened, until closed or the page reloads
 */
export function isSectionOpen(actor, bodyKey, section) {
  return OPEN_SECTIONS.has(`${actor.uuid}|${bodyKey}|${section}`);
}

/**
 * Opens or closes a body's section on this page.
 * @param {Actor} actor - The actor
 * @param {String} bodyKey - The body's key in the sheet's buckets
 * @param {String} section - "peripherals" or "internals"
 * @param {Boolean} open - Whether it is open now
 * @returns {void}
 */
export function setSectionOpen(actor, bodyKey, section, open) {
  const key = `${actor.uuid}|${bodyKey}|${section}`;
  if (open) OPEN_SECTIONS.add(key);
  else OPEN_SECTIONS.delete(key);
}

/**
 * Opens or closes the section under a body's section heading, and remembers it on this page.
 * @param {Actor} actor - The actor
 * @param {HTMLElement} toggle - The heading clicked, naming the body and the section
 * @returns {void}
 */
export function toggleBodySection(actor, toggle) {
  const { bodyKey, section } = toggle.dataset;
  const open = !isSectionOpen(actor, bodyKey, section);
  setSectionOpen(actor, bodyKey, section, open);
  const content = toggle.nextElementSibling;
  // The slide reads the hidden state first; the class then follows, since the slide drops its own
  // display once it has opened the section.
  if (content) {
    slideToggleVisibility(content, 200);
    content.classList.toggle("noShow", !open);
  }
  const icon = toggle.querySelector(".ep-section-chevron i");
  icon?.classList.toggle("fa-plus", !open);
  icon?.classList.toggle("fa-minus", open);
}

export default class EPactorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  // The Rez spending dialog: what a point of Rez may be spent on, and what each entry costs.
  // A registered table replaces both wholesale; see rezSpendTable().
  static REZ_COST_MATRIX = {
    "rep": 1,
    "skill": 1,
    "spec": 1,
    "psi": 1,
    "lang": 1,
    "apt": 1,
    "flex": 2,
    "traits": 1,
    "repH": 1,
    "skill33": 1,
    "skill3366": 1,
    "skill66": 1,
    "specH": 5,
    "psiH": 5,
    "langH": 5,
    "aptH": 5,
    "flexH": 10,
    "traitsH": 1
  }

  static REZ_SPEND_RAW = { options: {
    0: { id: "rep", label: "ep2e.healthbar.tooltip.spendRez.rep.label", description: "ep2e.healthbar.tooltip.spendRez.rep.description", type: "input" },
    1: { id: "skill", label: "ep2e.healthbar.tooltip.spendRez.skill.label", description: "ep2e.healthbar.tooltip.spendRez.skill.description", type: "input" },
    2: { id: "spec", label: "ep2e.healthbar.tooltip.spendRez.spec.label", description: "ep2e.healthbar.tooltip.spendRez.spec.description", type: "input" },
    3: { id: "psi", label: "ep2e.healthbar.tooltip.spendRez.psi.label", description: "ep2e.healthbar.tooltip.spendRez.psi.description", type: "input" },
    4: { id: "lang", label: "ep2e.healthbar.tooltip.spendRez.lang.label", description: "ep2e.healthbar.tooltip.spendRez.lang.description", type: "input" },
    5: { id: "apt", label: "ep2e.healthbar.tooltip.spendRez.apt.label", description: "ep2e.healthbar.tooltip.spendRez.apt.description", type: "input" },
    6: { id: "flex", label: "ep2e.healthbar.tooltip.spendRez.flex.label", description: "ep2e.healthbar.tooltip.spendRez.flex.description", type: "input" },
    7: { id: "traits", label: "ep2e.healthbar.tooltip.spendRez.traits.label", description: "ep2e.healthbar.tooltip.spendRez.traits.description", type: "input" }
  }, costMatrix: EPactorSheet.REZ_COST_MATRIX }

  static REZ_SPEND_HOMEBREW = { options: {
    0: { id: "repH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.rep.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.rep.description", type: "input" },
    1: { id: "skill33", label: "ep2e.healthbar.tooltip.spendRez.homebrew.skill33.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.skill33.description", type: "input" },
    2: { id: "skill3366", label: "ep2e.healthbar.tooltip.spendRez.homebrew.skill3366.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.skill3366.description", type: "input" },
    3: { id: "skill66", label: "ep2e.healthbar.tooltip.spendRez.homebrew.skill66.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.skill66.description", type: "input" },
    4: { id: "specH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.spec.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.spec.description", type: "input" },
    5: { id: "psiH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.psi.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.psi.description", type: "input" },
    6: { id: "langH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.lang.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.lang.description", type: "input" },
    7: { id: "aptH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.apt.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.apt.description", type: "input" },
    8: { id: "flexH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.flex.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.flex.description", type: "input" },
    9: { id: "traitsH", label: "ep2e.healthbar.tooltip.spendRez.homebrew.traits.label", description: "ep2e.healthbar.tooltip.spendRez.homebrew.traits.description", type: "input" }
  }, costMatrix: EPactorSheet.REZ_COST_MATRIX }

  /**
   * The table the Rez spending dialog offers. A registered table replaces the core one entirely.
   * @param {Boolean} brewStatus - Whether the house rules are active
   * @returns {Object} An object holding the dialog options and their Rez cost by id
   */
  static rezSpendTable(brewStatus) {
    return getRezSpendOptions() ?? (brewStatus ? EPactorSheet.REZ_SPEND_HOMEBREW : EPactorSheet.REZ_SPEND_RAW);
  }

  
  //Fallback config for sheets in general
  // Foundry's own ApplicationV2 already walks the class chain and merges each level's DEFAULT_OPTIONS
  // (concatenating arrays like window.controls) - do not pre-merge super.DEFAULT_OPTIONS here, that
  // double-counts array entries (e.g. duplicate "Configure Token" header buttons).
  static DEFAULT_OPTIONS = {
    classes: ["eclipsephase", "sheet", "actor"],
    tag: "form",
    form: {
      submitOnChange: true,
      closeOnSubmit: false
    },
    position: {
      width: 1050,
      height: 870
    },
    window: {
      resizable: false
    },
    actions: {
      editImage: this._onEditImage,
      modifierBreakdown: this._onModifierBreakdown,
      configureToken: function () {
        const token = this.sheetToken;
        if (!token) return ui.notifications.warn(game.i18n.localize("ep2e.actorSheet.warnings.noPlacedToken"));
        token.sheet.render({ force: true });
      },
      showTokenArtwork: function () {
        const src = SHEET.tokenArtwork(this.actor, this.sheetToken);
        if (!src) return;
        new foundry.applications.apps.ImagePopout({ src, uuid: this.actor.uuid, window: { title: this.actor.name } }).render({ force: true });
      }
    },
    dragDrop: [
      {
        dragSelector: ".item-drag",
        dropSelector: ".window-content"
      }
    ]
  };

  //Fallback template for sheets in general
  // scrollable: lets ApplicationV2 auto-preserve scroll position across re-renders
  static PARTS = {
    body: {
      template: "systems/eclipsephase/templates/actor/actor-sheet.html",
      root: true,
      scrollable: ["#egoPane", "#skillsPane", "#bodySubNav", "#bodyDetails", "#vehiclesPane", "#weaponsPane", "#psiPane", "#gmEffectsList", "#rezLedger", ".contentright", ".wrapperright"]
    }
  };

  //Config for fixed Tabs
  static TABS = {
    primary: {
      initial: "skills",
      tabs: [
        { id: "ego", label: "ep2e.actorSheet.leftTabs.identityTab" },
        { id: "skills", label: "ep2e.actorSheet.rightTabs.skillsTab" },
        { id: "morph", label: "ep2e.actorSheet.rightTabs.bodiesTab" },
        { id: "weapons", label: "ep2e.actorSheet.rightTabs.inventoryTab" },
          { id: "psi", label: "ep2e.actorSheet.rightTabs.psiTab" },
        { id: "gmInfo", label: "ep2e.actorSheet.rightTabs.gmInfoTab" }
      ]
    },
    secondary: {
      initial: "",
      tabs: []
    },
    limited: {
      initial: "physicalDescription",
      tabs: [
        { id: "physicalDescription", label: "ep2e.actorSheet.limitedTabs.physicalDescription" },
        { id: "registeredId", label: "ep2e.actorSheet.limitedTabs.registeredId" }
      ]
    }
  };

  //Config for dynamic Tabs based on items (e.g. morphs)
  _getTabsConfig(group) {
  if (group === "morph") {
    const tabs = [];

    for (const body of Object.values(this.document.bodies ?? {})) {
      if (body?.bodyType !== "morph") continue;
      const morphId = body?.morphdetails?.[0]?.id;
      if (!morphId) continue;

      tabs.push({
        id: this.document.system.activeMorph === morphId ? "sleeved" : morphId
      });
    }

    for (const vehicle of (this.document.remoteVehicles ?? [])) {
      tabs.push({ id: vehicle.id });
    }

    return {
      initial: "sleeved",
      tabs
    };
  }

  if (group === "id") {
    const tabs = [];

    for (const item of this.document.ids ?? []) {
      const idTab = this.document.system.activeID === item.id ? "active" : item.id;
      tabs.push({ id: idTab });
    }

    return {
      initial: "active",
      tabs
    };
  }

  return super._getTabsConfig(group);
  }

  //Config of tab groups
  tabGroups = {
    primary: "skills",
    morph: "sleeved",
    id: "active",
    ego: "traits-flaws",
    limited: "physicalDescription"
  };

  // Psi Infection details panel - client-local like tabGroups above, not actor data, so toggling
  // it never syncs to other owners' simultaneously-open sheets of the same actor.
  _psiDetailsOpen = true;

  /**
   * Opens where the actor's current modifiers come from: each source with the actions it reaches,
   * and their sums on a physical and on a mental action.
   * @returns {Promise<void>} Resolves once the dialog is closed
   */
  static async _onModifierBreakdown() {
    const content = await foundry.applications.handlebars.renderTemplate(MODIFIER_BREAKDOWN, this.actor.system.currentStatus ?? {});
    await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("ep2e.sideCar.currentStatus.headline") },
      classes: ["eclipsephase", "ep-modifier-breakdown-dialog"],
      content,
      buttons: [{ action: "close", label: game.i18n.localize("Close"), default: true }],
      modal: true,
      rejectClose: false,
      position: { width: 420 }
    });
  }

  static async _onEditImage(event, target) {
    const field = target.dataset.field || "img";
    const current = foundry.utils.getProperty(this.document, field) || "";

    const FilePickerClass =
      foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;

    const fp = new FilePickerClass({
      type: "image",
      current,
      callback: async (path) => {
        await this.document.update({ [field]: path });
      }
    });

    return fp.browse();
  }

  /**
   * Prepares the whole sheet context: items, tabs, strain family and whether the Psi skill shows.
   * @param {Object} options - The render options
   * @returns {Promise<Object>} The context
   */
  async _prepareContext(options) {
    const actor = this.document
    const context = await super._prepareContext(options);
    context.config = CONFIG.eclipsephase;
    context.isGM = game.user.isGM;

    const autoPushSelection = actor.system.additionalSystems?.autoPushSelection;
    context.autoPushLabel = autoPushSelection && autoPushSelection !== "none" ? game.i18n.localize("ep2e.roll.dialog.push." + autoPushSelection) : "";
    context.sustaining = sustainedSleights(actor);
    context.showPsiSkill = isAsync(actor);
    context.infectionShown = catchesInfection(actor);
    context.exsurgentPushBlocked = exsurgentPush(actor)?.available === false;

    const strainFamily = getStrainFamily(actorStrainFamily(actor));
    const substrate = strainFamily.substrate(actor);
    context.sleightBlockedLabel = substrate.blocked ? game.i18n.localize(substrate.tooltipKey) : "";
    context.sleightPenaltyLabel = substrate.penalised ? game.i18n.localize(strainFamily.mismatchKey) : "";

    await this._prepareCharacterItems(context);
    await this._prepareRenderedHTMLContent(context);

    context.editable = this.isEditable;
    context.tokenControl = SHEET.tokenControl(this.sheetToken, this.isEditable);
    context.psiDetailsOpen = this._psiDetailsOpen;

    context.sleightFamily = strainFamily.id;
    context.subStrainOptions = strainFamily.subStrains;
    context.strainDetailsPartial = strainFamily.detailsPartial;
    context.strainFamilyMissing = strainFamily.missing === true;

    //Tabs are getting prepared AFTER the items are created, as some items define the tabs (e.g. morph/id)
    if (game.user.isGM || actor.isOwner){
      context.tabs = {
        primary: this._prepareTabs("primary"),
        secondary: this._prepareTabs("secondary"),
        morph: this._prepareTabs("morph"),
        id: this._prepareTabs("id")
      };

      context.tabGroups = this.tabGroups;

      if (context.tabs.primary?.psi) {
        context.tabs.primary.psi.label = strainTabLabel(strainFamily);
      }
    }
    else {
      context.tabGroups = { limited: this.tabGroups.limited };
    }

    if (actor.type === "character") context.rechargeSegments = rechargeSegments(actor);

    Hooks.callAll("eclipsephase.prepareActorSheetContext", this, context);

    return context;
  }

  //Insert the template
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    parts.body.template = this._getSheetTemplate();
    return parts;
  }

  // The linked token the sheet was opened from.
  _openedFrom = null;

  /**
   * The token this sheet belongs to: the one a token's own actor sits on, or the linked token the
   * sheet was opened from, as long as it is still on its scene.
   * @returns {TokenDocument|null} The token
   */
  get sheetToken() {
    if (this.document.token) return this.document.token;
    const token = this._openedFrom;
    return token?.parent?.tokens?.get(token.id) === token ? token : null;
  }

  /** @inheritDoc */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    if (options.isFirstRender || options.token) this._openedFrom = options.token ?? null;
  }

  /** @inheritDoc */
  _getHeaderControls() {
    return SHEET.sheetHeaderControls(this.options.window.controls?.slice() ?? [], {
      document: this.actor,
      limited: !game.user.isGM && !this.actor.isOwner,
      token: this.sheetToken
    });
  }

  /**
   * The sheet has a fixed size, so it stays out of a browser window of its own.
   * @returns {Boolean} Always false
   */
  _canDetach() {
    return false;
  }

  //Insert the sheet dimensions
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.setPosition(this._getSheetDimensions());
    this.element.addEventListener("pointerdown", event => { this._press = this.#pressOnField(event); }, { capture: true });
  }

  /**
   * A press of the mouse on a field, until it is released and its click is through. A further press
   * ends it too, for a release the browser never reported.
   * @param {PointerEvent} event - The press
   * @returns {Promise<void>|null} Resolves after the click, null when the press is not on a field
   */
  #pressOnField(event) {
    if (!event.target.closest("input, select, textarea, label")) return null;
    return new Promise(resolve => {
      const listening = new AbortController();
      const released = () => {
        listening.abort();
        setTimeout(resolve);
      };
      for (const type of ["pointerup", "pointercancel", "pointerdown"]) window.addEventListener(type, released, { capture: true, signal: listening.signal });
    });
  }

  /**
   * Holds the new drawing back while a field is pressed: put into the sheet in between, it would
   * take the field away and swallow the click.
   * @inheritDoc
   */
  async _renderHTML(context, options) {
    const rendered = await super._renderHTML(context, options);
    await this._press;
    return rendered;
  }

  /**
   * What the sheet's form saves. A jammed drone shows the ego's aptitudes, skills and Ego Flex in
   * its fields, which must never be saved over the drone's own.
   * @param {Event} event - The submit event
   * @param {HTMLFormElement} form - The form
   * @param {FormDataExtended} formData - Its data
   * @param {Object} [updateData] - Further data to save
   * @returns {Object} The data to save
   */
  _prepareSubmitData(event, form, formData, updateData) {
    const data = super._prepareSubmitData(event, form, formData, updateData);
    return jammingEgo(this.document) ? stripEgoOverlay(data) : data;
  }

  /**
   * Remembers the field in use. Core remembers it by name alone, which finds another item's field.
   * @inheritDoc
   */
  _preSyncPartState(partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state);
    state.field = SHEET.fieldInUse(priorElement);
    if (state.field) state.focus = undefined;
  }

  /**
   * Puts the focus back. Core looks in the part it has just emptied into the sheet, so the search
   * runs on the sheet itself.
   * @inheritDoc
   */
  _syncPartState(partId, newElement, priorElement, state) {
    super._syncPartState(partId, newElement, priorElement, state);
    if (state.field) SHEET.returnToField(this.element, state.field);
    else if (state.focus && !newElement.querySelector(state.focus)) this.element.querySelector(state.focus)?.focus();
  }

  //Sheet template based on actor.type
  _getSheetTemplate() {
    const actor = this.document;
    const showEverything = game.settings.get("eclipsephase", "showEverything");
    const hideNPCs = game.settings.get("eclipsephase", "hideNPCs");

    const actorSheet = "systems/eclipsephase/templates/actor/actor-sheet.html";
    const limitedSheet = "systems/eclipsephase/templates/actor/sheet-limited.html";

    if (actor.type === "character") {
      if (showEverything) return actorSheet;
      return (!game.user.isGM && !actor.isOwner) ? limitedSheet : actorSheet;
    }

    if (actor.type === "npc") {
      return (!game.user.isGM && !actor.isOwner) ? limitedSheet : actorSheet;
    }

    if (actor.type === "goon") {
      return (!game.user.isGM && !actor.isOwner) ? limitedSheet : actorSheet;
    }

    return actorSheet;
  }

  //Sheet dimensions based on actor.type
  _getSheetDimensions() {
    const actor = this.document;
    const showEverything = game.settings.get("eclipsephase", "showEverything");
    const hideNPCs = game.settings.get("eclipsephase", "hideNPCs");

    if (actor.type === "character") {
      if (showEverything) return { width: 1050, height: 870 };
      return (!game.user.isGM && !actor.isOwner)
        ? { width: 800, height: 682 }
        : { width: 1050, height: 870 };
    }

    if (hideNPCs && !game.user.isGM && !actor.isOwner) {
      return { width: 800, height: 366 };
    }

    if (!game.user.isGM && !actor.isOwner) {
      return { width: 800, height: 366 };
    }

    // NPC and Goon share the same sheet height now - no more separate, shorter Goon variant.
    return { width: 1058, height: 675 };
  }

  //Registering HTML-editors to actor sheets
  async _prepareRenderedHTMLContent(sheetData) {
    const actor = this.document;
    const actorModel = actor.system;

    const biographyRaw = actorModel.biography ?? "";
    const museRaw = actorModel.muse?.description ?? "";

    sheetData.actor = actor;

    sheetData.htmlBiography = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      biographyRaw,
      { async: true }
    );

    sheetData.htmlPsiStrainDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      actorModel.psiStrain?.description ?? "",
      { async: true }
    );

    sheetData.biographyValue = HELPER._normalizeRichTextForProseMirror(biographyRaw);

    if (actor.type === "character") {
      sheetData.htmlMuseDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        museRaw,
        { async: true }
      );

      sheetData.museDescriptionValue = HELPER._normalizeRichTextForProseMirror(museRaw);
    }
  }
  
  //Registering and sorting character items into buckets for context
  async _prepareCharacterItems(sheetData) {
    const actor = this.document;
    const actorModel = actor.system;

      // Initialize containers.

      const gear = [];
      const consumable = [];
      const ammo = {
        beam: [],
        kinetic: [],
        seeker: [],
        spray: [],
        rail: [],
        chemical: [],
        swarm: []
      };
      const id = [];
      const know = [];
      const special = [];
      const trait = [];
      const flaw = [];
      const rangedweapon = [];
      const ccweapon = [];
      const armor = [];
      // A character's Stash, by the sections of the Stash tab.
      const stash = { armor: [], weapons: [], consumables: [], gear: [], programs: [] };
      const aspect = {
          none: [],
          chi: [],
          gamma: [],
          epsilon: [],
          None: [],
          Chi: [],
          Gamma: [],
          Epsilon: []
      };
      const program = [];
      const vehicle = {
          robot: [],
          vehicle: [],
          animal: [],
          Robot: [],
          Vehicle: [],
          Morph: [],
          'Smart-Animal': []
      };
      const bodies = {};
      const morph = [];
      //section is marked to be deleted due to being deprecated since morphs are items now
      const morphtrait = {
          morph1: [],
          morph2: [],
          morph3: [],
          morph4: [],
          morph5: [],
          morph6: []
      };
      const morphflaw = {
          morph1: [],
          morph2: [],
          morph3: [],
          morph4: [],
          morph5: [],
          morph6: []
      };
      const ware = {
          morph1: [],
          morph2: [],
          morph3: [],
          morph4: [],
          morph5: [],
          morph6: []
      };

      const jamBlock = MORPHFUNCTION.jamBlockReason(actor);
      let migrationBridge = 0;
      for (let item of actor.items){
        // An NPC's or goon's one body takes the "activeMorph" key, a vehicle it is included.
        if (item.type === "morph" || (item.type === "vehicle" && actor.type !== "character" && item.id === actor.system.activeMorph)){
          let morphID
          migrationBridge += 1;
          if (actor.type === "character") morphID = item.id
          if (actor.type !== "character") morphID = "activeMorph"
          bodies[morphID] = newBodyBucket(item.type)
        }
        // Vehicles are bodies too (same bucket shape/key scheme), but get their own tab/card via
        // actor.remoteVehicles below, not the Morphs loop - bodyType lets morph-tab.html tell them apart.
        // Non-character actors get a separate fixed key from Morphs ("activeVehicle") so an NPC/Goon
        // that happens to carry both a leftover Morph and a Vehicle doesn't merge them into one bucket.
        else if (item.type === "vehicle"){
          let vehicleID
          if (actor.type === "character") vehicleID = item.id
          if (actor.type !== "character") vehicleID = "activeVehicle"
          bodies[vehicleID] = newBodyBucket("vehicle")
        }


      }
      if (migrationBridge === 0){
        bodies["migrationBody"] = newBodyBucket("morph")
      }
      actor.bodies = bodies;
      // Iterate through items, allocating to containers
      for (let item of actor.items) {
        let itemModel = item.system;
        const boundTo = item.system.boundTo;

        item.img = item.img || DEFAULT_TOKEN;
        // Used by the Jam button (Morphs and Vehicles alike) to decide enabled-vs-disabled+tooltip.
        item.hasPuppetSock = (actorModel.additionalSystems.puppetSocked ?? []).includes(item.id);
        if (item.type === "morph" || item.type === "vehicle") {
          // A destroyed body can be neither jammed nor sent out; anyone down cannot start a jam.
          item.destroyed = MORPHFUNCTION.bodyIsDestroyed(item);
          item.jamBlock = item.destroyed ? game.i18n.localize("ep2e.morph.drone.destroyed") : jamBlock;
          const drone = deployedDrone(item);
          item.deployed = !!drone;
          item.droneDown = drone?.statuses?.has("dead") === true;
          // A body out only for a jam counts as jammed from the moment it is out, so its tab never
          // offers Jam and Recall while the jam is still being set up.
          item.droneJammed = !!drone && (jammedDrone(actor)?.id === drone.id || drone.flags.eclipsephase.drone.temporary === true);
          item.droneJamBlock = drone ? droneJamBlock(actor, item, jamBlock) : null;
          // A vehicle at home that is destroyed, or whose damage has reached its Durability, rolls nothing.
          const durability = Number(item.system.dur) || 0;
          const disabled = durability > 0 && MORPHFUNCTION.storedBodyDamage(item).value >= durability;
          item.rollBlock = item.destroyed ? game.i18n.localize("ep2e.morph.drone.destroyed")
            : disabled ? game.i18n.localize("ep2e.morph.drone.disabled") : null;
        }

        //Adds morphs to their container AND creates a subcontainer to morphflaws/traits and ware
        if (item.type === "morph" && actor.type === "character"){
          const morphID = (item.id);
          const category = bodies[morphID];
          category.morphdetails.push(item);
          category.hasMovement = hasAnyMovement(item);
          category.damage = bodyDamageView(actor, item);
        }
        else if (item.type === "morph" && actor.type !== "character"){
          const category = bodies["activeMorph"];
          category.morphdetails.push(item);
          category.hasMovement = hasAnyMovement(item);
        }
        else if (item.type === "vehicle" && actor.type !== "character" && item.id === actorModel.activeMorph){
          const category = bodies["activeMorph"];
          category.morphdetails.push(item);
          category.hasMovement = hasAnyMovement(item);
        }
        else if (item.type === "vehicle" && actor.type === "character"){
          const category = bodies[item.id];
          category.morphdetails.push(item);
          category.hasMovement = hasAnyMovement(item);
          category.damage = bodyDamageView(actor, item);
        }
        else if (item.type === "vehicle" && actor.type !== "character"){
          const category = bodies["activeVehicle"];
          category.morphdetails.push(item);
          category.hasMovement = hasAnyMovement(item);
        }

        // Append to features.
        if (item.type === 'specialSkill') {
          let aptSelect = 0;
          if (itemModel.aptitude === "int") {
            aptSelect = actorModel.aptitudes.int.value;
          }
          else if (itemModel.aptitude === "cog") {
            aptSelect = actorModel.aptitudes.cog.value;
          }
          else if (itemModel.aptitude === "ref") {
            aptSelect = actorModel.aptitudes.ref.value;
          }
          else if (itemModel.aptitude === "som") {
            aptSelect = actorModel.aptitudes.som.value;
          }
          else if (itemModel.aptitude === "wil") {
            aptSelect = actorModel.aptitudes.wil.value;
          }
          else if (itemModel.aptitude === "sav") {
            aptSelect = actorModel.aptitudes.sav.value;
          }
          item.roll = (Number(itemModel.value) + aptSelect)<100 ? Number(itemModel.value) + aptSelect : 100;
          item.specroll = ((Number(itemModel.value) + aptSelect)<100 ? Number(itemModel.value) + aptSelect : 100) + 10;
          SHEET.raiseLentSkill(actor, item);
          special.push(item);
          }
          else if (item.type === 'knowSkill') {
            let aptSelect = 0;
            if (itemModel.aptitude === "int") {
              aptSelect = actorModel.aptitudes.int.value;
            }
            else if (itemModel.aptitude === "cog") {
              aptSelect = actorModel.aptitudes.cog.value;
            }
            item.roll = (Number(itemModel.value) + aptSelect)<100 ? Number(itemModel.value) + aptSelect : 100;
            item.specroll = ((Number(itemModel.value) + aptSelect)<100 ? Number(itemModel.value) + aptSelect : 100) + 10;
            SHEET.raiseLentSkill(actor, item);
            know.push(item);
          }
          else if (item.type === "id"){
            item.system.displayNumber =  id.length + 1;
            id.push(item);
          }
          else if (item.type === 'trait' || item.system.traitType === "trait" && item.system.ego) {
            trait.push(item);
          }
          else if (item.type === 'flaw' || item.system.traitType === "flaw" && item.system.ego) {
            flaw.push(item);
          }
          else if (itemModel.displayCategory === 'ranged') {

            let weaponAdditions = traitAndAccessoryFinder(itemModel)

            itemModel.additionalSystems.mode1Traits = weaponAdditions.mode1TraitCounter
            itemModel.additionalSystems.mode2Traits = weaponAdditions.mode2TraitCounter
            itemModel.additionalSystems.accessories = weaponAdditions.accessoryCounter

            let slotType = itemModel.slotType;
            let firingMode1 = itemModel.mode1.firingMode;
            let firingMode2 = itemModel.mode2.firingMode;
            switch (slotType){
              case 'integrated':
                itemModel.slotName = "ep2e.item.weapon.table.slot.integrated";
                break;
              case 'sidearm':
                itemModel.slotName = "ep2e.item.weapon.table.slot.sidearm";
                break;
              case 'oneHanded':
                itemModel.slotName = "ep2e.item.weapon.table.slot.oneHanded";
                break;
              case 'twoHanded':
                itemModel.slotName = "ep2e.item.weapon.table.slot.twoHanded";
                break;
              case 'bulky':
                itemModel.slotName = "ep2e.item.weapon.table.slot.bulky";
                break;
              default:
                break;
            }
            switch (firingMode1){
              case 'ss':
                itemModel.firingModeLabel1 = "ep2e.item.weapon.table.firingMode.ss";
                break;
              case 'sa':
                itemModel.firingModeLabel1 = "ep2e.item.weapon.table.firingMode.sa";
                break;
              case 'saBF':
                itemModel.firingModeLabel1 = "ep2e.item.weapon.table.firingMode.saBF";
                break;
              case 'bfFA':
                itemModel.firingModeLabel1 = "ep2e.item.weapon.table.firingMode.bfFA";
                break;
              case 'saBFfa':
                itemModel.firingModeLabel1 = "ep2e.item.weapon.table.firingMode.saBFfa";
                break;
              default:
                break;
            }
            switch (firingMode2){
              case 'ss':
                itemModel.firingModeLabel2 = "ep2e.item.weapon.table.firingMode.ss";
                break;
              case 'sa':
                itemModel.firingModeLabel2 = "ep2e.item.weapon.table.firingMode.sa";
                break;
              case 'saBF':
                itemModel.firingModeLabel2 = "ep2e.item.weapon.table.firingMode.saBF";
                break;
              case 'bfFA':
                itemModel.firingModeLabel2 = "ep2e.item.weapon.table.firingMode.bfFA";
                break;
              case 'saBFfa':
                itemModel.firingModeLabel2 = "ep2e.item.weapon.table.firingMode.saBFfa";
                break;
              default:
                break;
            }
            rangedweapon.push(item);
          }
          else if (itemModel.displayCategory === 'ccweapon') {

            let weaponAdditions = traitAndAccessoryFinder(itemModel)

            itemModel.additionalSystems.mode1Traits = weaponAdditions.mode1TraitCounter
            itemModel.additionalSystems.mode2Traits = weaponAdditions.mode2TraitCounter
            itemModel.additionalSystems.accessories = weaponAdditions.accessoryCounter

            let slotType = itemModel.slotType;
              switch (slotType){
                case 'integrated':
                  itemModel.slotName = "ep2e.item.weapon.table.slot.integrated";
                  break;
                case 'sidearm':
                  itemModel.slotName = "ep2e.item.weapon.table.slot.sidearm";
                  break;
                case 'oneHanded':
                  itemModel.slotName = "ep2e.item.weapon.table.slot.oneHanded";
                  break;
                case 'twoHanded':
                  itemModel.slotName = "ep2e.item.weapon.table.slot.twoHanded";
                  break;
                case 'bulky':
                  itemModel.slotName = "ep2e.item.weapon.table.slot.bulky";
                  break;
                default:
                  break;
              }
            ccweapon.push(item);
          }
          else if (itemModel.displayCategory === 'armor') {
            let slotType = itemModel.slotType;
              switch (slotType){
                case 'main':
                  itemModel.slotName = "ep2e.item.armor.table.type.mainShort";
                  break;
                case 'additional':
                  itemModel.slotName = "ep2e.item.armor.table.type.additionalShort";
                  break;
                default:
                  break;
              }
            armor.push(item);
            // A character's armour is placed with the rest of what it carries, below.
            if (actor.type !== "character" && itemModel.boundTo && bodies[itemModel.boundTo]) {
              bodies[itemModel.boundTo].morpharmor.push(item);
              bodies[itemModel.boundTo].armorCount += 1;
            }
          }
          else if (item.type === 'aspect') {
            let psiDuration = itemModel.duration;
            let psiAction = itemModel.actionType;
            switch (psiDuration) {
              case 'instant':
                itemModel.durationName = "ep2e.item.aspect.table.duration.instant"
                break;
              case 'action':
                itemModel.durationName = "ep2e.item.aspect.table.duration.action"
                break;
              case 'minutes':
                itemModel.durationName = "ep2e.item.aspect.table.duration.minutes"
                break;
              case 'hours':
                itemModel.durationName = "ep2e.item.aspect.table.duration.hours"
                break;
              case 'days':
                itemModel.durationName = "ep2e.item.aspect.table.duration.days"
                break;
              case 'sustained':
                itemModel.durationName = "ep2e.item.aspect.table.duration.sustained"
                break;
              default:
                break;
            }
    
            switch (psiAction) {
              case 'quick':
                itemModel.actionName = "ep2e.item.aspect.table.action.quick"
                break;
              case 'task':
                itemModel.actionName = "ep2e.item.aspect.table.action.task"
                break;
              case 'complex':
                itemModel.actionName = "ep2e.item.aspect.table.action.complex"
                break;
              default:
                break;
            }
            aspect[itemModel.psiType].push(item);
          }
          else if (item.type === 'program' || item.system.slotType === 'digital') {

            if (itemModel.slotType === 'digital')
            itemModel.slotName = "ep2e.item.general.table.slot.digital";

            program.push(item);
          }
          else if (item.system.slotType === 'accessory' || item.system.slotType === 'bulky' || item.system.slotType === 'notMobile') {
            let slotType = itemModel.slotType;
              switch (slotType){
                case 'accessory':
                  itemModel.slotName = "ep2e.item.general.table.slot.accessory";
                  break;
                case 'bulky':
                  itemModel.slotName = "ep2e.item.general.table.slot.bulky";
                  break;
                case 'notMobile':
                  itemModel.slotName = "ep2e.item.general.table.slot.notMobile";
                  break;
                default:
                  break;
              }
            gear.push(item);
          }
          else if (item.system.slotType === 'consumable' && item.system.slotType != 'digital' && item.type != "grenade" && item.type != "ammo") {
            if (item.type === "drug" && isAmmoPack(item.system)){
              itemModel.slotName = "ep2e.item.drug.table.isAmmo";
              itemModel.canTakeDose = false;
              if (item.system.active || actor.type !== "character"){
                ammo.chemical.push(item);
              }
            }
            else if (item.type === "drug"){
              itemModel.slotName = drugVector(item.system)?.label ?? "ep2e.item.general.table.slot.drug";
              itemModel.canTakeDose = true;
              itemModel.dosesLeft = dosesRemaining(item.system);
            }
            else {
              itemModel.slotName = "ep2e.item.general.table.slot.consumable";
            }
            consumable.push(item);
          }
          else if (item.type === 'ammo'|| item.type === 'grenade'){
            switch (item.type) {
              case 'grenade':
              itemModel.slotName = "ep2e.item.general.table.slot.grenade";
              itemModel.canThrow = true;
              break;
              case 'ammo':
              itemModel.slotName = "ep2e.item.general.table.slot.ammo";
              break;
              default:
              break;
            }

            if (item.system.active){
              switch(item.system.type){
                case 'beam':
                ammo.beam.push(item);
                break;
                case 'kinetic':
                ammo.kinetic.push(item);
                break;
                case 'seeker':
                ammo.seeker.push(item);
                break;
                case 'spray':
                  if(item.system.traits.nanoSwarm.value){
                    ammo.swarm.push(item);
                  }
                  else{
                    ammo.spray.push(item);
                  }
                break;
                case 'rail':
                ammo.rail.push(item);
                break;
                default:
                  break;
              }
            }
            consumable.push(item);
          }
          else if (item.type === 'vehicle') {
            let slotType = itemModel.slotType;
              switch (slotType){
                case 'vs':
                  itemModel.slotName = "ep2e.item.vehicle.table.size.vs";
                  break;
                case 's':
                  itemModel.slotName = "ep2e.item.vehicle.table.size.s";
                  break;
                case 'n':
                  itemModel.slotName = "ep2e.item.vehicle.table.size.m";
                  break;
                case 'l':
                  itemModel.slotName = "ep2e.item.vehicle.table.size.l";
                  break;
                case 'vl':
                  itemModel.slotName = "ep2e.item.vehicle.table.size.vl";
                  break;
                default:
                  break;
              }
            itemModel.wt = Math.round(itemModel.dur / 5);
            if (itemModel.chassisType != "animal"){
              itemModel.dr = Math.round(itemModel.dur * 2);
            }
            else {
              itemModel.dr = Math.round(itemModel.dur * 1.5);
            }
            itemModel.luc = Math.round(itemModel.aptitudes.wil.value * 2);
            itemModel.tt = Math.round(itemModel.luc / 5);
            itemModel.ir = Math.round(itemModel.luc * 2);
            for (const aptitude of Object.values(itemModel.aptitudes)) {
              aptitude.roll = (aptitude.value ?? 0) * 3;
            }
            vehicle[itemModel.chassisType].push(item)
          }
        else if (item.type === 'ware' && itemModel.boundTo && bodies[boundTo]) {
              const path = bodies[boundTo].morphgear;
              bodies[boundTo].gearCount += 1;
              path.push(item);
        }
        else if (item.type === "traits" && itemModel.traitType === "flaw" && itemModel.boundTo && bodies[boundTo]) {
            const path = bodies[boundTo].morphflaws;
            bodies[boundTo].flawsCount += 1;
            path.push(item);
        }
        else if (item.type === "traits" && itemModel.traitType === "trait" && itemModel.boundTo && bodies[boundTo]) {
            const path = bodies[boundTo].morphtraits;
            bodies[boundTo].traitsCount += 1;
            path.push(item);
        }
      }


      // A character's carried items go to the body they lie on, or into the Stash.
      if (actor.type === "character") {
        const place = (item, section) => {
          const where = MORPHFUNCTION.locationOf(actor, item);
          const bucket = where !== MORPHFUNCTION.STASH ? bodies[where] : null;
          if (!bucket) {
            stash[section].push(item);
            return;
          }
          bucket.peripherals[section].push(item);
          bucket.peripheralCount += 1;
        };
        for (const item of armor) place(item, "armor");
        for (const item of [...rangedweapon, ...ccweapon]) place(item, "weapons");
        for (const item of consumable) place(item, "consumables");
        for (const item of gear) place(item, "gear");
        stash.programs.push(...program);
        stash.count = stash.armor.length + stash.weapons.length + stash.consumables.length + stash.gear.length + stash.programs.length;
        for (const [key, bucket] of Object.entries(bodies)) {
          bucket.internalCount = bucket.traitsCount + bucket.flawsCount + bucket.gearCount;
          bucket.peripheralsOpen = isSectionOpen(actor, key, "peripherals");
          bucket.internalsOpen = isSectionOpen(actor, key, "internals");
        }
      }

      // Assign and return
      actor.trait = trait;
      actor.flaw = flaw;
      actor.morphTrait = morphtrait;
      actor.morphFlaw = morphflaw;
      actor.rangedWeapon = rangedweapon;
      actor.ccweapon = ccweapon;
      actor.armor = armor;
      actor.stash = stash;
      actor.ware = ware;
      actor.aspect = aspect;
      actor.program = program;
      actor.gear = gear;
      actor.consumable = consumable;
      actor.armedExplosives = armedExplosives(actor);
      actor.gearActive = gear.filter(item => item.system.active);
      actor.consumableActive = actor.type === "character" ? consumable.filter(item => item.system.active) : consumable;
      // A jammed drone lists the Field and Know skills of the ego jamming it, in place of its AI's.
      const ego = jammingEgo(actor);
      const egoRows = ego ? egoSkillRows(ego, actorModel.aptitudes) : null;
      actor.knowSkill = egoRows?.know ?? know;
      actor.specialSkill = egoRows?.special ?? special;
      actor.jammedBy = ego?.name ?? null;
      actor.vehicle = vehicle;
      actor.remoteVehicles = [...vehicle.robot, ...vehicle.vehicle, ...vehicle.animal].filter(v => actor.type === "character" || v.id !== actorModel.activeMorph).map(v => {
        const bodyKey = actor.type === "character" ? v.id : "activeVehicle";
        const bucket = bodies[bodyKey] ?? newBodyBucket("vehicle");
        v.traitsCount = bucket.traitsCount;
        v.morphtraits = bucket.morphtraits;
        v.flawsCount = bucket.flawsCount;
        v.morphflaws = bucket.morphflaws;
        v.gearCount = bucket.gearCount;
        v.morphgear = bucket.morphgear;
        v.armorCount = bucket.armorCount;
        v.morpharmor = bucket.morpharmor;
        v.peripherals = bucket.peripherals;
        v.peripheralCount = bucket.peripheralCount;
        v.internalCount = bucket.internalCount;
        v.peripheralsOpen = bucket.peripheralsOpen;
        v.internalsOpen = bucket.internalsOpen;
        v.bodyKey = bodyKey;
        v.damage = bucket.damage;
        v.hasMovement = hasAnyMovement(v);
        return v;
      });
      actor.actorType = "PC";
      // A drone's own sheet offers to bring it home, or to write it off once destroyed.
      actor.isDrone = isDrone(actor);
      actor.droneDown = actor.isDrone && actor.statuses?.has("dead") === true;
      // Its own sheet offers the jam only when its owner could start it from the vehicle's tab.
      const droneOwner = actor.isDrone ? fromUuidSync(actor.flags.eclipsephase.drone.owner) : null;
      const ownVehicle = droneOwner?.items.get(actor.flags.eclipsephase.drone.vehicle);
      const puppetSocked = (droneOwner?.system?.additionalSystems?.puppetSocked ?? []).includes(ownVehicle?.id);
      actor.droneCanBeJammed = !!ownVehicle && !actor.jammedBy && puppetSocked && !MORPHFUNCTION.jamBlockReason(droneOwner)
        && !["dead", "unconscious"].some(id => actor.statuses?.has(id));
      actor.ammo = ammo;
      actor.morph = morph;
      actor.ids = id;
      actor.currentIdName = actor.ids.find(i => i.id === actor.system.activeID)?.name ?? "";

      actorModel.additionalSystems.hasSleightAccess = !!actorModel.additionalSystems.hasPsi;
      


  }

  //Code that runs every time the sheet renders anew (e.g. open a formerly closed sheet)
  async _onRender(context, options) {
      const actor = this.document;

      await super._onRender(context, options);

      SHEET.markLentSkills(this.element, actor);
      SHEET.markRelievedItems(this.element, actor);
      SHEET.markBlockedRolls(this.element, actor);

      if (game.user.isGM || actor.isOwner){
      try {
        await this.changeTab(this.tabGroups.primary, "primary", { force: true });
      } catch (err) {
        await this.changeTab(this.constructor.TABS.primary.initial, "primary", { force: true });
      }

      //Sets the opened tab for PC sheets
      if (actor.type === "character"){
        this._syncManualTabGroup("morph");
        this._syncManualTabGroup("id");

      }
    }

   for (const el of this.element.querySelectorAll(".item-drag")) {
      el.setAttribute("draggable", "true");
      el.addEventListener("dragstart", this._onNativeItemDragStart.bind(this));
    }

    const html = this.element;
    const actorModel = actor.system;
    const brewStatus = game.settings.get("eclipsephase", "superBrew");
    if (!html) return;

    SHEET.registerEffectHandlers(html, this.actor);
    SHEET.registerCommonHandlers(html, this.actor);
    SHEET.followingTooltips(html, html);
    for (const control of html.querySelectorAll(".ep-armed-detonate, .ep-armed-defuse, .ep-armed-open, .ep-armed-locate")) {
      control.addEventListener("click", event => {
        event.preventDefault();
        const message = game.messages.get(control.dataset.messageId);
        if (!message) return;
        if (control.classList.contains("ep-armed-detonate")) detonateArmed(message);
        else if (control.classList.contains("ep-armed-defuse")) defuseArmed(message);
        else if (control.classList.contains("ep-armed-open")) openArmedItem(message);
        else panToArmed(message);
      });
    }

    // Hide native window header and wire custom title bar instead
    const windowHeader = html.querySelector('.window-header');
    if (windowHeader) windowHeader.style.display = 'none';

    const titlebar = html.querySelector('.ep-sheet-titlebar');
    SHEET.addWindowControls(this, titlebar);
    SHEET.addDragSupport(this, titlebar);
    SHEET.addMinimizeSupport(this, titlebar);

    if (!this.isEditable) return;

    this._activItemListeners(html, actor, brewStatus);
    this._activPoolListeners(html, actor, brewStatus);
    this._activSupportListeners(html, actor, brewStatus);
    this._activIdentityListeners(html, actor, brewStatus);
    this._activHealthListeners(html, actor, actorModel, brewStatus);
  }

    _canDragStart(selector) {
    return this.isEditable;
  }

  _canDragDrop(selector) {
    return true;
  }


  //Drag Items
  _onNativeItemDragStart(event) {

    const dragHandle = event.currentTarget;
    const itemId = dragHandle.dataset.itemid;
    if (!itemId) return;

    const item = this.actor.items.get(itemId);
    if (!item) return;

    const rolledFrom =
    item.system?.displayCategory === "ranged" ? "rangedWeapon" :
    item.system?.displayCategory === "ccweapon" ? "ccWeapon" :
    null;

    const dragData = {
      type: "Item",
      uuid: item.uuid,
      itemId: item.id,
      actorId: this.actor.id,
      actorUuid: this.actor.uuid,
      itemType: item.type,
      systemId: game.system.id,
      rolledFrom,
      epTransfer: {
        sourceActorId: this.actor.id,
        sourceActorUuid: this.actor.uuid
      }
    };


    event.dataTransfer.setData("text/plain", JSON.stringify(dragData));
  }

  async _onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    return super._onDrop(event);
  }

  async _onDropItem(event, item) {
    const targetActor = this.actor;
    const sourceActor = item.parent instanceof Actor ? item.parent : null;

    // Dropped back onto the same actor sheet: do nothing
    if (sourceActor && sourceActor.id === targetActor.id) {
      return null;
    }

    if (targetActor.type === "character" && npcOnly(item)) {
      ui.notifications.warn(game.i18n.format("ep2e.actorSheet.warnings.npcOnly", { name: item.name }));
      return null;
    }

    // Cross-actor transfer
    if (sourceActor && sourceActor.id !== targetActor.id) {
      // Of a stack, the giver says how many packs go - all of them unless told otherwise.
      let quantity = 1;
      const held = Math.floor(Number(item.system?.quantity) || 0);
      if (held > 1) {
        const answer = await SHEET.askStackCount(item.name, held, {
          actionKey: "ep2e.actorSheet.button.giveItem",
          copyKey: "ep2e.actorSheet.popUp.moveStackCopy",
          labelKey: "ep2e.actorSheet.popUp.moveStackLabel",
          start: held
        });
        if (!answer.confirm) return null;
        quantity = answer.count;
      }

      const canEditSource = sourceActor.isOwner;
      const canEditTarget = targetActor.isOwner;
      // Direct transfer if current user owns both sides
      if (canEditSource && canEditTarget) {
        // Armor is always body-bound - re-resolve it for the target actor instead of carrying
        // over whatever boundTo it had on the source, which would point at a body that doesn't exist here.
        // Incoming armor on a character always lands in the (character-only) Stash instead of
        // prompting a body-picker - the receiving player never gets asked where to put someone
        // else's armor, they just get to see it arrived and equip it themselves when ready.
        let boundToOverride;
        if (item.type === "armor" && targetActor.type !== "character") {
          const resolved = await MORPHFUNCTION.resolveBodyForItem(targetActor, "ep2e.systemMessage.itemAttachment.noBodyArmor");
          if (resolved.cancelled) return null;
          boundToOverride = resolved.boundTo;
        }
        return SHEET.transferItemBetweenActors({
          sourceActor,
          targetActor,
          item,
          quantity,
          boundToOverride
        });
      }

      // Fallback: ask a GM to execute the transfer
      const activeGM = game.users.activeGM;
      if (!activeGM) {
        ui.notifications.warn("No GM is connected, so the transfer cannot be completed.");
        return null;
      }

      const result = await HELPER.requestGMItemTransfer({
        sourceActorUuid: sourceActor.uuid,
        targetActorUuid: targetActor.uuid,
        itemId: item.id,
        quantity
      });

      if (!result?.ok) {
        ui.notifications.warn(result?.error ?? "The transfer could not be completed.");
        return null;
      }

      return null;
    }

    // External drop handling only
    const actor = this.actor;
    const actorModel = actor.system;
    const itemData = item.toObject();
    const itemModel = itemData.system;
    let traitSelection;

    const currentMorph = actorModel.activeMorph;

    // An NPC or goon has one body: a dropped morph or vehicle takes the place of the one it has.
    if ((itemData.type === "morph" || itemData.type === "vehicle") && actor.type !== "character") {
      if (!await MORPHFUNCTION.replaceMorph(actor, currentMorph, itemData)) return null;
      const created = await actor.createEmbeddedDocuments("Item", [itemData]);
      // Real resleeving refills Flex to full too (Ego Flex + the new morph's own Flex) - see morp-functions.js resleeveMorph
      const egoFlex = Number(actorModel.ego?.egoFlex) || 0;
      const newBodyFlexMax = Number(itemModel.flex) || 0;
      await actor.update({
        "system.activeMorph": created[0].id,
        "system.pools.flex.value": egoFlex + newBodyFlexMax,
        "flags.eclipsephase.resleeving": true
      });
      await maybeApplyStandardEnhancements(actor, created[0], "activeMorph");
      await MORPHFUNCTION.applyFrame(actor, created[0], "activeMorph");
      return created[0];
    }

    const isWare = itemData.type === "ware";
    const isTrait = itemData.type === "traits";
    // Armor is always body-bound, same as Ware - unlike Ware/Traits it can be rebound later
    // (see the per-item rebind action), but it still needs a body to land on in the first place.
    const isArmor = itemData.type === "armor";
    const canBeEgo = isTrait && itemModel.ego === true;
    // A character's armour goes the way of everything else it carries, below.
    const canBeMorph = isWare || (isArmor && actor.type !== "character") || (isTrait && itemModel.morph === true);

    // Vehicles are valid boundTo targets too, grouped as "Remote Bodies" alongside "Morphs".
    const { bodies, boundToFor, buildBodyGroups } = MORPHFUNCTION.getBodyBindingInfo(actor);

    // Traits authored with neither flag set can't be meaningfully attached anywhere.
    if (isTrait && !canBeEgo && !canBeMorph) {
      await systemMessage("error", "ep2e.systemMessage.itemAttachment.unknownTraitType");
      return null;
    }

    let pendingMessage;

    if (canBeEgo && canBeMorph) {
      const dialogName = game.i18n.localize("ep2e.dialog.selectTrait.header");
      const dialogCopy = "ep2e.dialog.selectTrait.copy";
      const listOptions = [
        { id: "ego", label: "ep2e.actorSheet.leftTabs.egoTab" },
        {
          id: "morph",
          label: "ep2e.actorSheet.rightTabs.morphTab",
          disabled: bodies.length === 0,
          bodyOptions: bodies.length > 1 ? buildBodyGroups() : undefined,
          bodyPlaceholder: game.i18n.localize("ep2e.dialog.selectBody.placeholder"),
          // Default to the sleeved Morph even while jamming (never the jammed body) - same
          // reasoning as the Armor rebind/equip dialogs, saves a click for the common case.
          defaultSelection: actor.system?.activeMorph
        }
      ];

      const renderHook = (event, dialog) => {
        const root = dialog.element;
        const morphRadio = root.querySelector('input[name="ItemSelect"][value="morph"]');
        const egoRadio = root.querySelector('input[name="ItemSelect"][value="ego"]');
        const bodySelect = root.querySelector('select[name="BodySelect"]');
        const confirmBtn = root.querySelector('button[data-action="select"]');
        if (!bodySelect || !confirmBtn) return;

        const sync = () => {
          const morphChosen = !!morphRadio?.checked;
          bodySelect.disabled = !morphChosen;
          confirmBtn.disabled = morphChosen && !bodySelect.value;
        };

        morphRadio?.addEventListener("change", sync);
        egoRadio?.addEventListener("change", sync);
        bodySelect.addEventListener("change", sync);
        sync();
      };

      traitSelection = await listSelection(
        listOptions,
        "standardSelectionList",
        280,
        dialogName,
        "",
        dialogCopy,
        renderHook
      );

      if (traitSelection.cancelled) return null;

      if (traitSelection.selection === "morph") {
        itemModel.ego = false;

        const chosenBody = bodies.length > 1
          ? bodies.find(b => b.id === traitSelection.body)
          : bodies[0];

        if (!chosenBody) {
          await systemMessage("error", "ep2e.systemMessage.itemAttachment.noBodyTrait");
          return null;
        }

        itemModel.boundTo = boundToFor(chosenBody);
        pendingMessage = { type: "success", key: "ep2e.systemMessage.itemAttachment.itemAddedToBody", data: { name: itemData.name, body: chosenBody.name } };
      } else {
        itemModel.morph = false;
        pendingMessage = { type: "success", key: "ep2e.systemMessage.itemAttachment.itemAddedEgo", data: { name: itemData.name } };
      }
    } else if (canBeMorph) {
      const key = isWare ? "noBodyWare" : (isArmor ? "noBodyArmor" : "noBodyTrait");
      const resolved = await MORPHFUNCTION.resolveBodyForItem(actor, `ep2e.systemMessage.itemAttachment.${key}`);
      if (resolved.cancelled) return null;

      itemModel.boundTo = resolved.boundTo;
      pendingMessage = { type: "success", key: "ep2e.systemMessage.itemAttachment.itemAddedToBody", data: { name: itemData.name, body: resolved.chosenBody.name } };
    } else if (canBeEgo) {
      pendingMessage = { type: "success", key: "ep2e.systemMessage.itemAttachment.itemAddedEgo", data: { name: itemData.name } };
    }

    // A character's carried item goes into the Stash or onto a body - the Stash is offered first.
    if (actor.type === "character" && MORPHFUNCTION.isCarried(itemData) && !MORPHFUNCTION.stashOnly(itemData)) {
      const resolved = await MORPHFUNCTION.resolveBodyForItem(actor, "ep2e.systemMessage.itemAttachment.noBody", { allowStash: true });
      if (resolved.cancelled) return null;
      itemModel.boundTo = resolved.boundTo;
      if (resolved.chosenBody) pendingMessage = { type: "success", key: "ep2e.systemMessage.itemAttachment.itemAddedToBody", data: { name: itemData.name, body: resolved.chosenBody.name } };
    }

    if (itemData.type === "rangedWeapon") {
      if (
        itemModel.ammoType !== "seeker" &&
        !itemModel.mode1.traits.specialAmmoDrugs.value &&
        !itemModel.mode1.traits.specialAmmoBugs.value
      ) {
        const name = itemModel.ammoType;
        const capitalizedName = name.charAt(0).toUpperCase() + name.slice(1);
        itemModel.ammoMin = itemModel.ammoMax;
        itemModel.ammoSelected.name = `${capitalizedName} (Standard)`;
      }
    }

    if (!(await chooseDrugForm(itemData))) return null;
    if (!(await chooseMunition(itemData))) return null;

    itemModel.updated = game.system.version;

    if (itemData.type === "aspect") {
      let allowed = true;
      try {
        allowed = await checkSleightPrerequisite(actor, itemData);
      } catch (err) {
        console.error(`[EP2e] ${actor.name}: sleight prerequisite check failed`, err);
      }
      if (!allowed) return null;
    }

    const created = SHEET.STACKABLE_TYPES.includes(itemData.type)
      ? [await SHEET.mergeOrCreateItem(actor, itemData)]
      : await actor.createEmbeddedDocuments("Item", [itemData]);

    if (pendingMessage) {
      systemMessage(pendingMessage.type, pendingMessage.key, pendingMessage.data);
    }

    if (itemData.type === "morph" || itemData.type === "vehicle") {
      await maybeApplyStandardEnhancements(actor, created[0], boundToFor(created[0]));
      await MORPHFUNCTION.applyFrame(actor, created[0], boundToFor(created[0]));
    }

    if (needsSkillSetup(created[0])) await pickSpecialSkills(actor, created[0]);

    return created[0] ?? null;
  }

  //Registering own tab click behavior (This is important since some tabGroups are dynamically created)
  async _onClickTab(event) {
    const target = event.target.closest("[data-action='tab'][data-group][data-tab]");
    if (!target) return;

    const group = target.dataset.group;
    const tab = target.dataset.tab;

    // Let Foundry handle the normal top-level static groups
    if (group === "primary" || group === "secondary") {
      return super._onClickTab(event);
    }

    // Handle nested dynamic groups manually
    if (group === "morph" || group === "id" || group === "ego") {
      event.preventDefault();
      event.stopPropagation();

      this.tabGroups[group] = tab;
      this._syncManualTabGroup(group);
      return;
    }

    return super._onClickTab(event);
  }

  //Registering own tab-highlight behavior (This is important since some tabGroups are dynamically created)
  _syncManualTabGroup(group) {
    const root = this.element;
    if (!root) return;

    const activeTab = this.tabGroups[group];
    if (!activeTab) return;

    // Update nav items
    root.querySelectorAll(`nav[data-group="${group}"] [data-action="tab"][data-tab]`).forEach(el => {
      el.classList.toggle("active", el.dataset.tab === activeTab);
    });

    // Update tab panes
    root.querySelectorAll(`.tab[data-group="${group}"][data-tab]`).forEach(el => {
      el.classList.toggle("active", el.dataset.tab === activeTab);
    });
  }

  // Mirrors _syncManualTabGroup above for the Psi Infection details panel - .showFlex carries
  // !important, so the content pane only needs that class toggled, .noShow/.showMore stay put.
  _syncPsiDetailsPanel() {
    const toggle = this.element?.querySelector(".psi-details-toggle");
    const panel = toggle?.closest(".contentBox")?.querySelector(".listBackground");
    if (!toggle || !panel) return;

    const [showLabel, hideLabel] = toggle.children;
    showLabel.classList.toggle("noShow", this._psiDetailsOpen);
    showLabel.classList.toggle("showFlex", !this._psiDetailsOpen);
    hideLabel.classList.toggle("noShow", !this._psiDetailsOpen);
    hideLabel.classList.toggle("showFlex", this._psiDetailsOpen);

    panel.classList.toggle("showFlex", this._psiDetailsOpen);
  }

  /**
   * ===========================
   *      ACTIVE LISTENERS
   * ===========================
   */

  //Creation, Curation & Deletion of items directly on the sheet
  _activItemListeners(html, actor, brewStatus){

    // Add Custom Skill Item
    html.querySelectorAll(".item-create").forEach(element => {
      element.addEventListener("click", this._onItemCreate.bind(this));
    });

    // Update Inventory Item
    html.querySelectorAll(".item-edit").forEach(element => {
      element.addEventListener("click", ev => {
        const li = ev.currentTarget.closest(".item");
        if (!li) return;

        const item = actor.items.get(li.dataset.itemId);
        if (!item) return;

        if (ev.currentTarget.dataset.viewOnly === "true") {
          const SheetClass = item.sheet.constructor;
          new SheetClass({
            document: item,
            editPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER + 1
          }).render(true);
          return;
        }

        item.sheet?.render(true);
      });
    });

    // Delete Inventory Item
    html.querySelectorAll(".item-delete").forEach(element => {
      element.addEventListener("click", async ev => {
        let askForOptions = ev.shiftKey;
        const li = ev.currentTarget.closest(".item");
        if (!li) return;

        const itemId = li.dataset.itemId;
        if (!itemId) return;

        if (!askForOptions) {
          const item = actor.items.get(itemId);
          const itemName = li.dataset.itemName ? li.dataset.itemName : null;
          const stackSize = Number(item?.system?.quantity);

          if (SHEET.STACKABLE_TYPES.includes(item?.type) && stackSize > 1) {
            const chosen = await SHEET.stackDeletion(itemName, stackSize);
            if (!chosen.confirm) return;

            if (chosen.count >= stackSize) {
              await actor.deleteEmbeddedDocuments("Item", [itemId]);
              HELPER.slideUp(li, 200, () => this.render(false));
            }
            else {
              await item.update({ "system.quantity": stackSize - chosen.count });
            }
            return;
          }

          if (item?.type === "morph" || item?.type === "vehicle") {
            let bucketKey = itemId;
            if (actor.type !== "character") {
              bucketKey = MORPHFUNCTION.npcBodyKey(actor, item);
            }
            const carries = actor.type === "character"
              ? actor.items.some(i => MORPHFUNCTION.isCarried(i) && MORPHFUNCTION.locationOf(actor, i) === bucketKey)
              : actor.items.some(i => i.type === "armor" && i.system.boundTo === bucketKey);

            if (carries) {
              // What the body carries gets one merged dialog (delete-confirmation + what becomes of
              // it) instead of the generic confirm followed by a second one.
              const resolution = await MORPHFUNCTION.resolveItemsOnBodyDelete(actor, bucketKey, itemName);
              if (!resolution.proceed) return;
              await MORPHFUNCTION.deleteBody(actor, itemId);
              return;
            }
          }

          const popUpTitle = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
          const popUpHeadline = (game.i18n.localize("ep2e.actorSheet.button.delete")) + " " + (itemName ? itemName : "");
          const popUpCopy = "ep2e.actorSheet.popUp.deleteCopyGeneral";
          const popUpInfo = "ep2e.actorSheet.popUp.deleteAdditionalInfo";

          let popUp = await confirmation(popUpTitle, popUpHeadline, popUpCopy, popUpInfo);

          if (popUp.confirm === true && (item?.type === "morph" || item?.type === "vehicle")) {
            await MORPHFUNCTION.deleteBody(actor, itemId);
          }
          else if (popUp.confirm === true) {
            await actor.deleteEmbeddedDocuments("Item", [itemId]);
            HELPER.slideUp(li, 200, () => this.render(false));
          }
          else {
            return;
          }

        }
        else if (askForOptions) {
          await actor.deleteEmbeddedDocuments("Item", [itemId]);
          HELPER.slideUp(li, 200, () => this.render(false));
        }
      });
    });

  };

  _activPoolListeners(html, actor, brewStatus) {

    // Use Pools Outside rolls
    html.querySelectorAll(".poolUse").forEach(element => {
      element.addEventListener("click", async f => {
        const dialog = "systems/eclipsephase/templates/chat/pop-up.html";
        const result = "systems/eclipsephase/templates/chat/pool-usage.html";
        const dataset = f.currentTarget.dataset;
        const type = dataset.type;
        const pool = dataset.pool;
        const dialogType = "poolUsage";

        let poolUpdate = "";
        let poolValue = null;
        let subtitle = "";
        let copy = "";
        let poolName = "";
        let newPoolValue = null;
        let poolChange = 1;
        let inputNeeded = false;
        let inputType = null;
        
        //Temp effect variables
        let effectLabel = "";
        let effectIcon = "";
        let effectTarget = "";
        let effectMode = 0;
        let effectVal = "";

        switch (pool) {
          case "ins":
            poolValue = actor.system.pools.insight.value;
            poolUpdate = "system.pools.insight.value";
            poolName = "ep2e.skills.insightSkills.poolHeadline";
            subtitle = "ep2e.skills.insightSkills.poolSubheadline" + type;
            copy = "ep2e.skills.insightSkills.poolCopy" + type;
            break;
          case "vig":
            poolValue = actor.system.pools.vigor.value;
            poolUpdate = "system.pools.vigor.value";
            poolName = "ep2e.skills.vigorSkills.poolHeadline";
            subtitle = "ep2e.skills.vigorSkills.poolSubheadline" + type;
            copy = "ep2e.skills.vigorSkills.poolCopy" + type;
            if (type === "3") {
              inputNeeded = true;
              inputType = "woundIgnore";
              effectLabel = "Temp Ignore Wound";
              effectIcon = "systems/eclipsephase/resources/icons/add.png";
              effectTarget = "system.mods.woundMod";
              effectMode = 2;
              effectVal = "-1";
            }
            break;
          case "mox":
            poolValue = actor.system.pools.moxie.value;
            poolUpdate = "system.pools.moxie.value";
            poolName = "ep2e.skills.moxieSkills.poolHeadline";
            subtitle = "ep2e.skills.moxieSkills.poolSubheadline" + type;
            copy = "ep2e.skills.moxieSkills.poolCopy" + type;
            if (type === "1") {
              inputNeeded = true;
              inputType = "traumaIgnore";
              effectLabel = "Temp Ignore Trauma";
              effectIcon = "systems/eclipsephase/resources/icons/add.png";
              effectTarget = "system.mods.traumaMod";
              effectMode = 2;
              effectVal = "-1";
            }
            if (type === "2") {
              inputNeeded = true;
              inputType = "repFill";
            }
            break;
          case "flex":
            poolValue = actor.system.pools.flex.value;
            poolUpdate = "system.pools.flex.value";
            poolName = "ep2e.skills.flex.poolHeadline";
            subtitle = "ep2e.skills.flex.poolSubheadline" + type;
            copy = "ep2e.skills.flex.poolCopy" + type;
            break;
          default:
            break;
        }
        
        let purpose = await poolUsageConfirmation(dialog, type, pool, dialogType, subtitle, copy, poolName, inputType, inputNeeded);

        if (purpose.cancelled) {
          return;
        }

        let modifier = Number(purpose.modifier);

        if (modifier) {
          poolChange *= modifier;
        }

        newPoolValue = poolValue - poolChange;

        if (newPoolValue >= 0) {
          let changes = [{ "key": effectTarget, "mode": effectMode, "value": effectVal * poolChange }];
          if (inputType === "woundIgnore" || inputType === "traumaIgnore") {
            // RAW: ignoring a wound or a trauma lasts 24 hours or until the next recharge,
            // whichever comes first. The recharge half is handled where recharges are taken.
            await tempEffectCreation(actor, effectLabel, effectIcon, changes, inputType, 24);
          }
    
          let dialogData = { type: dialogType, poolName: poolName, subtitle: subtitle, copy: copy, number: poolChange };
          let renderedHtml = await foundry.applications.handlebars.renderTemplate(result, dialogData);

          ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: this.actor }),
            flavor: renderedHtml
          });
    
          return actor.update({ [poolUpdate]: newPoolValue });

        } else {
          let chatData = { type: "notEnoughPool", poolName: poolName, poolType: pool };
          let renderedHtml = await foundry.applications.handlebars.renderTemplate(result, chatData);

          ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: this.actor }),
            flavor: renderedHtml,
            whisper: [game.user._id]
          });
        }
      });
    });

    // Recover Pools
    restingListeners(html, actor);

  };

  _activSupportListeners(html, actor, brewStatus) {

    //Edit Item Input Fields
    html.querySelectorAll(".sheet-inline-edit").forEach(element => {
      element.addEventListener("change", this._onSkillEdit.bind(this));
      if (element.dataset.field !== "name") SHEET.selectOnEntry(element);
    });

    //Reload Ranged Weapon Functionality
    reloadWeapon(html, actor);

    //Edit Item Checkboxes
    embeddedItemToggle(html, actor);

    //Multi-select pill widgets (e.g. Languages)
    multiSelectPills(html, actor);

    //show on hover
    html.querySelectorAll(".drug-use").forEach(element => {
      element.addEventListener("click", async ev => {
        ev.preventDefault();
        ev.stopPropagation();

        const itemId = ev.currentTarget.dataset.itemId;
        const item = actor.items.get(itemId);
        if (!item) return;
        if (ev.shiftKey) return takeDose(actor, item);

        const recipient = await selectDoseRecipient(item.name);
        if (recipient === "self") await takeDose(actor, item);
        else if (recipient === "other") await offerDose(actor, item);
        else if (recipient === "unwilling") await forceDose(actor, item);
      });
    });

    html.querySelectorAll(".reveal").forEach(element => {
      element.addEventListener("mouseover", this._onToggleReveal.bind(this));
      element.addEventListener("mouseout", this._onToggleReveal.bind(this));
    });

    //post to chat WIP
    html.querySelectorAll(".post-chat").forEach(element => {
      element.addEventListener("click", this._postToChat.bind(this));
    });
    
    //More Information Dialog
    html.querySelectorAll("a.moreInfoDialog").forEach(element => {
      element.addEventListener("click", moreInfo);
    });
    
    // Rollable abilities.
    html.querySelectorAll(".task-check").forEach(element => {
      element.addEventListener("click", this._onTaskCheck.bind(this));
    });

    // Vehicle AI skill rolls (non-jammed drones acting autonomously)
    html.querySelectorAll(".vehicle-task-check").forEach(element => {
      element.addEventListener("click", ev => {
        ev.preventDefault();
        const dataset = ev.currentTarget.dataset;
        const systemOptions = { "askForOptions": ev.shiftKey, "optionsSettings": game.settings.get("eclipsephase", "showTaskOptions") };
        DICE.RollCheck({
          "name": dataset.name,
          "rolltype": "skill",
          "rollvalue": Number(dataset.rollvalue),
          "specname": dataset.specname,
          "dialogTitle": dataset.name
        }, this.actor.system, this.actor, systemOptions, false, "vehicleSkill");
      });
    });

  };

  _activIdentityListeners(html, actor, brewStatus) {

    html.querySelectorAll(".sleeveButton").forEach(element => {
      element.addEventListener("click", ev => {
        MORPHFUNCTION.resleeveMorph(actor, ev.currentTarget, this);
      });
    });

    // Jamming a body at home sends it out for the length of the jam.
    html.querySelectorAll("button.jammButton").forEach(element => {
      element.addEventListener("click", ev => jamDrone(actor, ev.currentTarget.dataset.itemId));
    });

    // A vehicle goes out as a drone and comes home again, from its panel or from the drone's own sheet.
    html.querySelectorAll(".deployDroneButton").forEach(element => {
      element.addEventListener("click", ev => deployDrone(actor, ev.currentTarget.dataset.itemId));
    });
    html.querySelectorAll(".recallDroneButton").forEach(element => {
      element.addEventListener("click", ev => {
        const itemId = ev.currentTarget.dataset.itemId;
        recallDrone(itemId ? deployedDrone(actor.items.get(itemId)) : actor);
      });
    });
    if (jammingEgo(actor)) lockEgoFields(html, actor);

    // A deployed drone is jammed from its tab on the character or from its own sheet.
    html.querySelectorAll(".jamDroneButton").forEach(element => {
      element.addEventListener("click", ev => {
        const itemId = ev.currentTarget.dataset.itemId;
        if (itemId) return jamDrone(actor, itemId);
        const link = actor.flags.eclipsephase?.drone;
        const owner = link ? fromUuidSync(link.owner) : null;
        if (owner) jamDrone(owner, link.vehicle);
      });
    });
    html.querySelectorAll(".unjamDroneButton").forEach(element => {
      element.addEventListener("click", () => unjamDrone(jammingEgo(actor) ?? actor));
    });
    html.querySelectorAll(".openDroneSheet").forEach(element => {
      element.addEventListener("click", ev => deployedDrone(actor.items.get(ev.currentTarget.dataset.itemId))?.sheet?.render(true));
    });

    // A body's damage, set by the GM on its panel, and its heal or repair button.
    html.querySelectorAll(".ep-body-damage-input").forEach(element => {
      element.addEventListener("change", ev => {
        ev.stopPropagation();
        const input = ev.currentTarget;
        const bodyId = input.closest(".ep-body-damage").dataset.bodyId;
        MORPHFUNCTION.setBodyDamage(actor, bodyId, { [input.dataset.part]: Math.max(0, Number(input.value) || 0) });
      });
    });
    html.querySelectorAll(".ep-body-heal").forEach(element => {
      element.addEventListener("click", ev => healBody(actor, ev.currentTarget.closest(".ep-body-damage").dataset.bodyId));
    });

    // A body's Peripherals and Internals open and close; the page remembers it until it reloads.
    html.querySelectorAll(".ep-section-toggle").forEach(element => {
      element.addEventListener("click", ev => toggleBodySection(actor, ev.currentTarget));
    });

    html.querySelectorAll(".item-rebind").forEach(element => {
      element.addEventListener("click", ev => {
        MORPHFUNCTION.rebindItem(actor, ev.currentTarget.dataset.itemId);
      });
    });

    html.querySelectorAll(".item-stash").forEach(element => {
      element.addEventListener("click", ev => {
        MORPHFUNCTION.stashItem(actor, ev.currentTarget.dataset.itemId, ev.shiftKey);
      });
    });

    html.querySelectorAll(".item-equip").forEach(element => {
      element.addEventListener("click", ev => {
        MORPHFUNCTION.equipItemFromStash(actor, ev.currentTarget.dataset.itemId);
      });
    });

    html.querySelectorAll(".changeIdentityButton").forEach(element => {
      element.addEventListener("click", async func => {
        const dataset = func.currentTarget.dataset;
        const itemID = dataset.itemId;
        if (!itemID) return;

        const newID = actor.items.get(itemID);
        if (!newID) return;

        const itemName = newID.name;
        const popUpTitle = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
        const popUpHeadline = (game.i18n.localize("ep2e.actorSheet.button.changeID")) + ": " + (itemName ? itemName : "");
        const popUpCopy = "ep2e.actorSheet.popUp.IDswitchCopyGeneral";
        const popUpInfo = "ep2e.actorSheet.popUp.IDswitchAdditionalInfo";
        const popUpPrimary = "ep2e.actorSheet.button.changeID";
        const ID_CHANGE_MESSAGE = "systems/eclipsephase/templates/chat/change.html";
        let popUp = await confirmation(popUpTitle, popUpHeadline, popUpCopy, popUpInfo, "", popUpPrimary);

        if (popUp.confirm === true) {
          this.tabGroups.id = "active";
          await actor.update({ "system.activeID": itemID });

          let message = {
            type: "identification",
            actor: actor,
            idName: newID.name
          };

          let renderedHtml = await foundry.applications.handlebars.renderTemplate(ID_CHANGE_MESSAGE, message);

          ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: actor }),
            content: renderedHtml,
            whisper: gmList()
          });
        }
        else {
          return;
        }
      });
    });

    // Psi Infection details panel - toggled only by clicking this header, synced locally like
    // _syncManualTabGroup above instead of a full render, so it survives unrelated sheet changes.
    html.querySelectorAll(".psi-details-toggle").forEach(element => {
      element.addEventListener("click", () => {
        this._psiDetailsOpen = !this._psiDetailsOpen;
        this._syncPsiDetailsPanel();
      });
    });

    html.querySelectorAll(".endSustain").forEach(element => {
      element.addEventListener("click", async ev => {
        const itemId = ev.currentTarget.dataset.itemId;
        const targets = sustainedTargets(actor, itemId);
        if (targets.length > 1) {
          const picks = await pickSustainedTargets(actor.items.get(itemId)?.name ?? "", targets);
          if (picks?.length) await endSustainingOn(actor, picks);
          return;
        }
        const popUpTitle = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
        const popUpHeadline = game.i18n.localize("ep2e.psi.sustain.end");
        const { confirm } = await confirmation(popUpTitle, popUpHeadline, "ep2e.psi.sustain.endCopy", undefined, "", "ep2e.psi.sustain.end");
        if (!confirm) return;

        await endSustaining(actor, { itemId });
      });
    });

    html.querySelectorAll(".endChiPush").forEach(element => {
      element.addEventListener("click", async ev => {
        const itemId = ev.currentTarget.dataset.itemId;
        const popUpTitle = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
        const popUpHeadline = game.i18n.localize("ep2e.actorSheet.button.endChiPush");
        const popUpCopy = "ep2e.psi.popUp.chiPushEndCopy";
        const popUpPrimary = "ep2e.actorSheet.button.endChiPush";

        const { confirm } = await confirmation(popUpTitle, popUpHeadline, popUpCopy, undefined, "", popUpPrimary);
        if (!confirm) return;

        await endChiPush(actor, itemId);
      });
    });

    html.querySelectorAll(".pushChiSleight").forEach(element => {
      element.addEventListener("click", async ev => {
        const itemId = ev.currentTarget.dataset.itemId;
        const popUpTitle = game.i18n.localize("ep2e.actorSheet.dialogHeadline.confirmationNeeded");
        const popUpHeadline = game.i18n.localize("ep2e.actorSheet.button.pushChiSleight");
        const { copy, footnote } = chiPushPrompt(actor);
        const popUpPrimary = "ep2e.actorSheet.button.pushChiSleight";

        const { confirm, rollMode } = await confirmation(popUpTitle, popUpHeadline, copy, undefined, "", popUpPrimary, false, true, undefined, undefined, footnote);
        if (!confirm) return;

        await confirmChiPush(actor, itemId, rollMode);
      });
    });

  };

  _activHealthListeners(html, actor, actorModel, brewStatus) {

    html.querySelectorAll(".healthPanelNoSubmit").forEach(element => {
      element.addEventListener("change", event => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      });
    });

    //Healthbar Change
    healthBarChange(actor, html, actorModel);

    //Spend Rez
    html.querySelectorAll("#spendRez").forEach(element => {
      element.addEventListener("click", async ev => {
        let object = {};
        const availableRez = actorModel.rezPoints.value;
        const spentRez = actorModel.rezPoints.spent;
        const ledger = actorModel.rezPoints.ledger;

        const rezTable = EPactorSheet.rezSpendTable(brewStatus);
        const familyRezLabel = getStrainFamily(actorStrainFamily(this.actor)).labels?.spendRez;
        object = familyRezLabel ? Object.fromEntries(Object.entries(rezTable.options).map(([key, option]) => [key, ["psi", "psiH"].includes(option.id) ? { ...option, label: familyRezLabel } : option])) : rezTable.options;

        const costMatrix = rezTable.costMatrix;

        let total = 0;
        const date = new Date().toLocaleDateString("en-EN");

        const spending = await SHEET.listSelection(
          object,
          "standardSelectionList",
          350,
          "Spend Rez",
          "",
          "This dialog lets you spend your rez. It will document everything for the DM in the background"
        );

        if (spending.cancelled) return;

        for (const item in spending.selection) {
          total += spending.selection[item] * costMatrix[item];
        }

        const ledgerUpdate = {
          date: date,
          ...spending.selection,
          cost: total
        };

        if (ledgerUpdate.cost <= availableRez) {
          // Find existing ledger entry for the same date
          const existingEntry = ledger.find(entry => entry.date === date);

          if (existingEntry) {
            // Add new values onto the existing entry
            for (const [key, value] of Object.entries(spending.selection)) {
              existingEntry[key] = (existingEntry[key] ?? 0) + value;
            }

            existingEntry.cost = (existingEntry.cost ?? 0) + total;
          } else {
            // No entry for this date yet, create a new one
            ledger.unshift(ledgerUpdate);
          }

          await actor.update({
            "system.rezPoints.value": availableRez - total,
            "system.rezPoints.spent": spentRez + total,
            "system.rezPoints.ledger": ledger
          });
        }
        else {
          let message = {};
          message.type = "general";
          message.headline = "Rez Not spent";
          message.boxHeadline = "Reason";
          message.boxDetail = game.i18n.localize("ep2e.roll.announce.spendRez.spent") + ledgerUpdate["cost"] + game.i18n.localize("ep2e.roll.announce.spendRez.available") + availableRez;
          
          const renderedHtml = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/general-chat-message.html", message);

          ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: actor }),
            content: renderedHtml,
            whisper: [game.user.id]
          });
        }
      });
    });

  };

  /**
   * ========================================
   * FUNCTIONS TRIGGERED BY ACTIVE LISTENERS
   * ========================================
   */

  _onItemCreate(event) {
    event.preventDefault();
    const header = event.currentTarget;
    const type = header.dataset.type;
    const data = foundry.utils.deepClone?.(header.dataset) ?? foundry.utils.duplicate(header.dataset);
    const name = `New ${type.capitalize()}`;
    const itemData = {
      name: name,
      type: type,
      data: data
    };
    
    delete itemData.data["type"];
    if (itemData.type === "specialSkill") {
      itemData.name = "New Skill";
    }

    this.actor.createEmbeddedDocuments("Item", [itemData]);
  }

  async _postToChat(event) {
    const itemID = event.currentTarget.closest(".item").dataset.itemId;
    const item = this.actor.items.get(itemID);

    await item.roll();

  }

  async _onTaskCheck(event) {
    event.preventDefault();

    const element = event.currentTarget;
    const dataset = element.dataset;
    const actorWhole = this.actor;
    let rolledFrom = dataset.rolledfrom? dataset.rolledfrom : "";
    let weaponID = dataset.weaponid ? dataset.weaponid : "";
    const systemOptions = {"askForOptions" : event.shiftKey, "optionsSettings" : game.settings.get("eclipsephase", "showTaskOptions")}

    SHEET.rollFromSheet(actorWhole, dataset, rolledFrom, weaponID, systemOptions)
    
  }

  async _onSkillEdit(event) {
    event.preventDefault();

    const element = event.currentTarget;
    const itemElement = element.closest(".item");
    if (!itemElement) return;

    const itemId = itemElement.dataset.itemId;
    if (!itemId) return;

    const item = this.actor.items.get(itemId);
    if (!item) return;

    const field = element.dataset.field;
    if (!field) return;

    if (SHEET.emptiesStack(item, field, element.value)) {
      await this.actor.deleteEmbeddedDocuments("Item", [itemId]);
      HELPER.slideUp(itemElement, 200, () => this.render(false));
      return;
    }

    return item.update({ [field]: element.value });
  }

  _onToggleReveal(event) {
    const reveals = event.currentTarget.getElementsByClassName("info");
    for (const value of reveals) {
      value.classList.toggle("icon-hidden");
    }

    const revealer = event.currentTarget.getElementsByClassName("toggle");
    for (const value of revealer) {
      value.classList.toggle("noShow");
    }
  }

}


//Special Dialogs

async function poolUsageConfirmation(dialog, type, pool, dialogType, subtitle, copy, poolName, inputType, inputNeeded) {
  const dialogName = game.i18n.localize("ep2e.skills.pool.dialogHeadline") + " (" + game.i18n.localize(poolName) + ")";
  const cancelButton = game.i18n.localize("ep2e.roll.dialog.button.cancel");
  const confirmButton = game.i18n.localize("ep2e.actorSheet.button.confirm");
  const content = await foundry.applications.handlebars.renderTemplate(dialog, {
    type,
    pool,
    dialogType,
    subtitle,
    copy,
    poolName,
    inputType,
    inputNeeded
  });

  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: dialogName },
    classes: ["ep2e-primary-right"],
    content,
    buttons: [
      {
        action: "confirm",
        label: confirmButton,
        default: true,
        callback: (event, button) => _poolUsageModifiers(button.form)
      },
      {
        action: "cancel",
        label: cancelButton,
        callback: () => ({ cancelled: true })
      }
    ],
    position: { width: 315 },
    modal: true,
    rejectClose: false
  });

  return result ?? { cancelled: true };
}

//Pool usage confirmation check results
function _poolUsageModifiers(form) {
  return {
    modifier: form?.modifier ? form.modifier.value : null
  };
}

//Pool usage confirmation check results
function _traitSelection(form) {
    return {
        value: form.TraitTypeSelection.value
    }
}

// After a Morph/Vehicle is added as a body, offers to pull its Enhancement slots (Ware/Traits/
// Flaws) straight from the compendium and bind them to it - skipped entirely if the body has no
// filled slots, so a blank/custom body never triggers a pointless prompt.
async function maybeApplyStandardEnhancements(actor, body, boundTo) {
  const hasFilledSlot = [body.system.ware, body.system.traits, body.system.flaws]
    .some(slots => Object.values(slots ?? {}).some(slot => slot?.value && slot.value !== "none"));
  if (!hasFilledSlot) return;

  const choice = await listSelection(
    [
      { id: "standard", label: "ep2e.dialog.selectEnhancements.standardLabel", description: "ep2e.dialog.selectEnhancements.standardDescription" },
      { id: "flat", label: "ep2e.dialog.selectEnhancements.flatLabel", description: "ep2e.dialog.selectEnhancements.flatDescription" }
    ],
    "standardSelectionList",
    320,
    "ep2e.dialog.selectEnhancements.header",
    "",
    "ep2e.dialog.selectEnhancements.copy"
  );

  if (choice.cancelled || choice.selection !== "standard") return;

  const created = await MORPHFUNCTION.applyStandardEnhancements(actor, body, boundTo);
  if (created.length) {
    systemMessage("success", "ep2e.systemMessage.itemAttachment.enhancementsAdded", { count: created.length, body: body.name });
  }
}