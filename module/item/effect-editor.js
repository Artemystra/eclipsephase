import { SENSES, SENSE_KEY, HIDDEN_KEY, SIGHT_SENSE, ALL_ROUND, ENHANCED_VISION, configured } from "../canvas/senses.js";

// What an item's Effects tab lets a GM put together without typing keys: for now what its bearer
// perceives with and what it is hidden from. Its rows are the changes of one effect that the editor
// keeps on the item.

// The flag that marks the effect the editor keeps.
export const VISUAL_FLAG = "visualModifier";

// The choice of a sight or sense under a name of its own.
export const CUSTOM = "custom";

// What a row can switch on that is neither a sight nor a sense.
const STATES = Object.freeze([ENHANCED_VISION, ALL_ROUND]);

// The item types whose Effects tab shows the rows.
const VISUAL_TYPES = Object.freeze(["ware", "gear", "armor", "traits", "aspect", "rangedWeapon", "ccWeapon"]);

// The item types whose sheet is laid out in four columns; every other in three.
const WIDE_TYPES = Object.freeze(["rangedWeapon", "ccWeapon", "drug", "vehicle", "ammo", "grenade", "morph"]);

/**
 * How an item's Effects tab is laid out: in the columns of the item's sheet.
 * @param {String} type - The item's type
 * @returns {{columns: Number, wide: Boolean}} The number of columns, and whether a field may take two of them
 */
export function tabLayout(type) {
  const wide = WIDE_TYPES.includes(type);
  return { columns: wide ? 4 : 3, wide };
}

/**
 * The kinds of row. A kind fixes what its rows leave no choice about: a row always writes one value
 * onto its bearer, in place of whatever was there.
 * - prefix: where its change writes to; what follows is the row's id
 * - target: whom it works on
 * - operator: how its change is applied
 */
export const ROW_KINDS = Object.freeze({
  sense: Object.freeze({ prefix: SENSE_KEY, target: "self", operator: "override" }),
  hidden: Object.freeze({ prefix: HIDDEN_KEY, target: "self", operator: "override" })
});

/**
 * What a row of a kind can be set to without details of its own.
 * @param {String} kind - "sense" or "hidden"
 * @returns {String[]} The system's sights and senses, then the states for a sense; plain sight first for hiding
 */
export function rowChoices(kind) {
  return kind === "hidden" ? [SIGHT_SENSE, ...Object.keys(SENSES)] : [...Object.keys(SENSES), ...STATES];
}

/**
 * A sight or sense in the terms its details are edited in.
 * @param {Object} sense - What the sight or sense is like
 * @returns {{kind: String, range: Number, forward: Boolean, through: Boolean, weakens: Number|null, shadows: Boolean, echoes: Boolean, findsInvisible: Boolean, targets: String, needs: String[]}} Its details: weakens is the number of walls it passes before it loses reach, null when it never does
 */
export function senseDetails(sense) {
  return {
    kind: sense.kind,
    range: sense.range,
    forward: !!sense.forward,
    through: sense.walls !== "block",
    weakens: sense.walls === "halve" ? sense.free ?? 0 : null,
    shadows: !!sense.shadows,
    echoes: !!sense.echoes,
    findsInvisible: !!sense.findsInvisible,
    targets: sense.targets ?? "",
    needs: [...(sense.needs ?? [])].sort()
  };
}

/**
 * The configuration an effect writes for a sight or sense with these details.
 * @param {Object} details - As senseDetails gives them
 * @param {String} effect - The system's sight or sense whose effect it has
 * @param {String} [label] - Its own name
 * @returns {Object} The configuration
 */
export function detailsValue(details, effect, label = "") {
  const walls = !details.through ? "block" : details.weakens === null ? "ignore" : "halve";
  return {
    effect, label, kind: details.kind, range: details.range, forward: details.forward, walls, free: walls === "halve" ? details.weakens : 0,
    shadows: details.shadows, echoes: details.echoes, findsInvisible: details.findsInvisible, targets: details.targets, needs: [...details.needs]
  };
}

/**
 * Whether details differ from those of the system's sight or sense of a name.
 * @param {String} id - The system's sight or sense
 * @param {Object} details - As senseDetails gives them
 * @returns {Boolean} True when they differ
 */
