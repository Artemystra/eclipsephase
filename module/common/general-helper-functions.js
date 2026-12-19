import * as SHEET from "./general-sheet-functions.js"
import * as MORPHFUNCTION from "./morp-functions.js"
import { SYSTEM_SOCKET, isActiveGM } from "./socket.js";
export { SYSTEM_SOCKET, isActiveGM, isActingTab, madeHere, registerSocketActions, relayToActiveGM, runOrRelay } from "./socket.js";

/**
 * Sorts an object list alphabetically
 * Uses the value (label of a dropdown) to do so
 * @param {*} obj 
 * @returns 
 */
export function sortObjectByValue(obj) {
  return Object.fromEntries(
    Object.entries(obj).sort(([, a], [, b]) =>
      a.localeCompare(b, game.i18n.lang)
    )
  );
}

// The packs whose index feeds the Enhancement and Frame dropdowns of morphs and vehicles, and the
// fields of each entry those lists read.
export const BODY_LIST_PACKS = ["eclipsephase.ware", "eclipsephase.traits", "eclipsephase.armor", "eclipsephase.drugs-and-toxins"];
export const BODY_LIST_FIELDS = ["type", "system.morph", "system.traitType", "system.isFrame"];
// Frames are listed by size, not alphabetically.
const FRAME_ORDER = { "No Frame": 0, "Light Frame Armor": 1, "Medium Frame Armor": 2, "Heavy Frame Armor": 3 };

/**
 * The Enhancement and Frame dropdowns of morph and vehicle sheets, read from the compendium index:
 * ware, the traits and flaws a body can carry (not ego-only ones), and the three Frame armors. An
 * entry the index cannot tell the type of is left out. With them come the plain names of every
 * trait, ware and drug, for lists that pick one by its name.
 * @param {Object[]} entries - Index entries with uuid, name, type and the fields of BODY_LIST_FIELDS
 * @returns {Object} ware, flaw, trait and frame, each uuid to name, and names with the sorted
 *   names of trait, ware and dose
 */
export function bodyCompendiumList(entries) {
  const list = { ware: { none: "--Select--" }, flaw: { none: "--Select--" }, trait: { none: "--Select--" }, frame: { none: "No Frame" } };
  const names = { trait: new Set(), ware: new Set(), dose: new Set() };
  const named = { traits: "trait", ware: "ware", drug: "dose" };
  for (const entry of entries) {
    if (named[entry?.type] && entry.name) names[named[entry.type]].add(entry.name);
    if (entry?.type === "traits" && entry.system?.morph === true) list[entry.system.traitType === "trait" ? "trait" : "flaw"][entry.uuid] = entry.name;
    else if (entry?.type === "ware") list.ware[entry.uuid] = entry.name;
    else if (entry?.type === "armor" && entry.system?.isFrame === true) list.frame[entry.uuid] = entry.name;
  }
  return {
    ware: sortObjectByValue(list.ware),
    flaw: sortObjectByValue(list.flaw),
    trait: sortObjectByValue(list.trait),
    frame: Object.fromEntries(Object.entries(list.frame).sort(([, a], [, b]) => (FRAME_ORDER[a] ?? 99) - (FRAME_ORDER[b] ?? 99))),
    names: Object.fromEntries(Object.entries(names).map(([kind, found]) => [kind, [...found].sort((a, b) => a.localeCompare(b))]))
  };
}

/**
 * Helper to simulate the former jQuery slideUp function (for deletions)
 * @param {*} element The HTML wrapper for the element to slide
 * @param {*} duration Timeframe to slide in ms (best practice 200)
 * @param {*} callback 
 * @returns 
 */
export function slideUp(element, duration, callback = null) {
  if (!element) return;

  const height = element.offsetHeight;
  element.style.height = `${height}px`;
  element.style.transitionProperty = "height, margin, padding, opacity";
  element.style.transitionDuration = `${duration}ms`;
  element.style.transitionTimingFunction = "ease";
  element.style.overflow = "hidden";
  element.style.opacity = "1";

  element.offsetHeight; // force reflow

  element.style.height = "0";
  element.style.paddingTop = "0";
  element.style.paddingBottom = "0";
  element.style.marginTop = "0";
  element.style.marginBottom = "0";
  element.style.opacity = "0";

  window.setTimeout(() => {
    element.remove();

    if (typeof callback === "function") {
      callback();
    }
  }, duration);
}

/**
 * Helper to simulate the former toggleVisibility function in jQuery (for opening/closing items)
 * @param {*} element 
 * @param {*} duration 
 * @returns 
 */

