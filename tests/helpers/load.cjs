const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
module.exports = function load(file, replacements = {}) {
  const filename = path.resolve(__dirname, "../..", file);
  const compiled = new Module(filename, module);
  compiled.paths = module.paths;
  const original = compiled.require.bind(compiled);
  compiled.require = (name) => {
    if (Object.hasOwn(replacements, name)) return replacements[name];
    if (name === "server-only") return {};
    const local = name.startsWith("@/")
      ? path.resolve(__dirname, "../../src", name.slice(2))
      : name.startsWith(".")
        ? path.resolve(path.dirname(filename), name)
        : null;
    if (local) {
      for (const extension of [".ts", ".tsx", ".js"])
        if (fs.existsSync(local + extension))
          return load(local + extension, replacements);
    }
    return original(name);
  };
  compiled._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    filename,
  );
  return compiled.exports;
};
