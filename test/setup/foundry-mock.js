const fs = require("fs");
const path = require("path");

const SYSTEM_ROOT = path.resolve(__dirname, "..", "..");

// Read from the manifest rather than pinned here, so a version bump cannot leave the mock behind.
const SYSTEM_VERSION = JSON.parse(fs.readFileSync(path.join(SYSTEM_ROOT, "system.json"), "utf8")).version;

/**
 * Foundry's utils.getType: distinguishes null, Array, Set and plain objects.
 * @param {*} value - Any value
 * @returns {String} One of "null", "undefined", "Array", "Set", "Object", "number", "string", "boolean", "function" or a class name
 */
function getType(value) {
  const typeOf = typeof value;
  if (typeOf !== "object") return typeOf;
  if (value === null) return "null";
  if (Array.isArray(value)) return "Array";
  if (value instanceof Set) return "Set";
  if (value instanceof Map) return "Map";
  const ctor = Object.getPrototypeOf(value)?.constructor;
  if (!ctor || ctor === Object) return "Object";
  return ctor.name;
}

/**
 * Whether a value is a plain data object that merging should descend into.
 * @param {*} value - Any value
 * @returns {Boolean} True for plain objects only
 */
function isPlainObject(value) {
  return getType(value) === "Object";
}

/**
 * Deep clone of plain data, mirroring foundry.utils.deepClone for JSON-shaped values.
 * @param {*} value - Any value
 * @returns {*} A structural copy
 */
function deepClone(value) {
  if (Array.isArray(value)) return value.map(deepClone);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) out[key] = deepClone(value[key]);
    return out;
  }
  return value;
}

/**
 * Whether a dot-notation path exists on an object, matching foundry.utils.hasProperty.
 * @param {Object} object - The object to look in
 * @param {String} key - The dot-notation path
 * @returns {Boolean} True when the path resolves to a defined value
 */
function hasProperty(object, key) {
  if (!object || !key) return false;
  let target = object;
  for (const step of String(key).split(".")) {
    if (target === null || typeof target !== "object" || !(step in target)) return false;
    target = target[step];
  }
  return true;
}

/**
 * Recursive merge of source into target, matching foundry.utils.mergeObject with default options.
 * @param {Object} target - The object mutated in place
 * @param {Object} source - The object read from
 * @param {Object} [options] - Supports insertKeys, insertValues, overwrite and recursive
 * @returns {Object} The mutated target
 */
function mergeObject(target, source = {}, options = {}) {
  const { insertKeys = true, insertValues = true, overwrite = true, recursive = true } = options;
  for (const [key, value] of Object.entries(source)) {
    const exists = Object.prototype.hasOwnProperty.call(target, key);
    if (!exists && !insertKeys) continue;
    if (recursive && isPlainObject(value) && isPlainObject(target[key])) {
      mergeObject(target[key], value, options);
      continue;
    }
    if (exists && !overwrite) continue;
    if (!exists && isPlainObject(value) && !insertValues) continue;
    target[key] = deepClone(value);
  }
  return target;
}

/**
 * Reads a dot-path off an object.
 * @param {Object} object - The object to read from
 * @param {String} key - A dot-separated path
 * @returns {*} The value, or undefined when any segment is missing
 */
function getProperty(object, key) {
  if (!key || !object) return undefined;
  let target = object;
  for (const part of key.split(".")) {
    if (target === null || target === undefined) return undefined;
    target = target[part];
  }
  return target;
}

/**
 * Writes a dot-path on an object, creating intermediate plain objects.
 * @param {Object} object - The object to write to
 * @param {String} key - A dot-separated path
 * @param {*} value - The value to set
 * @returns {Boolean} True when the value changed
 */
function setProperty(object, key, value) {
  if (!key || !object) return false;
  const parts = key.split(".");
  let target = object;
  for (const part of parts.slice(0, -1)) {
    if (!isPlainObject(target[part])) target[part] = {};
    target = target[part];
  }
  const last = parts[parts.length - 1];
  if (target[last] === value) return false;
  target[last] = value;
  return true;
}

/**
 * Removes a dot-path from an object, the way a ForcedDeletion does on a real document.
 * @param {Object} object - The object to delete from
 * @param {String} key - A dot-separated path
 * @returns {Boolean} True when something was removed
 */
function deleteProperty(object, key) {
  if (!key || !object) return false;
  const parts = key.split(".");
  let target = object;
  for (const part of parts.slice(0, -1)) {
    if (!isPlainObject(target[part])) return false;
    target = target[part];
  }
  const last = parts[parts.length - 1];
  if (!(last in target)) return false;
  delete target[last];
  return true;
}

class DataFieldOperator {
  static get(value) {
    return value instanceof DataFieldOperator ? value.value : value;
  }
}

class ForcedDeletion extends DataFieldOperator {}

class ForcedReplacement extends DataFieldOperator {
  constructor(value) {
    super();
    this.value = value;
  }
  static create(value) {
    return new ForcedReplacement(value);
  }
}

/**
 * Turns a flattened dot-path object into a nested one.
 * @param {Object} flat - An object whose keys may be dot-paths
 * @returns {Object} The expanded object
 */