function getSlideDisplayMode(element, fallback = "block") {
  if (!element) return fallback;

  if (element.classList.contains("showFlex")) return "flex";

  if (element.classList.contains("showGrid")) return "grid";

  if (element.dataset.display) return element.dataset.display;

  const currentDisplay = getComputedStyle(element).display;
  if (currentDisplay && currentDisplay !== "none") return currentDisplay;
  return fallback;
}

export function slideToggleVisibility(element, duration, display = null) {
  if (!element) return;

  const computedDisplay = getComputedStyle(element).display;
  const isHidden = getComputedStyle(element).display === "none";
  const resolvedDisplay = display ?? getSlideDisplayMode(element);

  if (isHidden) {
    slideDownVisibility(element, duration, resolvedDisplay);
  } else {
    slideUpVisibility(element, duration, resolvedDisplay);
  }
}

export function slideUpVisibility(element, duration = 200, display = null) {
  if (!element) return;

  const resolvedDisplay = display ?? getSlideDisplayMode(element);
  const startHeight = element.scrollHeight;

  element.style.display = resolvedDisplay;
  element.style.overflow = "hidden";
  element.style.height = `${startHeight}px`;
  element.style.opacity = "1";
  element.style.transitionProperty = "none";

  element.offsetHeight; // force reflow

  element.style.transitionProperty = "height, opacity";
  element.style.transitionDuration = `${duration}ms`;
  element.style.transitionTimingFunction = "ease";

  requestAnimationFrame(() => {
    element.style.height = "0px";
    element.style.opacity = "0";
  });

  window.setTimeout(() => {
    element.style.display = "none";
    element.style.removeProperty("height");
    element.style.removeProperty("overflow");
    element.style.removeProperty("transition-property");
    element.style.removeProperty("transition-duration");
    element.style.removeProperty("transition-timing-function");
    element.style.removeProperty("opacity");
  }, duration);
}

export function slideDownVisibility(element, duration = 200, display = null) {
  if (!element) return;

  const resolvedDisplay = display ?? getSlideDisplayMode(element);

  const previousDisplay = element.style.display;
  const previousPosition = element.style.position;
  const previousVisibility = element.style.visibility;
  const previousHeight = element.style.height;
  const previousOverflow = element.style.overflow;
  const previousOpacity = element.style.opacity;

  // Measure off-flow
  element.style.display = resolvedDisplay;
  element.style.position = "absolute";
  element.style.visibility = "hidden";
  element.style.height = "auto";
  element.style.overflow = "visible";
  element.style.opacity = "1";

  const targetHeight = element.scrollHeight;

  // Reset into start state
  element.style.display = resolvedDisplay;
  element.style.position = previousPosition;
  element.style.visibility = previousVisibility;
  element.style.height = "0px";
  element.style.overflow = "hidden";
  element.style.opacity = "0";
  element.style.transitionProperty = "height, opacity";
  element.style.transitionDuration = `${duration}ms`;
  element.style.transitionTimingFunction = "ease";

  element.offsetHeight; // force reflow

  requestAnimationFrame(() => {
    element.style.height = `${targetHeight}px`;
    element.style.opacity = "1";
  });

  window.setTimeout(() => {
    element.style.removeProperty("height");
    element.style.removeProperty("overflow");
    element.style.removeProperty("transition-property");
    element.style.removeProperty("transition-duration");
    element.style.removeProperty("transition-timing-function");
    element.style.removeProperty("opacity");

    if (!previousDisplay) element.style.removeProperty("display");
    if (!previousPosition) element.style.removeProperty("position");
    if (!previousVisibility) element.style.removeProperty("visibility");
    if (!previousHeight) element.style.removeProperty("height");
    if (!previousOverflow) element.style.removeProperty("overflow");
    if (!previousOpacity) element.style.removeProperty("opacity");
  }, duration);
}

/**
 * Makes sure that old enriched HTML will not be broken by the newer prose mirrors
 * @param {*} content 
 * @returns 
 */
export function _normalizeRichTextForProseMirror(content) {
  if (!content || typeof content !== "string") return "";

  const wrapper = document.createElement("div");
  wrapper.innerHTML = content;

  // Remove obviously problematic wrappers/scripts/styles
  wrapper.querySelectorAll("script, style").forEach(el => el.remove());

  // Convert bare text nodes at root into paragraphs
  const nodes = [...wrapper.childNodes];
  if (!wrapper.children.length && wrapper.textContent?.trim()) {
    wrapper.innerHTML = `<p>${wrapper.innerHTML}</p>`;
  }

  // Optional: convert stray <br><br> style blocks into paragraphs more cleanly later if needed
  return wrapper.innerHTML.trim();
}

