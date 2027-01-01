import { eclipsephase } from "../config.js";
import { TaskRollModifier, TaskRoll, TASK_RESULT, TASK_RESULT_TEXT, rollCalc, TASK_RESULT_OUTPUT, PSI_INFLUENCE_OUTPUT, WEAPON_DAMAGE_OUTPUT, rollToChat, RollCheck, isHit, isCriticalSuccess, superiorResults } from "./dice.js";
import * as pools from "./pools.js";
import { gmList, prepareRecipients, controllingPlayers, inheritChatVisibility, readRollContext, isChecked, timedEffectData, postCard, searchableListSelection, selectFromSearchableList, CARD_TEMPLATE, diceFormula, escapeText } from "../common/general-sheet-functions.js";
import { registerSocketActions, relayToActiveGM, runOrRelay, isActiveGM, madeHere } from "../common/socket.js";
import { effectRuleKey, skillFloorKey, ownItemSkill, lendItems, itemSuppressor, steppedParts, knowsSleight, sleightMention, LENT_SKILL_FLAG, GRANTED_BY_FLAG, SUPPRESSED_ITEM_FLAG } from "../common/general-helper-functions.js";
import { getStrainFamily, listStrainFamilies } from "./strain-families.js";
import { registerRollBlock, registerFailOption, registerLandingRule, getLandingRule } from "../api/registry.js";
import { durationRunOut } from "../common/time.js";
import { strainSubstrate, targetKinds, boundToActiveBody } from "../common/morp-functions.js";
import { registerAttackEffect, chosenTargets, attackRoll, followUpVisibility, defenders, gmWhisper, postDefenceCards, refuseUnsuitable, refuseForFamily } from "./attacks.js";
import { ANY_TARGETS } from "../common/weapon-functions.js";
import { registerCard, renderCard, updateCard, storable, inOrder } from "../common/chat-cards.js";
import { requestCardCheck, settleOnRoll, spentOrOriginalResult, putFailure } from "./cards.js";
import { measuredDistances, tokenGap, attackerToken } from "../common/targeting.js";
import { SENSES as MAP_SENSES, SENSE_KEY, SENSED_FLAG, senseShows, hiddenFrom, configured } from "../canvas/senses.js";
import { noteDefence, applyHealing, applyDamage, keepsTrack, sufferPain, shockConditions, conditionNames, damageTicksDue, dealTickDamage, inheritedCopy, registerOverTimeSource, tokensWithOwnEffects } from "./damage.js";
import { conditionEntry, conditionStatusEffects, inflictConditions, activeConditions } from "../common/conditions.js";

const CHI_PUSH_OUTPUT = "systems/eclipsephase/templates/chat/chi-push.html";

const DEFAULT_STRAIN_FAMILY = "psi";

/**
 * The strain family an actor belongs to. Taken from their sleights, falling back to a family's
 * tier traits for characters who own the discipline but no sleight yet, and to Psi otherwise.
 * @param {Actor} actorWhole
 * @returns {string}
 */
export function actorStrainFamily(actorWhole){
    const sleights = actorWhole?.items?.filter(i => i.type === "aspect") ?? [];
    const primary = sleights.find(i => i.system?.psiType === "gamma") ?? sleights.find(i => i.system?.psiType === "chi") ?? sleights[0];
    if (primary?.system?.strainFamily) return primary.system.strainFamily;
    const ownsTrait = name => !!actorWhole?.items?.some(i => i.type === "traits" && i.name === name);
    const owned = listStrainFamilies()
        .filter(family => family.id !== DEFAULT_STRAIN_FAMILY)
        .find(family => Object.values(family.tierTraits).some(trait => ownsTrait(trait.name)));
    return owned ? owned.id : DEFAULT_STRAIN_FAMILY;
}

/**
 * Formula for the psi-feedback physical damage roll, or null if none applies. A manual push always
 * costs at least 1d6, doubled on a virus result of 1. The free Infection-66+ gamma auto-push is
 * deliberately absent here: it costs nothing to use, so it neither causes feedback damage nor
 * doubles it - it only doubles the sleight's own damage, via gammaAutoPushDamageMultiplier.
 * @param {boolean} manualPush - whether the psi check was manually pushed this roll
 * @param {boolean} virusResultIsOne - whether the infection-influence d6 landed on 1
 * @returns {string|null}
 */
export function resolvePhysicalDamageFormula(manualPush, virusResultIsOne){
    if (virusResultIsOne) return manualPush ? "2d6" : "1d6";
    if (manualPush) return "1d6";
    return null;
}

/**
 * What each RAW gamma push effect automates, keyed by the same values used in the push-effect
 * dropdowns (general-modifiers.html, pop-up.html's selectAutoPush block). Only "effect" has a
 * mechanical hook today (gamma/epsilon aspect damage, itself only built for a few sleights) -
 * range/power/penetration/duration/target have no automatable system to hook into yet and are
 * intentionally left out rather than stubbed, so any future addition is one new entry here, not
 * a new branch at every consultation site.
 */
export const GAMMA_PUSH_EFFECTS = {
    effect: { damageMultiplier: 2 }
};

/**
 * The damage multiplier from a gamma-boosted (Infection 66+) actor's currently selected free
 * push effect, or 1 if none applies.
 * @param {Actor} actorWhole
 * @returns {number}
 */
export function gammaAutoPushDamageMultiplier(actorWhole){
    const selection = actorWhole.system.additionalSystems?.autoPushSelection;
    return GAMMA_PUSH_EFFECTS[selection]?.damageMultiplier ?? 1;
}

export async function preparePsi(data){
    const context = readRollContext(data.currentTarget);
    const actorWhole = await fromUuid(context.actorUuid)
    if(!actorWhole){
        ui.notifications.warn(game.i18n.localize("ep2e.roll.announce.psi.actorGone"))
        return
    }
    const psiOwner = context.userId
    const push = context.options.push;
    const systemOptions = {}
    const inherited = inheritChatVisibility(context.messageId, context.options.rollMode)
    const rollMode = inherited.blind ? "blindroll" : context.options.rollMode
    await rollPsiEffect(actorWhole, psiOwner, push, systemOptions, undefined, rollMode)
}

/**
 * Whether the actor's own strain family works in the body they currently act through, warning
 * the user when it does not. A Chi push runs entirely off the sheet and never reaches the roll
 * pipeline, so it has to ask for itself.
 * @param {Actor} actorWhole
 * @returns {boolean} true when the push may go ahead
 */
function chiPushAllowed(actorWhole){
    const substrate = strainSubstrate(actorWhole, actorStrainFamily(actorWhole));
    if (!substrate.blocked) return true;
    ui.notifications.warn(game.i18n.localize(substrate.reasonKey));
    return false;
}

/**
 * How many minutes a chi push lasts: WIL divided by five, per RAW, and never less than one.
 * @param {Actor} actorWhole - The pushing actor
 * @returns {Number} The duration in minutes
 */
export function chiPushMinutes(actorWhole){
    const { durationAptitude } = getStrainFamily(actorStrainFamily(actorWhole)).targeting;
    return Math.max(1, Math.floor((actorWhole?.system?.aptitudes?.[durationAptitude]?.value ?? 0) / 5));
}

/**
 * Ends every chi push whose duration has run out, called when Foundry reports that a tracked
 * effect's remaining time changed. Expiry only marks an effect, so the pool bump a push applied
 * has to be reversed here rather than left to core.
 * @param {Actor} actorWhole - The actor whose effects were refreshed
 * @param {ActiveEffect[]} effects - The effects whose remaining duration changed
 * @returns {Promise<void>} Resolves once every expired push is cleaned up
 */
export async function endExpiredChiPushes(actorWhole, effects){
    const expired = effects.filter(effect =>
        effect.getFlag?.("eclipsephase", "chiPushBoost") === true && durationRunOut(effect));

    for (const effect of expired) {
        const item = effect.parent;
        if (item?.id) await endChiPush(actorWhole, item.id);
    }
}

/**
 * Duplicates a chi sleight's own ActiveEffect(s) onto itself, flagged as a temporary push boost,
 * and marks the item pushed; the pool rule hands over any pool point the boost adds. No-ops entirely if
 * the actor is already Infection-33+ boosted (that already doubles the sleight's bonus globally,
 * so pushing it individually would double-count) or if the item is already pushed.
 * @param {Actor} actorWhole
 * @param {string} itemId
 */
export async function pushChiSleight(actorWhole, itemId){
    if (!chiPushAllowed(actorWhole)) return;
    const item = actorWhole.items.get(itemId);
    if (!item || item.system.pushed) return;
    if (actorWhole.system.additionalSystems?.psiChiBoosted === true) return;

    const sourceEffect = item.effects.find(e => e.changes?.length);
    if (sourceEffect) {
        const changes = sourceEffect.changes;
        const newEffectData = {
            name: `${item.name} (${game.i18n.localize("ep2e.item.aspect.pushedBadge")})`,
            icon: sourceEffect.icon,
            origin: sourceEffect.origin,
            disabled: false,
            transfer: true,
            changes,
            // expiry null, so the push runs down on the world clock rather than on a combat turn,
            // which is what Foundry would otherwise default to once a duration value is present.
            duration: { value: chiPushMinutes(actorWhole), units: "minutes", expiry: null },
            // Foundry stamps start only on actor-owned effects, and this one lives on the item, so
            // it has to be supplied here or the duration would never be tracked.
            start: ActiveEffect.getEffectStart(),
            // A duration would otherwise put an icon on the token, which this system does not want.
            showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.NEVER,
            flags: { eclipsephase: { chiPushBoost: true } },
            system: { changes }
        };
        await item.createEmbeddedDocuments("ActiveEffect", [newEffectData]);
    }

    await item.update({ "system.pushed": true });
}

/**
 * Ends a chi sleight's temporary push boost: deletes the duplicated effect, which hands the pool
 * point back through the pool rule, and clears the flag.
 * @param {Actor} actorWhole
 * @param {string} itemId
 */
export async function endChiPush(actorWhole, itemId){
    const item = actorWhole.items.get(itemId);
    if (!item) return;

    const boostEffects = item.effects.filter(e => e.getFlag("eclipsephase", "chiPushBoost"));
    if (boostEffects.length) {
        await item.deleteEmbeddedDocuments("ActiveEffect", boostEffects.map(e => e.id));
    }

    await item.update({ "system.pushed": false });
}

/**
 * Ends every currently-pushed chi sleight on the actor, e.g. when the actor rests.
 * @param {Actor} actorWhole
 */
export async function endAllChiPushes(actorWhole){
    const pushedItems = actorWhole.items.filter(i => i.type === "aspect" && i.system.psiType === "chi" && i.system.pushed);
    for (const item of pushedItems) {
        await endChiPush(actorWhole, item.id);
    }
}

export async function infectionUpdate(actorWhole, options){

    const raiseInfection = parseInt(options.raiseInfection);
    const actorModel = actorWhole.system;
    let infectionMod = parseInt(actorModel.psiStrain.infection) + parseInt(options.push ? raiseInfection * 2 : raiseInfection)

    if (infectionMod <= 100)
        await actorWhole.update({"system.psiStrain.infection" : infectionMod});

    else if (infectionMod > 100)
        await actorWhole.update({"system.psiStrain.infection" : 100});
    

    return infectionMod
}

/**
 * Executes a chi sleight push end-to-end: charges the flat RAW Infection cost, applies the
 * temporary boost, announces it, then rolls the mandatory Infection Test. No skill check is
 * involved - chi sleights are already-active/passive per RAW, unlike gamma's activation roll.
 * An exsurgent pays a point of Moxie or Threat Pool instead and rolls no test.
 * @param {Actor} actorWhole
 * @param {string} itemId
 * @param {string} rollMode - "public", "private" (the default) or "blind"
 */
export async function confirmChiPush(actorWhole, itemId, rollMode){
    if (!chiPushAllowed(actorWhole)) return;
    const psiOwner = game.user._id;
    const recipientList = prepareRecipients(rollMode, actorWhole);
    const pushedItem = actorWhole.items.get(itemId);
    const actingPerson = game.i18n.format("ep2e.roll.announce.psi.pushingSleight", { name: pushedItem?.name });

    if (isExsurgent(actorWhole)) {
        if (!await spendExsurgentPush(actorWhole)) return;
        await pushChiSleight(actorWhole, itemId);
        const chiPushMessage = game.i18n.format("ep2e.roll.announce.psi.chiPushActive", { minutes: chiPushMinutes(actorWhole) });
        await rollToChat(null, { message: chiPushMessage }, CHI_PUSH_OUTPUT, null, actingPerson, recipientList, rollMode === "blind");
        return;
    }

    const raisedInfection = Math.min(actorWhole.system.psiStrain.infection + 5, 100);
    await actorWhole.update({ "system.psiStrain.infection": raisedInfection });

    await pushChiSleight(actorWhole, itemId);
    const minutes = chiPushMinutes(actorWhole);
    const chiPushMessage = game.i18n.format("ep2e.roll.announce.psi.chiPushActive", { minutes });
    await rollToChat(null, { message: chiPushMessage, immuneNote: immunityRiseKey(actorWhole) }, CHI_PUSH_OUTPUT, null, actingPerson, recipientList, rollMode === "blind");

    const systemOptions = {};
    await rollPsiEffect(actorWhole, psiOwner, false, systemOptions, itemId, rollMode);
}

const PSI_SOCKET_NAME = "system.eclipsephase";

let psiEffectSocketRegistered = false;

/**
 * Registers the GM-side listener that runs an Infection Test on behalf of a player. Foundry shows a
 * whispered message to its author no matter what the whisper list says, so a test authored by the
 * player would leave a countable card in their own log even when it is blind.
 */
export function registerPsiEffectSocket(){
    if (psiEffectSocketRegistered) return;
    psiEffectSocketRegistered = true;
    registerSleightOverTime();
    registerControlHooks();
    registerSocketActions({ fieldPass: ({ sceneId }) => fieldPass(game.scenes?.get?.(sceneId) ?? globalThis.canvas?.scene), queryAnswer: answerQuery, psiLockOut: setLockOut, psiSensed: setSensed, sleightEffect: setSleightEffect, sustainTarget: setSustainTarget, sleightHealing: healFromSleight, sleightChoice: applySleightChoice, interferenceStrikes: ({ messageId }) => strikeWithInterference(messageId), controlInfluence: payload => inOrder(payload.messageId, () => settleControlledInfluence(payload)), endSustain: async ({ actorUuid, attackId }) => endSustaining(await fromUuid(actorUuid), { attackId }) });
    game.socket.on(PSI_SOCKET_NAME, async payload => {
        if (!game.user.isGM || payload?.action !== "rollPsiEffect") return;
        const primaryGM = game.users.activeGM;
        if (primaryGM && primaryGM.id !== game.user.id) return;
        const actorWhole = await fromUuid(payload.actorUuid);
        if (!actorWhole) return;
        const systemOptions = {};
        await rollPsiEffect(actorWhole, payload.psiOwner, payload.push, systemOptions, payload.chiPushItemId, payload.rollMode);
    });
}

/**
 * Rolls the Infection Test and everything it triggers: the influence effect on a success and the
 * feedback damage on a result of 1. An async immune to influences takes no test, only a push's
 * feedback. Always runs on the primary GM's client, delegating there via
 * socket when a player triggered it, so that a blind test leaves nothing at all in the player's
 * chat log. Falls back to local execution when no GM is connected.
 * @param {Actor} actorWhole - The infected actor
 * @param {String} psiOwner - Id of the user the result is whispered to alongside the GMs
 * @param {Boolean|String} push - Whether the triggering sleight was pushed
 * @param {Object} systemOptions - Forwarded to TaskRoll.outputData(); no field of it is read here
 * @param {String} chiPushItemId - Id of the pushed chi sleight, if a chi push triggered this
 * @param {String} rollMode - Visibility of the originating roll, "blind" hides the test entirely
 * @returns {Promise<void>} Resolves once the test and all it triggered are done
 */
export async function rollPsiEffect(actorWhole, psiOwner, push, systemOptions, chiPushItemId, rollMode){
    if (!game.user.isGM && game.users.activeGM) {
        game.socket.emit(PSI_SOCKET_NAME, {
            action: "rollPsiEffect",
            actorUuid: actorWhole.uuid,
            psiOwner,
            push,
            chiPushItemId,
            rollMode
        });
        return;
    }

    const actorModel = actorWhole.system;
    const blind = rollMode === "blind" || rollMode === "blindroll";
    const isPublic = rollMode === "public" || rollMode === "publicroll";
    let recipientList = rollMode ? prepareRecipients(rollMode) : gmList();
    if (!blind && !isPublic) {
        for (const id of [psiOwner, ...controllingPlayers(actorWhole)]) {
            if (!recipientList.includes(id)) recipientList.push(id);
        }
    }

    const actingPerson = game.i18n.localize("ep2e.roll.dialog.push.infectionTries");

    let infectionMod = actorModel.psiStrain.infection;
    const manualPush = chiPushItemId ? false : !!push;

    if (influenceImmune(actorWhole)) {
        await sufferFeedback(actorWhole, { manualPush, influenceIsDamage: false, recipientList, blind });
        return;
    }

    //Success check of the virus
    let task = new TaskRoll(game.i18n.localize("ep2e.roll.dialog.push.infectionTakeover"), infectionMod, false)

    await task.performRoll()

    let outputData = task.outputData(false, actorWhole, false, false, false, systemOptions)
    outputData.result = rollCalc(outputData.rollResult, outputData.targetNumber)
    let roll = await task.roll
    const losesGrip = [TASK_RESULT.CRITICAL_FAILURE, TASK_RESULT.AUTOFAIL].includes(outputData.result);
    if (losesGrip) await actorWhole.update({ "flags.eclipsephase.influenceImmune": true });

    let message = {
        "resultText": outputData.resultText,
        "result": outputData.result,
        "resultClass": outputData.resultClass === "success" ? "fail" : "success",
        "resultLabel": outputData.resultLabel,
        "targetNumber": outputData.targetNumber,
        "taskName": outputData.taskName,
        "immuneNote": losesGrip ? `${game.i18n.localize("ep2e.roll.dialog.push.gripLost")} ${game.i18n.localize(immunityNoteKey())}.` : ""
    }

    await rollToChat(null, message, TASK_RESULT_OUTPUT, roll, actingPerson, recipientList, blind)


    if (isCriticalSuccess(outputData.result)) {
        const choices = influenceChoices(actorWhole);
        if (choices.length) {
            await postInfluenceChoice(actorWhole, { choices, manualPush, recipientList, blind });
            return;
        }
    }

    if (outputData.resultClass !== "success") {
        await sufferFeedback(actorWhole, { manualPush, influenceIsDamage: false, recipientList, blind });
        return;
    }

    const bonus = outputData.result === 3 ? 0 : outputData.result === 4 ? 1 : 2;
    if (controlsInfection(actorWhole)) {
        const choices = influenceChoices(actorWhole);
        if (choices.length) {
            await postInfluenceChoice(actorWhole, { choices, manualPush, recipientList, blind, controlled: true, bonus });
            return;
        }
    }
    await rollInfluence(actorWhole, { bonus, manualPush, recipientList, blind });
}

/**
 * Rolls which influence a successful Infection Test brings, shows it and deals the feedback.
 * @param {Actor} actorWhole - The async
 * @param {Object} options - bonus (what the test's superior successes add to the d6), manualPush, recipientList and blind of the cards
 * @returns {Promise<void>} Resolves once the feedback is dealt
 */
async function rollInfluence(actorWhole, { bonus = 0, manualPush, recipientList, blind }) {
    const actorModel = actorWhole.system;
    const d6 = await new Roll(bonus ? `1d6 + ${bonus}` : "1d6").evaluate();
    const result = Math.min(d6.total, 6);
    const family = getStrainFamily(actorStrainFamily(actorWhole));
    const strainLabel = actorModel.subStrain.label;
    const archetypeData = foundry.utils.getProperty(actorWhole, family.dataPath)?.[strainLabel];
    const influence = family.influence?.(result, { strainLabel, archetypeData, actorModel, stress: feedsOnStress(actorWhole) }) ?? null;
    const message = { auraNote: unusualAuraNote(actorWhole) };
    if (influence) {
        message.influenceLabel = influence.label;
        message.influenceCopy = influence.copy;
        if (influence.withRule) message.influenceRule = effectRuleKey(influence.copy);
    }
    await rollToChat(null, message, PSI_INFLUENCE_OUTPUT, d6, game.i18n.localize("ep2e.roll.dialog.push.infectionInfluence"), recipientList, blind);
    await sufferFeedback(actorWhole, { manualPush, influenceIsDamage: d6.total === 1, recipientList, blind });
}

// The traits that change how an async's infection, attacks and senses work (Core p.75-76,
// Character Options p.134-141), by the name they carry.
export const PSI_TRAITS = Object.freeze({ viciousMind: "Vicious Mind", brittlePsyche: "Brittle Psyche", thoroughInfection: "Thorough Infection", controlledInfection: "Controlled Infection", zoosemiotics: "Zoosemiotics", psiThree: "Psi III", exsurgent: "Exsurgent" });
const STRESS_FEEDBACK = { target: "mental", copyKey: "ep2e.psi.effect.takeStress" };
const THOROUGH_EASE = { short: 5, long: 20 };
const SHORT_EASE = 10;

/**
 * Whether an async's infection stresses it instead of hurting its body: Brittle Psyche, for a
 * strain family whose feedback is physical.
 * @param {Actor} actor - The async
 * @returns {Boolean} True when feedback and the first influence deal stress
 */
export function feedsOnStress(actor) {
    return getStrainFamily(actorStrainFamily(actor)).feedback.target === "physical" && hasTraitNamed(actor, PSI_TRAITS.brittlePsyche);
}

/**
 * Where an async's feedback goes and what its card says.
 * @param {Actor} actor - The async
 * @returns {Object} target ("physical" or "mental") and copyKey
 */
export function feedbackOf(actor) {
    return feedsOnStress(actor) ? STRESS_FEEDBACK : getStrainFamily(actorStrainFamily(actor)).feedback;
}

/**
 * The Infection Rating a recharge leaves: 10 less after a short one and the minimum after a long
 * one, or with Thorough Infection 5 and 20 less, never below the minimum.
 * @param {Actor} actor - The async
 * @param {String} restType - "short" or "long"
 * @returns {Number} The new Infection Rating
 */
export function easedInfection(actor, restType) {
    const strain = actor.system.psiStrain ?? {};
    const minimum = Number(strain.minimumInfection) || 0;
    const infection = Number(strain.infection) || 0;
    if (hasTraitNamed(actor, PSI_TRAITS.thoroughInfection)) return Math.max(minimum, infection - THOROUGH_EASE[restType === "long" ? "long" : "short"]);
    return restType === "long" ? minimum : Math.max(minimum, infection - SHORT_EASE);
}

/**
 * Whether an async may choose its influence on a successful Infection Test: Controlled Infection
 * and a point of Moxie to pay for it.
 * @param {Actor} actor - The async
 * @returns {Boolean} True when the choice is offered
 */
export function controlsInfection(actor) {
    return hasTraitNamed(actor, PSI_TRAITS.controlledInfection) && Number(actor?.system?.pools?.moxie?.value) >= 1;
}

/**
 * Rolls and deals the feedback of an Infection Test: the push's damage, the influence's damage, or
 * both, on the track the strain family names, with its damage card.
 * @param {Actor} actorWhole - The async
 * @param {Object} options - manualPush, influenceIsDamage (the influence was result 1), recipientList and blind of the cards
 * @returns {Promise<void>} Resolves once the damage is dealt, at once when there is none
 */
async function sufferFeedback(actorWhole, { manualPush, influenceIsDamage, recipientList, blind }) {
    const formula = resolvePhysicalDamageFormula(manualPush, influenceIsDamage);
    const feedback = feedbackOf(actorWhole);
    if (!formula || !keepsTrack(actorWhole, feedback.target)) return;

    const physicalDamage = await new Roll(formula).evaluate();
    const message = {
        "psiDamageValue": physicalDamage.total,
        "type": "defaultDamage",
        "rollTitle": "ep2e.roll.announce.damageDone",
        "copy": manualPush ? "ep2e.roll.announce.psi.pushedSleightFeedback" : feedback.copyKey
    };
    await rollToChat(null, message, WEAPON_DAMAGE_OUTPUT, physicalDamage, game.i18n.localize("ep2e.roll.dialog.push.infectionDamage"), recipientList, blind, "rollOutput");
    await applyDamage(actorWhole, physicalDamage.total, { target: feedback.target });
}

/**
 * The influences an async's sub-strain can bring, one per result 1-6 that its strain family fills.
 * @param {Actor} actorWhole - The async
 * @returns {Object[]} slot, label, copy, the button's own text if the family gives one, and rule per influence
 */
export function influenceChoices(actorWhole) {
    const actorModel = actorWhole.system;
    const family = getStrainFamily(actorStrainFamily(actorWhole));
    if (!family.influence) return [];
    const strainLabel = actorModel.subStrain?.label;
    const archetypeData = foundry.utils.getProperty(actorWhole, family.dataPath)?.[strainLabel];
    const stress = feedsOnStress(actorWhole);
    return [1, 2, 3, 4, 5, 6].map(slot => {
        const influence = family.influence(slot, { strainLabel, archetypeData, actorModel, stress });
        if (!influence?.copy) return null;
        return { slot, label: influence.label ?? "", copy: influence.copy, button: influence.button ?? "", rule: influence.withRule ? effectRuleKey(influence.copy) : "" };
    }).filter(Boolean);
}