function expandObject(flat) {
  const out = {};
  for (const [key, value] of Object.entries(flat)) setProperty(out, key, value);
  return out;
}

/**
 * Semantic version comparison used for migration gating.
 * @param {String} version - The candidate version
 * @param {String} other - The version compared against
 * @returns {Boolean} True when version is strictly newer than other
 */
function isNewerVersion(version, other) {
  const parse = v => String(v ?? "").split(".").map(p => Number.parseInt(p, 10) || 0);
  const a = parse(version);
  const b = parse(other);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return false;
}

let idCounter = 0;

/**
 * Deterministic stand-in for foundry.utils.randomID so snapshots stay stable.
 * @param {Number} [length] - Ignored, kept for signature parity
 * @returns {String} A unique id within this test run
 */
function randomID(length = 16) {
  idCounter += 1;
  return `testid${String(idCounter).padStart(length - 6, "0")}`;
}

/**
 * Resets the id counter so each test file starts from the same sequence.
 * @returns {void}
 */
function resetIds() {
  idCounter = 0;
}

/**
 * Builds game.model the way Foundry's server does: only type-level templates arrays are resolved,
 * nested templates keys stay untouched data.
 * @returns {Object} A model keyed by document name and sub-type
 */
function buildModel() {
  const template = JSON.parse(fs.readFileSync(path.join(SYSTEM_ROOT, "template.json"), "utf8"));
  const model = {};
  for (const documentName of Object.keys(template)) {
    const definition = deepClone(template[documentName]);
    const templates = definition.templates || {};
    const built = {};
    for (const type of definition.types || []) {
      const typeDefinition = definition[type] || {};
      const merged = {};
      for (const name of typeDefinition.templates || []) {
        if (name in templates) mergeObject(merged, templates[name]);
      }
      delete typeDefinition.templates;
      mergeObject(merged, typeDefinition);
      built[type] = merged;
    }
    model[documentName] = built;
  }
  return model;
}

const OWNER_LEVEL = 3;

/**
 * Whether the current user may change a document of an actor, or a world document: a GM always,
 * anyone else with OWNER. A document that names no ownership at all counts as owned, so tests that
 * never set ownership keep acting as the owner.
 * @param {Object} doc - The actor, or a parentless document
 * @returns {Boolean} True when the user owns it
 */
function userOwns(doc) {
  const levels = doc?.ownership ?? {};
  if (global.game.user.isGM || !Object.keys(levels).length) return true;
  return (levels[global.game.user.id] ?? levels.default ?? 0) >= OWNER_LEVEL;
}

/**
 * Refuses a change the way Foundry's server does when the user lacks the right to it.
 * @param {Object} doc - The document to change
 * @param {String} action - create, update or delete
 * @param {String} [documentName] - The document type named in the error
 * @returns {void}
 */
function refuseUnlessOwner(doc, action, documentName = doc.documentName) {
  if (doc.isOwner) return;
  throw new Error(`User ${global.game.user.name} lacks permission to ${action} ${documentName}`);
}

/**
 * An array-flavoured Map, standing in for Foundry's EmbeddedCollection.
 */
class MockCollection extends Map {
  [Symbol.iterator]() {
    return this.values();
  }
  get contents() {
    return Array.from(this.values());
  }
  filter(fn) {
    return this.contents.filter(fn);
  }
  find(fn) {
    return this.contents.find(fn);
  }
  some(fn) {
    return this.contents.some(fn);
  }
  every(fn) {
    return this.contents.every(fn);
  }
  map(fn) {
    return this.contents.map(fn);
  }
  reduce(fn, initial) {
    return this.contents.reduce(fn, initial);
  }
}

const uuidRegistry = new Map();

const usedOptions = new WeakSet();

/**
 * Foundry writes what a database operation needs, its parent among it, into the options it is given.
 * The next operation given the same object then looks for its document in that parent and fails.
 * @param {Object} options - The options of one operation
 * @returns {void}
 */
function takeOptions(options) {
  if (usedOptions.has(options)) throw new Error("The options of a database operation were used by an earlier one.");
  usedOptions.add(options);
}

/**
 * Shared document behaviour: source data, flags and in-memory updates.
 */
class MockDocument {
  constructor(data = {}, context = {}) {
    this._source = deepClone(data);
    this.parent = context.parent ?? null;
    this.id = data._id ?? randomID();
    this.name = data.name ?? "";
    this.img = data.img ?? "";
    this.type = data.type ?? "base";
    this.flags = deepClone(data.flags ?? {});
    this.system = deepClone(data.system ?? {});
    this.sort = data.sort ?? 0;
    this.ownership = deepClone(data.ownership ?? {});
  }

  get uuid() {
    const parentPart = this.parent ? `${this.parent.uuid}.` : "";
    return `${parentPart}${this.documentName}.${this.id}`;
  }

  async _preCreate() {}

  async _preUpdate() {}

  updateSource(changes = {}) {
    for (const [key, value] of Object.entries(changes)) {
      setProperty(this._source, key, deepClone(value));
      setProperty(this, key, deepClone(value));
    }
    return changes;
  }