const SOCKET_NAME = SYSTEM_SOCKET;

let transferSocketRegistered = false;

export function registerItemTransferSocket() {
  if (transferSocketRegistered) return;
  transferSocketRegistered = true;
  game.socket.on(SOCKET_NAME, async payload => {
    // Only the active GM's acting tab carries a transfer out, so a second GM tab does not repeat it.
    if (!isActiveGM()) return;
    if (!payload) return;

    // Shop actors are usually GM-owned - a buying player can't write the loyalty flag directly,
    // so route it through the primary GM here. Grant/redemption are recomputed from the GM's own
    // live shop reference rather than trusting client-sent numbers, so a stale override on the
    // buyer's side can't apply.
    if (payload.action !== "transferItem") return;

    const {
      requestId,
      sourceActorUuid,
      targetActorUuid,
      itemId,
      quantity,
      userId
    } = payload;

    // Resolved via uuid, not game.actors.get() - an actor placed as an (unlinked) scene token has
    // its own item collection separate from the world-actor entry that a bare id would resolve to,
    // which would silently desync stock/loyalty data from what the requesting client actually saw.
    const sourceActor = await fromUuid(sourceActorUuid);
    const targetActor = await fromUuid(targetActorUuid);
    const item = sourceActor?.items.get(itemId);

    if (!sourceActor || !targetActor || !item) {
      return _replyToUser(userId, {
        requestId,
        ok: false,
        error: "Transfer failed: source, target, or item was not found."
      });
    }

    // Selling owns the source; buying from a shop owns only the target - both are valid.
    const requestingUser = game.users.get(userId);
    const ownsSource = requestingUser ? sourceActor.testUserPermission(requestingUser, "OWNER") : false;
    const ownsTarget = requestingUser ? targetActor.testUserPermission(requestingUser, "OWNER") : false;

    if (!requestingUser || (!ownsSource && !ownsTarget)) {
      return _replyToUser(userId, {
        requestId,
        ok: false,
        error: "Transfer failed: you must own either the source or the target actor."
      });
    }

    // Morph trades between characters are blocked (active/sleeved morph has state that a plain
    // item transfer can't handle safely). A source the system does not prepare - a shop, whoever
    // owns the type - never has an active morph, so those are exempt.
    const blockedTypes = new Set(["morph"]);
    if (CONFIG.Actor.documentClass.MANAGED_TYPES.includes(sourceActor.type) && blockedTypes.has(item.type)) {
      return _replyToUser(userId, {
        requestId,
        ok: false,
        error: "This item type cannot be transferred."
      });
    }

    // Armor is always body-bound - this path previously carried the source actor's boundTo over
    // verbatim, leaving it dangling on the target (invisible on a character, wrongly active on an
    // npc/goon). Same resolution as the direct (non-GM) transfer path in EPactorSheet.js: incoming
    // armor on a character always lands in the Stash; on npc/goon, silently bind to their one body
    // (no dialog possible here - this runs unattended on the GM's client, not the requesting
    // player's) - if they have none, leave boundTo as-is rather than guessing.
    let boundToOverride;
    if (item.type === "armor" && targetActor.type !== "character") {
      const { bodies, boundToFor } = MORPHFUNCTION.getBodyBindingInfo(targetActor);
      if (bodies.length > 0) {
        boundToOverride = boundToFor(bodies[0]);
      }
    }

    try {
      const created = await SHEET.transferItemBetweenActors({
        sourceActor,
        targetActor,
        item,
        quantity,
        boundToOverride,
        giverId: userId
      });

      // Morphs from an unmanaged source (a shop's stock) come with unfilled Enhancement slots -
      // auto-apply them on purchase (no Standard/Flat choice dialog possible here, runs
      // unattended on the GM's client).
      if (item.type === "morph" && !CONFIG.Actor.documentClass.MANAGED_TYPES.includes(sourceActor.type) && created) {
        const { boundToFor } = MORPHFUNCTION.getBodyBindingInfo(targetActor);
        const boundTo = boundToFor(created);
        await MORPHFUNCTION.applyStandardEnhancements(targetActor, created, boundTo);
        await MORPHFUNCTION.applyFrame(targetActor, created, boundTo);
      }

      _replyToUser(userId, {
        requestId,
        ok: true,
        createdItemId: created?.id
      });
    } catch (err) {
      console.error("EP item transfer failed", err);
      _replyToUser(userId, {
        requestId,
        ok: false,
        error: err?.message ?? "Unknown transfer error."
      });
    }
  });
}