/**
 * Posts the card on which an influence is picked from the sub-strain's six instead of rolled, the
 * feedback waiting for that choice: by the GM on a critical Infection Test, or by an async with
 * Controlled Infection for a point of Moxie, who may also have it rolled after all.
 * @param {Actor} actorWhole - The async
 * @param {Object} options - choices, manualPush, recipientList and blind of the card; controlled and bonus (added to the d6 if it is rolled) for the async's own choice
 * @returns {Promise<ChatMessage>} The card
 */
async function postInfluenceChoice(actorWhole, { choices, manualPush, recipientList, blind, controlled = false, bonus = 0 }) {
    const state = { actorUuid: actorWhole.uuid, choices, manualPush, recipients: recipientList ?? [], blind: !!blind, chosen: null, extra: null, aura: unusualAuraNote(actorWhole), controlled, bonus, rolled: false };
    return ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ alias: game.i18n.localize("ep2e.roll.dialog.push.infectionInfluence") }),
        content: await renderCard("psiInfluence", state),
        whisper: state.recipients.length ? state.recipients : null,
        blind: state.blind,
        flags: { eclipsephase: { psiInfluence: state } }
    });
}

// What the GM picks besides the influence on a critical Infection Test (Core p.276), each kept on
// the async as a count under its own flag until it is used.
export const CRITICAL_EXTRAS = ["checkoutTime", "interference"];

/**
 * Takes the GM's second pick on a critical Infection Test's card, once the influence is chosen:
 * Checkout Time or Interference, which the async then carries until it is used.
 * @param {ChatMessage} message - The card
 * @param {String} extra - "checkoutTime" or "interference"
 * @returns {Promise<Boolean>} True when the pick was taken
 */
export async function chooseCriticalExtra(message, extra) {
    const state = message?.getFlag?.("eclipsephase", "psiInfluence");
    if (!game.user.isGM || !state?.chosen || state.extra || !CRITICAL_EXTRAS.includes(extra)) return false;
    await updateCard(message, "psiInfluence", "extra", { extra });
    const actorWhole = await fromUuid(state.actorUuid);
    if (actorWhole) await actorWhole.update({ [`flags.eclipsephase.${extra}`]: pendingCount(actorWhole, extra) + 1 });
    return true;
}

/**
 * How many of Checkout Time or Interference an async carries, not yet used.
 * @param {Actor} actor - The async
 * @param {String} extra - "checkoutTime" or "interference"
 * @returns {Number} The count
 */
export function pendingCount(actor, extra) {
    return Math.max(0, Number(actor?.getFlag?.("eclipsephase", extra)) || 0);
}

/**
 * Whether an async is immune to influence effects, after a critical failure of its Infection Test
 * (Core p.276).
 * @param {Actor} actor - The async
 * @returns {Boolean} True while immune
 */
export function influenceImmune(actor) {
    return actor?.getFlag?.("eclipsephase", "influenceImmune") === true;
}

/**
 * How long an immunity to influence effects lasts, as the world's Reset Temporary Bonuses setting
 * has it for every temporary bonus: until the next recharge when it is on, the next long one when off.
 * @returns {String} The localization key naming it
 */
export function immunityNoteKey() {
    return game.settings.get("eclipsephase", "restReset") ? "ep2e.roll.dialog.push.immuneUntilRecharge" : "ep2e.roll.dialog.push.immuneUntilLongRecharge";
}

/**
 * What a sleight's dialog and card say of an async immune to influences: its Infection rises all the same.
 * @param {Actor} actor - The async
 * @returns {String|null} The localization key, or null when the async is not immune
 */
export function immunityRiseKey(actor) {
    if (!influenceImmune(actor)) return null;
    return game.settings.get("eclipsephase", "restReset") ? "ep2e.roll.dialog.push.immuneRise" : "ep2e.roll.dialog.push.immuneRiseLong";
}

/**
 * What the confirmation of a Chi push says: an immune async's push raises the Infection but rolls
 * no test, an exsurgent's costs a point of Moxie or Threat Pool.
 * @param {Actor} actor - The async
 * @returns {Object} copy and footnote, as localization keys
 */
export function chiPushPrompt(actor) {
    const exsurgent = exsurgentPush(actor);
    if (exsurgent) return { copy: exsurgent.note, footnote: null };
    const footnote = immunityRiseKey(actor);
    return { copy: footnote ? "ep2e.psi.popUp.chiPushStartImmuneCopy" : "ep2e.psi.popUp.chiPushStartCopy", footnote };
}

/**
 * Ends an async's Checkout Time wait and immunity as a recharge allows: a long recharge wakes a
 * Checkout Time, and ends an immunity as the Reset Temporary Bonuses setting says.
 * @param {Actor} actor - The async
 * @param {String} restType - "short" or "long"
 * @returns {Promise<void>} Resolves once done
 */
export async function rechargeInfection(actor, restType) {
    if (influenceImmune(actor) && (restType === "long" || game.settings.get("eclipsephase", "restReset"))) {
        await actor.update({ "flags.eclipsephase.influenceImmune": false });
    }
    if (restType === "long") await wakeCheckoutTime(actor, "sleep");
}

/**
 * Uses a Checkout Time an async carries once it sleeps through a long recharge or falls
 * unconscious: every GM gets a card for themselves, kept until they read it, that the infection
 * was awake meanwhile.
 * @param {Actor} actor - The async
 * @param {String} moment - "sleep" or "unconscious"
 * @returns {Promise<Boolean>} True when a Checkout Time was used
 */
export async function wakeCheckoutTime(actor, moment) {
    const pending = pendingCount(actor, "checkoutTime");
    if (pending < 1) return false;
    await actor.update({ "flags.eclipsephase.checkoutTime": pending - 1 });
    const headline = game.i18n.format(moment === "unconscious" ? "ep2e.roll.dialog.push.checkoutTimeUnconscious" : "ep2e.roll.dialog.push.checkoutTimeSleep", { name: actor.name });
    const gms = game.users.filter(user => user.isGM).map(user => user.id);
    await postCard(actor, { icon: "fa-brain", color: "--iconBlue", headline, rows: [{ value: game.i18n.localize("ep2e.roll.dialog.push.checkoutTimeTell") }] }, {}, gms);
    return true;
}

/**
 * The Interference an async carries, as a failure the GM can put on any of its test cards. Using
 * it uses it up and starts the opposed test: the infection rolls at once, and the async's player
 * answers with a WIL Check; only when the infection wins does the test become a critical failure.
 * @param {Actor} actor - The async
 * @returns {Object[]} id, label, result, note, contest and spend, or nothing
 */
export function interferenceFailures(actor) {
    if (pendingCount(actor, "interference") < 1) return [];
    return [{
        id: "interference",
        label: game.i18n.localize("ep2e.roll.dialog.push.interferenceButton"),
        result: TASK_RESULT.CRITICAL_FAILURE,
        note: game.i18n.localize("ep2e.roll.dialog.push.interferenceNote"),
        contest: message => startInterference(actor, message),
        spend: () => actor.update({ "flags.eclipsephase.interference": pendingCount(actor, "interference") - 1 })
    }];
}

const INTERFERENCE_KEY = "interference";

/**
 * Starts an Interference against a test card: the infection rolls against its Infection Rating
 * with +30 shown as a modifier, on a card whispered to the GMs and the async's player, which asks
 * for the WIL Check against it. The test card stays as it is until that check is settled.
 * @param {Actor} actor - The async
 * @param {ChatMessage} message - The test card the Interference strikes
 * @returns {Promise<Boolean>} False: the failure waits for the WIL Check
 */
export async function startInterference(actor, message) {
    const task = new TaskRoll(game.i18n.localize("ep2e.roll.dialog.push.interferenceInfection"), Number(actor.system.psiStrain?.infection) || 0, false);
    task.addModifier(new TaskRollModifier("ep2e.roll.dialog.push.interference", 30));
    await task.performRoll();
    const data = task.outputData(false, actor, false, false, false, {});
    const result = rollCalc(data.rollResult, data.targetNumber);
    const blind = !!message?.blind;
    const gms = game.users.filter(user => user.isGM).map(user => user.id);
    const recipients = blind ? gms : [...new Set([...gms, ...controllingPlayers(actor)])];
    const card = await rollToChat({ preventPrintToChat: true }, {
        resultText: data.resultText,
        result,
        resultClass: data.resultClass === "success" ? "fail" : "success",
        resultLabel: data.resultLabel,
        targetNumber: data.targetNumber,
        taskName: data.taskName,
        taskValue: data.taskValue,
        modValue: data.modValue,
        modifiers: data.modifiers
    }, TASK_RESULT_OUTPUT, await task.roll, actor.name, recipients, blind);
    const state = { actorUuid: actor.uuid, struckId: message?.id ?? null, card: storable(card), infection: { result, value: Number(data.rollResult) }, rolled: false, outcome: null };
    await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ alias: game.i18n.localize("ep2e.roll.dialog.push.interferenceInfection") }),
        content: await renderInterferenceCard(state),
        whisper: recipients,
        blind,
        sound: card.sound,
        flags: { eclipsephase: { [INTERFERENCE_KEY]: state } }
    });
    return false;
}

registerCard(INTERFERENCE_KEY, { render: renderInterferenceCard });

/**
 * Draws an Interference's card: the infection's roll, then the button for the WIL Check against
 * it, a note once that is rolled, and who won once it is settled.
 * @param {Object} state - The card's interference flag
 * @returns {Promise<String>} The markup
 */
export async function renderInterferenceCard(state) {
    const roll = await foundry.applications.handlebars.renderTemplate(TASK_RESULT_OUTPUT, state.card);
    const footnote = key => `<p class="footnote">${game.i18n.localize(key)}</p>`;
    if (state.outcome) return roll + footnote(state.outcome === "infection" ? "ep2e.roll.dialog.push.interferenceWins" : "ep2e.roll.dialog.push.interferenceLoses");
    if (state.rolled) return roll + footnote("ep2e.chat.dose.checkRolled");
    const label = game.i18n.localize("ep2e.roll.dialog.push.interferenceCheck");
    return roll + `<div class="chatControls ep-chat-stack"><button type="button" class="chatButton interferenceCheck ownerOnlyControl ep-chat-primary" data-action="interferenceCheck" data-actor-uuid="${state.actorUuid}">${label}</button></div>`;
}

/**
 * Rolls the WIL Check an Interference's card asks for, once, through the roll dialog with pools,
 * private to the GM unless chosen otherwise. While a pool point could still turn it, it settles
 * only once its result is accepted.
 * @param {String} messageId - The Interference's card
 * @param {Object} [systemOptions] - Passed on to RollCheck; tests answer the dialog through it
 * @returns {Promise<*>} Whatever the roll returned, or null when nothing was rolled
 */
export function requestInterferenceCheck(messageId, systemOptions = {}) {
    const prepare = (request, actor) => ({
        aptitude: "wil",
        check: { actorUuid: actor.uuid, cardId: messageId, struckId: request.struckId, infection: request.infection },
        flags: { acceptResult: true, privateRoll: true }
    });
    return requestCardCheck(messageId, INTERFERENCE_KEY, prepare, systemOptions);
}

/**
 * Whether the infection wins an Interference's opposed test (Core p.202): only when it succeeds
 * and beats the WIL Check - a critical success over one that is not, else the higher die; a tie
 * goes to the async.
 * @param {Object} infection - result (tier) and value (die) of the infection's roll
 * @param {Object} will - result and value of the WIL Check
 * @returns {Boolean} True when the infection wins
 */
export function infectionWins(infection, will) {
    if (!isHit(infection.result)) return false;
    if (!isHit(will.result)) return true;
    const critical = isCriticalSuccess(infection.result);
    if (critical !== isCriticalSuccess(will.result)) return critical;
    return infection.value > will.value;
}

/**
 * Settles an Interference once its WIL Check stands: at once on the roll, or - while a pool point
 * could still turn it - once its result is accepted. The card says who won; a win for the
 * infection makes the struck test a critical failure, put on by the GM.
 * @param {Object} check - What the WIL Check carried
 * @param {Number} result - Its result tier as it now stands
 * @param {Number} value - Its die as it now stands
 * @param {ChatMessage} message - Its roll card
 * @param {Object} [options] - byPool: settled again by a pool point; accepted: its result accepted
 * @returns {Promise<Boolean|null>} True when the infection won, null while it waits
 */
export async function settleInterference(check, result, value, message, { byPool = false, accepted = false } = {}) {
    const waits = byPool || message?.getFlag?.("eclipsephase", "taskCard")?.data?.alternatives?.options?.available === true;
    if (waits && !accepted) return null;
    const wins = infectionWins(check.infection, { result, value });
    await updateCard(game.messages.get(check.cardId), INTERFERENCE_KEY, "merge", { outcome: wins ? "infection" : "async" });
    if (!wins) return false;
    if (game.user.isGM) await strikeWithInterference(check.struckId);
    else relayToActiveGM("interferenceStrikes", { messageId: check.struckId });
    return true;
}

/**
 * Accepts an Interference's WIL Check as it stands - after a pool point, if one was spent - and
 * settles it.
 * @param {ChatMessage} message - The WIL Check's roll card
 * @returns {Promise<Boolean|null>} What settleInterference returned, or null when there is nothing to accept
 */
export async function acceptInterference(message) {
    const roll = message?.getFlag?.("eclipsephase", "roll");
    if (!roll?.interference || message.getFlag("eclipsephase", "taskCard")?.accepted) return null;
    await updateCard(message, "taskCard", "accepted");
    const value = Number(message.getFlag("eclipsephase", "taskCard")?.data?.rollResult) || 0;
    return settleInterference(roll.interference, spentOrOriginalResult(roll), value, message, { accepted: true });
}

/**
 * Makes a test an Interference won against a critical failure, on which no pool may be spent.
 * @param {String} messageId - The struck test card
 * @returns {Promise<Boolean>} True when the card was changed
 */
export async function strikeWithInterference(messageId) {
    const struck = game.messages.get(messageId);
    if (!struck) return false;
    await putFailure(struck, { result: TASK_RESULT.CRITICAL_FAILURE, note: game.i18n.localize("ep2e.roll.dialog.push.interferenceNote") });
    return true;
}

/**
 * Takes the GM's pick on a critical Infection Test's card: the card shows the chosen influence,
 * then the feedback is dealt, the influence's damage included when it was result 1.
 * @param {ChatMessage} message - The card
 * @param {Number} slot - The chosen influence, 1-6
 * @returns {Promise<Boolean>} True when the pick was taken
 */
export async function chooseInfluence(message, slot) {
    const state = message?.getFlag?.("eclipsephase", "psiInfluence");
    if (!game.user.isGM || !state || state.controlled || state.chosen || !state.choices.some(choice => choice.slot === slot)) return false;
    await updateCard(message, "psiInfluence", "choose", { slot });
    const actorWhole = await fromUuid(state.actorUuid);
    if (actorWhole) await sufferFeedback(actorWhole, { manualPush: state.manualPush, influenceIsDamage: slot === 1, recipientList: state.recipients, blind: state.blind });
    return true;
}

/**
 * Takes the pick of an async with Controlled Infection on its card: an influence for a point of
 * Moxie, or the roll after all. Settled where the card may be changed, as the Infection Test is.
 * @param {ChatMessage} message - The card
 * @param {Number|null} slot - The chosen influence, 1-6, or null to roll it
 * @returns {Promise<Boolean>} True when the pick was taken or passed on
 */
export async function controlInfluence(message, slot) {
    const state = message?.getFlag?.("eclipsephase", "psiInfluence");
    if (!state?.controlled || state.chosen || state.rolled || !fromUuidSync(state.actorUuid)?.isOwner) return false;
    const payload = { messageId: message.id, slot };
    await runOrRelay(message, "controlInfluence", () => inOrder(message.id, () => settleControlledInfluence(payload)), { payload });
    return true;
}

/**
 * Settles the pick on a Controlled Infection card: a chosen influence costs a point of Moxie and
 * shows on the card, a declined one is rolled as usual; either way the feedback follows.
 * @param {Object} payload - messageId and slot (null to roll)
 * @returns {Promise<Boolean>} True when the pick was settled
 */
export async function settleControlledInfluence({ messageId, slot = null }) {
    const message = game.messages.get(messageId);
    const state = message?.getFlag?.("eclipsephase", "psiInfluence");
    if (!state?.controlled || state.chosen || state.rolled) return false;
    const actorWhole = await fromUuid(state.actorUuid);
    if (!actorWhole) return false;
    const feedback = { manualPush: state.manualPush, recipientList: state.recipients, blind: state.blind };
    if (slot === null) {
        await updateCard(message, "psiInfluence", "roll", {});
        await rollInfluence(actorWhole, { bonus: state.bonus, ...feedback });
        return true;
    }
    if (!controlsInfection(actorWhole) || !state.choices.some(choice => choice.slot === slot)) return false;
    await actorWhole.update({ "system.pools.moxie.value": Number(actorWhole.system.pools.moxie.value) - 1 });
    await updateCard(message, "psiInfluence", "choose", { slot });
    await sufferFeedback(actorWhole, { ...feedback, influenceIsDamage: slot === 1 });
    return true;
}

registerCard("psiInfluence", {
    render: renderInfluenceCard,
    mutations: {
        choose: (state, { slot }) => ({ ...state, chosen: slot }),
        roll: state => ({ ...state, rolled: true }),
        extra: (state, { extra }) => ({ ...state, extra })
    }
});

/**
 * Draws the card of an influence that is picked: the choice of influences - the GM's on a critical
 * Infection Test, the async's own with Controlled Infection - then the one chosen. On a critical
 * test the GM alone then gets the choice of Checkout Time or Interference and which one waits.
 * @param {Object} state - The card's psiInfluence flag
 * @returns {Promise<String>} The markup
 */
export function renderInfluenceCard(state) {
    const chosen = state.choices.find(choice => choice.slot === state.chosen);
    const controlled = !!state.controlled;
    if (state.rolled) return foundry.applications.handlebars.renderTemplate(PSI_INFLUENCE_OUTPUT, { rolledInstead: true });
    if (!chosen) return foundry.applications.handlebars.renderTemplate(PSI_INFLUENCE_OUTPUT, { choices: state.choices, controlled, actorUuid: state.actorUuid, choiceTitle: `ep2e.roll.dialog.push.${controlled ? "controlledChoice" : "influenceChoice"}` });
    return foundry.applications.handlebars.renderTemplate(PSI_INFLUENCE_OUTPUT, {
        influenceLabel: chosen.label,
        influenceCopy: chosen.copy,
        influenceRule: chosen.rule,
        chosenByGm: !controlled,
        chosenForMoxie: controlled,
        auraNote: state.aura ?? "",
        extras: controlled || state.extra ? null : CRITICAL_EXTRAS.map(id => ({ id, label: `ep2e.roll.dialog.push.${id}`, rule: `ep2e.roll.dialog.push.${id}Rule` })),
        extraPending: !controlled && state.extra ? `ep2e.roll.dialog.push.${state.extra}Pending` : ""
    });
}
// A psi-gamma sleight used on someone else is an attack (Core p.276): opposed by the target's WIL,
// and unable to reach a body without a biological brain.
export const PSI_CURSOR = { icon: "ep-lightning" };
// The sleights that can be aimed and land (Core p.276; epsilon is aimed as gamma is), what a
// lasting one leaves, the units its WIL / 5 counts in, and who it may work on.
const LANDING_TYPES = ["gamma", "epsilon"];
export const SLEIGHT_FLAG = "sleight";

// The conditions a sleight can leave on its target (Core p.226); "impaired" goes one level deeper,
// -10 a level, as often as the sleight applies.
export const SLEIGHT_CONDITIONS = ["blinded", "confused", "dazed", "deafened", "grappled", "immobilized", "impaired", "incapacitated", "prone", "stunned", "unconscious"];

// The senses a sleight can take (Core p.282, Ki Blackout); sight and hearing are conditions of their own.
export const SENSES = ["sight", "hearing", "touch", "smell", "taste", "hunger", "balance", "direction", "proprioception", "facialRecognition", "radar", "lidar", "tRay", "electricalSense", "radiationSense"];
const SENSE_CONDITIONS = { sight: "blinded", hearing: "deafened" };
const LOST_SENSE_MODIFIER = -30;
const LASTING_DURATIONS = ["action", "minutes", "hours", "days", "sustained"];
const SLEIGHT_UNITS = { action: "rounds", minutes: "minutes", hours: "hours", days: "days" };
const AFFECTS = ["target", "async", "both"];
const OVER_TIME_INTERVALS = ["turn", "minute", "hour"];
const CRITICAL_DAMAGE_FACTOR = 2;
const SUPERIOR_RESULTS = [4, 5, 7];
export const PSI_UNSUITABLE = ["synthmorph", "infomorph", "bot", "vehicle"];
const PSI_CYBERBRAIN_MODIFIER = -30;
const PSI_ANIMAL_MODIFIER = -30;
const PSI_TOUCH_MODIFIER = 20;
const SLEIGHT_ARMOR = ["mental", "energy", "kinetic"];
const SKILL_BOOST = 10;
// The id of the bonus a lent skill offers for the async's specialization.
const LENT_SPEC = "lentSpec";
// The landing rules that are about a mental disorder.
const DISORDER_RULES = ["lendDisorder", "calmDisorder"];
// House rule: Core p.276 doubles a critical's effect. Damage still does, in the damage formula.
const CRITICAL_EFFECT_FACTOR = 4;

/**
 * What an animal costs an async's roll against it: -30, nothing with Zoosemiotics (Core p.76, p.276).
 * @param {Actor|null} async - The async
 * @param {String[]} kinds - What the target counts as
 * @returns {Number} The modifier
 */
export function animalModifier(async, kinds) {
    return kinds.includes("animal") && !hasTraitNamed(async, PSI_TRAITS.zoosemiotics) ? PSI_ANIMAL_MODIFIER : 0;
}

// Who psi works on (Core p.276-277): biological brains, a cyberbrain or an animal being harder to
// reach, and farther when the target is an async of the same family.
export const PSI_TARGETING = {
    refuses: (actor, kinds) => kinds.find(kind => PSI_UNSUITABLE.includes(kind)) ?? null,
    modifiers: (actor, kinds, async = null) => [
        ...(kinds.includes("cyberbrain") ? [{ text: "ep2e.roll.announce.psi.cyberbrain", value: PSI_CYBERBRAIN_MODIFIER }] : []),
        ...(animalModifier(async, kinds) ? [{ text: "ep2e.roll.announce.psi.animal", value: PSI_ANIMAL_MODIFIER }] : [])
    ],
    doublesRange: actor => (isAsync(actor) && actorStrainFamily(actor) === DEFAULT_STRAIN_FAMILY) || isExsurgent(actor)
};

/**
 * Who a sleight's strain family lets it work on.
 * @param {Item} [sleight] - The sleight
 * @returns {Object} refuses, modifiers and doublesRange
 */
export function sleightTargeting(sleight) {
    return getStrainFamily(sleight?.system?.strainFamily ?? "psi").targeting;
}

/**
 * The armour a damaging sleight meets.
 * @param {Item} sleight - The sleight
 * @returns {String} "mental", "energy" or "kinetic"
 */
export function sleightArmor(sleight) {
    const armor = sleight?.system?.damage?.armorUsed;
    return SLEIGHT_ARMOR.includes(armor) ? armor : "mental";
}

/**
 * The psi-gamma sleight a roll uses, or null for any other roll.
 * @param {Object} context - The roll context, with actor and dataset
 * @returns {Item|null} The sleight
 */
export function gammaSleight(context) {
    if (context?.rolledFrom !== "psiSleight") return null;
    const sleight = context.actor?.items?.get?.(context.dataset?.itemid);
    return LANDING_TYPES.includes(sleight?.system?.psiType) ? sleight : null;
}

/**
 * The pushes a sleight's roll runs with: the one chosen in the dialog, plus the free push a
 * gamma-boosted async (Infection 66+) has selected. The same push from both counts once.
 * @param {Actor} actor - The async
 * @param {String} [manualPush] - The push chosen in the dialog
 * @returns {Set<String>} Push keys, e.g. "range", "effect", "power"
 */
export function gammaPushes(actor, manualPush) {
    const pushes = new Set();
    if (manualPush && manualPush !== "none" && manualPush !== "false") pushes.add(manualPush);
    const systems = actor?.system?.additionalSystems;
    if (systems?.psiGammaBoosted === true && systems?.autoPushSelection && systems.autoPushSelection !== "none") pushes.add(systems.autoPushSelection);
    return pushes;
}

/**
 * A sleight's duration key. Older compendium data wrote "Actions Turns" for action turns.
 * @param {Object} system - The sleight's system data
 * @returns {String} "instant", "action", "minutes", "hours", "days", "sustained" or ""
 */
export function sleightDurationKey(system) {
    const duration = system?.duration ?? "";
    return duration === "Actions Turns" ? "action" : duration;
}

/**
 * How long a temporary sleight lasts (Core p.276): the async's WIL / 5 in the sleight's unit, at
 * least one, doubled by the Increased Duration push. Sustained and instant sleights have no span.
 * @param {Object} system - The sleight's system data
 * @param {Actor} actor - The async
 * @param {Set<String>} pushes - What gammaPushes reported
 * @returns {Object|null} { value, units }, or null without a span
 */
export function sleightSpan(system, actor, pushes = new Set()) {
    const units = SLEIGHT_UNITS[sleightDurationKey(system)];
    if (!units) return null;
    const { durationAptitude } = getStrainFamily(system?.strainFamily ?? DEFAULT_STRAIN_FAMILY).targeting;
    const value = Math.max(1, Math.floor((Number(actor?.system?.aptitudes?.[durationAptitude]?.value) || 0) / 5));
    return { value: pushes.has("duration") ? value * 2 : value, units };
}

