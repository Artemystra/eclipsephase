import { rollChecksSideBySide, readDialogValues, isHit, WEAPON_DAMAGE_OUTPUT } from "./dice.js"
import { settleOnRoll, spentOrOriginalResult } from "./cards.js"
import { rollHarm } from "./damage.js"
import { egoFlexLeft } from "./pools.js"
import { tempEffectCreation, tempEffectDeletion } from "../common/general-sheet-functions.js"
import { updateCard, inOrder } from "../common/chat-cards.js"
import { registerSocketActions, runOrRelay } from "../common/socket.js"

// The tests a change of body calls for: an Integration Test (SOM) and a Stress Test (WIL), asked for
// in one dialog and rolled as any other test, each on a card of its own. What a test brings lands
// once: at once when no pool point could change it, else when one is spent or the result accepted.

const INTEGRATION_PREFIX = "ep2e.morph.sleeving.announce.result.effectIntegrationIssues.";

/**
 * How long a failed Integration Test hampers the character. RAW: a day, plus a day per superior
 * failure, which the result code already distinguishes.
 * @param {Number} integrationResult - The result code of the Integration Test
 * @returns {Object} The label naming the span and the number of days it lasts
 */
export function integrationPenalty(integrationResult) {
  if (integrationResult === 2) return { label: INTEGRATION_PREFIX + "oneDay", days: 1 };
  if (integrationResult === 1) return { label: INTEGRATION_PREFIX + "twoDay", days: 2 };
  return { label: INTEGRATION_PREFIX + "threeDay", days: 3 };
}

// The two ways a failed Stress Test can hurt, chosen before the roll.
const STRESS_OPTIONS = [
    { id: "minorStress", label: "ep2e.dialog.selectStress.minorLabel", description: "ep2e.dialog.selectStress.minorDescription" },
    { id: "majorStress", label: "ep2e.dialog.selectStress.majorLabel", description: "ep2e.dialog.selectStress.majorDescription" }
];
const STRESS_CHOICE_TEMPLATE = "systems/eclipsephase/templates/chat/resleeve-stress.html";
const SLEEVING_TESTS = {
  integration: { title: "ep2e.morph.sleeving.title.resleevingIntegration", aptitude: "som", rolledFrom: "integration", task: "ep2e.morph.sleeving.result.taskIntegration" },
  stress: { title: "ep2e.morph.sleeving.title.resleevingStress", aptitude: "wil", rolledFrom: "stressTest", task: "ep2e.morph.sleeving.result.taskStress" }
};
// The roll flag a sleeving test travels under, and the card flag that says how it went.
const SLEEVING_CHECK = "sleevingCheck";
const SLEEVING_DONE = "sleevingDone";

/**
 * Asks for the tests a body change calls for in one dialog - the Integration Test (SOM) and the
 * Stress Test (WIL) side by side, what a failed Stress Test costs and who sees them - and rolls
 * them, each on its own roll card.
 * @param {Object} data - The click, its currentTarget's dataset naming the actor and the type:
 *   "resleeve" (both tests), "integration" or "stress"
 * @returns {Promise<Object[]|null>} What each roll returned, or null when cancelled
 */