function _replyToUser(userId, payload) {
  game.socket.emit(SOCKET_NAME, {
    action: "transferItemResult",
    userId,
    ...payload
  });
}

// Sell-limit lockouts live on the CHARACTER (flags.eclipsephase.shopLockouts.<shopId>), not the
// shop - a character always owns their own document, so clearing it on a long rest never needs a
// GM relay the way shop-owned flags (e.g. Loyalty) do. Fires on every connected client, but only
// the client(s) that actually own the affected character (or a GM) can write the update; everyone
// else's call silently no-ops on the permission check.
export function registerRestLockoutReset() {
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type !== "character") return;
    if (!actor.isOwner) return;
    if (!foundry.utils.hasProperty(changes, "system.rest.long")) return;
    actor.unsetFlag("eclipsephase", "shopLockouts");
  });
}

export function requestGMItemTransfer({
  sourceActorUuid,
  targetActorUuid,
  itemId,
  quantity = 1
} = {}) {
  return new Promise((resolve) => {
    const requestId = foundry.utils.randomID();
    let settled = false;

    const finish = payload => {
      if (settled) return;
      settled = true;
      game.socket.off(SOCKET_NAME, resultHandler);
      resolve(payload);
    };

    const resultHandler = payload => {
      if (!payload) return;
      if (payload.action !== "transferItemResult") return;
      if (payload.userId !== game.user.id) return;
      if (payload.requestId !== requestId) return;

      finish(payload);
    };

    game.socket.on(SOCKET_NAME, resultHandler);

    game.socket.emit(SOCKET_NAME, {
      action: "transferItem",
      requestId,
      userId: game.user.id,
      sourceActorUuid,
      targetActorUuid,
      itemId,
      quantity
    });

    window.setTimeout(() => {
      finish({
        requestId,
        ok: false,
        error: "No GM responded to the transfer request."
      });
    }, 5000);
  });
}

/**
 * The rules-text key mirroring an effect option's label key: ep2e.psi.effect.motivation.hoard
 * becomes ep2e.rule.psi.effect.motivation.hoard. Returns an empty string for anything that is not
 * a complete label key, so callers can skip the info icon when nothing is selected.
 * @param {string} labelKey
 * @returns {string}
 */
export function effectRuleKey(labelKey) {
  if (typeof labelKey !== "string" || !labelKey.startsWith("ep2e.") || labelKey.endsWith(".")) return "";
  return "ep2e.rule." + labelKey.slice("ep2e.".length);
}

// Skills an effect lends. A fixed skill is raised by an effect row on its floor: the skill is rolled
// at least at that value, and the highest floor counts. A Know or special skill is an item, so the
// effect names it in a flag instead, and a body without the skill gets a copy marked as lent by the
// effect, which goes again with it.

// The flag on an effect that lends a Know or special skill: type, name and value.
export const LENT_SKILL_FLAG = "lentSkill";
// The flag on an item an effect lent, holding the effect's id.
export const GRANTED_BY_FLAG = "grantedBy";
const SKILL_GROUPS = ["skillsIns", "skillsMox", "skillsVig"];

/**
 * The key of the effect row that sets the least value a fixed skill is rolled at.
 * @param {String} group - "skillsIns", "skillsMox" or "skillsVig"
 * @param {String} key - The skill's key
 * @returns {String} The key, to be used with the type "upgrade"
 */
export function skillFloorKey(group, key) {
  return `system.${group}.${key}.floor`;
}

/**
 * The effects at work on an actor, its items' included.
 * @param {Actor} actor - The actor
 * @returns {ActiveEffect[]} The active effects
 */
function workingEffects(actor) {
  const all = typeof actor?.allApplicableEffects === "function" ? Array.from(actor.allApplicableEffects()) : Array.from(actor?.effects ?? []);
  return all.filter(effect => effect.active !== false && !effect.disabled);
}

/**
 * What an effect is known by to this user: its drug, its sleight, or its own name. A sleight the
 * user may not know reads as an outside influence.
 * @param {ActiveEffect} effect - The effect
 * @returns {String} The name
 */
