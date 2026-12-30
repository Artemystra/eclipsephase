import  * as pools  from "./pools.js";
import * as psi from "./psi.js";
import { prepareRecipients, damageValueCalc, buildRollContext } from "../common/general-sheet-functions.js";
import { strainSubstrate } from "../common/morp-functions.js";
import { getStrainFamily } from "./strain-families.js";
import { getRollSource, applicablePoolOptions, getTaskResultText, rollBlockReason } from "../api/registry.js";
import { rollBlockContext, conditionSkillModifiers, isUnder, targetsUnder } from "../common/conditions.js";
import { doseRollOptions, wareRollOptions, sleightRollOptions, traitRollOptions, chosenRollOptions, tickableRollOptions, optionValue, replacedDrugs, drugPsiPenalties, globalModifiers, rollScope, scopeModKey, modifierValue, modifierWithChi } from "./modifiers.js";
import { TASK_RESULT_TEMPLATE, taskCardState, damageCardState } from "./cards.js";
import { wirePreRollTargets, measuredDistances } from "../common/targeting.js";
import { attackPicking, chosenTargets, blindAttacker, rollBlindPerceive, rollBlindAttack } from "./attacks.js";
import { ATTACK_MODES, firingAttackModes, weaponRange, rangeBand, spendGrenade } from "../common/weapon-functions.js";

/*
 * Path constants for dialog templates
 */
export const TASK_CHECK_DIALOG_TEMPLATE = "systems/eclipsephase/templates/chat/skill-test-dialog.html"
export const GUNS_TASK_DIALOG = "systems/eclipsephase/templates/chat/gun-test-dialog.html"
export const MELEE_TASK_DIALOG = "systems/eclipsephase/templates/chat/melee-test-dialog.html"
export { TASK_RESULT_TEMPLATE as TASK_RESULT_OUTPUT } from "./cards.js"
export const POOL_USAGE_OUTPUT = 'systems/eclipsephase/templates/chat/pool-usage.html'
export const WEAPON_DAMAGE_OUTPUT = 'systems/eclipsephase/templates/chat/damage-result.html'
export const PSI_INFLUENCE_OUTPUT = 'systems/eclipsephase/templates/chat/psi-influence.html'
export const DAMAGE_STATUS_OUTPUT = 'systems/eclipsephase/templates/chat/damage-status.html'
export const SYSTEM_MESSAGE_OUTPUT = 'systems/eclipsephase/templates/chat/system-message.html'
export const DEFAULT_ROLL = 'systems/eclipsephase/templates/chat/default-roll-to-chat.html'

/*
 * Task result constants
 */
export const TASK_RESULT = {
    FAILURE_TWO: 0,
    FAILURE_ONE: 1,
    FAILURE: 2,
    SUCCESS: 3,
    SUCCESS_ONE: 4,
    SUCCESS_TWO: 5,
    CRITICAL_FAILURE: 6,
    CRITICAL_SUCCESS: 7,
    AUTOFAIL : 8,
    AUTOSUCCESS : 9
}

const HITS = [TASK_RESULT.SUCCESS, TASK_RESULT.SUCCESS_ONE, TASK_RESULT.SUCCESS_TWO, TASK_RESULT.CRITICAL_SUCCESS, TASK_RESULT.AUTOSUCCESS]

/**
 * Whether a result is a critical success, which beats a higher roll in an opposed test.
 * @param {Number} result - The task result tier
 * @returns {Boolean} True for a critical success
 */
export function isCriticalSuccess(result) {
    return result === TASK_RESULT.CRITICAL_SUCCESS || result === TASK_RESULT.AUTOSUCCESS
}

/**
 * Whether a task result is a success of any degree: an ordinary one, a critical one or an
 * automatic one.
 * @param {Number} result - The task result tier
 * @returns {Boolean} True for a success
 */
export function isHit(result) {
    return HITS.includes(result)
}

/**
 * How many superior results a roll has (Core p.29): on a success one at 33 or more and two at 66 or
 * more, on a failure one at 66 or less and two at 33 or less. The tier rollCalc gives tells, except
 * for a critical, whose die does; an automatic result has none.
 * @param {Number} result - The result tier
 * @param {Number} value - The die
 * @returns {Number} 0, 1 or 2
 */
export function superiorResults(result, value) {
    const die = Number(value) || 0
    switch (result) {
        case TASK_RESULT.SUCCESS_TWO:
        case TASK_RESULT.FAILURE_TWO: return 2
        case TASK_RESULT.SUCCESS_ONE:
        case TASK_RESULT.FAILURE_ONE: return 1
        case TASK_RESULT.CRITICAL_SUCCESS: return die >= 66 ? 2 : die >= 33 ? 1 : 0
        case TASK_RESULT.CRITICAL_FAILURE: return die <= 33 ? 2 : die <= 66 ? 1 : 0
        default: return 0
    }
}

/**
 * A number with its sign, the way modifiers are shown: +10, -20, 0.
 * @param {Number|String} value - The number
 * @returns {String} The signed number
 */
export function signed(value) {
    const number = Number(value) || 0
    return number > 0 ? `+${number}` : String(number)
}

export const HOMEBREW_TASK_RESULT_TEXT = {
    0: { class: 'fail', text: 'ep2e.roll.successType.majorFailure' },
    1: { class: 'fail', text: 'ep2e.roll.successType.standardFailure' },
    2: { class: 'fail', text: 'ep2e.roll.successType.minorFailure' },
    3: { class: 'success', text: 'ep2e.roll.successType.minorSuccess' },
    4: { class: 'success', text: 'ep2e.roll.successType.standardSuccess' },
    5: { class: 'success', text: 'ep2e.roll.successType.majorSuccess' },
    6: { class: 'fail', text: 'ep2e.roll.successType.criticalFailure' },
    7: { class: 'success', text: 'ep2e.roll.successType.criticalSuccess' },
    8: { class: 'fail', text: 'ep2e.roll.successType.supremeFailure' },
    9: { class: 'success', text: 'ep2e.roll.successType.supremeSuccess' }
} 

export const TASK_RESULT_TEXT = {
    0: { class: 'fail', text: 'ep2e.roll.successType.superiorTwoFailure' },
    1: { class: 'fail', text: 'ep2e.roll.successType.superiorFailure' },
    2: { class: 'fail', text: 'ep2e.roll.successType.failure' },
    3: { class: 'success', text: 'ep2e.roll.successType.success' },
    4: { class: 'success', text: 'ep2e.roll.successType.superiorSuccess' },
    5: { class: 'success', text: 'ep2e.roll.successType.superiorTwoSuccess' },
    6: { class: 'fail', text: 'ep2e.roll.successType.criticalFailure' },
    7: { class: 'success', text: 'ep2e.roll.successType.criticalSuccess' },
    8: { class: 'fail', text: 'ep2e.roll.successType.autoFailure' },
    9: { class: 'success', text: 'ep2e.roll.successType.autoSuccess' }
}    

const POOL_SUM = {
    INS: { poolType: "ep2e.skills.insightSkills.poolHeadline", useMessage: "ep2e.skills.pool.use.insight", skillPoolValue: "pools.insight.value", updatePoolPath: "system.pools.insight.value", flexPoolValue: "pools.flex.value", updateFlexPath: "system.pools.flex.value", poolUsageCount: 0 },
    VIG: { poolType: "ep2e.skills.vigorSkills.poolHeadline", useMessage: "ep2e.skills.pool.use.vigor", skillPoolValue: "pools.vigor.value", updatePoolPath: "system.pools.vigor.value", flexPoolValue: "pools.flex.value", updateFlexPath: "system.pools.flex.value", poolUsageCount: 0 },
    MOX: { poolType: "ep2e.skills.moxieSkills.poolHeadline", useMessage: "ep2e.skills.pool.use.moxie", skillPoolValue: "pools.moxie.value", updatePoolPath: "system.pools.moxie.value", flexPoolValue: "pools.flex.value", updateFlexPath: "system.pools.flex.value", poolUsageCount: 0 },
    THR: { poolType: "ep2e.healthbar.tooltip.threat", useMessage: "ep2e.skills.pool.use.threat", skillPoolValue: "threatLevel.current", updatePoolPath: "system.threatLevel.current", flexPoolValue: 0, poolUsageCount: 0 },
    FLX: { poolType: null, skillPoolValue: 0, updatePoolPath: "-", flexPoolValue: "pools.flex.value", updateFlexPath: "system.pools.flex.value", poolUsageCount: 0 },
    NON: { poolType: "ep2e.roll.dialog.ranged.attacker.visual.none", useMessage: "-", skillPoolValue: 0, updatePoolPath: "-", flexPoolValue: 0, poolUsageCount: 0 }
}

/**
 * The pools a check can draw on. A check no aptitude stands behind, such as a skill with the aptitude
 * Soft, has Flex alone.
 * @param {String} actorType - The actor's type; a Threat has its threat points only
 * @param {Object} actorModel - The actor's prepared system data
 * @param {String} [aptType] - The aptitude the check is made with
 * @param {String} [poolType] - Insight, Vigor or Moxie, where no aptitude is given
 * @param {String} [rollType] - The check's own type, such as "rep" or "muse"
 * @param {String} [rolledFrom] - Where the check comes from
 * @returns {Promise<Object>} An entry of POOL_SUM with the points left in place of their paths
 */