/**
 * What a sleight leaves when it lands, read off the sleight at its roll: its blueprint effects'
 * changes, its situational options, who gets them and for how long, the healing it does, or its landing
 * rule - with its query, for the rule that asks one - and the damage it deals over time while it lasts. An instant sleight with options leaves them for good (Core p.276: its effect is permanent
 * and lasts without effort); one with neither healing, a rule nor options leaves nothing behind.
 * @param {Item} sleight - The sleight
 * @param {Actor} actor - The async
 * @param {Set<String>} pushes - What gammaPushes reported
 * @returns {Object|null} The landing data, or null for an instant sleight that leaves nothing
 */
export function sleightLanding(sleight, actor, pushes = new Set()) {
    const system = sleight?.system ?? {};
    const duration = sleightDurationKey(system);
    const heal = sleightHealing(sleight);
    const rule = getLandingRule(system.landingRule) ? system.landingRule : null;
    const rollOptions = Array.isArray(system.rollOptions) ? foundry.utils.deepClone(system.rollOptions) : [];
    if (!heal && !rule && !LASTING_DURATIONS.includes(duration) && !rollOptions.length) return null;
    return {
        rule,
        strainFamily: system.strainFamily ?? "psi",
        uuid: sleight.uuid ?? null,
        itemId: sleight.id ?? null,
        heal,
        pushRange: pushes.has("range"),
        name: sleight.name,
        img: sleight.img ?? null,
        description: system.description ?? "",
        duration,
        span: sleightSpan(system, actor, pushes),
        changes: Array.from(sleight.effects ?? []).flatMap(effect => foundry.utils.deepClone(effect.changes ?? [])).filter(change => change.key !== NPC_ONLY_MARKER),
        rollOptions,
        query: rule === "query" ? queryData(system.query) : null,
        overTime: sleightOverTime(system),
        affects: AFFECTS.includes(system.affects) ? system.affects : "target",
        repeat: system.repeatPerSuperior === true,
        multiplier: pushes.has("effect") ? 2 : 1,
        condition: SLEIGHT_CONDITIONS.includes(system.condition) ? system.condition : null
    };
}

/**
 * Whether a sleight lasts beyond its landing: for a span of time or while it is sustained.
 * @param {Object} system - The sleight's system data
 * @returns {Boolean} True for a lasting sleight
 */
export function sleightLasts(system) {
    return LASTING_DURATIONS.includes(sleightDurationKey(system));
}

/**
 * The damage a lasting sleight deals to its target over time, as set on the sleight.
 * @param {Object} system - The sleight's system data
 * @returns {Object|null} damage ({d10, d6, bonus} per tick), interval, pain and halvedBy (the name of the ware that halves it); null without any
 */
export function sleightOverTime(system) {
    const overTime = system?.overTime ?? {};
    if (!sleightLasts(system) || !diceFormula(overTime.damage)) return null;
    return {
        damage: { d10: Number(overTime.damage.d10) || 0, d6: Number(overTime.damage.d6) || 0, bonus: Number(overTime.damage.bonus) || 0 },
        interval: OVER_TIME_INTERVALS.includes(overTime.interval) ? overTime.interval : "turn",
        pain: overTime.pain === true,
        halvedBy: String(overTime.halvedBy ?? "").trim()
    };
}

/**
 * The ware a sleight's damage over time can be halved by, for the sheet: the names in the
 * compendiums, and the one set on the sleight when it is not among them.
 * @param {String} current - The name set on the sleight
 * @returns {Object[]} value, label and selected per name
 */
export function overTimeHalvers(current) {
    const chosen = String(current ?? "").trim();
    const names = CONFIG.compendiumList?.names?.ware ?? [];
    const listed = chosen && !names.includes(chosen) ? [chosen, ...names] : names;
    return listed.map(name => ({ value: name, label: name, selected: name === chosen }));
}

/**
 * A sleight's damage over time at the strength it landed with.
 * @param {Object|null} overTime - What sleightOverTime read
 * @param {Number} factor - The factor on each tick's damage
 * @returns {Object|null} The same with its damage multiplied; null without damage over time
 */
export function scaledOverTime(overTime, factor = 1) {
    if (!overTime) return null;
    const times = Number(factor) || 1;
    return { ...overTime, damage: { d10: overTime.damage.d10 * times, d6: overTime.damage.d6 * times, bonus: overTime.damage.bonus * times } };
}

/**
 * Whether the body an actor acts through carries ware of a name, compared without regard to case.
 * @param {Actor} actor - The actor
 * @param {String} name - The ware's name
 * @returns {Boolean} True when it does
 */
export function wearsWare(actor, name) {
    const wanted = String(name ?? "").trim().toLowerCase();
    if (!wanted) return false;
    return Array.from(actor?.items ?? []).some(item => item.type === "ware" && String(item.name ?? "").trim().toLowerCase() === wanted && boundToActiveBody(actor, item));
}

/**
 * Half of a tick's damage, rounded up.
 * @param {Number} total - The tick's damage
 * @returns {Number} Its half
 */
function halvedTick(total) {
    return Math.ceil((Number(total) || 0) / 2);
}

/**
 * Brings a sleight's damage over time up to the world time: the ticks that came due since the last
 * settling are rolled together and dealt one by one. Armour does not protect; ware named on the
 * sleight halves each tick. A sleight that hurts leaves a pain effect with every settling
 * (Core p.216), unless Pain Tolerance II shrugs it off. The progress is written before anything is
 * rolled, so a second run finds nothing left to do.
 * @param {Actor} actor - The actor the effect is on
 * @param {ActiveEffect} effect - The sleight's effect
 * @param {Number} [now] - The world time
 * @returns {Promise<Object|null>} ticks and dealt (the damage of each), or null when nothing was due
 */
export async function settleSleightOverTime(actor, effect, now = game.time.worldTime) {
    const flag = effect?.getFlag?.("eclipsephase", SLEIGHT_FLAG);
    if (!flag?.overTime || effect.disabled || inheritedCopy(actor, effect)) return null;
    const done = Number(flag.overTimeState?.ticks) || 0;
    const ticks = damageTicksDue(flag.overTime, effect, now) - done;
    if (ticks <= 0) return null;

    await effect.update({ [`flags.eclipsephase.${SLEIGHT_FLAG}.overTimeState.ticks`]: done + ticks });
    const tolerance = Number(actor.system?.additionalSystems?.painTolerance) || 0;
    const hurts = flag.overTime.pain && tolerance < 2;
    const dealt = await dealTickDamage(actor, {
        name: flag.sleightName ?? effect.name,
        mention: sleightMention({ sleightName: flag.sleightName ?? effect.name, asyncUuid: flag.asyncUuid, targetUuid: flag.targetUuid ?? actor.uuid, attackId: flag.attackId, willing: flag.willing }),
        whisper: [...new Set([...defenders(actor), ...gmList()])],
        damage: flag.overTime.damage,
        adjust: wearsWare(actor, flag.overTime.halvedBy) ? halvedTick : null,
        notes: hurts ? [game.i18n.format("ep2e.chat.damage.pain", { name: actor.name })] : []
    }, ticks);
    if (hurts) await sufferPain(actor, tolerance, { renew: true });
    return { ticks, dealt };
}

/**
 * Lets the sleights' damage over time run on the world clock, as one source of its ticks.
 * @returns {void}
 */
export function registerSleightOverTime() {
    registerOverTimeSource("sleight", {
        has: effect => !!effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.overTime,
        settle: settleSleightOverTime
    });
}

/**
 * The condition a sleight leaves at its potency: Impaired one level per time it applies, -30 at most.
 * @param {String|null} condition - The sleight's condition
 * @param {Object} potency - What sleightPotency reported
 * @returns {String|null} The condition id
 */
export function sleightCondition(condition, { count = 1, factor = 1 } = {}) {
    if (condition !== "impaired") return condition ?? null;
    return `impaired${Math.min(3, count * factor) * 10}`;
}

/**
 * How strongly a landing sleight works: once, plus once per superior success when its effect
 * repeats, all times four on a critical success and doubled by the Increased Effect push.
 * @param {Object} landing - What sleightLanding read
 * @param {Number} result - The async's result tier
 * @returns {Object} count (how often the effect applies), superior (the superior successes), factor, and damage (the factor on damage over time, which a critical success only doubles)
 */
export function sleightPotency(landing, result) {
    const superior = result === 5 ? 2 : result === 4 ? 1 : 0;
    const count = 1 + (landing?.repeat ? superior : 0);
    const multiplier = landing?.multiplier ?? 1;
    return { count, superior, factor: (isCriticalSuccess(result) ? CRITICAL_EFFECT_FACTOR : 1) * multiplier, damage: (isCriticalSuccess(result) ? CRITICAL_DAMAGE_FACTOR : 1) * multiplier };
}

/**
 * A blueprint value of a base and a step per superior success at a sleight's potency.
 * @param {String} text - The value as authored, e.g. "-4 - 2 * @superior"
 * @param {Object} potency - What sleightPotency reported
 * @returns {Number|null} The value, or null when the text is no such value
 */
export function steppedValue(text, { superior = 0, factor = 1 } = {}) {
    const parts = steppedParts(text);
    return parts ? (parts.base + parts.step * superior) * factor : null;
}

/**
 * The dice formula a blueprint value rolls with at a sleight's potency: "1d6" once per count is
 * "2d6" for two, a bonus counted as often, and the whole doubled where the factor says.
 * @param {String} text - The value as authored, e.g. "1d6" or "2d10+5"
 * @param {Object} potency - What sleightPotency reported
 * @returns {String|null} The formula, or null when the value is no dice formula
 */
export function scaledFormula(text, { count, factor }) {
    const match = String(text ?? "").trim().match(/^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);
    if (!match) return null;
    const dice = `${(Number(match[1]) || 1) * count}d${match[2]}`;
    const formula = match[4] ? `${dice} ${match[3]} ${Number(match[4]) * count}` : dice;
    return factor > 1 ? `(${formula}) * ${factor}` : formula;
}

/**
 * A blueprint value scaled by a sleight's potency. A number is multiplied; a value with a step per
 * superior success is counted as steppedValue reads it; a dice formula such as "1d6" is rolled
 * once, as scaledFormula reads it.
 * @param {String|Number} value - The value as authored
 * @param {Object} potency - What sleightPotency reported
 * @returns {Promise<String|Number>} The value to apply
 */
export async function scaledValue(value, potency) {
    const text = String(value ?? "").trim();
    if (/^[+-]?\d+(\.\d+)?$/.test(text)) return Number(text) * potency.count * potency.factor;
    const stepped = steppedValue(text, potency);
    if (stepped !== null) return stepped;
    const formula = scaledFormula(text, potency);
    if (!formula) return value;
    return (await new Roll(formula).evaluate()).total;
}

/**
 * The effect a landing sleight puts on one side. On the async, when only the async gains from it,
 * it is named after the target and so are its options. Only added changes scale (a change's type
 * "add", or mode 2 before Foundry 14). Damage over time goes with the effect on the target.
 * @param {Object} landing - What sleightLanding read
 * @param {Object} potency - What sleightPotency reported
 * @param {Object} context - target (the actor it was aimed at), onAsync, attackId, defenceId, inField (the target stands in the sleight's field), willing (the target let it work)
 * @returns {Promise<Object>} The ActiveEffect data
 */
export async function sleightEffectData(landing, potency, { target, onAsync = false, attackId = null, defenceId = null, inField = false, willing = false }) {
    const named = onAsync && landing.affects === "async" && target;
    const name = named ? game.i18n.format("ep2e.psi.sleightEffect.against", { sleight: landing.name, target: target.name }) : landing.name;
    const changes = [];
    for (const change of landing.changes ?? []) {
        const added = change.type ? change.type === "add" : Number(change.mode ?? 2) === 2;
        changes.push({ ...change, value: added ? String(await scaledValue(change.value, potency)) : change.value });
    }
    const condition = onAsync ? null : sleightCondition(landing.condition, potency);
    if (condition) changes.push(...conditionStatusEffects().find(status => status.id === condition).changes);
    const rule = getLandingRule(landing.rule);
    const choosing = rule?.bindsSkill || rule?.bindsChoice;
    const rollOptions = [];
    for (const option of landing.rollOptions ?? []) rollOptions.push({ ...option, value: await scaledValue(option.value, potency) });
    return timedEffectData({
        name,
        img: condition ? conditionEntry(condition).img : landing.img,
        origin: landing.uuid,
        description: landing.description,
        changes,
        statuses: condition ? [condition] : [],
        ...(condition ? { showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS } : {}),
        span: landing.span,
        flags: {
            effectKey: SLEIGHT_FLAG,
            [SLEIGHT_FLAG]: {
                key: choosing && attackId ? `${landing.name}:${attackId}` : sleightKey(landing, named ? target : null),
                name,
                sleightName: landing.name,
                against: named ? target.name : null,
                targetUuid: target?.uuid ?? null,
                asyncUuid: landing.asyncUuid ?? null,
                willing: willing === true,
                sustained: landing.duration === "sustained",
                inField: inField === true,
                attackId,
                defenceId,
                rollOptions,
                overTime: onAsync ? null : scaledOverTime(landing.overTime, potency.damage),
                overTimeState: { ticks: 0 },
                choice: choosing ? { rule: landing.rule, skillKey: null, skillName: null } : null,
                breaksContact: !onAsync && rule?.breaksContact === true
            },
            ...(!onAsync && rule?.givesControl === true && landing.asyncUuid ? { [CONTROL_FLAG]: landing.asyncUuid } : {})
        }
    });
}

/**
 * What makes two landings of a sleight the same, so the second renews the first rather than
 * stacking with it: the sleight's name, and on the async the target it is about.
 * @param {Object} landing - What sleightLanding read
 * @param {Actor|null} target - The target, when the effect is named after it
 * @returns {String} The key
 */
function sleightKey(landing, target) {
    return target ? `${landing.name}:${target.uuid}` : landing.name;
}

/**
 * The effect a landing puts on when it renews its own earlier one - a pool point changed the
 * async's result: damage over time goes on from where it stood, so no tick is dealt twice, and a
 * field keeps whom it reached.
 * @param {Object|null} data - The effect to put on
 * @param {ActiveEffect[]} renewed - The effects it replaces
 * @returns {Object|null} The data, with the earlier effect's start and ticks where it carries on
 */
function carryingOn(data, renewed) {
    const flag = data?.flags?.eclipsephase?.[SLEIGHT_FLAG];
    if (!flag?.attackId) return data;
    const same = renewed.filter(effect => effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.attackId === flag.attackId);
    const ticking = flag.overTime ? same.find(effect => !!effect.getFlag("eclipsephase", SLEIGHT_FLAG).overTime) : null;
    const field = same.map(effect => effect.getFlag("eclipsephase", FIELD_FLAG)).find(Boolean);
    if (!ticking && !field) return data;
    const kept = foundry.utils.deepClone(data);
    if (ticking) {
        kept.start = ticking.toObject().start;
        kept.flags.eclipsephase[SLEIGHT_FLAG].overTimeState = { ticks: Number(ticking.getFlag("eclipsephase", SLEIGHT_FLAG).overTimeState?.ticks) || 0 };
    }
    if (field) kept.flags.eclipsephase[FIELD_FLAG] = foundry.utils.deepClone(field);
    return kept;
}

/**
 * Puts a sleight's effect on an actor, replacing the one it renews, or takes effects off again: those
 * of one defence when a pool point turned it, or those of one attack - on one target, or all - when
 * its sustaining ends. What an async has once for all targets of a sustained sleight is left to
 * settleOwnSide. The active GM does it where this user may not. Two landings at once come one after
 * the other, so the second renews what the first left.
 * @param {Object} request - actorUuid, and data (the effect, with its key), defenceId, or attackId
 *   with an optional targetUuid
 * @returns {Promise<Boolean>} True when done or handed to the GM
 */
export async function setSleightEffect({ actorUuid, data = null, defenceId = null, attackId = null, targetUuid = null }) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor) return false;
    if (!actor.isOwner) return relayToActiveGM("sleightEffect", { actorUuid, data, defenceId, attackId, targetUuid });
    const ended = await inSustainTurn(() => writeSleightEffect(actor, { data, defenceId, attackId, targetUuid }));
    for (const field of ended) await endField(field);
    return true;
}

/**
 * Writes what setSleightEffect was asked for to an actor.
 * @param {Actor} actor - The actor
 * @param {Object} request - data, defenceId, attackId and targetUuid, as setSleightEffect takes them
 * @returns {Promise<Object[]>} The fields of earlier attacks that end with the effects replaced
 */
async function writeSleightEffect(actor, { data, defenceId, attackId, targetUuid }) {
    const key = data?.flags?.eclipsephase?.[SLEIGHT_FLAG]?.key ?? null;
    const renewed = Array.from(actor.effects).filter(effect => key && effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.key === key);
    const taken = Array.from(actor.effects).filter(effect => {
        const flag = effect.getFlag?.("eclipsephase", SLEIGHT_FLAG);
        if (!flag || renewed.includes(effect) || sharedOwnSide(actor, flag)) return false;
        if (defenceId && flag.defenceId === defenceId) return true;
        return !!attackId && flag.attackId === attackId && (!targetUuid || flag.targetUuid === targetUuid);
    });
    const placed = carryingOn(data, renewed);
    const replaced = renewed.map(effect => effect.getFlag("eclipsephase", FIELD_FLAG)).filter(field => field?.attack && field.attack.id !== data?.flags?.eclipsephase?.[SLEIGHT_FLAG]?.attackId);
    if (renewed.length) await actor.deleteEmbeddedDocuments("ActiveEffect", renewed.map(effect => effect.id), { [CASCADE_OPTION]: false });
    if (taken.length) await actor.deleteEmbeddedDocuments("ActiveEffect", taken.map(effect => effect.id));
    if (placed) await actor.createEmbeddedDocuments("ActiveEffect", [placed]);
    return replaced;
}

/**
 * The async's result a sleight lands with: what the attack card shows now, so a pool point spent on
 * the psi test after the targets were sent counts; the result stored with the attack otherwise.
 * @param {Object} attack - The attack
 * @returns {Number} The result tier
 */
function landingResult(attack) {
    const card = attack.messageId ? game.messages.get(attack.messageId) : null;
    const shown = card ? Number(attackRoll(card).result) : NaN;
    return Number.isFinite(shown) ? shown : Number(attack.roll?.result);
}

/**
 * Puts a landing sleight's effect on the side or sides it works on.
 * @param {Object} attack - The attack, with payload.landing
 * @param {Actor} target - The target it landed on
 * @param {Number} result - The async's result tier
 * @param {String|null} defenceId - The defence it came through
 * @returns {Promise<void>} Resolves once every side has it
 */
async function applyLanding(attack, target, result, defenceId) {
    const landing = attack.payload?.landing;
    if (!landing) return;
    const async = attack.actorUuid ? await fromUuid(attack.actorUuid) : null;
    const potency = sleightPotency(landing, result);
    if (landing.heal) {
        const origin = attack.messageId ? game.messages.get(attack.messageId) : null;
        const seen = followUpVisibility(origin, [target]);
        await healFromSleight({ actorUuid: target.uuid, formula: healingFormula(landing.heal, potency), target: landing.heal.target, sleightName: landing.name, asyncUuid: attack.actorUuid ?? null, attackId: attack.id ?? null, willing: attack.willing === true, whisper: seen.whisper, blind: seen.blind });
        return;
    }
    const rule = getLandingRule(landing.rule);
    if (rule?.instant) {
        await rule.onLand({ attack, target, async, landing, result });
        return;
    }
    const centre = attack.field?.tracked === true && !!async && target.uuid === async.uuid;
    const left = centre ? fieldCentreLanding(landing) : landing;
    const sides = left.affects === "both" ? [target, async] : left.affects === "async" ? [async] : [target];
    for (const side of new Set(sides.filter(Boolean))) {
        const data = await sleightEffectData({ ...left, asyncUuid: async?.uuid ?? null }, potency, { target, onAsync: side === async, attackId: attack.id ?? null, defenceId, willing: attack.willing === true });
        await setSleightEffect({ actorUuid: side.uuid, data });
    }
    if (rule && !centre) await rule.onLand({ attack, target, async, landing, result });
    if (landing.duration !== "sustained" || !async) return;
    for (const record of sustainRecords(async)) {
        const flag = record.getFlag("eclipsephase", SUSTAIN_FLAG);
        if (flag.attackId !== attack.id && flag.sleightName === landing.name && (flag.targets ?? []).some(entry => entry.uuid === target.uuid)) {
            await setSustainTarget({ actorUuid: async.uuid, attackId: flag.attackId, targetUuid: target.uuid, add: false, recast: true });
        }
    }
    await setSustainTarget({ actorUuid: async.uuid, attackId: attack.id ?? null, landing, targetUuid: target.uuid, targetName: target.name, add: true });
}

/**
 * Carries out a sleight without damage on one target after their defence (Core p.276): the
 * outcome is noted on the cards, and a sleight that lasts leaves its effect on the side it works
 * on - the target, the async, or both. A pool point that turned the defence takes the earlier
 * landing back first.
 * @param {Object} attack - The attack, with payload.landing and roll
 * @param {Actor} target - The target
 * @param {String} outcome - "hit" or "none"
 * @param {Object} [options] - kind, byPool and defenceId, as attacks.js passes them
 * @returns {Promise<*>} What noting the defence reported
 */
export async function landSleight(attack, target, outcome, options = {}) {
    const { byPool = false, defenceId = null } = options;
    const async = attack.actorUuid ? await fromUuid(attack.actorUuid) : null;
    if (byPool && defenceId) {
        for (const side of new Set([target, async].filter(Boolean))) await setSleightEffect({ actorUuid: side.uuid, defenceId });
    }
    const noted = await noteDefence(attack, target, outcome, options);
    if (outcome !== "none") await applyLanding(attack, target, landingResult(attack), defenceId);
    return noted;
}

/**
 * The card a sleight's landing rule posts: the async's choice of a skill or a running substance, the
 * GM's note for an error they place, or the target's note that a complex action now recharges.
 * @param {Object} attack - The attack
 * @param {Actor} target - The target it landed on
 * @param {Actor|null} async - The async
 * @param {Object} landing - What sleightLanding read
 * @param {Number} result - The async's result tier
 * @returns {Promise<void>} Resolves once the card is posted
 */
async function offerLandingChoice(attack, target, async, landing, result) {
    const potency = sleightPotency(landing, result);
    const extra = landing.rule === "boostSkill" ? { bonus: SKILL_BOOST * potency.count * potency.factor } : ["lendSkill", "lendDisorder"].includes(landing.rule) ? { asyncUuid: async?.uuid ?? null } : {};
    const names = { target: target.name, async: async?.name ?? "", sleight: landing.name };
    const card = { icon: "fa-brain", color: "--iconBlue" };
    if (landing.rule === "recharge") {
        await postCard(target, { ...card, headline: game.i18n.format("ep2e.psi.choice.recharge", { ...names, sleight: mentionFor(attack, target, landing.name) }) }, {}, [...new Set([...defenders(target), ...gmList()])]);
        return;
    }
    if (landing.rule === "failSkill" && !SUPERIOR_RESULTS.includes(result)) {
        await postCard(target, { ...card, headline: game.i18n.format("ep2e.psi.choice.errorGM", names) }, {}, gmList());
        return;
    }
    await postCard(async, { ...card, headline: game.i18n.format(`ep2e.psi.choice.${landing.rule}`, names), button: { action: "sleightChoice", label: game.i18n.localize(`ep2e.psi.choice.${landing.rule}Button`) }, actorUuid: async?.uuid }, { eclipsephase: { sleightChoice: { rule: landing.rule, targetUuid: target.uuid, attackId: attack.id ?? null, sleightName: landing.name, ...extra } } }, [...new Set([...defenders(async), ...gmList()])]);
}

/**
 * The skills an actor can be tested with, under the key a roll of them carries. The Psi skill is
 * left out while the actor has no Psi.
 * @param {Actor} actor - The actor
 * @returns {Object[]} id and label per skill, by label
 */
