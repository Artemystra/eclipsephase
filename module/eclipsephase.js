// Import Modules
// const util = require('util');
import * as EPchat from "./rolls/chat.js";
import  EPactor from "./actor/EPactor.js";
import  EPitem  from "./item/EPitem.js";
import { EPmenu } from './menu.js';
import EPtimePanel from './apps/time-panel.js';
import { resetRechargesForNewDay } from './common/recharge.js';
import  EPactorSheet from "./actor/EPactorSheet.js";
import EPitemSheet from "./item/EPitemSheet.js";
import  { eclipsephase } from "./config.js";
import  * as effectsPrep from "./effects.js"
import  * as sheetFunction from "./common/general-sheet-functions.js"
import  * as helperFunction from "./common/general-helper-functions.js"
import { electActingTab, registerTabMarks, whenTabElected } from "./common/socket.js";
import { registerSleevingSocket } from "./rolls/resleeving.js";
import  { registerPsiEffectSocket, registerSleightAttacks, registerPsiTouch, registerExsurgentTraits, isAsync, influenceImmune, raisesInfection, catchesInfection } from "./rolls/psi.js"
import { HOMEBREW_TASK_RESULT_TEXT, initiativeRollClass, combatantClass } from "./rolls/dice.js";
import  * as update from "./common/migration.js";
import EPtoken, { EPtokenDocument, registerDrawBuffers, registerSightSwitch, registerTacnetVision } from "./canvas/EPtoken.js";
import { CALM, registerRuleSight, sightDisplayChanged } from "./canvas/senses.js";
import { registerSightFilter, setFeedLook } from "./canvas/sight-filter.js";
import { ANNOUNCE_KINDS, carriedItemPlacements, isCarried, locationOf, registerBodyTokens } from "./common/morp-functions.js";
import EPtokenRuler from "./canvas/EPtokenRuler.js";
import { registerRegistryHelpers, registerRollSource, registerPoolOption, registerTaskResultText, registerPayloadSource } from "./api/registry.js";
import { registerCoreStrainFamilies } from "./rolls/strain-families.js";
import { registerPoolRule } from "./rolls/pools.js";
import { registerDrugHooks, registerDoseSocket } from "./common/doses.js";
import { registerTargetedAttackHooks, registerSuppressiveFire, registerArmedBlasts, applyTrapVisibility } from "./rolls/attacks.js";
import { registerCardSocket } from "./common/chat-cards.js";
import { postWareSetupCard } from "./rolls/modifiers.js";
import { api } from "./api/index.js";
import "./tests/quench/index.js";
import { registerWeaponAttacks, registerWeaponAttackSocket } from "./rolls/damage.js";
import { registerAreaSocket } from "./common/targeting.js";
import { registerConditions, registerConditionSocket, registerDamageConditions } from "./common/conditions.js";
import { registerDrones } from "./common/drones.js";

async function registerSystemSettings() {
  game.settings.register("eclipsephase", "showTaskOptions", {
    config: true,
    scope: "client",
    name: "SETTINGS.showTaskOptions.name",
    hint: "SETTINGS.showTaskOptions.hint",
    type: Boolean,
    default: true
  });

  game.settings.register("eclipsephase", "showDamageOptions", {
    config: true,
    scope: "client",
    name: "SETTINGS.showDamageOptions.name",
    hint: "SETTINGS.showDamageOptions.hint",
    type: Boolean,
    default: true
  });

  game.settings.register("eclipsephase", "showEverything", {
    config: true,
    scope: "world",
    name: "SETTINGS.showEverything.name",
    hint: 'SETTINGS.showEverything.hint',
    type: Boolean,
    default: false
  });

  game.settings.register("eclipsephase", "restReset", {
    config: true,
    scope: "world",
    name: "SETTINGS.restReset.name",
    hint: 'SETTINGS.restReset.hint',
    type: Boolean,
    default: false
  });

  game.settings.register("eclipsephase", "showTraps", {
    config: true,
    scope: "world",
    name: "SETTINGS.showTraps.name",
    hint: "SETTINGS.showTraps.hint",
    type: String,
    default: "players",
    choices: {
      none: "SETTINGS.showTraps.none",
      all: "SETTINGS.showTraps.all",
      players: "SETTINGS.showTraps.players"
    },
    onChange: () => applyTrapVisibility()
  });

   // Register initiative rule
   game.settings.register("eclipsephase", "ammoRules", {
    config: true,
    scope: "world",
    name: "SETTINGS.ammoRules.name",
    hint: "SETTINGS.ammoRules.hint",
    type: String,
    default: "default",
    choices: {
      "default": "SETTINGS.ammoRules.default",
      "survival": "SETTINGS.ammoRules.survival",
      "grenadesOnly": "SETTINGS.ammoRules.grenadesOnly"
    },
  });

  // Which kinds of item taken out of the Stash onto a body are announced in the chat.
  game.settings.register("eclipsephase", "equipAnnouncements", {
    config: true,
    scope: "world",
    name: "SETTINGS.equipAnnouncements.name",
    hint: "SETTINGS.equipAnnouncements.hint",
    type: new foundry.data.fields.SetField(new foundry.data.fields.StringField({
      choices: Object.fromEntries(ANNOUNCE_KINDS.map(kind => [kind, kind === "weapons" ? "ep2e.inventory.weaponsLabel" : `TYPES.Item.${kind}`]))
    })),
    default: ["armor", "weapons"]
  });

  game.settings.register("eclipsephase", "hideNPCs", {
    config: true,
    scope: "world",
    name: "SETTINGS.hideNPCs.name",
    hint: 'SETTINGS.hideNPCs.hint',
    type: Boolean,
    default: true
  });

  game.settings.register("eclipsephase", "timeFormat", {
    config: true,
    scope: "client",
    name: "SETTINGS.timeFormat.name",
    hint: 'SETTINGS.timeFormat.hint',
    type: String,
    choices: {
      hours: "SETTINGS.timeFormat.hours",
      beats: "SETTINGS.timeFormat.beats"
    },
    default: "hours"
  });

  game.settings.register("eclipsephase", "rechargeAutoReset", {
    config: true,
    scope: "world",
    name: "SETTINGS.rechargeAutoReset.name",
    hint: 'SETTINGS.rechargeAutoReset.hint',
    type: Boolean,
    default: true
  });

  game.settings.register("eclipsephase", "timePanelPlayers", {
    config: true,
    scope: "world",
    name: "SETTINGS.timePanelPlayers.name",
    hint: 'SETTINGS.timePanelPlayers.hint',
    type: Boolean,
    default: false
  });

  game.settings.register("eclipsephase", "visionEffects", {
    config: true,
    scope: "client",
    name: "SETTINGS.visionEffects.name",
    hint: 'SETTINGS.visionEffects.hint',
    type: Boolean,
    default: true,
    onChange: value => setFeedLook(value)
  });

  game.settings.register("eclipsephase", "sightDisplay", {
    config: true,
    scope: "client",
    name: "SETTINGS.sightDisplay.name",
    hint: "SETTINGS.sightDisplay.hint",
    type: String,
    choices: { immersive: "SETTINGS.sightDisplay.immersive", [CALM]: "SETTINGS.sightDisplay.calm" },
    default: "immersive",
    onChange: () => sightDisplayChanged()
  });

  game.settings.register("eclipsephase", "editAll", {
    config: true,
    scope: "world",
    name: "SETTINGS.editAll.name",
    hint: 'SETTINGS.editAll.hint',
    type: Boolean,
    default: false
  });

  game.settings.register("eclipsephase", "GMmenu", {
    config: true,
    scope: "world",
    name: "SETTINGS.gmMenu.name",
    hint: 'SETTINGS.gmMenu.hint',
    type: Boolean,
    default: true
  });

  game.settings.register("eclipsephase", "migrationVersion", {
    config: true,
    scope: "world",
    name: "SETTINGS.migrationVersion.name",
    hint: "SETTINGS.migrationVersion.hint",
    type: String,
    default: "newInstall"
  });

  game.settings.register("eclipsephase", "superBrew", {
    config: true,
    scope: "world",
    name: "SETTINGS.superBrew.name",
    hint: "SETTINGS.superBrew.hint",
    type: Boolean,
    default: false
  });
}

