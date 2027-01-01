# Extending Eclipse Phase 2e

This system exposes hooks, registries and a small API object so a Foundry module can add
content and rules without patching the system's own files. Everything documented here is
read directly from the current code — if a hook or function listed below stops matching the
source, this file is out of date and should be fixed alongside the code change.

## `game.eclipsephase`

Set in the system's `init` hook and available to every module by the time `ready` fires:

```js
game.eclipsephase = {
  EPactor,               // the Actor document class
  EPitem,                // the Item document class
  rollItemMacro,         // builds a hotbar macro for an item
  rollWeaponMacro,       // builds a hotbar macro for a weapon roll
  version,               // game.system.version, e.g. "2.5"
  api: { rolls, actors, ui, chat, migration, registry, drugs }
};
```

`EPactor`, `EPitem`, `rollItemMacro` and `rollWeaponMacro` predate the extension API and are
what the system's own generated hotbar macros call - do not remove them when reworking `init`.

### `version`

`game.eclipsephase.version` mirrors `system.json`'s `version`. Compare it with
`foundry.utils.isNewerVersion()` against the minimum your module needs, and refuse to load with
`ui.notifications.error()` if it is too old.

### `api`

Everything under `api` is a re-export of an existing system function - nothing was moved, so the
same function is reachable both through `api` and through its original module path. Anything
listed here is considered stable for a module to depend on.

```js
api.rolls   // RollCheck, rollChecksSideBySide, rollToChat, TaskRoll, TaskRollModifier, rollCalc, usePoolFromChat,
            // prepareRecipients, gmList, inheritChatVisibility, damageValueCalc,
            // applySuccessTierBonus, rollScope
api.actors  // bodyBindingKey, bodyHasWareMarker, chainHasWareMarker, bodyNervousSystem,
            // sleevedNervousSystem, CYBERBRAIN_MARKER, targetKinds, transferItemBetweenActors,
            // mergeOrCreateItem, requestGMItemTransfer, tempEffectCreation, tempEffectDeletion,
            // getBodyBindingInfo, resolveBodyForItem, applyStandardEnhancements, applyFrame,
            // STASH, locationOf, isUsable, itemsOn, moveItem
api.ui      // confirmation, selectBody, moreInfo, systemMessage, addWindowControls,
            // addDragSupport, addMinimizeSupport, registerCommonHandlers,
            // itemTypeFilterPills, slideToggleVisibility, selectFromSearchableList,
            // tokenAt, pickTokensOnCanvas, drawTargetMarker, selectedTokenActor,
            // pickActorFromList
api.chat    // readRollContext(element), registerCard, renderCard, updateCard
api.migration // createProgressDialog(title), forEachActor(fn, options), forEachItem(fn, options),
              // postNotice(actor, key, data)
api.drugs     // takeDose, offerDose, forceDose, activeDoseFor, doseSubstrate, doseEffectData,
              // chemicalPayload, chooseDrugForm, needsVectorChoice, drugVector, isAmmoPack,
              // runningDoses, drugBlockingPsi, drugPsiPenalties
api.attacks   // registerAttackEffect, applyTargetedAttack, postDefenceCards, rollDefence,
              // defenceOutcome, chemicalDoses, followUpVisibility, yieldDefence,
              // unsuitableTarget, detonateArmed, defuseArmed
api.socket    // isActiveGM, isActingTab, madeHere, relayToActiveGM, registerSocketActions,
              // runOrRelay
```

`api.socket` (3.0) decides which client acts. A second tab in the same browser shares its user's
login but is a client of its own, so it gets every hook and every socket message a second time. Of a
user's tabs in one browser, one acts - picked with the browser's Web Locks, which need https or
localhost; without them every tab acts, as before 3.0.

- `isActiveGM()` is true on the active GM's acting tab only: use it, not `game.user.isActiveGM` or
  `game.users.activeGM.isSelf`, for what exactly one client in the world may do.
- `isActingTab()` is true on the one tab of its user that acts.
- `madeHere(userId, options)` is true on the tab that made a change, for a document hook that
  follows up on the user's own changes: `Hooks.on("updateActor", (actor, changes, options, userId) => { if (!api.socket.madeHere(userId, options)) return; ... })`.
  The system marks every change to an actor, item, effect or chat message with the tab that made
  it (`options.eclipsephaseTab`); a change without a mark counts as the acting tab's.
- `registerSocketActions(handlers, { gmOnly })` listens on the system's socket; by default only
  `isActiveGM()` answers. `relayToActiveGM(action, payload)` asks it, and
  `runOrRelay(message, action, run)` changes a chat card where this client may and asks otherwise.

Carried items (3.0): a player character carries its armour, weapons, gear, drugs, ammunition and
grenades on one of its bodies or keeps them in the Stash, which has no place of its own. NPCs and goons
carry everything on their one body.

- `system.boundTo` of those items holds the body's item id or `api.actors.STASH` (`"stash"`).
  `api.actors.locationOf(actor, item)` reads it: a body id or `STASH` for a character's carried
  item - an item with no body, or whose body is gone, lies in the Stash; programs and digital gear
  always do - and `null` for an NPC, a goon or an item that is not carried. A character's sleeved
  morph counts as a body even where its item is missing.
- A character can use an item only while it lies on the morph it is sleeved in:
  `api.actors.isUsable(actor, item)`, always true for NPCs and goons. `system.active` of a carried
  item is derived from that in `prepareData` and read only. Set the place, not `active`.
- An item's ActiveEffects help only the body it lies on, and only the one the ego is sleeved in.
- `api.actors.itemsOn(actor, place)` lists a character's carried items in one place;
  `api.actors.moveItem(actor, itemId, place, { quantity })` moves an item or part of its stack there,
  joining a stack already there; of a drug the open pack moves first.
- A carried item created on a character without a body of its own goes into the Stash.
  `resolveBodyForItem(actor, key, { allowStash: true })` offers the Stash first and resolves
  `{ boundTo: STASH, chosenBody: null }` when it is picked.
- `transferItemBetweenActors({ sourceActor, targetActor, item, quantity, boundToOverride, giverId })`
  puts an item a character gets from another character, an NPC or a goon onto its sleeved morph
  (programs into the Stash) unless `boundToOverride` says otherwise, and has the character's non-GM
  owners other than `giverId` told on their screens. From any other actor - a shop - it lands as
  before, in the Stash, and nobody is told; a morph or vehicle from there gets its standard ware and
  Frame at once (3.0.5), so `applyStandardEnhancements` and `applyFrame` called on it again add nothing.
  `mergeOrCreateItem` joins a character's stacks only in the
  same place.
- The world setting `equipAnnouncements` lists the kinds of item whose taking out of the Stash is
  announced in the chat: the carried types, with `weapons` for ranged and melee weapons together.

Bodies out as drones, and jamming (3.0):

- A character's sheet is always its own body. `system.activeJam` and the flag `jamHealthBackup` are
  no longer written or read: jamming never turns the character into the jammed body.
- A vehicle sent out, or any body jammed, is an NPC of its own. It carries
  `flags.eclipsephase.drone` with `owner` (the character's uuid), `vehicle` (the body item's id on
  the character), `body` (its copy's id on the NPC), `items` (the original's id per copied item) and
  `temporary` (out only for the length of a jam). The body item on the character carries
  `flags.eclipsephase.deployed`, the NPC's id, until the drone is recalled.