  getFlag(scope, key) {
    return getProperty(this.flags, `${scope}.${key}`);
  }

  // An embedded document belongs to its actor's owners.
  get isOwner() {
    return userOwns(this.actor ?? this);
  }

  // Foundry's check of what a given user may do with the document.
  testUserPermission(user, permission) {
    const levels = (this.actor ?? this).ownership ?? {};
    if (user?.isGM || !Object.keys(levels).length) return true;
    const needed = { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: OWNER_LEVEL }[permission] ?? permission;
    return (levels[user?.id] ?? levels.default ?? 0) >= needed;
  }

  async setFlag(scope, key, value) {
    refuseUnlessOwner(this, "update");
    setProperty(this.flags, `${scope}.${key}`, value);
    setProperty(this._source, `flags.${scope}.${key}`, value);
    return this;
  }

  async unsetFlag(scope, key) {
    refuseUnlessOwner(this, "update");
    setProperty(this.flags, `${scope}.${key}`, undefined);
    return this;
  }

  async update(changes = {}, options = {}) {
    takeOptions(options);
    refuseUnlessOwner(this, "update");
    global.Hooks.callAll(`preUpdate${this.documentName}`, this, changes, options, global.game.user.id);
    for (const [key, given] of Object.entries(changes)) {
      // Foundry validates ownership as a map of levels, so a single entry cannot be deleted.
      if (given instanceof ForcedDeletion && key.startsWith("ownership")) throw new Error(`${key}: is not a mapping of user IDs and document permission levels`);
      if (given instanceof ForcedDeletion) {
        deleteProperty(this._source, key);
        deleteProperty(this, key);
        continue;
      }
      const value = given instanceof ForcedReplacement ? deepClone(given.value) : given;
      if (given instanceof ForcedReplacement) {
        deleteProperty(this._source, key);
        deleteProperty(this, key);
      }
      setProperty(this._source, key, value);
      setProperty(this, key, value);
    }
    (this.actor ?? this).prepareData?.();
    // Foundry hands the update hook the change expanded, whichever way it was written.
    global.Hooks.callAll(`update${this.documentName}`, this, expandObject(changes), options, global.game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    return this;
  }

  // Foundry keeps ActiveEffects as embedded documents on both Actors and Items. Only that
  // collection is modelled here, which is all the system creates and deletes at runtime.
  // Foundry re-prepares the owning actor before the lifecycle hooks fire, which is what lets a
  // hook read pool totals that already reflect the new effect.
  async createEmbeddedDocuments(documentName, dataArray = [], options = {}) {
    takeOptions(options);
    if (documentName !== "ActiveEffect") return [];
    refuseUnlessOwner(this, "create", documentName);
    const created = dataArray.map(data => new MockActiveEffect(data, { parent: this }));
    for (const effect of created) global.Hooks.callAll("preCreateActiveEffect", effect, {}, options, global.game.user.id);
    this.effects.push(...created);
    this.prepareData?.();
    for (const effect of created) global.Hooks.callAll("createActiveEffect", effect, options, global.game.user.id);
    this.actor?.prepareData?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    return created;
  }

  async deleteEmbeddedDocuments(documentName, ids = [], options = {}) {
    takeOptions(options);
    if (documentName !== "ActiveEffect") return [];
    refuseUnlessOwner(this, "delete", documentName);
    const removed = this.effects.filter(effect => ids.includes(effect.id));
    for (const effect of removed) global.Hooks.callAll("preDeleteActiveEffect", effect, options, global.game.user.id);
    this.effects = this.effects.filter(effect => !ids.includes(effect.id));
    this.prepareData?.();
    for (const effect of removed) global.Hooks.callAll("deleteActiveEffect", effect, options, global.game.user.id);
    this.actor?.prepareData?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    return removed;
  }

  toObject() {
    return deepClone(this._source);
  }

  prepareData() {}
}

let effectDataModel;

/**
 * Lazily loads the system's own ActiveEffect data model so suppression is judged by system code
 * rather than by a copy of its rules. Loaded on first use, after the globals exist.
 * @returns {Function} The EP2eActiveEffectData class
 */
function getEffectDataModel() {
  if (!effectDataModel) {
    effectDataModel = require(path.join(SYSTEM_ROOT, "module", "effects.js")).EP2eActiveEffectData;
  }
  return effectDataModel;
}

/**
 * An ActiveEffect stand-in. Foundry v14 stores changes under system.changes and exposes a changes
 * shim on the document, so both are provided here.
 */
class MockActiveEffect {
  constructor(data = {}, context = {}) {
    this.parent = context.parent ?? null;
    this.id = data._id ?? randomID();
    this.name = data.name ?? "";
    this.disabled = data.disabled ?? false;
    this.transfer = data.transfer ?? true;
    this.statuses = data.statuses ?? [];
    this.duration = { value: null, units: "seconds", expiry: null, expired: false, ...(data.duration ?? {}) };
    this.start = data.start ? deepClone(data.start) : null;
    this.showIcon = data.showIcon ?? global.CONST.ACTIVE_EFFECT_SHOW_ICON.CONDITIONAL;
    this.description = data.description ?? "";
    this.origin = data.origin ?? null;
    this.img = data.img ?? "";
    this.flags = deepClone(data.flags ?? {});
    const changes = data.system?.changes ?? data.changes ?? [];
    const Model = getEffectDataModel();
    this.system = new Model({ changes: deepClone(changes) }, { parent: this });
  }

