import fs from "fs";
import path from "path";

const SYSTEM_ROOT = path.resolve(__dirname, "..", "..");

// An early migration step reads paths through eval; it only ever touches old worlds.
const ALLOWED = new Set(["module/common/migration.js"]);

/**
 * Every JavaScript file below a folder.
 * @param {String} dir - The folder
 * @returns {String[]} Absolute paths
 */
function scripts(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return scripts(full);
    return entry.name.endsWith(".js") ? [full] : [];
  });
}

test("no value is run as code: modifiers go through modifierValue, paths through getProperty", () => {
  const found = scripts(path.join(SYSTEM_ROOT, "module"))
    .map(file => path.relative(SYSTEM_ROOT, file))
    .filter(file => !ALLOWED.has(file))
    .filter(file => /(?<![.\w])eval\s*\(/.test(fs.readFileSync(path.join(SYSTEM_ROOT, file), "utf8")));
  expect(found).toEqual([]);
});