async function poolCalc(actorType, actorModel, aptType, poolType, rollType, rolledFrom){

    let pool
    if (rolledFrom === "vehicleSkill") {
        pool = POOL_SUM.NON
    }

    else if (actorType === "goon"){
        pool = POOL_SUM.THR
    }

    else if (aptType != null){
        switch (aptType) {
            case 'int':
                pool = POOL_SUM.INS
              break;
            case 'cog':
                pool = POOL_SUM.INS
              break;
            case 'ref':
                pool = POOL_SUM.VIG
              break;
            case 'som':
                pool = POOL_SUM.VIG
              break;
            case 'wil':
                pool = POOL_SUM.MOX
              break;
            case 'sav':
                pool = POOL_SUM.MOX
              break;
            default:
              break;
        }
    }

    else if (rollType === 'rep')
        pool = POOL_SUM.MOX
    

    else if (rollType === 'muse')
        pool = POOL_SUM.NON

    else {
        switch (poolType) {
            case 'Insight':
                pool = POOL_SUM.INS
              break;
            case 'Vigor':
                pool = POOL_SUM.VIG
              break;
            case 'Moxie':
                pool = POOL_SUM.MOX
              break;
            default:
              break;
        }
    }

    pool ??= POOL_SUM.FLX

    const points = path => path ? foundry.utils.getProperty(actorModel, path) : 0

    return { ...pool, skillPoolValue: points(pool.skillPoolValue), flexPoolValue: points(pool.flexPoolValue) }
}

/**
 * The fields a roll dialog's values are read from, by their form names: a field the form names
 * otherwise is never read.
 */
export const DIALOG_FIELDS = ['globalMod', 'usePool', 'useSpec', 'rangedFray', 'behindCover', 'fullDefense', 'raiseInfection', 'push', 'favorMod', 'burnMod', 'attackMode', 'sizeDifference', 'calledShot', 'numberOfTargets', 'touchOnly', 'smartlink', 'running', 'superiorPosition', 'inMelee', 'coverAttacker', 'aim', 'size', 'range', 'prone', 'hiddenDefender', 'coverDefender', 'visualImpairment', 'attackMode', 'ammoEffect', 'biomorphTarget', 'weaponFixated', 'rollMode', 'preTargets', 'measuredRanges', 'placedArea', 'vacuum', 'trigger', 'timerValue', 'timerUnit', 'proximityRadius', 'blastRadius', 'blastReduction', 'willing', 'psiTouch', "exoticMorphology"];

async function defineRoll(dataset, actorWhole, rolledFrom){

    let type = dataset.key ? dataset.key.toLowerCase() : null;
    let names = [...DIALOG_FIELDS]
    let sleight = {}
    let template
    let templateSize = {width: 276}
    let title = dataset.dialogTitle ?? (dataset.name ? game.i18n.format('ep2e.roll.dialog.title.named', { name: game.i18n.localize(dataset.name) }) : game.i18n.localize('ep2e.roll.dialog.title.check'))

    switch (type) {
        case 'fray':
            template = TASK_CHECK_DIALOG_TEMPLATE
          break;
        case 'psi':
            template = TASK_CHECK_DIALOG_TEMPLATE
            if(dataset.itemid){
            let sleightItem = actorWhole.items.get(dataset.itemid)
            sleight.name = sleightItem.name
            sleight.description = sleightItem.system.description
            sleight.action = sleightItem.system.actionName
            sleight.duration = sleightItem.system.durationName
            sleight.infection = sleightItem.system.infection
            sleight.sleightID = dataset.itemid
            sleight.gamma = ["gamma", "epsilon"].includes(sleightItem.system.psiType)
            sleight.epsilon = sleightItem.system.psiType === "epsilon"
            if (sleightItem.system.damage?.d10 || sleightItem.system.damage?.d6 || sleightItem.system.damage?.bonus) {
                sleight.damage = (await damageValueCalc(sleightItem, sleightItem.system.damage, null, "ammo")).dv
                sleight.damageTarget = sleightItem.system.damage.target
            }
            }
          break;
        case 'guns':
            template = GUNS_TASK_DIALOG
            templateSize = {width: 1086}
          break;
        case 'melee':
            template = MELEE_TASK_DIALOG
            templateSize = {width: 536}
          break;
        default:
            template = TASK_CHECK_DIALOG_TEMPLATE
          break;
    }

    if (rolledFrom === "grenade") {
        template = GUNS_TASK_DIALOG
        templateSize = {width: 1086}
    }

    return {type, title, template, templateSize, names, sleight}
}
  
/**
 * Interprets the roll visibility setting and returns the appropriate roll mode 
 */
function setRollVisibility(activeRollTarget){
    let rollModeSelection = null

    if (activeRollTarget === "" || activeRollTarget === "public") {
        rollModeSelection = "publicroll"
    } else if (activeRollTarget === "private") {
        rollModeSelection = "gmroll"
    } else if (activeRollTarget === "blind") {
        rollModeSelection = "blindroll"
    }

    return rollModeSelection
}

/**
 * Checks the rolled value against the target number and returns the result
 * @param {Number} value - The rolled value
 * @param {Number} target - The target number
 * @param {Number} result - The result of the roll
 * @returns 
 */
export function rollCalc(value, target){
    
    let result

    if(value <= target) {   // success results
        if(value % 11 === 0 && value !== 99)
          result = TASK_RESULT.CRITICAL_SUCCESS
        else if (value === 99)
        result = TASK_RESULT.AUTOFAIL
        else if (value === 100)
        result = TASK_RESULT.AUTOSUCCESS
        else if(value > 66)
          result = TASK_RESULT.SUCCESS_TWO
        else if(value > 33)
          result = TASK_RESULT.SUCCESS_ONE
        else
          result = TASK_RESULT.SUCCESS
      }
      else {                  // failure results
        if(value % 11 === 0 && value !== 99)
          result = TASK_RESULT.CRITICAL_FAILURE
        else if (value === 99)
          result = TASK_RESULT.AUTOFAIL
        else if (value === 100)
          result = TASK_RESULT.AUTOSUCCESS
        else if(value < 33)
          result = TASK_RESULT.FAILURE_TWO
        else if(value < 66)
          result = TASK_RESULT.FAILURE_ONE
        else
          result = TASK_RESULT.FAILURE
      }

      return result
}

/**
 * Localize a title string
 */
export class Localizer{
    constructor (title){
        this._title = title
    }

    get title() { 
        return game.i18n.localize(this._title); }
}

/**
 * TaskRoll holds all of the intermediate and calculated values for a single roll.
 */
export class TaskRoll {
  constructor(taskName, baseValue, rangedFray) {
    this._taskName = taskName
    this._baseValue = rangedFray ? baseValue/2 : baseValue ? parseInt(baseValue) : 0
    this._modifierValue = null
    this._modifiers = []
    this._roll = null
    this._result = null
  }


  /**
   * The name of the task (usually the name of the skill, but could be psi
   * slight or reputation network.
   * @type {string}
   */
  get taskName() {
    return this._taskName
  }


  /**
   * The base value of the roll. This is unmodified value to roll again,
   * that will (potentially) have modifiers applied to it.
   * @type {Number}
   */
  get baseValue() {
    return parseInt(this._baseValue)
  }


  /**
   * The list of modifiers that potentially affect this roll.
   * @type TaskRollModifier[]
   */
  get modifiers() {
    return this._modifiers
  }

  /**
   * The Foundry Roll object that did the dice roll. Also needed to post
   * the dice results back to the chat log.
   * FIXME - Not sure that I like this. It might make more sense to have the 
   * roll object be external and passed in when the task is resolved.
   */
  get roll() {
    return this._roll
  }


  /**
   * Add a modifier to this roll.
   * @param {TaskRollModifier} modifer
   */
  addModifier(modifier) {
    this.modifiers.push(modifier)
  }

  /**
   * Keeps only the modifiers a test allows, such as suppressive fire's range and wounds.
   * @param {Function} keep - keep(modifier) for those that stay
   * @returns {void}
   */
  keepModifiers(keep) {
    this._modifiers = this.modifiers.filter(keep)
  }

  /**
   * Calculates the total value of all modifiers.
   * @type {Number}
   */
  get modifierValue() {
    let mods = this.modifiers.map((mod) => mod.value)
      .reduce((sum, value) => { return sum + value }, 0)
    
    return mods
  }


  /**
   * Retrieves the combined target number, taking into account the
   * base value and all roll modifiers.
   * @type {Number}
   */
  get totalTargetNumber() {
    let totalTarget = this.baseValue + this.modifierValue

    return totalTarget
  }


  /**
   * The result of the die roll, unmodified.
   * @type {Number}
   */
  get diceRollValue() {
    return this._rollValue
  }


  /**
   * The numerical value of the dice roll. One of the TASK_RESULT constants.
   * @type {Number}
   */
  get result() {
    return this._result
  }


  /**
   * Do the actual die roll and compare to the base value and modifiers
   */
  async performRoll() {
    this._roll = new Roll('d100')
    let result = await this._roll.evaluate()

    this._rollValue = parseInt(this._roll.total)
    this._calculateResult()
  }


  /**
   * Sets the result whatever the dice say.
   * @param {Number} result - The result tier
   */
  forceResult(result) {
    this._result = result
  }