export async function sleevingTest(data) {
  const { actorid, type } = data.currentTarget.dataset;
  const actor = game.actors.get(actorid);
  const kinds = { integration: ["integration"], stress: ["stress"] }[type] ?? ["integration", "stress"];
  const id = foundry.utils.randomID();
  const checks = kinds.map(kind => {
    const { title, aptitude, rolledFrom } = SLEEVING_TESTS[kind];
    return {
      heading: game.i18n.localize(title),
      rolledFrom,
      actorModel: actor.system,
      actorWhole: actor,
      dataset: {
        name: title,
        rolltype: "skill",
        aptvalue: actor.system.aptitudes[aptitude].value,
        apttype: aptitude,
        rollvalue: actor.system.aptitudes[aptitude].roll,
        dialogTitle: game.i18n.localize(title),
        ...(type === "integration" ? {} : { egoFlexFor: id }),
        contextFlags: { [SLEEVING_CHECK]: { id, kind, actorUuid: actor.uuid, tests: kinds.length }, acceptResult: true }
      }
    };
  });
  const shared = kinds.includes("stress")
    ? { content: await foundry.applications.handlebars.renderTemplate(STRESS_CHOICE_TEMPLATE, { options: STRESS_OPTIONS }), read: root => readDialogValues(root, ["stressSeverity"]) }
    : {};
  const task = kinds.length > 1 ? "ep2e.morph.sleeving.result.taskResleeve" : SLEEVING_TESTS[kinds[0]].task;
  const title = game.i18n.format("ep2e.morph.sleeving.title.dialog", { task: game.i18n.localize(task), name: actor.name });
  const rolled = await rollChecksSideBySide(checks, { title, shared });
  if (!rolled) return null;
  const announcement = game.messages.get(data.currentTarget.closest?.(".chat-message")?.dataset?.messageId);
  if (announcement) await runOrRelay(announcement, "markSleevingRolled", () => markSleevingRolled(announcement));
  return rolled.results;
}

/**
 * Takes the roll buttons off a body change's announcement once its tests are rolled, and says so.
 * @param {ChatMessage} message - The announcement
 * @returns {Promise<ChatMessage|null>} The card, or null when it had no buttons left
 */
export async function markSleevingRolled(message) {
    const doc = new DOMParser().parseFromString(String(message?.content ?? ""), "text/html")
    const buttons = doc.querySelector(".ownerOnlyControl, .privateChatButton")
    if (!buttons) return null
    const note = doc.createElement("p")
    note.className = "footnote"
    note.textContent = game.i18n.localize("ep2e.morph.sleeving.announce.rolled")
    buttons.replaceWith(note)
    return message.update({ content: doc.body.innerHTML })
}

/**
 * Settles the sleeving tests from the roll pipeline, and lets the active GM take the buttons off an
 * announcement this client may not change.
 * @returns {void}
 */
export function registerSleeving() {
  settleOnRoll(SLEEVING_CHECK, (check, passed, { byPool, message, result }) => settleSleevingTest(check, result, message, { byPool }));
  Hooks.on("eclipsephase.preRoll", context => {
    if (!context?.flags?.[SLEEVING_CHECK]) return;
    context.flags[SLEEVING_CHECK].stressSeverity = context.options?.stressSeverity;
    if (context.pool?.egoFlexFor) context.pool.flexPoolValue = egoFlexLeft(context.actor, context.pool.egoFlexFor);
  });
  registerSocketActions({
    markSleevingRolled: async ({ messageId }) => {
      const message = game.messages.get(messageId);
      if (message) await markSleevingRolled(message);
    }
  });
}

/**
 * Accepts a sleeving test as it stands and settles it.
 * @param {ChatMessage} message - The test's roll card
 * @returns {Promise<String|null>} What settleSleevingTest returned, null when it is accepted already
 */
export async function acceptSleevingTest(message) {
  const roll = message?.getFlag?.("eclipsephase", "roll");
  if (!roll?.[SLEEVING_CHECK] || message.getFlag("eclipsephase", "taskCard")?.accepted) return null;
  return settleSleevingTest(roll[SLEEVING_CHECK], spentOrOriginalResult(roll), message, { accepted: true });
}

/**
 * Settles a sleeving test, once: a failed Integration Test hampers the character for a day or more,
 * a failed Stress Test costs stress, minor or major, and major stress costs a point even when the
 * test is passed (Core p.289). While a pool point could still change the
 * result, it waits. A test that passed can still be turned into a failure by the GM. What follows is
 * seen as the roll was.
 * @param {Object} check - The sleevingCheck the roll carried: id, kind, actorUuid, tests, and
 *   stressSeverity ("minorStress" or "majorStress")
 * @param {Number} result - The result tier as it now stands
 * @param {ChatMessage} message - The test's roll card
 * @param {Object} [options] - byPool: a pool point was just spent; accepted: the result was accepted
 * @returns {Promise<String|null>} "passed" or "failed", or null when nothing was settled
 */