export function skillEntries(actor) {
    const system = actor?.system ?? {};
    const withPsi = isAsync(actor);
    const common = [system.skillsIns, system.skillsMox, system.skillsVig].flatMap(group => Object.entries(group ?? {})).filter(([key]) => withPsi || key !== "psi").map(([key, skill]) => ({ id: key.toLowerCase(), label: game.i18n.localize(skill.name) }));
    const own = Array.from(actor?.items ?? []).filter(item => ["specialSkill", "knowSkill"].includes(item.type)).map(item => ({ id: item.name.toLowerCase(), label: item.name }));
    return [...common, ...own].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Asks for what a landing rule's card leaves open and hands it on.
 * @param {ChatMessage} message - The card
 * @returns {Promise<Boolean>} True when something was chosen
 */
export async function chooseFromCard(message) {
    const choice = message?.getFlag?.("eclipsephase", "sleightChoice");
    const target = choice?.targetUuid ? await fromUuid(choice.targetUuid) : null;
    if (!target) return false;
    const definition = getLandingRule(choice?.rule);
    if (!definition?.choose) return false;
    return definition.choose({ message, target, request: { ...choice, messageId: message.id } });
}

/**
 * Asks which running substance Alter Effect changes, and how.
 * @param {Object} context - target and request
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseSubstance({ target, request }) {
    const running = Array.from(target.effects ?? []).filter(effect => effect.getFlag?.("eclipsephase", "dose") && Number(effect.duration?.value) > 0);
    if (!running.length) {
        ui.notifications.warn(game.i18n.format("ep2e.psi.choice.noSubstance", { target: target.name }));
        return false;
    }
    const altered = await searchableListSelection(running.map(effect => ({ id: effect.id, label: effect.name })), "ep2e.psi.choice.alterHeader", "ep2e.psi.choice.alterCopy", {
        listQuestion: "ep2e.psi.choice.alterQuestion",
        answers: [{ action: "1.5", label: "ep2e.psi.choice.longer" }, { action: "0.5", label: "ep2e.psi.choice.shorter" }]
    });
    if (altered?.cancelled || !altered?.selection || !altered.answer) return false;
    return applySleightChoice({ ...request, effectId: altered.selection, factor: Number(altered.answer) });
}

/**
 * Asks how an induced error strikes: as a superior failure or on a chosen skill.
 * @param {Object} context - target and request
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseError({ target, request }) {
    const entries = skillEntries(target);
    const error = await searchableListSelection(entries, "ep2e.psi.choice.errorHeader", "ep2e.psi.choice.skillCopy", {
        listMode: { copy: "ep2e.psi.choice.errorCopy", options: [{ id: "superior", label: "ep2e.psi.choice.superiorFailure" }, { id: "skill", label: "ep2e.psi.choice.failSkillOption", enablesList: true }] }
    });
    if (error?.cancelled) return false;
    if (error?.mode === "superior") return applySleightChoice({ ...request, superiorFailure: true });
    if (!error?.selection) return false;
    return applySleightChoice({ ...request, skillKey: error.selection, skillName: entries.find(entry => entry.id === error.selection)?.label ?? error.selection });
}

/**
 * Asks which skill a sleight blocks.
 * @param {Object} context - target and request
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseBlockedSkill({ target, request }) {
    const entries = skillEntries(target);
    const skillKey = await selectFromSearchableList(entries, "ep2e.psi.choice.skillHeader", "ep2e.psi.choice.skillCopy");
    if (!skillKey) return false;
    return applySleightChoice({ ...request, skillKey, skillName: entries.find(entry => entry.id === skillKey)?.label ?? skillKey });
}

/**
 * Asks which physical skill a sleight raises.
 * @param {Object} context - target and request
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseBoostedSkill({ target, request }) {
    const entries = Object.entries(target.system?.skillsVig ?? {}).map(([key, skill]) => ({ id: key, label: game.i18n.localize(skill.name) })).sort((a, b) => a.label.localeCompare(b.label));
    const skillKey = await selectFromSearchableList(entries, "ep2e.psi.choice.skillHeader", "ep2e.psi.choice.boostCopy");
    if (!skillKey) return false;
    return applySleightChoice({ ...request, skillKey, skillName: entries.find(entry => entry.id === skillKey)?.label ?? skillKey });
}

/**
 * The skills an async can lend a target: its own, at half their value, rounded down. Skills it has
 * no points in are left out, as are those it only has on loan, and the Psi skill goes only to a
 * target with Psi.
 * @param {Actor} async - The async
 * @param {Actor} target - The target
 * @returns {Object[]} id, label and lent per skill, by label; lent holds the value, the async's
 *   specialization, and group with key for a fixed skill or type, name and item for an item
 */
export function lendableSkills(async, target) {
    const system = async?.system ?? {};
    const psiFits = isAsync(target);
    const fixed = ["skillsIns", "skillsMox", "skillsVig"].flatMap(group => Object.entries(system[group] ?? {})
        .filter(([key, skill]) => Number(skill.value) > 0 && (key !== "psi" || psiFits))
        .map(([key, skill]) => ({ id: key.toLowerCase(), label: game.i18n.localize(skill.name), lent: { group, key, value: Math.floor((Number(skill.roll) || 0) / 2), spec: String(skill.specname ?? "").trim() } })));
    const own = Array.from(async?.items ?? [])
        .filter(item => ["specialSkill", "knowSkill"].includes(item.type) && Number(item.system?.value) > 0 && !item.getFlag?.("eclipsephase", GRANTED_BY_FLAG))
        .map(item => ({ id: item.name.toLowerCase(), label: item.name, lent: { type: item.type, name: item.name, value: Math.floor(ownItemSkill(async, item) / 2), spec: String(item.system?.specname ?? "").trim(), item: { name: item.name, type: item.type, img: item.img, system: { ...foundry.utils.deepClone(item.system), value: 0, specname: "" } } } }));
    return [...fixed, ...own].filter(entry => entry.lent.value > 0).sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Asks which of the async's skills a sleight lends its target.
 * @param {Object} context - target and request, with the async's uuid
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseLentSkill({ target, request }) {
    const async = request.asyncUuid ? await fromUuid(request.asyncUuid) : null;
    const entries = async ? lendableSkills(async, target) : [];
    if (!entries.length) {
        ui.notifications.warn(game.i18n.format("ep2e.psi.choice.noSkill", { async: async?.name ?? "" }));
        return false;
    }
    const skillKey = await selectFromSearchableList(entries.map(({ id, label, lent }) => ({ id, label: `${label} (${lent.value})` })), "ep2e.psi.choice.skillHeader", "ep2e.psi.choice.lendCopy");
    if (!skillKey) return false;
    const entry = entries.find(candidate => candidate.id === skillKey);
    return applySleightChoice({ ...request, skillKey, skillName: entry.label, lent: entry.lent });
}

/**
 * What a lent skill writes on the sleight's effect: the floor row of a fixed skill or the note of an
 * item skill, and the async's specialization as a bonus offered on tests of that skill.
 * @param {Object} lent - What lendableSkills gave for the skill
 * @param {String} skillKey - The key a roll of the skill carries
 * @param {Object[]} rollOptions - The bonuses the effect offers already
 * @returns {Object} The update
 */
function lentSkillUpdate(lent, skillKey, rollOptions) {
    const spec = lent.spec ? { [`flags.eclipsephase.${SLEIGHT_FLAG}.rollOptions`]: [...rollOptions.filter(option => option.id !== LENT_SPEC), { id: LENT_SPEC, label: lent.spec, value: 10, appliesTo: [skillKey] }] } : {};
    if (lent.group) return { ...spec, "system.changes": [{ key: skillFloorKey(lent.group, lent.key), type: "upgrade", value: String(lent.value) }] };
    return { ...spec, [`flags.eclipsephase.${LENT_SKILL_FLAG}`]: { type: lent.type, name: lent.name, value: lent.value } };
}

/**
 * Gives the target a copy of a lent item skill it does not have, lent by the sleight's effect. A
 * copy an effect being renewed had lent passes on to the new effect.
 * @param {Actor} target - The target
 * @param {ActiveEffect} effect - The sleight's effect
 * @param {Object} lent - What lendableSkills gave for the skill
 * @param {ActiveEffect[]} renewed - The effects this one replaces
 * @returns {Promise<void>} Resolves once the target has the skill
 */
async function lendMissingSkill(target, effect, lent, renewed) {
    const earlier = renewed.map(other => other.id);
    const passed = Array.from(target.items).filter(item => earlier.includes(item.getFlag?.("eclipsephase", GRANTED_BY_FLAG)));
    for (const item of passed) await item.update({ [`flags.eclipsephase.${GRANTED_BY_FLAG}`]: effect.id });
    if (!lent.item || Array.from(target.items).some(item => item.type === lent.type && item.name.toLowerCase() === lent.name.toLowerCase())) return;
    await lendItems(target, effect, [lent.item]);
}

/**
 * The mental disorders among an actor's traits.
 * @param {Actor} actor - The actor
 * @param {Object} [options] - own: leave out those an effect lent; active: leave out those an
 *   effect relieves the actor of
 * @returns {Item[]} The traits, by name
 */
export function disordersOf(actor, { own = false, active = false } = {}) {
    return Array.from(actor?.items ?? [])
        .filter(item => item.type === "traits" && item.system?.disorder === true)
        .filter(item => !own || !item.getFlag?.("eclipsephase", GRANTED_BY_FLAG))
        .filter(item => !active || !itemSuppressor(actor, item))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The disorders a sleight's card offers: the async's own for one that shares a disorder, with the
 * copy the target gets, and the target's unrelieved ones for one that relieves a disorder.
 * @param {String} rule - lendDisorder or calmDisorder
 * @param {Actor|null} async - The async
 * @param {Actor} target - The target
 * @returns {Object[]} Per disorder id, label and chosen (what the choice adds to the request)
 */
export function disorderChoices(rule, async, target) {
    if (rule !== "lendDisorder") return disordersOf(target, { active: true }).map(item => ({ id: item.id, label: item.name, chosen: { traitName: item.name, traitId: item.id } }));
    return disordersOf(async, { own: true }).map(item => {
        const data = item.toObject();
        const system = { ...data.system, ego: true, morph: false, boundTo: null };
        return { id: item.id, label: item.name, chosen: { traitName: item.name, trait: { name: data.name, type: data.type, img: data.img, system, effects: data.effects ?? [] } } };
    });
}

/**
 * Asks which disorder a sleight shares with its target or relieves it of.
 * @param {Object} context - target and request, with the async's uuid where it shares its own
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseDisorder({ target, request }) {
    const lending = request.rule === "lendDisorder";
    const async = lending && request.asyncUuid ? await fromUuid(request.asyncUuid) : null;
    const entries = disorderChoices(request.rule, async, target);
    if (!entries.length) {
        ui.notifications.warn(game.i18n.format("ep2e.psi.choice.noDisorder", { name: (lending ? async : target)?.name ?? "" }));
        return false;
    }
    const id = await selectFromSearchableList(entries, "ep2e.psi.choice.disorderHeader", `ep2e.psi.choice.${request.rule}Copy`);
    const entry = entries.find(candidate => candidate.id === id);
    return entry ? applySleightChoice({ ...request, ...entry.chosen }) : false;
}

/**
 * Carries out the choice of a disorder: the target gets a copy of the async's, lent by the
 * sleight's effect, or is relieved of its own for as long as the effect works.
 * @param {ActiveEffect} effect - The sleight's effect on the target
 * @param {Object} request - rule, sleightName and traitName, with trait (the copy) or traitId
 * @param {Actor} target - The target
 * @returns {Promise<String>} The card's text
 */
async function settleDisorder(effect, { rule, sleightName, traitName, trait = null, traitId = null }, target) {
    const name = game.i18n.format("ep2e.psi.choice.effectName", { sleight: sleightName, skill: traitName });
    await effect.update({
        name,
        [`flags.eclipsephase.${SLEIGHT_FLAG}.name`]: name,
        [`flags.eclipsephase.${SLEIGHT_FLAG}.choice`]: { rule, traitName },
        ...(traitId ? { [`flags.eclipsephase.${SUPPRESSED_ITEM_FLAG}`]: traitId } : {})
    });
    if (trait && !Array.from(target.items).some(item => item.type === trait.type && item.name === trait.name)) await lendItems(target, effect, [trait]);
    return game.i18n.format("ep2e.psi.choice.skillChosen", { sleight: sleightName, target: target.name, skill: traitName });
}

/**
 * Carries out a choice made on a landing rule's card, and closes the card with what was chosen. The
 * active GM does it where this user may not.
 * @param {Object} request - rule, targetUuid, attackId, sleightName, messageId, and skillKey with
 *   skillName, or superiorFailure, or effectId with factor; bonus on a skill it raises, lent for a
 *   skill it lends, traitName with trait or traitId for a disorder
 * @returns {Promise<Boolean>} True when done or handed to the GM
 */
export async function applySleightChoice(request) {
    const { rule, targetUuid, attackId, sleightName, messageId, skillKey = null, skillName = null, superiorFailure = false, effectId = null, factor = 1, bonus = 0, lent = null } = request;
    const target = targetUuid ? await fromUuid(targetUuid) : null;
    if (!target) return false;
    const message = messageId ? game.messages.get(messageId) : null;
    if (!target.isOwner || (message && !message.isOwner)) return relayToActiveGM("sleightChoice", request);
    let chosen;
    if (rule === "loseSense" || DISORDER_RULES.includes(rule)) {
        const effect = Array.from(target.effects).find(candidate => {
            const flag = candidate.getFlag?.("eclipsephase", SLEIGHT_FLAG);
            return flag?.choice?.rule === rule && flag.attackId === attackId;
        });
        if (!effect) return false;
        chosen = rule === "loseSense" ? await loseSense(effect, request.sense, sleightName, target) : await settleDisorder(effect, request, target);
    } else if (rule === "alterDuration") {
        const effect = Array.from(target.effects).find(candidate => candidate.id === effectId);
        if (!effect) return false;
        await effect.update({ "duration.value": Math.max(1, Math.round(Number(effect.duration.value) * factor)) });
        chosen = game.i18n.format(factor < 1 ? "ep2e.psi.choice.shortened" : "ep2e.psi.choice.lengthened", { effect: effect.name, target: target.name });
    } else {
        const effect = Array.from(target.effects).find(candidate => {
            const flag = candidate.getFlag?.("eclipsephase", SLEIGHT_FLAG);
            return flag?.choice && flag.attackId === attackId;
        });
        if (!effect) return false;
        if (superiorFailure) {
            const name = game.i18n.format("ep2e.psi.choice.effectName", { sleight: sleightName, skill: game.i18n.localize("ep2e.psi.choice.superiorFailure") });
            await effect.update({ name, [`flags.eclipsephase.${SLEIGHT_FLAG}.name`]: name, [`flags.eclipsephase.${SLEIGHT_FLAG}.choice`]: { rule, skillKey: null, skillName: null, errorKind: "superior" } });
            chosen = game.i18n.format("ep2e.psi.choice.superiorChosen", { sleight: sleightName, target: target.name });
        } else {
            const name = game.i18n.format("ep2e.psi.choice.effectName", { sleight: sleightName, skill: skillName });
            await effect.update({ name, [`flags.eclipsephase.${SLEIGHT_FLAG}.name`]: name, [`flags.eclipsephase.${SLEIGHT_FLAG}.choice`]: { rule, skillKey, skillName }, ...(bonus ? { "system.changes": [{ key: `system.skillsVig.${skillKey}.mod`, type: "add", value: String(bonus) }] } : {}), ...(lent ? lentSkillUpdate(lent, skillKey, effect.getFlag("eclipsephase", SLEIGHT_FLAG).rollOptions ?? []) : {}) });
            const renewed = Array.from(target.effects).filter(other => {
                const earlier = other.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.choice;
                return other.id !== effect.id && earlier?.rule === rule && earlier.skillKey === skillKey;
            });
            if (lent) await lendMissingSkill(target, effect, lent, renewed);
            if (renewed.length) await target.deleteEmbeddedDocuments("ActiveEffect", renewed.map(other => other.id), { [CASCADE_OPTION]: false });
            chosen = game.i18n.format("ep2e.psi.choice.skillChosen", { sleight: sleightName, target: target.name, skill: skillName });
        }
    }
    if (message) await message.update({ content: await foundry.applications.handlebars.renderTemplate(CARD_TEMPLATE, { icon: "fa-brain", headline: chosen, rows: [] }) });
    return true;
}

// The flag of an effect that hands its bearer to the players of another actor for as long as it
// works: that actor's uuid. And the flag on the bearer that keeps what those players had before.
export const CONTROL_FLAG = "control";
export const CONTROLLED_FLAG = "controlled";

/**
 * The players an actor's running effects hand it to: the player owners of every actor such an
 * effect names. An effect that is switched off or has run out hands nothing over.
 * @param {Actor} actor - The controlled actor
 * @returns {String[]} User ids
 */
export function controllers(actor) {
    const ids = new Set();
    for (const effect of actor?.effects ?? []) {
        const uuid = effect.flags?.eclipsephase?.[CONTROL_FLAG];
        if (!uuid || effect.disabled || effect.duration?.expired === true) continue;
        const master = fromUuidSync(uuid);
        if (master) defenders(master).forEach(id => ids.add(id));
    }
    return [...ids].sort();
}

/**
 * Brings the ownership of an unlinked token that had none of its own in line: a copy of its world
 * actor's, with the players its effects name as owners. Foundry does not let a token drop its own
 * ownership again, so the copy stays, marked, and follows the world actor from then on. It is
 * written to the token's own data: an update of the token's actor is compared with what the actor
 * shows, and that follows the world actor by itself while the token's own data does not.
 * @param {Actor} actor - The token's actor
 * @param {String[]} wanted - The players its effects name
 * @param {Boolean} marked - Whether the token is marked as mirroring already
 * @returns {Promise<Boolean>} True when something changed
 */
async function mirrorControl(actor, wanted, marked) {
    const delta = actor.token.delta;
    const own = delta._source?.ownership ?? {};
    const target = { ...(actor.token.baseActor?.ownership ?? {}), ...Object.fromEntries(wanted.map(id => [id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) };
    const same = Object.keys(own).length === Object.keys(target).length && Object.entries(target).every(([id, level]) => own[id] === level);
    if (same) return false;
    const ownership = foundry.data.operators.ForcedReplacement.create(target);
    await delta.update(marked ? { ownership } : { ownership, [`flags.eclipsephase.${CONTROLLED_FLAG}.mirrors`]: true });
    return true;
}

/**
 * Brings an actor's ownership in line with the effects that hand it over: the players they name
 * become owners, and whoever is no longer named gets back what they had. An unlinked token is
 * handed over alone, see mirrorControl. The ownership is always written as a whole, as Foundry's
 * own dialog does: it takes no single entry away. Meant for a GM's client.
 * @param {Actor} actor - The controlled actor
 * @returns {Promise<Boolean>} True when something changed
 */
export async function syncControl(actor) {
    const wanted = controllers(actor);
    const kept = actor.getFlag("eclipsephase", CONTROLLED_FLAG) ?? null;
    const mirrors = kept ? kept.mirrors === true : actor.isToken === true && !actor.token?.delta?._source?.ownership;
    if (mirrors) return wanted.length || kept ? mirrorControl(actor, wanted, !!kept) : false;
    const users = { ...(kept?.users ?? {}) };
    const added = wanted.filter(id => !(id in users));
    const dropped = Object.keys(users).filter(id => !wanted.includes(id));
    if (!added.length && !dropped.length) return false;
    const ownership = { ...actor.ownership };
    for (const id of added) {
        users[id] = ownership[id] ?? null;
        ownership[id] = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    }
    for (const id of dropped) {
        if (users[id] === null) delete ownership[id];
        else ownership[id] = users[id];
        delete users[id];
    }
    const { ForcedDeletion, ForcedReplacement } = foundry.data.operators;
    await actor.update({ ownership: ForcedReplacement.create(ownership), [`flags.eclipsephase.${CONTROLLED_FLAG}`]: wanted.length ? ForcedReplacement.create({ users }) : new ForcedDeletion() });
    return true;
}

// Per controlled actor the hand-over that is under way, so the next one starts from its result.
const controlQueue = new Map();

/**
 * What Foundry does on a player's client when a world actor changes hands, done for an unlinked
 * token's actor too, where Foundry leaves it out: the token is let go, drawn anew where the player
 * no longer owns it, and the next owned token is taken up.
 * @param {Actor} actor - The actor that changed
 * @param {Object} changes - What changed
 * @returns {void}
 */
export function resetTokenControl(actor, changes) {
    if (game.user.isGM || !actor.isToken || !changes || !("ownership" in changes)) return;
    const token = actor.token?.object;
    if (!token) return;
    token.release();
    if (!token.isOwner) token.renderFlags.set({ redraw: true });
    canvas.tokens.cycleTokens(true, true);
}

/**
 * Follows the effects that hand an actor over, on the active GM's client: whenever one is placed,
 * changed or removed, the actor's ownership is brought in line, one change after the other. A
 * token whose ownership mirrors its world actor's follows that actor's ownership too. A player's
 * client resets its hold on an unlinked token that changed hands.
 * @returns {void}
 */
export function registerControlHooks() {
    const queue = actor => {
        const next = (controlQueue.get(actor.uuid) ?? Promise.resolve()).then(() => syncControl(actor)).catch(error => console.error("Eclipse Phase | The hand-over of an actor failed.", error));
        controlQueue.set(actor.uuid, next);
    };
    const follow = effect => {
        if (!isActiveGM() || !effect.flags?.eclipsephase?.[CONTROL_FLAG] || effect.parent?.documentName !== "Actor") return;
        queue(effect.parent);
    };
    for (const event of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(event, follow);
    Hooks.on("updateActor", resetTokenControl);
    Hooks.on("updateActor", (actor, changes) => {
        if (!isActiveGM() || actor.isToken || !changes || !("ownership" in changes)) return;
        for (const token of actor.getDependentTokens?.() ?? []) {
            if (!token.actorLink && token.actor?.getFlag("eclipsephase", CONTROLLED_FLAG)?.mirrors) queue(token.actor);
        }
    });
}

/**
 * Tells the async's players and the GMs that a sleight handed its target over for as long as it
 * lasts. An async no player owns gets no card.
 * @param {Object} context - target, async and landing
 * @returns {Promise<void>} Resolves once the card is posted
 */
async function landControl({ target, async, landing }) {
    const players = async ? defenders(async) : [];
    if (!players.length) return;
    const headline = game.i18n.format("ep2e.psi.control.given", { sleight: landing.name, target: target.name, async: async.name });
    await postCard(async, { icon: "fa-brain", color: "--iconBlue", headline }, {}, [...new Set([...players, ...gmList()])]);
}

const postLandingCard = ({ attack, target, async, landing, result }) => offerLandingChoice(attack, target, async, landing, result);
registerLandingRule("shockEffect", { label: "ep2e.item.aspect.table.landingRule.shockEffect", instant: true, onLand: landShock });
registerLandingRule("painEffect", { label: "ep2e.item.aspect.table.landingRule.painEffect", instant: true, onLand: landPain });
registerLandingRule("loseSense", { label: "ep2e.item.aspect.table.landingRule.loseSense", bindsChoice: true, onLand: postLandingCard, choose: chooseSense });
registerLandingRule("eyeContact", { label: "ep2e.item.aspect.table.landingRule.eyeContact", breaksContact: true, onLand: () => null });
registerLandingRule("blockSkill", { label: "ep2e.item.aspect.table.landingRule.blockSkill", bindsSkill: true, onLand: postLandingCard, choose: chooseBlockedSkill });
registerLandingRule("failSkill", { label: "ep2e.item.aspect.table.landingRule.failSkill", bindsSkill: true, onLand: postLandingCard, choose: chooseError, onReland: context => SUPERIOR_RESULTS.includes(context.result) ? postLandingCard(context) : undefined });
registerLandingRule("boostSkill", { label: "ep2e.item.aspect.table.landingRule.boostSkill", bindsSkill: true, onLand: postLandingCard, choose: chooseBoostedSkill });
registerLandingRule("lendSkill", { label: "ep2e.item.aspect.table.landingRule.lendSkill", bindsSkill: true, onLand: postLandingCard, choose: chooseLentSkill });
registerLandingRule("lendDisorder", { label: "ep2e.item.aspect.table.landingRule.lendDisorder", bindsChoice: true, onLand: postLandingCard, choose: chooseDisorder });
registerLandingRule("control", { label: "ep2e.item.aspect.table.landingRule.control", givesControl: true, onLand: landControl });
registerLandingRule("calmDisorder", { label: "ep2e.item.aspect.table.landingRule.calmDisorder", bindsChoice: true, onLand: postLandingCard, choose: chooseDisorder });
registerLandingRule("recharge", { label: "ep2e.item.aspect.table.landingRule.recharge", instant: true, onLand: postLandingCard });
registerLandingRule("query", { label: "ep2e.item.aspect.table.landingRule.query", instant: true, onLand: landQuery });
registerLandingRule("alterDuration", { label: "ep2e.item.aspect.table.landingRule.alterDuration", instant: true, onLand: postLandingCard, choose: chooseSubstance });

/**
 * The sleight effect on an actor that binds a landing rule to a skill.
 * @param {Actor} actor - The actor
 * @param {String} rule - "blockSkill" or "failSkill"
 * @param {String} skillKey - The key the roll carries
 * @returns {ActiveEffect|null} The effect
 */
function skillRuleEffect(actor, rule, skillKey) {
    if (!skillKey) return null;
    return Array.from(actor?.effects ?? []).find(effect => {
        const choice = effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.choice;
        return choice?.rule === rule && choice.skillKey === skillKey && !effect.disabled;
    }) ?? null;
}

/**
 * Why a skill cannot be used while a sleight blocks it: it may not even be defaulted to. Who may not
 * know the sleight reads that an outside influence blocks it.
 * @param {Actor} actor - The actor
 * @param {String} key - The roll key
 * @returns {String|null} The reason, or null when no sleight blocks the skill
 */
export function blockedSkillReason(actor, key) {
    const effect = skillRuleEffect(actor, "blockSkill", key);
    if (!effect) return null;
    const flag = effect.getFlag("eclipsephase", SLEIGHT_FLAG);
    if (!knowsSleight(flag)) return game.i18n.format("ep2e.psi.choice.blockedForeign", { skill: flag.choice.skillName });
    return game.i18n.format("ep2e.psi.choice.blocked", { skill: flag.choice.skillName, sleight: flag.sleightName });
}

/**
 * A sleight's name on a card about one of its targets, as each reader may know it.
 * @param {Object} attack - The attack: id, actorUuid and willing
 * @param {Actor} target - The target
 * @param {String} sleightName - The sleight
 * @returns {String} The markup
 */
export function mentionFor(attack, target, sleightName) {
    return sleightMention({ sleightName, asyncUuid: attack?.actorUuid ?? null, targetUuid: target?.uuid ?? null, attackId: attack?.id ?? null, willing: attack?.willing === true });
}

/**
 * The oldest effect holding an induced error of one kind that no skill is bound to yet.
 * @param {Actor} actor - The actor
 * @param {String} kind - "auto" or "superior"
 * @returns {ActiveEffect|null} The effect
 */
function oldestInducedError(actor, kind) {
    const held = Array.from(actor?.effects ?? []).filter(effect => {
        const choice = effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.choice;
        return choice?.rule === "failSkill" && !choice.skillKey && (choice.errorKind ?? "auto") === kind && effect.active;
    });
    return held.sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0))[0] ?? null;
}

/**
 * The failures the induced errors on an actor let the GM put on a skill test's card, one per kind
 * however many effects hold it. Using one spends the oldest effect of that kind.
 * @param {Actor} actor - The actor
 * @param {Object} context - skillKey of the test
 * @returns {Object[]} id, label, result, note and spend per failure
 */
export function inducedErrorFailures(actor, { skillKey } = {}) {
    if (!skillKey || String(skillKey).startsWith("system.aptitudes")) return [];
    const kinds = [["auto", TASK_RESULT.FAILURE], ["superior", TASK_RESULT.FAILURE_ONE]];
    return kinds.flatMap(([kind, result]) => {
        const held = oldestInducedError(actor, kind);
        if (!held) return [];
        const sleight = held.getFlag("eclipsephase", SLEIGHT_FLAG).sleightName ?? held.name;
        return [{
            id: `inducedError-${kind}`,
            label: `${game.i18n.localize(`ep2e.psi.choice.errorKind.${kind}`)} (${sleight})`,
            result,
            note: game.i18n.localize("ep2e.psi.choice.forcedFailure"),
            spend: () => actor.deleteEmbeddedDocuments("ActiveEffect", [oldestInducedError(actor, kind).id])
        }];
    });
}

/**
 * Makes the next test with an induced error's skill fail, whatever the dice say.
 * @param {Object} context - The roll context, before its roll
 * @returns {void}
 */
export function forceInducedError(context) {
    const effect = skillRuleEffect(context?.actor, "failSkill", context?.rollType);
    if (!effect) return;
    context.forcedResult = TASK_RESULT.FAILURE;
    context.spentEffect = effect;
    context.flags.failureNote = game.i18n.localize("ep2e.psi.choice.forcedFailure");
}

/**
 * Uses an induced error up once its test is made.
 * @param {Object} context - The roll context, after its roll
 * @returns {Promise<void>} Resolves once it is gone
 */
export async function spendInducedError(context) {
    if (context?.spentEffect) await context.actor.deleteEmbeddedDocuments("ActiveEffect", [context.spentEffect.id]);
}

/**
 * Renews what a sleight left on its targets once a pool point improved the async's result after
 * it had landed - a swap that turns an ordinary success into a superior one strengthens the effect.
 * @param {ChatMessage} message - The psi test's card
 * @param {Number} [result] - The new result tier
 * @returns {Promise<Number>} How many targets it was renewed on
 */
export async function relandAfterSpend(message, result) {
    const attack = message?.getFlag?.("eclipsephase", "roll")?.targetedAttack;
    if (attack?.effect !== "sleight" || !attack.delivered || !attack.payload?.landing) return 0;
    const tier = Number.isFinite(Number(result)) ? Number(result) : landingResult({ ...attack, messageId: message.id });
    const struck = (message.getFlag("eclipsephase", "taskCard")?.targets ?? []).filter(entry => entry.outcome === "hit");
    let renewed = 0;
    for (const entry of struck) {
        const target = await fromUuid(entry.uuid);
        if (!target) continue;
        const async = attack.actorUuid ? await fromUuid(attack.actorUuid) : null;
        const earlier = [target, async].filter(Boolean).flatMap(actor => Array.from(actor.effects ?? []))
            .map(effect => effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)).find(flag => flag?.attackId === attack.id && flag?.targetUuid === target.uuid);
        if (!earlier) continue;
        if (attack.payload.landing.rule) {
            await getLandingRule(attack.payload.landing.rule)?.onReland?.({ attack, target, async, landing: attack.payload.landing, result: tier });
            continue;
        }
        await applyLanding({ ...attack, messageId: message.id }, target, tier, earlier.defenceId ?? null);
        renewed++;
    }
    return renewed;
}

/**
 * Whether a sleight deals damage or stress of its own.
 * @param {Item} sleight - The sleight
 * @returns {Boolean} True when it names a damage value
 */
export function sleightDamages(sleight) {
    const damage = sleight?.system?.damage;
    return !["heal", "none"].includes(damage?.mode) && !!(damage?.d10 || damage?.d6 || damage?.bonus);
}

/**
 * What a sleight does to its target's health as its sheet shows it: "heal", "damage" or "none". A
 * sleight that never chose says "damage" when it names a damage value and "none" otherwise.
 * @param {Item} sleight - The sleight
 * @returns {String} The mode
 */
export function sleightDamageMode(sleight) {
    const damage = sleight?.system?.damage ?? {};
    if (["heal", "none", "damage"].includes(damage.mode)) return damage.mode;
    return damage.d10 || damage.d6 || damage.bonus ? "damage" : "none";
}

/**
 * The healing a sleight does instead of damage - Downtime's stress, Recalibrate's damage - or null.
 * @param {Item} sleight - The sleight
 * @returns {Object|null} target ("physical" or "mental"), d10, d6 and bonus
 */
export function sleightHealing(sleight) {
    const damage = sleight?.system?.damage;
    if (damage?.mode !== "heal" || !(damage.d10 || damage.d6 || damage.bonus)) return null;
    return { target: damage.target === "mental" ? "mental" : "physical", d10: Number(damage.d10) || 0, d6: Number(damage.d6) || 0, bonus: Number(damage.bonus) || 0 };
}

/**
 * The attack a psi-gamma sleight's roll carries: one target, two with the Additional Target push;
 * a willing target does not resist. A field goes to everybody within its radius instead: at once
 * for a sleight that leaves nothing lasting, and through the async's own effect for one that does. Power has the target resist on half their WIL, Penetration
 * halves mental armour. Damaging sleights and the others are told apart, as each goes to its own
 * effect.
 * @param {Object} context - The roll context at preRoll
 * @param {Object} options - damaging: whether to recognise the damaging sleights or the others
 * @returns {Object|null} The attack's data, or null when the roll is no such attack
 */
export function detectSleightAttack(context, { damaging }) {
    const sleight = gammaSleight(context);
    if (!sleight || sleightDamages(sleight) !== damaging) return null;
    const pushes = gammaPushes(context.actor, context.options?.push);
    const rule = sleight.system.targetRule;
    const landing = damaging ? null : sleightLanding(sleight, context.actor, pushes);
    const reach = sleightField(sleight.system, pushes);
    const field = reach ? { ...reach, tracked: fieldTracked(sleight.system, landing) } : null;
    const selfOnly = (rule === "self" || field?.tracked === true) && !!context.actor?.uuid;
    const around = field && !field.tracked ? fieldTargets(context.actor, field, sleight.system.strainFamily ?? "psi") : [];
    const sweep = sweptSense(landing?.changes, pushes, sleight.system.strainFamily ?? "psi");
    if (sweep) landing.changes = reachingChanges(landing.changes, sweep);
    return {
        targets: field && !field.tracked ? ANY_TARGETS : pushes.has("target") && !selfOnly ? 2 : 1,
        area: false,
        sleightName: sleight.name,
        strainFamily: sleight.system.strainFamily ?? "psi",
        willing: context.options?.willing === true || context.options?.willing === "on" || (field?.unresisted === true && !field.tracked),
        ...(selfOnly ? { selfOnly: true, preTargets: [context.actor.uuid] } : {}),
        ...(around.length ? { preTargets: around } : {}),
        ...(sweep ? { sweep: context.ignoresModifiers ? { ...sweep, unmodified: true } : sweep } : {}),
        ...(field ? { field } : {}),
        payload: {
            armorUsed: sleightArmor(sleight),
            armorPiercing: pushes.has("penetration"),
            halveWill: pushes.has("power"),
            damageTarget: sleight.system.damage?.target === "mental" ? "mental" : "physical",
            ...(damaging ? {} : { landing })
        }
    };
}

/**
 * The formula a healing sleight rolls: its dice and bonus counted once more per superior success
 * where it repeats, the whole multiplied by what sleightPotency reported.
 * @param {Object} heal - What sleightHealing read
 * @param {Object} potency - What sleightPotency reported
 * @returns {String} The formula, e.g. "2d6" or "(2d6) * 2"
 */
export function healingFormula(heal, { count, factor }) {
    const parts = [];
    if (heal.d10) parts.push(`${heal.d10 * count}d10`);
    if (heal.d6) parts.push(`${heal.d6 * count}d6`);
    if (heal.bonus) parts.push(String(heal.bonus * count));
    const formula = parts.join(" + ") || "0";
    return factor > 1 ? `(${formula}) * ${factor}` : formula;
}

/**
 * Heals a target by what a sleight rolls - stress from the mind, damage from the body - and posts
 * the roll with a line saying so, seen as the psi test was. The active GM does it where this user
 * may not.
 * @param {Object} request - actorUuid, formula, target ("physical" or "mental"), sleightName, and
 *   whisper and blind as followUpVisibility gives them
 * @returns {Promise<Number|Boolean>} What was healed, or whether it was handed to the GM
 */
export async function healFromSleight({ actorUuid, formula, target = "physical", sleightName = "", asyncUuid = null, attackId = null, willing = false, whisper = null, blind = false }) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor) return false;
    if (!actor.isOwner) return relayToActiveGM("sleightHealing", { actorUuid, formula, target, sleightName, asyncUuid, attackId, willing, whisper, blind });
    const roll = await new Roll(formula).evaluate();
    const healed = await applyHealing(actor, roll.total, { target });
    const kind = game.i18n.localize(target === "mental" ? "ep2e.psi.healing.stress" : "ep2e.psi.healing.damage");
    const sleight = sleightMention({ sleightName, asyncUuid, targetUuid: actor.uuid, attackId, willing });
    const copyHtml = game.i18n.format("ep2e.psi.healing.card", { name: escapeText(actor.name), amount: healed, kind, sleight });
    await rollToChat(null, { type: "defaultDamage", copyHtml, rollTitle: "ep2e.psi.healing.rollTitle" }, WEAPON_DAMAGE_OUTPUT, roll, actor.name, whisper ?? [], blind, "rollOutput");
    return healed;
}

// The flag of the record an async keeps of a sleight they sustain, and the delete option that
// tells the clean-up a sleight's effect was only renewed.
export const SUSTAIN_FLAG = "sustain";
const CASCADE_OPTION = "sleightCascade";
const SUSTAIN_MODIFIER = -10;
const SUSTAIN_LABEL = "ep2e.psi.sustain.summary";
const SUSTAIN_REACH = 10;

// What is written to the effects of sleights and the records of those sustained, one change after the
// other, so that two things happening at once never work from the same stale state.
let sustainTurn = Promise.resolve();

/**
 * Writes to sleights' effects and records once the changes before it are through.
 * @param {Function} work - The change
 * @returns {Promise<*>} What the change returned
 */
function inSustainTurn(work) {
    const done = sustainTurn.then(work);
    sustainTurn = done.catch(() => null);
    return done;
}

/**
 * Whether an effect is what an async has of a sleight sustained on others, once for all of them:
 * neither what it has of a sleight on itself, nor an effect named after a single target.
 * @param {Actor} actor - Who has the effect
 * @param {Object} flag - The effect's sleight flag
 * @returns {Boolean} True for the async's own side of it
 */
function sharedOwnSide(actor, flag) {
    return flag.sustained === true && !flag.inField && !flag.against && flag.asyncUuid === actor.uuid && flag.targetUuid !== actor.uuid;
}

/**
 * The targets an async's own side of a sustained sleight stands for: all it sustains the sleight on,
 * or those of one attack where each attack leaves an effect of its own.
 * @param {Actor} actor - The async
 * @param {Object} flag - The sleight flag of its own effect
 * @returns {Object[]} attackId and uuid per target
 */
function sustainedUnder(actor, flag) {
    return sustainRecords(actor)
        .map(effect => effect.getFlag("eclipsephase", SUSTAIN_FLAG))
        .filter(record => record.sleightName === flag.sleightName && (flag.key === flag.sleightName || record.attackId === flag.attackId))
        .flatMap(record => (record.targets ?? []).map(entry => ({ attackId: record.attackId, uuid: entry.uuid })));
}

/**
 * Keeps an async's own side of its sustained sleights as long as any target is left: it goes with
 * the last of them, and is tied to one that is left when the target it came with is gone.
 * @param {Actor} actor - The async
 * @returns {Promise<void>} Resolves once its effects are settled
 */
async function settleOwnSide(actor) {
    const over = [];
    for (const effect of Array.from(actor.effects ?? [])) {
        const flag = effect.getFlag?.("eclipsephase", SLEIGHT_FLAG);
        if (!flag || !sharedOwnSide(actor, flag)) continue;
        const left = sustainedUnder(actor, flag);
        if (!left.length) over.push(effect.id);
        else if (!left.some(entry => entry.attackId === flag.attackId && entry.uuid === flag.targetUuid)) {
            await effect.update({ [`flags.eclipsephase.${SLEIGHT_FLAG}.attackId`]: left[0].attackId, [`flags.eclipsephase.${SLEIGHT_FLAG}.targetUuid`]: left[0].uuid });
        }
    }
    if (over.length) await actor.deleteEmbeddedDocuments("ActiveEffect", over, { [CASCADE_OPTION]: false });
}

/**
 * Adds a target to the record of a sleight an async sustains, or takes one off; the record goes once
 * no target is left, and the async's own side of the sleight with the last one. The record lists the
 * sleight in the time panel and costs -10 on skill tests (Core p.276). The active GM does it where
 * this user may not.
 * @param {Object} request - actorUuid (the async), attackId, landing (on adding), targetUuid,
 *   targetName, add, and recast: true when the sleight lands on the same target anew right after
 * @returns {Promise<Boolean>} True when done or handed to the GM
 */
export async function setSustainTarget({ actorUuid, attackId, landing = null, targetUuid, targetName = "", add = true, recast = false }) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor || !attackId) return false;
    if (!actor.isOwner) return relayToActiveGM("sustainTarget", { actorUuid, attackId, landing, targetUuid, targetName, add, recast });
    return inSustainTurn(async () => {
        await writeSustainTarget(actor, { attackId, landing, targetUuid, targetName, add });
        if (!add && !recast) await settleOwnSide(actor);
        return true;
    });
}

