import { SENSES, SENSE_KEY, HIDDEN_KEY, SIGHT_SENSE, ALL_ROUND, ENHANCED_VISION, ENHANCED_RANGE, BODY_KINDS, configured } from "../canvas/senses.js";
import { TACNET_KEY, TACNET_SECRETS } from "../common/morp-functions.js";

// The section Visual Modifier of an item's Effects tab: rows that give the item's bearer a sight
// or sense, or hide the bearer from one. The rows are the changes of one effect kept on the item.

// The flag that marks the effect the editor keeps.
export const VISUAL_FLAG = "visualModifier";

// The choice of a sight or sense under a name of its own.
export const CUSTOM = "custom";

// The states a sight or sense can need or be highlighted by.
const STATES = Object.freeze([ENHANCED_VISION, ALL_ROUND]);

// What a row can switch on that is neither a sight nor a sense: the states, and the tacnet.
const TACNET = TACNET_KEY.slice(SENSE_KEY.length);
const ENHANCEMENTS = Object.freeze([...STATES, TACNET]);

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
 * The kinds of row. A row writes one value onto its bearer.
 * - prefix: the change key up to the row's id
 * - target: whom it works on
 * - operator: how the change is applied
 */
export const ROW_KINDS = Object.freeze({
  sense: Object.freeze({ prefix: SENSE_KEY, target: "self", operator: "override" }),
  hidden: Object.freeze({ prefix: HIDDEN_KEY, target: "self", operator: "override" })
});

/**
 * What a row of a kind can be set to.
 * @param {String} kind - "sense" or "hidden"
 * @returns {String[]} For a sense the system's sights and senses, then the states and the tacnet; for hiding plain sight first
 */
export function rowChoices(kind) {
  return kind === "hidden" ? [SIGHT_SENSE, ...Object.keys(SENSES)] : [...Object.keys(SENSES), ...ENHANCEMENTS];
}

/**
 * A sight or sense in the terms its details are edited in.
 * @param {Object} sense - The sight or sense
 * @returns {{range: Number, extra: Number, forward: Boolean, through: Boolean, weakens: Number|null, shadows: Boolean, bodies: String[], echoes: Boolean, findsInvisible: Boolean, targets: String, needs: String[], highlightedBy: String[]}} Its details. weakens: walls passed before it loses reach, null when it never does; bodies: empty for every body
 */
export function senseDetails(sense) {
  return {
    range: sense.range,
    extra: sense.extra ?? 0,
    forward: !!sense.forward,
    through: sense.walls !== "block",
    weakens: sense.walls === "halve" ? sense.free ?? 0 : null,
    shadows: !!sense.shadows,
    bodies: sense.shadows ? BODY_KINDS.filter(kind => sense.bodies?.includes(kind)) : [],
    echoes: !!sense.echoes,
    findsInvisible: !!sense.findsInvisible,
    targets: sense.targets ?? "",
    needs: [...(sense.needs ?? [])].sort(),
    highlightedBy: [...(sense.highlightedBy ?? [])].sort()
  };
}

/**
 * Whether an effect makes a sight (draws the map) or a sense (only finds others).
 * @param {String} effect - The system's sight or sense whose effect it is
 * @returns {String} "sight" or "sense"
 */