Hooks.once('init', async function() {
  // Of a user's tabs in this browser, one acts; this tab's own changes carry its mark.
  electActingTab();
  registerTabMarks();

  game.eclipsephase = {
    EPactor,
    EPitem,
    rollItemMacro,
    rollWeaponMacro: sheetFunction.rollFromSheet,
    version: game.system.version,
    api,
    testing: { autoConfirm: false }
  };

  /**
   * Set an initiative formula for the system
   * @type {String}
   */
  CONFIG.Combat.initiative = {
    formula: "1d6 + @initiative.value",
    decimals: 0
  };

  // Initiative is rolled with its own roll class, whose card shows the system's dice tray.
  const InitiativeRoll = initiativeRollClass();
  CONFIG.Dice.rolls.push(InitiativeRoll);
  CONFIG.Combatant.documentClass = combatantClass(InitiativeRoll);

  // An action turn is roughly three seconds (Core), so a combat round advances the world clock by
  // that much - which is what lets a duration counted in turns expire during a fight.
  CONFIG.time.roundTime = 3;

  // Define custom Entity classes
  CONFIG.Actor.documentClass = EPactor;
  CONFIG.eclipsephase = eclipsephase;
  registerCoreStrainFamilies();
  registerPoolRule();
  effectsPrep.registerExpiryCleanup();
  registerTargetedAttackHooks();
  registerDrugHooks();
  registerConditions();
  registerDamageConditions();
  registerPayloadSource("eclipsephase.drugs-and-toxins", { label: "ep2e.item.weapon.table.payload.sources.drugs" });
  registerWeaponAttacks();
  registerSleightAttacks();
  registerSuppressiveFire();
  registerArmedBlasts();
  registerPsiTouch();
  registerExsurgentTraits();
  CONFIG.Item.documentClass = EPitem;
  CONFIG.Token.objectClass = EPtoken;
  CONFIG.Token.documentClass = EPtokenDocument;
  registerRuleSight();
  registerSightFilter();
  registerTacnetVision();
  registerDrawBuffers();
  registerSightSwitch();
  CONFIG.Token.rulerClass = EPtokenRuler;

  // Register sheet application classes
  foundry.documents.collections.Actors.unregisterSheet("core", foundry.applications.sheets.ActorSheetV2);
  foundry.documents.collections.Actors.registerSheet("eclipsephase", EPactorSheet, {types: ["character", "npc", "goon"], makeDefault: true });
  foundry.documents.collections.Items.unregisterSheet("core", foundry.appv1.sheets.ItemSheet);
  foundry.documents.collections.Items.registerSheet("eclipsephase", EPitemSheet, {types: ["gear", "ccWeapon", "grenade", "armor", "ware", "drug", "rangedWeapon", "ammo", "id", "morph", "specialSkill", "knowSkill", "traits", "aspect", "program", "vehicle"], makeDefault: true });
  Handlebars.registerHelper('percentile', value => Number.isFinite(value) ? Math.clamp(value, 0, 100) : value);

  Handlebars.registerHelper('concat', function() {

    var outStr = '';
    for (var arg in arguments) {
      if (typeof arguments[arg] != 'object') {
        outStr += arguments[arg];
      }
    }
    return outStr;
  });
  var templates = [
    "systems/eclipsephase/templates/actor/partials/headerblock.html",
    "systems/eclipsephase/templates/actor/partials/health-bar.html",
    "systems/eclipsephase/templates/actor/partials/multiselect-pills.html",
    "systems/eclipsephase/templates/actor/partials/tabs/vehicles-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/morph-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/skills-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/npcgear.html",
    "systems/eclipsephase/templates/actor/partials/tabs/psi-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/psi-details.html",
    "systems/eclipsephase/templates/actor/partials/tabs/strain-details-psi.html",
    "systems/eclipsephase/templates/actor/partials/tabs/gm-info-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/ego-tab.html",
    "systems/eclipsephase/templates/actor/partials/tabs/gear-tab.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/sideCar.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/armorSummary.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/weaponSummary.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/gearSummary.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/statusSummary.html",
    "systems/eclipsephase/templates/actor/partials/currentStatus/consumableSummary.html",
    "systems/eclipsephase/templates/actor/partials/item-partials/gear.html",
    "systems/eclipsephase/templates/actor/partials/item-partials/weapons.html",
    "systems/eclipsephase/templates/actor/partials/item-partials/gamma-sleight.html",
    "systems/eclipsephase/templates/actor/partials/item-partials/chi-sleight.html",
    "systems/eclipsephase/templates/actor/partials/item-partials/vehicles.html",
    "systems/eclipsephase/templates/global-partials/item-row-list.hbs",
    "systems/eclipsephase/templates/global-partials/armor-row-list.hbs",
    "systems/eclipsephase/templates/global-partials/armor-stash-row-list.hbs",
    "systems/eclipsephase/templates/global-partials/carried-row-list.hbs",
    "systems/eclipsephase/templates/global-partials/carried-controls.hbs",
    "systems/eclipsephase/templates/actor/partials/body-inventory.html",
    "systems/eclipsephase/templates/chat/partials/general-modifiers.html",
    "systems/eclipsephase/templates/chat/partials/roll-mode.html",
    "systems/eclipsephase/templates/chat/partials/roll-results.html",
    "systems/eclipsephase/templates/chat/partials/card-header.html",
    "systems/eclipsephase/templates/item/partials/weapon-mode.hbs",
    "systems/eclipsephase/templates/item/partials/weapon-tabs.hbs",
    "systems/eclipsephase/templates/item/partials/sheet-titlebar.hbs",
    "systems/eclipsephase/templates/item/partials/sheet-tabs.hbs",
    "systems/eclipsephase/templates/item/partials/sheet-description.hbs",
    "systems/eclipsephase/templates/item/partials/sheet-effects.hbs",
    "systems/eclipsephase/templates/item/partials/visual-modifier.hbs",
    "systems/eclipsephase/templates/item/partials/field-dice.hbs",
    "systems/eclipsephase/templates/item/partials/field-cost.hbs",
    "systems/eclipsephase/templates/item/partials/induced-changes.hbs",
    "systems/eclipsephase/templates/item/partials/roll-options.hbs",
    "systems/eclipsephase/templates/item/partials/aspect-mechanics.hbs",
    "systems/eclipsephase/templates/item/partials/weapon-choice-pills.hbs",
    "systems/eclipsephase/templates/item/partials/grenade-details.hbs",
    "systems/eclipsephase/templates/item/partials/munition-payload.hbs",
    "systems/eclipsephase/templates/item/partials/additions-tab.hbs",
    "systems/eclipsephase/templates/item/partials/movement-grid.hbs",
    "systems/eclipsephase/templates/item/partials/body-images.hbs",
    "systems/eclipsephase/templates/apps/time-panel.hbs"
  ];
  await foundry.applications.handlebars.loadTemplates(templates);
  Handlebars.registerHelper('toLowerCase', function(str) {
    return str.toLowerCase();
  });

  // Helper to dump content from within the handlebars system
  Handlebars.registerHelper('inspect', function(obj) {
    return '> ' + JSON.stringify(obj)
  })

  // Helper to set checked attribute on checkboxes within template
  Handlebars.registerHelper("checkedIf", function (condition) {
    return (condition) ? "checked" : "";
  });

  // Helper to build the info icon for a selected influence effect option (Psi/Ki sub-strains)
  Handlebars.registerHelper("effectInfo", function (base, option) {
    if (!option || option === "none" || typeof base !== "string") return "";
    const labelKey = `${base}.${option}`;
    const ruleKey = helperFunction.effectRuleKey(labelKey);
    if (!ruleKey) return "";
    return new Handlebars.SafeString(`<a class="moreInfoDialog icon-space" style="flex: 0 0 auto; margin-left: auto;" data-description="${ruleKey}" data-title="${labelKey}" data-rolledfrom="info"><i class="fa-regular fa-circle-info awesomeIcon"></i></a>`);
  });

  registerRegistryHelpers();
  registerCoreRollSources();

  registerSystemSettings();
});