/**
 * Writes one target into the record of a sustained sleight, or takes it off.
 * @param {Actor} actor - The async
 * @param {Object} entry - attackId, landing, targetUuid, targetName and add, as setSustainTarget takes them
 * @returns {Promise<void>} Resolves once the record is written
 */
async function writeSustainTarget(actor, { attackId, landing, targetUuid, targetName, add }) {
    const record = sustainRecords(actor).find(effect => effect.getFlag("eclipsephase", SUSTAIN_FLAG).attackId === attackId);
    const flag = record?.getFlag("eclipsephase", SUSTAIN_FLAG);
    const targets = (flag?.targets ?? []).filter(entry => entry.uuid !== targetUuid);
    const before = (flag?.targets ?? []).find(entry => entry.uuid === targetUuid);
    if (!add && !before) return;
    const warning = before?.warningId ? game.messages.get(before.warningId) : null;
    if (warning?.isOwner) await warning.delete();
    if (add) targets.push({ uuid: targetUuid, name: targetName, warned: false });
    if (!targets.length) {
        if (record) await actor.deleteEmbeddedDocuments("ActiveEffect", [record.id], { [CASCADE_OPTION]: false });
        return;
    }
    const sleightName = flag?.sleightName ?? landing?.name ?? "";
    const others = targets.filter(entry => entry.uuid !== actor.uuid).map(entry => entry.name).join(", ");
    const name = others ? game.i18n.format("ep2e.psi.sustain.name", { sleight: sleightName, targets: others }) : game.i18n.format("ep2e.psi.sustain.nameSelf", { sleight: sleightName });
    if (record) {
        await record.update({ name, [`flags.eclipsephase.${SUSTAIN_FLAG}.targets`]: targets });
        return;
    }
    if (!add || !landing) return;
    await actor.createEmbeddedDocuments("ActiveEffect", [timedEffectData({
        name,
        img: landing.img,
        origin: landing.uuid,
        description: game.i18n.format("ep2e.psi.sustain.description", { sleight: sleightName }),
        flags: { effectKey: SUSTAIN_FLAG, [SUSTAIN_FLAG]: { attackId, itemId: landing.itemId ?? null, sleightName, pushRange: landing.pushRange === true, strainFamily: landing.strainFamily ?? "psi", targets } }
    })]);
}

/**
 * The records of the sleights an actor sustains.
 * @param {Actor} actor - The async
 * @returns {ActiveEffect[]} The records
 */
export function sustainRecords(actor) {
    return Array.from(actor?.effects ?? []).filter(effect => effect.getFlag?.("eclipsephase", SUSTAIN_FLAG));
}

/**
 * The item ids of the sleights an actor sustains, for the sheet.
 * @param {Actor} actor - The async
 * @returns {Object} itemId to true
 */
export function sustainedSleights(actor) {
    return Object.fromEntries(sustainRecords(actor).map(effect => [effect.getFlag("eclipsephase", SUSTAIN_FLAG).itemId, true]).filter(([id]) => id));
}

/**
 * What an async sustains, in one line: "Sustains Psi" with the total, and per sleight its name -
 * "Mindlink x 3" when it is sustained more than once - with its share, one per line.
 * @param {Actor} actor - The async
 * @returns {Object|null} label, modifier and comment, or null when nothing is sustained
 */
export function sustainSummary(actor) {
    const counts = new Map();
    for (const effect of sustainRecords(actor)) {
        const flag = effect.getFlag("eclipsephase", SUSTAIN_FLAG);
        counts.set(flag.sleightName, (counts.get(flag.sleightName) ?? 0) + 1);
    }
    if (!counts.size) return null;
    const lines = [...counts].map(([name, count]) => `${count > 1 ? `${name} x ${count}` : name} (${SUSTAIN_MODIFIER * count})`);
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0) * SUSTAIN_MODIFIER;
    return { label: SUSTAIN_LABEL, modifier: total, comment: lines.join("\n") };
}

/**
 * What sustaining costs a roll (Core p.276): -10 per sustained sleight on every other skill test,
 * in one line as sustainSummary gives it. Aptitude checks and rep tests are no skill tests, and
 * testing a sustained sleight itself is not another test.
 * @param {Object} context - The roll context, with actor, dataset, rollType and rolledFrom
 * @returns {Object[]} { text, value, comment }, or nothing
 */
export function sustainModifiers(context) {
    const dataset = context?.dataset ?? {};
    if (String(dataset.key ?? "").startsWith("system.aptitudes.") || ["rep", "muse"].includes(context?.rollType) || context?.rolledFrom === "vehicleSkill") return [];
    const own = context?.rolledFrom === "psiSleight" ? dataset.itemid : null;
    const others = sustainRecords(context?.actor).filter(effect => !own || effect.getFlag("eclipsephase", SUSTAIN_FLAG).itemId !== own);
    if (!others.length) return [];
    const summary = sustainSummary({ effects: others });
    return [{ text: summary.label, value: summary.modifier, comment: summary.comment }];
}

/**
 * Ends what an async sustains: one record, or every record of one of their sleights. The effects it
 * left on its targets go with it.
 * @param {Actor} actor - The async
 * @param {Object} which - attackId, or itemId for every record of that sleight
 * @returns {Promise<Number>} How many records ended
 */
export async function endSustaining(actor, { attackId = null, itemId = null } = {}) {
    const records = sustainRecords(actor).filter(effect => {
        const flag = effect.getFlag("eclipsephase", SUSTAIN_FLAG);
        return (attackId && flag.attackId === attackId) || (itemId && flag.itemId === itemId);
    });
    if (!records.length) return 0;
    if (!actor.isOwner) {
        for (const record of records) relayToActiveGM("endSustain", { actorUuid: actor.uuid, attackId: record.getFlag("eclipsephase", SUSTAIN_FLAG).attackId });
        return records.length;
    }
    await actor.deleteEmbeddedDocuments("ActiveEffect", records.map(effect => effect.id));
    return records.length;
}

const SUSTAIN_END_DIALOG = "systems/eclipsephase/templates/chat/sustain-end-dialog.html";

/**
 * The targets an async sustains one of their sleights on, one entry per record and target.
 * @param {Actor} actor - The async
 * @param {String} itemId - The sleight
 * @returns {Object[]} attackId, uuid and name per target
 */
export function sustainedTargets(actor, itemId) {
    return sustainRecords(actor)
        .map(effect => effect.getFlag("eclipsephase", SUSTAIN_FLAG))
        .filter(flag => flag.itemId === itemId)
        .flatMap(flag => (flag.targets ?? []).map(entry => ({ attackId: flag.attackId, uuid: entry.uuid, name: entry.name })));
}

/**
 * Ends sustaining a sleight on some of its targets: they leave its records, then the effects it left
 * go. The records come first, as an effect that goes looks for its target there and would take the
 * same record off a second time.
 * @param {Actor} actor - The async
 * @param {Object[]} picks - attackId and uuid per target
 * @returns {Promise<Number>} How many targets it ended on
 */
export async function endSustainingOn(actor, picks) {
    for (const pick of picks) {
        await setSustainTarget({ actorUuid: actor.uuid, attackId: pick.attackId, targetUuid: pick.uuid, add: false });
        await setSleightEffect({ actorUuid: pick.uuid, attackId: pick.attackId });
        if (actor?.uuid && actor.uuid !== pick.uuid) await setSleightEffect({ actorUuid: actor.uuid, attackId: pick.attackId, targetUuid: pick.uuid });
    }
    return picks.length;
}

/**
 * Asks which targets to stop sustaining a sleight on, when it is sustained on more than one: none
 * is ticked at first, the box above the list ticks them all, and the End button waits for a tick.
 * @param {String} sleightName - The sleight
 * @param {Object[]} entries - What sustainedTargets lists
 * @returns {Promise<Object[]|null>} The picked entries, or null when cancelled
 */
export async function pickSustainedTargets(sleightName, entries) {
    const content = await foundry.applications.handlebars.renderTemplate(SUSTAIN_END_DIALOG, { sleightName, entries });
    return foundry.applications.api.DialogV2.wait({
        window: { title: game.i18n.localize("ep2e.psi.sustain.end") },
        classes: ["ep2e-primary-right"],
        content,
        buttons: [
            {
                action: "end",
                label: game.i18n.localize("ep2e.psi.sustain.end"),
                default: true,
                callback: (event, button) => Array.from(button.form.querySelectorAll(".ep-sustain-pick:checked")).map(box => ({ attackId: box.dataset.attackId, uuid: box.dataset.targetUuid }))
            },
            { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => null }
        ],
        render: (event, dialog) => {
            const root = dialog.element;
            const picks = Array.from(root.querySelectorAll(".ep-sustain-pick"));
            const all = root.querySelector(".ep-sustain-all");
            const end = root.querySelector('button[data-action="end"]');
            const refresh = () => {
                const ticked = picks.filter(box => box.checked).length;
                if (end) end.disabled = ticked === 0;
                if (all) {
                    all.checked = ticked === picks.length;
                    all.indeterminate = ticked > 0 && ticked < picks.length;
                }
            };
            all?.addEventListener("change", () => {
                for (const box of picks) box.checked = all.checked;
                refresh();
            });
            for (const box of picks) box.addEventListener("change", refresh);
            refresh();
        },
        modal: true,
        rejectClose: false
    });
}

/**
 * Keeps both sides of a sustained sleight together (Core p.276): when the async's record ends, all its
 * targets lose the effect, and its range warnings go; when a target loses the effect, the sleight
 * stays sustained on the others, and the record goes with the last; when the async's own side of it
 * is removed, it ends on every target. Runs on the client that deleted.
 * @param {ActiveEffect} effect - The deleted effect
 * @param {Object} options - The deletion's options
 * @param {String} userId - Who deleted it
 * @returns {Promise<void>} Resolves once the other side followed
 */
export async function followSustainEnd(effect, options, userId) {
    if (!madeHere(userId, options) || options?.[CASCADE_OPTION] === false) return;
    const record = effect.getFlag?.("eclipsephase", SUSTAIN_FLAG);
    if (record) {
        const asyncUuid = effect.parent?.uuid;
        for (const entry of record.targets ?? []) {
            const warning = entry.warningId ? game.messages.get(entry.warningId) : null;
            if (warning?.isOwner) await warning.delete();
            await setSleightEffect({ actorUuid: entry.uuid, attackId: record.attackId });
            if (asyncUuid && asyncUuid !== entry.uuid) await setSleightEffect({ actorUuid: asyncUuid, attackId: record.attackId, targetUuid: entry.uuid });
        }
        const async = asyncUuid ? await fromUuid(asyncUuid) : null;
        if (async?.isOwner) await inSustainTurn(() => settleOwnSide(async));
        return;
    }
    const sleight = effect.getFlag?.("eclipsephase", SLEIGHT_FLAG);
    if (sleight && effect.parent && sharedOwnSide(effect.parent, sleight)) {
        await endSustainingOn(effect.parent, sustainedUnder(effect.parent, sleight));
        return;
    }
    if (sleight?.sustained && !sleight.inField && sleight.asyncUuid && sleight.attackId) await setSustainTarget({ actorUuid: sleight.asyncUuid, attackId: sleight.attackId, targetUuid: sleight.targetUuid, add: false });
}

let goneCheck = Promise.resolve();

/**
 * Takes the targets that no longer exist out of what every async sustains, one pass after the other:
 * their record goes with the last of them, and so does what the sleight left on the async.
 * @returns {Promise<void>} Resolves once this pass is through
 */
