import { execFileSync } from "child_process";
import path from "path";
import { pathToFileURL } from "url";

// Loads the whole system as a browser does, as native modules in their real order. Babel's modules
// hide what this finds: a constant read through an import cycle before the file defining it has run,
// or an import of a name its file does not export. Either keeps the system from starting at all.
const ENTRY = pathToFileURL(path.resolve(__dirname, "../../module/eclipsephase.js")).href;

const LOADER = `
  const anything = () => new Proxy(function () {}, {
    get: (target, key) => key === Symbol.toPrimitive ? () => "" : key === "prototype" ? target.prototype : key === Symbol.iterator || key === "then" ? undefined : anything(),
    apply: () => anything(),
    construct: () => ({})
  });
  const hooks = [];
  globalThis.Hooks = { once: name => hooks.push(name), on: name => hooks.push(name) };
  for (const name of ["foundry", "CONFIG", "CONST", "game", "ui", "canvas", "Handlebars", "PIXI", "$", "document", "window"]) globalThis[name] = anything();
  for (const name of ["Actor", "Item", "ActiveEffect", "ChatMessage", "Combat", "Combatant", "TokenDocument", "Token", "Roll", "Macro", "Scene"]) globalThis[name] = class {};
  await import(${JSON.stringify(ENTRY)});
  console.log(JSON.stringify(hooks));
`;

test("the system's files load as native modules and hook onto Foundry's start", () => {
  const hooks = JSON.parse(execFileSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", LOADER], { encoding: "utf8" }).trim().split("\n").at(-1));

  expect(hooks).toContain("init");
  expect(hooks).toContain("ready");
});