- While an ego jams a drone, the character carries `flags.eclipsephase.jammedDrone` (the NPC's id)
  and the NPC `flags.eclipsephase.droneJam`. The NPC's prepared data then holds the ego's
  aptitudes, skills, Ego Flex, stress and trauma and feels the effects of its ego traits; none of it
  is stored on the NPC, and stress or trauma written to the NPC lands on the character (3.0.5). It rolls at -10 unless `system.additionalSystems.jamming.ignorePenalty` is set, the
  character's own rolls are at -30 meanwhile. Ego Flex is one pool for both: `droneJam` holds what
  is left of the drone's own Flex (`droneFlex`), of the character's own body's (`ownFlex`) and of
  the ego's (`egoFlex`), and each sheet's Flex pool shows its body's share plus the ego's.
- The jam ends when either body is incapacitated, unconscious or dead (3.0.5: incapacitated too). A
  drone whose NPC is deleted by hand counts as recalled; when its owner is deleted it stays as an
  ordinary NPC, without the two flags.
- A body nobody acts in keeps its damage on its item, in `flags.eclipsephase.bodyDamage` (`value`,
  `wounds`), and of its conditions only Dead, in `flags.eclipsephase.bodyConditions` (effect data). They are back on the actor when the ego sleeves into it, or on the drone when it
  goes out.
- A strain family's `substrate` still returns `jamBlocked`; the core Psi family always answers
  `false` now, as the ego's own brain stays on its sheet while it jams.

`api.drugs` is described in "Drugs and doses" below.

`api.ui.pickTokensOnCanvas({ icon, color, markColor, multi, max, within, refuse, marker, measure, aimFrom })` lets
the user pick targets on the canvas. A click marks a token, another click on it unmarks it, a
right-click confirms; Escape, or a right-click with nothing marked, cancels. Open sheets are
minimised while the user picks and come back afterwards. It resolves to the marked tokens in the
order they were marked, or `null`.

- `icon` is a Font Awesome class, e.g. `"fa-syringe"`, or one of the system's own shapes,
  `"ep-slash"` (melee) or `"ep-lightning"` (psi), drawn as the cursor and as the marks.
  Without it both are a crosshair. The system's own colours are a blue cursor and red marks,
  both with a white border; `color` and `markColor` (CSS hex values) change them.
- `multi: true` picks up to `max` targets: the text under the cursor counts down, and a click past
  `max` is refused with a notice. `max: Infinity` takes any number, and the text counts what is
  marked. Without `multi` one target is picked: the text says whether it is chosen, and a click on
  another token moves the mark over to it.
- `within` (in scene units, edge to edge) refuses a further token farther than that from every
  token already marked, with a notice - a burst at targets within a meter of each other is
  `within: 1`.
- `refuse(token)` returns a notice for a token that may not be picked, or nothing; the notice is
  shown and the token stays unmarked.
- `marker(token, point, { icon, color })` draws the mark and returns what removes it. The default,
  `drawTargetMarker`, draws the cursor's shape in `markColor` with a white border where the token
  was clicked.
- `aimFrom` (2.9) draws an animated line from that token to the cursor without measuring: a blade's
  arc with `"ep-slash"`, a wavering mass with `"ep-lightning"`, otherwise a laser.
- `measure: { from, describe(distance, token) }` (2.8.5) draws that line from the token `from` and
  shows under the count what `describe` returns for the distance, in scene units edge to
  edge - to the token under the cursor (passed as `token`), else to the cursor itself. The system's
  ranged attacks and psi-gamma sleights measure this way from the attacker's token
  (`api.ui.attackerToken(actor)`).

Areas (2.8.5) - a blast's circle, a cone - are Foundry Regions, so they stay in the scene for
everyone to see:

- `api.ui.placeArea({ kind, radius, angle, width, from, color, name })` lets the user place one at the
  cursor with the core's Region placement. A `"circle"` follows the cursor and snaps to the grid
  unless Shift is held; a `"cone"` keeps its tip on the token `from` and turns towards the cursor -
  given a `width`, its length follows the cursor too and its angle keeps the far end that wide.
  `radius` is in scene units. It resolves to `{ kind, origin, radius, angle, rotation, polygon }`,
  or `null` when cancelled; nothing is created yet.
- `api.ui.areaPolygon(origin, { radius, angle, rotation })` is the part of a circle or cone walls do
  not cut off, seen from its centre or tip; `api.ui.tokensInArea(polygon, tokens)` the tokens whose
  centre or an inset corner lies in it.
- `api.ui.createShadowedArea(area, { name, flags, behaviors, spent, exclude })` leaves an area whole
  in the scene, one colour at every spot: the part walls do not cover in red, the part behind walls
  in yellow, so the GM can still rule that a thin wall or a window lets it through - or, with
  `spent`, all of it in grey. On a square or hex grid the parts are whole cells, by their centres
  (`api.ui.areaSquares` lists them, `api.ui.squareShapes` joins squares into rectangles), and each
  part's flag names its `cells`; `exclude` leaves cells (`"i,j"`) out. Every part
  carries the behaviors; their area flag's `part` is `"open"`, `"shadow"` or `"spent"`.
- `api.ui.createAreaRegion(area, { color, name, flags })` leaves the wall-cut area in the scene as a
  Region whose `flags.eclipsephase.area` holds `kind`, `origin`, `radius` and your `flags`;
  `api.ui.clearAreas(match, scene)` removes the areas `match(areaFlag)` accepts. Users who may not
  create or delete Regions have the active GM do it.
- `api.ui.scatterPoint(origin, angle, distance, collide, backoff)` is where something flying from
  `origin` (radians, pixels) comes down: the full distance, or `backoff` pixels short of the first
  wall `collide(from, to)` reports - by default `api.ui.wallBetween`, the first movement-blocking wall.

`selectedTokenActor()` is the actor of the user's selected token, and
`pickActorFromList(actors, header, copy)` asks for one actor from a list the user can filter by
typing.

`api.rolls.RollCheck` runs the full task-roll pipeline (dialog, pool spend, chat card) and is
what a custom roll source hooks into via `eclipsephase.preRollDialog`/`preRoll`/`postRoll` below.
A dataset may carry `visibility: { whisper, blind }`, which then decides who sees the roll card
instead of the dialog's roll mode - the system's defence rolls are seen as their attack was this
way.
`api.rolls.rollChecksSideBySide(checks, { title, shared, systemOptions })` (3.0) asks for several
checks in one dialog: each check - `{ dataset, actorModel, actorWhole, rolledFrom, weaponSelected,
heading }`, as `RollCheck` takes them - gets a column that is the roll dialog it would open alone,
without its own roll mode. Below the columns sit one roll mode for all of them and whatever the caller
adds as `shared: { content, read(root) }` (HTML, and a function reading its fields); `shared.noBlind`
leaves blind out. Each check is then rolled with its column's values and the shared roll mode, one
after the other; what `read` returned is among each roll's options (3.0.5). It resolves to `{ results, rollMode, shared }` - `results` holding what `RollCheck`
would return for each check, `shared` what `read` returned - or to `null` when cancelled or refused.
The system's resleeving asks its Integration and Stress Tests this way.
`api.chat.readRollContext(element)` takes any element inside a chat card (typically the button a
listener fired on) and returns the roll context described in "Chat message context" below,
falling back to the card's legacy `data-*` attributes for cards created before this existed.

`api.migration` lets a module run its own data updates the same way the system's own migrations
do:

```js
await api.migration.forEachActor(async actor => {
  // update actor
}, { label: "My Module Migration", filter: actor => actor.type === "character" });

await api.migration.forEachItem(async item => {
  // update item
}, { includeCompendiums: true });

await api.migration.postNotice(actor, "my-module.migrationNotice", { count: 3 });
```

Both iterators show a cancellable progress dialog, isolate one document's error from the rest (it
is logged and collected, not thrown), and resolve to
`{ completed, total, cancelled, errors }`. `forEachActor` covers every world actor.
`forEachItem` covers world items and every actor's embedded items by default, and world item
compendiums as well when `includeCompendiums` is `true`. `postNotice` whispers a localized chat
message to an actor's non-GM owners and does nothing when it has none - the pattern the system's
own migrations use for a one-time "your data changed" notice.

## `eclipsephase.ready`

Fired once, after `game.eclipsephase` (including `api`) is fully assembled:

```js
Hooks.once("eclipsephase.ready", (ep) => {
  // ep === game.eclipsephase
});
```

Register your module against the system from this hook rather than from Foundry's own `ready`,
so you don't race the system's own `init`/`ready` setup.

## Hooks

All of the following are custom hooks this system fires with `Hooks.callAll`, except
`eclipsephase.preRollDialog`, which uses `Hooks.call` and can be cancelled by returning `false`
from a listener.

| Hook | Fires | Arguments | Purpose |
|---|---|---|---|
| `eclipsephase.preRollDialog` | In `RollCheck()`, right after the roll is defined, before the options dialog opens | `rollContext` (mutable; set `rollContext.cancelReason` to a loc key before returning `false`) | Cancel a roll before its dialog opens |
| `eclipsephase.preRoll` | In `RollCheck()`, right before the roll is performed | `rollContext` with `dataset`, `actor`, `actorModel`, `rolledFrom`, `rollType`, `options`, `task`, `pool`, `modifiers` (array to push into), `itemData`, `flags`, `weapon` (what `weaponPreparation` returned for a weapon attack, or `null`) | Add a `TaskRollModifier` (or `{text, value, comment}`) to `modifiers`, or contribute data via `itemData`/`flags`. When the player spent a pool point on "Ignore All Modifiers", `ignoresModifiers` is `true` and everything in `modifiers` is dropped, as the system's own modifiers are |
| `eclipsephase.postRoll` | In `RollCheck()`, after the chat card was created | `rollContext` with `outputData`, `message` (the created `ChatMessage`, or `null`), `blind`, `rollMode` | React to a completed roll |
| `eclipsephase.poolResult` | In `usePoolFromChat()`, after a pool spend from a roll card was applied and the card redrawn | `{ context, actor, rolledFrom, newResult, blind, recipientList }` | React to a pool-rescue outcome (e.g. complete a purchase) |
| `eclipsephase.prepareActorMods` | In `EPactor.prepareData()`, right after `mods`/`currentStatus` are reset | `(actorWhole, actorModel)` | Contribute to `actorModel.mods` before derived values are computed |
| `eclipsephase.prepareActorStatus` | In `EPactor.prepareData()`, before the status-sidebar modifiers are summed | `(actorWhole, actorModel)` | Push `{label, modifier, flag}` onto `actorModel.currentStatus.specialModifiers`; it counts on physical and mental actions alike |
| `eclipsephase.prepareActorDerived` | In `EPactor.prepareData()`, as its last statement | `(actorWhole, actorModel)` | Override fully-derived fields |
| `eclipsephase.prepareItemData` | In `EPitem.prepareData()`, as its last statement | `(item, itemModel)` | Override fully-derived item fields |
| `eclipsephase.effectSuppression` | In `effects.js`, while deciding whether an ActiveEffect is suppressed | `(item, actor, result)` - set `result.suppressed` | Add a suppression rule for a module's own item types |
| `eclipsephase.prepareActorSheetContext` | In `EPactorSheet._prepareContext()`, as its last statement | `(sheet, context)` | Add to the sheet's render context |
| `eclipsephase.effectDurations` | In `EPactor.onUpdateEffectDurations()`, whenever a tracked effect's remaining duration changed | `(actorWhole, effects, event, context)` | React to a timed effect running down or expiring |
| `eclipsephase.weaponLoaded` | In the reload handler, right before a weapon's new load is written | `{ actor, weapon, ammo, ammoType, update }` - mutate `update` | Keep something about the load on the weapon, as the system keeps a chemical weapon's dose |
| `eclipsephase.postRest` | In the rest handler, right before the actor update is written | `(actorWhole, restType, updates)` - mutate `updates` | Add fields to a rest's update payload |
| `eclipsephase.ready` | In the system's own `ready` hook | `(game.eclipsephase)` | Register a module once the API is in place |

Only `character`, `npc` and `goon` actors run through this pipeline (`EPactor.MANAGED_TYPES`);
an actor type your module contributes via a module sub-type (see below) is left untouched by
`EPactor.prepareData()`.

An effect changes every test through `system.mods.globalMod`, every physical action through
`system.mods.physicalMod` and every mental action through `system.mods.mentalMod` (2.9). A test by
Reflexes or Somatics and every attack is physical, every other test mental (Core p.34);
`api.rolls.rollScope(dataset, rolledFrom)` tells which, `"body"`, `"mind"` or `null` for a vehicle's own
skill. The status side car shows the sums on a physical and on a mental action.

## Registries

Registration functions are under `game.eclipsephase.api.registry`, available once
`eclipsephase.ready` has fired:

```js
Hooks.once("eclipsephase.ready", ({ api }) => {
  api.registry.registerRollSource(/* ... */);
});
```

A rejected registration (missing field, duplicate id) is logged with `console.error` and returns
`false` - it never throws, so one broken module cannot stop the system from loading.

### `registerFailOption(check)`

Offers the GM a failure at the end of a task card. `check(actor, { skillKey, message })` returns
entries of `id`, `label`, `result` (the result tier), `note` (the card's footnote) and `spend` (runs
when the button is used). Each entry is a button, seen by the GM only, and a card without entries is
unchanged. Using one rewrites the card as a pool point does and fires `eclipsephase.poolResult`. No
button appears once an attack reached its targets or when it would not worsen the result; a
critical failure counts as worse than any failure. An entry may also carry `contest(message)`, run
first: when it returns false the card stays as it is and `spend` still runs, so a source can start a
test of its own and put the failure on later with `putFailure(message, { result, note })` from
`module/rolls/cards.js`.
`listFailOptions(actor, context)` asks all sources. Induce Error and Interference are the system's
own sources.

### `registerRollBlock(check)`

