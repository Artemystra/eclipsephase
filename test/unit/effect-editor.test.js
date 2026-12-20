import { CUSTOM, ROW_KINDS, VISUAL_FLAG, rowChoices, senseDetails, kindOf, detailsValue, diverges, visualRows, addRow, hideFrom, chooseRow, setDetails, retypeRow, removeRow, tabLayout, customEffects, visualContext, secretKey, clearRange, setValue } from "../../module/item/effect-editor.js";
import { SENSES, SENSE_KEY, HIDDEN_KEY, actorSenses, configured } from "../../module/canvas/senses.js";

const sense = (id, value = true) => ({ key: `${SENSE_KEY}${id}`, type: "override", value });
const hidden = id => ({ key: `${HIDDEN_KEY}${id}`, type: "override", value: true });

describe("the rows of an item's Effects tab for what its bearer perceives with", () => {
  test("a row writes one value onto its bearer, a sense where senses are kept and a hiding where hidings are", () => {
    expect(ROW_KINDS).toEqual({ sense: { prefix: SENSE_KEY, target: "self", operator: "override" }, hidden: { prefix: HIDDEN_KEY, target: "self", operator: "override" } });
    expect(rowChoices("sense")).toEqual([...Object.keys(SENSES), "enhancedVision", "vision360", "tacnet"]);
    expect(rowChoices("hidden")).toEqual(["sight", ...Object.keys(SENSES)]);
  });

  test("details name a sense in the editor's terms: walls it passes, and after how many it loses reach", () => {
    expect(senseDetails(SENSES.lidar)).toEqual({ range: 100, extra: 0, forward: true, through: false, weakens: null, shadows: true, bodies: [], echoes: false, findsInvisible: false, targets: "", needs: [], highlightedBy: ["enhancedVision", "lidar"] });
    expect(senseDetails(SENSES.xRay)).toMatchObject({ through: true, weakens: 1, needs: ["enhancedVision"] });
    expect(senseDetails(SENSES.radar)).toMatchObject({ forward: false, through: true, weakens: 0 });
    expect(senseDetails(SENSES.egoSense)).toMatchObject({ through: true, weakens: null, targets: "living", highlightedBy: [] });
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
    expect([{ range: 10 }, { extra: 20 }, { forward: true }, { through: false }, { weakens: null }, { weakens: 2 }, { shadows: true }, { echoes: true }, { findsInvisible: false }, { targets: "living" }, { needs: ["infrared"] }, { highlightedBy: [] }].map(change => diverges("radar", { ...radar, ...change }))).toEqual(Array(12).fill(true));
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
      [5, "hidden", undefined, undefined, false, null]
    ]);
    expect(rows[4].ids).toEqual(["sight"]);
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
    expect(addRow([hidden("radar")], "hidden")).toEqual([hidden("radar")]);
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

  test("a row turns into one of the other kind in its place: a sense row into the one hiding row, the hiding row with all it hides from into a sense row", () => {
    const changes = [sense("radar"), hidden("sight"), sense("lowLight"), hidden("radar")];

    expect(retypeRow([sense("radar"), sense("lowLight")], 0, "hidden", "ownNew")).toEqual([hidden("sight"), sense("lowLight")]);
    expect(retypeRow(changes, 1, "sense", "ownNew")).toEqual([sense("radar"), sense("infrared"), sense("lowLight")]);
    expect(retypeRow(changes, 0, "hidden", "ownNew")).toBe(changes);
    expect(retypeRow(changes, 0, "sense", "ownNew")).toBe(changes);
    expect(retypeRow(changes, 7, "hidden", "ownNew")).toBe(changes);
    expect(removeRow(changes, 1)).toEqual([sense("radar"), sense("lowLight")]);
    expect(removeRow(changes, 2)).toEqual([sense("radar"), hidden("sight"), hidden("radar")]);
  });

  test("everything the bearer is hidden from is one row, which takes more and gives up all but its last", () => {
    const changes = [sense("radar"), hidden("sight"), { key: "system.mods.globalMod", value: 5 }, hidden("radar"), sense("lowLight")];

    expect(visualRows(changes).map(row => [row.index, row.kind, row.ids ?? row.id])).toEqual([[0, "sense", "radar"], [1, "hidden", ["sight", "radar"]], [4, "sense", "lowLight"]]);
    expect(hideFrom(changes, "sonar", true)).toEqual([...changes.slice(0, 4), hidden("sonar"), sense("lowLight")]);
    expect(hideFrom(changes, "radar", true)).toBe(changes);
    expect(hideFrom(changes, "noSuchSense", true)).toBe(changes);
    expect(hideFrom(changes, "sight", false)).toEqual([sense("radar"), changes[2], hidden("radar"), sense("lowLight")]);
    expect(hideFrom(changes, "sonar", false)).toBe(changes);

    const last = [sense("radar"), hidden("sight")];
    expect(hideFrom(last, "sight", false)).toBe(last);
    expect(hideFrom([sense("radar")], "sight", true)).toEqual([sense("radar"), hidden("sight")]);
  });

  test("the tacnet is a row of its own without details, offered among the states, and gives no sight or sense", () => {
    const rows = visualRows([sense("tacnet"), sense("radar")]);
    const { groups } = visualContext({ type: "gear", effects: [{ flags: { eclipsephase: { [VISUAL_FLAG]: true } }, toObject: () => ({ system: { changes: [sense("tacnet")] } }) }] }).rows[0];

    expect(rows.map(row => [row.kind, row.id, row.choice, row.sense])).toEqual([["sense", "tacnet", "tacnet", undefined], ["sense", "radar", "radar", SENSES.radar]]);
    expect(groups[1].options.map(option => [option.value, option.label, option.selected])).toEqual([["enhancedVision", "ep2e.senses.enhancedVision", false], ["vision360", "ep2e.senses.vision360", false], ["tacnet", "ep2e.senses.tacnet", true]]);
    expect(actorSenses({ system: { additionalSystems: { senses: { tacnet: true, radar: true } } } })).toEqual({ radar: 100 });
  });

  test("the tacnet's row names a secret key and enhanced vision's row a range, and what is usual stays a plain true", () => {
    const changes = [sense("tacnet"), sense("enhancedVision"), sense("radar")];

    expect(setValue(changes, 0, " blue ")).toEqual([sense("tacnet", "blue"), changes[1], changes[2]]);
    expect(setValue([sense("tacnet", "blue")], 0, "  ")).toEqual([sense("tacnet")]);
    expect([setValue(changes, 1, 60)[1], setValue(changes, 1, "60.7")[1]]).toEqual([sense("enhancedVision", 60), sense("enhancedVision", 60)]);
    expect([100, 0, -5, "abc"].map(entered => setValue([sense("enhancedVision", 60)], 0, entered))).toEqual(Array(4).fill([sense("enhancedVision")]));
    expect(setValue(changes, 2, 60)).toBe(changes);
    expect([secretKey(true), secretKey("true"), secretKey(undefined), secretKey(" blue "), secretKey(4)]).toEqual(["", "", "", "blue", "4"]);
    expect([clearRange(true), clearRange("true"), clearRange(60), clearRange("60"), clearRange(0)]).toEqual([100, 100, 60, 60, 100]);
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
    const { rows } = visualContext(item("gear", [sense("radar", weak), sense("infrared"), sense("ownAbc", own), sense("vision360"), hidden("radar"), hidden("sight")]));
    const options = row => row.groups.flatMap(group => group.options);

    const types = row => row.types.map(type => [type.value, type.label, type.selected, type.disabled]);

    expect(rows).toHaveLength(5);
    expect(types(rows[0])).toEqual([["sense", "ep2e.item.visual.typeSense", true, false], ["hidden", "ep2e.item.visual.typeHidden", false, true]]);
    expect(types(rows[4])).toEqual([["sense", "ep2e.item.visual.typeSense", false, false], ["hidden", "ep2e.item.visual.typeHidden", true, false]]);
    expect(rows.map(row => row.listLabel)).toEqual([...Array(4).fill("ep2e.item.visual.typeSense"), "ep2e.item.visual.typeHidden"]);
    expect(rows.map(row => [row.hidden, row.details, row.diverges, row.groups?.map(group => group.label) ?? null, row.custom?.label ?? null, row.custom?.selected ?? null])).toEqual([
      [false, true, true, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [false, true, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [false, true, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom: Scanner", true],
      [false, false, false, ["ep2e.item.visual.groupSenses", "ep2e.item.visual.groupStates"], "ep2e.item.visual.custom", false],
      [true, false, false, null, null, null]
    ]);
    expect(options(rows[0]).filter(option => option.selected).map(option => option.label)).toEqual(["ep2e.senses.radar *"]);
    expect(options(rows[0]).filter(option => option.disabled).map(option => option.value)).toEqual(["infrared", "vision360"]);
    expect(options(rows[1]).filter(option => option.disabled).map(option => option.value)).toEqual(["radar", "vision360"]);
    expect(options(rows[1]).find(option => option.value === "radar").label).toBe("ep2e.senses.radar");
    expect(options(rows[2]).some(option => option.selected)).toBe(false);
    expect(rows[4].pills).toEqual([{ value: "sight", label: "ep2e.senses.normal" }, { value: "radar", label: "ep2e.senses.radar" }]);
    expect(rows[4].removable).toBe(true);
    expect(rows[4].options.map(option => option.value)).toEqual(rowChoices("hidden").filter(id => !["sight", "radar"].includes(id)));

    const alone = visualContext(item("gear", [sense("radar"), hidden("lidar")])).rows;
    expect([alone[1].removable, alone[1].pills.map(pill => pill.value)]).toEqual([false, ["lidar"]]);
    expect(visualContext(item("gear", [sense("radar")])).rows[0].types[1].disabled).toBe(false);
    expect(visualContext(item("gear", rowChoices("hidden").map(hidden))).rows.map(row => [row.pills.length, row.options])).toEqual([[rowChoices("hidden").length, []]]);
  });

  test("the tacnet's row has a field for the secret key that shows the key of its bearer's side, and a footnote; enhanced vision has details", () => {
    const rowsOf = (changes, actor) => visualContext({ ...item("gear", changes), actor }).rows;
    const [tacnet, enhanced, radar, hiding] = rowsOf([sense("tacnet", "blue"), sense("enhancedVision"), sense("radar"), hidden("radar")]);

    expect([tacnet.key, tacnet.footnote, tacnet.noted, tacnet.details]).toEqual([{ value: "blue", placeholder: "4 / superSecret" }, "ep2e.item.visual.tacnetHint", true, false]);
    expect([enhanced.key, enhanced.footnote, enhanced.noted, enhanced.details]).toEqual([null, "ep2e.item.visual.diverges", false, true]);
    expect([radar.key, radar.noted, hiding.noted, hiding.footnote]).toEqual([null, false, false, "ep2e.item.visual.diverges"]);
    expect(rowsOf([sense("tacnet")], { hasPlayerOwner: true })[0].key).toEqual({ value: "", placeholder: "4" });
    expect(rowsOf([sense("tacnet")], { hasPlayerOwner: false })[0].key).toEqual({ value: "", placeholder: "superSecret" });
  });
});