export function kindOf(effect) {
  return SENSES[effect]?.kind ?? "sight";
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
    effect, label, range: details.range, extra: kindOf(effect) === "sight" ? details.extra : 0, forward: details.forward, walls, free: walls === "halve" ? details.weakens : 0,
    shadows: details.shadows, bodies: details.shadows ? [...details.bodies] : [], echoes: details.echoes, findsInvisible: details.findsInvisible, targets: details.targets,
    needs: [...details.needs], highlightedBy: [...details.highlightedBy]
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
 * Whether a change hides its bearer from a sight or sense.
 * @param {Object} change - The change
 * @returns {Boolean} True when it does
 */
const isHiding = change => !!change.key?.startsWith(ROW_KINDS.hidden.prefix);

/**
 * The rows an effect's changes stand for. Everything the bearer is hidden from is one row.
 * @param {Object[]} changes - The effect's changes
 * @returns {{index: Number, kind: String, id: String, ids: String[], choice: String, sense: Object, label: String, diverges: Boolean}[]} Per row its change index and kind. A sense row: id, choice, the sight or sense, its own name, and whether it differs from the system's. The hiding row: ids
 */
export function visualRows(changes) {
  const rows = [];
  let hiding = null;
  Array.from(changes ?? []).forEach((change, index) => {
    const kind = Object.keys(ROW_KINDS).find(name => change.key?.startsWith(ROW_KINDS[name].prefix));
    if (!kind) return;
    const id = change.key.slice(ROW_KINDS[kind].prefix.length);
    if (kind === "hidden") {
      if (hiding) hiding.ids.push(id);
      else rows.push(hiding = { index, kind, ids: [id] });
      return;
    }
    if (ENHANCEMENTS.includes(id)) {
      rows.push({ index, kind, id, choice: id, value: change.value });
      return;
    }
    const sense = configured(change.value) ?? SENSES[id];
    if (!sense) return;
    const standard = !!SENSES[id];
    rows.push({ index, kind, id, choice: standard ? id : CUSTOM, sense, label: sense.label ?? "", diverges: standard && sense !== SENSES[id] });
  });
  return rows;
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
 * Adds a row. A sense row takes the first free choice, or a name of its own when all are taken.
 * The hiding row starts with plain sight; there is only one.
 * @param {Object[]} changes - The effect's changes
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The id for a sight or sense of its own
 * @returns {Object[]} The changes with the row
 */
export function addRow(changes, kind, newId) {
  if (kind === "hidden") return changes.some(isHiding) ? changes : [...changes, rowChange(kind, rowChoices(kind)[0])];
  const used = visualRows(changes).filter(row => row.kind === kind).map(row => row.id);
  const free = rowChoices(kind).find(id => !used.includes(id));
  if (free) return [...changes, rowChange(kind, free)];
  const [first] = Object.keys(SENSES);
  return [...changes, rowChange(kind, newId, detailsValue(senseDetails(SENSES[first]), first))];
}

/**
 * Adds a sight or sense to the hiding row, or takes it off. The last one stays.
 * @param {Object[]} changes - The effect's changes
 * @param {String} id - The sight or sense
 * @param {Boolean} on - Whether to hide from it
 * @returns {Object[]} The changes with it
 */
export function hideFrom(changes, id, on) {
  const { key } = rowChange("hidden", id);
  const has = changes.some(change => change.key === key);
  if (!on) return has && changes.filter(isHiding).length > 1 ? changes.filter(change => change.key !== key) : changes;
  if (has || !rowChoices("hidden").includes(id)) return changes;
  const after = changes.findLastIndex(isHiding) + 1 || changes.length;
  return [...changes.slice(0, after), rowChange("hidden", id), ...changes.slice(after)];
}

/**
 * Sets a row to another choice. One of the system's replaces what the row said; a name of its
 * own keeps it.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - The row's change index
 * @param {String} choice - The choice
 * @param {{newId: String, label: String}} [own] - For a name of its own: the id to write to, and the name shown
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
 * Writes the details of a row's sight or sense. One of the system's with unchanged details
 * stays a plain `true`.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - The row's change index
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
 * The secret key a tacnet row names.
 * @param {*} value - What the row writes
 * @returns {String} The key, empty for the key of the bearer's side
 */
export const secretKey = value => (value === true || value === "true" || value === undefined || value === null ? "" : String(value).trim());

/**
 * How far the enhanced vision of a row sees clearly.
 * @param {*} value - What the row writes
 * @returns {Number} Metres
 */
export function clearRange(value) {
  const own = typeof value === "boolean" ? NaN : Number(value);
  return Number.isFinite(own) && own > 0 ? own : ENHANCED_RANGE;
}

/**
 * Sets what the row of enhanced vision or of the tacnet says: a range in metres, or a secret
 * key. The usual range and no key stay a plain `true`.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - The row's change index
 * @param {String|Number} entered - What was entered
 * @returns {Object[]} The changes with the row set
 */
export function setValue(changes, index, entered) {
  const row = visualRows(changes).find(entry => entry.index === index);
  if (row?.id !== TACNET && row?.id !== ENHANCED_VISION) return changes;
  const range = Math.floor(Number(entered));
  const value = row.id === TACNET ? secretKey(entered) || true : range > 0 && range !== ENHANCED_RANGE ? range : true;
  return changes.map((entry, at) => (at === index ? { ...entry, value } : entry));
}

/**
 * Turns a row into the other kind, in its place. A sense row stays as it is where there is a
 * hiding row already.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - The row's change index
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The id for a sight or sense of its own
 * @returns {Object[]} The changes with the row turned
 */
export function retypeRow(changes, index, kind, newId) {
  const row = visualRows(changes).find(entry => entry.index === index);
  if (!row || row.kind === kind) return changes;
  const rest = removeRow(changes, index);
  const added = addRow(rest, kind, newId);
  if (added.length === rest.length) return changes;
  return [...rest.slice(0, index), added.at(-1), ...rest.slice(index)];
}

/**
 * Removes a row; the hiding row with everything it hides from.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - The row's change index
 * @returns {Object[]} The changes without it
 */
export function removeRow(changes, index) {
  const row = visualRows(changes).find(entry => entry.index === index);
  return row?.kind === "hidden" ? changes.filter(change => !isHiding(change)) : changes.filter((entry, at) => at !== index);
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
 * The effects an item lists under Custom Effects: all but the one the editor keeps.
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
 * The template data of the rows on an item's Effects tab.
 * @param {Item} item - The item
 * @returns {{rows: Object[]}|null} The rows with their choices; null for an item type without the section
 */
export function visualContext(item) {
  if (!VISUAL_TYPES.includes(item.type)) return null;
  const rows = visualRows(visualChanges(item));
  const text = key => game.i18n.localize(`ep2e.item.visual.${key}`);
  const name = id => game.i18n.localize(`ep2e.senses.${id === SIGHT_SENSE ? "normal" : id}`);
  const taken = rows.filter(row => row.kind === "sense").map(row => row.id);
  const hides = rows.some(row => row.kind === "hidden");
  const option = row => id => ({ value: id, label: `${name(id)}${row.diverges && id === row.id ? " *" : ""}`, selected: id === row.choice, disabled: id !== row.id && taken.includes(id) });
  const entry = id => ({ value: id, label: name(id) });
  const usualKey = item.actor ? (item.actor.hasPlayerOwner ? TACNET_SECRETS.player : TACNET_SECRETS.other) : `${TACNET_SECRETS.player} / ${TACNET_SECRETS.other}`;
  return {
    rows: rows.map(row => {
      const hidden = row.kind === "hidden";
      const types = [{ value: "sense", label: text("typeSense"), selected: !hidden, disabled: false }, { value: "hidden", label: text("typeHidden"), selected: hidden, disabled: !hidden && hides }];
      if (hidden) {
        const known = rowChoices("hidden");
        return {
          index: row.index, kind: row.kind, hidden, types, listLabel: text("typeHidden"), details: false, diverges: false, footnote: text("diverges"), noted: false,
          pills: [...known.filter(id => row.ids.includes(id)), ...row.ids.filter(id => !known.includes(id))].map(entry),
          removable: row.ids.length > 1,
          options: known.filter(id => !row.ids.includes(id)).map(entry)
        };
      }
      return {
        ...row,
        hidden,
        details: !!row.sense || row.id === ENHANCED_VISION,
        diverges: !!row.diverges,
        key: row.id === TACNET ? { value: secretKey(row.value), placeholder: usualKey } : null,
        footnote: text(row.id === TACNET ? "tacnetHint" : "diverges"),
        noted: !!row.diverges || row.id === TACNET,
        types,
        listLabel: text("typeSense"),
        groups: [{ label: text("groupSenses"), options: Object.keys(SENSES).map(option(row)) }, { label: text("groupStates"), options: ENHANCEMENTS.map(option(row)) }],
        custom: { value: CUSTOM, label: row.choice === CUSTOM && row.label ? `${text("custom")}: ${row.label}` : text("custom"), selected: row.choice === CUSTOM }
      };
    })
  };
}

/**
 * Writes the rows into the effect the editor keeps: made with the first row, removed with the last.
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
 * Draws a multiple choice as a combobox with pills and keeps it up to date.
 * @param {HTMLElement} widget - The combobox
 * @param {Set<String>} chosen - What is chosen, changed in place
 * @param {Function} pills - multiSelectPills
 * @param {{choices: String[], label: Function, empty: String, add: String, locked: Function}} options - The choices, their labels, the placeholder without and with pills, and whether the choice is locked right now
 * @returns {Function} Draws it anew
 */
function choicePills(widget, chosen, pills, { choices, label, empty, add, locked = () => false }) {
  const make = (tag, className, content = "") => Object.assign(document.createElement(tag), { className, textContent: content });
  const store = {
    update: async changes => {
      for (const [path, on] of Object.entries(changes)) chosen[on ? "add" : "delete"](path.split(".")[1]);
      draw();
    }
  };
  const draw = () => {
    widget.replaceChildren();
    for (const choice of choices.filter(each => chosen.has(each))) {
      const pill = widget.appendChild(make("span", "multiselect-pill", label(choice)));
      if (!locked()) pill.appendChild(make("a", "multiselect-pill-remove", "\u00d7")).dataset.key = choice;
    }
    const input = widget.appendChild(Object.assign(make("input", "multiselect-input"), { type: "text", placeholder: chosen.size ? add : empty, disabled: locked() }));
    input.id = widget.dataset.field;
    const list = widget.appendChild(make("div", "multiselect-dropdown noShow"));
    for (const choice of choices.filter(each => !chosen.has(each))) Object.assign(list.appendChild(make("a", "multiselect-option", label(choice))).dataset, { key: choice, value: label(choice) });
    pills(widget.parentElement, store);
  };
  draw();
  return draw;
}

/**
 * Asks for the details of a row's sight or sense.
 * @param {Object} row - The row, as visualRows gives it
 * @param {Function} pills - multiSelectPills
 * @returns {Promise<{details: Object, effect: String, label: String}|null>} What was entered, null when cancelled
 */
async function askDetails(row, pills) {
  const own = row.choice === CUSTOM;
  const details = senseDetails(row.sense);
  const name = id => game.i18n.localize(`ep2e.senses.${id}`);
  const text = key => game.i18n.localize(`ep2e.item.visual.dialog.${key}`);
  const [bodies, needs, highlightedBy] = [details.bodies, details.needs, details.highlightedBy].map(list => new Set(list));
  const others = [...Object.keys(SENSES), ...STATES];
  const content = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/item/visual-details-dialog.hbs", {
    own, details, label: row.label,
    title: own ? row.label || game.i18n.localize("ep2e.item.visual.custom") : name(row.id),
    extra: details.extra || "",
    weakens: details.weakens ?? "",
    effects: Object.keys(SENSES).map(id => ({ value: id, label: name(id), selected: id === (row.sense.effect ?? row.id) }))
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
          const field = button.form.elements;
          const through = field.through.checked;
          return {
            label: field.label?.value.trim() ?? "",
            effect: field.effect?.value,
            details: {
              range: Math.max(1, Number(field.range.value) || 0),
              extra: field.extra.disabled ? 0 : Math.max(0, Number(field.extra.value) || 0),
              forward: field.field.value === "forward",
              through,
              weakens: through && field.weakens.value !== "" ? Math.max(0, Math.floor(Number(field.weakens.value) || 0)) : null,
              shadows: field.shadows.checked,
              bodies: field.shadows.checked ? BODY_KINDS.filter(kind => bodies.has(kind)) : [],
              echoes: field.echoes.checked,
              findsInvisible: field.findsInvisible.checked,
              targets: field.targets.value,
              needs: [...needs].sort(),
              highlightedBy: [...highlightedBy].sort()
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
      const find = selector => dialog.element.querySelector(selector);
      const [through, weakens, shadows, extra, effect] = ['input[name="through"]', 'input[name="weakens"]', 'input[name="shadows"]', 'input[name="extra"]', 'select[name="effect"]'].map(find);
      const draw = choicePills(find(".visual-bodies"), bodies, pills, { choices: BODY_KINDS, label: kind => text(`body.${kind}`), empty: text("bodiesAll"), add: text("bodiesAdd"), locked: () => !shadows.checked });
      choicePills(find(".visual-needs"), needs, pills, { choices: others.filter(id => id !== row.id), label: name, empty: text("needsNone"), add: text("choiceAdd") });
      choicePills(find(".visual-highlighted"), highlightedBy, pills, { choices: others, label: name, empty: text("highlightedByNone"), add: text("choiceAdd") });
      const sync = () => {
        weakens.disabled = !through.checked;
        extra.disabled = kindOf(effect?.value ?? row.sense.effect ?? row.id) !== "sight";
        find(".visual-bodies").classList.toggle("visual-locked", !shadows.checked);
        draw();
      };
      for (const input of [through, shadows, effect]) input?.addEventListener("change", sync);
      sync();
    }
  });
  return result ?? null;
}

/**
 * Asks how far a row's enhanced vision sees clearly.
 * @param {Object} row - The row, as visualRows gives it
 * @returns {Promise<Number|null>} Metres, null when cancelled
 */
async function askRange(row) {
  const content = await foundry.applications.handlebars.renderTemplate("systems/eclipsephase/templates/item/visual-details-dialog.hbs", {
    rangeOnly: true, title: game.i18n.localize(`ep2e.senses.${row.id}`), details: { range: clearRange(row.value) }, rangeHint: game.i18n.localize("ep2e.item.visual.dialog.enhancedHint")
  });
  const range = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("ep2e.item.visual.dialog.title") },
    classes: ["ep2e-primary-right"],
    content,
    buttons: [
      { action: "save", label: game.i18n.localize("ep2e.item.visual.dialog.save"), default: true, callback: (event, button) => Math.max(1, Number(button.form.elements.range.value) || 0) },
      { action: "cancel", label: game.i18n.localize("ep2e.roll.dialog.button.cancel"), callback: () => null }
    ],
    position: { width: 480 },
    modal: true,
    rejectClose: false
  });
  return range ?? null;
}