export function diverges(id, details) {
  return JSON.stringify(senseDetails(configured(detailsValue(details, id)))) !== JSON.stringify(senseDetails(SENSES[id]));
}

/**
 * The rows an effect's changes stand for.
 * @param {Object[]} changes - The effect's changes
 * @returns {{index: Number, kind: String, id: String, choice: String, sense: Object, label: String, diverges: Boolean}[]} Per row which change it is, its kind, what it writes to and what its choice shows; a sight or sense also what it is like, its own name, and whether it differs from the system's of that name
 */
export function visualRows(changes) {
  return Array.from(changes ?? []).flatMap((change, index) => {
    const kind = Object.keys(ROW_KINDS).find(name => change.key?.startsWith(ROW_KINDS[name].prefix));
    if (!kind) return [];
    const id = change.key.slice(ROW_KINDS[kind].prefix.length);
    if (kind === "hidden" || STATES.includes(id)) return [{ index, kind, id, choice: id }];
    const sense = configured(change.value) ?? SENSES[id];
    if (!sense) return [];
    const standard = !!SENSES[id];
    return [{ index, kind, id, choice: standard ? id : CUSTOM, sense, label: sense.label ?? "", diverges: standard && sense !== SENSES[id] }];
  });
}

/**
 * The change a row writes.
 * @param {String} kind - The row's kind
 * @param {String} id - What it writes to
 * @param {*} [value] - What it writes
 * @returns {Object} The change
 */
const rowChange = (kind, id, value = true) => ({ key: `${ROW_KINDS[kind].prefix}${id}`, type: ROW_KINDS[kind].operator, value });

/**
 * Adds a row: the first choice of its kind no row has yet. Where every sight and sense is taken, a
 * new sense row is one under a name of its own.
 * @param {Object[]} changes - The effect's changes
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The name for a sight or sense of its own
 * @returns {Object[]} The changes with the row
 */
export function addRow(changes, kind, newId) {
  const used = visualRows(changes).filter(row => row.kind === kind).map(row => row.id);
  const free = rowChoices(kind).find(id => !used.includes(id));
  if (free) return [...changes, rowChange(kind, free)];
  const [first] = Object.keys(SENSES);
  return kind === "sense" ? [...changes, rowChange(kind, newId, detailsValue(senseDetails(SENSES[first]), first))] : changes;
}

/**
 * Sets a row to another choice. One of the system's loads that one and drops whatever the row said
 * before; a name of its own goes on with what the row says.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
 * @param {String} choice - The choice
 * @param {{newId: String, label: String}} [own] - For a name of its own: the name to write to, and the name shown
 * @returns {Object[]} The changes with the row set
 */
export function chooseRow(changes, index, choice, { newId, label = "" } = {}) {
  const row = visualRows(changes).find(entry => entry.index === index);
  if (!row) return changes;
  let next = rowChange(row.kind, choice);
  if (choice === CUSTOM) {
    const effect = row.sense?.effect ?? (SENSES[row.id] ? row.id : Object.keys(SENSES)[0]);
    next = rowChange("sense", newId, detailsValue(senseDetails(row.sense ?? SENSES[effect]), effect, label));
  }
  return changes.map((entry, at) => (at === index ? { ...entry, ...next } : entry));
}

/**
 * Writes the details of a row's sight or sense. One of the system's that says nothing different
 * stays that one.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
 * @param {Object} details - As senseDetails gives them
 * @param {{effect: String, label: String}} [own] - For a name of its own: its effect and the name shown
 * @returns {Object[]} The changes with the details
 */
export function setDetails(changes, index, details, { effect, label } = {}) {
  const row = visualRows(changes).find(entry => entry.index === index);
  if (!row?.sense) return changes;
  const value = SENSES[row.id] ? (diverges(row.id, details) ? detailsValue(details, row.id) : true) : detailsValue(details, effect, label);
  return changes.map((entry, at) => (at === index ? { ...entry, value } : entry));
}

/**
 * Turns a row into one of another kind: the first choice of that kind no row has yet. A row stays
 * as it is where that kind has no choice left.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The name for a sight or sense of its own
 * @returns {Object[]} The changes with the row turned
 */