  /**
   * Figure out the result of the roll, compared to the target number
   */
  _calculateResult() {

    let target = this.totalTargetNumber
    let value = this.diceRollValue

    let result = rollCalc(value, target)

    this._result = result
  }


  /**
   * Format all of the output data so the output partial understands it.
   */
  outputData(options, actorWhole, pool, rollItem, rolledFrom, systemOptions) {
    let data = {}
    
    let resultText = (getTaskResultText() ?? TASK_RESULT_TEXT)[this._result]

    data.userID = game.user._id
    data.actor = actorWhole
    data.rolledFrom = rolledFrom
    data.options = options

    data.pools = pool

    data.rollResult = this.diceRollValue
    data.rollMode = options ? setRollVisibility(options.rollMode) : false
    data.resultClass = resultText.class
    data.resultText = resultText.text

    data.taskName = this.taskName
    data.targetNumber = this.totalTargetNumber
    data.taskValue = this.baseValue
    data.modValue = this.modifierValue

    data.itemdata = rollItem

    data.activePushEffects = []
    if (rolledFrom === "psiSleight" && actorWhole) {
      const additionalSystems = actorWhole.system?.additionalSystems
      const autoPush = additionalSystems?.autoPushSelection
      if (additionalSystems?.psiGammaBoosted && autoPush && autoPush !== "none") {
        data.activePushEffects.push({ label: game.i18n.localize("ep2e.roll.dialog.push." + autoPush), isAuto: true })
      }
      if (options?.push) {
        data.activePushEffects.push({ label: game.i18n.localize("ep2e.roll.dialog.push." + options.push), isAuto: false })
      }
    }

    data.modifiers = []
    if(this.modifiers.length > 0) {
      for(let mod of this.modifiers) {
        if(mod.value !== 0)
          data.modifiers.push({text: mod.text, value: mod.formattedValue, comment: mod.comment, mention: mod.mention})
      }
    }

    return data
  }
}

/**
 * A single value that can modify the target number of a roll. This is used in both
 * calculating the final result, and displaying the results to the user.
 */
export class TaskRollModifier {
  constructor(text, value, comment, mention) {
    this._text = text
    this._value = value
    this._comment = comment
    this._mention = mention
  }

  /**
   * A sleight's name as the card shows it, each reader seeing it as they may know it.
   * @type {String|undefined}
   */
  get mention() {
    return this._mention
  }

  /**
   * Text of the modifier. This is what will get displayed in the chat window.
   * @type {string}
   */
  get text() {
    return this._text
  }


  /**
   * The numerical value of the modifier.
   * @type {Number}
   */
  get value() {
    return this._value
  }

  /**
   * Any special comments like a modifier to another roll or increased damage
   * @type {String}
   */
  get comment() {
    return this._comment
  }

  /**
   * The value of the modifier, formatted to a string, with a + character
   * prepended if the value is positive.
   * @type {string}
   */
  get formattedValue() {
    let pre = (this.value > 0) ? '+' : ''
    return `${pre}${this.value}`
  }


  toString() {
    return `${this.text} = ${this.value}`
  }
}


// Reads the same base skill/aptitude value the sheet would set as data-rollvalue, but off an
// arbitrary actorSystem/items pair.
export function resolveSkillRollValue(actorSystem, items, dataset, rolledFrom) {
    const registered = getRollSource(rolledFrom)?.skillRoll?.(actorSystem, items, dataset);
    if (registered?.rollvalue !== undefined && registered?.rollvalue !== null) return registered.rollvalue;

    if (rolledFrom === "rangedWeapon") return actorSystem.skillsVig?.guns?.roll;
    if (rolledFrom === "ccWeapon") return actorSystem.skillsVig?.melee?.roll;
    if (rolledFrom === "psiSleight") return actorSystem.skillsMox?.psi?.roll;

    // Know-/Special-Skill items: data-key is the item's name. Checked before the aptitude branch
    // below, since these items also carry a data-apttype (skills-tab.html) that would otherwise
    // wrongly match there. Computed directly (EPactorSheet.js's getData formula) instead of trusting
    // item.roll, since that's only correct after a live sheet render - a clone never gets one.
    const skillItem = items.find(i =>
        (i.type === "knowSkill" || i.type === "specialSkill") && i.name === dataset.key);
    if (skillItem) {
        const aptValue = actorSystem.aptitudes?.[skillItem.system.aptitude]?.value ?? 0;
        const raw = Number(skillItem.system.value) + aptValue;
        return raw < 100 ? raw : 100;
    }

    // Aptitude checks (health-bar.html): data-apttype is the short key, e.g. "cog".
    if (dataset.apttype && actorSystem.aptitudes?.[dataset.apttype]) {
        return actorSystem.aptitudes[dataset.apttype].roll;
    }

    for (const group of ["skillsIns", "skillsVig", "skillsMox"]) {
        const skill = actorSystem[group]?.[dataset.key];
        if (skill?.roll !== undefined) return skill.roll;
    }

    return null;
}

// A dialog holding several checks, and how wide each of its columns is.
const SIDE_BY_SIDE_DIALOG_TEMPLATE = "systems/eclipsephase/templates/chat/side-by-side-dialog.html";
const SIDE_BY_SIDE_COLUMN_WIDTH = 300;

/**
 * Performs a roll against any given skill or aptitude. Prints it's result
 * into the chat for further usage.
 * @param {Object} dataset - The dataset object that contains all the necessary information for the roll. It is derived from the html element that was clicked to trigger the roll
 * @param {Object} actorModel - The actor's system object that the roll is being performed from
 * @param {Object} actorWhole - The actor object that the roll is being performed from
 * @param {Object} systemOptions - askForOptions/optionsSettings the dialog was opened with
 * @param {Object} weaponSelected - The weapon object that is being used for the roll (This is important for attack rolls (melee/guns) only)
 * @param {string} rolledFrom - The source of the roll (rangedWeapon, ccWeapon, psi, etc.)
 * @returns 
 */

export async function RollCheck(dataset, actorModel, actorWhole, systemOptions, weaponSelected, rolledFrom) {
    const prepared = await prepareRollCheck(dataset, actorModel, actorWhole, weaponSelected, rolledFrom)
    if (!prepared) return
    const values = systemOptions?.skipDialog
        ? { cancelled: false, ...systemOptions.presetOptions }
        : await showOptionsDialog(prepared.roll, prepared.roll.type, prepared.specName, prepared.pool, actorWhole, weaponSelected ? weaponSelected.weaponTraits : null, rolledFrom, dataset, prepared.rollContext)
    if (values.cancelled) return
    return finishRollCheck(prepared, values, systemOptions)
}

/**
 * Several checks asked for in one dialog, side by side: each column is the roll dialog that check
 * opens alone, without its own roll mode; below them is what they share - one roll mode and any
 * further fields the caller adds. Then each check is rolled with its column's values, the shared
 * fields and the shared roll mode, one after the other.
 * @param {Object[]} checks - Per check: dataset, actorModel, actorWhole, rolledFrom, and optionally
 *   weaponSelected and heading (the column's title)
 * @param {Object} [options] - title of the dialog; shared: content (HTML) and read(root) for further
 *   shared fields, noBlind to offer no blind roll; systemOptions as RollCheck takes them
 * @returns {Promise<Object|null>} results (each check's RollCheck result, in order), rollMode and
 *   shared (what read returned), or null when cancelled or a check is refused
 */
export async function rollChecksSideBySide(checks, { title = "", shared = {}, systemOptions = {} } = {}) {
    const prepared = [];
    for (const check of checks) {
        const entry = await prepareRollCheck(check.dataset, check.actorModel, check.actorWhole, check.weaponSelected ?? null, check.rolledFrom);
        if (!entry) return null;
        prepared.push(entry);
    }
    const columns = [];
    for (const [index, entry] of prepared.entries()) {
        const traits = entry.weaponSelected ? entry.weaponSelected.weaponTraits : null;
        const content = await renderOptionsContent(entry.roll, entry.roll.type, entry.specName, entry.pool, entry.actorWhole, traits, entry.rolledFrom, entry.dataset, entry.rollContext, { noRollMode: true });
        // A dialog template is a form of its own. As a column it must not stay one: Enter would send
        // it the browser's way, reloading the page with its fields in the address.
        columns.push({ heading: checks[index].heading ?? "", content: content.replace(/<\/?form\b[^>]*>/gi, "") });
    }
    const content = await foundry.applications.handlebars.renderTemplate(SIDE_BY_SIDE_DIALOG_TEMPLATE, { columns, shared: shared.content ?? "", noBlind: shared.noBlind === true });
    const read = form => {
        const parts = Array.from(form.querySelectorAll(".ep-dialog-column"));
        const sharedRoot = form.querySelector(".ep-dialog-shared");
        return {
            values: prepared.map((entry, index) => readDialogValues(parts[index], entry.roll.names)),
            rollMode: readDialogValues(sharedRoot, ["rollMode"]).rollMode,
            shared: shared.read ? shared.read(sharedRoot) : {}
        };
    };
    const answer = await foundry.applications.api.DialogV2.wait({
        window: { title },
        classes: ["ep2e-primary-right", "ep-dialog-side-by-side"],
        content,
        buttons: [
            { action: "roll", label: game.i18n.localize("ep2e.roll.dialog.button.roll"), default: true, callback: (event, button) => read(button.form) },
            { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => ({ cancelled: true }) }
        ],
        modal: true,
        rejectClose: false,
        render: (event, dialog) => {
            for (const part of dialog.element?.querySelectorAll(".ep-dialog-column") ?? []) wireOptionsDialog(part, dialog, false);
        },
        position: { width: columns.length * SIDE_BY_SIDE_COLUMN_WIDTH }
    });
    if (!answer || answer.cancelled) return null;
    const results = [];
    for (const [index, entry] of prepared.entries()) {
        results.push(await finishRollCheck(entry, { ...(answer.shared ?? {}), cancelled: false, ...answer.values[index], rollMode: answer.rollMode }, systemOptions));
    }
    return { results, rollMode: answer.rollMode, shared: answer.shared ?? {} };
}