Makes tests unusable: `check(actor, key, context)` gets the actor, the lower-case roll key and the
roll's context and returns the reason as text, or `null`. The context says where the roll comes from:
`defence` is true when it answers an attack, `check` when a card asked for it, such as a drug's check;
the sheet's dice pass neither. A refused test shows the text as a toast, and the sheet shows a warning
triangle with the text as its tooltip in place of the test's die. `scope` is `"body"` for a physical
action and `"mind"` for a mental one, as `api.rolls.rollScope` reads the roll. `rollBlockReason(actor, key,
context)` asks all checks. Block Skill and the conditions are the system's own checks: Incapacitated
and Unconscious refuse every test, Dazed every test but a defence and Fray, Immobilized every
physical action, Fray included, and none of them refuses a check a card asked for.

### `registerRollSource(id, definition)`

Lets a roll use `id` as its `rolledFrom` value and resolve its own skill/pool data instead of
being matched by a hardcoded string inside the roll pipeline.

```js
api.registry.registerRollSource("myRoll", {
  skillRoll(actorModel) {
    // returns { rollvalue, specname, poolType } or null
  },
  prepareRollData(dataset, actor) {
    // optional: returned object is merged into roll.sourceData and the stored roll context
  }
});
```

The core system registers `rangedWeapon`, `ccWeapon` and `grenade` (Athletics, 2.8.5) this way.

### `registerPoolOption(definition)`

Adds an entry to every pool `<select>` in the roll dialog.

```js
api.registry.registerPoolOption({
  value: "myOption",
  label: "my-module.rollDialog.myOption",
  when(context) {
    // receives { rollType, rolledFrom, actor }; return true to show the option
    return context.rollType === "myRollType";
  },
  disabled(context) {
    // optional: return true to grey the option out
    return false;
  }
});
```

### `registerSlot(name, definition)`

Renders a Handlebars partial at a named place inside a core template.

```js
api.registry.registerSlot("chatCard.buttons", {
  template: "modules/my-module/templates/my-button.html",
  order: 10,          // ascending; default 0
  when(context) {}    // optional, receives the slot's render context
});
```

The template must already be loaded (`foundry.applications.handlebars.loadTemplates()` in your
module's own `init`) before the slot renders, since Handlebars partials render synchronously.

Slot names the core templates currently expose:

| Slot | Template |
|---|---|
| `actor.statusSummary` | `templates/actor/partials/currentStatus/statusSummary.html` |
| `actor.gearTab.footer` | `templates/actor/partials/tabs/gear-tab.html` |
| `actor.gmInfo.rezLedger` | `templates/actor/partials/tabs/gm-info-tab.html` |
| `actor.headerBadges` | `templates/actor/partials/headerblock.html` |
| `rollDialog.sections` | `templates/chat/partials/general-modifiers.html` |
| `chatCard.header` | `templates/chat/task-result.html` |
| `chatCard.buttons` | `templates/chat/task-result.html` |

### `registerRezSpendOptions(definition)`

Replaces the Rez-spending table the character sheet offers wholesale. Only one registration is
accepted; call it once, from your module's `init` or `ready`.

```js
api.registry.registerRezSpendOptions({
  options: { /* the dialog's entries, same shape as the core table */ },
  costMatrix: { /* Rez cost per option id */ }
});
```

### `registerTaskResultText(table)`

Replaces the success-tier text table (`outputData()`'s `resultText`, and `outcomeAlternatives()`'s
pool-swap alternatives) wholesale. Only one registration is accepted; call it once, from your
module's `init` or `ready`.

```js
api.registry.registerTaskResultText({
  0: { class: "fail", text: "my-module.roll.result.majorFailure" },
  // ... one entry per TASK_RESULT tier, 0-9
});
```

### `registerStrainFamily(id, definition)`

Registers a discipline that works like Psi: its own substrate rule, its own sub-strain table, its
own influence results and its own feedback target. `id` is what a sleight carries in
`system.strainFamily`. The core registers `psi`; the Eclipse Phase Ki module registers `ki` the
same way, through this same function.

```js
api.registry.registerStrainFamily("myFamily", {
  label: "my-module.family.label",        // the option in the sleight's family dropdown
  tabLabel: "my-module.family.tab",       // the character sheet's strain tab

  substrate(actor) {
    // Where can this discipline work? Read the body through the public API, never by importing
    // the system's own files.
    const { sleevedNervousSystem, chainHasWareMarker, CYBERBRAIN_MARKER } = game.eclipsephase.api.actors;
    const blocked = sleevedNervousSystem(actor) === "info";
    return {
      blocked,
      jamBlocked: false,                   // kept in the shape; nothing in the core sets it any more
      penalised: false,                    // true applies the -30 substrate mismatch
      reasonKey: "my-module.roll.blocked", // shown when a roll is refused
      tooltipKey: "my-module.roll.blockedShort"
    };
  },

  influence(result, { strainLabel, archetypeData, actorModel }) {
    // What the Infection Test's influence card says for a d6 result of 1-6. Return null when
    // the family has nothing for that result; never throw. On a critical Infection Test it is
    // asked for all six, and the GM picks one of them on the card instead of a roll. An optional
    // `button` key gives that card's button a shorter text than label and copy together.
    // The second argument also carries `stress` (3.0): true when the async's feedback is stress
    // instead of damage, as with Brittle Psyche in a family whose feedback target is physical.
    return { label: "my-module.effect.label", copy: "my-module.effect.copy", withRule: true };
  },

  subStrains: CONFIG.eclipsephase.myFamilyStrains,   // the sub-strain dropdown
  tierTraits: {                                      // the prerequisite a dropped sleight asks for
    1: { name: "My Family I", pack: "my-module.my-sleights" },
    2: { name: "My Family II", pack: "my-module.my-sleights" }
  },
  feedback: { target: "mental", copyKey: "my-module.effect.takeStrain" },
  mismatchKey: "my-module.roll.substrateMismatch",
  dataPath: "flags.my-module.subStrain",             // where the per-actor choices live
  detailsPartial: "modules/my-module/templates/details.html"
});
```

Four things are worth knowing before you build one:

- **`dataPath` should point into your own flags**, not into `system`. The core's schema does not
  know your family, and a field it does not declare is not yours to rely on. Write it with
  `actor.update({"flags.my-module.subStrain.x": ...})` - **never `setFlag`**, which throws for a
  module that is not active, and a migration may well run before yours is.
- **A family nobody registered is refused, not guessed.** `getStrainFamily(id)` answers with
  `{missing: true}` and a substrate that blocks, so a sleight whose module is switched off cannot
  quietly resolve as Psi. The sheet shows a "module missing" panel instead of the sleight list.
- **`influence` is a function, not a table.** Psi's results depend on the player's own per-slot
  choices and on the archetype; a table cannot express that. Yours may ignore the arguments and
  return a constant if it is simpler.
- **`tierTraits` carries the pack**, so the trait can live in your module's own compendium. A chi
  sleight asks for tier 1, a gamma one for tier 2 and an epsilon one for tier 3 (3.0); a tier the
  family does not register is never asked for, so a family with two tiers stays as it is. A higher
  tier includes the lower ones, and taking it replaces the highest lower tier the actor owns. The
  core's psi family registers `3: Psi III`, a morph trait for NPCs and Threats.

`targeting` says who the family's sleights work on (2.8.5). `refuses(actor, kinds)` names the kind
refused, or null; `modifiers(actor, kinds, async)` lists `{ text, value }` for the test of `async` (3.0)
against the target `actor`; `doublesRange(actor)` doubles the range categories against that target. `kinds` are what `api.actors.targetKinds` lists.
`resist` is the `{ aptitude, pool }` a target resists with (default `wil`, `Moxie`) and
`durationAptitude` what a sleight's span and a chi push count in (default `wil`). `labels` holds the
keys of the family's own wording: `spendRez` and `infection`. The family's `label` also names its
skill on the sheet and its cards.
`api.ui.postCard(actor, card, flags, whisper)` posts a notice card.
Left out, a family reaches anyone, with no modifiers and no doubling. A damaging sleight's
`system.damage.armorUsed` is `"mental"` (default), `"energy"` or `"kinetic"`.

`getStrainFamily(id)`, `listStrainFamilies()` and `hasStrainFamily(id)` are on `api.registry` too,
for reading the registry back.

### `registerPayloadSource(packId, definition)` (2.8.5)

Offers a compendium's substances as payloads for ammunition and grenades - the "Select payload"
button of a munition sheet lists every drug from every registered source that comes in the
payload's vector - `system.payload.vector`, one of oral, injection, inhalation and dermal; while it
is unset, any form fits, and electronic drugs never do. Munitions written before 2.8.5 named a
delivery instead (inside, contact, cloud), read as injection, dermal and inhalation.

```js
api.registry.registerPayloadSource("my-module.nanoswarms", {
  label: "my-module.payload.sources.swarms",   // a localization key
  filter: item => item.system.drugType === "nano"   // optional: which entries count
});
```

The system registers `eclipsephase.drugs-and-toxins`. `listPayloadSources()` returns the registered
sources as `{ packId, label, filter }`.

A munition that arrives on a sheet with something still open - a seeker whose size reads `select`,
or a payload switched on without a substance - asks for both in one dialog. A module that takes
items in by its own drop handler (a shop, say) calls the same step before creating the item, the
way it calls `api.drugs.chooseDrugForm` for drugs:

```js
if (!(await api.actors.chooseMunition(itemData))) return;   // cancelled: create nothing
const label = api.actors.munitionLabel(item.type, item.system);   // "Minimissile · Grin", for a list row
const { size, payload } = api.actors.needsMunitionChoice(item.type, item.system);   // still open?
```

`api.actors.mergeOrCreateItem` stacks munitions only with the same size and payload.

## Drugs and doses

A drug is an Item of type `drug`. Taking a dose puts one ActiveEffect on the actor; everything the
system does with the dose afterwards - the Time Panel row, the roll dialog's options, the check
when it takes hold, the wear-off card - reads that effect. A module adds a drug by authoring the
item; it adds behaviour by reading the effect.

### Authoring a drug

The fields that decide what a dose does:

| Field | Meaning |
|---|---|
| `category` | `"drug"` or `"toxin"` |
| `drugType` | `"biochem"`, `"nano"`, `"electronic"` or `""`. Biochem and nano need a biomorph, electronic an infomorph or a cyberbrain; `""` is never refused |
| `dermal`, `inhalation`, `injection`, `oral` | The forms the drug comes in. A pack holds one form, chosen when the drug is added to a sheet |
| `isAmmo` | The pack loads into a weapon and cannot be taken |
| `usagesUsed`, `usagesMax` | Doses spent and doses per pack |
| `duration` | `{ value, units }`, units one of `rounds`, `seconds`, `minutes`, `hours`, `days`. No value means the dose runs until it is ended by hand |
| `wearOff` | `{ d10, d6, bonus }` - stress rolled from the card when the dose ends; all zero for none |
| `rollOptions` | Conditional modifiers, see below |
| `useCheck` | A check when the dose takes hold, see below |
| `blocksPsi` | The dose blocks psi outright |
| `overTime` | Effects over time, see below |
| `healingAddition` | A dice formula added to healing rolls on Meds while the dose runs, e.g. `"1d10"` |
| `grants` | Items lent for as long as the dose runs, see below |
| `addictionType`, `addictionMod` | `"mental"`, `"physical"`, `"both"` or `""`/`"none"`, and the WIL Check's modifier as text, e.g. `"-20"` |

The drug's own ActiveEffects are blueprints: they never apply from the item. A dose copies their
`changes` onto the actor. Use them for flat modifiers that always hold - Kick's bonus to the Vigor pool - and
`rollOptions` for anything that depends on the situation.

A roll option is offered in the roll dialog while the dose runs, and the player ticks it when it
applies:

```json
{
  "id": "fear",
  "label": "my-module.drugs.juiceFear",
  "value": 30,
  "appliesTo": ["sav", "wil"],
  "random": false,
  "automatic": false,
  "replacesGlobal": false
}
```

`appliesTo` lists skill keys, aptitude keys, `"know"` for any Know skill or `"special"` for any
special skill (3.0); an empty list matches every check. `label` is a localization key or plain text.
The sheets of ware, drugs and sleights edit these rows under "Optional Bonuses" (3.0): each row
holds name, value and the tests picked in a dialog, an empty row starts the next (`rollOptionRows`, `editRollOption`,
`removeRollOption`, `pickOptionTests` in `module/rolls/modifiers.js`); whatever else an option carries
is kept. For an option with `specialSkill` the dialog also asks which of the bearer's special skills
are of that kind. A sleight's option shows in the roll dialog by its own `label` alone, followed by
the target's name where the sleight's effect lies on the async. `random` rolls the sign - plus or minus
`value`, even odds. `automatic` applies the option on every matching check without offering it.
`replacesGlobal` stands in for the drug's own penalty to all actions on that roll, for a drug whose
penalty is stronger in one situation.

A use check is rolled from a card, by the actor's owner, the moment the dose takes hold:

```json
{
  "aptitude": "wil",
  "modifier": -20,
  "failure": "blocksPsi",
  "duration": { "value": null, "units": "" },
  "stress": { "d10": 0, "d6": 0, "bonus": 0 },
  "successPsiPenalty": -30
}
```

`failure` is what a failed check does: `"incapacitated"` or `"immobilized"` puts a timed condition
on the actor for `duration` (no value: as long as the dose runs) and removes it with the dose;
`"blocksPsi"` blocks psi for the dose's span; `"stress"` posts a card that rolls `stress`.
`successPsiPenalty` is a modifier on psi tests after a passed check. A pool spend that turns a
failure into a pass undoes the failure. An empty `aptitude` means no check.

Effects over time tick on the world clock while the dose runs:

```json
{
  "damage": { "d10": 1, "d6": 0, "bonus": 0 },
  "interval": "turn",
  "ticks": null,
  "modifier": -10,
  "incapacitates": false
}
```

`interval` is `"turn"` or `"hour"`. Every tick deals `damage`, each tick measured against the Wound
Threshold on its own. `ticks` caps the number of ticks; no value means every tick the dose lasts.
`modifier` is added once more after every full interval as a penalty to all actions, the first after one interval; with `incapacitates` the
target is incapacitated once that penalty reaches their Durability.

A grant row lends one item from a compendium:

```json
{ "pack": "eclipsephase.traits", "folder": "", "item": "random", "title": "", "description": "", "or": false }
```

`item` is a document id, or `"random"` for any item in `folder` (or the whole pack) the actor
does not own yet. `title` is added in brackets after the item's name, `description` above its
own. A row with `or: true` starts a new package; one package is picked at random, and all its rows
are lent. Lent items carry `flags.eclipsephase.grantedBy` with the dose's id and go with it.

Toxins always meet the body's defensive ware (Toxin Filters, Digestive Symbiotes, Medichines,
Nanophages, Immunizers); a drug taken willingly asks first. A halved dose runs half as long and
does half its effect, rounded up.