export function effectSourceName(effect) {
  const flags = effect?.flags?.eclipsephase ?? {};
  const parent = effect?.parent?.documentName === "Item" ? effect.parent.name : null;
  if (flags.sleight) return shownSleightName({ ...flags.sleight, sleightName: flags.sleight.sleightName ?? effect.name });
  return flags.dose?.name ?? parent ?? effect?.name ?? "";
}

// A sleight's name is known to the GMs, the async's players and those it works on willingly; anybody
// else it works on reads an outside influence until they identify the sleight on their defence card.

// What stands for a sleight's name where the user may not know it.
export const FOREIGN_NAME = "ep2e.psi.foreign.name";
// The class of a sleight's name on a card, which each client shows as its user may know it.
export const MENTION_CLASS = "ep-sleight-mention";

/**
 * Whether a target identified the sleight of an attack, as its defence card says.
 * @param {String} attackId - The attack
 * @param {String} targetUuid - The target
 * @returns {Boolean} True once identified
 */
export function identifiedSleight(attackId, targetUuid) {
  if (!attackId || !targetUuid) return false;
  return Array.from(game.messages ?? []).some(message => {
    const state = message.getFlag?.("eclipsephase", "attackDefence");
    return state?.attack?.id === attackId && (state.entries ?? []).some(entry => entry.uuid === targetUuid && entry.identify === "yes");
  });
}

/**
 * Whether a user may know which sleight is at work: a GM, a player of the async, anybody on the
 * async itself, a willing target, and a target that identified it.
 * @param {Object} sleight - asyncUuid, targetUuid, attackId and willing
 * @param {User} [user] - The user
 * @returns {Boolean} True when the user may know it
 */
export function knowsSleight({ asyncUuid = null, targetUuid = null, attackId = null, willing = false } = {}, user = game.user) {
  if (!asyncUuid || user?.isGM || willing === true || asyncUuid === targetUuid) return true;
  const async = globalThis.fromUuidSync?.(asyncUuid);
  if (async?.testUserPermission?.(user, "OWNER")) return true;
  return identifiedSleight(attackId, targetUuid);
}

/**
 * A sleight's name as a user may know it.
 * @param {Object} sleight - sleightName, asyncUuid, targetUuid, attackId and willing
 * @param {User} [user] - The user
 * @returns {String} The name, or the outside influence it reads as
 */
export function shownSleightName(sleight, user = game.user) {
  return knowsSleight(sleight, user) ? String(sleight?.sleightName ?? "") : game.i18n.localize(FOREIGN_NAME);
}

/**
 * A sleight's name for a card: the outside influence, which each client turns into the name where
 * its user may know it.
 * @param {Object} sleight - sleightName, asyncUuid, targetUuid, attackId and willing
 * @returns {String} The markup
 */
export function sleightMention({ sleightName = "", asyncUuid = null, targetUuid = null, attackId = null, willing = false } = {}) {
  const data = { sleight: sleightName, async: asyncUuid ?? "", target: targetUuid ?? "", attack: attackId ?? "", willing: willing === true ? "1" : "" };
  const attributes = Object.entries(data).map(([key, value]) => `data-${key}="${SHEET.escapeText(value)}"`).join(" ");
  return `<span class="${MENTION_CLASS}" ${attributes}>${SHEET.escapeText(game.i18n.localize(FOREIGN_NAME))}</span>`;
}

/**
 * Shows the sleights named on rendered cards as this user may know them.
 * @param {HTMLElement} root - The rendered card or chat log
 * @returns {void}
 */
export function revealSleightMentions(root) {
  for (const mention of root?.querySelectorAll?.(`.${MENTION_CLASS}`) ?? []) {
    const { sleight, async, target, attack, willing } = mention.dataset;
    mention.textContent = shownSleightName({ sleightName: sleight, asyncUuid: async || null, targetUuid: target || null, attackId: attack || null, willing: willing === "1" });
  }
}

/**
 * What raised a fixed skill to its floor: the effect with the highest floor row for it.
 * @param {Actor} actor - The actor
 * @param {String} key - The skill's key
 * @returns {String|null} The effect's source, or null when the skill stands at its own value
 */
export function skillFloorSource(actor, key) {
  const group = SKILL_GROUPS.find(name => actor?.system?.[name]?.[key]);
  if (!group || actor.system[group][key].lent !== true) return null;
  const row = skillFloorKey(group, key);
  let best = null;
  for (const effect of workingEffects(actor)) {
    for (const change of effect.changes ?? effect.system?.changes ?? []) {
      if (change.key === row && (!best || Number(change.value) > best.value)) best = { value: Number(change.value), source: effectSourceName(effect) };
    }
  }
  return best?.source ?? null;
}