Hooks.once("ready", () => {
  if (game.settings.get("eclipsephase", "superBrew")) registerTaskResultText(HOMEBREW_TASK_RESULT_TEXT);
});

// Signals that game.eclipsephase.api is in place, so a module can register against it.
Hooks.once("ready", () => {
  Hooks.callAll("eclipsephase.ready", game.eclipsephase);
});

/**
 * Registers the roll sources and pool options the core system owns, so the roll pipeline resolves
 * them through the same registry an external module would use. Ignore Infection is offered on a
 * psi roll only to an actor that has Psi and is neither a goon nor an exsurgent, as neither rolls an
 * Infection Test, and is greyed out while the actor is immune to influence effects.
 * @returns {void}
 */
export function registerCoreRollSources() {
  registerRollSource("rangedWeapon", {
    skillRoll: actorSystem => ({
      rollvalue: actorSystem.skillsVig?.guns?.roll,
      specname: actorSystem.skillsVig?.guns?.specname,
      poolType: "Vigor"
    })
  });
  registerRollSource("ccWeapon", {
    skillRoll: actorSystem => ({
      rollvalue: actorSystem.skillsVig?.melee?.roll,
      specname: actorSystem.skillsVig?.melee?.specname,
      poolType: "Vigor"
    })
  });
  registerRollSource("grenade", {
    skillRoll: actorSystem => ({
      rollvalue: actorSystem.skillsVig?.athletics?.roll,
      specname: actorSystem.skillsVig?.athletics?.specname,
      poolType: "Vigor"
    })
  });
  registerPoolOption({
    value: "ignoreInfection",
    label: "ep2e.roll.dialog.ignoreInfection",
    when: context => raisesInfection(context.rollType, context.rolledFrom) && catchesInfection(context.actor) && isAsync(context.actor),
    disabled: context => influenceImmune(context.actor)
  });
}

/**
 * Builds the Enhancement and Frame dropdowns of morph and vehicle sheets and the names a sleight's
 * query picks from, out of the compendium index, without loading a single item.
 **/
Hooks.once("ready", async () => {
  const indexes = await Promise.all(helperFunction.BODY_LIST_PACKS.map(id => game.packs.get(id)?.getIndex({ fields: helperFunction.BODY_LIST_FIELDS }) ?? []));
  CONFIG.compendiumList = helperFunction.bodyCompendiumList(indexes.flatMap(index => Array.from(index)));
})