  get changes() {
    return this.system.changes;
  }

  // Foundry's plain data copy of the effect, its statuses as an array.
  toObject() {
    return deepClone({
      _id: this.id, name: this.name, disabled: this.disabled, transfer: this.transfer, statuses: Array.from(this.statuses ?? []),
      duration: this.duration, start: this.start, showIcon: this.showIcon, description: this.description, origin: this.origin,
      img: this.img, flags: this.flags, system: { changes: this.changes }
    });
  }

  get documentName() {
    return "ActiveEffect";
  }

  get isOwner() {
    const parent = this.parent;
    return userOwns(parent?.actor ?? parent);
  }

  // Foundry's own helper, which fills every field of the start stamp rather than just the time.
  static getEffectStart() {
    return { time: global.game.time.worldTime, combat: null, combatant: null, initiative: null, round: null, turn: null };
  }

  get isSuppressed() {
    return this.system.isSuppressed === true;
  }

  // Foundry: an effect is temporary when it names an expiry event or carries a finite duration.
  get isTemporary() {
    return !!this.duration.expiry || Number.isFinite(this.duration.value);
  }

  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  }

  // Foundry lets an effect be updated in place; dotted keys reach into nested fields the way
  // "duration.expired" does when a dose's clock is restarted.
  async update(changes = {}) {
    refuseUnlessOwner(this, "update");
    global.Hooks.callAll("preUpdateActiveEffect", this, changes, {}, global.game.user.id);
    for (const [key, value] of Object.entries(changes)) setProperty(this, key, deepClone(value));
    const owner = this.parent?.actor ?? this.parent;
    owner?.prepareData?.();
    global.Hooks.callAll("updateActiveEffect", this, changes, {}, global.game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    return this;
  }

  get active() {
    return !this.disabled && !this.isSuppressed;
  }
}

/**
 * Applies one effect change, mirroring v14's _applyChangeUnguided for the add and override types
 * this system uses. Numeric-looking string values stay strings when the target default is null,
 * exactly as Foundry casts them.
 * @param {Object} target - The document being changed
 * @param {Object} change - A change with key, type and value
 * @param {Object} model - The template defaults for this document type
 * @returns {void}
 */
function applyChange(target, change, model) {
  if (!change.key) return;
  const current = getProperty(target, change.key) ?? null;
  const targetData = current === null ? (getProperty(model, change.key) ?? null) : current;
  const targetType = getType(targetData);
  let delta = change.value;
  if (targetType === "number") delta = Number(change.value) || 0;
  else if (targetType === "string") delta = String(change.value);
  else if (targetType === "boolean") delta = !!change.value;

  if (change.type === "override") {
    if (delta !== current) setProperty(target, change.key, delta);
    return;
  }
  if (change.type === "upgrade" || change.type === "downgrade") {
    if (!["number", "boolean"].includes(getType(current))) return;
    if (change.type === "upgrade" ? delta > current : delta < current) setProperty(target, change.key, delta);
    return;
  }
  if (change.type !== "add") return;

  let update;
  switch (getType(current)) {
    case "boolean": update = current || delta; break;
    case "null": update = delta; break;
    case "Array": update = current.concat(delta); break;
    default: update = current + delta; break;
  }
  if (update !== current) setProperty(target, change.key, update);
}

class MockItem extends MockDocument {
  constructor(data = {}, context = {}) {
    super(data, context);
    this.effects = (data.effects ?? []).map(effect => new MockActiveEffect(effect, { parent: this }));
    this.actor = this.parent instanceof MockActor ? this.parent : null;
  }

  get documentName() {
    return "Item";
  }

  prepareData() {
    this.system = deepClone(this._source.system ?? {});
  }
}

class MockActor extends MockDocument {
  constructor(data = {}, context = {}) {
    super(data, context);
    this.items = new MockCollection();
    for (const itemData of data.items ?? []) {
      const item = new global.CONFIG.Item.documentClass(itemData, { parent: this });
      this.items.set(item.id, item);
      uuidRegistry.set(item.uuid, item);
    }
    this.effects = (data.effects ?? []).map(effect => new MockActiveEffect(effect, { parent: this }));
    this.statuses = new Set();
    uuidRegistry.set(this.uuid, this);
  }

  get documentName() {
    return "Actor";
  }

  // Foundry hands a world actor's change on to the unlinked tokens built from it.
  _updateDependentTokens() {}

  getDependentTokens() {
    return [];
  }

  // An unlinked token's actor is its own copy, parented to the TokenDocument it belongs to.
  get isToken() {
    return this.parent?.documentName === "Token";
  }

  get token() {
    return this.isToken ? this.parent : null;
  }