### The dose effect

A dose is an ActiveEffect on the actor with `transfer: false`, `showIcon` never, an explicit
`start` and an expiry on the world clock. Its data comes from `api.drugs.doseEffectData(item)`,
and it carries the drug's state in `flags.eclipsephase.dose`:

```js
{
  itemId, name,        // the pack it came from; name is the key, see below
  category, drugType,
  vector,              // the form it was taken in
  onset,               // e.g. "1 Action Turn", for the card
  wearOff,             // dice formula, e.g. "1d10+2", or ""
  rollOptions,         // as authored
  useCheck,            // as authored, or null
  checkOutcome,        // null, "passed" or "failed"
  psiPenalty,          // set by a passed check
  blocksPsi,           // from the drug, or from a failed check
  overTime,            // as authored, or null
  overTimeState,       // { ticks, steps } dealt so far
  healingAddition,     // as authored
  grants,              // as authored
  addiction,           // { type, modifier }, or null
  defense,             // { halved, by, checkBonus } when ware halved it
  filteredOut          // true once a filter's check kept it out
}
```

A drug does not stack with itself: a second dose of a drug already running - in any form - renews
the running dose instead of adding another. The renewal restarts the clock, takes the new pack's
data and asks for the check again. The name is what makes two packs the same drug.

When a dose runs out, the system deletes it, and the client that deletes it posts the wear-off card
and removes what the dose left behind: its conditions and its lent items.
Listen to `deleteActiveEffect` and check for the `dose` flag to react to a dose ending; listen to
`eclipsephase.effectDurations` to watch it run down.

### `api.drugs`

```js
const { drugs } = game.eclipsephase.api;
await drugs.takeDose(actor, item);        // { taken, emptied, refused, effect }
await drugs.offerDose(actor, item);       // { offered, message } - a card anyone can claim
await drugs.forceDose(actor, item);       // a melee attack that delivers the dose, see "Targeted attacks"
drugs.chemicalPayload(item);              // { data, drugType, name } - the dose a hit delivers
drugs.activeDoseFor(actor, "Kick");       // the running dose, or null
drugs.doseSubstrate(actor, item);         // { allowed, reasonKey }
await drugs.chooseDrugForm(itemData);     // false when cancelled; keeps only the chosen form
drugs.needsVectorChoice(item.system);     // true while a drug still offers several forms
drugs.drugVector(item.system);            // { key, label, onset } of its one form, or null
drugs.isAmmoPack(item.system);            // true for a pack that loads into a weapon
drugs.runningDoses(actor);                // the dose flag of every active dose
drugs.drugBlockingPsi(actor);             // the drug's name, or null
drugs.drugPsiPenalties(actor);            // [{ name, modifier }]
```

`takeDose`, `offerDose` and `forceDose` behave exactly like the sheet's controls: they refuse an
ammunition pack, an empty pack or a body the drug cannot act on with a notification, spend the
dose and post the cards. An offered dose is only spent once someone claims it, a forced one once
the attacker has picked the target.

A pack holds one form. A sheet that lets someone acquire a drug - an actor sheet, a shop - calls
`chooseDrugForm(itemData)` on the incoming data before creating it: it asks for the form and
whether the pack is ammunition, and does nothing for anything else. `api.actors.mergeOrCreateItem(actor,
itemData)` then adds it to a matching stack - same type and name, and for a drug the same form -
or creates it.

## Targeted attacks

An attack lands on targets. Every attack dialog that rolls a weapon, a psi-gamma sleight, or an
attack a caller set up itself has "Choose target(s)" as its primary button: the dialog steps
aside, the attacker marks the targets on the canvas, and confirming them rolls the attack. "Roll
without targets" is the narrative path: the attack card then offers no target button, only a
damaging attack's damage roll (2.8.5). Ranged attacks and sleights measure the distance from the
attacker's token while picking: the farthest target's range category (Core p.207, psi p.276) is
applied to the roll, and the dialog keeps the distances in `measuredRanges`. On a
hit - straight away, or once a pool point turns a miss into one - each target's owner (its player
owners, or the GM for a target no player owns) gets one card to defend from. The attack card names
its targets and, once each has defended, the outcome.

How many targets an attack takes comes from the dialog: one for a single shot or a melee attack, two
or three for a burst or full auto at several targets (at least two, within a meter of each other),
by range for a cone, any number for suppressive fire, and as many as "Number of targets" names for
melee, where each target is attacked on its own. A sleight takes one, two with the Additional
Target push.

A cone weapon picks up to three targets, each within a meter of one already picked; once the
distance is measured, its range category decides how many it may strike - one at point-blank or
close, two at range, three beyond (Core p.218) - and more are refused with a notice. Suppressive
fire (2.8.5) places a cone from the shooter's token whose length the shooter chooses and which is
20 meters across at its end (Core p.207), left whole in the scene with its part behind walls in
yellow - or in grey when the roll missed, which strikes nobody, until a pool point turns it into a
hit; its length counts as the distance, and it rolls at once
with no modifier but range and wounds. The cone stays in the scene as a Region with the system's
`suppressive` behavior: whoever moves in it - never the shooter, once per burst, and only when the
roll hit - joins the attack card's targets and defends from a card of their own; so does whoever
stands in it when their turn begins; a token's centre decides which part it stands in. Someone in
the yellow part may "Remain in Cover" instead of dodging, and for someone no player owns only the
GMs see the cards - the attack card does not name them; in the red part,
only someone already there when their turn begins may have "Moved into Cover" (`takeCover`: no
roll, no damage). Stepping from yellow into red while the yellow card is open replaces it with the
red one. Each one struck gets a damage card of their own, as from a single shot. While suppressive
fire is chosen, the attack dialog greys out the modifiers it ignores. The cone is removed when the shooter's next
turn begins, or when the combat ends. The attack record carries `suppressive: true`.

A grenade (2.8.5) is thrown from the sheet with Athletics (roll source `grenade`) as far as the
thrower's SOM in meters (Core p.209); the throw takes it off its stack. Its dialog is the ranged
one with the trigger, and for a grenade with a blast the radius (uniform) or the DV lost per meter
(centred, up to 20) to dial it back (Core p.212). "Place blast" places the blast's circle at the
cursor - a centred blast reaches as far as its highest damage lasts - and the throw's distance from
the thrower's token counts as the range. Once the roll hits, the blast goes off there: its area is
left in the scene in red and yellow as suppressive fire's is, and everyone with a token in it - the
thrower too, with a warning - joins the attack card's targets and defends with halved Fray. A
successful dodge clears someone within 2 meters of the blast's edge (`BLAST_EDGE`, a house rule over the book's one meter) or behind a wall from its
centre, and lets half through to anyone else (Core p.218); a centred blast loses its DV per meter on
the way to each target, by whole meters. Someone behind a wall or with a hidden token whom no player owns is the GMs' alone
on every card. A token counts by the squares it stands on, as the blast is drawn, or on a scene
without squares by its centre. A blast that catches nobody, or that everyone it caught gets away
from, goes again, as does one that struck someone once its damage is rolled. A blast without
damage, such as smoke, stays until the thrower's next turn begins or the combat ends. While a blast
is placed, a line from the thrower's or shooter's token to the cursor shows the distance and its
range category. A seeker missile loaded in a launcher is fired the same way, with Guns
and the launcher's range; its size adds to its damage and to how far a centred blast reaches.