Hooks.once("ready", async function() {
  // Only the active GM migrates: never a player, and never a second GM or a second tab at the same time.
  await whenTabElected();
  if (!helperFunction.isActiveGM()) return;
  //Migration script if actorSheets are changing
  const gameVersion = game.settings.get("eclipsephase", "migrationVersion");
  const currentVersion = game.system.version
  gameVersion === "newInstall" ? game.settings.set("eclipsephase", "migrationVersion", currentVersion) : console.log("Last Migration:", gameVersion, "\n" + "System Version:", game.system.version)
  let startMigration = false
  let endMigration = false
  const messageHeadline = "ep2e.migration.headlineStart"
  let isLegacy = foundry.utils.isNewerVersion("0.8.1", gameVersion);
  let before0861 = foundry.utils.isNewerVersion("0.8.6.1", gameVersion);
  let before09 = foundry.utils.isNewerVersion("0.9", gameVersion);
  let before093 = foundry.utils.isNewerVersion("0.9.3", gameVersion);
  let before095 = foundry.utils.isNewerVersion("0.9.4", gameVersion);
  let before098 = foundry.utils.isNewerVersion("0.9.8", gameVersion);
  let before0985 = foundry.utils.isNewerVersion("0.9.8.5", gameVersion);
  let before099 = foundry.utils.isNewerVersion("0.9.9", gameVersion);
  let before0992 = foundry.utils.isNewerVersion("0.9.9.2", gameVersion);
  let before110 = foundry.utils.isNewerVersion("1.1.0", gameVersion);
  let before150 = foundry.utils.isNewerVersion("1.5", gameVersion);
  let before170 = foundry.utils.isNewerVersion("1.7", gameVersion);
  let before196 = foundry.utils.isNewerVersion("1.9.6", gameVersion);
  let before200 = foundry.utils.isNewerVersion("2.0", gameVersion);
  let before215 = foundry.utils.isNewerVersion("2.1.5", gameVersion);
  let before23 = foundry.utils.isNewerVersion("2.3", gameVersion);
  let before25 = foundry.utils.isNewerVersion("2.5", gameVersion);
  let before27 = foundry.utils.isNewerVersion("2.7", gameVersion);
  const before29 = gameVersion !== "newInstall" && foundry.utils.isNewerVersion("2.9", gameVersion);
  const beforeConditions = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.CONDITIONS_MIGRATION, gameVersion);
  const beforeInventory = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.INVENTORY_MIGRATION, gameVersion);
  const beforeJam = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.JAM_MIGRATION, gameVersion);
  const beforeSenses = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.SENSES_MIGRATION, gameVersion);
  const before30 = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.VISION_MIGRATION, gameVersion);
  const beforeTacnet = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.TACNET_MIGRATION, gameVersion);
  const beforePsiDefense = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.PSI_DEFENSE_MIGRATION, gameVersion);
  const beforePsiCamouflage = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.PSI_CAMOUFLAGE_MIGRATION, gameVersion);
  const beforePsiKick = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.PSI_KICK_MIGRATION, gameVersion);
  const beforeEpsilon = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.EPSILON_MIGRATION, gameVersion);
  const beforeOptionalBonuses = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.OPTIONAL_BONUS_MIGRATION, gameVersion);
  const beforeQuery = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.QUERY_MIGRATION, gameVersion);
  const beforeSleightOverTime = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.SLEIGHT_OVER_TIME_MIGRATION, gameVersion);
  const beforeFields = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.FIELD_MIGRATION, gameVersion);
  const beforeLentSkill = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.LENT_SKILL_MIGRATION, gameVersion);
  const beforeDisorders = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.DISORDER_MIGRATION, gameVersion);
  const beforeControl = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.CONTROL_MIGRATION, gameVersion);
  const beforeMeshInserts = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.MESH_INSERTS_MIGRATION, gameVersion);
  const beforeBadLuck = gameVersion !== "newInstall" && foundry.utils.isNewerVersion(update.BAD_LUCK_MIGRATION, gameVersion);
  let sight = false;
  //For testing against the latest version: game.system.version


  //pre 0.8.1 Migration
  if (isLegacy){
    const messageCopy = "ep2e.migration.legacy"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    await update.migrationLegacy(startMigration)
    let Migration0861 = await update.migrationPre0861(startMigration)

    endMigration = Migration0861["endMigration"]
  }
  //0.8.6.1 Migration
  if (before0861) {
    endMigration = false
    const messageCopy = "ep2e.migration.0861"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration0861 = await update.migrationPre0861(startMigration)

    endMigration = Migration0861["endMigration"]
  }
  //0.9 Migration
  if (before09) {
    endMigration = false
    const messageCopy = "ep2e.migration.09"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration09 = await update.migrationPre09(startMigration)

    endMigration = Migration09["endMigration"]
  }

  //0.9.3 Migration
  if (before093) {
    endMigration = false
    const messageCopy = "ep2e.migration.093"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration093 = await update.migrationPre093(startMigration)

    endMigration = Migration093["endMigration"]
  }

  //0.9.4 Migration
  if (before095) {
    endMigration = false
    const messageCopy = "ep2e.migration.095"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration095 = update.migrationPre095(startMigration)

    endMigration = Migration095["endMigration"]
  }

  //0.9.8 Migration
  if (before098) {
    endMigration = false
    const messageCopy = "ep2e.migration.098"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration098 = update.migrationPre098(startMigration)

    endMigration = Migration098["endMigration"]
  }

  //0.9.8.5 Migration
  if (before0985) {
    endMigration = false
    const messageCopy = "ep2e.migration.0985"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration0985 = update.migrationPre0985(startMigration)

    endMigration = Migration0985["endMigration"]
  }

  //0.9.9 Migration
  if (before099) {
    endMigration = false
    const messageCopy = "ep2e.migration.099"
    let migration = await informationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      game.settings.set("eclipsephase", "migrationVersion", "0.9.9");
    }

    endMigration = false
  }

  //0.9.9.2 Migration
  if (before0992) {
    endMigration = false
    const messageCopy = "ep2e.migration.0992"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration0992 = update.migrationPre0992(startMigration)

    endMigration = Migration0992["endMigration"]
  }

  if(endMigration){
    await migrationEnd(endMigration)
  }

  //1.1.0 Migration
  if (before110) {
    endMigration = false
    const messageCopy = "ep2e.migration.110"
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy);
    
    if (migration.cancelled) {
    }
    else if (migration.start){
      startMigration = migration.start
    }

    let Migration0992 = update.migrationPre110(startMigration)

    endMigration = Migration0992["endMigration"]
  }

  //1.5.0 Migration
  if (before150) {
    endMigration = false;
    const messageCopy = "ep2e.migration.150";
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 850);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration150 = await update.migrationPre150(startMigration);
    endMigration = Migration150["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  //1.7.0 Migration
  if (before170) {
    endMigration = false;
    const messageCopy = "ep2e.migration.170";
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 850);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration170 = await update.migrationPre170(startMigration);
    endMigration = Migration170["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  //1.9.6 Migration
  if (before196) {
    endMigration = false;
    const messageCopy = "ep2e.migration.196";
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 850);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration196 = await update.migrationPre196(startMigration);
    endMigration = Migration196["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  //2.0 Migration
  if (before200) {
    endMigration = false;
    const messageCopy = "ep2e.migration.200";
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 850);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration200 = await update.migrationPre200(startMigration);
    endMigration = Migration200["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  //2.1.5 Migration
  if (before215) {
    endMigration = false;
    const messageCopy = "ep2e.migration.215";
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 850);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration215 = await update.migrationPre215(startMigration);
    endMigration = Migration215["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  // 2.2 and 2.3 never shipped, so their work rides along with 2.5 as one migration and one notice.
  // A world off the released line (before23) always gets the full run: migrationPre25Needed() only
  // reports Ki data, which such a world cannot have, so it must not be allowed to gate this.
  if (before25 && !before23 && !update.migrationPre25Needed()) {
    endMigration = false;
    await game.settings.set("eclipsephase", "migrationVersion", "2.5");
  }
  else if (before25) {
    endMigration = false;
    const messageCopy = "ep2e.migration.25";
    const messageCopyExtra = update.migrationPre25Needed() ? "ep2e.migration.25ki" : undefined;
    let migration = await migrationStart(endMigration, messageHeadline, messageCopy, 1000, messageCopyExtra);

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration25 = await update.migrationPre25(startMigration);
    endMigration = Migration25["endMigration"];
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  // 2.6 changed no data, so the drug schema is the first migration since 2.5. A world holding no
  // drug that predates it or lacks its compendium blueprints is stamped silently rather than being
  // asked about nothing.
  if (before27 && !(await update.migrationPre27Needed())) {
    endMigration = false;
    await game.settings.set("eclipsephase", "migrationVersion", "2.7");
  }
  else if (before27) {
    endMigration = false;
    let migration = await update.migrationNotice("2.7");

    if (migration.cancelled) return;
    startMigration = migration.start;

    let Migration27 = await update.migrationPre27(startMigration);
    endMigration = Migration27["endMigration"];
  }

  // Every world below 2.9 runs these again, even if stamped past them: they only fill what is missing.
  if (before29) {
    const migration = await update.migrationNotice(["2.9", "3.0"], { vision: true });
    if (migration.cancelled) return;
    startMigration = migration.start;
    sight = !!migration.vision;
    endMigration = (await update.migrationPre28(startMigration))["endMigration"] || endMigration;
    endMigration = (await update.migrationPre285(startMigration))["endMigration"] || endMigration;
    if (startMigration) await update.migrationPre29();
    if (startMigration) await update.migrationPre29Conditions();
  }
  // A world on 2.9 is asked about 3.0 before anything of it changes.
  else if (before30) {
    const migration = await update.migrationNotice("3.0", { vision: true });
    if (migration.cancelled) return;
    sight = !!migration.vision;
  }
  // What 3.0 changes runs step by step under one progress bar. Every step stamps the world, so a
  // run that was cancelled goes on where it stopped. A world below 2.9 that put its migration off
  // runs none of them, so it is not stamped past the earlier steps.
  const steps30 = [
    // A world already on 2.9 when the conditions came along picks them up here.
    { due: !before29 && beforeConditions, name: "Conditions", run: () => update.migrationPre29Conditions({ silent: true }) },
    // Characters' items find their place with the inventory on bodies.
    { due: beforeInventory, name: "Inventory", run: () => update.migrationPre30Inventory() },
    // Whoever was jamming the retired way is back in its own body.
    { due: beforeJam, name: "Jamming", run: () => update.migrationPre30Jam() },
    // Items that give or hide from a sight or sense get what their compendium entries have.
    { due: beforeSenses, name: "Sights and senses", run: () => update.migrationPre30Senses() },
    // Existing characters and drones see for themselves where the GM chose so.
    { due: before30, name: "Sight", run: () => update.migrationPre30Vision(sight) },
    // Tacnets of before 3.0 become rows of the section Visual Modifier.
    { due: beforeTacnet, name: "TacNets", run: () => update.migrationPre30Tacnet() },
    // Psi Defense and Psi Vulnerability traits change the defence against psi.
    { due: beforePsiDefense, name: "Psi Defense", run: () => update.migrationPre30PsiDefense() },
    // Psi Camouflage traits make their bearer harder to find with psi.
    { due: beforePsiCamouflage, name: "Psi Camouflage", run: () => update.migrationPre30PsiCamouflage() },
    // Psi-Kick lets someone without Psi default the Psi skill.
    { due: beforePsiKick, name: "Psi-Kick", run: () => update.migrationPre30PsiKick() },
    // Epsilon sleights are for NPCs and Threats only, and Strip Memory lasts days.
    { due: beforeEpsilon, name: "Epsilon sleights", run: () => update.migrationPre30Epsilon() },
    // Sleights carry their optional bonuses, and Negative Refraction its invisibility.
    { due: beforeOptionalBonuses, name: "Optional bonuses", run: () => update.migrationPre30OptionalBonuses() },
    // Sense Infection asks its question.
    { due: beforeQuery, name: "Sense Infection", run: () => update.migrationPre30Query() },
    // Pyrokinesis and Cryokinesis deal their damage over time.
    { due: beforeSleightOverTime, name: "Damage over time", run: () => update.migrationPre30SleightOverTime() },
    // Static and the epsilon fields work around the async.
    { due: beforeFields, name: "Fields", run: () => update.migrationPre30Fields() },
    // Implant Skill lends a skill.
    { due: beforeLentSkill, name: "Implant Skill", run: () => update.migrationPre30LentSkill() },
    // Mental disorders are marked on their traits.
    { due: beforeDisorders, name: "Mental disorders", run: () => update.migrationPre30Disorders() },
    // Animal Control gives control over its target.
    { due: beforeControl, name: "Animal Control", run: () => update.migrationPre30Control() },
    // Mesh Inserts are marked, so a deployed body that has them sends its owner what it sees.
    { due: beforeMeshInserts, name: "Mesh Inserts", run: () => update.migrationPre30MeshInserts() },
    // Bad Luck rules out the flip-flop.
    { due: beforeBadLuck, name: "Bad Luck", run: () => update.migrationPre30BadLuck() }
  ].filter(step => step.due && (!before29 || startMigration));
  if (steps30.length) {
    if (!(await update.runMigrationSteps(steps30, "Migration 3.0"))) return;
    endMigration = true;
  }

    if(endMigration){
      await migrationEnd(endMigration)
  }

  console.log("\n" + "%c Eclipse Phase System migrated to the latest version ", "background-color: #2bb42b; color: #000000; font-weight: bold;")

  async function migrationStart(endMigration, messageHeadline, messageCopy, messageWidth, messageCopyExtra) {
    const template = "systems/eclipsephase/templates/chat/migration-dialog.html";
    const content = await foundry.applications.handlebars.renderTemplate(template, {
      endMigration,
      messageHeadline,
      messageCopy,
      messageCopyExtra
    });

    const width = messageWidth ?? 600;

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: "Migration Needed" },
      classes: ["ep2e-primary-right"],
      content,
      buttons: [
        {
          action: "start",
          label: "Start Migration",
          default: true,
          callback: () => ({ start: true })
        },
        {
          action: "cancel",
          label: "Cancel",
          callback: () => ({ cancelled: true })
        }
      ],
      modal: true,
      rejectClose: false,
      position: { width }
    });

    return result ?? { cancelled: true };
  }

  async function informationStart(endMigration, messageHeadline, messageCopy) {
    const template = "systems/eclipsephase/templates/chat/migration-dialog.html";
    const content = await foundry.applications.handlebars.renderTemplate(template, {
      endMigration,
      messageHeadline,
      messageCopy
    });

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: "Migration Needed" },
      content,
      buttons: [
        {
          action: "close",
          label: "Close",
          default: true,
          callback: () => ({ start: true })
        }
      ],
      modal: true,
      rejectClose: false,
      position: { width: 600 }
    });

    return result ?? { cancelled: true };
  }


  async function migrationEnd(endMigration) {
    const messageHeadline = "ep2e.migration.headlineEnd";
    const messageCopy = "ep2e.migration.done";
    const template = "systems/eclipsephase/templates/chat/migration-dialog.html";

    const content = await foundry.applications.handlebars.renderTemplate(template, {
      endMigration,
      messageHeadline,
      messageCopy
    });

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: "Migration Needed" },
      content,
      buttons: [
        {
          action: "close",
          label: "Thank you!",
          default: true,
          callback: () => ({ start: true })
        }
      ],
      modal: true,
      rejectClose: false,
      position: { width: 250 }
    });

    return result ?? { cancelled: true };
  }
});

