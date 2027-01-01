import { elapsedTime } from "./time.js";
import { isActiveGM } from "./socket.js";
import { tempEffectDeletion } from "./general-sheet-functions.js";

const MANAGED_TYPES = ["character", "npc", "goon"];

const RECHARGE_FIELDS = ["short1", "short2", "shortExtra", "long"];

// RAW: a short recharge is a task action with a timeframe of 10 minutes, a long one 4 hours.
// Biomorphs without biomods need longer for both.
const DURATIONS = {
  short: { withBiomods: "ep2e.recharge.duration.shortBiomods", without: "ep2e.recharge.duration.shortFlat" },
  long: { withBiomods: "ep2e.recharge.duration.longBiomods", without: "ep2e.recharge.duration.longFlat" }
};

/**
 * Whether the actor's body carries biomods, which is what decides how long a recharge takes. The
 * marker is the same one the healing dialog reads.
 * @param {Actor} actor - The recharging actor
 * @returns {Boolean} True when biomods are present
 */
export function hasBiomods(actor) {
  return actor?.system?.additionalSystems?.healing?.biomods === true;
}

/**
 * How long a recharge takes this actor, as a localization key.
 * @param {Actor} actor - The recharging actor
 * @param {String} restType - Either "short" or "long"
 * @returns {String} The key naming the duration
 */
export function rechargeDurationKey(actor, restType) {
  const entry = DURATIONS[restType] ?? DURATIONS.short;
  return hasBiomods(actor) ? entry.withBiomods : entry.without;
}

/**
 * The campaign day an actor's recharge allowances were last reset on, or null when the actor has
 * never been stamped.
 * @param {Actor} actor - The actor
 * @returns {Number|null} The day, or null
 */
export function stampedDay(actor) {
  const day = foundry.utils.getProperty(actor, "flags.eclipsephase.rechargeDay");
  return Number.isFinite(day) ? day : null;
}

/**
 * What a day change means for one actor: nothing, a first stamp, or a reset of its allowances.
 * An actor that has never been stamped is only stamped, never reset, so that switching the
 * setting on does not hand everybody a fresh set of recharges.
 * @param {Actor} actor - The actor to judge
 * @param {Number} today - The current campaign day
 * @returns {Object|null} An update payload for the actor, or null when nothing is due
 */
export function rechargeResetUpdate(actor, today) {
  if (!MANAGED_TYPES.includes(actor?.type)) return null;

  const stamped = stampedDay(actor);
  if (stamped === today) return null;
  if (stamped === null) return { "flags.eclipsephase.rechargeDay": today };

  return { "flags.eclipsephase.rechargeDay": today, ...rechargesBackUpdate() };
}

/**
 * The update that hands an actor all its recharges of the day back.
 * @returns {Object} The update payload
 */
export function rechargesBackUpdate() {
  return Object.fromEntries(RECHARGE_FIELDS.map(field => [`system.rest.${field}`, false]));
}

/**
 * Ends the wounds and traumas an actor ignores, which lasts until its next recharge at the latest.
 * @param {Actor} actor - The actor
 * @returns {Promise<void>} Resolves once the effects are gone
 */
export function endIgnoring(actor) {
  return tempEffectDeletion(actor, "eclipsephase", "effectKey", ["woundIgnore", "traumaIgnore"]);
}

/**
 * Hands an actor all its recharges of the day back at a user's word and ends what a recharge would
 * have ended: every button that gives recharges back goes through here.
 * @param {Actor} actor - The actor
 * @param {Object} [options] - pools: true to fill its pools as well
 * @returns {Promise<void>} Resolves once the actor is updated
 */
export async function giveRechargesBack(actor, { pools = false } = {}) {
  await actor.update({ ...rechargesBackUpdate(), ...(pools ? fullPoolsUpdate(actor) : {}) });
  await endIgnoring(actor);
}

/**
 * The update that fills an actor's four pools to what its body and ego give it.
 * @param {Actor} actor - The actor whose pools are filled
 * @returns {Object} The update payload
 */
export function fullPoolsUpdate(actor) {
  const pools = actor?.system?.pools ?? {};
  return {
    "system.pools.insight.value": Number(pools.insight?.totalInsight) || 0,
    "system.pools.vigor.value": Number(pools.vigor?.totalVigor) || 0,
    "system.pools.moxie.value": Number(pools.moxie?.totalMoxie) || 0,
    "system.pools.flex.value": Number(pools.flex?.totalFlex) || 0
  };
}

/**
 * Resets the recharge allowances of every managed actor whose stamp predates the current day.
 * Runs on the active GM's client only, since it writes to actors a player may not own.
 * @returns {Promise<void>} Resolves once every due actor has been updated
 */
export async function resetRechargesForNewDay() {
  if (!isActiveGM()) return;
  if (!game.settings.get("eclipsephase", "rechargeAutoReset")) return;

  const today = elapsedTime(game.time.worldTime).day;
  for (const actor of game.actors) {
    const update = rechargeResetUpdate(actor, today);
    if (update) await actor.update(update);
  }
}