/**
 * Wires the rows on an item's Effects tab. Their inputs stop the change event, so the sheet's
 * form does not take what belongs to the effect; for the same reason the hiding row's combobox
 * names its data-path only while it is wired.
 * @param {HTMLElement} html - The sheet's element
 * @param {Item} item - The item
 * @param {Function} pills - multiSelectPills
 * @returns {void}
 */
export function registerVisualModifier(html, item, pills) {
  const indexOf = element => Number(element.closest(".visual-row").dataset.index);
  html.querySelectorAll(".visual-add").forEach(button => button.addEventListener("click", event => {
    event.preventDefault();
    writeRows(item, addRow(visualChanges(item), "sense", `own${foundry.utils.randomID(8)}`));
  }));
  html.querySelectorAll(".visual-type").forEach(select => select.addEventListener("change", event => {
    event.stopPropagation();
    writeRows(item, retypeRow(visualChanges(item), indexOf(select), select.value, `own${foundry.utils.randomID(8)}`));
  }));
  html.querySelectorAll(".visual-delete").forEach(button => button.addEventListener("click", event => {
    event.preventDefault();
    writeRows(item, removeRow(visualChanges(item), indexOf(button)));
  }));
  html.querySelectorAll(".visual-choice").forEach(select => select.addEventListener("change", event => {
    event.stopPropagation();
    const changes = visualChanges(item);
    const row = visualRows(changes).find(entry => entry.index === indexOf(select));
    const label = SENSES[row.id] ? game.i18n.localize(`ep2e.senses.${row.id}`) : "";
    writeRows(item, chooseRow(changes, row.index, select.value, { newId: `own${foundry.utils.randomID(8)}`, label }));
  }));
  html.querySelectorAll(".visual-hidden-pills").forEach(widget => {
    const store = {
      update: async switched => {
        for (const [path, on] of Object.entries(switched)) await writeRows(item, hideFrom(visualChanges(item), path.split(".")[1], on));
      }
    };
    widget.dataset.path = "hidden";
    pills(widget.parentElement, store);
    delete widget.dataset.path;
    widget.querySelector(".multiselect-input")?.addEventListener("change", event => event.stopPropagation());
  });
  html.querySelectorAll(".visual-details").forEach(button => button.addEventListener("click", async event => {
    event.preventDefault();
    const index = indexOf(button);
    const row = visualRows(visualChanges(item)).find(entry => entry.index === index);
    if (row.id === ENHANCED_VISION) {
      const range = await askRange(row);
      if (range) await writeRows(item, setValue(visualChanges(item), index, range));
      return;
    }
    const entered = await askDetails(row, pills);
    if (entered) await writeRows(item, setDetails(visualChanges(item), index, entered.details, entered));
  }));
  html.querySelectorAll(".visual-key").forEach(input => input.addEventListener("change", event => {
    event.stopPropagation();
    writeRows(item, setValue(visualChanges(item), indexOf(input), input.value));
  }));
}
