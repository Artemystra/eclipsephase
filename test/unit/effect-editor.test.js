import { CUSTOM, ROW_KINDS, VISUAL_FLAG, rowChoices, senseDetails, kindOf, detailsValue, diverges, visualRows, addRow, chooseRow, setDetails, retypeRow, removeRow, tabLayout, customEffects, visualContext } from "../../module/item/effect-editor.js";
import { SENSES, SENSE_KEY, HIDDEN_KEY, actorSenses, configured } from "../../module/canvas/senses.js";

const sense = (id, value = true) => ({ key: `${SENSE_KEY}${id}`, type: "override", value });
const hidden = id => ({ key: `${HIDDEN_KEY}${id}`, type: "override", value: true });

describe("the rows of an item's Effects tab for what its bearer perceives with", () => {
  test("a row writes one value onto its bearer, a sense where senses are kept and a hiding where hidings are", () => {
    expect(ROW_KINDS).toEqual({ sense: { prefix: SENSE_KEY, target: "self", operator: "override" }, hidden: { prefix: HIDDEN_KEY, target: "self", operator: "override" } });
    expect(rowChoices("sense")).toEqual([...Object.keys(SENSES), "enhancedVision", "vision360"]);
    expect(rowChoices("hidden")).toEqual(["sight", ...Object.keys(SENSES)]);
  });

  test("details name a sense in the editor's terms: walls it passes, and after how many it loses reach", () => {
    expect(senseDetails(SENSES.lidar)).toEqual({ range: 100, extra: 0, forward: true, through: false, weakens: null, shadows: true, bodies: [], echoes: false, findsInvisible: false, targets: "", kin: true, needs: [] });
    expect(senseDetails(SENSES.xRay)).toMatchObject({ through: true, weakens: 1, needs: ["enhancedVision"] });
    expect(senseDetails(SENSES.radar)).toMatchObject({ forward: false, through: true, weakens: 0 });
    expect(senseDetails(SENSES.egoSense)).toMatchObject({ through: true, weakens: null, targets: "living", kin: false });
    expect(senseDetails(SENSES.sonar)).toMatchObject({ echoes: true, through: false });
    expect(senseDetails(SENSES.lowLight)).toMatchObject({ range: 30, extra: 70 });
  });

  test("an effect makes a sight or a sense, and only a sight's details keep an extra range and only a sight bodies stop keeps their kinds", () => {
    const lidar = senseDetails(SENSES.lidar);

    expect(Object.keys(SENSES).map(kindOf)).toEqual([...Array(7).fill("sight"), "sense", "sense"]);
    expect([detailsValue({ ...lidar, extra: 40 }, "lidar").extra, detailsValue({ ...lidar, extra: 40 }, "egoSense").extra]).toEqual([40, 0]);
    expect([detailsValue({ ...lidar, bodies: ["bot"] }, "lidar").bodies, detailsValue({ ...lidar, shadows: false, bodies: ["bot"] }, "lidar").bodies]).toEqual([["bot"], []]);
    expect(senseDetails(configured(detailsValue({ ...lidar, bodies: ["vehicle", "biomorph"] }, "lidar"))).bodies).toEqual(["biomorph", "vehicle"]);
    expect(detailsValue(lidar, "lidar")).not.toHaveProperty("kind");
  });

  test("the details of each of the system's senses give that sense back, and any other detail differs from it", () => {
    const back = Object.keys(SENSES).map(id => diverges(id, senseDetails(SENSES[id])));
    const radar = senseDetails(SENSES.radar);

    expect(back).toEqual(Object.keys(SENSES).map(() => false));
    expect([{ range: 10 }, { extra: 20 }, { forward: true }, { through: false }, { weakens: null }, { weakens: 2 }, { shadows: true }, { echoes: true }, { findsInvisible: false }, { targets: "living" }, { needs: ["infrared"] }, { kin: false }].map(change => diverges("radar", { ...radar, ...change }))).toEqual(Array(12).fill(true));
    expect([diverges("lidar", { ...senseDetails(SENSES.lidar), bodies: ["bot"] }), diverges("radar", { ...radar, bodies: ["bot"] })]).toEqual([true, false]);
    expect(detailsValue({ ...radar, through: false }, "radar", "Short")).toMatchObject({ effect: "radar", label: "Short", walls: "block", free: 0 });
    expect([detailsValue({ ...radar, weakens: null }, "radar").walls, detailsValue({ ...radar, weakens: 2 }, "radar")]).toEqual(["ignore", expect.objectContaining({ walls: "halve", free: 2 })]);
  });

  test("an effect's changes are read as rows: the system's senses, ones that differ, ones of their own, states and hidings", () => {
    const weak = detailsValue({ ...senseDetails(SENSES.radar), range: 30 }, "radar");
    const own = detailsValue(senseDetails(SENSES.tRay), "tRay", "Scanner");
    const rows = visualRows([sense("infrared"), { key: "system.mods.globalMod", value: 5 }, sense("radar", weak), sense("ownAbc", own), sense("enhancedVision"), hidden("sight"), sense("tremor"), sense("ownBroken", { effect: "tremor" })]);

    expect(rows.map(row => [row.index, row.kind, row.id, row.choice, !!row.diverges, row.label ?? null])).toEqual([
      [0, "sense", "infrared", "infrared", false, ""],
      [2, "sense", "radar", "radar", true, ""],
      [3, "sense", "ownAbc", CUSTOM, false, "Scanner"],
      [4, "sense", "enhancedVision", "enhancedVision", false, null],
      [5, "hidden", "sight", "sight", false, null]
    ]);
    expect([rows[0].sense, rows[1].sense.range, rows[2].sense.look, rows[3].sense]).toEqual([SENSES.infrared, 30, "material", undefined]);
    expect(visualRows(undefined)).toEqual([]);
  });

  test("a new row takes the first choice no row has yet, and a sense of its own once all are taken", () => {
    const first = addRow([], "sense", "ownNew");
    const all = rowChoices("sense").map(id => sense(id));
    const everyHiding = rowChoices("hidden").map(hidden);

    expect(first).toEqual([sense("lowLight")]);
    expect(addRow(first, "sense", "ownNew")).toEqual([sense("lowLight"), sense("infrared")]);
    expect(addRow(first, "hidden", "ownNew")).toEqual([sense("lowLight"), hidden("sight")]);
    expect(addRow([hidden("sight")], "hidden")).toEqual([hidden("sight"), hidden("lowLight")]);
    expect(addRow(all, "sense", "ownNew").at(-1)).toEqual(sense("ownNew", detailsValue(senseDetails(SENSES.lowLight), "lowLight")));
    expect(addRow(everyHiding, "hidden", "ownNew")).toBe(everyHiding);
  });

  test("choosing one of the system's loads it and drops what the row said; a name of its own goes on with what the row says", () => {
    const weak = detailsValue({ ...senseDetails(SENSES.radar), range: 30 }, "radar");
    const changes = [sense("radar", weak), sense("enhancedVision"), hidden("sight")];

    expect(chooseRow(changes, 0, "sonar")[0]).toEqual(sense("sonar"));
    expect(chooseRow(changes, 0, "radar")[0]).toEqual(sense("radar"));
    expect(chooseRow(changes, 0, CUSTOM, { newId: "ownNew", label: "Radar" })[0]).toEqual(sense("ownNew", { ...weak, label: "Radar" }));
    expect(chooseRow([sense("lidar")], 0, CUSTOM, { newId: "ownNew", label: "Lidar" })[0]).toEqual(sense("ownNew", detailsValue(senseDetails(SENSES.lidar), "lidar", "Lidar")));
    expect(chooseRow(changes, 1, CUSTOM, { newId: "ownNew" })[1]).toEqual(sense("ownNew", detailsValue(senseDetails(SENSES.lowLight), "lowLight")));
    expect(chooseRow(changes, 2, "radar")[2]).toEqual(hidden("radar"));
    expect(chooseRow(changes, 1, "vision360")).toEqual([changes[0], sense("vision360"), changes[2]]);
    expect(chooseRow(changes, 7, "sonar")).toBe(changes);

    const own = chooseRow([sense("lidar")], 0, CUSTOM, { newId: "ownNew", label: "Lidar" });
    expect(chooseRow(own, 0, "lidar")).toEqual([sense("lidar")]);
  });

  test("details written to one of the system's senses keep it that sense until they differ, and a sense of its own keeps all of them", () => {
    const radar = senseDetails(SENSES.radar);
    const short = setDetails([sense("radar")], 0, { ...radar, range: 10 });

    expect(setDetails([sense("radar")], 0, radar)).toEqual([sense("radar")]);
    expect(short).toEqual([sense("radar", detailsValue({ ...radar, range: 10 }, "radar"))]);
    expect(visualRows(short)[0]).toMatchObject({ choice: "radar", diverges: true });
    expect(setDetails(short, 0, radar)).toEqual([sense("radar")]);

    const own = setDetails([sense("ownAbc", detailsValue(radar, "radar", "Pinger"))], 0, { ...radar, forward: true }, { effect: "sonar", label: "Ping" });
    expect(own[0].value).toMatchObject({ effect: "sonar", label: "Ping", forward: true, walls: "halve" });
    expect(setDetails([sense("enhancedVision")], 0, radar)).toEqual([sense("enhancedVision")]);
    expect(removeRow(short.concat(hidden("sight")), 0)).toEqual([hidden("sight")]);
  });

  test("a row turns into one of the other kind in its place, taking the first choice no row has, and stays where none is left", () => {
    const changes = [sense("radar"), hidden("sight"), sense("lowLight")];

    expect(retypeRow(changes, 0, "hidden", "ownNew")).toEqual([hidden("lowLight"), hidden("sight"), sense("lowLight")]);
    expect(retypeRow(changes, 1, "sense", "ownNew")).toEqual([sense("radar"), sense("infrared"), sense("lowLight")]);
    expect(retypeRow(changes, 0, "sense", "ownNew")).toBe(changes);
    expect(retypeRow(changes, 7, "hidden", "ownNew")).toBe(changes);

    const full = [sense("radar"), ...rowChoices("hidden").map(hidden)];
    expect(retypeRow(full, 0, "hidden", "ownNew")).toBe(full);
  });

  test("what the rows write gives a figure the sense as the row says", () => {
    const radar = senseDetails(SENSES.radar);
    const changes = setDetails(chooseRow(addRow(setDetails([sense("radar")], 0, { ...radar, range: 10 }), "sense"), 1, CUSTOM, { newId: "ownNew", label: "Night Eyes" }), 1, { ...senseDetails(SENSES.lowLight), range: 55, extra: 0 }, { effect: "lowLight", label: "Night Eyes" });
    const senses = Object.fromEntries(changes.map(change => [change.key.slice(SENSE_KEY.length), change.value]));

    expect(actorSenses({ system: { additionalSystems: { senses } } })).toEqual({ radar: 10, ownNew: 55 });
    expect(configured(senses.ownNew)).toMatchObject({ label: "Night Eyes", plain: true, hides: "sight" });
  });
});