export function dropGoneTargets() {
    goneCheck = goneCheck.then(async () => {
        const asyncs = [...game.actors, ...tokensWithOwnEffects().map(token => token.actor).filter(Boolean)];
        for (const async of asyncs) {
            for (const record of sustainRecords(async)) {
                const { attackId, targets } = record.getFlag("eclipsephase", SUSTAIN_FLAG);
                const gone = (targets ?? []).filter(entry => !fromUuidSync(entry.uuid));
                await endSustainingOn(async, gone.map(entry => ({ attackId, uuid: entry.uuid })));
            }
        }
    }).catch(error => console.error("Eclipse Phase | Ending sleights on deleted targets failed", error));
    return goneCheck;
}

/**
 * Settles sustained sleights after an actor is gone: what it sustained ends on its targets, and it
 * leaves what others sustain on it. Runs on the client that deleted.
 * @param {Actor|null} actor - The actor, a token's own included
 * @param {Object} options - The deletion's options
 * @param {String} userId - Who deleted it
 * @returns {Promise<void>} Resolves once both sides are settled
 */
async function settleSustainOf(actor, options, userId) {
    if (!madeHere(userId, options)) return;
    for (const record of sustainRecords(actor)) await followSustainEnd(record, options, userId);
    await dropGoneTargets();
}

/**
 * How far an async may be from a target before a sustained sleight slips (Core p.276): Close range
 * plus 10 m, Close doubling where the strain family says so and with the Increased Range push.
 * @param {Actor} target - The target
 * @param {Boolean} pushRange - Whether the sleight was cast with Increased Range
 * @param {String} [family] - The sleight's strain family
 * @returns {Number} The reach in metres
 */
export function sustainReach(target, pushRange = false, family = "psi") {
    return SUSTAIN_REACH * (1 + (getStrainFamily(family).targeting.doublesRange(target) ? 1 : 0) + (pushRange ? 1 : 0)) + SUSTAIN_REACH;
}

/**
 * Warns when an async and a target they sustain a sleight on have moved too far apart: a card with
 * an End button, whispered to the async's owners and the GMs, once each time they part; the card
 * goes again once they are back in reach. Measured from the stored token positions, as soon as a
 * move is stored, whichever scene the GM is looking at, when both stand on that scene. Runs on the
 * active GM, one check after the other.
 * @param {Scene} [scene] - The scene a token moved on, the viewed one by default
 * @returns {Promise<Number>} How many warnings were posted
 */
export function checkSustainReach(scene = globalThis.canvas?.scene) {
    reachCheck = reachCheck.then(() => measureSustainReach(scene)).catch(error => {
        console.error("Eclipse Phase | Sustain range check failed", error);
        return 0;
    });
    return reachCheck;
}

let reachCheck = Promise.resolve(0);

/**
 * One pass of checkSustainReach.
 * @param {Scene} scene - The scene to measure on
 * @returns {Promise<Number>} How many warnings were posted
 */
async function measureSustainReach(scene) {
    if (!isActiveGM() || !scene) return 0;
    let warned = 0;
    const tokens = Array.from(scene.tokens ?? []);
    for (const token of tokens) {
        const actor = token.actor;
        for (const record of sustainRecords(actor)) {
            const flag = record.getFlag("eclipsephase", SUSTAIN_FLAG);
            let changed = false;
            const targets = [];
            for (const entry of flag.targets ?? []) {
                const target = fromUuidSync(entry.uuid);
                const other = tokens.find(candidate => candidate.actor?.uuid === entry.uuid) ?? null;
                if (!target || !other || other === token) { targets.push(entry); continue; }
                const distance = tokenGap(placedBox(token, scene.grid), placedBox(other, scene.grid), scene.grid);
                const reach = sustainReach(target, flag.pushRange, flag.strainFamily);
                const away = distance > reach;
                let warningId = entry.warningId ?? null;
                if (away && !entry.warned) {
                    const card = await postCard(actor, { icon: "fa-person-walking-arrow-right", headline: game.i18n.format("ep2e.psi.sustain.outOfReach", { target: target.name, async: actor.name, sleight: flag.sleightName, distance: Math.round(distance), reach }), button: { action: "endSustain", label: game.i18n.localize("ep2e.psi.sustain.end") }, actorUuid: actor.uuid }, { eclipsephase: { sustainWarning: { actorUuid: actor.uuid, attackId: flag.attackId, targetUuid: entry.uuid } } }, [...new Set([...defenders(actor), ...gmList()])]);
                    warningId = card?.id ?? null;
                    warned++;
                }
                if (!away && entry.warned && warningId) {
                    await game.messages.get(warningId)?.delete();
                    warningId = null;
                }
                if (away !== !!entry.warned) changed = true;
                targets.push({ ...entry, warned: away, warningId });
            }
            if (changed) await record.update({ [`flags.eclipsephase.${SUSTAIN_FLAG}.targets`]: targets });
        }
    }
    return warned;
}

/**
 * Where a token stands: its document's stored source, since the document's own x and y follow the
 * animation and still lie at the start of the way when a move is reported.
 * @param {TokenDocument} token - The token
 * @param {Object} grid - The token's scene's grid
 * @returns {Object} An object with bounds { x, y, width, height } in pixels
 */
function placedBox(token, grid) {
    const size = Number(grid?.size) || 1;
    const place = token._source ?? token;
    return { bounds: { x: Number(place.x) || 0, y: Number(place.y) || 0, width: (Number(place.width) || 1) * size, height: (Number(place.height) || 1) * size } };
}

/**
 * Carries out a range warning card's End button: the sleight ends on the target the card is about.
 * @param {ChatMessage} message - The card
 * @returns {Promise<Number>} How many targets or records it ended on
 */
export async function endSustainFromCard(message) {
    const warning = message?.getFlag?.("eclipsephase", "sustainWarning");
    const actor = warning?.actorUuid ? await fromUuid(warning.actorUuid) : null;
    if (!actor) return 0;
    return warning.targetUuid ? endSustainingOn(actor, [{ attackId: warning.attackId, uuid: warning.targetUuid }]) : endSustaining(actor, { attackId: warning.attackId });
}

/**
 * The range category a distance falls into for a sleight on someone else (Core p.276-277):
 * point-blank up to 2 m (+10), close up to 10 m (+0), and -10 for every further 2 m. Against an
 * async or exsurgent every category doubles, and the Increased Range push adds its base once more
 * (point-blank 6 m and close 30 m with both). The 2 m step grows with the categories.
 * @param {Number} distance - The distance in metres
 * @param {Object} [options] - async: the target has psi; pushRange: the Increased Range push is on
 * @returns {Object} band ("pointBlank", "close" or "beyond") and modifier
 */
export function psiRangeBand(distance, { async = false, pushRange = false } = {}) {
    const factor = 1 + (async ? 1 : 0) + (pushRange ? 1 : 0);
    const metres = Math.max(0, Number(distance) || 0);
    if (metres <= 2 * factor) return { band: "pointBlank", modifier: 10 };
    if (metres <= 10 * factor) return { band: "close", modifier: 0 };
    return { band: "beyond", modifier: -10 * Math.ceil((metres - 10 * factor) / (2 * factor)) };
}

/**
 * Whether an actor has Psi: the tier trait of a strain family at any level, or a sleight it
 * carries. It decides psi range against a target, the Psi skill on the sheet and the options of a
 * psi roll.
 * @param {Actor} actor - The actor
 * @returns {Boolean} True for an async
 */
export function isAsync(actor) {
    return Number(actor?.system?.additionalSystems?.hasPsi) > 0 || Array.from(actor?.items ?? []).some(item => item.type === "aspect");
}

/**
 * Whether an actor is an exsurgent (Core p.386): it carries Psi III or the Exsurgent trait.
 * @param {Actor} actor - The actor
 * @returns {Boolean} True for an exsurgent
 */
export function isExsurgent(actor) {
    return hasTraitNamed(actor, PSI_TRAITS.psiThree) || hasTraitNamed(actor, PSI_TRAITS.exsurgent);
}

/**
 * Whether an actor's psi deals with Infection at all: a Threat's never does, nor an exsurgent's.
 * @param {Actor} actor - The actor
 * @returns {Boolean} True when its psi raises Infection and rolls Infection Tests
 */
export function catchesInfection(actor) {
    return actor?.type !== "goon" && !isExsurgent(actor);
}

// What an exsurgent spends to push a sleight: a point of Moxie, or of Threat Pool for a Threat.
const EXSURGENT_PUSH = {
    moxie: { path: "system.pools.moxie.value", note: "ep2e.roll.dialog.push.costMoxie" },
    threat: { path: "system.threatLevel.current", note: "ep2e.roll.dialog.push.costThreat" }
};

/**
 * The pool an exsurgent pushes a sleight with, and whether a point is left in it.
 * @param {Actor} actor - The actor
 * @returns {Object|null} path, note (localization key) and available, or null for anyone who is no exsurgent
 */
export function exsurgentPush(actor) {
    if (!isExsurgent(actor)) return null;
    const pool = EXSURGENT_PUSH[actor.type === "goon" ? "threat" : "moxie"];
    return { ...pool, available: (Number(foundry.utils.getProperty(actor, pool.path)) || 0) >= 1 };
}

/**
 * Spends the point an exsurgent's push costs.
 * @param {Actor} actor - The exsurgent
 * @returns {Promise<Boolean>} True when the point was spent, false when none was left
 */
export async function spendExsurgentPush(actor) {
    const push = exsurgentPush(actor);
    if (!push?.available) return false;
    await actor.update({ [push.path]: (Number(foundry.utils.getProperty(actor, push.path)) || 0) - 1 });
    return true;
}

// Where the Exsurgent trait comes from when Psi III brings it along.
const EXSURGENT_PACK = "eclipsephase.traits";

/**
 * Gives the bearer of a new Psi III the Exsurgent trait as well, on the same body, unless it is
 * there already (Core p.386: the third level of psi is an exsurgent's).
 * @param {Item} item - The item just put on an actor
 * @returns {Promise<Item|null>} The Exsurgent trait, or null when none was added
 */
export async function bringExsurgentTrait(item) {
    const actor = item?.parent;
    if (!(actor instanceof Actor) || item.type !== "traits" || item.name !== PSI_TRAITS.psiThree || hasTraitNamed(actor, PSI_TRAITS.exsurgent)) return null;
    const pack = game.packs.get(EXSURGENT_PACK);
    const entry = pack ? (await pack.getIndex()).find(each => each.name === PSI_TRAITS.exsurgent) : null;
    if (!entry) return null;
    const data = (await pack.getDocument(entry._id)).toObject();
    delete data._id;
    delete data.folder;
    data.system.boundTo = item.system?.boundTo ?? data.system.boundTo;
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    return created ?? null;
}

/**
 * Has Psi III bring the Exsurgent trait, on the client that put Psi III on the actor.
 * @returns {void}
 */
export function registerExsurgentTraits() {
    Hooks.on("createItem", (item, options, userId) => {
        if (madeHere(userId, options)) bringExsurgentTrait(item);
    });
}

// The change through which an item marks itself as not for player characters; it never applies.
export const NPC_ONLY_MARKER = "flags.eclipsephase.npcOnly";

/**
 * Whether an item is for NPCs and Threats only: one of its effects carries the marker.
 * @param {Item|Object} item - The item, or its data
 * @returns {Boolean} True when player characters may not take it
 */
export function npcOnly(item) {
    return Array.from(item?.effects ?? []).some(effect => [...(effect.changes ?? []), ...(effect.system?.changes ?? [])].some(change => change?.key === NPC_ONLY_MARKER));
}

// The value a Psi or Ki trait raises to give its bearer a tier.
const PSI_TIER_KEY = "system.additionalSystems.hasPsi";

/**
 * The Psi tier an actor has of its own: what its traits give, less what a running dose lends.
 * @param {Actor} actor - The actor
 * @returns {Number} The tier, 0 for none
 */
export function ownPsiTier(actor) {
    const lent = Array.from(actor?.items ?? [])
        .filter(item => item.getFlag?.("eclipsephase", "grantedBy"))
        .flatMap(item => Array.from(item.effects ?? []))
        .flatMap(effect => effect.changes ?? [])
        .filter(change => change.key === PSI_TIER_KEY)
        .reduce((sum, change) => sum + (Number(change.value) || 0), 0);
    return (Number(actor?.system?.additionalSystems?.hasPsi) || 0) - lent;
}

/**
 * How often WIL counts in the Psi skill when that differs from the skill's own: as often as an
 * effect such as Psi-Kick's sets, for someone with neither a Psi trait of their own nor points in
 * the skill (Core p.334).
 * @param {Actor} actor - The actor
 * @returns {Number|null} The multiple, or null for the skill's own
 */
export function psiDefaultMultiplier(actor) {
    const multiple = Number(actor?.system?.mods?.psiDefaultMod) || 0;
    if (multiple <= 0 || ownPsiTier(actor) > 0 || Number(actor?.system?.skillsMox?.psi?.value) > 0) return null;
    return multiple;
}

// The source of the Psi Test an async takes to identify an influence it noticed (Core p.276).
export const IDENTIFY_ROLL = "psiIdentify";

/**
 * Whether a roll uses psi in a way that raises Infection and may be pushed: every Psi roll except
 * the test that identifies an influence.
 * @param {String} rollType - The roll's type, its skill key
 * @param {String} rolledFrom - Where the roll came from
 * @returns {Boolean} True when it does
 */
export function raisesInfection(rollType, rolledFrom) {
    return rollType === "psi" && rolledFrom !== IDENTIFY_ROLL;
}

/**
 * Whether the Increased Range push is on for a roll, chosen or as a gamma-boosted async's free push.
 * @param {Object} context - The roll context
 * @returns {Boolean} True when it is
 */
export function pushesRange(context) {
    return gammaPushes(context.actor, context.options?.push).has("range");
}

/**
 * What a psi-gamma sleight's own circumstances add to its test: +20 at touch range, otherwise the
 * range category of the farthest measured target, what its strain family adds per target, and what
 * an effect such as Static's takes off a sleight used at range (Core p.288) - not one used by touch,
 * on oneself or as a field.
 * @param {Object} context - The roll context at preRoll
 * @param {Function} kindsOf - kindsOf(actor) lists what a target counts as
 * @returns {Object[]} { text, value } per modifier
 */
export function sleightModifiers(context, kindsOf) {
    const sleight = gammaSleight(context);
    if (!sleight) return [];
    const targeting = sleightTargeting(sleight);
    const modifiers = [];
    const touch = context.options?.psiTouch;
    const touching = touch === true || touch === "on";
    if (touching) modifiers.push({ text: "ep2e.roll.announce.psi.touch", value: PSI_TOUCH_MODIFIER });
    const picked = String(context.options?.preTargets || "").split(",").filter(Boolean).map(uuid => fromUuidSync(uuid)).filter(Boolean);
    const measured = measuredDistances(context.options);
    const own = target => !!context.actor?.uuid && target.uuid === context.actor.uuid;
    const targets = picked.filter(target => !own(target));
    const distances = measured.length === picked.length ? measured.filter((distance, index) => !own(picked[index])) : measured;
    if (!touching && distances.length === targets.length && targets.length) {
        const pushRange = pushesRange(context);
        const worst = targets.map((target, index) => ({ distance: distances[index], ...psiRangeBand(distances[index], { async: targeting.doublesRange(target), pushRange }) }))
            .reduce((low, entry) => entry.modifier < low.modifier ? entry : low);
        modifiers.push({ text: game.i18n.format("ep2e.roll.announce.psi.range", { band: game.i18n.localize(`ep2e.targeting.band.${worst.band}`), distance: Math.round(worst.distance) }), value: worst.modifier });
    }
    const jammed = Number(context.actor?.system?.mods?.psiRangedMod) || 0;
    const onSelf = sleight.system.targetRule === "self" || sleight.system.field?.active === true || (picked.length > 0 && !targets.length);
    if (jammed && !touching && !onSelf) modifiers.push({ text: "ep2e.roll.announce.psi.jammed", value: jammed });
    for (const modifier of targets.flatMap(target => targeting.modifiers(target, kindsOf(target), context.actor))) {
        if (!modifiers.some(entry => entry.text === modifier.text)) modifiers.push(modifier);
    }
    return modifiers;
}

/**
 * Lets psi-gamma sleights without damage of their own land on targets: each target resists with
 * WIL, and a sleight that lasts leaves its effect where it works. Damaging sleights go through the
 * damage effect instead. Registered after it.
 * @returns {void}
 */
export function registerSleightAttacks() {
    registerAttackEffect("sleight", {
        detect: context => detectSleightAttack(context, { damaging: false }),
        resolve: landSleight
    });
    registerAttackEffect(SWEEP_EFFECT, { resolve: noteSensed });
    registerAttackEffect(FIELD_EFFECT, { resolve: landField });
    Hooks.on("eclipsephase.poolResult", ({ context, newResult }) => {
        const message = context?.messageId ? game.messages.get(context.messageId) : null;
        if (message) relandAfterSpend(message, newResult);
    });
    Hooks.on("deleteActiveEffect", (effect, options, userId) => followSustainEnd(effect, options, userId));
    Hooks.on("deleteActor", (actor, options, userId) => settleSustainOf(actor, options, userId));
    Hooks.on("deleteToken", (token, options, userId) => token.actorLink ? null : settleSustainOf(token.actor, options, userId));
    Hooks.on("deleteScene", (scene, options, userId) => madeHere(userId, options) ? dropGoneTargets() : null);
    Hooks.on("updateToken", (token, changes) => {
        const moved = "x" in (changes ?? {}) || "y" in (changes ?? {});
        if (!moved && !("hidden" in (changes ?? {}))) return;
        if (moved) checkSustainReach(token.parent);
        if (moved && isActiveGM() && token.actor) breakContact(token.actor);
        if (isActiveGM()) sweepNewcomers(token.parent);
        if (isActiveGM()) fieldPass(token.parent);
    });
    Hooks.on("createToken", token => {
        if (isActiveGM()) sweepNewcomers(token.parent);
        if (isActiveGM()) fieldPass(token.parent);
    });
    Hooks.on("deleteToken", token => {
        if (isActiveGM()) fieldPass(token.parent);
    });
    Hooks.on("createActiveEffect", effect => {
        if (isActiveGM() && effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.inField) fieldPass(effect.parent?.token?.parent ?? globalThis.canvas?.scene);
    });
    Hooks.on("deleteActiveEffect", (effect, options, userId) => {
        const field = effect.getFlag?.("eclipsephase", FIELD_FLAG);
        if (field?.attack && madeHere(userId, options) && options?.[CASCADE_OPTION] !== false) endField(field);
    });
    registerRollBlock(blockedSkillReason);
    registerFailOption(inducedErrorFailures);
    registerFailOption(interferenceFailures);
    settleOnRoll(INTERFERENCE_KEY, (check, passed, { result, value, message, byPool }) => settleInterference(check, result, value, message, { byPool }));
    Hooks.on("eclipsephase.postRest", (actor, restType) => rechargeInfection(actor, restType));
    Hooks.on("createActiveEffect", effect => {
        if (isActiveGM() && effect.parent?.documentName === "Actor" && effect.statuses?.has?.("unconscious")) wakeCheckoutTime(effect.parent, "unconscious");
    });
    Hooks.on("eclipsephase.preRoll", forceInducedError);
    Hooks.on("eclipsephase.preRoll", context => context?.modifiers?.push(...psiDefenseModifiers(context)));
    Hooks.on("eclipsephase.postRoll", spendInducedError);
    Hooks.on("eclipsephase.postRest", actor => endLockOuts(actor));
}

/**
 * Whether a Psi Test failed by a superior failure or worse.
 * @param {Number} result - The test's result tier
 * @returns {Boolean} True when it did
 */
function superiorFailure(result) {
    return [TASK_RESULT.FAILURE_ONE, TASK_RESULT.FAILURE_TWO, TASK_RESULT.CRITICAL_FAILURE, TASK_RESULT.AUTOFAIL].includes(result);
}

/**
 * Whether an actor carries a trait of that name.
 * @param {Actor} actor - The actor
 * @param {String} name - The trait's name
 * @returns {Boolean} True when it does
 */
export function hasTraitNamed(actor, name) {
    return !!actor?.items?.some(item => item.type === "traits" && item.name === name);
}

/**
 * What the target of a sleight notices (Core p.276): something at work once their own WIL Check
 * succeeds, nothing when it fails. Against Brain Worm only when the async's Psi Test failed by a
 * superior failure; against Unusual Aura always, and who is behind it.
 * @param {Object} attack - The sleight's attack, with the async's roll
 * @param {Boolean} passed - Whether the target's WIL Check succeeded
 * @returns {Promise<Object>} aware ("none", "something" or "source") and source, the async's name
 */
export async function targetAwareness(attack, passed) {
    const caster = attack?.actorUuid ? await fromUuid(attack.actorUuid) : null;
    if (hasTraitNamed(caster, "Unusual Aura")) return { aware: "source", source: caster.name };
    if (!passed) return { aware: "none", source: null };
    if (hasTraitNamed(caster, "Brain Worm") && !superiorFailure(attack?.roll?.result)) return { aware: "none", source: null };
    return { aware: "something", source: null };
}

/**
 * The note on an influence that an async with Unusual Aura shows for all to see.
 * @param {Actor} actor - The async
 * @returns {String} The note, "" without the trait
 */
export function unusualAuraNote(actor) {
    return hasTraitNamed(actor, "Unusual Aura") ? game.i18n.format("ep2e.roll.dialog.push.unusualAura", { name: actor.name }) : "";
}

/**
 * What a defender's Psi Defense or Psi Vulnerability adds to their WIL Check against a sleight.
 * @param {Object} context - The roll context at preRoll
 * @returns {Object[]} { text, value } of the modifier, empty when there is none
 */
export function psiDefenseModifiers(context) {
    if (context?.flags?.attackDefence?.kind !== "will") return [];
    const value = Number(context.actor?.system?.mods?.psiDefenseMod) || 0;
    if (!value) return [];
    return [{ text: value > 0 ? "ep2e.roll.announce.psi.psiDefense" : "ep2e.roll.announce.psi.psiVulnerability", value }];
}

// The flag of the effect that keeps an async out of a mind, and the effect's icon.
export const LOCK_OUT_FLAG = "psiLockOut";
const LOCK_OUT_ICON = "icons/svg/padlock.svg";

/**
 * Whether an async is locked out of a target's mind (Core p.276): the target defended against them
 * with a critical success, and they have not recharged since.
 * @param {Actor} actor - The async
 * @param {Actor} target - The target
 * @returns {Boolean} True when they may not target that mind
 */
export function lockedOutOf(actor, target) {
    const uuid = target?.uuid;
    return !!uuid && Array.from(actor?.effects ?? []).some(effect => effect.getFlag?.("eclipsephase", LOCK_OUT_FLAG)?.targetUuid === uuid);
}

/**
 * A picker's refusal of the minds an async is locked out of.
 * @param {Actor} actor - The async
 * @returns {Function} refuse(token) for pickTokensOnCanvas
 */
export function refuseLockedOut(actor) {
    return token => token.actor && lockedOutOf(actor, token.actor) ? game.i18n.format("ep2e.targeting.lockedOut", { name: token.actor.name }) : null;
}

/**
 * Locks an async out of a target's mind after the target's critical defence, or lifts the lock
 * again when a pool point turned that defence. The active GM does it where this user may not.
 * @param {Object} lock - actorUuid (the async), targetUuid, attackId, locked
 * @returns {Promise<Boolean>} True when done or handed to the GM
 */
export async function setLockOut({ actorUuid, targetUuid, attackId, locked }) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor || !targetUuid) return false;
    if (!actor.isOwner) return relayToActiveGM("psiLockOut", { actorUuid, targetUuid, attackId, locked });
    const same = Array.from(actor.effects).filter(effect => {
        const flag = effect.getFlag?.("eclipsephase", LOCK_OUT_FLAG);
        return flag?.targetUuid === targetUuid && flag?.attackId === attackId;
    });
    if (!locked) {
        if (same.length) await actor.deleteEmbeddedDocuments("ActiveEffect", same.map(effect => effect.id));
        return true;
    }
    if (same.length) return true;
    const target = await fromUuid(targetUuid);
    const name = target?.name ?? "";
    await actor.createEmbeddedDocuments("ActiveEffect", [timedEffectData({
        name: game.i18n.format("ep2e.psi.lockOut.name", { target: name }),
        img: LOCK_OUT_ICON,
        description: game.i18n.format("ep2e.psi.lockOut.description", { target: name }),
        flags: { [LOCK_OUT_FLAG]: { targetUuid, attackId } }
    })]);
    return true;
}

/**
 * Lifts every lock-out of an async, as their recharge does.
 * @param {Actor} actor - The async
 * @returns {Promise<Number>} How many were lifted
 */
export async function endLockOuts(actor) {
    const locks = Array.from(actor?.effects ?? []).filter(effect => effect.getFlag?.("eclipsephase", LOCK_OUT_FLAG));
    if (!locks.length || !actor.isOwner) return 0;
    await actor.deleteEmbeddedDocuments("ActiveEffect", locks.map(effect => effect.id));
    return locks.length;
}

// A sense a sleight turns on that finds bodies only through an opposed test (Ego Sense, Core p.276):
// every body within its reach that the sense finds and the sleight's strain family works on resists
// the async's roll, players each on a card of their own, the rest together on one card only the GM
// sees. The async's roll counts against each body with modifiers the async's card does not show.