/**
 * Everything a check needs before its dialog: what is rolled, whether anything refuses it, and the
 * pools it may draw on. Nothing is rolled or spent yet.
 * @param {Object} dataset - What is rolled, as a sheet button gives it
 * @param {Object} actorModel - The actor's system data
 * @param {Actor} actorWhole - The actor
 * @param {Object|null} weaponSelected - The weapon, when one is used
 * @param {String} rolledFrom - Where the roll comes from
 * @returns {Promise<Object|null>} The prepared check, or null when it is refused
 */
async function prepareRollCheck(dataset, actorModel, actorWhole, weaponSelected, rolledFrom) {
    const specName = dataset.specname || "";
    const roll = await defineRoll(dataset, actorWhole, rolledFrom)

    // Brain/nervous-system rules, plus Psi's jamming block
    if (roll.type === "psi" && dataset.itemid) {
        const sleightItem = actorWhole.items.get(dataset.itemid);
        const strainFamily = sleightItem?.system?.strainFamily ?? "psi";
        const substrate = strainSubstrate(actorWhole, strainFamily);
        if (substrate.blocked) {
            ui.notifications.warn(game.i18n.localize(substrate.reasonKey));
            return;
        }
    }

    const rollContext = {
        dataset, actor: actorWhole, actorModel, rolledFrom, roll, weapon: weaponSelected ?? null,
        rollType: roll.type, sections: [], cancelReason: null,
        options: null, task: null, pool: null, modifiers: [], ignoresModifiers: false, itemData: null, flags: { ...(dataset.contextFlags ?? {}) },
        outputData: null, message: null, blind: false, rollMode: null
    }

    const blocked = rollBlockReason(actorWhole, roll.type, rollBlockContext(dataset, rolledFrom))
    if (blocked) {
        ui.notifications.warn(blocked)
        return
    }

    if (Hooks.call("eclipsephase.preRollDialog", rollContext) === false) {
        if (rollContext.cancelReason) ui.notifications.warn(game.i18n.localize(rollContext.cancelReason))
        return
    }

    const pool = dataset.egoFlexFor
        ? { ...POOL_SUM.FLX, flexPoolValue: pools.egoFlexLeft(actorWhole, dataset.egoFlexFor), egoFlexFor: dataset.egoFlexFor }
        : await poolCalc(actorWhole.type, actorModel, dataset.apttype, dataset.pooltype, roll.type, rolledFrom)
    rollContext.pool = pool
    return { dataset, actorModel, actorWhole, weaponSelected, rolledFrom, roll, rollContext, pool, specName }
}

/**
 * Rolls a prepared check with the values its dialog was answered with, and posts its card.
 * @param {Object} prepared - What prepareRollCheck returned
 * @param {Object} values - The dialog's values
 * @param {Object} [systemOptions] - As RollCheck takes them
 * @returns {Promise<Object|undefined>} What posting the card returned, as RollCheck does
 */
async function finishRollCheck(prepared, values, systemOptions) {
    const { dataset, actorModel, actorWhole, weaponSelected, rolledFrom, roll, rollContext, pool } = prepared
    let options = {}

    if (roll.type === "psi" && await psi.startTouch(rollContext, values))
        return

    for (let entry in values){
        options[entry] = values[entry] || false
    }

    const doseChoices = chosenRollOptions([...doseRollOptions(actorWhole, dataset), ...wareRollOptions(actorWhole, dataset), ...sleightRollOptions(actorWhole, dataset), ...traitRollOptions(actorWhole, dataset)], values)
    options.doseChoices = await Promise.all(doseChoices.map(async entry => ({ ...entry, value: await optionValue(entry.option) })))

    // A caller may pre-compute the favor difficulty and lock the dropdown (general-modifiers.html
    // renders it disabled). The value is force-applied here too since favorDifficultyModifier can
    // legitimately be 0 (Moderate), which the `|| false` fallback above would otherwise wipe.
    if (dataset.favorDifficultyLocked) {
        options.favorMod = Number(dataset.favorDifficultyModifier) || 0;
    }

    if (rolledFrom === "rangedWeapon" && await refuseWithoutAmmo(actorWhole, weaponSelected, options.attackMode)) return

    if (options.attackMode === "suppressive") options.usePool = ""

    let numberOfTargets = 1
    if(options.numberOfTargets) numberOfTargets = parseInt(options.numberOfTargets);

    // Several melee targets are separate attacks (Core p.205): each is rolled on its own, at its own
    // target, and a pool point chosen before the roll is spent on each of them in turn - one per
    // test (Core p.35) - for as long as the pool lasts; the attacks after that roll without it.
    const chosen = chosenTargets(options)
    let rollResult

    for(let repitition = 1; repitition <= numberOfTargets; repitition++){

        let task = new TaskRoll(`${dataset.name}`, dataset.rollvalue, options.rangedFray)

        if (numberOfTargets > 1) {
            rollContext.flags = foundry.utils.deepClone(dataset.contextFlags ?? {})
            options.preTargets = chosen[repitition - 1] ?? false
        }

        // A blinded attacker first perceives the target with another sense; failing that, a straight
        // 50% misses outright - the shot is still fired.
        if (blindAttacker(actorWhole, rolledFrom, weaponSelected, options)) {
            const perceived = await rollBlindPerceive(actorWhole)
            if (perceived === null) return
            if (!perceived && await rollBlindAttack(actorWhole, weaponSelected?.weaponName ?? dataset.name, rollVisibility(options, dataset, actorWhole))) {
                if (rolledFrom === "rangedWeapon") await spendAmmo(actorWhole, weaponSelected, options.attackMode)
                continue
            }
        }

        let activePoolChoice = options.usePool;
        const activePool = pool;

        if (activePoolChoice && repitition > 1 && !poolLeft(activePoolChoice, activePool)) activePoolChoice = ""

        if (activePoolChoice) {

            let updatedPools = await pools.update(activePoolChoice, activePool, task, actorWhole)

            if (!updatedPools) {
                activePoolChoice = ""
            }
            else if (activePool.flexPoolValue) {
                activePool["skillPoolValue"] = updatedPools.skillPoolValue
                activePool["flexPoolValue"] = updatedPools.flexPoolValue
            }
            else {
                activePool["skillPoolValue"] = updatedPools.skillPoolValue
            }
        }

        if(psi.raisesInfection(roll.type, rolledFrom) && options.push && psi.exsurgentPush(actorWhole) && !await psi.spendExsurgentPush(actorWhole))
            options.push = false

        if(psi.raisesInfection(roll.type, rolledFrom) && psi.catchesInfection(actorWhole))
            options.totalInfection = await psi.infectionUpdate(actorWhole, options)

        const ignoresModifiers = activePoolChoice === "poolIgnore" || activePoolChoice === "flexIgnore"
        if(!ignoresModifiers)
            addTaskModifiers(actorWhole, actorModel, options, task, roll.type, rolledFrom, weaponSelected, rollScope(dataset, rolledFrom))

        rollContext.options = options
        rollContext.task = task
        rollContext.pool = activePool
        rollContext.modifiers = []
        rollContext.ignoresModifiers = ignoresModifiers
        Hooks.callAll("eclipsephase.preRoll", rollContext)
        for(const modifier of ignoresModifiers ? [] : rollContext.modifiers){
            if(modifier instanceof TaskRollModifier) task.addModifier(modifier)
            else if(modifier?.text) task.addModifier(new TaskRollModifier(modifier.text, modifier.value, modifier.comment))
        }
        if (options.attackMode === "suppressive") task.keepModifiers(modifier => modifier.underSuppression === true)

        await task.performRoll()
        if(rollContext.forcedResult != null) task.forceResult(rollContext.forcedResult)

        let itemData = {}
        if(weaponSelected)
            itemData = weaponSelected
        else if(roll.sleight)
            itemData = roll.sleight

        if(rollContext.itemData) itemData = foundry.utils.mergeObject(itemData, rollContext.itemData, {inplace: false})

        let outputData = task.outputData(options, actorWhole, activePool, itemData, rolledFrom, systemOptions)

        outputData.skillKey = roll.type
        if (roll.type === "psi") outputData.infectionLabel = getStrainFamily(psi.actorStrainFamily(actorWhole)).labels?.infection ?? null
        if (psi.raisesInfection(roll.type, rolledFrom) && psi.catchesInfection(actorWhole)) outputData.infectionImmuneNote = psi.immunityRiseKey(actorWhole)
        if (roll.type === "psi") outputData.exsurgent = psi.isExsurgent(actorWhole)
        outputData.alternatives = await pools.outcomeAlternatives(outputData, activePool, systemOptions, actorWhole)
        if(rollContext.forcedResult != null) outputData.alternatives.options = {swap: false, upgrade: false, mitigate: false}
        outputData.rollContext = buildRollContext(outputData, actorWhole, options, itemData)
        if(Object.keys(rollContext.flags).length) Object.assign(outputData.rollContext, rollContext.flags)
        let diceRoll = task.roll
        let actingPerson = actorWhole.name

        if(roll.type === "muse" && actorModel.muse.name)
            actingPerson = actorModel.muse.name + " " + game.i18n.localize("ep2e.muse.bracketsMuse")
        else if(roll.type === "muse" && !actorModel.muse.name)
            actingPerson = game.i18n.localize("ep2e.muse.museOf") + " " + actorWhole.name

        const { blind, recipientList } = rollVisibility(options, dataset, actorWhole)

        if(rolledFrom === "rangedWeapon")
        await spendAmmo(actorWhole, weaponSelected, options.attackMode)
        else if (rolledFrom === "grenade")
        await spendGrenade(actorWhole, weaponSelected)

        rollResult = await rollToChat(dataset, outputData, TASK_RESULT_TEMPLATE, diceRoll, actingPerson, recipientList, blind)

        rollContext.outputData = outputData
        rollContext.message = rollResult?.chatMessage ?? null
        rollContext.blind = blind
        rollContext.rollMode = options.rollMode
        Hooks.callAll("eclipsephase.postRoll", rollContext)


        if ((!outputData.alternatives.options.available || outputData.infectionImmuneNote) && psi.raisesInfection(outputData.skillKey, rolledFrom) && psi.catchesInfection(actorWhole) && activePoolChoice != "ignoreInfection")
            await psi.rollPsiEffect(actorWhole, game.user._id, options.push, systemOptions, undefined, options.rollMode)
    }

    return rollResult;
}