  // Items are embedded documents too, and the system creates, updates and deletes them at runtime
  // for stacking, reloading and using up a consumable. Anything else still goes to MockDocument,
  // which models the ActiveEffect collection.
  async createEmbeddedDocuments(documentName, dataArray = [], options = {}) {
    if (documentName !== "Item") return super.createEmbeddedDocuments(documentName, dataArray, options);
    refuseUnlessOwner(this, "create", "Item");

    const created = [];
    for (const data of dataArray) {
      const type = data.type ?? "gear";
      const defaults = deepClone(global.game.model?.Item?.[type] ?? {});
      const item = new global.CONFIG.Item.documentClass(
        { ...data, type, system: mergeObject(defaults, data.system ?? {}) },
        { parent: this }
      );
      if (typeof item._preCreate === "function") await item._preCreate(data, {}, global.game.user);
      global.Hooks.callAll("preCreateItem", item, data, {}, global.game.user.id);
      await item.prepareData();
      this.items.set(item.id, item);
      uuidRegistry.set(item.uuid, item);
      created.push(item);
    }
    this.prepareData();
    for (const item of created) global.Hooks.callAll("createItem", item, {}, global.game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    return created;
  }

  async updateEmbeddedDocuments(documentName, updates = []) {
    if (documentName !== "Item") return super.updateEmbeddedDocuments?.(documentName, updates) ?? [];
    refuseUnlessOwner(this, "update", "Item");

    const updated = [];
    for (const { _id, ...changes } of updates) {
      const item = this.items.get(_id);
      if (!item) continue;
      await item.update(changes);
      updated.push(item);
    }
    this.prepareData();
    return updated;
  }

  async deleteEmbeddedDocuments(documentName, ids = [], options = {}) {
    if (documentName !== "Item") return super.deleteEmbeddedDocuments(documentName, ids, options);
    refuseUnlessOwner(this, "delete", "Item");

    const removed = ids.map(id => this.items.get(id)).filter(Boolean);
    for (const item of removed) global.Hooks.callAll("preDeleteItem", item, {}, global.game.user.id);
    for (const item of removed) this.items.delete(item.id);
    this.prepareData();
    for (const item of removed) global.Hooks.callAll("deleteItem", item, {}, global.game.user.id);
    await new Promise(resolve => setTimeout(resolve, 0));
    return removed;
  }

  *allApplicableEffects() {
    for (const effect of this.effects) yield effect;
    for (const item of this.items.values()) {
      for (const effect of item.effects) {
        if (effect.transfer !== false) yield effect;
      }
    }
  }

  applyActiveEffects() {
    const model = global.game.model?.Actor?.[this.type] ?? {};
    const changes = [];
    for (const effect of this.allApplicableEffects()) {
      if (!effect.active) continue;
      for (const change of effect.changes ?? []) {
        changes.push({ ...change, priority: change.priority ?? 0 });
      }
    }
    changes.sort((a, b) => a.priority - b.priority);
    for (const change of changes) applyChange(this, change, model);
  }

  prepareData() {
    this.system = deepClone(this._source.system ?? {});
    for (const item of this.items.values()) item.prepareData();
    this.applyActiveEffects();
  }

  reset() {
    this.prepareData();
  }
}

const settingValues = new Map();

/**
 * Sets a world setting for the current test.
 * @param {String} namespace - The setting namespace, normally "eclipsephase"
 * @param {String} key - The setting key
 * @param {*} value - The value returned by game.settings.get
 * @returns {void}
 */
function setSetting(namespace, key, value) {
  settingValues.set(`${namespace}.${key}`, value);
}

const SETTING_DEFAULTS = {
  showTaskOptions: false,
  showDamageOptions: false,
  showEverything: false,
  restReset: false,
  ammoRules: false,
  hideNPCs: false,
  effectPanel: false,
  editAll: false,
  migrationVersion: "newInstall",
  showTraps: "players",
  superBrew: false
};

/**
 * Restores every setting to its registered default.
 * @returns {void}
 */
function resetSettings() {
  settingValues.clear();
  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    settingValues.set(`eclipsephase.${key}`, value);
  }
}

const rollQueue = [];

/**
 * Queues the totals the next Roll evaluations will return.
 * @param {Number[]} totals - One total per upcoming roll, consumed in order
 * @returns {void}
 */
function seedRolls(totals) {
  rollQueue.length = 0;
  rollQueue.push(...totals);
}

class MockRoll {
  constructor(formula) {
    this.formula = formula;
    this.total = null;
    this.terms = [];
    this.dice = [];
  }
  async evaluate() {
    this.total = rollQueue.length ? rollQueue.shift() : 0;
    return this;
  }
  evaluateSync() {
    this.total = rollQueue.length ? rollQueue.shift() : 0;
    return this;
  }
  async render() {
    return "";
  }
  // Foundry keeps the evaluated total in _total behind the total getter; some system code reads it.
  get _total() {
    return this.total;
  }
  async toMessage(data = {}) {
    return MockChatMessage.create({ ...data, rolls: [this.toJSON()] });
  }
  toJSON() {
    return { formula: this.formula, total: this.total };
  }
}

const createdMessages = [];
const notifications = { warn: [], error: [], info: [] };
const hookCalls = [];
const hookHandlers = new Map();

class MockChatMessage {
  static async create(data = {}) {
    const message = Object.assign(new MockChatMessage(), deepClone(data), { id: randomID(), author: data.author ?? global.game.user.id });
    createdMessages.push(message);
    global.game.messages.set(message.id, message);
    return message;
  }

  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  }