A munition's payload (2.8.5) comes along with its attack as `dose: { uuid, name, vector, when }`:
one that deals damage - a capsule round, at half damage - gives it to each target the damage gets
through the armour of (`when: "dealt"`), one that deals none - a splash round or grenade, marked
`noDamage: true` - to each target it strikes (`when: "struck"`). A dose takes hold whole or not at
all: a `"hit"` or a `"half"` (dodged inside a blast) gives it, a `"none"` (got away) does not; this
holds for forced doses too. A sprayer's cone is no area: its dodge hits or misses. A munition marked `system.cloud` with its payload switched on - gas and smoke; smoke is such a
munition with nothing loaded - leaves a cloud
where it bursts instead of striking (`blast.cloud: { kind: "gas", uuid, name, color }` or `{ kind: "smoke", color }`).
Its colour comes from `system.cloudColor: { kind, custom }` - `"smoke"`, `"toxin"`, `"drug"` or
`"custom"` with a colour of its own (`api` callers can resolve it with `cloudColor()` in
`module/common/weapon-functions.js`); loading a toxin or a drug into a cloud-forming munition sets
the kind to match unless it is custom. The cloud
spreads as far as walls let it, as a Region whose area flag carries `cloud`, `color` and, on a grid,
its `cells`; the Region shows only on the Region layer, and everyone sees its outline drawn in its
colour - the outer edges of its cells, or its wall-cut shape without a grid. The GM's time panel
lists the clouds on the viewed scene under "Environment", with their time left, a control to find
each on the map and one to let it disperse at once. A cloud lies 3 action turns
(gas) or 3 minutes (smoke), in combat rounds or on the world clock. Gas gives its inhaled dose,
without a defence, to everyone in it, to whoever comes in (the system's `cloud` Region behavior) and
to whoever begins their turn in it, once per cloud. Both lie under an AmbientLight with the
"Swirling Fog" animation, tinted in the cloud's colour unless it is plain smoke, which is drawn with
"Invert Absorption" and no luminosity; smoke also sets an attack dialog's sight to major impairment (-20) when it lies
between the attacker and a target or on either (`picking.applySight(form, tokens)`). The dose is
given through the attack effect `"payload"`, whose `resolve(attack, target, outcome)` the system
registers; defensive ware applies as for any dose. What the target wears can keep a dose out by its
vector (2.8.5): an item effect setting `system.additionalSystems.airSealed` keeps out what is
breathed in (a breather), `skinSealed` what touches the skin (with `airSealed`: vacsuits, combat
armour, the hardsuit), while the item is active; the target gets a card saying so instead of the
dose. `sealedAgainst(actor, vector)` in `module/common/morp-functions.js` answers it; injected and swallowed
doses are never kept out this way. A gas cloud notes whom it was kept out from apart from whom it
dosed (the Region flag's `sealed` and `dosed`); once that seal comes off, `unsealedInClouds(actor)`
in `module/rolls/attacks.js` (run on actor, item and effect changes) lets the cloud test them again,
at once when they are still standing in it. The attack dialog names the payload loaded.

A grenade or seeker set to go off later - a timer (rounds, seconds or minutes, at least one action
turn of three seconds), a signal, or a proximity trigger reaching up to 3 meters - lies armed where
it comes down (2.8.5): a mark on its square (a Region with `visibility: OBSERVER` and its own
ownership) that its thrower's owners and the GMs see, and other players as the world setting "Show
Traps" allows - all traps, those of player characters only (the default), or none. A proximity
trigger adds its sensor in the target colour, pale until it is live three action turns later; the
system's `proximity` Region behavior sets it off when a token moves within a live sensor. An icon
above the mark - a clock with the turns or time left, a remote, a sensor - tells on hover whose it is
("(You)" for a player's own) and how long until it goes off or is live. A timer is set in rounds during a combat and goes off at the end of its thrower's
turn; outside combat it is set in seconds or minutes and runs on the world clock, onto which ending
the combat moves it. The attack card and the sheet's sidecar list "Armed Explosives" offer to
detonate or defuse it (`api.attacks.detonateArmed(message)`, `api.attacks.defuseArmed(message)`); the
sidecar also opens its sheet and moves the view to it, with the open sheets minimised. The blast appears only when it goes off, and
its attack card then leaves naming whom it caught to the cards that follow. The attack record carries `armed: { point, sceneId, trigger,
sensor, timer, combatId, round, at }` while it lies, and `defused: true` once taken away.

A blast that missed - or one set to go off later, even on a hit (Core p.212) - offers "Scatter" on
its card instead (Core p.218): a d100 turns it 3.6 degrees a point clockwise from the line of the
throw (00 straight on beyond the aim, 25 to its right, 50 back towards the thrower, 75 to its left),
a d10 is how many meters it goes, doubled for each superior failure, and it comes down short of the
first wall in its way. It goes off there with its plain damage, the area it was aimed at left in
grey, and pool points can no longer change the roll. A pool point that turns the miss into a hit
first sets it off where it was aimed. The attack record carries `blast: { kind, radius, reduction,
origin, from, trigger, harmless }` - `from` being where it was thrown or fired from - and, once
scattered, `scatter: { direction, degrees, distance, blocked }`; `api.ui.blastTargets(area, tokens)` lists whom a blast catches, each with
`distance`, `nearEdge`, `shadow` and `secret`. `api.attacks.postDefenceCards(attack, targets,
{ gmOnly, details })` keeps `details.get(uuid)` on that target's entry; with `gmOnly` a player's call
has the active GM post the cards and returns none. A grenade without a blast
is thrown at one target like a shot.

### Defending

The defence follows from the attack: against a ranged attack Fray, halved, with "Dodge behind
cover" against an area attack - someone behind a wall from a blast's centre may instead stay "In
Cover" without a roll; against a melee attack Fray in full or a parry with Melee; against a
sleight a WIL Check (Moxie pool), on half WIL against a pushed Power. A ranged card also rolls the
rest at once, without a dialog. Every defence dialog offers "Full defense" (+30). A target may
choose not to resist a sleight: `api.attacks.yieldDefence(message, targetUuid)` - the card's "Don't
resist" button - lets the attack land without a roll; against a weapon, a target alone on its card
may "Soak Damage" the same way. A card with several targets offers, below their own choices,
"Resolve Rest Without Roll" (the GM's ruling that they are not reached), "Soak Rest" and, last,
"Dodge Rest". An attack set up with `willing: true` skips
the defence cards altogether and lands on every target at once.

A target that can roll none of its defences - every one refused by a roll block, such as
Incapacitated, Unconscious, or Immobilized against a weapon (2.9) - carries the refusal as
`helpless` on its card entry, which the card shows; the active GM then lets the attack land on it as
if it had not resisted, through `yieldDefence`. A Blinded attacker first rolls Perceive from its
usual dialog, the roll flagged `blindPerceive: { id }`; while a pool point could still change it, the
attack waits for the card's "Accept Result" (`api.attacks.acceptBlindPerceive(message)`). When it
fails, a d100 on a card of its own decides: on 00-49 the attack misses outright (Core p.218) - a
shot is still spent, but no attack is rolled.

A weapon or grenade with Shock, Stun, Knockdown, Blinding, Pain or Entangling carries them as
`checks` on its attack (2.9); a touch-only attack, or a weapon without damage dice, that has such a
trait is an attack on its target too, and its damage card says it deals none. Once the damage is
applied, the damage card lists the checks its struck targets make (`checks` on the card's
`damageCard` state: `{ id, actorUuid, name, check, weaponName, superiors, npc, rolled }`), each a
button for the target's owners; for an area the GM may roll the NPCs' rest or resolve it without a
roll. A wound asks for the SOM Check against falling prone on a card of its own whenever wounds go
up - by damage, the sheet or typed in - unless the update passes `{ eclipsephase: { woundCheck: false
} }`; two at once knock prone and ask against passing out. A knockdown weapon's check covers the
wound's. The check's roll carries `strikeCheck: { actorUuid, check, id, weaponName, superiors }`,
counts as a check no condition blocks, and its result puts the conditions on, again when a pool point
turns it. Pain Tolerance and Anti-Glare are read from `system.additionalSystems.painTolerance` (1 or
2) and `antiGlare`, which their items' effects set. A Confused character is asked at the start of
each of their turns in a combat for a COG Check at -30, the same kind of check card (`check:
"confused"`); a failure has a d100 decide what they do (Core p.226), posted as the check was seen.

`api.attacks.defenceOutcome(attack, { passed, result, value, behindCover })` decides what reaches
the target: a failed defence is a `"hit"`; a successful dodge against an area attack lets `"half"`
through, or `"none"` behind cover. Otherwise it is an opposed test against `attack.roll`
(`{ value, result }`, the attack's die and result as its card shows them when the defence lands -
a pool point spent on the attack before that counts): when both succeed, a critical success beats
one that is not, and between equals the higher die wins, a tie going to the defender. The attack
card keeps its pool controls until the first target has defended. A defender who wins against a
sleight with a critical success is noted as having locked the async out (2.8.5): the async gets an
ActiveEffect flagged `psiLockOut: { targetUuid, attackId }`, listed among the running effects of the
time panel, where the GM may end it. The target picker for sleights refuses that mind, a pool point
that turns the defence lifts the lock again, and the async's recharge (`eclipsephase.postRest`) ends
all of them. `lockedOutOf(actor, target)` in `module/rolls/psi.js` answers whether one holds.

Defence cards, defence rolls and the damage card are seen as the attack card was:
`api.attacks.followUpVisibility(attackCard, targets)` is public for a public attack, and otherwise
whispers to those who saw the attack card, the GMs and the targets' owners.

### Registering an effect

What the hit brings is registered:

```js
game.eclipsephase.api.attacks.registerAttackEffect("my-module.net", {
  detect(rollContext) {            // at preRoll: does this roll carry the effect?
    if (!rollContext.weapon?.weapon?.getFlag("my-module", "net")) return null;
    return { targets: 1, area: false, effectLabel: "", payload: {},
      effectInfo: { label: "Net", text: "Sticky net", uuid: "" },   // optional: the card's box, "label: text", an info icon opening uuid read-only
      willing: false };                         // optional: land without defence cards
  },
  ready(attack) { return true; },              // optional, before delivery: false refuses
  async beforeDelivery(attack) { return true; }, // optional, after ready: false refuses, e.g. once nothing is left to spend
  async resolve(attack, target, outcome, { byPool, defenceId, kind }) {}
});
```

The attack travels in `flags.eclipsephase.roll.targetedAttack` on the attack card:
`{ id, effect, actorUuid, weaponName, defence, area, targets, unsuitable, willing, payload,
effectLabel, effectInfo, cursor, preTargets, delivered, targetNames, roll, messageId }`.
`effectInfo` takes the place of `effectLabel` in the defence card's box when given: "label: text",
with an info icon that opens the item at `uuid` in a sheet nobody can edit (`api.ui` has no call for
it; a card button of your own can use the same class `ep-effect-info` with `data-uuid`). A
munition's payload shows as "Payload: <substance>", a forced dose as "Dose: <drug>". `targets: 0`
stands for any number. `defence` is `"ranged"`, `"melee"` or `"will"`. `preTargets` lists the actor
uuids picked in the dialog. A caller can set an attack up itself through
`dataset.contextFlags.targetedAttack`, as `forceDose` does; its dialog picks targets the same way.
There `cursor` (`icon`, `color`, `markColor`; the crosshair otherwise) and `unsuitable` shape that
picking. `api.attacks.applyTargetedAttack(message, targets)` delivers an attack card's attack to
actors of your choice, once; since 3.0.5 it takes the actors themselves and opens no picker.
`resolve` runs where the defence settles; `outcome` is `"hit"`, `"half"` or `"none"`, `kind` how the
target defended (`"dodge"`, `"parry"`, `"will"`, `"yield"` or `"willing"`), and with `byPool` it
should undo what the earlier outcome did first.

### Unsuitable targets

`api.actors.targetKinds(actor)` names what an actor counts as when picked: `"biomorph"`,
`"synthmorph"` or `"infomorph"` by its morph, `"bot"`, `"vehicle"` or `"animal"` for an NPC that is one,
and `"cyberbrain"` as well when its body runs one. The `unsuitable` of an attack
a caller sets up lists the kinds it cannot strike; the picker refuses those with a notice.
`api.attacks.unsuitableTarget(actor, unsuitable)` returns that notice, or `null`. A psi-gamma
sleight cannot strike a synthmorph, an infomorph, a bot or a vehicle, and takes -30 against a
cyberbrain.

### Landing rules (2.8.5)

`system.landingRule` on a gamma or epsilon sleight adds a special effect on landing, chosen on the
sheet behind a checkbox (`"none"` when off, `"select"` while ticked with nothing chosen; neither does
anything). The system registers four:
`blockSkill` (the async chooses a skill on a card; its tests are refused while the effect runs),
`failSkill` (the GM gets a button on the actor's task cards while the effect runs, each use spends
the oldest effect; on a superior success the async instead chooses a skill whose next test fails, or
makes the button a superior failure), `recharge` (a note that the next complex
action may be a short recharge) and `alterDuration` (the async halves or adds half to a running
dose's duration). A roll can be forced from `eclipsephase.preRoll` by setting
`rollContext.forcedResult` to a result tier: the dice no longer decide and no pool can turn it.
`rollContext.flags.failureNote` adds a footnote to the roll's card.

The built-in rule `boostSkill` asks the async for a physical skill and adds 10 to it while the effect runs, times its potency.

Four more come with 2.9: `shockEffect` (instant: prone, incapacitated for 1 action turn plus 2 per
superior success, stunned for 3 minutes - Short Circuit), `painEffect` (instant: -20 until the end
of the next turn, -10 with Pain Tolerance I, none with II, and a card that the target flees - Pain),
`loseSense` (the async chooses a sense on a card: sight makes the effect Blinded, hearing Deafened,
any other adds a -30 roll option "Relies on ..." - Block Sense) and `eyeContact` (the effect on the
target carries `breaksContact`: once another attack meets the target or its token moves, the async
stops sustaining it - Basilisk Stare; `breakContact(actor)` in `module/rolls/psi.js`). A rule with
`bindsChoice` keeps a choice on its effect as `bindsSkill` does, without being about a skill.

3.0 adds `query` (instant: the sleight answers a question about its target - Sense Infection). The
sleight carries `system.query` with `recipient` (`"async"`: the async's players and the GMs read the
answer; `"gm"`: the GMs alone) and `rows` of `{ kind, name, tier }`; the card names what the rows
found, or says that nothing was. The kinds are `trait` and `ware` (an item of that
name), `strainFamily` (`name` is the family's id, `tier` the least tier of its `tierTraits` the
target carries of its own - a registered family of a module can be asked for as well), `bodyKind`
(one of what `targetKinds` reports), `condition` (a condition id, `impaired` for any level) and
`dose` (a running dose of that name). The sheet edits the rows in its Mechanics tab and picks the
names of traits, ware and doses from `CONFIG.compendiumList.names`; `queryFinds`, `queryRows` and
`answerQuery` are in `module/rolls/psi.js`, and a GM's client posts the card.

3.0 also adds `lendSkill` (the async chooses one of its own skills on a card and the target has it
at half its value while the effect runs - Implant Skill), see "Lent skills" below. `lendDisorder` and
`calmDisorder` are described under "Mental disorders", `control` under "Control over another body".

A module adds its own with `registerLandingRule(id, { label, onLand, instant, bindsSkill, givesControl, onReland, choose })`,
and it appears in the sheet's list (`listLandingRules()` returns them all). `onLand({ attack, target, async, landing, result })` runs on landing.
`instant` leaves no timed effect, `bindsSkill` gives the effect a skill to be chosen,
`givesControl` hands the target to the async's players (see "Control over another body" below), and
`onReland(context)` runs after a pool point improved the result on a sleight that landed already.
Both may run on a client that does not own the target - a willing target's landing runs on the
async's - so they change the target through helpers that ask the active GM when this client may not,
such as `inflictCondition(actor, id, options)` in `module/common/conditions.js`.
`api.attacks.sleightPotency(landing, result)` reports its `count` and `factor`. A card it posts about the target
names the sleight as described under "Outside influences" below.
`choose({ message, target, request })` answers the `sleightChoice` button of a card carrying the flag
`flags.eclipsephase.sleightChoice` with `rule` and `targetUuid`.

### What a sleight leaves (2.8.5)

A gamma or epsilon sleight's own effects are a blueprint, as a drug's are: they never apply on the
item (`isEffectBlueprint` in `module/effects.js`). When the sleight lasts - action turns, minutes,
hours, days or sustained - and lands on a target (a lost or yielded defence, a willing target, or the
async itself), the system copies them into one ActiveEffect on the side the sleight works on, named
after the sleight and carrying its description, flagged `effectKey: "sleight"` and
`sleight: { key, name, sleightName, targetUuid, sustained, attackId, defenceId, rollOptions, overTime, overTimeState }`. It
is listed in the time panel and runs for the async's WIL / 5 in the sleight's unit (at least 1,
doubled by Increased Duration); a sustained sleight has no end. A sleight without effects still
leaves this timer. A change keyed `flags.eclipsephase.npcOnly` is never copied (3.0): on a disabled
effect of any item it marks the item as one a player character's sheet refuses on a drop, as the
epsilon sleights, Psi III and Exsurgent carry it. The same sleight landing again replaces it, and a pool point that turns the
defence takes it back. The sleight's fields:

| Field | Meaning |
|---|---|
| `targetRule` | `"any"` (default), `"self"` (no target is picked; it goes to the async) or `"others"` (the async's own token is refused) |
| `affects` | `"target"` (default), `"async"` (the effect goes to the async, named after the target - Empathic Scan) or `"both"` |
| `repeatPerSuperior` | Each superior success applies the effect once more |
| `rollOptions` | Conditional modifiers as a drug authors them; the roll dialog offers them under "Sleights" while the effect runs (`sleightRollOptions` in `module/rolls/modifiers.js`). A chi sleight offers its own to its bearer for as long as it works (3.0). An instant sleight that carries any leaves its effect without an end, as Mimic does (3.0; Core p.276: an instant sleight's effect is permanent) |
| `condition` | A condition of Core p.226 the effect on the target carries as its status, with the condition's icon and modifiers (2.9); `"impaired"` goes a level deeper, -10 a level, per time the sleight applies (`SLEIGHT_CONDITIONS`) |

Added changes and option values scale: a number is multiplied, a dice formula such as `"1d6"` is
rolled once at the count (`scaledFormula`), all times four on a critical success (damage only doubles) and
doubled by the Increased Effect push. A value of a base and a step per superior success is written
`"-4 - 2 * @superior"` (3.0, `steppedValue`): -4, -6 with one superior success, -8 with two, without
`repeatPerSuperior`. `setSleightEffect({ actorUuid, data, defenceId })` in `module/rolls/psi.js`
puts such an effect on an actor or takes one defence's off, through the active GM where the user
may not. Picking one's own token is using the sleight on oneself: no defence card and no range
modifier (Core p.277). `gammaPushes(actor, manualPush)` lists the pushes a roll runs with: the one
chosen plus the free push of an Infection 66+ async, so the free Additional Target, Power,
Penetration, Duration and Effect pushes now count as well.

A pool point the async spends on the psi test counts at landing - the result is read off the attack
card then - and renews what already landed (`relandAfterSpend` on `eclipsephase.poolResult`).

**Sustaining.** A sustained sleight's effect has no end, and the async gets a record of it, flagged
`effectKey: "sustain"` and `sustain: { attackId, itemId, sleightName, pushRange, targets: [{ uuid,
name, warned }] }`, named "Sustaining: <sleight> (<targets>)" and listed in the time panel. Every
record costs -10 on the async's other skill tests, in one line "Sustains Psi" broken down per
sleight ("Mindlink x 3") on the roll card and in the sheet's modifier overview (`sustainSummary(actor)`,
`sustainModifiers(context)` pushed at `eclipsephase.preRoll`); casting it again on the same target
moves that target to the new record; aptitude checks (a dataset key under `system.aptitudes.`), rep tests and
testing the sustained sleight itself are spared. The two sides stay together: deleting the record
removes the effects it left, and removing a target's effect takes that target off the record, the
record going with the last (`followSustainEnd` on `deleteActiveEffect`; a renewal deletes with the
option `sleightCascade: false`, which skips this). The Psi tab marks a sustained sleight with a stop button that ends it
(`endSustaining(actor, { attackId | itemId })`); sustained on more than one target, it asks which
(`sustainedTargets(actor, itemId)`, `pickSustainedTargets`, `endSustainingOn(actor, picks)`). The time
panel lets the GM end any running effect and a player end the records of their own character. When a token moves, the active GM measures
async and targets on the viewed scene against Close + 10 m (`sustainReach(target, pushRange)`:
20 m, 30 m against an async or with Increased Range) and posts one card per parting with an
"End Sustaining" button, whispered to the async's owners and the GMs and flagged
`sustainWarning: { actorUuid, attackId }`; the card is deleted once they are back in reach, and a new
one comes when they part again. Nothing ends by itself.

**Damage over time (3.0).** A lasting sleight can deal damage to its target tick by tick, set on
the sleight as `overTime`:

```json
{
  "damage": { "d10": 1, "d6": null, "bonus": null },
  "interval": "turn",
  "pain": true,
  "halvedBy": "Thermogenic Protection"
}
```

`interval` is `"turn"`, `"minute"` or `"hour"`. The first tick lands with the sleight, then one per
interval for as long as its effect is on the target; armour does not protect. `halvedBy` names ware
that halves every tick, rounded up, when the body the target acts through carries it
(`wearsWare(actor, name)`); `pain` leaves a pain effect with every tick (Core p.216), which Pain
Tolerance I halves and Pain Tolerance II shrugs off. A critical success and the Increased Effect
push each double the dice. The effect on the target carries `overTime` and
`overTimeState: { ticks }` in its `sleight` flag; `settleSleightOverTime(actor, effect, now)` in
`module/rolls/psi.js` deals what came due. Pyrokinesis and Cryokinesis are authored this way.

The ticks themselves are shared with doses and live in `module/rolls/damage.js`:
`registerOverTimeSource(id, { has(effect), settle(actor, effect) })` names a kind of effect that
does something over time, and the active GM's client settles every such effect when it takes hold
and whenever the world time moves. A source counts its ticks with
`damageTicksDue(overTime, effect, now)` and deals them with
`dealTickDamage(actor, { name, damage, adjust, notes }, ticks)`: one roll for all ticks due, each
measured against the Wound Threshold on its own, on one card.

**Fields (3.0).** A sleight can work on everybody within a radius around the async instead of on
picked targets, set on the sleight as `field`:

```json
{ "active": true, "radius": 10, "unresisted": true }
```

`radius` is in metres, 10 where none is set, doubled by the Increased Range push; walls do not stop
a field. `unresisted` leaves out the opposed test: everybody inside is simply affected. A field
that is resisted reaches only those its sleight could be aimed at. `sleightField(system, pushes)`
reads the setting; the attack carries it as `field: { radius, unresisted, tracked }`.

A sleight that leaves nothing lasting fires once: the bodies inside as it is used are its targets
(`fieldTargets`). A sleight that lasts (`tracked`) goes to the async alone. Its effect on the async
is the field itself: a timer, with the sleight's rows only where the sleight works on `"both"`, and
the flag `flags.eclipsephase.field = { attack, tested }`. The active GM's client follows the tokens
from there (`fieldPass(scene)`, on every token that is placed, moved or removed): a body new to the
field resists once per casting on a defence card under the attack effect `"field"`, or is affected
at once where the field is not resisted; what the sleight leaves on a body carries `inField: true`
in its `sleight` flag, is disabled while the body is outside and enabled again when it comes back,
without a second test. Ending the async's effect ends the field on everybody (`endField`).
`bodiesWithin(scene, token, range)` gives the bodies within reach of a token and is what Ego Sense
uses too.

An effect on `system.mods.psiRangedMod` changes every sleight its bearer uses at range - not by
touch, on itself or as a field. Static is authored this way: a field without a test whose effect row
puts -30 on that value.

**A sense of a sleight's own (3.0).** A sleight that turns on Ego Sense sweeps: every body within
reach resists on a defence card, and the map shows those who lost. A sleight can bring a sense of
its own that works the same way: its effect row on `system.additionalSystems.senses.<id>` carries a
configuration whose `effect` is `"egoSense"`, with its own `label`, `range` and `targets` (`"living"`,
`"electric"` for machines and bodies with a cyberbrain, or empty for everybody) - the row the effect
editor writes for a sense of one's own. `sweptSense(changes, pushes, family)` reads it; the sweep
reaches the bodies the sense finds and the sleight's strain family works on (`sweepReaches`), each
resists as that family's `targeting.resist` says, and `sweepModifier` counts the family's
`targeting.modifiers` against each body. The sense's card counts living beings, machines or bodies
by `targets`.

**Lent skills (3.0).** Any effect can lend its bearer a skill. For a fixed skill it carries a row
on the skill's floor - `system.skillsVig.guns.floor`, type `upgrade` (`skillFloorKey(group, key)`):
the skill is rolled at least at that value, the highest floor counts, and the bearer's own value
stays where it is higher. The prepared skill says `lent: true` while a floor raises it. A Know or
special skill is an item, so the effect names it in `flags.eclipsephase.lentSkill =
{ type, name, value }` instead, and `lentItemSkill(actor, item, own)` gives the value and what
lends it where that is more than the bearer's own. A bearer without the item gets a copy through
`lendItems(actor, effect, items)`, marked `flags.eclipsephase.grantedBy` with the effect's id like
what a dose grants; it goes when the effect is removed (`takeBackLent`). The sheet puts a warning
triangle after the name of a skill raised this way, naming the drug, sleight or item behind the effect
(`effectSourceName`). All of it lives in `module/common/general-helper-functions.js`.

The landing rule `"lendSkill"` uses this for Implant Skill: its card asks the async which of its
own skills to lend (`lendableSkills(async, target)`: those it has points in, at half their value,
the Psi skill only for a target with Psi), and the async's specialization rides along as an
optional bonus on tests of that skill.

**Mental disorders (3.0).** A trait says that it is a mental disorder with `system.disorder: true`,
a tick box on its sheet; `disordersOf(actor, { own, active })` lists an actor's. Any effect can
relieve its bearer of an item for as long as it works: it names the item's id in
`flags.eclipsephase.suppressedItem`. `itemSuppressor(actor, item)` gives what relieves a bearer of
an item, the effects of a trait relieved this way are suppressed, and the sheet greys the trait's
row out and names the source. An effect that is switched off or has run out relieves nothing.

Two landing rules use this. `"lendDisorder"` (Infectious Mind) asks the async for one of its own
disorders, and the target gets a copy through `lendItems` unless it bears a trait of that name
already. `"calmDisorder"` (Tranquility) asks the async for one of the target's disorders and
relieves the target of it. `disorderChoices(rule, async, target)` gives what either card offers.

**Control over another body (3.0).** Any effect can hand its bearer to the players of another
actor for as long as it works: it names that actor's uuid in `flags.eclipsephase.control`. The
active GM's client follows such effects (`registerControlHooks`) and brings the bearer's ownership
in line (`syncControl(actor)`): the player owners of the named actor become owners of the bearer,
and whoever is no longer named gets back the level they had, kept meanwhile in
`flags.eclipsephase.controlled`. An unlinked token is handed over alone: its own ownership becomes
a copy of its world actor's plus those players. Foundry does not let a token drop its own ownership
again, so the copy stays (`controlled.mirrors`) and follows the world actor's ownership from then
on. An effect that is switched off or has run out hands nothing over; `controllers(actor)` lists
who holds a bearer. A player's client lets go of an unlinked token that changed hands and draws it
anew (`resetTokenControl`), as Foundry does by itself for a world actor only.

A landing rule registered with `givesControl: true` puts the flag on the effect its sleight leaves
on its target. The landing rule `"control"` (Animal Control) does only this, and tells the async's
players and the GMs.

**Healing.** `damage.mode` is `"damage"`, `"heal"` or `"none"`; empty, it reads as damage when a
damage value is set (`sleightDamageMode`). A sleight whose mode is `"heal"` heals instead of attacking: `damage.target`
names what (`"mental"` stress, `"physical"` damage), its dice and bonus count once more per superior
success where it repeats, times four on a critical and doubled by the Increased Effect push
(`healingFormula`). It heals at once where it lands, leaves no effect and no record, and posts a
roll card seen as the psi test was, with the roll to unfold; `applyHealing(actor, amount, { target })` in `module/rolls/damage.js` takes the points off
without touching wounds or traumas.

### Outside influences (3.0)

The GMs, the async's players, a willing target and the async itself know which sleight is at work.
Anybody else it works on reads "Outside influence" (`ep2e.psi.foreign.name`) in its place until
they identify the sleight on their defence card: on the cards about them, in the roll's modifiers,
in a blocked skill's refusal, in the roll dialog (whose options of such sleights stand apart under
"Outside influences", named by the tests they are for), in the Effects panel and wherever a sheet
names what an effect comes from (`effectSourceName`). `knowsSleight(sleight, user)` in
`module/common/general-helper-functions.js` decides, from the fields a sleight's effect carries in
`flags.eclipsephase.sleight` (`asyncUuid`, `targetUuid`, `attackId`, `willing`).

A card that several users read names the sleight with a mention, a span every client shows as its
own user may know it when the card is rendered, and again when a defence card records an
identification. A module's card about a target does the same with
`api.attacks.sleightMention(attack, target, sleightName)`, and goes to the target's players and the
GMs: `[...api.attacks.defenders(target), ...api.rolls.gmList()]`. A modifier passed to
`new TaskRollModifier(text, value, comment, mention)` with a mention shows it on the roll card in
place of its text.

### The system's effects

- `"damage"` - a weapon that deals damage, and a psi-gamma sleight that does. Once every target has
  defended and one was struck, a damage card follows the last defence with "Roll damage": one roll
  counts for every target struck. The active GM puts it on each target, less the armour it meets:
  `payload.armorUsed` is `"energy"` or `"kinetic"` (a weapon mode's armour type, or the loaded
  ammunition's when it names one), `"mental"` against psi (Psi Armor: WIL / 3, plus effects on
  `system.mods.mentalArmorMod`) or `"none"`. `payload.armorPiercing` halves the armour (armour
  piercing, a Penetration push), half damage reaches a target who partly dodged an area attack,
  and `payload.damageTarget` puts it on the body or, as stress, the mind. The card shows each
  target's owners and the GMs the reckoning, everyone else only whether damage got through.
- `"sleight"` - a psi-gamma or psi-epsilon sleight without damage of its own. The targets resist
  with WIL; a sleight that lasts leaves its effect where it works, see below.
- `"dose"` - a weapon with the "Ammunition: Chems" trait (`specialAmmoDrugs`) delivers one dose per
  target, as an area attack, to as many targets as its cone reaches at the range chosen
  (`api.attacks.chemicalDoses(weaponTraits)` tells whether a weapon fires chemicals). The weapon
  keeps a copy of the drug it was loaded with in `system.ammoSelected.dose`, so a hit still knows it
  once the pack is used up. `forceDose` sets up a melee attack carrying a dose.
- `"touch"` (2.8.5) - a psi-gamma sleight with Touch ticked at a target who is not willing starts
  with a touch-only melee attack (+20, no damage; Core p.276); its melee dialog opens with the target
  already chosen and Touch Attack ticked. Once the target has defended - at once, when the touch
  misses - a card under `flags.eclipsephase.psiTouch` offers the sleight once, with the dialog
  choices made before: at touch range (+20) after a landed touch, at point-blank (+10) after a
  missed or avoided one. The card is seen as the sleight's own roll would be (public, private or
  blind), not as the melee test. A touch, in melee or for a sleight, refuses targets farther than
  point-blank while picking (`refuseFor(form)` on what `attackPicking` returns).

## Sights and senses (3.0)

A sight or sense comes from an ActiveEffect: an item gives it to its bearer, or hides the bearer
from one. There is no registry for it. A module ships items with such effects, or creates them.

| Change key (type `override`) | Value | What it does |
| --- | --- | --- |
| `system.additionalSystems.senses.<id>` | `true`, a range in metres, or a configuration | Gives the sight, sense or state |
| `system.additionalSystems.hiddenFrom.<id>` | `true` | Hides the bearer from it |

The system's ids:

- sights (a token looks with one at a time): `lowLight`, `infrared`, `lidar`, `tRay`, `xRay`,
  `radar`, `sonar`
- senses (work beside the chosen sight): `egoSense`, `electricalSense`
- states: `enhancedVision`, `vision360`. With `enhancedVision` plain sight and `lowLight` see
  clearly as far as the value says in metres, 100 for `true`
- the tacnet: `tacnet`. Everybody with the same secret key gets each other's plain sight and
  hearing as a camera picture. A text is the secret key; `true` stands for the key of the
  bearer's side, `4` for whoever a player owns and `superSecret` for everybody else
  A deployed drone sends its owner the same picture without a tacnet, while a token of the owner
  is controlled and its body carries Mesh Inserts: Ware with a disabled marker effect on
  `flags.eclipsephase.grantsMeshInserts`, read like the Puppet Sock's `grantsPuppetSock`
  (`feedsOwner` in `module/common/drones.js`, Core p.316 and p.346)
- to hide from only: `sight` (plain sight and low light)

The token of an NPC or goon that has any of these has sight by itself, with a lamp and the choice
of sights; nothing needs to be set up on the token. A character's token has sight as its
configuration says.

On an item the changes belong into the one effect flagged `flags.eclipsephase.visualModifier`: the
section Visual Modifier of the item sheet reads and edits that effect.

```js
await item.createEmbeddedDocuments("ActiveEffect", [{
  name: "Visual Modifier",
  transfer: true,
  flags: { eclipsephase: { visualModifier: true } },
  system: { changes: [
    { key: "system.additionalSystems.senses.radar", type: "override", value: true },
    { key: "system.additionalSystems.hiddenFrom.infrared", type: "override", value: true }
  ] }
}]);
```

### A configuration

A configuration sets one of the system's sights or senses up differently. Under an id of your own
it describes a sight or sense with its own name: it looks and marks tokens like the system's one
named in `effect`, and whoever is hidden from that one is hidden from it.

Whoever sets the client setting Sight Display to Calm, or uses Foundry's Photosensitive Mode, sees
every sight as a still picture: no wiper, no pulse, no flicker, nothing blurred. A configuration
takes that over from the sight or sense it works as.

```js
{ key: "system.additionalSystems.senses.myModuleGroundRadar", type: "override",
  value: { effect: "radar", label: "Ground Radar", range: 40, walls: "block" } }
```

| Field | Value |
| --- | --- |
| `effect` | The system's sight or sense it works as. Decides the look, and whether it is a sight or a sense. |
| `label` | Its name, for an id of your own |
| `range` | Reach in metres |
| `extra` | Sights only: metres past the range, drawn blurred and not remembered |
| `forward` | `true`: follows the field of view |
| `walls` | `"block"`, `"halve"` (half the reach left at every wall) or `"ignore"` |
| `free` | With `"halve"`: walls passed before the first one halves |
| `shadows` | `true`: bodies stop it |
| `bodies` | Kinds of body that stop it: `biomorph`, `animal`, `synthmorph`, `bot`, `vehicle`; empty for all |
| `echoes` | `true`: works by sound and follows the room round corners |
| `findsInvisible` | `true`: recognises who is invisible |
| `targets` | `"living"`, `"electric"` or `""` for everybody |
| `needs` | Ids the bearer must have as well, e.g. `["enhancedVision"]` |
| `highlightedBy` | Ids: whoever looks with one of these sights, or has one of these senses or states, sees an aura around the one using this sight |

A field left out is as the system's sight or sense has it.

## Chat message context

`RollCheck()` stores the data a chat card's buttons need in `flags.eclipsephase.roll` on the
`ChatMessage` it creates, instead of spreading it across `data-*` attributes. Read it with
`api.chat.readRollContext(element)`, passing any element inside the card (it walks up to the
card's `[data-message-id]`). The returned object:

```js
{
  version: 1,
  actorUuid, userId, rolledFrom, rollType,
  pool: { skillPoolValue, flexPoolValue, updatePoolPath, updateFlexPath, poolType },
  alternatives: { usageType, result, value, originalResult, resultClass, resultText, alternative },
  options: { push, attackMode, biomorphTarget, touchOnly, range, vacuum, rollMode },
  item: { weaponId, weaponMode, sleightId, damageTarget },
  messageId
}
```

A card created before this existed has no flags; `readRollContext()` falls back to translating
the button's own `data-*` attributes into the same shape (`version: 0`), so existing chat logs
keep working. Visibility (`blind`/whisper) is read from the `ChatMessage` itself, not stored here.

The system stores only its own keys here. To put your own block on the card, assign it to
`context.flags` in `eclipsephase.preRoll`; those keys are merged over the stored context, so a key
you name is yours outright. This is the only route by which a chat button clicked later - a pool
spend, say - can reach data your module gathered at roll time. A roll your module starts itself
can also carry flags from the start: put them on the dataset as `contextFlags` before calling
`api.rolls.RollCheck`, and they arrive as `context.flags` in every hook. The system's own dose
checks and forced doses travel this way.

```js
Hooks.on("eclipsephase.preRoll", context => {
  if (context.rolledFrom !== "myRoll") return;
  context.flags.myModule = { orderId: "abc", discountSteps: 2 };
});
```

### One card per roll

A task roll's card keeps what it shows in `flags.eclipsephase.taskCard`. A pool spend no longer
posts a card of its own: it redraws the roll card, whose pool controls give way to a note on who
spent which pool, and whose result - on a swap, the die as well - shows the new values. What the
new result unlocks (a damage button, say) appears on that same card, and the buttons
go by the new result: `flags.eclipsephase.roll.alternatives.spent` is set, and `alternatives.result`
is the result they use. A card can take one pool spend. Cards from before keep the old separate
pool card.

Its Modify Result (3.0) shows the option the system suggests - `alternatives.usageType`
`"swapped"`, `"upgraded"` or `"mitigated"` (a critical failure downgraded to the failure its die
gives by the 33/66 rule) - and, where a second one applies, offers it instead:
`alternatives.alternative` holds it in the same shape, or `null`. A spend with the other option
shown stores that one in `alternatives` (usageType, result, value, resultClass, resultText), and
`eclipsephase.poolResult` hands it on in `context.alternatives`. An actor whose
`system.additionalSystems.noFlipFlop` is true (Bad Luck) is never offered a flip-flop.
The task card's `outputData.alternatives.explain` feeds its info icon: `title` and `copy` lang
keys, the dice `die`, `swap` and `threshold` (where the next better result starts, or `null`) and
the lang keys `rolled`, `upgraded` and `swapped` (result texts) and `recommended` (the suggested
option's label); it is `null` only for a downgrade. `nextResultAt(die, target)` in `module/rolls/pools.js` gives that
threshold.

### Cards that change

A card that changes after it was posted keeps its state in its flags under one key and is drawn
again from it. Register the kind of card once, at load, on every client - the active GM redraws
cards for users who may not edit them:

```js
const { chat } = game.eclipsephase.api;
chat.registerCard("myModule-vote", {
  render: state => renderTemplate("modules/my-module/vote.html", state),
  mutations: { vote: (state, { name }) => ({ ...state, votes: [...state.votes, name] }) }
});

const state = { votes: [] };
await ChatMessage.create({ content: await chat.renderCard("myModule-vote", state), flags: { eclipsephase: { "myModule-vote": state } } });

await chat.updateCard(message, "myModule-vote", "vote", { name: "Ana" });   // or "merge" with fields
```

`updateCard(message, key, mutation, payload, { extra })` runs the change on the card's current
state, redraws it and writes content and state in one update, together with any `extra` update
fields. Changes to one card run one after another, so changes arriving together are all kept. A
user who may not edit the card sends the change to the active GM.

## Module sub-types for your own document types

Foundry lets a module declare its own Actor or Item sub-type without touching this system's
`template.json`. In your module's `module.json`:

```json
{
  "documentTypes": {
    "Actor": { "myType": {} }
  }
}
```

Foundry namespaces the type id as `<your-module-id>.myType`. In your module's `init`:

```js
CONFIG.Actor.dataModels["my-module.myType"] = class extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return { /* your fields */ };
  }
};

foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, "my-module", MySheet, {
  types: ["my-module.myType"],
  makeDefault: true
});
```

`EPactor`/`EPitem` still run for a document of your type (Foundry routes every Actor through the
system's document class), but `EPactor.prepareData()` returns immediately for any type outside
`EPactor.MANAGED_TYPES` (`character`, `npc`, `goon`), so it never touches your data. There is no
built-in way to convert an existing document from a system type to a module type or back -
migrating one requires an explicit `update({ type, system: _replace({...}) })` (`_replace` is
Foundry's shorthand global for `foundry.data.operators.ForcedReplacement.create`), since a bare
`update({type})` fails silently in v14: no exception is thrown, but the type never changes.

## Minimal example module

```json
// module.json
{
  "id": "eclipsephase-example",
  "title": "Eclipse Phase Example",
  "version": "1.0.0",
  "compatibility": { "minimum": "14" },
  "relationships": {
    "systems": [{ "id": "eclipsephase", "type": "system", "compatibility": { "minimum": "2.5" } }]
  },
  "esmodules": ["module.js"]
}
```

```js
// module.js
Hooks.once("eclipsephase.ready", (ep) => {
  if (foundry.utils.isNewerVersion("2.5", ep.version)) {
    ui.notifications.error("Eclipse Phase Example requires system version 2.5 or later.");
    return;
  }

  ep.api.registry.registerPoolOption({
    value: "exampleIgnore",
    label: "eclipsephase-example.rollDialog.exampleIgnore",
    when: context => context.rolledFrom === "exampleRoll"
  });

  Hooks.on("eclipsephase.postRoll", (rollContext) => {
    console.log("Example module saw a roll:", rollContext.rolledFrom);
  });
});
```