/**
 * Who sees a roll's card: as the dialog's roll mode says, unless the caller set its visibility.
 * @param {Object} options - The dialog's values
 * @param {Object} dataset - The roll's dataset
 * @param {Actor} actor - The rolling actor; a private roll also reaches its player owners
 * @returns {Object} blind and recipientList (user ids, empty for public)
 */
function rollVisibility(options, dataset, actor) {
    if (dataset.visibility) return { blind: dataset.visibility.blind === true, recipientList: [...(dataset.visibility.whisper ?? [])] }
    return { blind: options.rollMode === "blind", recipientList: prepareRecipients(options.rollMode, actor) }
}

/**
 * Generic dialog presenter
 * @param {string} template - Path to the html template for this dialog
 * @param {string} title - What to display in the title bar
 * @param {string[]} names - List of element ids to get values from
 * @param {string} specName - The name of the specialization (if any. Default: null)
 * @param {Object} pool - The pool object to display pool usage options in the dialog
 * @param {string} actorType - The type of actor this is (character, npc, goon)
 * @param {Object} traits - The traits object to display special effects in the dialog
 * @param {string} rolledFrom - The source of the roll (rangedWeapon, ccWeapon, psi, etc.)
 * @returns {Promise<Object>} - The values of the form when submitted
 */
async function showOptionsDialog(rollData, rollType, specName, pool, actorWhole, traits, rolledFrom, dataset, rollContext) {
const content = await renderOptionsContent(rollData, rollType, specName, pool, actorWhole, traits, rolledFrom, dataset, rollContext);
const extractFormValues = form => readDialogValues(form, rollData.names);

const cancelButton = new Localizer("ep2e.roll.dialog.button.cancel");
const rollButton = new Localizer("ep2e.roll.dialog.button.roll");
const picking = attackPicking(rollContext);
const cancel = { action: "cancel", label: cancelButton.title, callback: () => ({ cancelled: true }) };
const buttons = picking
    ? [
        { action: "pickTargets", label: game.i18n.localize("ep2e.roll.dialog.ranged.attacker.pickTargets"), default: true, callback: (event, button) => extractFormValues(button.form) },
        { action: "roll", label: game.i18n.localize("ep2e.roll.dialog.button.rollWithoutTargets"), callback: (event, button) => ({ ...extractFormValues(button.form), preTargets: false }) },
        cancel
    ]
    : [
        { action: "roll", label: rollButton.title, default: true, callback: (event, button) => extractFormValues(button.form) },
        cancel
    ];

const narrow = (rollData.templateSize?.width ?? 0) < 400
const result = await foundry.applications.api.DialogV2.wait({
    window: { title: rollData.title },
    classes: picking && narrow ? ["ep2e-primary-right", "ep2e-primary-below"] : ["ep2e-primary-right"],
    content,
    buttons,
    modal: true,
    rejectClose: false,
    render: (event, dialog) => {
        if (dialog.element) wireOptionsDialog(dialog.element, dialog, picking);
    },
    ...(rollData.templateSize?.width ? { position: { width: rollData.templateSize.width } } : {}),
    ...(rollData.templateSize && !rollData.templateSize.width ? rollData.templateSize : {})
});

return result ?? { cancelled: true };
}

/**
 * A roll dialog's content: the template of what is rolled with its pools, modifiers and the options
 * of doses, ware and sleights, whose fields are added to the names the dialog is read by.
 * @param {Object} rollData - What defineRoll returned
 * @param {String} rollType - The roll's key
 * @param {String} specName - The specialization's name, if any
 * @param {Object} pool - The pools the roll may draw on
 * @param {Actor} actorWhole - The actor
 * @param {Object|null} traits - The weapon's traits, if any
 * @param {String} rolledFrom - Where the roll comes from
 * @param {Object} dataset - What is rolled
 * @param {Object} rollContext - The roll context
 * @param {Object} [extra] - Further template data, e.g. noRollMode to leave the roll mode out
 * @returns {Promise<String>} The HTML
 */
async function renderOptionsContent(rollData, rollType, specName, pool, actorWhole, traits, rolledFrom, dataset, rollContext, extra = {}) {
let specialEffects;
const actorType = actorWhole.type;

if (traits) {
    specialEffects = Object.keys(traits.confirmationEffects).length;
}

const poolOptions = applicablePoolOptions({rollType, rolledFrom, actor: actorWhole});
const doseOptions = tickableRollOptions(doseRollOptions(actorWhole, dataset));
const wareOptions = tickableRollOptions(wareRollOptions(actorWhole, dataset));
const offeredSleights = tickableRollOptions(sleightRollOptions(actorWhole, dataset));
const sleightOptions = offeredSleights.filter(entry => !entry.foreign);
const foreignOptions = offeredSleights.filter(entry => entry.foreign);
const traitOptions = tickableRollOptions(traitRollOptions(actorWhole, dataset));
rollData.names.push(...doseOptions.map(entry => entry.field), ...wareOptions.map(entry => entry.field), ...offeredSleights.map(entry => entry.field), ...traitOptions.map(entry => entry.field));

const attackModes = firingAttackModes(rollContext?.weapon);
const content = await foundry.applications.handlebars.renderTemplate(rollData.template, {
    attackModes,
    singleAttackMode: attackModes.length === 1,
    specName,
    pool,
    actorWhole,
    actorType,
    rollType,
    traits,
    specialEffects,
    rolledFrom,
    rollData,
    dataset,
    poolOptions,
    doseOptions,
    wareOptions,
    sleightOptions,
    foreignOptions,
    traitOptions,
    rollContext,
    sightBlind: isUnder(actorWhole, "blinded"),
    infectionImmuneNote: psi.raisesInfection(rollType, rolledFrom) && psi.catchesInfection(actorWhole) ? psi.immunityRiseKey(actorWhole) : null,
    psiInfection: psi.raisesInfection(rollType, rolledFrom),
    exsurgentPush: psi.raisesInfection(rollType, rolledFrom) ? psi.exsurgentPush(actorWhole) : null,
    ...extra
});
return content;
}

/**
 * Reads a roll dialog's fields by their names, from the whole form or from one part of it - a
 * column of a dialog holding several checks.
 * @param {HTMLElement} root - The form, or the part to read
 * @param {String[]} names - The field names
 * @returns {Object} name to value: a checkbox's state, a radio group's choice, any other field's value; null for a missing field
 */
export function readDialogValues(root, names) {
    const values = {};
    for (const name of names) {
        const fields = Array.from(root?.querySelectorAll?.(`[name="${name}"]`) ?? []);
        if (!fields.length) values[name] = null;
        else if (fields[0].type === "radio") values[name] = fields.find(field => field.checked)?.value ?? "";
        else if (fields[0].type === "checkbox") values[name] = fields[0].checked;
        else values[name] = fields[0].value;
    }
    return values;
}

/**
 * Wires a roll dialog's fields that act on each other: the targets picked before the roll,
 * suppressive fire and a throw's trigger.
 * @param {HTMLElement} root - The dialog, or one column of it
 * @param {Object} dialog - The dialog
 * @param {Boolean} picking - Whether the attack picks its targets
 * @returns {void}
 */
function wireOptionsDialog(root, dialog, picking) {
    wirePreRollTargets(root, dialog, picking);
    wireSuppressiveFields(root);
    wireTriggerFields(root);
    wireExsurgentPush(root);
}