//Progressbar for migration purposes
Hooks.once("ready", () => {
  // Create/attach the system socket
  game.socket.on("system.eclipsephase", (msg) => {
    if (!msg || msg.type !== "migration-progress") return;

    const text = `[EP Migration ${msg.version}] ${msg.label} (${msg.pct}%)`;
    // Show to everyone (you can gate this if you only want players)
    ui.notifications?.info(text);
  });
});

// Helper to handle item transfers between players
Hooks.once("ready", () => {
  helperFunction.registerItemTransferSocket();
  registerPsiEffectSocket();
  registerDoseSocket();
  registerConditionSocket();
  registerDrones();
  registerCardSocket();
  registerSleevingSocket();
  registerBodyTokens();
  sheetFunction.registerItemReceivedSocket();
  registerWeaponAttackSocket();
  registerAreaSocket();
});

// Both Infection thresholds are handled by whoever raised or lowered the rating, whether by a roll
// or by editing the field, so neither the dialog nor the pool write happens on every client at once.
Hooks.on("updateActor", async (actor, changed, options, userId) => {
  if (!helperFunction.madeHere(userId, options)) return;
  if (foundry.utils.getProperty(changed, "system.psiStrain.infection") === undefined) return;
  await actor.applyChiBoostCrossing?.();
  await actor.requestGammaAutoPushOnCrossing?.();
});