  get isOwner() {
    return global.game.user.isGM || this.author === global.game.user.id;
  }

  async delete() {
    refuseUnlessOwner(this, "delete", "ChatMessage");
    global.game.messages.delete(this.id);
    const index = createdMessages.indexOf(this);
    if (index >= 0) createdMessages.splice(index, 1);
    return this;
  }

  // Foundry lets the author or a GM change a message; dotted keys reach into flags.
  async update(changes = {}) {
    refuseUnlessOwner(this, "update", "ChatMessage");
    for (const [key, value] of Object.entries(changes)) setProperty(this, key, deepClone(value));
    global.Hooks.callAll("updateChatMessage", this, changes, {}, global.game.user.id);
    return this;
  }
  static getSpeaker({ actor } = {}) {
    return { actor: actor?.id ?? null, alias: actor?.name ?? "" };
  }
  static getWhisperRecipients(name) {
    return name === "GM" ? [{ id: "gm-user", isGM: true }] : [];
  }
}

/**
 * Runs one hook listener the way Foundry does: a listener that throws is logged and swallowed, so
 * a broken listener cannot break the caller.
 * @param {String} event - The hook name
 * @param {Function} fn - The listener
 * @param {Array} args - The hook arguments
 * @returns {*} Whatever the listener returned, or undefined when it threw
 */
function safeCall(event, fn, args) {
  try {
    return fn(...args);
  } catch (error) {
    notifications.error.push(`Hook ${event}: ${error?.message ?? error}`);
    return undefined;
  }
}

const Hooks = {
  on(event, fn) {
    if (!hookHandlers.has(event)) hookHandlers.set(event, []);
    hookHandlers.get(event).push(fn);
    return fn;
  },
  once(event, fn) {
    return Hooks.on(event, fn);
  },
  off(event, fn) {
    const handlers = hookHandlers.get(event) ?? [];
    const index = handlers.indexOf(fn);
    if (index >= 0) handlers.splice(index, 1);
  },
  call(event, ...args) {
    hookCalls.push({ event, args });
    for (const fn of hookHandlers.get(event) ?? []) {
      if (safeCall(event, fn, args) === false) return false;
    }
    return true;
  },
  callAll(event, ...args) {
    hookCalls.push({ event, args });
    for (const fn of hookHandlers.get(event) ?? []) safeCall(event, fn, args);
    return true;
  },
  onError(source, error) {
    notifications.error.push(`${source}: ${error?.message ?? error}`);
  }
};

let handlebarsReady = false;

/**
 * Registers the comparison and localization helpers Foundry provides to every template, plus the
 * ones this system adds in its init hook, so real templates can be rendered outside Foundry.
 * @returns {Object} The prepared Handlebars instance
 */
function getHandlebars() {
  const handlebars = require("handlebars");
  if (handlebarsReady) return handlebars;
  handlebars.registerHelper({
    // Like Foundry's: hash arguments make it a format call.
    localize: (value, options) => {
      if (typeof value !== "string") return value;
      const hash = options?.hash ?? {};
      return Object.keys(hash).length ? global.game.i18n.format(value, hash) : global.game.i18n.localize(value);
    },
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    lt: (a, b) => a < b,
    gt: (a, b) => a > b,
    lte: (a, b) => a <= b,
    gte: (a, b) => a >= b,
    and: (...args) => args.slice(0, -1).every(Boolean),
    or: (...args) => args.slice(0, -1).some(Boolean),
    not: value => !value,
    concat: (...args) => args.slice(0, -1).join(""),
    percentile: value => Number.isFinite(value) ? Math.min(Math.max(value, 0), 100) : value,
    toLowerCase: value => String(value ?? "").toLowerCase(),
    checkedIf: condition => (condition ? "checked" : ""),
    checked: condition => (condition ? "checked" : ""),
    numberFormat: value => String(value ?? ""),
    radioBoxes: () => new handlebars.SafeString(""),
    selectOptions: (choices, options) => new handlebars.SafeString(Object.entries(choices ?? {})
      .map(([value, label]) => `<option value="${value}"${String(options.hash.selected) === value ? " selected" : ""}>${label}</option>`)
      .join(""))
  });
  handlebarsReady = true;
  global.Handlebars = handlebars;
  return handlebars;
}

/**
 * Resolves a template path as Foundry would and reads it, returning null when it does not exist.
 * @param {String} templatePath - A path of the form systems/eclipsephase/templates/...
 * @returns {String|null} The template source
 */