/**
 * Lets an exsurgent's push and a pool option exclude each other: each spends a pool point, and a
 * test takes only one (Core p.35). Choosing one greys out the other until it is unchosen.
 * @param {HTMLElement} root - The dialog's element, or one column of it
 * @returns {void}
 */
export function wireExsurgentPush(root) {
    const push = root?.querySelector?.('select[name="push"].ep-exsurgent-push')
    const pool = root?.querySelector?.('select[name="usePool"]')
    if (!push || !pool || push.disabled || pool.disabled) return
    const sync = () => {
        pool.disabled = !!push.value
        push.disabled = !!pool.value
    }
    push.addEventListener("change", sync)
    pool.addEventListener("change", sync)
    sync()
}

/**
 * Greys out the throw dialog's fields that belong to another trigger than the one chosen: the
 * timer's span, the proximity sensor's reach. A timer is set in rounds during a combat - named, with
 * nothing to choose - and in seconds or minutes outside one.
 * @param {HTMLElement} root - The dialog's element
 * @returns {void}
 */
export function wireTriggerFields(root) {
    const trigger = root?.querySelector?.('select[name="trigger"]')
    if (!trigger) return
    const groups = Array.from(root.querySelectorAll(".ep-trigger-field"))
    const unit = root.querySelector('select[name="timerUnit"]')
    if (unit) {
        const fighting = !!game.combat?.started
        for (const option of unit.options) option.hidden = fighting ? option.value !== "rounds" : option.value === "rounds"
        unit.value = fighting ? "rounds" : "seconds"
        unit.hidden = fighting
        if (fighting) {
            const word = document.createElement("label")
            word.className = "resource-label"
            word.textContent = game.i18n.localize("ep2e.roll.dialog.throw.unit.rounds")
            unit.after(word)
        }
    }
    const sync = () => {
        for (const group of groups) {
            const off = group.dataset.trigger !== trigger.value
            group.classList.toggle("ep-field-suppressed", off)
            for (const field of group.querySelectorAll("input, select")) field.disabled = off
        }
    }
    trigger.addEventListener("change", sync)
    sync()
}

/**
 * Marks the modifiers added since a point as those suppressive fire keeps: it takes no modifiers
 * but range and wounds (Core p.207).
 * @param {TaskRoll} task - The roll
 * @param {Number} from - How many modifiers it had before them
 * @returns {void}
 */
function markUnderSuppression(task, from) {
    for (const modifier of task.modifiers.slice(from)) modifier.underSuppression = true
}

// The attack dialog's fields that still count under suppressive fire: the mode, the distance, what
// the damage depends on, and how the roll is shown. Every other field is a modifier the fire ignores
// (Core p.207) - a pool point before the roll included, so none is spent; one spent on the card still counts.
const SUPPRESSIVE_FIELDS = new Set(["attackMode", "range", "vacuum", "biomorphTarget", "ammoEffect", "rollMode", "preTargets", "measuredRanges", "placedArea"]);

/**
 * Greys out the attack dialog's modifiers while suppressive fire is chosen, as its roll ignores them,
 * and aiming on anything but a single shot (Core p.205).
 * Fields the dialog shows disabled anyway stay so, and a locked one stays greyed.
 * @param {HTMLElement} root - The dialog's element
 * @returns {void}
 */
export function wireSuppressiveFields(root) {
    const mode = root?.querySelector?.('select[name="attackMode"]')
    if (!mode?.form) return
    const fields = Array.from(mode.form.elements).filter(field => field.name && field.type !== "hidden" && field.tagName !== "BUTTON" && !SUPPRESSIVE_FIELDS.has(field.name) && !field.disabled)
    const sync = () => {
        const suppressive = mode.value === "suppressive"
        for (const field of fields) {
            field.disabled = suppressive
            field.closest(".form-group")?.classList.toggle("ep-field-suppressed", suppressive || field.classList.contains("ep-locked-select"))
        }
        const aim = mode.form.elements.aim
        if (aim) {
            const noAim = mode.value !== "single"
            aim.disabled = noAim
            if (noAim) aim.value = "none"
            aim.closest(".form-group")?.classList.toggle("ep-field-suppressed", noAim)
        }
    }
    mode.addEventListener("change", sync)
    sync()
}

/**
 * Whether the pool a pre-roll choice draws on still has a point to spend.
 * @param {String} choice - The dialog's pool choice, e.g. "pool" or "flexIgnore"
 * @param {Object} pool - The roll's pool, with skillPoolValue and flexPoolValue kept current
 * @returns {Boolean} True while a point is left
 */
function poolLeft(choice, pool) {
    const left = choice === "flex" || choice === "flexIgnore" ? pool.flexPoolValue : pool.skillPoolValue
    return Number(left) > 0
}

/**
 * Adds the modifier an attack mode brings, when it belongs to the given kind of attack.
 * @param {TaskRoll} task - The roll
 * @param {String} attackMode - The mode chosen in the dialog
 * @param {String} kind - "melee" or "ranged", where in the modifier list it is added
 * @returns {void}
 */
function addModeModifier(task, attackMode, kind) {
    const hit = ATTACK_MODES[attackMode]?.hit
    if (hit?.kind === kind) task.addModifier(new TaskRollModifier(hit.announce, hit.value, hit.addition))
}

/**
 * Creates all the modifiers for one roll based on the options selected
 * in the dialog before.
 * @param {Object} options - The options selected in the dialog
 * @param {String|null} scope - "body" or "mind" as rollScope reads the roll, null for neither
 */
