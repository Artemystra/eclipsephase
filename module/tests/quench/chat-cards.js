import { RollCheck, breakdown, TASK_RESULT } from "../../rolls/dice.js";
import { damageFormula } from "../../rolls/damage-formula.js";
import { usePoolFromChat } from "../../rolls/pools.js";
import { takeDose, offerDose, claimDose, requestUseCheck, rollWearOffStress, demandWillpower, requestAddictionCheck } from "../../common/doses.js";
import { postDefenceCards, rollRemainingDefences, applyTargetedAttack, rollDefence, yieldDefence, rollIdentify } from "../../rolls/attacks.js";
import { rollAttackDamage, postStrikeCheck, requestStrikeCheck, STRIKE_CHECK_KEY } from "../../rolls/damage.js";
import { lockedOutOf, rollPsiEffect, controlInfluence, settleSleightOverTime, endSustaining, lendableSkills, disorderChoices, applySleightChoice } from "../../rolls/psi.js";
import { putFailure } from "../../rolls/cards.js";
import { ownerVision } from "../../rolls/chat.js";
import { weaponPreparation } from "../../common/weapon-functions.js";
import { wirePreRollTargets } from "../../common/targeting.js";
import { sleightRollOptions } from "../../rolls/modifiers.js";
import { hiddenFrom } from "../../canvas/senses.js";
import { postCard } from "../../common/general-sheet-functions.js";
import { sleightMention, knowsSleight, MENTION_CLASS, FOREIGN_NAME } from "../../common/general-helper-functions.js";
import { withTempActor, withTempItem, seedDice, restoreDice, uniformForFace, waitUntil, suppressDice3d, restoreDice3d } from "./helpers.js";

// Every chat card that changes after it is posted, driven once through its change in a live world:
// the change lands on the same card, and every card keeps the system's shape. The last state of
// each card stays in the chat as a gallery to compare by eye; the next run clears it.

const GALLERY_FLAG = "quenchGallery";

// The messages there were before the current test, so a card is only looked for among its own.
let existing = new Set();
const NO_CHECK = { aptitude: "", modifier: 0, failure: "", duration: { value: null, units: "" }, stress: { d10: 0, d6: 0, bonus: 0 }, successPsiPenalty: 0 };

/**
 * How long an effect runs, in seconds. Foundry keeps a span in action turns as seconds while no
 * combat runs, so a test compares spans this way.
 * @param {Object} duration - The effect's duration
 * @returns {Number} The seconds
 */
function spanSeconds(duration) {
  const turn = Number(CONFIG.time?.roundTime) || 3;
  const per = { rounds: turn, seconds: 1, minutes: 60 };
  return (Number(duration?.value) || 0) * (per[duration?.units] ?? 0);
}

/**
 * A drug a test character carries, at hand, one pack.
 * @param {String} name - Its name
 * @param {Object} [system] - Drug fields to override
 * @returns {Object} The item data
 */
function drug(name, system = {}) {
  return {
    name, type: "drug",
    system: { active: true, drugType: "", category: "drug", injection: true, quantity: 1, usagesUsed: 0, usagesMax: 5, duration: { value: 1, units: "hours" }, useCheck: NO_CHECK, ...system }
  };
}

/**
 * The shape the system's cards share, read from a card's markup.
 * @param {ChatMessage} message - The card
 * @returns {Object} root (the outer block centres the card), icon, buttons, stray (buttons outside
 *   a controls block) and primaryLast (every stacked primary button comes last)
 */
function cardShape(message) {
  const body = new DOMParser().parseFromString(message.content, "text/html").body;
  const buttons = Array.from(body.querySelectorAll("button"));
  return {
    root: body.firstElementChild?.classList.contains("alignCenter") === true,
    icon: !!body.querySelector("i.fa-solid"),
    buttons: buttons.length,
    stray: buttons.filter(button => !button.closest(".chatControls")).length,
    primaryLast: Array.from(body.querySelectorAll(".ep-chat-stack")).every(stack => {
      const primary = stack.querySelector(".ep-chat-primary");
      return !primary || stack.lastElementChild === primary;
    })
  };
}

/**
 * Runs a test's work and tidies the chat afterwards: every message it posted goes, except the card
 * it names, which is kept and marked for the gallery.
 * @param {Function} fn - Called with nothing; returns the card to keep
 * @returns {Promise<void>} Resolves once the chat is tidied
 */
async function keepingOnly(fn) {
  const before = new Set(game.messages.contents.map(message => message.id));
  existing = before;
  let kept = null;
  suppressDice3d();
  try {
    kept = await fn();
  } finally {
    restoreDice3d();
    restoreDice();
    const posted = game.messages.contents.filter(message => !before.has(message.id) && message.id !== kept?.id).map(message => message.id);
    if (posted.length) await ChatMessage.deleteDocuments(posted);
    if (kept && game.messages.get(kept.id)) await kept.setFlag("eclipsephase", GALLERY_FLAG, true);
  }
}

/**
 * The newest message the current test posted that carries a flag.
 * @param {String} key - The flag under eclipsephase
 * @returns {ChatMessage|undefined} The message
 */
function newestWith(key) {
  return game.messages.contents.filter(message => !existing.has(message.id) && message.getFlag("eclipsephase", key) !== undefined).at(-1);
}

/**
 * Spends a pool point on a roll card, swapping its die.
 * @param {ChatMessage} card - The roll card
 * @returns {Promise<void>} Resolves once spent
 */
async function flip(card) {
  const row = document.createElement("li");
  row.dataset.messageId = card.id;
  const button = document.createElement("button");
  button.dataset.usepool = "pool";
  row.append(button);
  await usePoolFromChat({ currentTarget: button });
}

/**
 * The lines under a target's name on a settled defence card, in order.
 * @param {ChatMessage} card - The defence card
 * @param {Number} [index] - The target's place on the card
 * @returns {Object[]} cls (the line's class) and text
 */
function defenceLines(card, index = 0) {
  const body = new DOMParser().parseFromString(card.content, "text/html").body;
  const entry = body.querySelectorAll(".ep-defence-entry")[index];
  return Array.from(entry?.children ?? []).map(line => ({ cls: line.className, text: line.textContent.trim() }));
}

/**
 * The font sizes a defence card's first target shows its lines in, measured with the system's
 * stylesheet on a copy of the card laid into the page for a moment.
 * @param {ChatMessage} card - The defence card
 * @returns {Number[]} The size of each line under the name, in pixels
 */
function defenceLineSizes(card) {
  const host = document.createElement("div");
  host.innerHTML = card.content;
  document.body.append(host);
  try {
    const entry = host.querySelector(".ep-defence-entry");
    return Array.from(entry.children).slice(1).map(line => parseFloat(getComputedStyle(line).fontSize));
  } finally {
    host.remove();
  }
}

/**
 * Registers the chat card batch.
 * @param {Object} quench - Quench's registry
 * @returns {void}
 */