// The attack effect a sense's opposed tests resolve under: they note who is sensed, nothing lands.
export const SWEEP_EFFECT = "sense";
// The flag on the async's own sleight effect that keeps the sense's attack and whom it has tested.
export const SWEPT_FLAG = "swept";
// The card that follows a sense's roll and counts the bodies it found.
export const SENSE_CARD = "psiSense";
// What hiding from the sense costs the async's roll against that body, as Scramble does.
export const SWEEP_SCRAMBLE_MODIFIER = -30;
// The size modifiers of a ranged attack, counted against a body the sense finds.
export const SWEEP_SIZE_MODIFIERS = Object.freeze({ veryLarge: 30, large: 10, normal: 0, small: -10, verySmall: -30 });
// How the sense's card words its count, by the bodies the sense finds; any other sense counts bodies.
const SWEEP_FOUND = Object.freeze({ living: "ep2e.chat.attack.sweepFound", electric: "ep2e.chat.attack.sweepFoundMachines" });
const SWEEP_FOUND_ANY = "ep2e.chat.attack.sweepFoundBodies";

/**
 * The sense a sleight's effects turn on that finds bodies only through opposed tests, and how far:
 * one of the system's, or one of the sleight's own that works like it.
 * @param {Object[]} [changes] - The sleight's effect changes
 * @param {Set} [pushes] - The pushes chosen; Increased Range doubles the reach
 * @param {String} [family] - The sleight's strain family
 * @returns {Object|null} sense (its id), range in metres, family, and targets (the bodies it finds)
 *   for a sense of the sleight's own; null for any other sleight
 */
export function sweptSense(changes = [], pushes = new Set(), family = "psi") {
    for (const change of changes ?? []) {
        const key = String(change?.key ?? "");
        if (!key.startsWith(SENSE_KEY)) continue;
        const id = key.slice(SENSE_KEY.length);
        const own = MAP_SENSES[id] ? null : configured(change.value);
        const sense = own ?? MAP_SENSES[id];
        if (sense?.opposed) return { sense: id, range: sense.range * (pushes.has("range") ? 2 : 1), family, ...(own ? { targets: own.targets ?? "" } : {}) };
    }
    return null;
}

/**
 * A sleight's effect changes with the reach of its sweep written into the sense they turn on, so
 * the sense shows on the map as far as the sweep went.
 * @param {Object[]} [changes] - The sleight's effect changes
 * @param {Object|null} sweep - What sweptSense reported
 * @returns {Object[]} The changes, the swept sense's value naming its range
 */
export function reachingChanges(changes = [], sweep) {
    if (!sweep) return changes;
    const key = SENSE_KEY + sweep.sense;
    return changes.map(change => change?.key !== key ? change
        : { ...change, value: configured(change.value) ? { ...change.value, range: sweep.range } : sweep.range });
}

/**
 * Whether a sweep reaches a body: its sense finds such a body, and its strain family works on it.
 * @param {Object} sweep - sense, range, family and targets
 * @param {Actor} body - The body
 * @returns {Boolean} True when the body resists the sweep
 */
export function sweepReaches(sweep, body) {
    const sense = MAP_SENSES[sweep?.sense] ?? { targets: sweep?.targets };
    return !!senseShows(sense, targetKinds(body)) && !refuseForFamily(sweep?.family ?? "psi")?.({ actor: body });
}

/**
 * The bodies a sense reaches around the async, walls aside, each once. A token the GM hides is
 * not there for it.
 * @param {Actor} actor - The async
 * @param {Object} sweep - sense, range, family and targets
 * @param {Object[]} [tokens] - The canvas tokens
 * @returns {Actor[]} The bodies
 */
export function sweepTargets(actor, sweep, tokens = globalThis.canvas?.tokens?.placeables ?? []) {
    const from = attackerToken(actor);
    if (!from || !sweep) return [];
    const found = new Map();
    for (const token of tokens) {
        const body = token.actor;
        if (!body || token.document?.hidden || body.uuid === actor.uuid || found.has(body.uuid)) continue;
        if (!sweepReaches(sweep, body)) continue;
        if (tokenGap(from, token, globalThis.canvas?.grid) <= sweep.range) found.set(body.uuid, body);
    }
    return Array.from(found.values());
}

/**
 * How big a body is to a sense. Morphs carry no size yet, so every body counts as normal.
 * @param {Actor} actor - The body
 * @returns {String} A key of SWEEP_SIZE_MODIFIERS
 */
export function sweepSize(actor) {
    return "normal";
}

/**
 * What the async's roll loses or gains against one body: what the sweep's strain family counts
 * against such a body (psi: -30 each for a cyberbrain and an animal), -30 for hiding from the
 * sense, Psi Camouflage -10 per level, and the body's size as against a ranged attack. A roll that
 * ignores all modifiers takes none of them.
 * @param {Object} sweep - sense, range and family; unmodified when the roll ignores all modifiers
 * @param {Actor} target - The body
 * @param {Actor|null} [async] - The async, whose Zoosemiotics spares the animal's cost
 * @returns {Number} The modifier
 */
export function sweepModifier(sweep, target, async = null) {
    if (sweep?.unmodified) return 0;
    const family = getStrainFamily(sweep?.family ?? "psi").targeting.modifiers(target, targetKinds(target), async).reduce((sum, modifier) => sum + (Number(modifier.value) || 0), 0);
    const hidden = hiddenFrom(target, sweep?.sense) ? SWEEP_SCRAMBLE_MODIFIER : 0;
    const camouflage = Number(target?.system?.mods?.psiCamouflageMod) || 0;
    return family + hidden + camouflage + (SWEEP_SIZE_MODIFIERS[sweepSize(target)] ?? 0);
}

/**
 * The async's roll as it counts against one body: the same die against the target number moved by
 * the modifier. A roll that failed stays failed.
 * @param {Object} roll - value (the die), result (the tier) and target (the target number)
 * @param {Number} modifier - What sweepModifier gave
 * @returns {Object} The roll against that body
 */
export function sweptRoll(roll, modifier) {
    const value = Number(roll?.value);
    const target = Number(roll?.target);
    if (!modifier || !Number.isFinite(value) || !Number.isFinite(target) || !isHit(roll.result)) return roll;
    return { ...roll, result: rollCalc(value, target + modifier), target: target + modifier };
}

export const PSI_SENSE_TEMPLATE = "systems/eclipsephase/templates/chat/psi-sense.html";

registerCard(SENSE_CARD, {
    render: renderSenseCard,
    mutations: { count: (state, { count }) => ({ ...state, count }) }
});

/**
 * Draws the card that follows a sense's roll: that the bodies around resist, then how many of
 * those on the GM's cards the sense found, worded by the bodies it finds.
 * @param {Object} state - The card's psiSense flag
 * @returns {Promise<String>} The markup
 */
export function renderSenseCard(state) {
    const counted = Number.isFinite(state.count);
    const found = SWEEP_FOUND[state.finds ?? "living"] ?? SWEEP_FOUND_ANY;
    return foundry.applications.handlebars.renderTemplate(PSI_SENSE_TEMPLATE, {
        headline: state.sleightName,
        status: counted ? game.i18n.format(found, { name: state.name, count: state.count }) : game.i18n.localize("ep2e.chat.attack.sweepPending")
    });
}

/**
 * Sends a sense's opposed tests to every body it reaches: each player's characters
 * on a card of their own, seen like the async's roll, the rest on one card only the GM sees. A card
 * of its own, seen like the async's roll, says that the bodies around resist, and later how many
 * of the rest the sense found.
 * @param {ChatMessage} message - The async's card
 * @param {Object} attack - The sleight's attack, delivered
 * @param {Actor} actor - The async
 * @returns {Promise<Actor[]>} The bodies within reach
 */
export async function sweepSense(message, attack, actor) {
    const found = sweepTargets(actor, attack.sweep);
    const sent = { ...attack, effect: SWEEP_EFFECT };
    const others = found.filter(body => !defenders(body).length);
    const state = { messageId: message.id, attackId: attack.id, name: actor.name, sleightName: attack.sleightName ?? attack.payload?.landing?.name ?? "", finds: (MAP_SENSES[attack.sweep.sense] ?? attack.sweep).targets ?? "", count: others.length ? null : 0 };
    await ChatMessage.create({
        speaker: { alias: game.i18n.localize("ep2e.chat.defence.severalTargets") },
        content: await renderCard(SENSE_CARD, state),
        whisper: message.whisper?.length ? [...message.whisper] : [],
        blind: message.blind === true,
        flags: { eclipsephase: { [SENSE_CARD]: state } }
    });
    await noteSwept(actor, attack.id, sent, found.map(body => body.uuid));
    await sendSweep(sent, found);
    return found;
}

/**
 * Sends a sense's opposed tests to bodies: each player's characters on a card of their own, seen
 * like the async's roll, the rest on one card only the GM sees.
 * @param {Object} sent - The sense's attack
 * @param {Actor[]} bodies - The bodies
 * @returns {Promise<void>}
 */
async function sendSweep(sent, bodies) {
    const players = bodies.filter(body => defenders(body).length);
    const others = bodies.filter(body => !defenders(body).length);
    if (players.length) await postDefenceCards(sent, players);
    if (others.length) await postDefenceCards(sent, others, { gmOnly: true, details: new Map(others.map(body => [body.uuid, { npc: true }])) });
}

/**
 * The async's own effect of a sleight.
 * @param {Actor} actor - The async
 * @param {String} attackId - The sleight's attack
 * @returns {ActiveEffect|undefined} The effect
 */
function ownSleightEffect(actor, attackId) {
    return Array.from(actor?.effects ?? []).find(candidate => {
        const flag = candidate.getFlag?.("eclipsephase", SLEIGHT_FLAG);
        return flag?.attackId === attackId && flag?.targetUuid === actor.uuid;
    });
}

/**
 * Keeps a sense's attack and whom it tested on the async's own effect of the sleight, so that
 * bodies coming within its reach later are tested as well.
 * @param {Actor} actor - The async
 * @param {String} attackId - The sleight's attack
 * @param {Object} sent - The sense's attack
 * @param {String[]} tested - The bodies tested, by actor uuid
 * @returns {Promise<Boolean>} True once written
 */
async function noteSwept(actor, attackId, sent, tested) {
    if (!actor?.isOwner) return false;
    return inOrder(`sensed:${actor.uuid}`, async () => {
        const effect = ownSleightEffect(actor, attackId);
        if (!effect) return false;
        await effect.update({ [`flags.eclipsephase.${SWEPT_FLAG}`]: { attack: storable(sent), tested } });
        return true;
    });
}

let newcomerCheck = Promise.resolve(0);

/**
 * Tests the bodies that came within the reach of a sense still at work and were not tested yet,
 * each batch on cards of its own. A token the GM hides is tested once it is shown. Runs on the
 * active GM, one pass after the other.
 * @param {Scene} [scene] - The scene
 * @returns {Promise<Number>} How many bodies were tested
 */
export function sweepNewcomers(scene = globalThis.canvas?.scene) {
    newcomerCheck = newcomerCheck.then(() => testNewcomers(scene)).catch(error => {
        console.error("Eclipse Phase | Sense newcomer check failed", error);
        return 0;
    });
    return newcomerCheck;
}

/**
 * One pass of sweepNewcomers.
 * @param {Scene} scene - The scene
 * @returns {Promise<Number>} How many bodies were tested
 */
async function testNewcomers(scene) {
    if (!isActiveGM() || !scene) return 0;
    const tokens = Array.from(scene.tokens ?? []);
    let tested = 0;
    for (const token of tokens) {
        const actor = token.actor;
        for (const effect of Array.from(actor?.effects ?? [])) {
            const swept = effect.disabled ? null : effect.getFlag?.("eclipsephase", SWEPT_FLAG);
            if (!swept?.attack?.sweep) continue;
            const known = new Set(swept.tested ?? []);
            const bodies = new Map(Array.from(bodiesWithin(scene, token, swept.attack.sweep.range)).filter(([uuid, body]) => !known.has(uuid) && sweepReaches(swept.attack.sweep, body)));
            if (!bodies.size) continue;
            await effect.update({ [`flags.eclipsephase.${SWEPT_FLAG}.tested`]: [...known, ...bodies.keys()] });
            await sendSweep(swept.attack, [...bodies.values()]);
            tested += bodies.size;
        }
    }
    return tested;
}

/**
 * Notes a body's opposed test against a sense on the async: found when the async won, with the
 * superior successes of the async's roll against it, two for a critical success; dropped again
 * when a pool point turned it.
 * @param {Object} attack - The attack
 * @param {Actor} target - The body
 * @param {String} outcome - "hit" when the sense found it
 * @param {Object} [options] - roll: the async's roll as it counts against this body
 * @returns {Promise<Boolean>} What setSensed reported
 */
export async function noteSensed(attack, target, outcome, { roll = null } = {}) {
    const found = outcome === "hit";
    const superior = !found || !roll || !isHit(roll.result) ? 0 : isCriticalSuccess(roll.result) ? 2 : superiorResults(roll.result, roll.value);
    return setSensed({ actorUuid: attack.actorUuid, attackId: attack.id, targetUuid: target.uuid, found, superior });
}

/**
 * Writes who a sense found onto the async's own effect of the sleight, by the active GM when this
 * client may not.
 * @param {Object} payload - actorUuid, attackId, targetUuid, found and superior
 * @returns {Promise<Boolean>} True once written here
 */
export async function setSensed({ actorUuid, attackId, targetUuid, found, superior = 0 }) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor || !targetUuid) return false;
    if (!actor.isOwner) return relayToActiveGM("psiSensed", { actorUuid, attackId, targetUuid, found, superior });
    return inOrder(`sensed:${actorUuid}`, async () => {
        const effect = ownSleightEffect(actor, attackId);
        if (!effect) return false;
        const others = (effect.getFlag("eclipsephase", SENSED_FLAG) ?? []).filter(entry => entry.uuid !== targetUuid);
        await effect.update({ [`flags.eclipsephase.${SENSED_FLAG}`]: found ? [...others, { uuid: targetUuid, superior }] : others });
        return true;
    });
}

/**
 * Who a sense found, as the async's effect of the sleight lists them.
 * @param {Actor} actor - The async
 * @param {String} attackId - The sleight's attack
 * @returns {Object[]} uuid and superior each
 */
export function sensedBodies(actor, attackId) {
    const effect = Array.from(actor?.effects ?? []).find(candidate => candidate.getFlag?.("eclipsephase", SLEIGHT_FLAG)?.attackId === attackId);
    return effect?.getFlag("eclipsephase", SENSED_FLAG) ?? [];
}

/**
 * Tells the sense's card how many of the bodies on the GM's cards the sense found, once all of them
 * have resisted. Only the GM sees those cards, so only the GM counts.
 * @param {String} messageId - The async's roll card
 * @returns {Promise<Number|null>} The count, or null while some have yet to resist
 */
export async function countSensed(messageId) {
    const card = Array.from(game.messages ?? []).find(message => message.getFlag?.("eclipsephase", SENSE_CARD)?.messageId === messageId);
    if (!card || !game.user.isGM) return null;
    const entries = Array.from(game.messages ?? [])
        .map(message => message.getFlag?.("eclipsephase", "attackDefence"))
        .filter(state => state?.attack?.messageId === messageId && state.attack.sweep)
        .flatMap(state => state.entries.filter(entry => entry.npc));
    if (entries.some(entry => !entry.outcome)) return null;
    const count = entries.filter(entry => entry.outcome === "hit").length;
    await updateCard(card, SENSE_CARD, "count", { count });
    return count;
}

// A field: a sleight that works on everybody within a radius around the async instead of on picked
// targets. One that leaves nothing lasting fires once on those inside as it is used. One that lasts
// goes to the async, whose own effect of the sleight keeps the attack and whom it has reached; the
// active GM follows the tokens from there: a body coming inside resists once per casting, or is
// simply affected where the field is not resisted, and what the sleight left on a body works only
// while the body is inside.

// The flag on the async's own sleight effect that keeps a field's attack and whom it has reached.
export const FIELD_FLAG = "field";
// The attack effect a field's opposed tests resolve under.
export const FIELD_EFFECT = "field";
// A field's radius where the sleight sets none: Close range.
const FIELD_RADIUS = 10;

/**
 * The field a sleight works in, as set on the sleight.
 * @param {Object} system - The sleight's system data
 * @param {Set} [pushes] - The pushes chosen; Increased Range doubles the radius
 * @returns {Object|null} radius in metres and unresisted, or null for a sleight without a field
 */
export function sleightField(system, pushes = new Set()) {
    const field = system?.field;
    if (field?.active !== true) return null;
    const radius = Number(field.radius) > 0 ? Number(field.radius) : FIELD_RADIUS;
    return { radius: radius * (pushes.has("range") ? 2 : 1), unresisted: field.unresisted === true };
}

/**
 * Whether a field follows the tokens for as long as its sleight lasts, rather than firing once.
 * @param {Object} system - The sleight's system data
 * @param {Object|null} landing - What sleightLanding read
 * @returns {Boolean} True for a lasting sleight that leaves an effect
 */
export function fieldTracked(system, landing) {
    return !!landing && sleightLasts(system) && !landing.heal && getLandingRule(landing.rule)?.instant !== true;
}

/**
 * The other bodies within a distance of a token on its scene, walls aside, each once. A token the
 * GM hides is not there.
 * @param {Scene} scene - The scene
 * @param {TokenDocument} token - The token at the centre
 * @param {Number} range - The distance in metres
 * @returns {Map<String, Actor>} The bodies by actor uuid
 */
export function bodiesWithin(scene, token, range) {
    const found = new Map();
    const own = token?.actor;
    if (!scene || !own) return found;
    const from = placedBox(token, scene.grid);
    for (const other of Array.from(scene.tokens ?? [])) {
        const body = other.actor;
        if (!body || other === token || other.hidden || body.uuid === own.uuid || found.has(body.uuid)) continue;
        if (tokenGap(from, placedBox(other, scene.grid), scene.grid) <= range) found.set(body.uuid, body);
    }
    return found;
}

/**
 * Whether a field's sleight works on a body: any body where the field is not resisted, otherwise
 * those its sleight could be aimed at.
 * @param {Object} field - radius and unresisted
 * @param {Actor} body - The body
 * @param {Object} aim - unsuitable and strainFamily, as an attack carries them
 * @returns {Boolean} True when it does
 */
function fieldSuits(field, body, { unsuitable = [], strainFamily = "psi" } = {}) {
    if (field.unresisted) return true;
    const token = { actor: body };
    return !refuseUnsuitable(unsuitable)?.(token) && !refuseForFamily(strainFamily)?.(token);
}

/**
 * The bodies a field that fires once reaches as its sleight is used, around the async's token.
 * @param {Actor} actor - The async
 * @param {Object} field - radius and unresisted
 * @param {String} strainFamily - The sleight's strain family
 * @returns {String[]} The bodies' actor uuids, none without a token on a scene
 */
export function fieldTargets(actor, field, strainFamily) {
    const token = attackerToken(actor)?.document ?? null;
    const scene = token?.parent ?? null;
    if (!scene) return [];
    return Array.from(bodiesWithin(scene, token, field.radius).values()).filter(body => fieldSuits(field, body, { strainFamily })).map(body => body.uuid);
}

/**
 * What a lasting field leaves on the async at its centre: the timer alone, or the sleight's own
 * rows as well where the sleight works on both sides.
 * @param {Object} landing - What sleightLanding read
 * @returns {Object} The landing for the async's own effect
 */
function fieldCentreLanding(landing) {
    if (landing.affects === "both") return { ...landing, affects: "target" };
    return { ...landing, affects: "target", changes: [], rollOptions: [], condition: null, overTime: null };
}

/**
 * Starts a lasting field once its sleight is on the async: the async's own effect keeps the attack,
 * and the active GM looks at who stands inside.
 * @param {Object} sent - The sleight's attack, delivered
 * @param {Actor} actor - The async
 * @returns {Promise<Boolean>} True once the field is kept
 */
export async function castField(sent, actor) {
    if (!actor?.isOwner) return false;
    const kept = await inOrder(`sensed:${actor.uuid}`, async () => {
        const effect = ownSleightEffect(actor, sent.id);
        if (!effect) return false;
        await effect.update({ [`flags.eclipsephase.${FIELD_FLAG}`]: { attack: storable(sent), tested: [] } });
        return true;
    });
    if (!kept) return false;
    const scene = attackerToken(actor)?.document?.parent ?? globalThis.canvas?.scene ?? null;
    if (isActiveGM()) await fieldPass(scene);
    else relayToActiveGM("fieldPass", { sceneId: scene?.id ?? null });
    return true;
}

/**
 * Looks at every field at work on a scene: who came inside, who left and who came back. Runs on
 * the active GM, one pass after the other and never alongside a sense's newcomer check.
 * @param {Scene} [scene] - The scene
 * @returns {Promise<Number>} How many bodies something changed for
 */
export function fieldPass(scene = globalThis.canvas?.scene) {
    newcomerCheck = newcomerCheck.then(() => walkFields(scene)).catch(error => {
        console.error("Eclipse Phase | Field check failed", error);
        return 0;
    });
    return newcomerCheck;
}

/**
 * One pass of fieldPass.
 * @param {Scene} scene - The scene
 * @returns {Promise<Number>} How many bodies something changed for
 */
async function walkFields(scene) {
    if (!isActiveGM() || !scene) return 0;
    const walked = new Set();
    let changed = 0;
    for (const token of Array.from(scene.tokens ?? [])) {
        const actor = token.actor;
        for (const effect of Array.from(actor?.effects ?? [])) {
            const field = effect.disabled ? null : effect.getFlag?.("eclipsephase", FIELD_FLAG);
            const key = `${actor.uuid}:${effect.id}`;
            if (!field?.attack?.field || walked.has(key)) continue;
            walked.add(key);
            changed += await walkField(scene, token, effect, field);
        }
    }
    return changed;
}

/**
 * Follows one field: bodies new to it resist once, or are affected at once where it is not
 * resisted; what it left on a body is switched off while the body is outside and on again when it
 * comes back. A token the GM hides counts as outside.
 * @param {Scene} scene - The scene
 * @param {TokenDocument} token - The async's token
 * @param {ActiveEffect} effect - The async's own effect of the sleight
 * @param {Object} field - attack and tested, as the effect keeps them
 * @returns {Promise<Number>} How many bodies something changed for
 */
async function walkField(scene, token, effect, field) {
    const { attack } = field;
    const inside = bodiesWithin(scene, token, attack.field.radius);
    const known = new Set(field.tested ?? []);
    const newcomers = Array.from(inside.values()).filter(body => !known.has(body.uuid) && fieldSuits(attack.field, body, attack));
    const present = new Map(Array.from(scene.tokens ?? []).filter(other => other.actor).map(other => [other.actor.uuid, other.actor]));
    let changed = 0;
    for (const uuid of known) {
        const body = present.get(uuid) ?? fromUuidSync(uuid);
        const left = body ? Array.from(body.effects ?? []).filter(candidate => {
            const flag = candidate.getFlag?.("eclipsephase", SLEIGHT_FLAG);
            return flag?.inField === true && flag.attackId === attack.id;
        }) : [];
        for (const landed of left) {
            const outside = !inside.has(uuid);
            if (landed.disabled === outside) continue;
            const ticks = landed.getFlag("eclipsephase", SLEIGHT_FLAG).overTime;
            await landed.update({ disabled: outside, ...(!outside && ticks ? { [`flags.eclipsephase.${SLEIGHT_FLAG}.overTimeState.ticks`]: damageTicksDue(ticks, landed, game.time.worldTime) } : {}) });
            changed++;
        }
    }
    if (!newcomers.length) return changed;
    await effect.update({ [`flags.eclipsephase.${FIELD_FLAG}.tested`]: [...known, ...newcomers.map(body => body.uuid)] });
    if (attack.field.unresisted) for (const body of newcomers) await landInField(attack, body);
    else await postDefenceCards({ ...attack, effect: FIELD_EFFECT }, newcomers);
    return changed + newcomers.length;
}

/**
 * Puts what a field's sleight leaves on a body inside it.
 * @param {Object} attack - The field's attack, with payload.landing
 * @param {Actor} target - The body
 * @param {String|null} [defenceId] - The defence it came through
 * @returns {Promise<Boolean>} True once it is on
 */
async function landInField(attack, target, defenceId = null) {
    const landing = attack.payload?.landing;
    if (!landing) return false;
    const async = attack.actorUuid ? await fromUuid(attack.actorUuid) : null;
    const result = landingResult(attack);
    const data = await sleightEffectData({ ...landing, affects: "target", asyncUuid: async?.uuid ?? null }, sleightPotency(landing, result), { target, attackId: attack.id ?? null, defenceId, inField: true, willing: attack.willing === true });
    await setSleightEffect({ actorUuid: target.uuid, data });
    const rule = getLandingRule(landing.rule);
    if (rule) await rule.onLand({ attack, target, async, landing, result });
    return true;
}

/**
 * Carries out a body's defence against a field: one that lost carries what the sleight leaves, and a
 * pool point that turned the defence takes the earlier landing back first.
 * @param {Object} attack - The field's attack
 * @param {Actor} target - The body
 * @param {String} outcome - "hit" or "none"
 * @param {Object} [options] - byPool and defenceId, as attacks.js passes them
 * @returns {Promise<Boolean>} True when the sleight took hold
 */
export async function landField(attack, target, outcome, { byPool = false, defenceId = null } = {}) {
    if (byPool && defenceId) await setSleightEffect({ actorUuid: target.uuid, defenceId });
    if (outcome === "none") return false;
    return landInField(attack, target, defenceId);
}

/**
 * Ends a field: what its sleight left on the bodies it reached goes.
 * @param {Object} field - attack and tested, as the async's effect kept them
 * @returns {Promise<Number>} How many bodies it had reached
 */