describe("what the rows show on the sheet", () => {
  beforeAll(() => {
    global.game = { i18n: { localize: key => key } };
  });

  /**
   * An item stand-in that keeps the editor's effect.
   * @param {String} type - The item's type
   * @param {Object[]} [changes] - The changes of the effect the editor keeps; none without one
   * @returns {Object} The item
   */
  const item = (type, changes) => ({ type, effects: changes ? [{ flags: {} }, { flags: { eclipsephase: { [VISUAL_FLAG]: true } }, toObject: () => ({ system: { changes } }) }] : [] });

  test("only items that can give a sense have rows", () => {
    expect(["ware", "gear", "armor", "traits", "aspect", "rangedWeapon", "ccWeapon"].map(type => !!visualContext(item(type)))).toEqual(Array(7).fill(true));
    expect(["drug", "morph", "vehicle", "ammo", "grenade", "knowSkill"].map(type => visualContext(item(type)))).toEqual(Array(6).fill(null));
    expect(visualContext(item("ware"))).toEqual({ rows: [] });
  });

  test("an item lists every effect as its own but the one the editor keeps", () => {
    const own = { flags: {} };
    const kept = { flags: { eclipsephase: { [VISUAL_FLAG]: true } } };

    expect(customEffects({ effects: [own, kept, { name: "plain" }] })).toEqual([own, { name: "plain" }]);
    expect(customEffects({ effects: new Map([["a", kept]]).values() })).toEqual([]);
    expect(customEffects({})).toEqual([]);
  });

  test("the tab is laid out in the columns of the item's sheet, four for the wide sheets", () => {
    expect(["ware", "gear", "armor", "traits", "aspect", "program"].map(type => tabLayout(type))).toEqual(Array(6).fill({ columns: 3, wide: false }));
    expect(["rangedWeapon", "ccWeapon", "drug", "vehicle", "ammo", "grenade", "morph"].map(type => tabLayout(type))).toEqual(Array(7).fill({ columns: 4, wide: true }));
  });

  test("a row offers the system's senses and the states, one taken by another row greyed out, a differing one starred, and its own name", () => {
    const weak = detailsValue({ ...senseDetails(SENSES.radar), range: 30 }, "radar");
    const own = detailsValue(senseDetails(SENSES.tRay), "tRay", "Scanner");
    const { rows } = visualContext(item("gear", [sense("radar", weak), sense("infrared"), sense("ownAbc", own), sense("vision360"), hidden("radar")]));
    const options = row => row.groups.flatMap(group => group.options);

    const types = row => row.types.map(type => [type.value, type.label, type.selected, type.disabled]);

    expect(types(rows[0])).toEqual([["sense", "ep2e.item.visual.typeSense", true, false], ["hidden", "ep2e.item.visual.typeHidden", false, false]]);
    expect(types(rows[4])).toEqual([["sense", "ep2e.item.visual.typeSense", false, false], ["hidden", "ep2e.item.visual.typeHidden", true, false]]);
    expect(rows.map(row => row.listLabel)).toEqual([...Array(4).fill("ep2e.item.visual.typeSense"), "ep2e.item.visual.typeHidden"]);
    expect(rows.map(row => [row.kind === "hidden", row.details, row.diverges, row.groups.map(group => group.label), row.custom?.label ?? null, row.custom?.selected ?? null])).toEqual([
      [false, true, true, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [false, true, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [false, true, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom: Scanner", true],
      [false, false, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [true, false, false, [""], null, null]
    ]);
    expect(options(rows[0]).filter(option => option.selected).map(option => option.label)).toEqual(["ep2e.senses.radar *"]);
    expect(options(rows[0]).filter(option => option.disabled).map(option => option.value)).toEqual(["infrared", "vision360"]);
    expect(options(rows[1]).filter(option => option.disabled).map(option => option.value)).toEqual(["radar", "vision360"]);
    expect(options(rows[1]).find(option => option.value === "radar").label).toBe("ep2e.senses.radar");
    expect(options(rows[2]).some(option => option.selected)).toBe(false);
    expect(options(rows[4]).map(option => [option.value, option.label, option.selected, option.disabled]).slice(0, 2)).toEqual([["sight", "ep2e.senses.normal", false, false], ["lowLight", "ep2e.senses.lowLight", false, false]]);

    const full = visualContext(item("gear", [sense("radar"), ...rowChoices("hidden").map(hidden)])).rows;
    expect(full.map(row => row.types[1].disabled)).toEqual([true, ...rowChoices("hidden").map(() => false)]);
  });
});
