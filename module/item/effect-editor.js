import { SENSES, SENSE_KEY, HIDDEN_KEY, SIGHT_SENSE, ALL_ROUND, ENHANCED_VISION, BODY_KINDS, configured } from "../canvas/senses.js";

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
 * A sight or sense in the terms its details are edited in. Whether it is a sight or a sense is not
 * among them: that follows from its effect.
 * @param {Object} sense - What the sight or sense is like
 * @returns {{range: Number, extra: Number, forward: Boolean, through: Boolean, weakens: Number|null, shadows: Boolean, bodies: String[], echoes: Boolean, findsInvisible: Boolean, targets: String, needs: String[], highlightedBy: String[]}} Its details: weakens is the number of walls it passes before it loses reach, null when it never does; bodies are the kinds of body that stop it, none for every body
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
 * Whether an effect makes a sight or a sense: one that draws the map is a sight a token looks with,
 * one that only recognises others is a sense that works beside any sight.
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
 * The rows an effect's changes stand for. Everything the bearer is hidden from is one row, where
 * the first such change stands.
 * @param {Object[]} changes - The effect's changes
 * @returns {{index: Number, kind: String, id: String, ids: String[], choice: String, sense: Object, label: String, diverges: Boolean}[]} Per row which change it is and its kind. A sense row: what it writes to and what its choice shows; a sight or sense also what it is like, its own name, and whether it differs from the system's of that name. The hiding row: everything it hides from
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
    if (STATES.includes(id)) {
      rows.push({ index, kind, id, choice: id });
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
 * Adds a row. A sense row takes the first choice no row has yet, and is one under a name of its own
 * where every sight and sense is taken. The hiding row starts with plain sight; there is only one.
 * @param {Object[]} changes - The effect's changes
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The name for a sight or sense of its own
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
 * Hides the bearer from a sight or sense as well, or no longer. The last one stays: the hiding row
 * goes as a whole.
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
 * Turns a row into one of the other kind, in its place: a sense row into the hiding row, which
 * starts with plain sight, and the hiding row into a sense row with the first choice no row has
 * yet. A sense row stays as it is where there is a hiding row already.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
 * @param {String} kind - "sense" or "hidden"
 * @param {String} newId - The name for a sight or sense of its own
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
 * Takes a row away; the hiding row with everything it hides from.
 * @param {Object[]} changes - The effect's changes
 * @param {Number} index - Which change the row is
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
 * @returns {{rows: Object[]}|null} The rows with the choices of their kind and of what they are set to: a sense row its list, the hiding row what it hides from as pills and what is left to choose; null for an item that has no such rows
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
  return {
    rows: rows.map(row => {
      const hidden = row.kind === "hidden";
      const types = [{ value: "sense", label: text("typeSense"), selected: !hidden, disabled: false }, { value: "hidden", label: text("typeHidden"), selected: hidden, disabled: !hidden && hides }];
      if (hidden) {
        const known = rowChoices("hidden");
        return {
          index: row.index, kind: row.kind, hidden, types, listLabel: text("typeHidden"), details: false, diverges: false,
          // In the order of the list, whatever the order they were chosen in.
          pills: [...known.filter(id => row.ids.includes(id)), ...row.ids.filter(id => !known.includes(id))].map(entry),
          removable: row.ids.length > 1,
          options: known.filter(id => !row.ids.includes(id)).map(entry)
        };
      }
      return {
        ...row,
        hidden,
        details: !!row.sense,
        diverges: !!row.diverges,
        types,
        listLabel: text("typeSense"),
        groups: [{ label: text("groupSenses"), options: Object.keys(SENSES).map(option(row)) }, { label: text("groupStates"), options: STATES.map(option(row)) }],
        custom: { value: CUSTOM, label: row.choice === CUSTOM && row.label ? `${text("custom")}: ${row.label}` : text("custom"), selected: row.choice === CUSTOM }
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
 * Draws a choice of several as a combobox with pills, and keeps it up to date: one chosen from the
 * list becomes a pill, a pill taken away goes back into the list.
 * @param {HTMLElement} widget - The combobox
 * @param {Set<String>} chosen - What is chosen, changed in place
 * @param {Function} pills - What makes a combobox with pills work, given its element and what its choices are switched on
 * @param {{choices: String[], label: Function, empty: String, add: String, locked: Function}} options - What can be chosen, the name shown for each, the text of the field while nothing is chosen and while something is, and whether nothing can be chosen right now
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
 * @param {Function} pills - What makes a combobox with pills work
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
        // Only a sight draws a picture that can go on past its range.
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
 * Makes the rows on an item's Effects tab work: adding and removing a row, setting its kind and
 * its choice, what the hiding row hides from, and the details of a sight or sense.
 * @param {HTMLElement} html - The sheet's element
 * @param {Item} item - The item
 * @param {Function} pills - What makes a combobox with pills work, given its element and what its choices are switched on
 * @returns {void}
 */
export function registerVisualModifier(html, item, pills) {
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
  html.querySelectorAll(".visual-hidden-pills").forEach(widget => {
    // The combobox switches a choice at <path>.<key>.value.
    const store = {
      update: async switched => {
        for (const [path, on] of Object.entries(switched)) await writeRows(item, hideFrom(visualChanges(item), path.split(".")[1], on));
      }
    };
    // Named only while it is wired: the sheet wires every combobox that names a path to the item,
    // and this one writes to the effect.
    widget.dataset.path = "hidden";
    pills(widget.parentElement, store);
    delete widget.dataset.path;
    // The sheet's form does not take what is typed: it belongs to the effect, not to the item.
    widget.querySelector(".multiselect-input")?.addEventListener("change", event => event.stopPropagation());
  });
  html.querySelectorAll(".visual-details").forEach(button => button.addEventListener("click", async event => {
    event.preventDefault();
    const index = indexOf(button);
    const row = visualRows(visualChanges(item)).find(entry => entry.index === index);
    const entered = await askDetails(row, pills);
    if (entered) await writeRows(item, setDetails(visualChanges(item), index, entered.details, entered));
  }));
}