/**
 * The value an actor's Know or special skill is rolled at where an effect lends it higher than the
 * actor's own.
 * @param {Actor} actor - The actor
 * @param {Item} item - The skill
 * @param {Number} own - What the actor rolls it at by itself
 * @returns {Object|null} value and source, or null when the actor's own value counts
 */
export function lentItemSkill(actor, item, own) {
  let best = null;
  for (const effect of workingEffects(actor)) {
    const lent = effect.flags?.eclipsephase?.[LENT_SKILL_FLAG];
    if (!lent || lent.type !== item.type || String(lent.name).toLowerCase() !== String(item.name).toLowerCase()) continue;
    if (Number(lent.value) > (best?.value ?? own)) best = { value: Number(lent.value), source: effectSourceName(effect) };
  }
  return best;
}

/**
 * What lent an item to an actor.
 * @param {Actor} actor - The actor
 * @param {Item} item - The item
 * @returns {String|null} The lending effect's source, or null for an item of the actor's own
 */
export function lenderOf(actor, item) {
  const id = item.getFlag?.("eclipsephase", GRANTED_BY_FLAG);
  const effect = id ? Array.from(actor?.effects ?? []).find(candidate => candidate.id === id) : null;
  return effect ? effectSourceName(effect) : null;
}

/**
 * What an actor rolls a Know or special skill at by itself: its points and its aptitude, up to
 * 100; a Threat rolls on the points alone.
 * @param {Actor} actor - The actor
 * @param {Item} item - The skill
 * @returns {Number} The value
 */
export function ownItemSkill(actor, item) {
  const points = Number(item.system?.value) || 0;
  if (actor?.type === "goon") return points;
  return Math.min(100, points + (Number(actor?.system?.aptitudes?.[item.system?.aptitude]?.value) || 0));
}

/**
 * Puts items on an actor as lent by an effect.
 * @param {Actor} actor - The actor
 * @param {ActiveEffect} effect - The effect that lends them
 * @param {Object[]} items - The items' data
 * @returns {Promise<Item[]>} The items created
 */
export async function lendItems(actor, effect, items) {
  if (!items.length) return [];
  return actor.createEmbeddedDocuments("Item", items.map(data => foundry.utils.mergeObject(data, { flags: { eclipsephase: { [GRANTED_BY_FLAG]: effect.id } } }, { inplace: false })));
}

/**
 * Takes the items an effect lent off the actor again.
 * @param {Actor} actor - The actor
 * @param {ActiveEffect} effect - The effect, as it was when removed
 * @returns {Promise<Number>} How many items went
 */
export async function takeBackLent(actor, effect) {
  const items = Array.from(actor?.items ?? []).filter(item => item.getFlag?.("eclipsephase", GRANTED_BY_FLAG) === effect.id);
  if (items.length) await actor.deleteEmbeddedDocuments("Item", items.map(item => item.id));
  return items.length;
}

// An item an effect switches off for as long as the effect works: the item stays on the sheet,
// shown as relieved, and its own effects do not apply.

// The flag on an effect that switches an item of its actor off, holding the item's id.
export const SUPPRESSED_ITEM_FLAG = "suppressedItem";

// An effect value that grows by a step per superior success, e.g. "-4 - 2 * @superior".
const STEPPED_VALUE = /^([+-]?\d+(?:\.\d+)?)\s*([+-])\s*(\d+(?:\.\d+)?)\s*\*\s*@superior$/i;

/**
 * The base and the step of a value that grows per superior success.
 * @param {String|Number} value - The value as authored, e.g. "-4 - 2 * @superior"
 * @returns {{base: Number, step: Number}|null} Both signed, or null when the value is no such value
 */
export function steppedParts(value) {
  const match = String(value ?? "").trim().match(STEPPED_VALUE);
  return match ? { base: Number(match[1]), step: (match[2] === "-" ? -1 : 1) * Number(match[3]) } : null;
}

/**
 * What switches an item off right now: an effect on its actor naming it.
 * @param {Actor} actor - The actor
 * @param {Item} item - The item
 * @returns {String|null} The effect's source, or null for an item at work
 */
export function itemSuppressor(actor, item) {
  const effect = Array.from(actor?.effects ?? []).find(candidate => !candidate.disabled && candidate.duration?.expired !== true && candidate.flags?.eclipsephase?.[SUPPRESSED_ITEM_FLAG] === item.id);
  return effect ? effectSourceName(effect) : null;
}