// Delivers pending "your Armor moved to your Stash" notices from the 2.0 migration
// (module/common/migration.js's _ep200_migrateArmorToBoundBodies), one self-whispered chat
// message per affected character this user owns. Deliberately NOT gated on isGM - runs for every
// user, but only ever finds something for users the migration actually flagged. Self-whispering
// (whisper: [game.user.id]) from each player's OWN client, rather than the GM creating the
// message directly, is what actually keeps the executing GM from seeing it: a message's author
// always sees their own sent messages regardless of whisper targets, so a GM-authored whisper is
// never fully private from that GM no matter how whisper/blind/author are set on creation.
Hooks.once("ready", async () => {
  const pending = game.user.getFlag("eclipsephase", "pendingArmorStashNotices");
  if (!pending || !pending.length) return;

  for (const entry of pending) {
    const message = {
      noticeLabel: "ep2e.migration.armorStashedNoticeSelf.updateLabel",
      mainCopy: game.i18n.format("ep2e.migration.armorStashedNoticeSelf.main", { count: entry.count, actor: entry.actorName }),
      subCopy: game.i18n.localize("ep2e.migration.armorStashedNoticeSelf.sub")
    };
    const content = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/system-notice.html", message);

    await ChatMessage.create({
      speaker: { alias: "System" },
      whisper: [game.user.id],
      content
    });
  }

  await game.user.unsetFlag("eclipsephase", "pendingArmorStashNotices");
});

// Asks a player, once after the 2.7 migration, which special skills the ware their characters
// already carried applies to. Runs on every user's client but only finds what the migration flagged.
Hooks.once("ready", async () => {
  if (!game.user.getFlag("eclipsephase", "pendingWareSetup")) return;
  await postWareSetupCard(game.user);
  await game.user.unsetFlag("eclipsephase", "pendingWareSetup");
});

// An initiative card names the combatant in its header, so it needs no line of its own saying who rolls.
Hooks.on("preCreateChatMessage", message => {
  if (message.getFlag("core", "initiativeRoll")) message.updateSource({ flavor: "" });
});

//Sets parts of the chat invisible to players or the GM & adds special functions to chat messages
Hooks.on("renderChatMessageHTML", (message, html, data) => {
  EPchat.addChatListeners(html, data);
  EPchat.GMvision(html, data);
  EPchat.ownerVision(html, data);
  EPchat.playerVision(html, data);
  EPchat.doseHarmVision(message, html);
  EPchat.drawFailButtons(message, html);
  helperFunction.revealSleightMentions(html);
});

// A sleight identified on a defence card shows its name from then on: on the cards already in the
// chat log, in the Effects panel and on the sheet of whoever identified it.
Hooks.on("updateChatMessage", (message, changes) => {
  const state = changes?.flags?.eclipsephase?.attackDefence;
  if (!state) return;
  helperFunction.revealSleightMentions(ui.chat?.element);
  EPtimePanel.refresh();
  for (const entry of message.getFlag("eclipsephase", "attackDefence")?.entries ?? []) {
    if (entry.identify !== "yes") continue;
    const actor = fromUuidSync(entry.uuid);
    if (actor?.sheet?.rendered) actor.sheet.render();
  }
});

//Renders the ChatLog according to given visibility options
Hooks.on("renderChatLog", (app,html,data) => {
  EPchat.GMvision(html, data);
  EPchat.ownerVision(html, data);
  EPchat.playerVision(html, data);
});

//Hooks.on('getSceneControlButtons', EPmenu.getButtons)
Hooks.on('renderSceneControls', EPmenu.renderControls)

// The time panel's own control button, which players get too when the world allows it. Appended as
// a proper menu entry rather than hung off another control, which a player may not have at all.
Hooks.on('renderSceneControls', (app, html) => {
  if (!game.user.isGM && !game.settings.get("eclipsephase", "timePanelPlayers")) return;

  const root = html instanceof HTMLElement ? html : html[0] ?? html;
  if (root.querySelector('.ep-time-panel-button')) return;

  const menu = root.querySelector('[data-application-part="layers"] menu') ?? root.querySelector('menu');
  if (!menu) return;

  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("control", "ui-control", "layer", "icon", "fa-regular", "fa-clock", "ep-time-panel-button");
  button.setAttribute("role", "tab");
  button.dataset.tooltip = game.i18n.localize('ep2e.time.title');
  button.setAttribute("aria-label", game.i18n.localize('ep2e.time.title'));
  button.addEventListener("click", () => EPtimePanel.open());

  const entry = document.createElement("li");
  entry.appendChild(button);
  menu.appendChild(entry);
});

// Everything that changes what the panel shows: the clock itself, effects coming and going, and
// the scene in view or its tokens changing, since a GM's list covers the unlinked tokens on it, and
// its clouds coming, going or counting down.
for (const hook of ["updateWorldTime", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "userConnected", "canvasReady", "createToken", "deleteToken", "createRegion", "updateRegion", "deleteRegion", "updateCombat"]) {
  Hooks.on(hook, () => EPtimePanel.refresh());
}

// A new campaign day hands every character its recharges back.
Hooks.on("updateWorldTime", () => resetRechargesForNewDay());

// The sidebar tray changes how much room is left, so the panel re-parks beside it.
Hooks.on("collapseSidebar", () => EPtimePanel.reposition());

Hooks.once("ready", () => {
  window.addEventListener("resize", () => EPtimePanel.reposition());
  if (game.user.isGM || game.settings.get("eclipsephase", "timePanelPlayers")) EPtimePanel.open();
});