export async function endField(field) {
    const reached = field?.tested ?? [];
    for (const uuid of reached) await setSleightEffect({ actorUuid: uuid, attackId: field.attack.id });
    return reached.length;
}

// A sleight used by touch on someone who would rather not be touched (Core p.276): the async first
// lands a touch-only melee attack (+20, no damage) that the target may Fray against; a card then
// offers the sleight at touch range (+20), or, when the touch failed, at point-blank (+10).
export const PSI_TOUCH_TEMPLATE = "systems/eclipsephase/templates/chat/psi-touch.html";

// The outcomes after which a touch card offers its sleight: touched, or avoided or missed, which
// leave point-blank.
const TOUCH_SETTLED = ["touched", "avoided", "missed"];

registerCard("psiTouch", {
    render: renderTouchCard,
    mutations: { used: state => ({ ...state, used: true }) }
});

/**
 * Draws the card that follows a touch attack: what became of the touch, and the sleight to use.
 * @param {Object} state - The card's psiTouch flag
 * @returns {Promise<String>} The markup
 */
export function renderTouchCard(state) {
    const outcome = state.outcome;
    return foundry.applications.handlebars.renderTemplate(PSI_TOUCH_TEMPLATE, {
        headline: game.i18n.format("ep2e.chat.psiTouch.headline", { sleight: state.sleightName }),
        status: game.i18n.format(`ep2e.chat.psiTouch.${outcome}`, { target: state.targetName }),
        button: TOUCH_SETTLED.includes(outcome)
            ? game.i18n.format(outcome === "touched" ? "ep2e.chat.psiTouch.useTouch" : "ep2e.chat.psiTouch.usePointBlank", { sleight: state.sleightName })
            : "",
        used: state.used === true,
        actorUuid: state.actorUuid
    });
}

/**
 * Whether a sleight's roll has to start with a touch attack: a psi-gamma sleight with Touch ticked,
 * aimed at a target who is not willing, and not already past its touch.
 * @param {Object} rollContext - The roll context
 * @param {Object} values - What the dialog returned
 * @returns {Boolean} True when the touch comes first
 */
export function touchComesFirst(rollContext, values) {
    return !!gammaSleight(rollContext) && isChecked(values?.psiTouch) && !isChecked(values?.willing)
        && values?.touchSettled !== true && chosenTargets(values).length > 0;
}

/**
 * Starts a sleight with its touch attack: a melee test at +20 against the picked target, who gets
 * the usual card to defend from. The melee dialog is shown with the target already chosen. The
 * sleight's own dialog values ride along, so it can be used afterwards without asking again.
 * @param {Object} rollContext - The sleight's roll context
 * @param {Object} values - What the sleight's dialog returned
 * @returns {Promise<Boolean>} True when the touch attack was started
 */
export async function startTouch(rollContext, values) {
    if (!touchComesFirst(rollContext, values)) return false;
    const actor = rollContext.actor;
    const sleight = gammaSleight(rollContext);
    const [target] = chosenTargets(values);
    const dataset = {
        name: game.i18n.localize("ep2e.skills.vigorSkills.melee"),
        key: "melee",
        type: "skill",
        rollvalue: actor.system.skillsVig?.melee?.roll ?? 0,
        specname: actor.system.skillsVig?.melee?.specname ?? "",
        pooltype: "Vigor",
        contextFlags: {
            targetedAttack: {
                effect: "touch",
                targets: 1,
                area: false,
                weaponName: sleight.name,
                touch: true,
                strainFamily: sleight.system.strainFamily ?? "psi",
                preTargets: [target],
                payload: { sleightName: sleight.name, dataset: storable(rollContext.dataset), options: storable(values) }
            }
        }
    };
    await RollCheck(dataset, actor.system, actor, {}, null, "skill");
    return true;
}

/**
 * The card that follows a touch attack, once posted.
 * @param {Object} attack - The touch attack
 * @returns {ChatMessage|undefined} The card
 */
function touchCardFor(attack) {
    return game.messages.find(message => message.getFlag?.("eclipsephase", "psiTouch")?.attackId === attack.id);
}

/**
 * Sets the card that follows a touch attack, posting it the first time. It is seen as the sleight's
 * own roll would be - public, private or blind as chosen in the sleight's dialog - not as the melee
 * test, so the touch does not give the psi away.
 * @param {Object} attack - The touch attack
 * @param {ChatMessage|null} card - The attack card, whose speaker the follow-up shares
 * @param {Object} change - outcome ("touched", "avoided" or "missed") and the target
 * @returns {Promise<ChatMessage|Boolean>} The card posted, or whether it was changed
 */
export async function setTouchCard(attack, card, { outcome, target }) {
    const existing = touchCardFor(attack);
    if (existing) return updateCard(existing, "psiTouch", "merge", { outcome });
    const state = {
        attackId: attack.id,
        actorUuid: attack.actorUuid,
        sleightName: attack.payload?.sleightName ?? attack.weaponName,
        targetUuid: target?.uuid ?? "",
        targetName: target?.name ?? "",
        outcome,
        used: false,
        dataset: attack.payload?.dataset ?? {},
        options: attack.payload?.options ?? {}
    };
    const { blind, recipientList } = inheritChatVisibility(null, state.options.rollMode);
    return ChatMessage.create({
        speaker: card?.speaker ?? ChatMessage.getSpeaker(),
        content: await renderCard("psiTouch", state),
        whisper: recipientList.length ? recipientList : null,
        blind,
        flags: { eclipsephase: { psiTouch: state } }
    });
}

/**
 * Uses the sleight a touch card offers, once: at touch range when the touch landed, at point-blank
 * when it did not, with the dialog values chosen before the touch.
 * @param {ChatMessage} message - The touch card
 * @returns {Promise<Boolean>} True when the sleight was rolled
 */
export async function useSleightAfterTouch(message) {
    const state = message?.getFlag?.("eclipsephase", "psiTouch");
    if (!state || state.used || !TOUCH_SETTLED.includes(state.outcome)) return false;
    const actor = await fromUuid(state.actorUuid);
    if (!actor?.isOwner) return false;
    await updateCard(message, "psiTouch", "used");
    const touched = state.outcome === "touched";
    await RollCheck(state.dataset, actor.system, actor, {
        skipDialog: true,
        presetOptions: { ...state.options, psiTouch: touched, measuredRanges: touched ? "" : "2", preTargets: state.targetUuid, touchSettled: true }
    }, null, "psiSleight");
    return true;
}

/**
 * Lets touch attacks lead to their sleight. A melee test rolled with Touch Attack unticked is no
 * touch: it carries no attack, and no card follows. Once the target has defended, a card offers it at touch
 * range or at point-blank, and changes when a pool point turns the defence around. A touch attack
 * that misses offers point-blank at once; a pool point that turns it into a hit takes that card
 * back, and the defence brings a new one.
 * @returns {void}
 */
export function registerPsiTouch() {
    Hooks.on("eclipsephase.preRoll", context => {
        if (context?.flags?.targetedAttack?.effect === "touch" && !isChecked(context.options?.touchOnly)) delete context.flags.targetedAttack;
    });
    registerAttackEffect("touch", {
        resolve: async (attack, target, outcome) => {
            await setTouchCard(attack, game.messages.get(attack.messageId) ?? null, { outcome: outcome === "hit" ? "touched" : "avoided", target });
        }
    });
    Hooks.on("eclipsephase.postRoll", async context => {
        const attack = context?.flags?.targetedAttack;
        if (attack?.effect !== "touch" || !context.message) return;
        const target = attack.preTargets?.[0] ? await fromUuid(attack.preTargets[0]) : null;
        if (!isHit(context.outputData?.alternatives?.originalResult)) await setTouchCard(attack, context.message, { outcome: "missed", target });
    });
    // A pool point that turns a missed touch into a hit takes back its card; a card the defence
    // settled stays, since the defence decided the touch.
    Hooks.on("eclipsephase.poolResult", async ({ context, newResult }) => {
        const attack = context?.targetedAttack;
        if (attack?.effect !== "touch" || !isHit(newResult)) return;
        const card = touchCardFor(attack);
        if (card?.getFlag("eclipsephase", "psiTouch")?.outcome === "missed" && card.isOwner) await card.delete();
    });
}


/**
 * A sleight that works like a shock attack - Short Circuit, Ki's Cold Start (Core p.219): the target
 * falls prone, is incapacitated for 1 action turn plus 2 per superior success, and stunned for 3
 * minutes; a card says so, seen as the attack was.
 * @param {Object} context - attack, target, landing and result
 * @returns {Promise<Object[]>} The conditions put on
 */
export async function landShock({ attack, target, landing, result }) {
    const conditions = shockConditions(superiorResults(result, attack?.roll?.value));
    await inflictConditions(target, conditions.map(({ id, span }) => ({ id, options: { span, flags: { sleightShock: attack?.id ?? null } } })));
    await postLandingOutcome(attack, target, landing, game.i18n.format("ep2e.chat.strike.outcome", { name: target.name, conditions: conditionNames(conditions) }));
    return conditions;
}

/**
 * A sleight that works like a pain effect - Pain (Core p.216): -20 until the end of the next turn,
 * -10 with Pain Tolerance I, and the target flees with its next action; Pain Tolerance II shrugs it
 * off. The target already resisted the sleight, so no further check is asked.
 * @param {Object} context - attack, target and landing
 * @returns {Promise<Boolean>} True when the pain took hold
 */
export async function landPain({ attack, target, landing }) {
    const tolerance = Number(target.system?.additionalSystems?.painTolerance) || 0;
    if (tolerance >= 2) {
        await postLandingOutcome(attack, target, landing, game.i18n.format("ep2e.chat.strike.immune", { name: target.name, effect: game.i18n.localize("ep2e.chat.strike.pain.name") }));
        return false;
    }
    await sufferPain(target, tolerance);
    await postLandingOutcome(attack, target, landing, game.i18n.format("ep2e.chat.strike.flee", { name: target.name }));
    return true;
}

/**
 * Posts what a sleight's landing did on a card, seen as the attack card was.
 * @param {Object} attack - The attack
 * @param {Actor} target - The target
 * @param {Object} landing - What sleightLanding read
 * @param {String} headline - What happened
 * @returns {Promise<ChatMessage>} The card
 */
function postLandingOutcome(attack, target, landing, headline) {
    const origin = attack?.messageId ? game.messages.get(attack.messageId) : null;
    return postCard(target, { icon: "fa-brain", color: "--iconBlue", headline, rows: [{ label: game.i18n.localize("ep2e.psi.sleightLabel"), html: mentionFor(attack, target, landing.name) }] }, {}, followUpVisibility(origin, [target]).whisper);
}

// What a query asks of its target, in the order the sheet offers it, and who gets the answer.
export const QUERY_KINDS = Object.freeze(["trait", "ware", "strainFamily", "bodyKind", "condition", "dose"]);
export const QUERY_RECIPIENTS = Object.freeze(["async", "gm"]);

// The kinds whose name is picked from the compendiums' names, and the bodies and the conditions a
// query can ask for.
const QUERY_LISTED = ["trait", "ware", "dose"];
const QUERY_BODIES = ["biomorph", "synthmorph", "infomorph", "bot", "vehicle", "animal", "cyberbrain"];
const QUERY_CONDITIONS = [...SLEIGHT_CONDITIONS, "dead", "invisible"];

/**
 * The choices a query row picks from: the names in the compendiums for a trait, ware or dose, the
 * closed set of any other kind.
 * @param {String} kind - The row's kind
 * @returns {Object[]|null} value and label per choice; null while the compendiums' names are not
 *   read yet, when the name is written instead
 */
export function queryChoices(kind) {
    if (QUERY_LISTED.includes(kind)) {
        const names = CONFIG.compendiumList?.names?.[kind] ?? [];
        return names.length ? names.map(name => ({ value: name, label: name })) : null;
    }
    if (kind === "strainFamily") return listStrainFamilies().map(family => ({ value: family.id, label: game.i18n.localize(family.label) }));
    if (kind === "bodyKind") return QUERY_BODIES.map(id => ({ value: id, label: game.i18n.localize(`ep2e.targeting.kind.${id}`).replace(/^./, letter => letter.toUpperCase()) }));
    if (kind === "condition") return QUERY_CONDITIONS.map(id => ({ value: id, label: game.i18n.localize(id === "impaired" ? "ep2e.item.aspect.table.condition.impaired" : `ep2e.conditions.${id}.name`) }));
    return null;
}

/**
 * The levels of a strain family a query can ask for at least.
 * @param {String} family - The strain family
 * @returns {Object[]} value (the tier) and label (its trait's name) per level
 */
export function queryTiers(family) {
    return Object.entries(getStrainFamily(family).tierTraits ?? {}).map(([tier, trait]) => ({ value: Number(tier), label: trait.name }));
}

/**
 * The tier of a strain family an actor has of its own: the highest of the family's traits it
 * carries, leaving out one a running dose lends.
 * @param {Actor} actor - The actor
 * @param {String} family - The strain family
 * @returns {Number} The tier, 0 for none
 */
export function familyTier(actor, family) {
    const traits = getStrainFamily(family).tierTraits ?? {};
    const own = new Set(Array.from(actor?.items ?? []).filter(item => item.type === "traits" && !item.getFlag?.("eclipsephase", "grantedBy")).map(item => item.name));
    return Object.keys(traits).map(Number).filter(tier => own.has(traits[tier].name)).reduce((top, tier) => Math.max(top, tier), 0);
}

/**
 * Whether a query row has all it needs to be asked.
 * @param {Object} row - kind, name and tier
 * @returns {Boolean} True for a row with a kind and a name
 */
function queryRowFilled(row) {
    return QUERY_KINDS.includes(row?.kind) && String(row?.name ?? "").trim() !== "";
}

/**
 * What one row of a query finds in the target: the trait, ware or dose of the name asked for, the
 * family's trait the target carries, its kind of body or its condition. Names are compared without
 * regard to case.
 * @param {Actor} target - The target
 * @param {Object} row - kind, name and, for a strain family, tier
 * @returns {String|null} What was found, by name; null when the row finds nothing
 */
export function queryFinds(target, row = {}) {
    if (!queryRowFilled(row)) return null;
    const same = value => String(value ?? "").trim().toLowerCase() === String(row.name).trim().toLowerCase();
    const carried = type => Array.from(target?.items ?? []).find(item => item.type === type && same(item.name))?.name ?? null;
    if (row.kind === "trait") return carried("traits");
    if (row.kind === "ware") return carried("ware");
    if (row.kind === "strainFamily") {
        const tier = familyTier(target, row.name);
        return tier >= (Number(row.tier) || 1) ? getStrainFamily(row.name).tierTraits[tier].name : null;
    }
    if (row.kind === "bodyKind") return targetKinds(target).includes(row.name) ? queryRowName(row) : null;
    if (row.kind === "condition") {
        const found = Array.from(activeConditions(target)).find(id => id === row.name || conditionEntry(id)?.group === row.name);
        return found ? game.i18n.localize(`ep2e.conditions.${found}.name`) : null;
    }
    return Array.from(target?.effects ?? []).filter(effect => effect.active !== false).map(effect => effect.getFlag?.("eclipsephase", "dose")?.name).find(same) ?? null;
}

/**
 * Whether the target is what one row of a query asks for.
 * @param {Actor} target - The target
 * @param {Object} row - kind, name and, for a strain family, tier
 * @returns {Boolean} True when the row finds it
 */
export function queryMatches(target, row = {}) {
    return queryFinds(target, row) !== null;
}

/**
 * A sleight's query as it is asked: who gets the answer and the rows that can be asked.
 * @param {Object} query - The sleight's system.query
 * @returns {Object} recipient and rows
 */
export function queryData(query = {}) {
    const rows = (Array.isArray(query?.rows) ? query.rows : []).filter(queryRowFilled).map(row => ({ kind: row.kind, name: String(row.name).trim(), tier: Number(row.tier) || 1 }));
    return { recipient: QUERY_RECIPIENTS.includes(query?.recipient) ? query.recipient : "async", rows };
}

/**
 * What a query row of a closed set asks for, in words.
 * @param {Object} row - kind and name
 * @returns {String} e.g. "Synthmorph"
 */
function queryRowName(row) {
    return queryChoices(row.kind)?.find(choice => choice.value === row.name)?.label ?? row.name;
}

/**
 * The choices of one row as the sheet shows them: the one in use marked, and a name the
 * compendiums do not know kept as a choice of its own.
 * @param {Object} row - kind and name
 * @returns {Object[]|null} value, label and selected per choice; null for a written name
 */
function queryRowChoices(row) {
    const choices = queryChoices(row.kind);
    if (!choices) return null;
    const own = row.name && !choices.some(choice => choice.value === row.name) ? [{ value: row.name, label: row.name }] : [];
    return [...own, ...choices].map(choice => ({ ...choice, selected: choice.value === row.name }));
}

/**
 * The rows the sheet's query editor shows: one per stored row, and an empty one to start the next
 * once every row has its kind and its name.
 * @param {Object} query - The sleight's system.query
 * @param {Boolean} [editable] - Whether the sheet can be edited; without it no empty row is shown
 * @returns {Object[]} index, open, kinds, name, choices (null for a written name), tiers (null
 *   unless a strain family is asked for) and footnote
 */
export function queryRows(query = {}, editable = true) {
    const stored = Array.isArray(query?.rows) ? query.rows : [];
    const shown = editable && stored.every(queryRowFilled) ? [...stored, { kind: "", name: "", tier: 1 }] : stored;
    return shown.map((row, index) => ({
        index,
        open: index >= stored.length,
        kinds: QUERY_KINDS.map(kind => ({ value: kind, label: game.i18n.localize(`ep2e.item.query.kinds.${kind}`), selected: kind === row.kind })),
        name: row.name ?? "",
        choices: queryRowChoices(row),
        tiers: row.kind === "strainFamily" ? queryTiers(row.name).map(tier => ({ ...tier, selected: tier.value === (Number(row.tier) || 1) })) : null,
        footnote: QUERY_KINDS.includes(row.kind) ? game.i18n.localize(`ep2e.item.query.notes.${row.kind}`) : ""
    }));
}

/**
 * A query's rows after one was edited. An index past the last row starts a new one; a new kind
 * takes the first of its closed set, or no name yet where one is picked from the compendiums.
 * @param {Object[]} rows - The sleight's system.query.rows
 * @param {Number} index - The row
 * @param {Object} changes - The fields to set: kind, name or tier
 * @returns {Object[]} The rows to store
 */
export function editQueryRow(rows = [], index, changes = {}) {
    const edited = foundry.utils.deepClone(Array.isArray(rows) ? rows : []);
    if (index >= edited.length) edited.push({ kind: "", name: "", tier: 1 });
    const row = edited[Math.min(index, edited.length - 1)];
    if (changes.kind !== undefined && changes.kind !== row.kind) Object.assign(row, { kind: changes.kind, name: QUERY_LISTED.includes(changes.kind) ? "" : queryChoices(changes.kind)?.[0]?.value ?? "", tier: 1 });
    if (changes.name !== undefined) Object.assign(row, { name: changes.name, tier: 1 });
    if (changes.tier !== undefined) row.tier = Number(changes.tier) || 1;
    return edited;
}

/**
 * A query's rows without one.
 * @param {Object[]} rows - The sleight's system.query.rows
 * @param {Number} index - The row to drop
 * @returns {Object[]} The rows to store
 */
export function removeQueryRow(rows = [], index) {
    return foundry.utils.deepClone(Array.isArray(rows) ? rows : []).filter((row, at) => at !== index);
}

/**
 * A sleight that answers a question about its target - Sense Infection: yes when the target is
 * what any of the sleight's rows asks for. A GM's client posts the answer, so the target's player
 * never writes a card that is not for them.
 * @param {Object} context - target, async and landing
 * @returns {Promise<Boolean|null>} The answer, or null when the active GM was asked to give it
 */
export async function landQuery({ target, async, landing }) {
    const request = { targetUuid: target.uuid, asyncUuid: async?.uuid ?? null, sleightName: landing.name, query: queryData(landing.query) };
    if (game.user.isGM) return answerQuery(request);
    relayToActiveGM("queryAnswer", request);
    return null;
}

/**
 * Posts a query's answer on a card, naming what was found: to the async's players and the GMs, or
 * to the GMs alone.
 * @param {Object} request - targetUuid, asyncUuid, sleightName and query (recipient and rows)
 * @returns {Promise<Boolean>} The answer
 */
export async function answerQuery({ targetUuid, asyncUuid, sleightName, query }) {
    const target = await fromUuid(targetUuid);
    const async = asyncUuid ? await fromUuid(asyncUuid) : null;
    if (!target) return false;
    const found = [...new Set((query?.rows ?? []).map(row => queryFinds(target, row)).filter(Boolean))];
    const secret = query?.recipient === "gm" || !async;
    const rows = [{ label: game.i18n.localize("ep2e.psi.sleightLabel"), value: sleightName }];
    if (secret) rows.push({ value: game.i18n.localize("ep2e.chat.query.gmOnly") });
    const whisper = [...new Set([...(secret ? [] : defenders(async)), ...gmWhisper()])];
    const headline = game.i18n.format(`ep2e.chat.query.${found.length ? "yes" : "no"}`, { sleight: sleightName, target: target.name, found: found.join(", ") });
    await postCard(async ?? target, { icon: "fa-brain", color: "--iconBlue", headline, rows }, { eclipsephase: { queryAnswer: { yes: found.length > 0, targetUuid, recipient: query?.recipient ?? "async" } } }, whisper);
    return found.length > 0;
}

/**
 * Asks which sense a sleight takes - Block Sense, Ki's Blackout.
 * @param {Object} context - target and request
 * @returns {Promise<Boolean>} True when something was chosen
 */
async function chooseSense({ request }) {
    const entries = SENSES.map(id => ({ id, label: game.i18n.localize(`ep2e.psi.sense.${id}`) }));
    const sense = await searchableListSelection(entries, "ep2e.psi.choice.senseHeader", "ep2e.psi.choice.senseCopy");
    if (sense?.cancelled || !sense?.selection) return false;
    return applySleightChoice({ ...request, sense: sense.selection });
}

/**
 * Takes a sense from a sleight's target (Core p.282): lost sight is Blinded, lost hearing Deafened;
 * any other sense costs -30 on the actions that rely on it, offered on every roll.
 * @param {ActiveEffect} effect - The sleight's effect on the target
 * @param {String} sense - A key of SENSES
 * @param {String} sleightName - The sleight
 * @param {Actor} target - The target
 * @returns {Promise<String>} The card's text
 */
export async function loseSense(effect, sense, sleightName, target) {
    const label = game.i18n.localize(`ep2e.psi.sense.${sense}`);
    const name = game.i18n.format("ep2e.psi.choice.effectName", { sleight: sleightName, skill: label });
    const condition = SENSE_CONDITIONS[sense] ?? null;
    const flag = effect.getFlag("eclipsephase", SLEIGHT_FLAG);
    const rollOptions = condition ? flag.rollOptions ?? [] : [...(flag.rollOptions ?? []), { id: "lostSense", label: game.i18n.format("ep2e.psi.option.lostSense", { sense: label }), value: LOST_SENSE_MODIFIER, appliesTo: [] }];
    const changes = condition ? conditionStatusEffects().find(status => status.id === condition).changes : [];
    await effect.update({
        name,
        ...(condition ? { img: conditionEntry(condition).img, statuses: [condition], showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS, "system.changes": [...(effect.changes ?? []), ...changes] } : {}),
        [`flags.eclipsephase.${SLEIGHT_FLAG}.name`]: name,
        [`flags.eclipsephase.${SLEIGHT_FLAG}.choice`]: { rule: "loseSense", sense },
        [`flags.eclipsephase.${SLEIGHT_FLAG}.rollOptions`]: rollOptions
    });
    return game.i18n.format("ep2e.psi.choice.senseChosen", { sleight: sleightName, target: target.name, sense: label });
}

/**
 * Ends the sleights held on an actor by eye contact - Basilisk Stare - once it is attacked or moved
 * (Core p.281): the async stops sustaining them on that actor, and a card says the contact is lost.
 * @param {Actor} actor - The actor attacked or moved
 * @param {Object} [options] - except: the attack whose own sleight it is, which does not break it
 * @returns {Promise<Number>} How many ended
 */
export async function breakContact(actor, { except = null } = {}) {
    const held = Array.from(actor?.effects ?? []).map(effect => effect.getFlag?.("eclipsephase", SLEIGHT_FLAG)).filter(flag => flag?.breaksContact && (!except || flag.attackId !== except));
    for (const flag of held) {
        const async = flag.asyncUuid ? await fromUuid(flag.asyncUuid) : null;
        const sustained = sustainRecords(async).some(record => record.getFlag("eclipsephase", SUSTAIN_FLAG).attackId === flag.attackId);
        if (sustained) await endSustainingOn(async, [{ attackId: flag.attackId, uuid: actor.uuid }]);
        else await setSleightEffect({ actorUuid: actor.uuid, attackId: flag.attackId, targetUuid: flag.targetUuid });
        const mention = sleightMention({ sleightName: flag.sleightName, asyncUuid: flag.asyncUuid, targetUuid: flag.targetUuid ?? actor.uuid, attackId: flag.attackId, willing: flag.willing });
        const readers = [...new Set([...defenders(actor), ...(async ? defenders(async) : []), ...gmList()])];
        await postCard(actor, { icon: "fa-eye-slash", color: "--iconBlue", headline: game.i18n.format("ep2e.psi.contactLost", { sleight: mention, target: actor.name }) }, {}, readers);
    }
    return held.length;
}