export function retypeRow(changes, index, kind, newId) {
  const row = visualRows(changes).find(entry => entry.index === index);
  if (!row || row.kind === kind) return changes;
  const added = addRow(removeRow(changes, index), kind, newId);
  if (added.length !== changes.length) return changes;
  return changes.map((entry, at) => (at === index ? { ...entry, ...added.at(-1) } : entry));
}

/**
 * Takes a row away.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
 * @returns {Object[]} The changes without it
 */
export function removeRow(changes, index) {
  return changes.filter((entry, at) => at !== index);
}

/**
 * The effect the editor keeps on an item.
 * @param {Item} item - The item
 * @returns {ActiveEffect|undefined} The effect, none before the first row
 */
function visualEffect(item) {
  return Array.from(item.effects ?? []).find(effect => effect.flags?.eclipsephase?.[VISUAL_FLAG]);
}

/**
 * The effects an item lists as its own: every one but the effect the editor keeps, whose rows show
 * in their own section.
 * @param {Item} item - The item
 * @returns {ActiveEffect[]} The effects to list
 */
export function customEffects(item) {
  return Array.from(item.effects ?? []).filter(effect => !effect.flags?.eclipsephase?.[VISUAL_FLAG]);
}

/**
 * The changes of the effect the editor keeps, as plain data.
 * @param {Item} item - The item
 * @returns {Object[]} The changes, none before the first row
 */
function visualChanges(item) {
  return visualEffect(item)?.toObject().system?.changes ?? [];
}

/**
 * What the rows on an item's Effects tab show.
 * @param {Item} item - The item
 * @returns {{rows: Object[]}|null} The rows with the choices of their kind and of what they are set to; null for an item that has no such rows
 */
export function visualContext(item) {
  if (!VISUAL_TYPES.includes(item.type)) return null;
  const rows = visualRows(visualChanges(item));
  const text = key => game.i18n.localize(`ep2e.item.visual.${key}`);
  const name = id => game.i18n.localize(`ep2e.senses.${id === SIGHT_SENSE ? "normal" : id}`);
  const taken = kind => rows.filter(row => row.kind === kind).map(row => row.id);
  const canHide = taken("hidden").length < rowChoices("hidden").length;
  const option = row => id => ({ value: id, label: `${name(id)}${row.diverges && id === row.id ? " *" : ""}`, selected: id === row.choice, disabled: id !== row.id && taken(row.kind).includes(id) });
  return {
    rows: rows.map(row => {
      const hidden = row.kind === "hidden";
      return {
        ...row,
        details: !!row.sense,
        diverges: !!row.diverges,
        types: [{ value: "sense", label: text("typeSense"), selected: !hidden, disabled: false }, { value: "hidden", label: text("typeHidden"), selected: hidden, disabled: !hidden && !canHide }],
        listLabel: text(hidden ? "typeHidden" : "typeSense"),
        groups: hidden
          ? [{ label: "", options: rowChoices("hidden").map(option(row)) }]
          : [{ label: text("groupSenses"), options: Object.keys(SENSES).map(option(row)) }, { label: text("groupStates"), options: STATES.map(option(row)) }],
        custom: hidden ? null : { value: CUSTOM, label: row.choice === CUSTOM && row.label ? `${text("custom")}: ${row.label}` : text("custom"), selected: row.choice === CUSTOM }
      };
    })
  };
}

/**
 * Writes the rows onto the item: into the effect the editor keeps, which is made with the first row
 * and removed with the last.
 * @param {Item} item - The item
 * @param {Object[]} changes - The changes the rows stand for
 * @returns {Promise<*>} Done when written
 */
async function writeRows(item, changes) {
  const effect = visualEffect(item);
  if (!changes.length) return effect?.delete();
  if (effect) return effect.update({ "system.changes": changes });
  return item.createEmbeddedDocuments("ActiveEffect", [{
    name: game.i18n.localize("ep2e.item.visual.effectName"), img: item.img, type: "base", disabled: false, transfer: true,
    system: { changes }, flags: { eclipsephase: { [VISUAL_FLAG]: true } }
  }]);
}

/**
 * Asks for the details of a row's sight or sense.
 * @param {Object} row - The row, as visualRows gives it
 * @returns {Promise<{details: Object, effect: String, label: String}|null>} What was entered, null when cancelled
 */