function readTemplate(templatePath) {
  const relative = String(templatePath).replace(/^systems\/eclipsephase\//, "");
  const full = path.join(SYSTEM_ROOT, relative);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
}

/**
 * Registers every partial a template refers to, recursively, so real templates render outside
 * Foundry without the system's own preload step.
 * @param {String} source - The template source to scan
 * @returns {void}
 */
function registerReferencedPartials(source) {
  const handlebars = getHandlebars();
  for (const match of source.matchAll(/\{\{>\s*([^\s}]+)/g)) {
    const name = match[1];
    if (handlebars.partials[name]) continue;
    const partialSource = readTemplate(name);
    if (partialSource === null) continue;
    handlebars.registerPartial(name, partialSource);
    registerReferencedPartials(partialSource);
  }
}

/**
 * Renders a system template with real Handlebars, so template changes surface in tests.
 * @param {String} templatePath - A path of the form systems/eclipsephase/templates/...
 * @param {Object} data - The render context
 * @returns {Promise<String>} The rendered HTML
 */
async function renderTemplate(templatePath, data) {
  const source = readTemplate(templatePath);
  if (source === null) return "";
  registerReferencedPartials(source);
  return getHandlebars().compile(source)(data, { allowProtoMethodsByDefault: true, allowProtoPropertiesByDefault: true });
}

/**
 * The initial value of a schema, resolved recursively, matching how Foundry seeds a new document
 * from its data model.
 * @param {Object} schema - A map of field name to field instance
 * @returns {Object} The initial data
 */
function initialFor(schema) {
  const out = {};
  for (const [key, field] of Object.entries(schema ?? {})) {
    out[key] = typeof field?.getInitialValue === "function" ? field.getInitialValue() : undefined;
  }
  return out;
}

const dialogQueue = [];

/**
 * Queues the values the next roll dialogs return, so a roll can be driven without a browser.
 * @param {...Object} results - One result object per upcoming dialog, consumed in order
 * @returns {void}
 */
function seedDialogs(...results) {
  dialogQueue.length = 0;
  dialogQueue.push(...results);
}

/**
 * Clears everything a test may have written: settings, rolls, messages, notifications and hooks.
 * @returns {void}
 */
function resetMock() {
  resetSettings();
  resetIds();
  rollQueue.length = 0;
  dialogQueue.length = 0;
  createdMessages.length = 0;
  notifications.warn.length = 0;
  notifications.error.length = 0;
  notifications.info.length = 0;
  hookCalls.length = 0;
  hookHandlers.clear();
  uuidRegistry.clear();
  global.game.time.worldTime = 0;
  global.game.user.isGM = true;
  global.game.user.character = null;
  global.game.messages.clear();
  global.game.actors.clear();
  global.game.items.clear();
  global.game.packs.clear();
  global.game.scenes.viewed = null;
  global.game.scenes.active = null;
}

global.foundry = {
  utils: {
    mergeObject,
    deepClone,
    duplicate: deepClone,
    getProperty,
    setProperty,
    deleteProperty,
    hasProperty,
    expandObject,
    getType,
    isNewerVersion,
    randomID,
    isEmpty: value => !value || Object.keys(value).length === 0,
    debounce: fn => fn,
    logCompatibilityWarning: () => {}
  },
  abstract: {
    TypeDataModel: class TypeDataModel {
      constructor(data = {}, options = {}) {
        Object.assign(this, initialFor(this.constructor.defineSchema()), data);
        this.parent = options.parent ?? null;
      }
      static defineSchema() {
        return {};
      }
      /**
       * The values this schema starts a fresh document with, the way Foundry seeds one.
       * @returns {Object} The initial data
       */
      static cleanData() {
        return initialFor(this.defineSchema());
      }
    },
    DataModel: class DataModel {}
  },
  data: {
    operators: { DataFieldOperator, ForcedDeletion, ForcedReplacement },
    fields: {
      SchemaField: class SchemaField {
        constructor(fields = {}) { this.fields = fields; }
        getInitialValue() { return initialFor(this.fields); }
      },
      BooleanField: class BooleanField {
        constructor(options = {}) { this.options = options; }
        getInitialValue() { return this.options.initial ?? false; }
      },
      NumberField: class NumberField {
        constructor(options = {}) { this.options = options; }
        getInitialValue() { return this.options.initial === undefined ? null : this.options.initial; }
      },
      StringField: class StringField {
        constructor(options = {}) { this.options = options; }
        getInitialValue() { return this.options.initial ?? ""; }
      },
      ObjectField: class ObjectField {
        constructor(options = {}) { this.options = options; }
        getInitialValue() { return this.options.initial ?? {}; }
      },
      SetField: class SetField {
        constructor(element, options = {}) { this.element = element; this.options = options; }
        getInitialValue() { return this.options.initial ?? []; }
      },
      ArrayField: class ArrayField {
        constructor(element, options = {}) { this.element = element; this.options = options; }
        getInitialValue() { return this.options.initial ?? []; }
      }
    }
  },
  applications: {
    handlebars: { renderTemplate, loadTemplates: async () => {} },
    api: {
      DialogV2: class DialogV2 {
        constructor(options = {}) {
          this.options = options;
          this.element = { querySelector: () => null, style: {} };
        }
        render() { return this; }
        close() { return this; }
        static async wait() {
          return dialogQueue.length ? dialogQueue.shift() : { cancelled: true };
        }
      },
      ApplicationV2: class ApplicationV2 {
        static DEFAULT_OPTIONS = {};
        static PARTS = {};
        constructor(options = {}) { this.options = options; }
        async _prepareContext() { return {}; }
        render() { return this; }
      },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    sheets: {
      ActorSheetV2: class ActorSheetV2 {
        static DEFAULT_OPTIONS = {};
        static PARTS = {};
        constructor(options = {}) { this.options = options; }
        async _prepareContext() { return {}; }
        _prepareSubmitData(event, form, formData) { return foundry.utils.expandObject(formData.object); }
        render() { return this; }
      },
      ItemSheetV2: class ItemSheetV2 {}
    },
    ux: { TextEditor: { implementation: { enrichHTML: async html => html ?? "" } } }
  },
  documents: {}
};

global.Hooks = Hooks;

// Foundry extends Math with clamp, which the system leans on for pool arithmetic.
Math.clamp = (num, min, max) => Math.min(max, Math.max(min, num));
global.Handlebars = getHandlebars();
global.ChatMessage = MockChatMessage;
global.Roll = MockRoll;
global.Collection = MockCollection;
global.Actor = MockActor;
global.Item = MockItem;
global.ActiveEffect = MockActiveEffect;

global.CONST = {
  DEFAULT_TOKEN: "icons/svg/mystery-man.svg",
  TOKEN_DISPLAY_MODES: { HOVER: 20, NONE: 0 },
  TOKEN_DISPOSITIONS: { NEUTRAL: 0, FRIENDLY: 1, HOSTILE: -1 },
  ACTIVE_EFFECT_MODES: { ADD: 2, OVERRIDE: 5 },
  ACTIVE_EFFECT_SHOW_ICON: { NEVER: 0, CONDITIONAL: 1, ALWAYS: 2 },
  DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 },
  EDGE_SENSE_TYPES: { NONE: 0, LIMITED: 10, NORMAL: 20 }
};

global.CONFIG = {
  Actor: { documentClass: MockActor, dataModels: {} },
  Item: { documentClass: MockItem, dataModels: {} },
  ActiveEffect: { dataModels: {}, phases: {} },
  Dice: { randomUniform: Math.random },
  ChatMessage: {},
  sounds: { dice: "sounds/dice.wav" }
};

// The system assigns CONFIG.eclipsephase from config.js during init. Resolved lazily for the same
// reason as the api above, and require's cache keeps it identical across reads.
let configOverride = null;
Object.defineProperty(global.CONFIG, "eclipsephase", {
  configurable: true,
  get() {
    return configOverride ?? require(path.join(SYSTEM_ROOT, "module", "config.js")).eclipsephase;
  },
  set(value) {
    configOverride = value;
  }
});

global.ui = {
  notifications: {
    warn: message => notifications.warn.push(message),
    error: message => notifications.error.push(message),
    info: message => notifications.info.push(message)
  }
};

global.game = {
  system: { id: "eclipsephase", version: SYSTEM_VERSION },
  time: {
    worldTime: 0,
    async advance(seconds) { this.worldTime += Number(seconds) || 0; return this.worldTime; },
    async set(seconds) { this.worldTime = Number(seconds) || 0; return this.worldTime; }
  },
  model: buildModel(),
  settings: {
    get: (namespace, key) => settingValues.get(`${namespace}.${key}`),
    set: async (namespace, key, value) => setSetting(namespace, key, value),
    register: () => {}
  },
  i18n: {
    localize: key => key,
    format: (key, data = {}) => `${key}${Object.keys(data).length ? ` ${JSON.stringify(data)}` : ""}`,
    lang: "en"
  },
  user: { id: "testuser", _id: "testuser", isGM: true, name: "Tester" },
  users: { activeGM: { id: "connected-gm" }, filter: () => [], find: () => null, get: () => null },
  messages: new MockCollection(),
  actors: new MockCollection(),
  items: new MockCollection(),
  packs: new MockCollection(),
  scenes: { viewed: null, active: null },
  macros: new MockCollection(),
  modules: new MockCollection(),
  socket: { on: () => {}, emit: () => {} },
  eclipsephase: {}
};

// The system publishes game.eclipsephase.api during init. Resolved lazily so requiring the api
// does not run at setup time, and so a suite that never touches it never pays for it.
let apiOverride = null;
Object.defineProperty(global.game.eclipsephase, "api", {
  configurable: true,
  get() {
    return apiOverride ?? require(path.join(SYSTEM_ROOT, "module", "api", "index.js"));
  },
  set(value) {
    apiOverride = value;
  }
});

// Foundry's ActiveEffect system model, which the system's own effect model extends.
global.foundry.data.ActiveEffectTypeDataModel = class ActiveEffectTypeDataModel extends global.foundry.abstract.TypeDataModel {};

global.fromUuid = async uuid => uuidRegistry.get(uuid) ?? null;
global.fromUuidSync = uuid => uuidRegistry.get(uuid) ?? null;
global.DEFAULT_TOKEN = "icons/svg/mystery-man.svg";
global.getDocumentClass = name => (name === "Actor" ? MockActor : MockItem);

global.__ep = {
  SYSTEM_ROOT,
  MockCollection,
  createdMessages,
  notifications,
  hookCalls,
  hookHandlers,
  uuidRegistry,
  setSetting,
  seedRolls,
  seedDialogs,
  resetMock,
  buildModel,
  applyChange
};

resetSettings();