function addTaskModifiers(actorWhole, actorModel, options, task, rollType, rolledFrom, weaponSelected, scope){
    let modValue
    let addition
    let announce
    let weaponTraits = weaponSelected ? weaponSelected.weaponTraits : null
    let wounds = 10*(parseInt(actorModel.physical.wounds) + modifierWithChi(actorModel.mods.woundMod, actorModel.mods.woundChiMod, actorModel.mods.psiMultiplier))*modifierValue(actorModel.mods.woundMultiplier)
    let trauma = 10*(parseInt(actorModel.mental.trauma) + modifierWithChi(actorModel.mods.traumaMod, actorModel.mods.traumaChiMod, actorModel.mods.psiMultiplier))

    if(options.rangedFray)
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.combat.ranged.fray', null, "Skill base value halved"))

    if(options.fullDefense)
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.combat.fullDefense', 30))

    const globalMod = modifierValue(options.globalMod)
    if(globalMod)
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.global', globalMod))

    if(options.useSpec === true)
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.specialization', 10))

    if(options.favorMod)
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.favor', modifierValue(options.favorMod)))

    const woundsFrom = task.modifiers.length
    if(wounds > 0 && rolledFrom !== "vehicleSkill")
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.woundModifier', -wounds))

    if(trauma > 0 && rolledFrom !== "vehicleSkill")
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.traumaModifier', -trauma))
    markUnderSuppression(task, woundsFrom)

    if(rollType === "psi"){
        const strainFamily = psi.actorStrainFamily(actorWhole)
        if(strainSubstrate(actorWhole, strainFamily).penalised)
            task.addModifier(new TaskRollModifier(getStrainFamily(strainFamily).mismatchKey, -30))
        for (const { name, modifier } of drugPsiPenalties(actorWhole))
            task.addModifier(new TaskRollModifier(name, modifier))
    }


    /* Encumberance (Armor) Malus */

    const additionalArmorMalusHere = actorModel.physical.additionalArmorMalus;
    const mainArmorMalusHere = actorModel.physical.mainArmorMalus;
    const armorSomMalusHere = actorModel.physical.armorSomMalus;

    // totalWeaponMalus/totalGearMalus are only ever set for characters (see EPactor.js's
    // _calculateHomebrewEncumberance, still character-only) - npc/goon leave them undefined,
    // so they need a fallback here to avoid poisoning the sum with NaN.
    const totalWeaponMalusHere = actorModel.physical.totalWeaponMalus || 0;
    const totalGearMalusHere = actorModel.physical.totalGearMalus || 0;

    // Encumbrance hinders physical actions only (Core p.214).
    if(scope === "body" && (additionalArmorMalusHere || mainArmorMalusHere || totalWeaponMalusHere || totalGearMalusHere || armorSomMalusHere)){
        task.addModifier(new TaskRollModifier('ep2e.roll.announce.encumberance', - additionalArmorMalusHere - mainArmorMalusHere - totalWeaponMalusHere - totalGearMalusHere - armorSomMalusHere))
    }

    /* Melee Roll */

    addModeModifier(task, options.attackMode, "melee")

    if (options.sizeDifference){
        let modCalc = 0
        if(rolledFrom === "ccWeapon"){
            modCalc += Number(options.sizeDifference != "none" ? options.sizeDifference : 0) + Number(weaponTraits.additionalEffects.reach ? weaponTraits.additionalEffects.reach.skillMod : 0);
        }
        else{
            modCalc += Number(options.sizeDifference != "none" ? options.sizeDifference : 0)
        }

        if(modCalc >30){
            modCalc = 30;
        }
        if(modCalc < -30){
            modCalc = -30;
        }

        
        if (modCalc != 0){
            modValue = modCalc;
            announce = "ep2e.roll.announce.combat.melee.sizeDifference";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
    }

    if (options.calledShot) {
        modValue = -10;
        addition = "ep2e.roll.announce.combat.calledShotAddition";
        announce = "ep2e.roll.announce.combat.calledShot";
        task.addModifier(new TaskRollModifier(announce, modValue, addition))
    }

    if (options.numberOfTargets>1) {
        modValue = 0 - (options.numberOfTargets-1)*20
        announce = "ep2e.roll.announce.combat.melee.multipleTargets";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    
    if (options.touchOnly) {
        modValue = +20;
        announce = "ep2e.roll.announce.combat.melee.touchOnly";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    /* Ranged Roll */

    if (rollType === "guns" && !options.smartlink) {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.smartLink";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    if (options.running) {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.running";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    if (options.superiorPosition) {
        modValue = 20
        announce = "ep2e.roll.announce.combat.ranged.superiorPosition";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    // A standing attacker has superior position against a prone target in melee (Core p.226).
    if (rolledFrom === "ccWeapon" && targetsUnder(options, "prone"))
        task.addModifier(new TaskRollModifier("ep2e.roll.announce.combat.melee.proneTarget", 20))
    if (options.inMelee) {
        if (weaponTraits?.automatedEffects?.long){
            modValue = -30
        }
        else{
            modValue = -10
        }
        announce = "ep2e.roll.announce.combat.ranged.inMelee";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (options.coverAttacker) {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.coverAttacker";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (options.aim === "quick") {
        modValue = 10
        announce = "ep2e.roll.announce.combat.ranged.aimQuick";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.aim === "long") {
        modValue = 30
        announce = "ep2e.roll.announce.combat.ranged.aimLong";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (options.size === "xs") {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.sizeXS";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.size === "s") {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.sizeS";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.size === "l") {
        modValue = 10
        announce = "ep2e.roll.announce.combat.ranged.sizeL";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.size === "xl") {
        modValue = 30
        announce = "ep2e.roll.announce.combat.ranged.sizeXL";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    const rangeFrom = task.modifiers.length
    // Shooting at a prone target counts as the dialog's prone defender, when every target picked lies.
    const prone = options.prone || (rolledFrom === "rangedWeapon" && targetsUnder(options, "prone"))
    const measured = (rolledFrom === "rangedWeapon" || rolledFrom === "grenade") && !weaponTraits?.automatedEffects?.steady?.value ? measuredDistances(options) : []
    if (measured.length) {
        const farthest = Math.max(...measured)
        const band = rangeBand(farthest, weaponRange(weaponSelected), weaponTraits?.automatedEffects)
        if (band.modifier) task.addModifier(new TaskRollModifier(game.i18n.format("ep2e.roll.announce.combat.ranged.measured", { band: game.i18n.localize(`ep2e.targeting.band.${band.band}`), distance: Math.round(farthest) }), band.modifier))
        if (prone && farthest >= 10) task.addModifier(new TaskRollModifier("ep2e.roll.announce.combat.ranged.proneAtRange", -10))
    }
    else if (options.range === "range" && prone) {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.rangeProne";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "beyond" && prone) {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.beyondProne";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "beyond+" && prone) {
        modValue = -40
        announce = "ep2e.roll.announce.combat.ranged.beyondPlusProne";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "range") {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.range";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "beyond") {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.beyond";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "beyond+") {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.beyondPlus";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.range === "pointBlank" || options.range === "pointBlank" && prone){
        if (!weaponTraits?.automatedEffects?.long){
            modValue = 10
            announce = "ep2e.roll.announce.combat.ranged.pointBlank";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
    }

    markUnderSuppression(task, rangeFrom)

    if (options.coverDefender === "minor") {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.defMinCover";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.coverDefender === "moderate") {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.defModCover";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.coverDefender === "major") {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.defMajCover";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (options.visualImpairment === "minor") {
        modValue = -10
        announce = "ep2e.roll.announce.combat.ranged.visImpMin";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.visualImpairment === "major") {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.visImpMaj";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    // A Blinded attacker's -30 comes with the condition already; blindness from the scene is chosen here.
    else if (options.visualImpairment === "blind" && !isUnder(actorWhole, "blinded")) {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.blind";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    else if (options.visualImpairment === "indirect" && options.ammoEffect != "ignoreIndirect") {
        modValue = -20
        announce = "ep2e.roll.announce.combat.ranged.indirect";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (options.hiddenDefender) {
        modValue = -30
        announce = "ep2e.roll.announce.combat.ranged.defHidden";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }

    addModeModifier(task, options.attackMode, "ranged")

    if (options.ammoEffect === "ammoSkillModifier"){
        modValue = 10
        announce = "ep2e.roll.announce.combat.ranged.ammoSkillModifier";
        task.addModifier(new TaskRollModifier(announce, modValue))
    }
    if (rolledFrom === "rangedWeapon"){
        if (!options.weaponFixated && weaponTraits.confirmationEffects.fixed){
            modValue = -20
            announce = "ep2e.roll.announce.combat.ranged.weaponFixated";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
    }

    /* Resleeving & Jamming */

    // A drone the ego jams rolls at -10, unless a Drone Rig takes that off; meanwhile whatever the
    // ego does with its own body is at -30.
    if (actorModel?.additionalSystems?.droneJam && !actorModel.additionalSystems.jamming?.ignorePenalty) {
        task.addModifier(new TaskRollModifier("ep2e.roll.announce.jamming.penalty", -10));
    }
    if (actorWhole?.flags?.eclipsephase?.jammedDrone && rolledFrom !== "integration") {
        task.addModifier(new TaskRollModifier("ep2e.roll.announce.jamming.ownBodyPenalty", -30));
    }

    if (actorModel?.additionalSystems?.sleeving?.integrationIssues !== undefined && rolledFrom !== "vehicleSkill"){
            modValue = actorModel.additionalSystems.sleeving.integrationIssues.value
            announce = actorModel.additionalSystems.sleeving.integrationIssues.title;
            task.addModifier(new TaskRollModifier(announce, modValue))
    }

    if (rolledFrom !== "vehicleSkill"){
        const exclude = replacedDrugs(options.doseChoices ?? [])
        for (const { label, modifier, comment, mention } of globalModifiers(actorWhole, { exclude }))
            task.addModifier(new TaskRollModifier(label, modifier, comment, mention))
        const scopeKey = scopeModKey(scope)
        if (scopeKey)
            for (const { label, modifier, comment, mention } of globalModifiers(actorWhole, { exclude, key: scopeKey }))
                task.addModifier(new TaskRollModifier(label, modifier, comment, mention))
        for (const { label, modifier } of conditionSkillModifiers(actorWhole, rollType))
            task.addModifier(new TaskRollModifier(label, modifier))
        for (const choice of options.doseChoices ?? [])
            task.addModifier(choice.name ? new TaskRollModifier(choice.name, choice.value, undefined, choice.mention) : new TaskRollModifier(choice.drug, choice.value, choice.option.label))
    }

    if (rolledFrom === "integration"){
        // For a real resleeve, check the newly sleeved Morph. For a jam, check the body actually
        // being jammed instead - activeMorph never changes during a jam.
        const jammedId = game.actors.get(actorWhole.flags?.eclipsephase?.jammedDrone)?.flags?.eclipsephase?.drone?.vehicle;
        const targetId = jammedId || actorModel.activeMorph;
        const targetBody = actorWhole.items.get(targetId);
        const targetType = targetBody
            ? (targetBody.type === "vehicle"
                ? (targetBody.system.chassisType === "animal" ? "bio" : "synth")
                : targetBody.system.type)
            : undefined;

        // Each Aversion trait (Biomorph/Synthmorph/Infomorph, I-III) writes to its own
        // sleeving.aversions.<bodyType> key, so multiple simultaneous Aversions can't collide into
        // one merged value (they used to all target the same sleeving.aversion.type/.value pair,
        // which "add"-mode string-concatenated the type into garbage like "bioinfosynth" - see the
        // v2.0 migration for the fix applied to already-placed copies of these traits).
        const aversionValue = targetType ? actorModel?.additionalSystems?.sleeving?.aversions?.[targetType] : undefined;
        if (aversionValue) {
            modValue = modifierValue(aversionValue)
            announce = "ep2e.roll.announce.sleeving.aversion";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
        if(options.exoticMorphology){
            modValue = modifierValue(actorModel.additionalSystems.sleeving.exotic)
            announce = "ep2e.roll.announce.sleeving.exoticMorphology";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
    }
    if (rolledFrom === "stressTest"){
        
        if(actorModel?.additionalSystems?.sleeving?.bodyDysmorphia !== undefined){
            modValue = actorModel.additionalSystems.sleeving.bodyDysmorphia;
            announce = "ep2e.roll.announce.sleeving.bodyDysmorphia";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
        if(actorModel?.additionalSystems?.sleeving?.morphingDisorder !== undefined){
            modValue = actorModel.additionalSystems.sleeving.morphingDisorder
            announce = "ep2e.roll.announce.sleeving.morphingDisorder";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }
        if(actorModel?.additionalSystems?.sleeving?.adaptability !== undefined){
            modValue = actorModel.additionalSystems.sleeving.adaptability
            announce = "ep2e.roll.announce.sleeving.adaptability";
            task.addModifier(new TaskRollModifier(announce, modValue))
        }

    }

}

/**
 * The rounds a ranged weapon has left after an attack in the given mode.
 * @param {Object} weaponSelected - What weaponPreparation returned
 * @param {String} attackMode - The mode chosen in the dialog
 * @returns {Number} The rounds left; negative when the weapon holds too few, NaN for a mode that fires none
 */
function ammoAfter(weaponSelected, attackMode) {
    const multiShot = Number(weaponSelected.weaponTraits.additionalEffects.multiShot ? weaponSelected.weaponTraits.additionalEffects.multiShot.number : 1)
    return weaponSelected.currentAmmo - ATTACK_MODES[attackMode]?.rounds * multiShot
}

/**
 * Refuses an attack the weapon holds too few rounds for, telling the user to reload.
 * @param {Actor} actorWhole - The attacker
 * @param {Object} weaponSelected - What weaponPreparation returned
 * @param {String} attackMode - The mode chosen in the dialog
 * @returns {Promise<Boolean>} True when the attack is refused
 */
async function refuseWithoutAmmo(actorWhole, weaponSelected, attackMode) {
    if (ammoAfter(weaponSelected, attackMode) >= 0) return false
    const content = await foundry.applications.handlebars.renderTemplate(WEAPON_DAMAGE_OUTPUT, {
        type: "reload",
        copy: "ep2e.roll.announce.combat.ranged.reloadNeeded",
        weaponName: weaponSelected.weaponName,
        ammoLoadedName: weaponSelected.weapon.system.ammoSelected.name
    })
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: actorWhole }), content, whisper: [game.user._id] })
    return true
}

/**
 * Takes the rounds an attack fires out of the weapon.
 * @param {Actor} actorWhole - The attacker
 * @param {Object} weaponSelected - What weaponPreparation returned
 * @param {String} attackMode - The mode chosen in the dialog
 * @returns {Promise<Item[]>} The updated weapon
 */
function spendAmmo(actorWhole, weaponSelected, attackMode) {
    return actorWhole.updateEmbeddedDocuments("Item", [{ _id: weaponSelected.weaponID, "system.ammoMin": ammoAfter(weaponSelected, attackMode) }])
}

/**
 * @param {Object} dataset - contains special data to manipulate the roll in a special way (e.g. render it in a specific way to the chat)
 * @param {Object} message - Provides all values to the html template
 * @param {Class} task - Result of the TaskRoll class 
 * @param {Array} recipientList - List of users to whisper the result to (empty if public)
 * @param {Boolean} blind - If the roll is blind or not (DsN suppresses the 3D dice animation for whoever triggers a blind roll, so it is forced on for GMs to keep it from looking broken)
 * @param {String} alias - Alias of the speaker
 * @param {String} htmlTemplate - Path to the html template to use for the chat message
 * @param {*} roll - The roll object (standard: Object. May be an array if multirolls are performed)
 * @param {String} rollType - The type of roll
 * @param {String} rollTitle - The title of the roll
 */
export async function rollToChat(dataset, message, htmlTemplate, roll, alias, recipientList, blind, rollType){
    const diceArray = []
    let specialRules = dataset ? dataset : false;
    const showTo = recipientList != null ? recipientList.length > 0 ? recipientList : null : null
    const hideDice = game.user.isGM ? false : blind
    if(roll){
        if(roll.length > 1){
             for(let array = 0; array < roll.length; array++){
                
                const diceBreakdown = breakdown(roll[array])

                diceBreakdown.rollType = rollType
                diceBreakdown.rollTitle = message.rollTitle
                diceBreakdown.total = roll[array].total
                diceBreakdown.rollNumber = array + 1
                diceArray.push(diceBreakdown)

                /* Rolls 3D dice if the module is enabled, otherwise plays the default sound */
                if (game.dice3d) {
                    game.dice3d.showForRoll(roll[array], game.user, true, showTo, hideDice)
                } else {
                    message.sound = CONFIG.sounds.dice
                }
            }
            message.diceArray = diceArray
        }
        else{
            
            const diceBreakdown = breakdown(roll)
            
            message.diceBreakdown = diceBreakdown
            
            /* Rolls 3D dice if the module is enabled, otherwise plays the default sound */
            if (game.dice3d) {
                await game.dice3d.showForRoll(roll, game.user, true, showTo, hideDice)
            } else {
                message.sound = CONFIG.sounds.dice
            }
        }
        message.formula = roll.length > 1 ? roll.formula : null
        message.total = roll.total
        message.rollType = rollType
    }

    let html = await foundry.applications.handlebars.renderTemplate(htmlTemplate, message)

    
    //Returns a roll without producing the output directly to the chat
    if(specialRules.preventPrintToChat) return message;

    message.chatMessage = await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({alias: alias}),
        content: html,
        whisper: showTo,
        sound: message.sound,
        blind: blind,
        flags: rollCardFlags(message, htmlTemplate)
    })

    return message;
}

/**
 * The flags a roll's chat card carries: the roll context its buttons read, and for a task roll the
 * card's own state, so a pool spend can redraw it.
 * @param {Object} message - The data the card was drawn from
 * @param {String} htmlTemplate - The card's template
 * @returns {Object} The message flags
 */
function rollCardFlags(message, htmlTemplate){
    const flags = {}
    if (message.rollContext) flags.roll = message.rollContext
    if (htmlTemplate === TASK_RESULT_TEMPLATE) flags.taskCard = taskCardState(message)
    if (htmlTemplate === WEAPON_DAMAGE_OUTPUT) flags.damageCard = damageCardState(message)
    return Object.keys(flags).length ? {eclipsephase: flags} : {}
}

/**
 * The roll class of initiative: its card shows the system's dice tray instead of Foundry's roll card.
 * @returns {Function} The roll class
 */
export function initiativeRollClass() {
    return class EPinitiativeRoll extends foundry.dice.Roll {
        async render({ isPrivate = false, ...options } = {}) {
            if (isPrivate) return super.render({ isPrivate, ...options })
            if (!this._evaluated) await this.evaluate()
            // The total as text, so a total of 0 still shows.
            return foundry.applications.handlebars.renderTemplate(DEFAULT_ROLL, {
                mainMessage: "ep2e.roll.announce.initiative",
                rollType: "rollOutput",
                rollTitle: "ep2e.roll.announce.total",
                total: String(this.total),
                diceBreakdown: breakdown(this)
            })
        }
    }
}

/**
 * The combatant class, which rolls initiative with the given roll class.
 * @param {Function} InitiativeRoll - The roll class of initiative
 * @returns {Function} The combatant class
 */
export function combatantClass(InitiativeRoll) {
    return class EPcombatant extends foundry.documents.Combatant {
        // An unconscious combatant is out of the fight like a dead one: greyed in the tracker and skipped in the turn order.
        get isDefeated() {
            return super.isDefeated || !!this.actor?.statuses?.has("unconscious");
        }

        getInitiativeRoll(formula) {
            return new InitiativeRoll(formula || this._getInitiativeFormula(), this.actor?.getRollData() || {})
        }
    }
}

export function breakdown(roll){
    
    let diceBreakdown = {"hundreds": {}, "tens": {}, "sixes": {}}
    let i = 0
    for(let dice of roll.dice){
        if(dice.faces === 6)
            for(let roll of dice.results){
            diceBreakdown.sixes[i] = roll
            i++
        }
        else if(dice.faces === 10)
            for(let roll of dice.results){
            diceBreakdown.tens[i] = roll
            i++
        }
        else if (dice.faces === 100)
            for(let roll of dice.results){
            diceBreakdown.hundreds[i] = roll
            i++
        }
    }
    diceBreakdown.bonus = flatBonus(roll)
    diceBreakdown.bonusSign = diceBreakdown.bonus.slice(0, 1)
    diceBreakdown.bonusValue = diceBreakdown.bonus.slice(1)
    const factor = rollFactor(roll)
    diceBreakdown.factor = factor !== 1 ? factor : null
    return diceBreakdown
}

/**
 * The flat part of a roll - the +10 of 2d10 + 10 - signed as the dice tray shows it beside the dice.
 * @param {Roll} roll - An evaluated roll
 * @returns {String} e.g. "+10" or "-2", empty when the roll has none
 */
export function flatBonus(roll) {
    const { bonus } = flatParts(roll)
    return bonus ? signed(bonus) : ""
}

/**
 * The numbers in a roll beside its dice, also inside its brackets.
 * @param {Roll} roll - An evaluated roll
 * @returns {Object} bonus, the added part, and factor, what the dice are multiplied by
 */
function flatParts(roll) {
    const terms = roll?.terms ?? []
    let sign = 1
    let bonus = 0
    let factor = 1
    terms.forEach((term, index) => {
        if (typeof term.operator === "string") sign = term.operator === "-" ? -1 : 1
        else if (term.roll) {
            const inner = flatParts(term.roll)
            bonus += sign * inner.bonus
            factor *= inner.factor
        }
        else if (typeof term.number === "number" && term.faces === undefined) {
            if (terms[index - 1]?.operator === "*" || terms[index + 1]?.operator === "*") factor *= term.number
            else bonus += sign * term.number
        }
    })
    return { bonus, factor }
}

/**
 * What a roll's dice are multiplied by, as a critical's 2*(...).
 * @param {Roll} roll - An evaluated roll
 * @returns {Number} The factor, 1 for none
 */
export function rollFactor(roll) {
    return flatParts(roll).factor
}