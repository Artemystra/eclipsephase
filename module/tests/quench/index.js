import { RollCheck, TaskRollModifier } from "../../rolls/dice.js";
import EPactor from "../../actor/EPactor.js";
import { confirmation } from "../../common/general-sheet-functions.js";
import { _ep25_migrateSubStrainByArchetype, _ep25_migrateKiSubStrain, migrationPre25Needed } from "../../common/migration.js";
import { getStrainFamily, listStrainFamilies, hasStrainFamily } from "../../rolls/strain-families.js";
import { strainSubstrate } from "../../common/morp-functions.js";
import { forceDose, takeDose } from "../../common/doses.js";
import { owningActor } from "../../rolls/pools.js";
import { durationRunOut } from "../../common/time.js";
import { applyTargetedAttack } from "../../rolls/attacks.js";
import { registerChatCardBatch } from "./chat-cards.js";
import { registerHealthBatch } from "./health.js";
import { registerAreasBatch } from "./areas.js";
import { registerRelayBatches } from "./relay.js";
import { registerDronesBatch } from "./drones.js";
import { registerSightBatch } from "./sight.js";
import { VISUAL_FLAG } from "../../item/effect-editor.js";
import { SENSE_KEY, HIDDEN_KEY } from "../../canvas/senses.js";
import { usePoolFromChat } from "../../rolls/pools.js";
import {
  withTempActor,
  withTempItem,
  seedDice,
  restoreDice,
  uniformForFace,
  lastMessage,
  autoConfirm,
  waitUntil,
  suppressDice3d,
  restoreDice3d
} from "./helpers.js";

/**
 * Runs a roll with the 3D dice animation stubbed out, restoring it afterwards even on failure.
 * @param {Function} fn - Called with no arguments; its return value is awaited and passed through
 * @returns {Promise<*>} Whatever fn returned
 */
async function withoutDiceAnimation(fn) {
  suppressDice3d();
  try {
    return await fn();
  } finally {
    restoreDice3d();
  }
}

/**
 * Waits for the createActor hook's own default-morph grant, which Foundry starts but never awaits.
 * @param {Actor} actor - The freshly created actor
 * @returns {Promise<void>} Resolves once the grant has finished
 */
function awaitDefaultMorph(actor) {
  return waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
}

/**
 * The dataset a sheet click would hand RollCheck() for a plain Infiltrate skill check.
 * @param {Actor} actor - The rolling actor, already prepared
 * @returns {Object} The dataset
 */
function infiltrateDataset(actor) {
  return { name: "Infiltrate", key: "infiltrate", type: "skill", rollvalue: actor.system.skillsVig.infiltrate.roll, pooltype: "Vigor" };
}

/**
 * A skipDialog systemOptions object that answers the roll dialog as if nothing was chosen.
 * @param {Object} [overrides] - Fields merged into the preset answer
 * @returns {Object} The systemOptions RollCheck() expects
 */
function skipDialogOptions(overrides = {}) {
  return { skipDialog: true, presetOptions: { rollMode: "public", usePool: "", globalMod: 0, ...overrides } };
}