// #token-hud's own bar1/bar2 rows live inside .col.middle, which core pads with a fixed, non-scaling
// "+100px / top:-50px" (see #token-hud .col in foundry2.css) - a flat constant, not a percentage of
// the container, so it can't track the token's real height, which itself varies by grid type: row/
// column hex grids stretch height/width by 2/sqrt(3) relative to a square grid of the same nominal
// grid size (TokenDocument#getSize / HexagonalGrid constructor). Fix: bypass .col.middle's box
// entirely and position these two rows directly against #token-hud (sized at exactly
// document.getSize()/uiScale, then CSS scale(uiScale)'d back up as a unit - see
// BasePlaceableHUD#_updatePosition / ApplicationV2#applyPosition), using the exact same source values
// EPtoken.js's _drawBar() uses, converted into that same pre-scale pixel space (divide by uiScale).
Hooks.on("renderTokenHUD", (app, html) => {
  const token = app.object;
  const bar1 = html.querySelector(".attribute.bar1");
  const bar2 = html.querySelector(".attribute.bar2");
  if (!token || (!bar1 && !bar2)) return;

  const s = canvas.dimensions.uiScale;
  const { height } = token.document.getSize();
  const bh = 16 * (token.document.height >= 2 ? 1.5 : 1) * s; // must match EPtoken.js's _drawBar bh

  const place = (el, worldTop) => {
    if (!el) return;
    Object.assign(el.style, { position: "absolute", left: "0", width: "100%", bottom: "", top: `${worldTop / s}px` });
    html.appendChild(el); // escapes .col.middle's box; re-appending an already-moved node is a no-op
  };

  // -1 world pixel nudges bar1 up by ~1 screen pixel after the /s conversion below, regardless of
  // the current uiScale/zoom (subtracting a fixed CSS px instead would shift by a different amount
  // on-screen depending on zoom).
  place(bar1, height - bh - 1); // matches EPtoken.js: bar.position.set(0, height - bh), nudged up 1px
  place(bar2, height + 4 * s);  // matches EPtoken.js: bar.position.set(0, height + 4 * s)
});

// Reaches both Token Config and Prototype Token Config (both derive from the same v14 mixin class) -
// injects the toggle for EPtoken's non-owner health-approximation display (see module/canvas/EPtoken.js).
Hooks.on("renderTokenApplication", (app, html) => {
  // health.death/health.insanity are Death Rating/Insanity overflow trackers, not meant to be picked
  // as a standalone bar - still computed as always (EPactor.js), just hidden from this picker. Safe to
  // rerun on every render (removing an already-removed option is a no-op, unlike the checkbox below).
  html.querySelectorAll('select[name="bar1.attribute"] option, select[name="bar2.attribute"] option')
    .forEach(opt => { if (["health.death", "health.insanity"].includes(opt.value)) opt.remove(); });

  // Partial re-renders (e.g. after touching Light/Vision fields) refire this hook without clearing
  // the "resources" part's DOM - skip re-injecting or submission sees two same-named checkboxes and
  // reads an array instead of a boolean (a non-empty array is always truthy, so it'd look permanently
  // checked). Old DOM surviving also means the user's in-progress toggle isn't reset by this re-fire.
  if (html.querySelector('input[name="flags.eclipsephase.showApproximation"]')) return;

  // app.document is undefined on PrototypeTokenConfig (it doesn't extend DocumentSheetV2) - app.token
  // is the actual shared accessor TokenApplicationMixin guarantees on both TokenConfig and
  // PrototypeTokenConfig, and also reflects an active live-preview clone if one exists.
  const current = foundry.utils.getProperty(app.token, "flags.eclipsephase.showApproximation") ?? true;
  const row = document.createElement("div");
  row.classList.add("form-group");
  row.innerHTML = `
    <label>${game.i18n.localize("ep2e.token.showApproximation.label")}</label>
    <div class="form-fields">
      <input type="checkbox" name="flags.eclipsephase.showApproximation" ${current ? "checked" : ""}>
    </div>
    <p class="hint">${game.i18n.localize("ep2e.token.showApproximation.hint")}</p>
  `;
  // "Bar 2 Data" (the live value/max preview) is a separate row right after "Bar 2 Attribute"'s own
  // form-group, not inside it - anchor past that sibling too, so this doesn't land between them.
  const bar2Group = html.querySelector('[name="bar2.attribute"]')?.closest(".form-group");
  const anchor = bar2Group?.nextElementSibling ?? bar2Group;
  if (anchor) anchor.after(row);
  else html.querySelector("form")?.appendChild(row);
});

// Foundry doesn't reliably apply the system.json bar-attribute/actorLink schema defaults on actor
// creation - set them explicitly instead. Goons unlinked (mook tokens), character/npc linked.
Hooks.on("preCreateActor", (actor, data, options, userId) => {
  // Token defaults only make sense for the actor types this system prepares data for.
  if (!EPactor.MANAGED_TYPES.includes(data.type)) return;
  const update = {
    "prototypeToken.bar1.attribute": "health.physical",
    "prototypeToken.displayBars": CONST.TOKEN_DISPLAY_MODES.HOVER
  };
  // null, not omission: system.json's secondaryTokenAttribute would otherwise give every type a bar2.
  update["prototypeToken.bar2.attribute"] = data.type === "character" ? "health.mental" : null;
  update["prototypeToken.actorLink"] = data.type !== "goon";
  // A character's token sees for itself; an NPC's only when the GM switches its sight on.
  if (data.type === "character") update["prototypeToken.sight.enabled"] = true;
  // A character brought in from a compendium or a file gets its carried items placed like the
  // inventory migration places them.
  if (data.type === "character" && Array.isArray(data.items)) {
    const homes = new Map(carriedItemPlacements(data.items, data.system?.activeMorph)
      .filter(placement => placement._id)
      .map(placement => [placement._id, placement["system.boundTo"]]));
    if (homes.size) {
      update.items = data.items.map(item => homes.has(item._id)
        ? foundry.utils.mergeObject(foundry.utils.deepClone(item), { system: { boundTo: homes.get(item._id) } })
        : item);
    }
  }
  actor.updateSource(update);
});

// A carried item a character gets lies where it was put, or in the Stash: a place that is not one of
// the character's bodies - none at all, or a body of whoever had it before - becomes the Stash.
Hooks.on("preCreateItem", (item, data) => {
  const actor = item.parent;
  if (actor?.type !== "character" || !isCarried(item)) return;
  const home = locationOf(actor, item);
  if (item.system?.boundTo !== home) item.updateSource({ "system.boundTo": home });
});