export function registerChatCardBatch(quench) {
  quench.registerBatch("eclipsephase.chatCards", context => {
    const { describe, it, before, assert } = context;

    before(async function () {
      const old = game.messages.contents.filter(message => message.getFlag("eclipsephase", GALLERY_FLAG)).map(message => message.id);
      if (old.length) await ChatMessage.deleteDocuments(old);
    });

    describe("cards that change after they are posted", function () {
      it("a roll card takes its pool spend itself: the note replaces the controls, the swapped die shows", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Roller", system: { skillsVig: { infiltrate: { value: 40 } }, pools: { vigor: { value: 2 } } } }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          seedDice([uniformForFace(91, 100)]);
          await RollCheck({ name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: 55, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "skill");
          const card = newestWith("taskCard");
          const row = document.createElement("li");
          row.dataset.messageId = card.id;
          const button = document.createElement("button");
          button.dataset.usepool = "pool";
          row.append(button);
          const posted = game.messages.size;

          await usePoolFromChat({ currentTarget: button });
          await waitUntil(() => game.messages.get(card.id).content.includes("ep-pool-spent"));

          const after = game.messages.get(card.id);
          assert.strictEqual(game.messages.size, posted, "no second card");
          assert.notInclude(after.content, "data-usepool");
          assert.strictEqual(after.getFlag("eclipsephase", "taskCard").data.total, 19);
          assert.isTrue(cardShape(after).root);
          return after;
        }));
      });

      it("a check card turns its button into a note once rolled", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Taker", items: [drug("Quench Twitch", { useCheck: { ...NO_CHECK, aptitude: "som", failure: "incapacitated", duration: { value: 10, units: "minutes" } } })] }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          await takeDose(actor, actor.items.find(item => item.name === "Quench Twitch"));
          const card = newestWith("doseCheck");
          const shape = cardShape(card);

          seedDice([uniformForFace(5, 100)]);
          await requestUseCheck(card.id, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } });
          await waitUntil(() => game.messages.get(card.id).getFlag("eclipsephase", "doseCheck").rolled);

          const after = game.messages.get(card.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0, primaryLast: true });
          assert.isAbove(shape.buttons, 0);
          assert.deepInclude(cardShape(after), { root: true, icon: true, buttons: 0 });
          return after;
        }));
      });

      it("a dose offer names who took it and loses its buttons", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Giver", items: [drug("Quench Kick")] }, giver => withTempActor({ type: "character", name: "Quench Taker" }, async taker => {
          await waitUntil(() => giver.getFlag("eclipsephase", "defaultMorphAdded") && taker.getFlag("eclipsephase", "defaultMorphAdded"));
          const { message } = await offerDose(giver, giver.items.find(item => item.name === "Quench Kick"));
          const shape = cardShape(message);

          await claimDose(message, taker);

          const after = game.messages.get(message.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0, primaryLast: true });
          assert.strictEqual(after.getFlag("eclipsephase", "doseOffer").usedBy, "Quench Taker");
          assert.strictEqual(cardShape(after).buttons, 0);
          return after;
        })));
      });

      it("a wear-off card loses its stress button once the stress is rolled", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Taker", items: [drug("Quench Psi-Kick", { wearOff: { d10: 1, d6: 0, bonus: 2 } })] }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          await takeDose(actor, actor.items.find(item => item.name === "Quench Psi-Kick"));
          const dose = actor.effects.find(effect => effect.getFlag("eclipsephase", "dose"));
          await actor.deleteEmbeddedDocuments("ActiveEffect", [dose.id]);
          await waitUntil(() => newestWith("wearOff"));
          const card = newestWith("wearOff");
          const shape = cardShape(card);

          await rollWearOffStress(card);

          const after = game.messages.get(card.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0, primaryLast: true });
          assert.isTrue(after.getFlag("eclipsephase", "wearOff").rolled);
          assert.strictEqual(cardShape(after).buttons, 0);
          return after;
        }));
      });

      it("the compendium's Psi-Kick lets someone without Psi default the Psi skill to WIL x 2, though it lends a sleight and the Psi trait", async function () {
        this.timeout(20000);
        const source = await fromUuid("Compendium.eclipsephase.drugs-and-toxins.Item.xTStgV9zQ6zW071Z");
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Taker", system: { aptitudes: { wil: { value: 15 } } }, items: [source.toObject()] }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const before = actor.system.skillsMox.psi.roll;

          await takeDose(actor, actor.items.find(item => item.name === "Psi-Kick"));
          await waitUntil(() => actor.items.some(item => item.type === "aspect" && item.getFlag("eclipsephase", "grantedBy")), 5000);
          await waitUntil(() => actor.system.additionalSystems.hasPsi > 0);

          assert.deepEqual([before, actor.system.skillsMox.psi.roll], [15, 30]);
        }));
      });

      it("a Controlled Infection card offers its async the influences and the roll, then shows the one chosen for a point of Moxie", async function () {
        this.timeout(20000);
        const items = [{ name: "Controlled Infection", type: "traits" }, { name: "Quench Sleight", type: "aspect", system: { strainFamily: "psi", psiType: "chi" } }];
        const system = { psiStrain: { infection: 50 }, subStrain: { label: "architect" } };
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Async", system, items }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          await actor.update({ "system.pools.moxie.value": 2 });
          seedDice([uniformForFace(21, 100)]);
          await rollPsiEffect(actor, game.user.id, false, {}, null, "public");
          await waitUntil(() => newestWith("psiInfluence"));
          const card = newestWith("psiInfluence");
          const offered = cardShape(card);
          const body = new DOMParser().parseFromString(card.content, "text/html").body;

          await controlInfluence(card, 1);
          await waitUntil(() => game.messages.get(card.id).getFlag("eclipsephase", "psiInfluence").chosen === 1 && actor.system.health.physical.value > 0);

          const after = game.messages.get(card.id);
          assert.deepInclude(offered, { root: true, buttons: 7, stray: 0, primaryLast: true });
          assert.strictEqual(body.querySelector(".ownerOnlyControl")?.dataset.actorUuid, actor.uuid);
          assert.strictEqual(actor.system.pools.moxie.value, 1);
          assert.strictEqual(cardShape(after).buttons, 0);
          assert.include(after.content, game.i18n.localize("ep2e.roll.dialog.push.chosenForMoxie"));
          return after;
        }));
      });

      it("the roll buttons of a body change are out of sight for whoever does not own the actor", async function () {
        const shown = async uuid => {
          const row = document.createElement("div");
          row.innerHTML = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/change.html", { type: "resleeve", actor: { id: "none", uuid, system: {} }, morphtype: "bio", morphname: "Quench Morph" });
          document.body.append(row);
          try {
            await ownerVision(row);
            return row.querySelector("button.resleeve").checkVisibility();
          } finally {
            row.remove();
          }
        };
        await withTempActor({ type: "character", name: "Quench Sleever" }, async actor => {
          assert.isTrue(await shown(actor.uuid), "its owner sees them");
          assert.isFalse(await shown("Actor.quenchNobody0000"), "nobody else does");
        });
      });

      it("an addiction check card turns its button into a note once rolled", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Taker", items: [drug("Quench Juice", { addictionType: "mental", addictionMod: "-20" })] }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const card = await demandWillpower(actor.uuid, "Quench Juice");
          const shape = cardShape(card);

          seedDice([uniformForFace(5, 100)]);
          await requestAddictionCheck(card.id, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } });
          await waitUntil(() => game.messages.get(card.id).getFlag("eclipsephase", "addictionCheck").rolled);

          const after = game.messages.get(card.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0, primaryLast: true });
          assert.strictEqual(cardShape(after).buttons, 0);
          return after;
        }));
      });

      it("a failed Shock check that a pool point turns into a pass takes Prone and Incapacitated off and leaves Stunned for 3 action turns", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Shocked", system: { aptitudes: { som: { value: 15 } }, pools: { vigor: { value: 2 } } } }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          await postStrikeCheck(actor, "shock");
          const card = newestWith(STRIKE_CHECK_KEY);
          const shocked = () => actor.effects.filter(effect => effect.getFlag("eclipsephase", STRIKE_CHECK_KEY)).flatMap(effect => Array.from(effect.statuses)).sort();

          seedDice([uniformForFace(91, 100)]);
          await requestStrikeCheck(card.id, null, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } });
          restoreDice();
          await waitUntil(() => shocked().length === 3, 5000);
          assert.deepEqual(shocked(), ["incapacitated", "prone", "stunned"], "the failure");

          const roll = newestWith("taskCard");
          const row = document.createElement("li");
          row.dataset.messageId = roll.id;
          const button = document.createElement("button");
          button.dataset.usepool = "pool";
          row.append(button);
          await usePoolFromChat({ currentTarget: button });
          await waitUntil(() => shocked().length === 1, 5000);

          const stunned = actor.effects.find(effect => effect.getFlag("eclipsephase", STRIKE_CHECK_KEY));
          assert.deepEqual(shocked(), ["stunned"], "the pass");
          assert.strictEqual(spanSeconds(stunned.duration), 3 * CONFIG.time.roundTime, "3 action turns");
          return game.messages.get(roll.id);
        }));
      });

      it("a critical failure a pool point downgrades keeps the die and becomes the failure the die gives by the 33/66 rule", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Downgraded", system: { aptitudes: { som: { value: 3 } }, pools: { vigor: { value: 2 } } } }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          await postStrikeCheck(actor, "shock");
          const card = newestWith(STRIKE_CHECK_KEY);

          seedDice([uniformForFace(44, 100)]);
          await requestStrikeCheck(card.id, null, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } });
          restoreDice();
          const roll = newestWith("taskCard");
          await waitUntil(() => roll.getFlag("eclipsephase", "taskCard")?.data?.alternatives, 5000);
          assert.isTrue(roll.getFlag("eclipsephase", "taskCard").data.alternatives.options.mitigate, "the card offers the downgrade");

          const row = document.createElement("li");
          row.dataset.messageId = roll.id;
          const button = document.createElement("button");
          button.dataset.usepool = "pool";
          row.append(button);
          await usePoolFromChat({ currentTarget: button });
          await waitUntil(() => game.messages.get(roll.id).getFlag("eclipsephase", "roll").alternatives.spent, 5000);

          const after = game.messages.get(roll.id);
          assert.strictEqual(after.getFlag("eclipsephase", "taskCard").data.rollResult, 44, "the die stays");
          assert.strictEqual(after.getFlag("eclipsephase", "roll").alternatives.result, TASK_RESULT.FAILURE_ONE, "one superior failure");
          return after;
        }));
      });

      it("a card's Modify Result toggle picks the other option, and the pool point then spends that one", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Modifier", system: { aptitudes: { ref: { value: 15 } }, skillsVig: { infiltrate: { value: 40 } }, pools: { vigor: { value: 2 } } } }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          seedDice([uniformForFace(13, 100)]);
          await RollCheck({ name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: 55, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "skill");
          restoreDice();
          const roll = newestWith("taskCard");
          await waitUntil(() => document.querySelector(`[data-message-id="${roll.id}"] .ep-modify-option`), 5000);
          const element = document.querySelector(`[data-message-id="${roll.id}"]`);
          const box = element.querySelector(".ep-modify-result");
          assert.strictEqual(box.dataset.choice, "suggested");

          element.querySelector('.ep-modify-option[data-for-choice="alternative"]').click();
          assert.strictEqual(box.dataset.choice, "alternative", "switched");
          await usePoolFromChat({ currentTarget: box.querySelector('button[data-usepool="pool"]') });
          await waitUntil(() => game.messages.get(roll.id).getFlag("eclipsephase", "roll").alternatives.spent, 5000);

          const after = game.messages.get(roll.id);
          assert.strictEqual(after.getFlag("eclipsephase", "roll").alternatives.usageType, "swapped");
          assert.strictEqual(after.getFlag("eclipsephase", "taskCard").data.rollResult, 31, "the swapped die");
          return after;
        }));
      });

      it("a defence card keeps every outcome when the rest are rolled at once", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Ana" }, ana => withTempActor({ type: "character", name: "Quench Bo" }, async bo => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && bo.getFlag("eclipsephase", "defaultMorphAdded"));
          const attack = { id: "quench", effect: "quench-none", defence: "ranged", area: true, targets: 2, weaponName: "Quench Sprayer", effectLabel: "", payload: null };
          const [card] = await postDefenceCards(attack, [ana, bo]);
          const shape = cardShape(card);

          seedDice([uniformForFace(95, 100)]);
          await rollRemainingDefences(card);
          await waitUntil(() => game.messages.get(card.id).getFlag("eclipsephase", "attackDefence").entries.every(entry => entry.outcome), 8000);

          const after = game.messages.get(card.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0, primaryLast: true });
          assert.deepEqual(after.getFlag("eclipsephase", "attackDefence").entries.map(entry => entry.outcome), ["hit", "hit"]);
          assert.strictEqual(cardShape(after).buttons, 0);
          return after;
        })));
      });

      it("a weapon attack's damage card follows the defence and turns into the roll, naming what the target took", async function () {
        this.timeout(30000);
        const pistol = { name: "Quench Pistol", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 10, ammoMax: 10, mode1: { d10: 2, d6: 0, bonus: 2, armorused: "kinetic" } } };
        const vest = { name: "Quench Vest", type: "armor", system: { energy: 2, kinetic: 3 } };
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Shooter", system: { skillsVig: { guns: { value: 60 } } }, items: [pistol] }, shooter => withTempActor({ type: "npc", name: "Quench Mark", items: [vest] }, async mark => {
          await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"));
          const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Pistol").id);
          seedDice([uniformForFace(30, 100)]);
          await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, attackMode: "single" } }, weapon, "rangedWeapon");
          const card = newestWith("taskCard");
          await applyTargetedAttack(card, [mark]);
          const defence = newestWith("attackDefence");

          seedDice([uniformForFace(95, 100)]);
          await rollDefence(defence, mark.uuid, "dodge", { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, rangedFray: true, behindCover: false } });
          await waitUntil(() => newestWith("damageCard"), 8000);
          const damage = newestWith("damageCard");
          const shape = cardShape(damage);
          restoreDice();
          await rollAttackDamage(damage);
          await waitUntil(() => game.messages.get(damage.id).getFlag("eclipsephase", "damageCard").lines.length, 8000);

          const after = game.messages.get(damage.id);
          const state = after.getFlag("eclipsephase", "damageCard");
          assert.deepInclude(shape, { root: true, icon: true, buttons: 1, stray: 0, primaryLast: true });
          assert.strictEqual(mark.system.health.physical.value, Math.max(0, state.data.total - 3));
          assert.include(after.content, "ep-damage-applied");
          assert.strictEqual(cardShape(after).buttons, 0);
          assert.isTrue(cardShape(after).root);
          return after;
        })));
      });

      it("a psi attack is resisted with WIL on its defence card, and a target who does not resist takes the damage card's stab", async function () {
        this.timeout(30000);
        const stab = { name: "Quench Stab", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", infection: 0, damage: { target: "physical", d10: 2, d6: 0, bonus: 0 } } };
        await keepingOnly(() => withTempActor({ type: "goon", name: "Quench Async", items: [stab] }, async caster => withTempActor({ type: "character", name: "Quench Mind" }, async mind => {
          await waitUntil(() => mind.getFlag("eclipsephase", "defaultMorphAdded"));
          seedDice([uniformForFace(30, 100)]);
          await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Quench Stab").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
          const card = newestWith("taskCard");
          await applyTargetedAttack(card, [mind]);
          const defence = newestWith("attackDefence");
          const shape = cardShape(defence);
          assert.include(defence.content, "data-kind=\"will\"");
          assert.include(defence.content, "defenceYield");

          await yieldDefence(defence, mind.uuid);
          await waitUntil(() => newestWith("damageCard"), 8000);
          const damage = newestWith("damageCard");
          restoreDice();
          await rollAttackDamage(damage);
          await waitUntil(() => game.messages.get(damage.id).getFlag("eclipsephase", "damageCard").lines.length, 8000);

          const after = game.messages.get(damage.id);
          assert.deepInclude(shape, { root: true, icon: true, stray: 0 });
          assert.isAbove(mind.system.health.physical.value, 0);
          assert.isTrue(cardShape(after).root);
          return after;
        })));
      });

      it("a target who resists psi with a critical success locks the async out, the card says so, and the async's recharge lifts it", async function () {
        this.timeout(30000);
        const sense = { name: "Quench Sense", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } };
        await keepingOnly(() => withTempActor({ type: "goon", name: "Quench Async", items: [sense] }, async caster => withTempActor({ type: "character", name: "Quench Mind", system: { aptitudes: { wil: { value: 15 } } } }, async mind => {
          await waitUntil(() => mind.getFlag("eclipsephase", "defaultMorphAdded"));
          seedDice([uniformForFace(30, 100)]);
          await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Quench Sense").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
          const card = newestWith("taskCard");
          await applyTargetedAttack(card, [mind]);
          const defence = newestWith("attackDefence");

          seedDice([uniformForFace(22, 100)]);
          await rollDefence(defence, mind.uuid, "will", { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } });
          await waitUntil(() => game.messages.get(defence.id).getFlag("eclipsephase", "attackDefence").entries[0].outcome, 8000);

          const after = game.messages.get(defence.id);
          assert.deepInclude(after.getFlag("eclipsephase", "attackDefence").entries[0], { outcome: "none", lockedOut: true });
          assert.deepEqual(defenceLines(after), [
            { cls: "ep-defence-name", text: "Quench Mind" },
            { cls: "ep-defence-outcome", text: game.i18n.localize("ep2e.chat.defence.resisted") },
            { cls: "ep-defence-outcome ep-defence-gap", text: game.i18n.localize("ep2e.chat.defence.aware.something") },
            { cls: "ep-defence-note", text: game.i18n.localize("ep2e.chat.defence.lockedOut") }
          ]);
          assert.notInclude(after.content, game.i18n.localize("ep2e.chat.defence.headlineWill"));
          const [outcome, awareness, note] = defenceLineSizes(after);
          assert.strictEqual(awareness, outcome, "what the target notices is as large as the outcome");
          assert.isBelow(note, outcome, "the lock-out is a footnote");
          assert.isTrue(cardShape(after).root);
          await waitUntil(() => lockedOutOf(caster, mind), 8000);
          assert.isTrue(lockedOutOf(caster, mind));
          Hooks.callAll("eclipsephase.postRest", caster, "short", {});
          await waitUntil(() => !lockedOutOf(caster, mind), 8000);
          assert.isFalse(lockedOutOf(caster, mind));
          return after;
        })));
      });

      it("a sleight that lasts leaves its blueprint on a target who yields, repeated per superior success and timed by the async's WIL, while it does nothing on the async", async function () {
        this.timeout(30000);
        const change = { key: "system.mods.globalMod", value: "-10", type: "add", mode: 2 };
        const spam = { name: "Quench Spam", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", duration: "action", repeatPerSuperior: true, infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } }, effects: [{ name: "Quench Spam", changes: [change], system: { changes: [change] } }] };
        await keepingOnly(() => withTempActor({ type: "goon", name: "Quench Async", system: { aptitudes: { wil: { value: 20 } } }, items: [spam] }, async caster => withTempActor({ type: "character", name: "Quench Mind" }, async mind => {
          await waitUntil(() => mind.getFlag("eclipsephase", "defaultMorphAdded"));
          seedDice([uniformForFace(50, 100)]);
          await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Quench Spam").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0 } }, null, "psiSleight");
          const card = newestWith("taskCard");
          await applyTargetedAttack(card, [mind]);
          const defence = newestWith("attackDefence");
          await yieldDefence(defence, mind.uuid);
          const landed = () => mind.effects.find(effect => effect.getFlag("eclipsephase", "sleight"));
          await waitUntil(landed, 8000);

          const span = landed().duration;
          const seconds = 4 * (Number(CONFIG.time?.roundTime) || 6);
          assert.isTrue((span.units === "rounds" && span.value === 4) || (span.units === "seconds" && span.value === seconds), JSON.stringify(span));
          assert.strictEqual(Number(mind.system.mods.globalMod), -20);
          assert.strictEqual(Number(caster.system.mods.globalMod) || 0, 0);
          return game.messages.get(defence.id);
        })));
      });
    });

    describe("what the target of a sleight notices, and a sleight whose Psi Test missed", function () {
      const PUBLIC = { rollMode: "public", usePool: "", globalMod: 0 };
      const STAB = { name: "Quench Stab", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", infection: 0, damage: { target: "physical", d10: 2, d6: 0, bonus: 0 } } };
      const goon = (traits = []) => ({ type: "goon", name: "Quench Async", items: [STAB, ...traits.map(name => ({ name, type: "traits", system: {} }))] });
      const mind = name => ({ type: "character", name, system: { aptitudes: { wil: { value: 15 } } } });

      /**
       * Uses Quench Stab on targets picked in the dialog, the async's Psi 70 meeting the given die.
       * @param {Actor} caster - The async
       * @param {Actor[]} targets - The targets
       * @param {Number} die - The Psi Test's d100
       * @param {Object} [options] - Further dialog options, e.g. willing
       * @returns {Promise<ChatMessage>} The Psi Test's card
       */
      async function castAt(caster, targets, die, options = {}) {
        seedDice([uniformForFace(die, 100)]);
        await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Quench Stab").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, preTargets: targets.map(target => target.uuid).join(","), ...options } }, null, "psiSleight");
        return newestWith("taskCard");
      }

      /**
       * Rolls a target's WIL Check on a defence card and waits for its outcome.
       * @param {ChatMessage} defence - The defence card
       * @param {Actor} target - The target
       * @param {Number} die - The d100
       * @returns {Promise<Object>} The target's entry on the card
       */
      async function resist(defence, target, die) {
        seedDice([uniformForFace(die, 100)]);
        await rollDefence(defence, target.uuid, "will", { skipDialog: true, presetOptions: { ...PUBLIC } });
        const entry = () => game.messages.get(defence.id).getFlag("eclipsephase", "attackDefence").entries.find(candidate => candidate.uuid === target.uuid);
        await waitUntil(() => entry().outcome, 8000);
        return entry();
      }

      /**
       * Gives hooks that are not awaited a moment to post what they would post.
       * @returns {Promise<void>} Resolves after half a second
       */
      const settle = () => new Promise(resolve => setTimeout(resolve, 500));

      it("a missed sleight still reaches the targets picked before the roll: who resists notices it, who fails does not, and neither is struck", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(goon(), caster => withTempActor(mind("Quench Ana"), ana => withTempActor(mind("Quench Bo"), async bo => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && bo.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, [bo], 80);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const failed = newestWith("attackDefence");
          assert.deepInclude(await resist(failed, bo, 60), { outcome: "none", aware: "none" });
          assert.strictEqual(defenceLines(game.messages.get(failed.id))[2].text, game.i18n.localize("ep2e.chat.defence.aware.none"));

          await castAt(caster, [ana], 80);
          await waitUntil(() => newestWith("attackDefence")?.id !== failed.id, 8000);
          const defence = newestWith("attackDefence");
          assert.include(defence.content, game.i18n.localize("ep2e.chat.defence.headlineWill"));
          assert.deepInclude(await resist(defence, ana, 40), { outcome: "none", aware: "something" });
          await settle();

          const after = game.messages.get(defence.id);
          assert.deepEqual(defenceLines(after), [
            { cls: "ep-defence-name", text: "Quench Ana" },
            { cls: "ep-defence-outcome", text: game.i18n.localize("ep2e.chat.defence.resisted") },
            { cls: "ep-defence-outcome ep-defence-gap", text: game.i18n.localize("ep2e.chat.defence.aware.something") }
          ]);
          assert.notInclude(after.content, game.i18n.localize("ep2e.chat.defence.headlineWill"));
          const [outcome, awareness] = defenceLineSizes(after);
          assert.strictEqual(awareness, outcome, "what the target notices is as large as the outcome");
          assert.isUndefined(newestWith("damageCard"));
          return after;
        }))));
      });

      it("a target who does not resist a missed sleight is not struck by it", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(goon(), caster => withTempActor(mind("Quench Ana"), async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, [ana], 80);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const defence = newestWith("attackDefence");

          await yieldDefence(defence, ana.uuid);
          await settle();

          const after = game.messages.get(defence.id);
          assert.strictEqual(after.getFlag("eclipsephase", "attackDefence").entries[0].outcome, "none");
          assert.strictEqual(defenceLines(after)[1].text, game.i18n.localize("ep2e.chat.defence.notResisted"));
          assert.isUndefined(newestWith("damageCard"));
          return after;
        })));
      });

      it("a willing target of a missed sleight gets nothing, of one that succeeds the damage card at once", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(goon(), caster => withTempActor(mind("Quench Ana"), async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, [ana], 80, { willing: true });
          await settle();
          assert.isUndefined(newestWith("attackDefence"));
          assert.isUndefined(newestWith("damageCard"));

          await castAt(caster, [ana], 30, { willing: true });
          await waitUntil(() => newestWith("damageCard"), 8000);
          assert.isUndefined(newestWith("attackDefence"));
          return newestWith("damageCard");
        })));
      });

      it("against Brain Worm a target notices a missed sleight on the async's critical failure", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(goon(["Brain Worm"]), caster => withTempActor(mind("Quench Ana"), async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, [ana], 99);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const defence = newestWith("attackDefence");

          assert.deepInclude(await resist(defence, ana, 40), { outcome: "none", aware: "something" });
          return game.messages.get(defence.id);
        })));
      });

      it("a pool point that turns the miss into a hit before the target rolls lets the sleight strike", async function () {
        this.timeout(30000);
        const pooled = { type: "character", name: "Quench Async", system: { pools: { moxie: { value: 2 } } }, items: [STAB] };
        await keepingOnly(() => withTempActor(pooled, caster => withTempActor(mind("Quench Ana"), async ana => {
          await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded") && ana.getFlag("eclipsephase", "defaultMorphAdded"));
          const card = await castAt(caster, [ana], 80);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const defence = newestWith("attackDefence");

          await flip(card);
          await waitUntil(() => game.messages.get(card.id).getFlag("eclipsephase", "roll").alternatives?.spent, 8000);
          assert.deepInclude(await resist(defence, ana, 95), { outcome: "hit" });
          await waitUntil(() => newestWith("damageCard"), 8000);
          return game.messages.get(defence.id);
        })));
      });

      it("a failure put on a sleight that succeeded withdraws its defence card and sends one for the missed sleight, which cannot strike", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(goon(), caster => withTempActor(mind("Quench Ana"), async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded"));
          const card = await castAt(caster, [ana], 30);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const first = newestWith("attackDefence");

          await putFailure(card, { result: TASK_RESULT.FAILURE, note: "Quench" });
          await waitUntil(() => !game.messages.get(first.id) && newestWith("attackDefence"), 8000);
          const second = newestWith("attackDefence");
          await yieldDefence(second, ana.uuid);
          await settle();

          const after = game.messages.get(second.id);
          assert.strictEqual(after.getFlag("eclipsephase", "attackDefence").entries[0].outcome, "none");
          assert.isUndefined(newestWith("damageCard"));
          return after;
        })));
      });

      it("an async who noticed the sleight identifies it with a Psi Test that raises no Infection; a target without psi gets no button", async function () {
        this.timeout(30000);
        const own = { name: "Quench Own", type: "aspect", system: { psiType: "chi", strainFamily: "psi", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } };
        const psychic = { type: "character", name: "Quench Psychic", system: { aptitudes: { wil: { value: 15 } }, skillsMox: { psi: { value: 40 } } }, items: [own] };
        await keepingOnly(() => withTempActor(goon(), caster => withTempActor(psychic, target => withTempActor(mind("Quench Bo"), async bo => {
          await waitUntil(() => target.getFlag("eclipsephase", "defaultMorphAdded") && bo.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, [bo], 30);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          const plain = newestWith("attackDefence");
          await resist(plain, bo, 40);
          assert.notInclude(game.messages.get(plain.id).content, "defenceIdentify");

          await castAt(caster, [target], 30);
          await waitUntil(() => newestWith("attackDefence")?.id !== plain.id, 8000);
          const defence = newestWith("attackDefence");
          await resist(defence, target, 40);
          assert.include(game.messages.get(defence.id).content, "defenceIdentify");

          const before = new Set(game.messages.contents.map(message => message.id));
          seedDice([uniformForFace(10, 100)]);
          await rollIdentify(game.messages.get(defence.id), target.uuid, { skipDialog: true, presetOptions: { ...PUBLIC } });
          await waitUntil(() => game.messages.get(defence.id).getFlag("eclipsephase", "attackDefence").entries[0].identify === "yes", 8000);
          await settle();

          const after = game.messages.get(defence.id);
          const posted = game.messages.contents.filter(message => !before.has(message.id));
          assert.strictEqual(posted.length, 1, "only the Psi Test's own card, no Infection Test");
          assert.strictEqual(posted[0].getFlag("eclipsephase", "roll").rolledFrom, "psiIdentify");
          assert.deepEqual(defenceLines(after).slice(-2).map(line => line.text), [game.i18n.localize("ep2e.chat.defence.identified"), "Quench Stab"]);
          assert.notInclude(after.content, "defenceIdentify");
          return after;
        }))));
      });

      it("a card naming a sleight shows the GM its name in the chat log; a player of neither side would read an outside influence", async function () {
        await withTempActor({ type: "goon", name: "Quench Async", ownership: { default: 0 } }, async caster => withTempActor({ type: "goon", name: "Quench Mark", ownership: { default: 0 } }, async target => {
          const sleight = { sleightName: "Quench Block", asyncUuid: caster.uuid, targetUuid: target.uuid, attackId: "quench-attack" };
          const card = await postCard(target, { icon: "fa-brain", color: "--iconBlue", headline: sleightMention(sleight) }, {}, [game.user.id]);
          await waitUntil(() => document.querySelector(`[data-message-id="${card.id}"] .${MENTION_CLASS}`), 5000);
          const shown = document.querySelector(`[data-message-id="${card.id}"] .${MENTION_CLASS}`);

          assert.include(card.content, game.i18n.localize(FOREIGN_NAME), "the stored card names no sleight");
          assert.notInclude(card.content, ">Quench Block<");
          assert.strictEqual(shown.textContent, "Quench Block");
          assert.isFalse(knowsSleight(sleight, { id: "quench-nobody", isGM: false }));
          assert.isTrue(knowsSleight({ ...sleight, willing: true }, { id: "quench-nobody", isGM: false }));
          await card.delete();
        }));
      });

      it("a shot that misses the target picked before the roll sends it no defence card", async function () {
        this.timeout(30000);
        const pistol = { name: "Quench Pistol", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 10, ammoMax: 10, mode1: { d10: 2, d6: 0, bonus: 2, armorused: "kinetic" } } };
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Shooter", system: { skillsVig: { guns: { value: 60 } } }, items: [pistol] }, shooter => withTempActor({ type: "npc", name: "Quench Mark" }, async mark => {
          await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"));
          const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Pistol").id);
          seedDice([uniformForFace(95, 100)]);
          await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { ...PUBLIC, attackMode: "single", preTargets: mark.uuid } }, weapon, "rangedWeapon");
          await settle();

          assert.isUndefined(newestWith("attackDefence"));
          return null;
        })));
      });
    });

    describe("exsurgents: an epsilon sleight's card and a push for a point of the pool", function () {
      const PUBLIC = { rollMode: "public", usePool: "", globalMod: 0 };
      const PSI_III = "Compendium.eclipsephase.traits.Item.76L2ilXZtABhZ6yD";
      const EXSURGENT = "Compendium.eclipsephase.traits.Item.HY8psWOkZhTUwhLW";
      const STRIP_MEMORY = "Compendium.eclipsephase.psi-sleights.Item.9l1keE60R75uLBwb";

      /**
       * An exsurgent of the given type carrying the compendium's trait and Strip Memory.
       * @param {String} type - "npc" or "goon"
       * @param {String} trait - The trait's compendium uuid
       * @returns {Promise<Object>} The actor's data
       */
      async function exsurgent(type, trait) {
        const items = await Promise.all([trait, STRIP_MEMORY].map(async uuid => (await fromUuid(uuid)).toObject()));
        const system = { aptitudes: { wil: { value: 15 } }, psiStrain: { infection: 10 }, pools: { moxie: { value: 2 } }, threatLevel: { current: 2 } };
        return { type, name: "Quench Exsurgent", system, items };
      }

      /**
       * Pushes Strip Memory, the async's Psi 70 meeting a 40.
       * @param {Actor} actor - The exsurgent
       * @returns {Promise<ChatMessage[]>} Every message the roll posted
       */
      async function pushedStrip(actor) {
        const before = new Set(game.messages.contents.map(message => message.id));
        seedDice([uniformForFace(40, 100)]);
        await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: actor.items.find(item => item.name === "Strip Memory").id, pooltype: "Moxie" }, actor.system, actor, { skipDialog: true, presetOptions: { ...PUBLIC, raiseInfection: 3, push: "range" } }, null, "psiSleight");
        await new Promise(resolve => setTimeout(resolve, 500));
        return game.messages.contents.filter(message => !before.has(message.id));
      }

      it("a Threat's epsilon card tells witnesses to make a Stress Test, and its push costs a point of Threat Pool and raises no Infection", async function () {
        this.timeout(20000);
        const data = await exsurgent("goon", EXSURGENT);
        await keepingOnly(() => withTempActor(data, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const posted = await pushedStrip(actor);

          assert.strictEqual(posted.length, 1, "only the roll card, no Infection Test");
          assert.strictEqual(actor.system.threatLevel.current, 1);
          assert.strictEqual(actor.system.psiStrain.infection, 10);
          assert.include(posted[0].content, game.i18n.localize("ep2e.roll.announce.psi.epsilonWitness"));
          assert.include(posted[0].content, game.i18n.localize("ep2e.roll.announce.psi.pushedLabel"));
          assert.notInclude(posted[0].content, 'data-action="psiEffect"');
          return posted[0];
        }));
      });

      it("an NPC with Psi III pushes for a point of Moxie and its card carries the same footnote", async function () {
        this.timeout(20000);
        const data = await exsurgent("npc", PSI_III);
        await keepingOnly(() => withTempActor(data, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const infection = actor.system.psiStrain.infection;
          const posted = await pushedStrip(actor);

          assert.strictEqual(posted.length, 1, "only the roll card, no Infection Test");
          assert.deepEqual([actor.system.pools.moxie.value, actor.system.psiStrain.infection], [1, infection]);
          assert.include(posted[0].content, game.i18n.localize("ep2e.roll.announce.psi.epsilonWitness"));
          return posted[0];
        }));
      });

      it("a player character's sheet refuses Psi III and an epsilon sleight from the compendium", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Player" }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const count = actor.items.size;
          for (const uuid of [PSI_III, STRIP_MEMORY]) assert.isNull(await actor.sheet._onDropItem({}, await fromUuid(uuid)));

          assert.strictEqual(actor.items.size, count);
          return null;
        }));
      });
    });

    describe("optional bonuses, queries and damage over time: Mimic, a chi sleight's, Negative Refraction, Sense Infection, Pyrokinesis and the rows on a sheet", function () {
      const PUBLIC = { rollMode: "public", usePool: "", globalMod: 0 };
      const SLEIGHTS = "Compendium.eclipsephase.psi-sleights.Item.";
      const MIMIC = `${SLEIGHTS}O7O01Og1uuu7GZwm`;
      const PATTERN_RECOGNITION = `${SLEIGHTS}fJzHKzhrFvpzgRIJ`;
      const NEGATIVE_REFRACTION = `${SLEIGHTS}klDn4H47RMHvriV1`;
      const SENSE_INFECTION = `${SLEIGHTS}6ETxnRvXgGwpAIaY`;
      const PYROKINESIS = `${SLEIGHTS}YNjVvxjSsKLIwJpe`;
      const IMPLANT_SKILL = `${SLEIGHTS}FMEamuDRcTN6LrGm`;
      const INFECTIOUS_MIND = `${SLEIGHTS}6Z0SMd5Ina9BreWk`;
      const TRANQUILITY = `${SLEIGHTS}rr4jbSbCV8LqjJlB`;
      const PARANOIA = "Compendium.eclipsephase.traits.Item.rXcMnT1bfM8Bkbwo";
      const EXSURGENT = "Compendium.eclipsephase.traits.Item.HY8psWOkZhTUwhLW";

      /**
       * A Threat carrying compendium items.
       * @param {String[]} uuids - The items
       * @returns {Promise<Object>} The actor's data
       */
      async function carrying(uuids) {
        const items = await Promise.all(uuids.map(async uuid => (await fromUuid(uuid)).toObject()));
        return { type: "goon", name: "Quench Async", system: { aptitudes: { wil: { value: 15 } } }, items };
      }

      /**
       * Uses a sleight on targets picked in the dialog, the async's Psi 70 meeting a 50.
       * @param {Actor} caster - The async
       * @param {String} name - The sleight
       * @param {Actor[]} targets - The targets
       * @returns {Promise<void>} Resolves once the roll is posted
       */
      async function castAt(caster, name, targets) {
        seedDice([uniformForFace(50, 100)]);
        await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === name).id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, preTargets: targets.map(target => target.uuid).join(",") } }, null, "psiSleight");
      }

      const sleightEffect = actor => Array.from(actor.effects).find(effect => effect.getFlag("eclipsephase", "sleight"));

      it("the compendium's Mimic leaves the async a bonus without an end, offered on Deceive only, and a ticked one counts", async function () {
        this.timeout(30000);
        const data = await carrying([MIMIC]);
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "character", name: "Quench Ana", system: { aptitudes: { wil: { value: 15 } } } }, async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && caster.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, "Mimic", [ana]);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          await yieldDefence(newestWith("attackDefence"), ana.uuid);
          await waitUntil(() => sleightEffect(caster), 8000);

          const effect = sleightEffect(caster);
          assert.include(effect.name, "Mimic");
          assert.include(effect.name, "Quench Ana");
          assert.isFalse(Number.isFinite(effect.duration.value), "an instant sleight's effect has no end");
          assert.isUndefined(sleightEffect(ana));
          const offered = sleightRollOptions(caster, { key: "deceive" });
          assert.deepEqual(offered.map(entry => [entry.name, entry.shown]), [[`${game.i18n.localize("ep2e.psi.option.impersonate")}: Quench Ana`, "+20"]]);
          assert.deepEqual(sleightRollOptions(caster, { key: "persuade" }), []);

          const before = new Set(game.messages.contents.map(message => message.id));
          seedDice([uniformForFace(30, 100)]);
          await RollCheck({ name: "Deceive", key: "deceive", type: "skill", rollvalue: 40, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, [offered[0].field]: true } }, null, null);
          const card = game.messages.contents.filter(message => !before.has(message.id)).at(-1);
          assert.include(card.content, offered[0].name, "the roll names the bonus among its modifiers");
          assert.notInclude(card.content, effect.name);
          return card;
        })));
      });

      it("the compendium's Pattern Recognition offers its bearer the bonus on Perceive, not on Deceive", async function () {
        this.timeout(20000);
        const data = await carrying([PATTERN_RECOGNITION]);
        await keepingOnly(() => withTempActor(data, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));

          assert.deepEqual(sleightRollOptions(actor, { key: "perceive" }).map(entry => [entry.name, entry.shown]), [["Pattern Recognition", "+10"]]);
          assert.deepEqual(sleightRollOptions(actor, { key: "deceive" }), []);
          return null;
        }));
      });

      it("the compendium's Negative Refraction hides the one it is used on from plain sight while it is sustained", async function () {
        this.timeout(30000);
        const data = await carrying([EXSURGENT, NEGATIVE_REFRACTION]);
        await keepingOnly(() => withTempActor(data, async caster => {
          await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded"));
          assert.isFalse(hiddenFrom(caster, "sight"), "owning the sleight hides nobody");
          await castAt(caster, "Negative Refraction", [caster]);
          await waitUntil(() => sleightEffect(caster), 8000);

          assert.isTrue(hiddenFrom(caster, "sight"));
          assert.isTrue(hiddenFrom(caster, "infrared"));
          return null;
        }));
      });

      it("a ware sheet starts a bonus in its empty row, opens the next once name and value are in, keeps a cleared name, and drops the row", async function () {
        this.timeout(20000);
        await withTempItem({ type: "ware", name: "Quench Ware" }, async item => {
          const change = async (selector, index, value) => {
            const input = item.sheet.element.querySelector(`[data-option-index="${index}"] ${selector}`);
            input.value = value;
            input.dispatchEvent(new Event("change", { bubbles: true }));
          };
          await item.sheet.render(true);
          try {
            const row = () => item.sheet.element?.querySelector('[data-option-index="0"]');
            const rows = () => item.sheet.element.querySelectorAll("[data-option-index]").length;
            await waitUntil(() => row(), 5000);
            assert.strictEqual(rows(), 1, "an item without bonuses shows the empty row alone");
            assert.isNull(row().querySelector(".roll-option-delete"), "the empty row has nothing to drop");
            const columns = item.sheet.element.querySelector(".ep-sheet-grid").className.match(/ep-sheet-grid-\d/)[0];
            assert.isTrue(row().classList.contains("ep-sheet-grid") && row().classList.contains(columns), "the row lies in the columns of the sheet");
            assert.strictEqual(row().querySelectorAll(".ep-field > .resource-label").length, 2, "both fields of the row have their label above them");

            await change(".roll-option-name", 0, "Quench Bonus");
            await waitUntil(() => item.system.rollOptions[0]?.label === "Quench Bonus", 5000);
            await waitUntil(() => row()?.querySelector(".roll-option-name")?.value === "Quench Bonus", 5000);
            assert.deepInclude(item.system.rollOptions[0], { value: 0, appliesTo: [] });
            assert.strictEqual(rows(), 1, "a bonus without a value does not open the next row yet");
            await change(".roll-option-value", 0, "30");
            await waitUntil(() => item.system.rollOptions[0].value === 30, 5000);
            await waitUntil(() => row()?.querySelector(".roll-option-value")?.value === "30" && rows() === 2, 5000);
            assert.include(row().querySelector(".roll-option-footnote").textContent, game.i18n.localize("ep2e.item.rollOptions.everyTest"));

            await change(".roll-option-name", 0, "");
            await waitUntil(() => row()?.querySelector(".roll-option-name")?.value === "Quench Bonus", 5000);
            assert.strictEqual(item.system.rollOptions[0].label, "Quench Bonus", "a cleared name is not taken");

            row().querySelector(".roll-option-delete").click();
            await waitUntil(() => item.system.rollOptions.length === 0 && rows() === 1 && !row().querySelector(".roll-option-delete"), 5000);
          } finally {
            await item.sheet.close();
          }
        });
      });

      it("the compendium's Sense Infection whispers yes about an async and no about anyone else", async function () {
        this.timeout(30000);
        const data = await carrying([SENSE_INFECTION]);
        const answer = () => newestWith("queryAnswer");
        const sense = async (caster, target) => {
          const before = answer()?.id;
          const defended = newestWith("attackDefence")?.id;
          await castAt(caster, "Sense Infection", [target]);
          await waitUntil(() => newestWith("attackDefence") && newestWith("attackDefence").id !== defended, 8000);
          await yieldDefence(newestWith("attackDefence"), target.uuid);
          await waitUntil(() => answer() && answer().id !== before, 8000);
          return answer();
        };
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "character", name: "Quench Ana", items: [{ type: "traits", name: "Psi I" }] }, ana => withTempActor({ type: "character", name: "Quench Bo" }, async bo => {
          await waitUntil(() => [caster, ana, bo].every(actor => actor.getFlag("eclipsephase", "defaultMorphAdded")));

          const yes = await sense(caster, ana);
          assert.isTrue(yes.getFlag("eclipsephase", "queryAnswer").yes);
          assert.include(yes.content, "Quench Ana");
          assert.include(yes.content, "Psi I", "the answer names what was found");
          assert.isAbove(yes.whisper.length, 0, "the answer is whispered");
          assert.include(yes.whisper.map(user => user.id ?? user), game.user.id);
          assert.notInclude(yes.content, game.i18n.localize("ep2e.chat.query.gmOnly"));

          const no = await sense(caster, bo);
          assert.isFalse(no.getFlag("eclipsephase", "queryAnswer").yes);
          assert.include(no.content, "Quench Bo");
          return null;
        }))));
      });

      it("a sleight's sheet starts a query row by its kind, opens the next once it has a name, and drops the row", async function () {
        this.timeout(20000);
        await withTempItem({ type: "aspect", name: "Quench Query", system: { psiType: "gamma", strainFamily: "psi", landingRule: "query" } }, async item => {
          const row = index => item.sheet.element?.querySelector(`[data-query-index="${index}"]`);
          const rows = () => item.sheet.element.querySelectorAll("[data-query-index]").length;
          const change = (index, selector, value) => {
            const control = row(index).querySelector(selector);
            control.value = value;
            control.dispatchEvent(new Event("change", { bubbles: true }));
          };
          await item.sheet.render(true);
          try {
            await waitUntil(() => row(0), 5000);
            assert.strictEqual(rows(), 1, "a query without rows shows the empty row alone");
            assert.isTrue(row(0).classList.contains("ep-sheet-grid"), "the row lies in the columns of the sheet");
            assert.isNotNull(item.sheet.element.querySelector('select[name="system.query.recipient"]'));

            change(0, ".query-kind", "strainFamily");
            await waitUntil(() => item.system.query.rows[0]?.kind === "strainFamily" && row(0)?.querySelector(".query-tier") && rows() === 2, 5000);
            assert.deepEqual(item.system.query.rows[0], { kind: "strainFamily", name: "psi", tier: 1 });

            change(0, ".query-kind", "trait");
            await waitUntil(() => item.system.query.rows[0]?.kind === "trait" && row(0)?.querySelector("select.query-name") && rows() === 1, 5000);
            assert.include(Array.from(row(0).querySelectorAll(".query-name option")).map(option => option.value), "Exsurgent", "a trait is picked from the compendium's names");
            change(0, ".query-name", "Exsurgent");
            await waitUntil(() => item.system.query.rows[0]?.name === "Exsurgent" && rows() === 2, 5000);

            row(0).querySelector(".query-delete").click();
            await waitUntil(() => item.system.query.rows.length === 0 && rows() === 1, 5000);
          } finally {
            await item.sheet.close();
          }
        });
      });

      const ticks = actor => Number(sleightEffect(actor)?.getFlag("eclipsephase", "sleight")?.overTimeState?.ticks) || 0;
      const hurt = actor => Number(actor.system.health.physical.value) || 0;

      /**
       * Moves the world clock one action turn on for the callback and back again afterwards.
       * @param {Function} fn - What to wait for while the clock stands a turn later
       * @returns {Promise<void>} Resolves once the clock is back
       */
      async function oneTurnLater(fn) {
        await game.time.advance(3);
        try {
          await fn();
        } finally {
          await game.time.advance(-3);
        }
      }

      it("the compendium's Pyrokinesis burns its target as it lands and when the clock moves a turn on, in pain, until it is let go", async function () {
        this.timeout(30000);
        const data = await carrying([PYROKINESIS]);
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "character", name: "Quench Ana", system: { aptitudes: { wil: { value: 15 } } } }, async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && caster.getFlag("eclipsephase", "defaultMorphAdded"));
          await castAt(caster, "Pyrokinesis", [ana]);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          await yieldDefence(newestWith("attackDefence"), ana.uuid);
          await waitUntil(() => ticks(ana) === 1 && hurt(ana) > 0 && ana.statuses.has("impaired20"), 8000);

          const first = hurt(ana);
          assert.isAtMost(first, 10, "one tick of 1d10 as the sleight lands");
          const card = game.messages.contents.filter(message => !existing.has(message.id) && message.content.includes(`class="${MENTION_CLASS}" data-sleight="Pyrokinesis"`) && message.content.includes("(1x)")).at(-1);
          assert.isOk(card, "the tick has a card of its own, naming the sleight as a mention");
          assert.include(card.whisper, game.user.id, "the tick is whispered to the target's players and the GMs, not posted for all");
          await waitUntil(() => card.content.includes(game.i18n.format("ep2e.chat.damage.pain", { name: "Quench Ana" })), 5000);

          await oneTurnLater(async () => {
            await waitUntil(() => ticks(ana) === 2 && hurt(ana) > first, 8000);
            assert.isNull(await settleSleightOverTime(ana, sleightEffect(ana)), "a tick is dealt once");
          });

          assert.strictEqual(await endSustaining(caster, { itemId: caster.items.find(item => item.name === "Pyrokinesis").id }), 1);
          await waitUntil(() => !sleightEffect(ana), 8000);
          return null;
        })));
      });

      it("Pyrokinesis keeps burning an unlinked token when the clock moves a turn on", async function () {
        this.timeout(30000);
        if (!canvas.scene) this.skip();
        const data = await carrying([PYROKINESIS]);
        let token = null;
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "goon", name: "Quench Husk", prototypeToken: { actorLink: false }, system: { aptitudes: { wil: { value: 15 } } } }, async base => {
          await waitUntil(() => base.getFlag("eclipsephase", "defaultMorphAdded") && caster.getFlag("eclipsephase", "defaultMorphAdded"));
          try {
            [token] = await canvas.scene.createEmbeddedDocuments("Token", [(await base.getTokenDocument({ x: 0, y: 0 })).toObject()]);
            const husk = token.actor;
            await castAt(caster, "Pyrokinesis", [husk]);
            await waitUntil(() => newestWith("attackDefence"), 8000);
            await yieldDefence(newestWith("attackDefence"), husk.uuid);
            await waitUntil(() => ticks(husk) === 1 && hurt(husk) > 0, 8000);
            assert.isFalse(sleightEffect(husk).isTemporary, "a sustained sleight has no end, so Foundry does not track it");

            const first = hurt(husk);
            await oneTurnLater(() => waitUntil(() => ticks(husk) === 2 && hurt(husk) > first, 8000));
            assert.strictEqual(hurt(base), 0, "the world actor behind the token takes nothing");
          } finally {
            if (token && canvas.scene.tokens.get(token.id)) await token.delete();
          }
          return null;
        })));
      });

      it("a sleight's sheet shows Damage over Time while the sleight lasts, with the compendium's ware to halve it", async function () {
        this.timeout(20000);
        await withTempItem({ type: "aspect", name: "Quench Burn", system: { psiType: "gamma", strainFamily: "psi", duration: "sustained" } }, async item => {
          const section = () => item.sheet.element?.querySelector(".sleight-over-time");
          await item.sheet.render(true);
          try {
            await waitUntil(() => section(), 5000);
            assert.isTrue(section().classList.contains("ep-sheet-grid"), "the fields lie in the columns of the sheet");
            assert.include(Array.from(section().querySelectorAll('select[name="system.overTime.halvedBy"] option')).map(option => option.value), "Thermogenic Protection");
            assert.deepEqual(Array.from(section().querySelectorAll('select[name="system.overTime.interval"] option')).map(option => option.value), ["turn", "minute", "hour"]);

            await item.update({ "system.duration": "instant" });
            await waitUntil(() => item.sheet.element && !section(), 5000);
          } finally {
            await item.sheet.close();
          }
        });
      });

      it("a sleight's sheet opens the radius and the test once Field is ticked, each field under its label", async function () {
        this.timeout(20000);
        await withTempItem({ type: "aspect", name: "Quench Field", system: { psiType: "gamma", strainFamily: "psi", duration: "sustained" } }, async item => {
          const section = () => item.sheet.element?.querySelector(".sleight-field");
          const radius = () => section()?.querySelector('input[name="system.field.radius"]');
          await item.sheet.render(true);
          try {
            await waitUntil(() => section(), 5000);
            assert.isTrue(section().classList.contains("ep-sheet-grid"), "the fields lie in the columns of the sheet");
            assert.isNull(radius(), "a sleight without a field shows the tick box alone");

            const box = section().querySelector('input[name="system.field.active"]');
            box.checked = true;
            box.dispatchEvent(new Event("change", { bubbles: true }));
            await waitUntil(() => item.system.field.active === true && radius(), 5000);
            assert.strictEqual(Number(radius().value), 10);
            assert.isNotNull(section().querySelector('input[name="system.field.unresisted"]'));
            assert.strictEqual(section().querySelectorAll(".ep-field .resource-label").length, 3, "every field has its label above it");
          } finally {
            await item.sheet.close();
          }
        });
      });

      it("the compendium's Implant Skill raises the target's Guns to half the async's and lends a Know skill it lacks, each marked on the sheet, until the sleight ends", async function () {
        this.timeout(40000);
        const data = await carrying([IMPLANT_SKILL]);
        data.system.skillsVig = { guns: { value: 60, specname: "Railguns" } };
        data.items.push({ type: "knowSkill", name: "Quench Lore", system: { value: 50, aptitude: "cog" } });
        const choice = () => newestWith("sleightChoice");
        const lend = async (caster, target, id) => {
          const before = choice()?.id;
          const defended = newestWith("attackDefence")?.id;
          await castAt(caster, "Implant Skill", [target]);
          await waitUntil(() => newestWith("attackDefence") && newestWith("attackDefence").id !== defended, 8000);
          await yieldDefence(newestWith("attackDefence"), target.uuid);
          await waitUntil(() => choice() && choice().id !== before, 8000);
          const entry = lendableSkills(caster, target).find(candidate => candidate.id === id);
          await applySleightChoice({ ...choice().getFlag("eclipsephase", "sleightChoice"), messageId: choice().id, skillKey: entry.id, skillName: entry.label, lent: entry.lent });
        };
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "character", name: "Quench Ana", system: { aptitudes: { wil: { value: 15 }, ref: { value: 10 }, cog: { value: 10 } } } }, async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && caster.getFlag("eclipsephase", "defaultMorphAdded"));
          assert.strictEqual(ana.system.skillsVig.guns.floor, 0, "an actor made before this version has the value too");
          const own = ana.system.skillsVig.guns.roll;

          await lend(caster, ana, "guns");
          await waitUntil(() => ana.system.skillsVig.guns.lent === true, 8000);
          assert.isBelow(own, 30);
          assert.strictEqual(ana.system.skillsVig.guns.roll, 30, "half the async's 60");
          assert.deepEqual(sleightRollOptions(ana, { key: "guns" }).map(entry => [entry.name, entry.shown]), [["Railguns", "+10"]]);

          await lend(caster, ana, "quench lore");
          const copy = () => ana.items.find(item => item.type === "knowSkill" && item.name === "Quench Lore");
          await waitUntil(() => copy(), 8000);
          assert.isOk(copy().getFlag("eclipsephase", "grantedBy"), "the copy is marked as lent");

          await ana.sheet.render(true);
          try {
            const marks = () => Array.from(ana.sheet.element?.querySelectorAll(".skill .ep-skill-lent") ?? []);
            await waitUntil(() => marks().length >= 2, 8000);
            const tooltip = game.i18n.format("ep2e.skills.modifiedBy", { source: "Implant Skill" });
            assert.isTrue(marks().every(mark => mark.dataset.tooltip === tooltip), "each mark names the sleight");
            assert.isNotNull(ana.sheet.element.querySelector(`.skill[data-item-id="${copy().id}"] .ep-skill-lent`), "the lent copy is marked");
            assert.isTrue(marks().every(mark => mark.parentElement.lastElementChild === mark && mark.previousElementSibling?.classList.contains("ep-skill-lent-name")), "the mark follows the skill's name");
            assert.include(marks().map(mark => mark.previousElementSibling.textContent.trim()), "Quench Lore");
            const row = ana.sheet.element.querySelector(`.skill[data-item-id="${copy().id}"]`);
            assert.strictEqual(Number(row.querySelector("[data-rollvalue]").dataset.rollvalue), 25, "half the async's 50, more than the target's own COG");
            assert.strictEqual(Number(ana.sheet.element.querySelector(".skill [data-key='guns']").dataset.rollvalue), 30);
          } finally {
            await ana.sheet.close();
          }

          const effects = Array.from(ana.effects).filter(effect => effect.getFlag("eclipsephase", "sleight"));
          assert.lengthOf(effects, 2, "each use lends its own skill");
          await ana.deleteEmbeddedDocuments("ActiveEffect", effects.map(effect => effect.id));
          await waitUntil(() => !copy() && ana.system.skillsVig.guns.lent === false, 8000);
          assert.strictEqual(ana.system.skillsVig.guns.roll, own);
          return null;
        })));
      });

      it("the compendium's Infectious Mind lends the target the async's Paranoia, and Tranquility greys it out on the sheet until it ends", async function () {
        this.timeout(40000);
        const data = await carrying([INFECTIOUS_MIND, TRANQUILITY, PARANOIA]);
        const choice = () => newestWith("sleightChoice");
        const settle = async (caster, target, name) => {
          const before = choice()?.id;
          const defended = newestWith("attackDefence")?.id;
          await castAt(caster, name, [target]);
          await waitUntil(() => newestWith("attackDefence") && newestWith("attackDefence").id !== defended, 8000);
          await yieldDefence(newestWith("attackDefence"), target.uuid);
          await waitUntil(() => choice() && choice().id !== before, 8000);
          const request = choice().getFlag("eclipsephase", "sleightChoice");
          const entry = disorderChoices(request.rule, caster, target).find(candidate => candidate.label === "Paranoia");
          await applySleightChoice({ ...request, messageId: choice().id, ...entry.chosen });
        };
        await keepingOnly(() => withTempActor(data, caster => withTempActor({ type: "character", name: "Quench Ana", system: { aptitudes: { wil: { value: 15 } } } }, async ana => {
          await waitUntil(() => ana.getFlag("eclipsephase", "defaultMorphAdded") && caster.getFlag("eclipsephase", "defaultMorphAdded"));
          const copy = () => ana.items.find(item => item.type === "traits" && item.name === "Paranoia");
          const leftBy = name => Array.from(ana.effects).find(effect => effect.getFlag("eclipsephase", "sleight")?.sleightName === name);
          assert.isTrue(caster.items.getName("Paranoia").system.disorder, "the compendium's trait is marked");

          await settle(caster, ana, "Infectious Mind");
          await waitUntil(() => copy(), 8000);
          assert.strictEqual(copy().getFlag("eclipsephase", "grantedBy"), leftBy("Infectious Mind").id, "the copy is lent by the sleight's effect");
          assert.isTrue(copy().system.disorder);

          await settle(caster, ana, "Tranquility");
          await waitUntil(() => leftBy("Tranquility")?.getFlag("eclipsephase", "suppressedItem") === copy().id, 8000);

          await ana.sheet.render(true);
          try {
            const row = () => ana.sheet.element?.querySelector(`.item-row-list-entry[data-item-id="${copy()?.id}"]`);
            await waitUntil(() => row()?.classList.contains("ep-item-relieved"), 8000);
            assert.strictEqual(row().dataset.tooltip, game.i18n.format("ep2e.ego.flaws.relievedBy", { source: "Tranquility" }));
            await ana.deleteEmbeddedDocuments("ActiveEffect", [leftBy("Tranquility").id]);
            await waitUntil(() => row() && !row().classList.contains("ep-item-relieved"), 8000);
          } finally {
            await ana.sheet.close();
          }

          await ana.deleteEmbeddedDocuments("ActiveEffect", [leftBy("Infectious Mind").id]);
          await waitUntil(() => !copy(), 8000);
          assert.isOk(caster.items.getName("Paranoia"), "the async keeps its own");
          return null;
        })));
      });

      it("Configure on Skinflex asks which of its bearer's special skills are disguise skills and keeps the ticked one", async function () {
        this.timeout(20000);
        const skinflex = (await fromUuid("Compendium.eclipsephase.ware.Item.ZYlVBGIU2q6YqpjK")).toObject();
        const data = { type: "character", name: "Quench Bearer", items: [skinflex, { type: "specialSkill", name: "Quench Disguise" }] };
        await withTempActor(data, async actor => {
          const ware = actor.items.find(item => item.type === "ware" && item.name === skinflex.name);
          const index = ware.system.rollOptions.findIndex(option => option.specialSkill);
          const row = () => ware.sheet.element?.querySelector(`[data-option-index="${index}"]`);
          const box = () => document.querySelector('.application.dialog input[name="specialSkill"][value="Quench Disguise"]');
          await ware.sheet.render(true);
          try {
            await waitUntil(() => row(), 5000);
            assert.isNull(ware.sheet.element.querySelector(".ware-skill-setup"), "the sheet has no section of its own for the choice");
            row().querySelector("button.roll-option-tests").click();
            await waitUntil(() => box(), 5000);
            box().checked = true;
            box().closest(".application").querySelector('button[data-action="confirm"]').click();
            await waitUntil(() => ware.system.rollOptions[index].specialSkills?.includes("Quench Disguise"), 5000);
            assert.isTrue(ware.getFlag("eclipsephase", "specialSkillsSet"));
            assert.deepEqual(ware.system.rollOptions[index].appliesTo, skinflex.system.rollOptions[index].appliesTo, "the fixed tests stay as they were");
            await waitUntil(() => row()?.querySelector(".roll-option-footnote")?.textContent.includes("Quench Disguise"), 5000);
          } finally {
            await ware.sheet.close();
          }
        });
      });
    });

    describe("the dice tray of a damage roll", function () {
      const CRITICAL = 7;

      /**
       * What a roll's tray shows, read from the rendered results partial with a real Foundry roll.
       * @param {String} formula - The roll's formula
       * @returns {Promise<String[]>} The tray's entries in order, dice as "d"
       */
      async function tray(formula) {
        const roll = await new Roll(formula).evaluate();
        const html = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/chat/partials/roll-results.html", { rollType: "rollOutput", diceBreakdown: breakdown(roll), total: roll.total });
        const body = new DOMParser().parseFromString(html, "text/html").body;
        return Array.from(body.querySelector(".dicetray").children).map(entry => entry.matches(".tens, .sixes, .hundreds") ? "d" : entry.textContent.trim());
      }

      it("a critical shows its dice in brackets, times two", async function () {
        assert.deepEqual(await tray(damageFormula({ base: "1d10+1d6" }, CRITICAL)), ["(", "d", "d", ")", "x2"]);
      });

      it("a critical's flat bonus stays inside the brackets", async function () {
        assert.deepEqual(await tray(damageFormula({ base: "1d10+2" }, CRITICAL)), ["(", "d", "+2", ")", "x2"]);
      });

      it("a critical hit's damage card shows it, and stays in the chat to look at", async function () {
        this.timeout(30000);
        const pistol = { name: "Quench Crit Pistol", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 10, ammoMax: 10, mode1: { d10: 2, d6: 1, bonus: 2, armorused: "kinetic" } } };
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Crit Shooter", system: { skillsVig: { guns: { value: 60 } } }, items: [pistol] }, shooter => withTempActor({ type: "npc", name: "Quench Crit Mark" }, async mark => {
          await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"));
          const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Crit Pistol").id);
          seedDice([uniformForFace(11, 100)]);
          await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, attackMode: "single" } }, weapon, "rangedWeapon");
          await applyTargetedAttack(newestWith("taskCard"), [mark]);

          seedDice([uniformForFace(95, 100)]);
          await rollDefence(newestWith("attackDefence"), mark.uuid, "dodge", { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, rangedFray: true, behindCover: false } });
          await waitUntil(() => newestWith("damageCard"), 8000);
          const damage = newestWith("damageCard");
          restoreDice();
          await rollAttackDamage(damage);
          await waitUntil(() => game.messages.get(damage.id).getFlag("eclipsephase", "damageCard").lines.length, 8000);

          const after = game.messages.get(damage.id);
          const factor = new DOMParser().parseFromString(after.content, "text/html").body.querySelector(".ep-dice-factor");
          assert.strictEqual(factor?.textContent.trim(), "x2");
          return after;
        })));
      });

      it("a roll without a factor has no brackets", async function () {
        assert.deepEqual(await tray(damageFormula({ base: "2d10+2" }, 3)), ["d", "d", "+2"]);
      });
    });

    describe("a psi touch attack and the pool points that turn it around", function () {
      const SENSE = { name: "Quench Sense", type: "aspect", system: { psiType: "gamma", strainFamily: "psi", infection: 0, damage: { d10: 0, d6: 0, bonus: 0 } } };
      const PUBLIC = { rollMode: "public", usePool: "", globalMod: 0 };

      /**
       * Starts a sleight by touch at a target, answering the touch's melee dialog with the values given.
       * @param {Actor} caster - The async
       * @param {Actor} target - The target
       * @param {Object} melee - What the melee dialog answers
       * @param {Number} die - The melee test's d100
       * @returns {Promise<ChatMessage>} The melee test's card
       */
      async function touchAt(caster, target, melee, die) {
        const wait = foundry.applications.api.DialogV2.wait;
        foundry.applications.api.DialogV2.wait = async () => ({ ...PUBLIC, ...melee });
        try {
          seedDice([uniformForFace(die, 100)]);
          await RollCheck({ name: "Psi", key: "psi", type: "psi", rollvalue: 70, itemid: caster.items.find(item => item.name === "Quench Sense").id, pooltype: "Moxie" }, caster.system, caster, { skipDialog: true, presetOptions: { ...PUBLIC, psiTouch: true, preTargets: target.uuid } }, null, "psiSleight");
        } finally {
          foundry.applications.api.DialogV2.wait = wait;
        }
        return newestWith("taskCard");
      }

      /**
       * The touch card the current test posted.
       * @returns {ChatMessage|undefined} The card
       */
      function touchCard() {
        return newestWith("psiTouch");
      }

      const async = () => ({ type: "character", name: "Quench Async", system: { skillsVig: { melee: { value: 40 } }, pools: { vigor: { value: 2 } } }, items: [SENSE] });
      const mind = () => ({ type: "character", name: "Quench Mind", system: { aptitudes: { ref: { value: 20 } }, skillsVig: { fray: { value: 30 } }, pools: { vigor: { value: 2 } } } });

      it("a defence the target turns around with a pool point turns the card from touched to avoided", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(async(), caster => withTempActor(mind(), async target => {
          await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded") && target.getFlag("eclipsephase", "defaultMorphAdded"));
          await touchAt(caster, target, { touchOnly: true }, 5);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          assert.isUndefined(touchCard(), "no card before the defence");

          seedDice([uniformForFace(91, 100)]);
          await rollDefence(newestWith("attackDefence"), target.uuid, "dodge", { skipDialog: true, presetOptions: { ...PUBLIC } });
          await waitUntil(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "touched", 8000);
          const card = touchCard();

          await flip(newestWith("taskCard"));
          await waitUntil(() => game.messages.get(card.id)?.getFlag("eclipsephase", "psiTouch").outcome === "avoided", 8000);

          const after = game.messages.get(card.id);
          assert.include(after.content, game.i18n.format("ep2e.chat.psiTouch.usePointBlank", { sleight: "Quench Sense" }));
          assert.isTrue(cardShape(after).root);
          return after;
        })));
      });

      it("a touch that misses shows its card at once; a pool point that turns it into a hit takes it back, and the defence brings a new one", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(async(), caster => withTempActor(mind(), async target => {
          await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded") && target.getFlag("eclipsephase", "defaultMorphAdded"));
          const attack = await touchAt(caster, target, { touchOnly: true }, 91);
          await waitUntil(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "missed", 8000);
          const missed = touchCard();

          await flip(attack);
          await waitUntil(() => !game.messages.get(missed.id), 8000);
          await waitUntil(() => newestWith("attackDefence"), 8000);
          seedDice([uniformForFace(95, 100)]);
          await rollDefence(newestWith("attackDefence"), target.uuid, "dodge", { skipDialog: true, presetOptions: { ...PUBLIC } });
          await waitUntil(() => touchCard()?.getFlag("eclipsephase", "psiTouch").outcome === "touched", 8000);

          const after = touchCard();
          assert.notStrictEqual(after.id, missed.id);
          assert.include(after.content, game.i18n.format("ep2e.chat.psiTouch.useTouch", { sleight: "Quench Sense" }));
          return after;
        })));
      });

      it("a melee test with Touch Attack unticked is no touch: no defence and no touch card", async function () {
        this.timeout(30000);
        await keepingOnly(() => withTempActor(async(), caster => withTempActor(mind(), async target => {
          await waitUntil(() => caster.getFlag("eclipsephase", "defaultMorphAdded") && target.getFlag("eclipsephase", "defaultMorphAdded"));
          const card = await touchAt(caster, target, { touchOnly: false }, 5);
          await new Promise(resolve => setTimeout(resolve, 500));

          assert.isUndefined(newestWith("attackDefence"));
          assert.isUndefined(touchCard());
          assert.isUndefined(card.getFlag("eclipsephase", "roll")?.targetedAttack);
          return null;
        })));
      });
    });

    describe("without a connected GM", function () {
      /**
       * Runs a test as if no GM were connected, noting the warnings it gives.
       * @param {Function} fn - Called with the warnings so far
       * @returns {Promise<*>} What fn returned
       */
      async function withoutGM(fn) {
        const warnings = [];
        const warn = ui.notifications.warn;
        ui.notifications.warn = message => warnings.push(message);
        Object.defineProperty(game.users, "activeGM", { configurable: true, get: () => null });
        try {
          return await fn(warnings);
        } finally {
          delete game.users.activeGM;
          ui.notifications.warn = warn;
        }
      }
      const pistol = { name: "Quench Pistol", type: "rangedWeapon", system: { active: true, ammoType: "kinetic", ammoMin: 10, ammoMax: 10, mode1: { d10: 2, d6: 0, bonus: 2, armorused: "kinetic" } } };
      const preset = { rollMode: "public", usePool: "", globalMod: 0 };

      it("the target picker closes its dialog, explains why and leaves everything untouched", async function () {
        const root = document.createElement("div");
        root.innerHTML = `<form><input type="hidden" name="preTargets"><button type="button" data-action="pickTargets"><span></span></button></form>`;
        let closed = 0;
        let picked = 0;
        wirePreRollTargets(root, { close: () => { closed += 1; } }, { count: () => 1, minimum: () => 1 }, { pick: async () => { picked += 1; return []; } });

        await withoutGM(async warnings => {
          root.querySelector("button").click();
          await waitUntil(() => warnings.length);
          assert.equal(warnings[0], game.i18n.localize("ep2e.targeting.needsGM"));
          assert.notEqual(warnings[0], "ep2e.targeting.needsGM", "the message is translated");
        });
        assert.equal(closed, 1);
        assert.equal(picked, 0);
        assert.equal(root.querySelector('[name="preTargets"]').value, "");
      });

      it("an attack is not delivered, so no defence card goes out", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Shooter", system: { skillsVig: { guns: { value: 60 } } }, items: [pistol] }, async shooter => {
          await waitUntil(() => shooter.getFlag("eclipsephase", "defaultMorphAdded"));
          const weapon = await weaponPreparation(shooter, "guns", "rangedWeapon", shooter.items.find(item => item.name === "Quench Pistol").id);
          seedDice([uniformForFace(30, 100)]);
          await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, shooter.system, shooter, { skipDialog: true, presetOptions: { ...preset, attackMode: "single" } }, weapon, "rangedWeapon");
          const card = newestWith("taskCard");
          await withoutGM(async warnings => {
            const result = await applyTargetedAttack(card, [shooter]);
            assert.isNull(result);
            assert.equal(warnings.length, 1);
          });
          assert.isNotOk(newestWith("attackDefence"));
        }));
      });

      it("rolls that pick no targets still work: a skill, an aptitude and a shot without targets", async function () {
        this.timeout(20000);
        await keepingOnly(() => withTempActor({ type: "character", name: "Quench Roller", system: { skillsVig: { infiltrate: { value: 40 }, guns: { value: 60 } } }, items: [pistol] }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          const weapon = await weaponPreparation(actor, "guns", "rangedWeapon", actor.items.find(item => item.name === "Quench Pistol").id);
          await withoutGM(async () => {
            const posted = () => game.messages.size;
            let before = posted();
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: 55, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: preset }, null, "skill");
            assert.isAbove(posted(), before, "the skill test posts its card");

            before = posted();
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ name: "Reflexes", key: "system.aptitudes.ref.value", type: "aptitude", rollvalue: 60, apttype: "ref" }, actor.system, actor, { skipDialog: true, presetOptions: preset }, null, "aptitude");
            assert.isAbove(posted(), before, "the aptitude check posts its card");

            before = posted();
            seedDice([uniformForFace(30, 100)]);
            await RollCheck({ type: "skill", key: "guns", name: "Guns", rollvalue: 60, pooltype: "Vigor" }, actor.system, actor, { skipDialog: true, presetOptions: { ...preset, attackMode: "single" } }, weapon, "rangedWeapon");
            assert.isAbove(posted(), before, "the shot posts its card");
            await waitUntil(() => actor.items.find(item => item.name === "Quench Pistol").system.ammoMin === 9);
          });
        }));
      });
    });
  }, { displayName: "Eclipse Phase: Chat cards" });
}