Hooks.on("quenchReady", quench => {
  registerChatCardBatch(quench);
  registerHealthBatch(quench);
  registerAreasBatch(quench);
  registerRelayBatches(quench);
  registerDronesBatch(quench);
  registerSightBatch(quench);

  quench.registerBatch("eclipsephase.core.actors", context => {
    const { describe, it, assert } = context;

    describe("actor creation", function () {
      it("gives a new character a default morph and ID", async function () {
        await withTempActor({ type: "character" }, async actor => {
          await awaitDefaultMorph(actor);
          assert.isOk(actor.system.activeMorph, "activeMorph should be set");
          assert.isOk(actor.system.activeID, "activeID should be set");
          const morph = actor.items.get(actor.system.activeMorph);
          assert.strictEqual(morph?.type, "morph");
        });
      });

      it("an actor created with activeMorph already set skips the default-morph grant", async function () {
        await withTempActor({ type: "character", system: { activeMorph: "already-set" } }, actor => {
          assert.strictEqual(actor.items.size, 0);
        });
      });

      it("a goon's token is unlinked, with a physical bar and no mental one", async function () {
        await withTempActor({ type: "goon" }, actor => {
          assert.strictEqual(actor.prototypeToken.actorLink, false);
          assert.strictEqual(actor.prototypeToken.bar1.attribute, "health.physical");
          assert.notOk(actor.prototypeToken.bar2?.attribute);
        });
      });

      it("an npc's token is linked and gets no mental health bar, against the manifest default", async function () {
        await withTempActor({ type: "npc" }, actor => {
          assert.strictEqual(actor.prototypeToken.actorLink, true);
          assert.strictEqual(actor.prototypeToken.bar1.attribute, "health.physical");
          assert.notOk(actor.prototypeToken.bar2?.attribute);
        });
      });

      it("a character's token is linked and gets both health bars", async function () {
        await withTempActor({ type: "character" }, actor => {
          assert.strictEqual(actor.prototypeToken.actorLink, true);
          assert.strictEqual(actor.prototypeToken.bar2.attribute, "health.mental");
        });
      });

      it("MANAGED_TYPES guard: a type the system does not manage is left alone", async function () {
        const foreignType = (game.documentTypes?.Actor ?? []).find(type => type !== "base" && !EPactor.MANAGED_TYPES.includes(type));
        if (!foreignType) return this.skip();
        await withTempActor({ type: foreignType }, actor => {
          assert.notStrictEqual(actor.prototypeToken.displayBars, CONST.TOKEN_DISPLAY_MODES.HOVER);
          assert.notOk(actor.getFlag("eclipsephase", "defaultMorphAdded"));
          assert.notOk(actor.system.pools, "the character pipeline should not have run");
        });
      });
    });
  }, { displayName: "Eclipse Phase: Actor creation" });

  quench.registerBatch("eclipsephase.core.rolls", context => {
    const { describe, it, assert } = context;

    describe("RollCheck via the skipDialog test seam", function () {
      it("a preset skill roll creates a message carrying flags.eclipsephase.roll", async function () {
        await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
          seedDice([uniformForFace(42, 100)]);
          try {
            await withoutDiceAnimation(() =>
              RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions(), null, "skill"));
          } finally {
            restoreDice();
          }
          const message = lastMessage();
          assert.exists(message);
          assert.strictEqual(message.flags.eclipsephase.roll.rolledFrom, "skill");
          assert.isDefined(message.flags.eclipsephase.roll.alternatives.originalResult);
          assert.strictEqual(lastMessage().content.includes("42"), true, "the seeded die must be the die that rolled");
        });
      });

      it("a preset globalMod reaches the roll like a dialog answer would", async function () {
        await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
          await withoutDiceAnimation(() =>
            RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions({ globalMod: -10 }), null, "skill"));
          assert.include(lastMessage().content, "-10");
        });
      });

      it("usePool spends the pool named in the preset options", async function () {
        await withTempActor(
          { type: "character", system: { skillsVig: { infiltrate: { value: 40 } }, pools: { vigor: { value: 2 } } } },
          async actor => {
            const before = actor.system.pools.vigor.value;
            await withoutDiceAnimation(() =>
              RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions({ usePool: "pool" }), null, "skill"));
            assert.isBelow(actor.system.pools.vigor.value, before);
          }
        );
      });

      it("a blind rollMode whispers the message and marks it blind", async function () {
        await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
          await withoutDiceAnimation(() =>
            RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions({ rollMode: "blind" }), null, "skill"));
          const message = lastMessage();
          assert.isTrue(message.blind);
          assert.isAbove(message.whisper.length, 0);
        });
      });

      it("a modifier added by an eclipsephase.preRoll hook reaches the result breakdown", async function () {
        const onPreRoll = ctx => ctx.modifiers.push(new TaskRollModifier("ep2e.quench.probeModifier", -5));
        Hooks.on("eclipsephase.preRoll", onPreRoll);
        try {
          await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
            await withoutDiceAnimation(() =>
              RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions(), null, "skill"));
            assert.include(lastMessage().content, "-5");
          });
        } finally {
          Hooks.off("eclipsephase.preRoll", onPreRoll);
        }
      });
    });
  }, { displayName: "Eclipse Phase: Rolls" });

  quench.registerBatch("eclipsephase.core.hooks", context => {
    const { describe, it, assert } = context;

    describe("roll and data-preparation hooks", function () {
      it("fires preRollDialog, preRoll and postRoll in that order", async function () {
        const order = [];
        const names = ["eclipsephase.preRollDialog", "eclipsephase.preRoll", "eclipsephase.postRoll"];
        const handlers = names.map(name => {
          const fn = () => order.push(name);
          Hooks.on(name, fn);
          return [name, fn];
        });
        try {
          await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
            await withoutDiceAnimation(() =>
              RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions(), null, "skill"));
          });
          assert.deepEqual(order, names);
        } finally {
          for (const [name, fn] of handlers) Hooks.off(name, fn);
        }
      });

      it("a preRollDialog handler returning false cancels the roll", async function () {
        const fn = ctx => {
          ctx.cancelReason = "ep2e.quench.probeCancel";
          return false;
        };
        Hooks.on("eclipsephase.preRollDialog", fn);
        try {
          await withTempActor({ type: "character", system: { skillsVig: { infiltrate: { value: 40 } } } }, async actor => {
            const before = game.messages.size;
            await RollCheck(infiltrateDataset(actor), actor.system, actor, skipDialogOptions(), null, "skill");
            assert.strictEqual(game.messages.size, before);
          });
        } finally {
          Hooks.off("eclipsephase.preRollDialog", fn);
        }
      });

      it("autoConfirm resolves a confirmation dialog without a real click", async function () {
        autoConfirm(true);
        try {
          const result = await confirmation("Quench Probe", "Headline", "Copy");
          assert.deepEqual(result, { confirm: true });
        } finally {
          autoConfirm(false);
        }
      });

      it("prepareActorMods/Status/Derived each fire exactly once per prepareData() call", async function () {
        await withTempActor({ type: "character" }, async actor => {
          await awaitDefaultMorph(actor);

          const counts = { mods: 0, status: 0, derived: 0 };
          const onMods = () => counts.mods++;
          const onStatus = () => counts.status++;
          const onDerived = () => counts.derived++;
          Hooks.on("eclipsephase.prepareActorMods", onMods);
          Hooks.on("eclipsephase.prepareActorStatus", onStatus);
          Hooks.on("eclipsephase.prepareActorDerived", onDerived);
          try {
            actor.prepareData();
            assert.strictEqual(counts.mods, 1);
            assert.strictEqual(counts.status, 1);
            assert.strictEqual(counts.derived, 1);
          } finally {
            Hooks.off("eclipsephase.prepareActorMods", onMods);
            Hooks.off("eclipsephase.prepareActorStatus", onStatus);
            Hooks.off("eclipsephase.prepareActorDerived", onDerived);
          }
        });
      });
    });
  }, { displayName: "Eclipse Phase: Hooks" });

  quench.registerBatch("eclipsephase.core.drop", context => {
    const { describe, it, assert } = context;

    describe("creation gating", function () {
      it("allows creating the current traits item type normally", async function () {
        await withTempItem({ type: "traits", name: "Quench Probe Trait" }, item => {
          assert.strictEqual(item.type, "traits");
        });
      });
    });
  }, { displayName: "Eclipse Phase: Creation gating" });

  quench.registerBatch("eclipsephase.core.sheet", context => {
    const { describe, it, assert } = context;

    describe("actor sheet rendering", function () {
      for (const type of ["character", "npc", "goon"]) {
        it(`renders the ${type} sheet without a console error`, async function () {
          await withTempActor({ type }, async actor => {
            const errors = [];
            const original = console.error;
            console.error = (...args) => {
              errors.push(args);
              original(...args);
            };
            try {
              await actor.sheet.render(true);
              await actor.sheet.close();
            } finally {
              console.error = original;
            }
            assert.lengthOf(errors, 0);
          });
        });
      }
    });

    describe("an item's Effects tab", function () {
      it("keeps the rows of what its bearer perceives with in one effect: added, chosen, given details, turned into a hiding and removed", async function () {
        this.timeout(20000);
        await withTempItem({ type: "ware" }, async item => {
          const kept = () => item.effects.find(effect => effect.flags?.eclipsephase?.[VISUAL_FLAG]);
          const changes = () => kept()?.toObject().system.changes.map(change => [change.key, change.value]) ?? [];
          const rows = () => Array.from(item.sheet.element?.querySelectorAll(".visual-row") ?? []);
          const state = () => ({ changes: changes(), rows: rows().length });
          const footnote = () => rows()[0]?.querySelector(".visual-footnote");
          try {
            await item.sheet.render(true);
            await waitUntil(() => item.sheet.element?.querySelector(".visual-add"), 5000);
            assert.lengthOf(rows(), 0, "no rows and no effect to begin with");
            assert.isUndefined(kept());

            item.sheet.element.querySelector(".visual-add").click();
            await waitUntil(() => rows().length === 1 && changes().length === 1, 5000, state);
            assert.deepEqual(changes(), [[`${SENSE_KEY}lowLight`, true]], "the first row is the first of the system's senses");
            assert.isTrue(rows()[0].classList.contains("ep-sheet-grid-3"), "a row is laid out in the columns of the item's sheet");
            assert.strictEqual(rows()[0].querySelector(".visual-type").value, "sense", "and is a sense to begin with");
            assert.lengthOf(item.sheet.element.querySelectorAll(".effect-row"), 0, "the effect that keeps the rows is not listed among the item's own effects");

            const choice = rows()[0].querySelector(".visual-choice");
            choice.value = "radar";
            choice.dispatchEvent(new Event("change", { bubbles: true }));
            await waitUntil(() => changes()[0]?.[0] === `${SENSE_KEY}radar` && rows()[0]?.querySelector(".visual-choice")?.value === "radar", 5000, state);
            assert.isTrue(footnote().classList.contains("visual-footnote-off"), "the system's radar keeps the footnote's place without showing it");

            rows()[0].querySelector(".visual-details").click();
            await waitUntil(() => document.querySelector(".visual-details-form"), 5000);
            const form = document.querySelector(".visual-details-form").closest("form");
            assert.strictEqual(form.elements.range.value, "100", "the details open with the system's values");
            assert.isFalse(form.elements.weakens.disabled, "radar passes walls, so the walls it loses reach after can be set");
            assert.isFalse(form.elements.extra.disabled, "a sight can go on past its range");
            const pills = name => Array.from(form.querySelectorAll(`.visual-${name} .multiselect-pill`), pill => pill.firstChild.textContent);
            assert.deepEqual([pills("highlighted"), pills("needs")], [[game.i18n.localize("ep2e.senses.radar")], []], "radar is highlighted by radar and needs nothing, both shown as pills");
            assert.isTrue(form.querySelector(".visual-bodies").classList.contains("visual-locked"), "bodies do not stop radar, so no kinds of body can be chosen");
            form.elements.range.value = "10";
            form.elements.extra.value = "5";
            form.closest(".application").querySelector('button[data-action="save"]').click();
            await waitUntil(() => changes()[0]?.[1]?.range === 10 && footnote() && !footnote().classList.contains("visual-footnote-off"), 5000, state);
            assert.strictEqual(changes()[0][1].effect, "radar", "a differing radar is kept as radar's effect with its own values");
            assert.deepEqual([changes()[0][1].extra, changes()[0][1].highlightedBy], [5, ["radar"]], "with how far it goes on past its range, and what highlights its user");
            assert.match(rows()[0].querySelector(".visual-choice").selectedOptions[0].textContent, /\*$/, "and its choice is starred");

            item.sheet.element.querySelector(".visual-add").click();
            await waitUntil(() => rows().length === 2 && changes().length === 2, 5000, state);
            const type = rows()[1].querySelector(".visual-type");
            type.value = "hidden";
            type.dispatchEvent(new Event("change", { bubbles: true }));
            await waitUntil(() => changes()[1]?.[0] === `${HIDDEN_KEY}sight` && rows()[1]?.querySelector(".visual-type")?.value === "hidden", 5000, state);
            assert.lengthOf(changes(), 2, "a row turned into a hiding stays one row, and starts with plain sight");
            assert.isNull(rows()[1].querySelector(".visual-details"), "a hiding has no details");
            assert.deepEqual(Array.from(rows()[1].querySelectorAll(".multiselect-pill"), pill => !!pill.querySelector(".multiselect-pill-remove")), [false], "what it hides from shows as a pill, and the only one stays");

            rows()[1].querySelector('.multiselect-option[data-key="radar"]').click();
            await waitUntil(() => changes().length === 3 && rows()[1]?.querySelectorAll(".multiselect-pill-remove").length === 2, 5000, state);
            assert.deepEqual([rows().length, changes()[2][0]], [2, `${HIDDEN_KEY}radar`], "hiding from one more is a pill more in the same row");
            assert.isTrue(rows()[0].querySelector('.visual-type option[value="hidden"]').disabled, "and there is only one such row");
            assert.isUndefined(rows()[1].querySelector(".visual-hidden-pills").dataset.path, "its combobox names no path the sheet would write to the item");
            rows()[1].querySelector('.multiselect-pill-remove[data-key="sight"]').click();
            await waitUntil(() => changes().length === 2 && changes()[1][0] === `${HIDDEN_KEY}radar`, 5000, state);

            rows()[1].querySelector(".visual-delete").click();
            await waitUntil(() => rows().length === 1, 5000, state);
            rows()[0].querySelector(".visual-delete").click();
            await waitUntil(() => rows().length === 0 && !kept(), 5000, state);
            assert.isUndefined(kept(), "the effect goes with its last row");
          } finally {
            await item.sheet.close();
          }
        });
      });
    });
  }, { displayName: "Eclipse Phase: Sheet rendering" });

  quench.registerBatch("eclipsephase.psi.families", context => {
    const { describe, it, assert } = context;

    describe("the strain family the core registers", function () {
      it("offers Psi, with its own table and partial", function () {
        assert.include(listStrainFamilies().map(family => family.id), "psi");
        assert.strictEqual(getStrainFamily("psi").subStrains, CONFIG.eclipsephase.strains);
        assert.isFunction(getStrainFamily("psi").influence);
      });

      it("has Psi's details partial loaded, so the sheet can render it", function () {
        assert.isFunction(Handlebars.partials[getStrainFamily("psi").detailsPartial]);
      });

      it("refuses a family nobody registered instead of treating it as Psi", function () {
        const family = getStrainFamily("quench-nonesuch");
        assert.isTrue(family.missing);
        assert.isTrue(family.substrate({}).blocked);
        assert.strictEqual(family.substrate({}).reasonKey, "ep2e.roll.announce.strainFamilyMissing");
      });

      it("a biological body carries Psi", async function () {
        await withTempActor({ type: "character", name: "Quench Sleeved" }, async actor => {
          await waitUntil(() => actor.getFlag("eclipsephase", "defaultMorphAdded"));
          assert.isFalse(strainSubstrate(actor, "psi").blocked, "a default biological morph must not block Psi");
        });
      });

      it("every localisation key Psi reports really exists", function () {
        const psi = getStrainFamily("psi");
        assert.isTrue(game.i18n.has(psi.mismatchKey));
        assert.isTrue(game.i18n.has(psi.tabLabel));
        assert.isTrue(game.i18n.has("ep2e.roll.announce.strainFamilyMissing"));
      });
    });
  }, { displayName: "Eclipse Phase: Strain families" });

  // Ki belongs to the eclipsephase-ki module. Both states are asserted rather than skipped, so a
  // run reports a real result whether or not the module happens to be installed.
  quench.registerBatch("eclipsephase.ki.moduleAbsent", context => {
    const { describe, it, assert } = context;

    /**
     * Whether the Ki module is installed and switched on in this world.
     * @returns {Boolean} True while the module provides the Ki family
     */
    function kiActive() {
      return game.modules.get("eclipsephase-ki")?.active === true;
    }

    describe("who owns the Ki family", function () {
      it("the core never registers it; only the module does", function () {
        if (kiActive()) {
          assert.isTrue(hasStrainFamily("ki"), "with the module on, Ki has to be registered");
          assert.isUndefined(getStrainFamily("ki").missing);
        } else {
          assert.isFalse(hasStrainFamily("ki"), "without the module, the core must not know Ki");
          assert.isTrue(getStrainFamily("ki").missing);
        }
      });

      it("its data path and partial come from the module, never from the core", function () {
        const family = getStrainFamily("ki");
        if (kiActive()) {
          assert.strictEqual(family.dataPath, "flags.eclipsephase-ki.subStrain");
          assert.include(family.detailsPartial, "modules/eclipsephase-ki/");
          assert.isFunction(Handlebars.partials[family.detailsPartial]);
        } else {
          assert.strictEqual(family.dataPath, "");
          assert.strictEqual(family.detailsPartial, "");
        }
      });

      it("the Ki sub-strain table is on CONFIG only while the module provides it", function () {
        if (kiActive()) {
          assert.isOk(CONFIG.eclipsephase.kiStrains, "the module has to contribute its table");
          assert.strictEqual(getStrainFamily("ki").subStrains, CONFIG.eclipsephase.kiStrains);
        } else {
          assert.isUndefined(CONFIG.eclipsephase.kiStrains, "the core must not keep a Ki table");
          assert.deepEqual(getStrainFamily("ki").subStrains, {});
        }
      });
    });

    describe("a Ki sleight the core cannot resolve", function () {
      it("is refused outright rather than falling back to Psi", function () {
        const bodiless = { system: {}, items: { some: () => false, get: () => null } };
        const substrate = strainSubstrate(bodiless, "quench-unregistered-family");

        assert.isTrue(substrate.blocked, "an unregistered family must never roll");
        assert.strictEqual(substrate.reasonKey, "ep2e.roll.announce.strainFamilyMissing");
        assert.notInclude(substrate.reasonKey, "psi", "the message must not be Psi's");
      });

      it("says so in a message the world can actually show", function () {
        assert.isTrue(game.i18n.has("ep2e.roll.announce.strainFamilyMissing"));
        assert.isTrue(game.i18n.has("ep2e.psi.moduleMissing.headline"));
        assert.isTrue(game.i18n.has("ep2e.psi.moduleMissing.copy"));
      });
    });
  }, { displayName: "Eclipse Phase: Ki without its module" });

  // Read through the registry's dataPath, never through getFlag: a flag scope whose module is not
  // active throws, and the Ki module does not exist yet. The migration writes the same way.
  quench.registerBatch("eclipsephase.ki.migration", context => {
    const { describe, it, assert } = context;

    const KI_STRAINS = ["crucible", "redline", "signal", "ruin", "colony"];
    const KI_SUBSTRAIN_PATH = "flags.eclipsephase-ki.subStrain";

    describe("moving a Ki character's sub-strain choices into the module's flags", function () {
      it("writes the flags, clears the system keys and keeps the values", async function () {
        const stored = { influence2: { label: "label2", description: "quenchChoice" } };
        await withTempActor({
          type: "character",
          name: "Quench Ki Migrant",
          system: { subStrain: { label: "crucible", byArchetype: { crucible: stored } } }
        }, async actor => {
          const update = _ep25_migrateKiSubStrain(actor);
          assert.isNotNull(update, "the fixture has to look like an unmigrated character");
          await actor.update(update);

          const moved = foundry.utils.getProperty(actor, KI_SUBSTRAIN_PATH);
          assert.strictEqual(moved.crucible.influence2.description, "quenchChoice", "the choice has to survive the move");
          assert.notOk(actor._source.system.subStrain.byArchetype.crucible?.influence2, "the system copy has to be gone");
          assert.strictEqual(actor.system.subStrain.label, "crucible", "the chosen sub-strain itself stays in the core");
        });
      });

      it("a second run has nothing left to do", async function () {
        await withTempActor({
          type: "character",
          name: "Quench Ki Migrated",
          system: { subStrain: { label: "ruin", byArchetype: { ruin: { influence2: { label: "l", description: "d" } } } } }
        }, async actor => {
          await actor.update(_ep25_migrateKiSubStrain(actor));
          assert.isNull(_ep25_migrateKiSubStrain(actor), "an already migrated actor must not be written to again");
        });
      });

      it("a Psi character is left entirely alone", async function () {
        await withTempActor({
          type: "character",
          name: "Quench Psi Untouched",
          system: { subStrain: { label: "architect", byArchetype: { architect: { influence2: { label: "l", description: "psiChoice" } } } } }
        }, async actor => {
          assert.isNull(_ep25_migrateKiSubStrain(actor));
          assert.strictEqual(actor.system.subStrain.byArchetype.architect.influence2.description, "psiChoice");
          assert.isUndefined(foundry.utils.getProperty(actor, KI_SUBSTRAIN_PATH));
        });
      });
    });

    describe("whether this world is asked to migrate at all", function () {
      it("says no while no actor carries Ki data in system data", function () {
        assert.isFalse(migrationPre25Needed(), "a world without unmigrated Ki characters must not be prompted");
      });

      it("says yes as soon as one does", async function () {
        await withTempActor({
          type: "character",
          name: "Quench Ki Unmigrated",
          system: { subStrain: { label: "signal", byArchetype: { signal: { influence2: { label: "l", description: "d" } } } } }
        }, async () => {
          assert.isTrue(migrationPre25Needed());
        });
      });
    });

    describe("where each family's choices are read from", function () {
      it("Psi reads from system data; the Ki half is the module's to declare", function () {
        assert.strictEqual(getStrainFamily("psi").dataPath, "system.subStrain.byArchetype");
      });

      it("the core schema keeps the Ki keys only as empty stubs", function () {
        for (const strain of KI_STRAINS) {
          assert.deepEqual(game.model.Actor.character.subStrain.byArchetype[strain], {}, `${strain} should be a stub`);
        }
        assert.isOk(game.model.Actor.character.subStrain.byArchetype.architect.influence2, "Psi keeps its full schema");
      });
    });
  }, { displayName: "Eclipse Phase: Ki sub-strain migration" });

  quench.registerBatch("eclipsephase.core.migration", context => {
    const { describe, it, assert } = context;

    describe("the 2.3 per-archetype sub-strain migration", function () {
      it("deletes the flat fields for real, with no legacy key left to warn about", async function () {
        const legacy = { label: "Two", description: "second" };
        await withTempActor({
          type: "character",
          name: "Quench Sub-strain",
          system: { subStrain: { label: "architect", influence2: legacy } }
        }, async actor => {
          assert.isDefined(actor._source.system.subStrain.influence2, "the fixture has to carry the pre-2.3 key");

          const mode = CONFIG.compatibility.mode;
          CONFIG.compatibility.mode = CONST.COMPATIBILITY_MODES.FAILURE;
          try {
            await actor.update(_ep25_migrateSubStrainByArchetype(actor));
          } finally {
            CONFIG.compatibility.mode = mode;
          }

          assert.notProperty(actor._source.system.subStrain, "influence2", "the server has to return the deletion in its diff");
          assert.deepEqual(actor._source.system.subStrain.byArchetype.architect.influence2, legacy);
          assert.isNull(_ep25_migrateSubStrainByArchetype(actor), "a second run has nothing left to do");
        });
      });
    });
  }, { displayName: "Eclipse Phase: Migrations" });

  quench.registerBatch("eclipsephase.drugs.forcedDose", context => {
    const { describe, it, assert } = context;

    const KICK = {
      name: "Quench Kick", type: "drug",
      system: { active: true, drugType: "biochem", injection: true, quantity: 1, usagesUsed: 0, usagesMax: 5, duration: { value: 8, units: "hours" } }
    };
    const ATTACKER = { type: "character", system: { skillsVig: { melee: { value: 40 } }, pools: { vigor: { value: 2 } } }, items: [KICK] };
    const TARGET = { type: "character", name: "Quench Target" };

    /**
     * The cards posted since a given point in the chat log, apart from the attack card itself.
     * @param {Set<String>} before - Message ids that existed before the test
     * @param {ChatMessage} attack - The attack card
     * @returns {ChatMessage[]} The cards
     */
    function otherNewCards(before, attack) {
      return game.messages.contents.filter(message => !before.has(message.id) && message.id !== attack.id);
    }

    /**
     * Forces a dose with the percentile die landing on a given face, answering the dialog with
     * nothing ticked, and cleans up every message the test posted.
     * @param {Number} face - The face the d100 shows
     * @param {Function} fn - Called with the attacker, the drug, the attack card and the ids from before
     * @returns {Promise<void>} Resolves once fn has run and the chat is tidied
     */
    async function attackWithFace(face, fn) {
      const before = new Set(game.messages.contents.map(message => message.id));
      try {
        await withTempActor(ATTACKER, async actor => {
          await awaitDefaultMorph(actor);
          const drug = actor.items.find(item => item.name === KICK.name);
          seedDice([uniformForFace(face, 100)]);
          try {
            await withoutDiceAnimation(() => forceDose(actor, drug, skipDialogOptions()));
          } finally {
            restoreDice();
          }
          const attack = game.messages.contents.filter(message => message.getFlag("eclipsephase", "roll")?.targetedAttack).at(-1);
          await fn(actor, drug, attack, before);
        });
      } finally {
        const posted = game.messages.contents.filter(message => !before.has(message.id)).map(message => message.id);
        if (posted.length) await ChatMessage.deleteDocuments(posted);
      }
    }

    /**
     * Spends a pool point from the attack card's pool button, the way a click on the card does.
     * @param {ChatMessage} attack - The attack's chat card
     * @returns {Promise<void>} Resolves once the spend has run
     */
    async function spendPoolOn(attack) {
      const row = document.createElement("li");
      row.dataset.messageId = attack.id;
      const button = document.createElement("button");
      button.dataset.usepool = "pool";
      row.append(button);
      await usePoolFromChat({ currentTarget: button });
    }

    describe("forcing a dose on an unwilling target", function () {
      it("a hit rolled without targets offers no target button, and the dose stays in the pack", async function () {
        await attackWithFace(5, async (actor, drug, attack) => {
          assert.notInclude(attack.content, "targetedAttack");
          assert.isFalse(attack.getFlag("eclipsephase", "roll").targetedAttack.delivered);
          assert.strictEqual(drug.system.usagesUsed, 0);
        });
      });

      it("picking the target spends the dose and posts the defence card", async function () {
        await attackWithFace(5, async (actor, drug, attack, before) => {
          await withTempActor(TARGET, async target => {
            await applyTargetedAttack(attack, { pick: async () => [{ actor: target }], confirm: async () => true });
            const defence = game.messages.contents.filter(message => !before.has(message.id) && message.getFlag("eclipsephase", "attackDefence"));
            assert.strictEqual(defence.length, 1);
            assert.strictEqual(drug.system.usagesUsed, 1);
            assert.isTrue(attack.getFlag("eclipsephase", "roll").targetedAttack.delivered);
          });
        });
      });

      it("a miss offers no target button", async function () {
        await attackWithFace(95, async (actor, drug, attack, before) => {
          await new Promise(resolve => setTimeout(resolve, 300));
          assert.notInclude(attack.content, "targetedAttack");
          assert.strictEqual(otherNewCards(before, attack).length, 0);
        });
      });

      it("a miss a pool spend turns into a hit stays one card, still without a target button when rolled without targets", async function () {
        await attackWithFace(91, async (actor, drug, attack, before) => {
          await spendPoolOn(attack);
          await waitUntil(() => game.messages.get(attack.id).content.includes("ep-pool-spent"));
          assert.notInclude(game.messages.get(attack.id).content, "targetedAttack");
          assert.strictEqual(otherNewCards(before, attack).length, 0);
          assert.strictEqual(drug.system.usagesUsed, 0);
        });
      });

      it("a pool spend on an attack that already hit offers nothing a second time", async function () {
        await attackWithFace(5, async (actor, drug, attack, before) => {
          await spendPoolOn(attack);
          await new Promise(resolve => setTimeout(resolve, 300));
          assert.strictEqual(otherNewCards(before, attack).length, 0);
        });
      });
    });
  }, { displayName: "Eclipse Phase: Forced doses" });

  quench.registerBatch("eclipsephase.drugs.overTimeTokens", context => {
    const { describe, it, assert } = context;

    const POISON = {
      name: "Quench Poison", type: "drug",
      system: {
        active: true, drugType: "", category: "toxin", injection: true, quantity: 1, usagesUsed: 0, usagesMax: 5,
        duration: { value: 1, units: "minutes" },
        overTime: { damage: { d10: 0, d6: 1, bonus: 0 }, interval: "turn", ticks: null, modifier: 0, incapacitates: false }
      }
    };

    /**
     * The running dose of the test poison on an actor.
     * @param {Actor} actor - The actor
     * @returns {ActiveEffect|undefined} The dose
     */
    function poisonOn(actor) {
      return actor?.effects?.find(effect => effect.getFlag("eclipsephase", "dose")?.name === POISON.name);
    }

    /**
     * The ticks a dose has dealt so far.
     * @param {ActiveEffect} effect - The dose
     * @returns {Number|null} Ticks, or null without a dose
     */
    function ticksOf(effect) {
      return effect ? Number(effect.getFlag("eclipsephase", "dose")?.overTimeState?.ticks ?? 0) : null;
    }

    /**
     * Places a token of a fresh actor on the viewed scene, doses the token's actor with a poison that
     * deals 1d6 every action turn for a minute, jumps the clock two minutes, and records the ticks
     * the dose had dealt when it was deleted. Puts the clock back and removes everything it made.
     * @param {Boolean} linked - Whether the token is linked to its actor
     * @returns {Promise<Object>} What was seen: the dose taken, ticks at onset and at deletion, and
     *   the expiry hook's view
     */
    async function poisonedThenSkipped(linked) {
      const before = new Set(game.messages.contents.map(message => message.id));
      const seen = { taken: false, ticksAtOnset: null, ticksAtDeletion: null, deleted: false, expiry: [], clock: null };
      const onExpire = Hooks.on("updateActiveEffect", (effect, changes) => {
        if (foundry.utils.getProperty(changes ?? {}, "duration.expired") !== true) return;
        seen.expiry.push({ parent: effect.parent?.documentName, parentIsToken: effect.parent?.isToken ?? null, owner: owningActor(effect)?.uuid ?? null, runOut: durationRunOut(effect), ticks: ticksOf(effect) });
      });
      const onDelete = Hooks.on("deleteActiveEffect", effect => {
        if (effect.getFlag("eclipsephase", "dose")?.name !== POISON.name) return;
        seen.deleted = true;
        seen.ticksAtDeletion = ticksOf(effect);
      });
      let token = null;
      suppressDice3d();
      try {
        await withTempActor({ type: "character", name: "Quench Threat", prototypeToken: { actorLink: linked }, items: [POISON] }, async actor => {
          await awaitDefaultMorph(actor);
          const data = (await actor.getTokenDocument({ x: 0, y: 0 })).toObject();
          [token] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
          await takeDose(token.actor, token.actor.items.find(item => item.name === POISON.name));
          seen.taken = !!poisonOn(token.actor);
          await waitUntil(() => ticksOf(poisonOn(token.actor)) >= 1, 3000).catch(() => {});
          seen.ticksAtOnset = ticksOf(poisonOn(token.actor));
          seen.clock = { before: game.time.worldTime, combat: !!game.combat?.started, paused: game.paused === true };
          await game.time.advance(120);
          seen.clock.after = game.time.worldTime;
          await waitUntil(() => seen.deleted, 8000).catch(() => {});
          const left = poisonOn(token.actor);
          if (left) seen.after = { ticks: ticksOf(left), start: left.start?.time ?? null, units: left.duration?.units, value: left.duration?.value, remaining: left.duration?.remaining, expired: left.duration?.expired === true, isTemporary: left.isTemporary, gm: game.users.activeGM?.isSelf === true, inRegistry: Array.from(ActiveEffect.registry ?? []).includes(left), expiry: left.duration?.expiry ?? null };
          await new Promise(resolve => setTimeout(resolve, 300));
        });
      } finally {
        restoreDice3d();
        Hooks.off("updateActiveEffect", onExpire);
        Hooks.off("deleteActiveEffect", onDelete);
        if (token && canvas.scene.tokens.get(token.id)) await token.delete();
        await game.time.advance(-120);
        const posted = game.messages.contents.filter(message => !before.has(message.id)).map(message => message.id);
        if (posted.length) await ChatMessage.deleteDocuments(posted);
      }
      return seen;
    }

    describe("effects over time on a token when the clock jumps past the dose's end", function () {
      it("a linked token's dose has dealt all 20 ticks when it goes", async function () {
        this.timeout(30000);
        if (!canvas.scene) this.skip();
        const seen = await poisonedThenSkipped(true);
        assert.strictEqual(seen.ticksAtDeletion, 20, JSON.stringify(seen));
      });

      it("an unlinked token's dose has dealt all 20 ticks when it goes", async function () {
        this.timeout(30000);
        if (!canvas.scene) this.skip();
        const seen = await poisonedThenSkipped(false);
        assert.strictEqual(seen.ticksAtDeletion, 20, JSON.stringify(seen));
      });
    });
  }, { displayName: "Eclipse Phase: Effects over time on tokens" });
});