//Gives every character a flat-morph from start using the compendiumpack as a source
// Only the creating client adds it; the others may not change the new actor.
Hooks.on("createActor", async (actor, options, userId) => {
  if (!helperFunction.madeHere(userId, options) || !EPactor.MANAGED_TYPES.includes(actor.type)) return;
  if (actor.system.activeMorph || actor.system.activeID) {
    await actor.setFlag("eclipsephase", "defaultIdAdded", true);
    await actor.setFlag("eclipsephase", "defaultMorphAdded", true);
  }
  if (actor.getFlag("eclipsephase", "defaultMorphAdded") || actor.getFlag("eclipsephase", "defaultIdAdded")) return;
  const pack = game.packs.get("eclipsephase.morphs");
  if (!pack) return;
  const morph = await pack.getDocument("eNfxIGfFrEG2zqa9");
  if (!morph) return;
  const idData = {
    name: "Default ID",
    type: "id"
  };
  
  //adds the morph to items
  const [standardMorph] = await actor.createEmbeddedDocuments("Item", [morph.toObject()]);
  const [standardID] = await actor.createEmbeddedDocuments("Item", [idData])

  //adds the id of the freshly created morph to the system.activeMorph
  await actor.update({"system.activeMorph": standardMorph.id, "system.activeID": standardID.id, "img": "systems/eclipsephase/resources/img/anObjectificationByMichaelSilverRIP.jpg"});

  await actor.setFlag("eclipsephase", "defaultIdAdded", true);
  await actor.setFlag("eclipsephase", "defaultMorphAdded", true);
});

// Core puts CharArt first (ActorDirectory#_getEntryContextOptions) - insert after it, not push, so ours lead the menu.
Hooks.on("getActorContextOptions", (directory, menuItems) => {
  const artworkIndex = menuItems.findIndex(entry => entry.label === "SIDEBAR.CharArt");
  if (artworkIndex === -1) return;
  menuItems[artworkIndex].label = "ep2e.actorDirectory.showEgoPersona";

  const popout = (actor, src, title) => {
    if (!src) return;
    new foundry.applications.apps.ImagePopout({ src, uuid: actor.uuid, window: { title } }).render({ force: true });
  };

  menuItems.splice(artworkIndex + 1, 0,
    {
      label: "ep2e.actorDirectory.showCurrentMorph",
      icon: '<i class="fas fa-image"></i>',
      visible: li => {
        const actor = directory.collection.get(li.dataset.entryId);
        return actor?.type === "character" && !!actor.items.get(actor.system.activeMorph)?.img;
      },
      onClick: (event, li) => {
        const actor = directory.collection.get(li.dataset.entryId);
        const morph = actor.items.get(actor.system.activeMorph);
        popout(actor, morph.img, morph.name);
      }
    },
    {
      label: "ep2e.actorDirectory.showCurrentId",
      icon: '<i class="fas fa-image"></i>',
      visible: li => {
        const actor = directory.collection.get(li.dataset.entryId);
        return actor?.type === "character" && !!actor.items.get(actor.system.activeID)?.img;
      },
      onClick: (event, li) => {
        const actor = directory.collection.get(li.dataset.entryId);
        const id = actor.items.get(actor.system.activeID);
        popout(actor, id.img, id.name);
      }
    }
  );
});

Hooks.on("createItem", async (item, options, userId) => {
  if (helperFunction.madeHere(userId, options) && item.type === "morph" && !item.parent){
    await item.update ({"img": "systems/eclipsephase/resources/img/anObjectificationByMichaelSilverRIP.jpg"})
  }
});

//Active Effects Suppression
Hooks.once('init', () => {
  CONFIG.ActiveEffect.dataModels.base = effectsPrep.EP2eActiveEffectData;
});

/**
 Async function to open a dialog
 */


/* -------------------------------------------- */
/*  Hotbar Macros                               */
/* -------------------------------------------- */

Hooks.on("hotbarDrop", (bar, data, slot) => {
  if (data.type !== "Item") return;

  const isWeapon = data.itemType === "rangedWeapon" || data.itemType === "ccWeapon";
  if (!isWeapon) return;

  createEclipsePhaseWeaponMacro(data, slot);
  return false;
});

/**
 * A builder for automatically creating a drag & drop macro to the hotbar.
 * @param {*} data 
 * @param {*} slot 
 * @returns 
 */

async function createEclipsePhaseWeaponMacro(data, slot) {
  const actorUuid = data.actorUuid;
  const itemUuid = data.uuid;
  const itemId = data.itemId;
  const rolledFrom = data.rolledFrom;
  let skillKey
  let skillName

  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  const item = itemUuid ? await fromUuid(itemUuid) : null;

  if (!actor || !item) {
    ui.notifications.warn("Actor or weapon could not be found for this macro.");
    return false;
  }

  if (rolledFrom === "rangedWeapon"){
    skillKey="guns";
    skillName="ep2e.skills.vigorSkills.guns";
  }
  else if (rolledFrom === "ccWeapon"){
    skillKey="melee"; 
    skillName="ep2e.skills.vigorSkills.melee";
  }

  const macroName = `Use ${item.name}`;

  const command = `
const actor = await fromUuid("${actorUuid}");
if (!actor) return ui.notifications.warn("Actor not found.");

const item = await fromUuid("${itemUuid}");
if (!item) return ui.notifications.warn("Weapon not found.");

const dataset = {
  name: "${skillName}",
  key: "${skillKey}",
  type: "skill",
  rolledfrom: "${rolledFrom}",
  weaponid: "${itemId}"
};

const systemOptions = {
  askForOptions: false,
  optionsSettings: game.settings.get("eclipsephase", "showTaskOptions")
};

await game.eclipsephase.rollWeaponMacro(actor, dataset, "${rolledFrom}", "${itemId}", systemOptions);
  `.trim();

  let macro = game.macros.find(m =>
    m.name === macroName &&
    m.command === command
  );

  if (!macro) {
    macro = await Macro.create({
      name: macroName,
      type: "script",
      img: item.img,
      command
    });
  }

  await game.user.assignHotbarMacro(macro, slot);
  return false;
}

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {Object} data     The dropped data
 * @param {number} slot     The hotbar slot to use
 * @returns {Promise}
 */
async function createEclipsePhaseMacro(data, slot) {
  if (data.type !== "Item") return;
  if (!("data" in data)) return ui.notifications.warn("You can only create macro buttons for owned Items");
  const item = data.data;

  // Create the macro command
  const command = `game.eclipsephase.rollItemMacro("${item.name}");`;
  let macro = game.macros.entities.find(m => (m.name === item.name) && (m.command === command));
  if (!macro) {
    macro = await Macro.create({
      name: item.name,
      type: "script",
      img: item.img,
      command: command,
      flags: { "eclipsephase.itemMacro": true }
    });
  }
  game.user.assignHotbarMacro(macro, slot);
  return false;
}

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {string} itemName
 * @return {Promise}
 */
function rollItemMacro(itemName) {
  const speaker = ChatMessage.getSpeaker();
  let actor;
  if (speaker.token) actor = game.actors.tokens[speaker.token];
  if (!actor) actor = game.actors.get(speaker.actor);
  const item = actor ? actor.items.find(i => i.name === itemName) : null;
  if (!item) return ui.notifications.warn(`Your controlled Actor does not have an item named ${itemName}`);

  // Trigger the item roll
  return item.roll();
}