export function settleSleevingTest(check, result, message, { byPool = false, accepted = false } = {}) {
  return inOrder(`sleeving:${check.id}`, async () => {
    const state = message.getFlag("eclipsephase", "taskCard");
    const open = byPool || accepted;
    if (!open && state?.data?.alternatives?.options?.available === true) return null;
    const outcome = isHit(result) ? "passed" : "failed";
    const earlier = message.getFlag("eclipsephase", SLEEVING_DONE);
    if (earlier === "failed" || earlier === outcome) return null;
    const actor = await fromUuid(check.actorUuid);
    if (!actor) return null;
    await updateCard(message, "taskCard", open ? "accepted" : "merge", {}, { extra: { [`flags.eclipsephase.${SLEEVING_DONE}`]: outcome } });

    const visibility = { whisper: message.whisper ?? [], blind: message.blind === true };
    const major = check.kind === "stress" && check.stressSeverity === "majorStress";
    const stress = formula => rollHarm(actor, { formula, target: "mental", copy: "ep2e.morph.sleeving.announce.result.stressCopy", rollTitle: "ep2e.roll.announce.stressReceived", ...visibility });
    if (outcome === "passed") {
      if (major) await stress("1");
      else if (cleanChange(check, message)) await postSleevingNote(actor, "ep2e.morph.sleeving.announce.result.cleanCopy", visibility);
    }
    else if (check.kind === "integration") {
      await putIntegrationIssues(actor, result);
      await postSleevingNote(actor, "ep2e.morph.sleeving.announce.result.integrationCopy", visibility);
    }
    else if (major) await stress(earlier === "passed" ? "1d10 - 1" : "1d10");
    else await stress("1d6");
    return outcome;
  });
}

/**
 * Whether every other test of the same change of body is rolled and passed without costing stress.
 * @param {Object} check - The sleevingCheck of one test
 * @param {ChatMessage} message - That test's roll card
 * @returns {Boolean} True when this one completes a clean change
 */
function cleanChange(check, message) {
  const others = Array.from(game.messages ?? []).filter(card => card.id !== message.id && card.getFlag?.("eclipsephase", "roll")?.[SLEEVING_CHECK]?.id === check.id);
  return others.length + 1 >= check.tests && others.every(card => card.getFlag("eclipsephase", SLEEVING_DONE) === "passed"
    && card.getFlag("eclipsephase", "roll")[SLEEVING_CHECK].stressSeverity !== "majorStress");
}

/**
 * Puts the Integration Issues on a character, in place of those from an earlier change of body.
 * @param {Actor} actor - The character
 * @param {Number} result - The Integration Test's result tier
 * @returns {Promise<void>} Resolves once they are on
 */
async function putIntegrationIssues(actor, result) {
  const { label, days } = integrationPenalty(result);
  const name = `${game.i18n.localize(`${INTEGRATION_PREFIX}title`)}: ${game.i18n.localize(label)}`;
  const key = "system.additionalSystems.sleeving.integrationIssues";
  await tempEffectDeletion(actor, "eclipsephase", "effectKey", ["integrationIssues"]);
  await tempEffectCreation(actor, name, "systems/eclipsephase/resources/icons/substract.png", [
    { key: `${key}.title`, mode: 2, value: name },
    { key: `${key}.value`, mode: 2, value: -10 },
    { key: `${key}.identifier`, mode: 2, value: "integrationIssues" }
  ], "integrationIssues", days * 24);
}

/**
 * Says in the chat what a change of body did.
 * @param {Actor} actor - The character
 * @param {String} copy - The text's localization key
 * @param {Object} visibility - whisper (user ids, empty for public) and blind
 * @returns {Promise<ChatMessage>} The card
 */
async function postSleevingNote(actor, copy, { whisper, blind }) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: actor.name }),
    content: await foundry.applications.handlebars.renderTemplate(WEAPON_DAMAGE_OUTPUT, { type: "defaultDamage", copy }),
    ...(whisper.length ? { whisper } : {}),
    blind
  });
}