async function askDetails(row) {
  const own = row.choice === CUSTOM;
  const details = senseDetails(row.sense);
  const name = id => game.i18n.localize(`ep2e.senses.${id}`);
  const content = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/item/visual-details-dialog.hbs", {
    own, details, label: row.label,
    title: own ? row.label || game.i18n.localize("ep2e.item.visual.custom") : name(row.id),
    weakens: details.weakens ?? "",
    effects: Object.keys(SENSES).map(id => ({ value: id, label: name(id), selected: id === (row.sense.effect ?? row.id) })),
    needs: [ENHANCED_VISION, ...Object.keys(SENSES)].filter(id => id !== row.id).map(id => ({ value: id, label: name(id), checked: details.needs.includes(id) }))
  });
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ep2e.item.visual.dialog.title") },
    classes: ["ep2e-primary-right"],
    content,
    buttons: [
      {
        action: "save",
        label: game.i18n.localize("ep2e.item.visual.dialog.save"),
        default: true,
        callback: (event, button) => {
          const form = button.form;
          const field = form.elements;
          const through = field.through.checked;
          return {
            label: field.label?.value.trim() ?? "",
            effect: field.effect?.value,
            details: {
              kind: field.kind.value,
              range: Math.max(1, Number(field.range.value) || 0),
              forward: field.field.value === "forward",
              through,
              weakens: through && field.weakens.value !== "" ? Math.max(0, Math.floor(Number(field.weakens.value) || 0)) : null,
              shadows: field.shadows.checked,
              echoes: field.echoes.checked,
              findsInvisible: field.findsInvisible.checked,
              targets: field.targets.value,
              needs: Array.from(form.querySelectorAll('input[name="needs"]:checked'), box => box.value).sort()
            }
          };
        }
      },
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => null }
    ],
    position: { width: 480 },
    modal: true,
    rejectClose: false,
    render: (event, dialog) => {
      const through = dialog.element.querySelector('input[name="through"]');
      const weakens = dialog.element.querySelector('input[name="weakens"]');
      const sync = () => { weakens.disabled = !through.checked; };
      through.addEventListener("change", sync);
      sync();
    }
  });
  return result ?? null;
}

/**
 * Makes the rows on an item's Effects tab work: adding and removing a row, setting its kind and
 * its choice, and the details of its sight or sense.
 * @param {HTMLElement} html - The sheet's element
 * @param {Item} item - The item
 * @returns {void}
 */
export function registerVisualModifier(html, item) {
  const indexOf = element => Number(element.closest(".visual-row").dataset.index);
  html.querySelectorAll(".visual-add").forEach(button => button.addEventListener("click", event => {
    event.preventDefault();
    writeRows(item, addRow(visualChanges(item), "sense", `own${foundry.utils.randomID(8)}`));
  }));
  html.querySelectorAll(".visual-type").forEach(select => select.addEventListener("change", event => {
    // The sheet's form does not take the choice: it belongs to the effect, not to the item.
    event.stopPropagation();
    writeRows(item, retypeRow(visualChanges(item), indexOf(select), select.value, `own${foundry.utils.randomID(8)}`));
  }));
  html.querySelectorAll(".visual-delete").forEach(button => button.addEventListener("click", event => {
    event.preventDefault();
    writeRows(item, removeRow(visualChanges(item), indexOf(button)));
  }));
  html.querySelectorAll(".visual-choice").forEach(select => select.addEventListener("change", event => {
    // The sheet's form does not take the choice: it belongs to the effect, not to the item.
    event.stopPropagation();
    const changes = visualChanges(item);
    const row = visualRows(changes).find(entry => entry.index === indexOf(select));
    const label = SENSES[row.id] ? game.i18n.localize(`ep2e.senses.${row.id}`) : "";
    writeRows(item, chooseRow(changes, row.index, select.value, { newId: `own${foundry.utils.randomID(8)}`, label }));
  }));
  html.querySelectorAll(".visual-details").forEach(button => button.addEventListener("click", async event => {
    event.preventDefault();
    const index = indexOf(button);
    const row = visualRows(visualChanges(item)).find(entry => entry.index === index);
    const entered = await askDetails(row);
    if (entered) await writeRows(item, setDetails(visualChanges(item), index, entered.details, entered));
  }));
}
